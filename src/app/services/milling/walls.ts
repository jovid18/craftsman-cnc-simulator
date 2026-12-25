import type { MillingProject, Point, Prim } from '@/app/models/milling-project';
import { arcInfo, ellInfo, outerLoops, pointInPoly, samplePrims } from './geometry';
import { arcSw, type CutTool, type Motion, posAt } from './nc-parser';

const STEP_MM = 0.5;
// 이보다 작게 어긋난 옆면은 맞은 것으로 본다
const TOLERANCE_MM = 0.05;
// 타원은 짧은 직선으로 나누어 쓰므로 조금 더 봐준다
const ELLIPSE_TOLERANCE_MM = 0.2;

interface Wall {
  loop: number;
  name: string;
  x: number;
  y: number;
  /** 깎아 낸 쪽을 보는 방향 */
  n: Point;
  top: number;
  bottom: number;
  tolerance: number;
}
/** 옆면이 도면과 다른 곳. size는 어긋난 거리(mm) */
export interface WallGap {
  kind: 'over' | 'under';
  name: string;
  x: number;
  y: number;
  size: number;
  /** 0부터 세는 G코드 줄 */
  line: number | null;
}

function pointsOf(p: Prim): { q: Point; t: Point }[] {
  const at = (len: number, f: (u: number) => Point) => {
    const n = Math.max(1, Math.ceil(len / STEP_MM));
    return Array.from({ length: n }, (_, k) => {
      const u = (k + 0.5) / n,
        a = f(u - 1e-4),
        b = f(u + 1e-4),
        d = Math.hypot(b[0] - a[0], b[1] - a[1]);
      return { q: f(u), t: [(b[0] - a[0]) / d, (b[1] - a[1]) / d] as Point };
    });
  };
  if (p[0] === 'L') {
    const [, a, b] = p;
    return at(Math.hypot(b[0] - a[0], b[1] - a[1]), (u) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]);
  }
  if (p[0] === 'A') {
    const { a0, sw, r } = arcInfo(p),
      c = p[1];
    return at(Math.abs(sw) * r, (u) => [c[0] + r * Math.cos(a0 + sw * u), c[1] + r * Math.sin(a0 + sw * u)]);
  }
  const e = ellInfo(p);
  return at(Math.abs(e.sw) * Math.max(e.a, e.b), (u) => e.at(e.t0 + e.sw * u));
}

function wallsOf(prj: MillingProject): Wall[] {
  const bosses = outerLoops(prj.outer),
    pockets = prj.pockets ?? [],
    poly = (prims: Prim[]) => samplePrims(prims, 1),
    bossPolys = bosses.map(poly),
    pocketPolys = pockets.map((p) => ({ depth: p.depth, pts: poly(p.prims) }));
  const height = ([x, y]: Point) => {
    if (bossPolys.length && !bossPolys.some((b) => pointInPoly(x, y, b))) return -prj.outer!.depth;
    return -Math.max(0, ...pocketPolys.filter((p) => pointInPoly(x, y, p.pts)).map((p) => p.depth));
  };
  const { w, h } = prj.stock,
    inStock = ([x, y]: Point) => x > 0 && y > 0 && x < w && y < h;
  const loops = [
    ...bosses.map((prims, i) => ({ prims, name: i ? `섬 ${i}` : '외곽' })),
    ...pockets.map(({ prims }, i) => ({ prims, name: pockets.length > 1 ? `포켓 ${i + 1}` : '포켓' })),
  ];
  return loops.flatMap(({ prims, name }, loop) =>
    prims.flatMap((p) =>
      pointsOf(p).flatMap(({ q, t }): Wall[] => {
        const n: Point = [-t[1], t[0]],
          side = (k: number): Point => [q[0] + n[0] * k, q[1] + n[1] * k];
        if (!inStock(side(0.1)) || !inStock(side(-0.1))) return [];
        const a = height(side(0.1)),
          b = height(side(-0.1));
        if (Math.abs(a - b) < 0.01) return [];
        return [
          {
            loop,
            name,
            x: q[0],
            y: q[1],
            n: a < b ? n : [-n[0], -n[1]],
            top: Math.max(a, b),
            bottom: Math.min(a, b),
            tolerance: p[0] === 'E' ? ELLIPSE_TOLERANCE_MM : TOLERANCE_MM,
          },
        ];
      }),
    ),
  );
}

// 위에서 본 거리. 동작이 지나는 길에서 점까지
function distance(m: Motion, x: number, y: number): number {
  if (m.type === 'arc') {
    const { a0, sw } = arcSw(m);
    let a = Math.atan2(y - m.c[1], x - m.c[0]) - a0;
    const turn = 2 * Math.PI;
    a = sw > 0 ? ((a % turn) + turn) % turn : -(((-a % turn) + turn) % turn);
    if (Math.abs(a) <= Math.abs(sw)) return Math.abs(Math.hypot(x - m.c[0], y - m.c[1]) - m.r);
    return Math.min(Math.hypot(x - m.from.x, y - m.from.y), Math.hypot(x - m.to.x, y - m.to.y));
  }
  const dx = m.to.x - m.from.x,
    dy = m.to.y - m.from.y,
    l2 = dx * dx + dy * dy,
    u = l2 ? Math.max(0, Math.min(1, ((x - m.from.x) * dx + (y - m.from.y) * dy) / l2)) : 0;
  return Math.hypot(x - m.from.x - dx * u, y - m.from.y - dy * u);
}

// 비스듬히 내려가는 동작은 높이가 같은 짧은 동작으로 나눈다
function levelled(m: Motion): Motion[] {
  const drop = Math.abs(m.to.z - m.from.z);
  if (drop < 1e-6) return [m];
  const planar = Math.hypot(m.to.x - m.from.x, m.to.y - m.from.y);
  if (planar < 1e-6 && m.type !== 'arc') return [{ ...m, from: { ...m.from, z: Math.min(m.from.z, m.to.z) } }];
  const n = Math.ceil(m.len / 0.2);
  return Array.from({ length: n + 1 }, (_, i) => {
    const q = posAt(m, i / n);
    return { ...m, type: 'feed', from: q, to: q } as Motion;
  });
}
const lowest = (m: Motion) => Math.min(m.from.z, m.to.z);

// 엔드밀이 지나간 길과 옆면 사이의 거리를 재서 공구 반지름과 비교한다.
// floorDone은 그 자리의 바닥이 깎였는지 알려 준다. 깎이지 않은 바닥은 따로 알리기 때문이다
export function checkWalls(
  prj: MillingProject,
  motions: Motion[],
  tools: Record<number, CutTool>,
  floorDone: (x: number, y: number, z: number) => boolean,
): WallGap[] {
  const walls = wallsOf(prj),
    cuts = motions
      .filter((m) => tools[m.tool]?.kind === 'em' && lowest(m) < -0.01)
      .flatMap(levelled)
      .filter((m) => lowest(m) < -0.01)
      .map((m) => ({ m, z: lowest(m), r: tools[m.tool].d / 2 }));
  if (!cuts.length) return [];
  const gaps: (WallGap & { loop: number; last: number })[] = [];
  const add = (i: number, gap: WallGap) => {
    const { loop } = walls[i],
      open = gaps.findLast((g) => g.kind === gap.kind && g.loop === loop);
    if (open && i - open.last <= 3) {
      if (gap.size > open.size + 0.001) Object.assign(open, gap);
      open.last = i;
    } else gaps.push({ ...gap, loop, last: i });
  };
  walls.forEach((w, i) => {
    let over = 0,
      overLine = -1,
      deep = Infinity,
      any = Infinity,
      line: number | null = null,
      r = 0;
    for (const c of cuts) {
      if (c.z >= w.top - 0.01) continue;
      const d = distance(c.m, w.x, w.y) - c.r;
      if (-d > over) [over, overLine] = [-d, c.m.line];
      if (d < any) [any, line, r] = [d, c.m.line, c.r];
      if (c.z <= w.bottom + 0.02) deep = Math.min(deep, d);
    }
    const { x, y, name, tolerance } = w;
    if (over > tolerance) add(i, { kind: 'over', name, x, y, size: over, line: overLine });
    else if (deep > tolerance && Number.isFinite(any > tolerance ? any : deep)) {
      const reach = (k: number): Point => [x + w.n[0] * k, y + w.n[1] * k];
      if (any <= tolerance && !floorDone(...reach(1), w.bottom)) return;
      // 공구 반지름보다 좁은 구석은 깎을 수 없다
      const [cx, cy] = reach(r);
      if (walls.some((v) => v.top > w.bottom + 0.01 && Math.hypot(v.x - cx, v.y - cy) < r - 0.03)) return;
      add(i, { kind: 'under', name, x, y, size: any > tolerance ? any : deep, line });
    }
  });
  return gaps.map(({ kind, name, x, y, size, line }) => ({ kind, name, x, y, size, line }));
}
