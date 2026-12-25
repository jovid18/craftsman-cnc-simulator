import { type ArcMotion, arcSw, finishMotion, type Motion, type Position } from './nc-parser';

type Vec = [number, number];
interface Comp {
  /** 진행 방향의 왼쪽(G41) 1, 오른쪽(G42) -1 */
  side: 1 | -1;
  r: number;
}
export type Programmed = Motion & { comp?: Comp };

const EPS = 1e-6;
const flat = (m: Motion) => m.type !== 'arc' && Math.hypot(m.to.x - m.from.x, m.to.y - m.from.y) < EPS;
const left = ([x, y]: Vec): Vec => [-y, x];

function tangent(m: Motion, end: boolean): Vec {
  if (m.type === 'arc') {
    const q = end ? m.to : m.from,
      a = Math.atan2(q.y - m.c[1], q.x - m.c[0]);
    return [-Math.sin(a) * m.dir, Math.cos(a) * m.dir];
  }
  const dx = m.to.x - m.from.x,
    dy = m.to.y - m.from.y,
    len = Math.hypot(dx, dy);
  return [dx / len, dy / len];
}
// 도면 위의 점에서 공구 반지름만큼 비켜난 점
function beside(q: Position, dir: Vec, { side, r }: Comp): Vec {
  const n = left(dir);
  return [q.x + n[0] * side * r, q.y + n[1] * side * r];
}
const offsetRadius = (m: ArcMotion, { side, r }: Comp) => m.r - side * m.dir * r;

// 비켜난 두 선이 만나는 점 가운데 모서리에 가까운 것
function meet(a: Motion, b: Motion, comp: Comp, corner: Position): Vec | null {
  const line = (m: Motion, end: boolean) => ({
    p: beside(end ? m.to : m.from, tangent(m, end), comp),
    d: tangent(m, end),
  });
  const circle = (m: ArcMotion) => ({ c: m.c, r: Math.abs(offsetRadius(m, comp)) });
  let found: Vec[] = [];
  const cross = (l: ReturnType<typeof line>, { c, r }: ReturnType<typeof circle>) => {
    const t = (c[0] - l.p[0]) * l.d[0] + (c[1] - l.p[1]) * l.d[1],
      foot: Vec = [l.p[0] + l.d[0] * t, l.p[1] + l.d[1] * t],
      h2 = r * r - (foot[0] - c[0]) ** 2 - (foot[1] - c[1]) ** 2;
    if (h2 < -EPS) return [];
    const h = Math.sqrt(Math.max(0, h2));
    return [h, -h].map((k): Vec => [foot[0] + l.d[0] * k, foot[1] + l.d[1] * k]);
  };
  if (a.type !== 'arc' && b.type !== 'arc') {
    const p = line(a, true),
      q = line(b, false),
      det = p.d[0] * q.d[1] - p.d[1] * q.d[0];
    if (Math.abs(det) < EPS) return null;
    const t = ((q.p[0] - p.p[0]) * q.d[1] - (q.p[1] - p.p[1]) * q.d[0]) / det;
    found = [[p.p[0] + p.d[0] * t, p.p[1] + p.d[1] * t]];
  } else if (a.type === 'arc' && b.type === 'arc') {
    const p = circle(a),
      q = circle(b),
      dx = q.c[0] - p.c[0],
      dy = q.c[1] - p.c[1],
      d = Math.hypot(dx, dy);
    if (d < EPS) return null;
    const t = (d * d + p.r * p.r - q.r * q.r) / (2 * d),
      h2 = p.r * p.r - t * t;
    if (h2 < -EPS) return null;
    const h = Math.sqrt(Math.max(0, h2)),
      ux = dx / d,
      uy = dy / d;
    found = [h, -h].map((k): Vec => [p.c[0] + ux * t - uy * k, p.c[1] + uy * t + ux * k]);
  } else found = a.type === 'arc' ? cross(line(b, false), circle(a)) : cross(line(a, true), circle(b as ArcMotion));
  const away = (q: Vec) => Math.hypot(q[0] - corner.x, q[1] - corner.y);
  return found.sort((p, q) => away(p) - away(q))[0] ?? null;
}

// G41·G42가 켜진 동작을 공구 중심이 지나는 길로 바꾼다
export function compensate(motions: Programmed[], warn: (line: number, text: string) => void): Motion[] {
  if (!motions.some((m) => m.comp)) return motions;
  const out: Motion[] = [];
  let at: Position | null = null,
    active: Comp | null = null;
  const narrow = (line: number) => warn(line, '공구경 보정: 공구가 들어가지 않는 좁은 곳입니다');
  const go = (m: Motion, [x, y]: Vec, arc?: Pick<ArcMotion, 'c' | 'r' | 'dir'>) => {
    const { type, tool, line, feed, rpm, coolant } = m,
      from = at ?? m.from,
      to = { x, y, z: m.to.z },
      base = { from, to, tool, line, feed, rpm, coolant, len: 0, dur: 0 };
    const next = finishMotion(
      arc ? { ...base, ...arc, type: 'arc' } : { ...base, type: type === 'arc' ? 'feed' : type },
    );
    if (next.len > 1e-9) out.push(next);
    at = to;
  };
  motions.forEach((m, i) => {
    const { comp } = m;
    if (flat(m)) {
      go(m, at ? [at.x, at.y] : [m.to.x, m.to.y]);
      return;
    }
    if (!comp) {
      // 보정을 끄면 다음 직선에서 원래 좌표로 돌아온다
      if (m.type === 'arc' && !active) go(m, [m.to.x, m.to.y], m);
      else {
        if (m.type === 'arc') warn(m.line, '공구경 보정을 끄는 G40은 직선(G00·G01)에서 써야 합니다');
        go(m, [m.to.x, m.to.y]);
      }
      active = null;
      return;
    }
    const next = motions.slice(i + 1).find((n) => !flat(n) || !n.comp),
      follow = next?.comp && !flat(next) && next.comp.side === comp.side && next.tool === m.tool ? next : null;
    const starting = active?.side !== comp.side;
    active = comp;
    if (starting) {
      if (m.type === 'arc') warn(m.line, '공구경 보정 G41·G42는 직선(G00·G01)에서 시작해야 합니다');
      go(m, follow ? beside(m.to, tangent(follow, false), comp) : beside(m.to, tangent(m, true), comp));
      return;
    }
    const end = beside(m.to, tangent(m, true), comp);
    let target = end,
      corner: Vec | null = null,
      turn = 0;
    if (follow) {
      const start = beside(m.to, tangent(follow, false), comp),
        a = tangent(m, true),
        b = tangent(follow, false);
      turn = a[0] * b[1] - a[1] * b[0];
      if (Math.hypot(start[0] - end[0], start[1] - end[1]) > 0.002) {
        if (turn * comp.side > 0) {
          const inner = meet(m, follow, comp, m.to);
          if (inner) target = inner;
          else narrow(m.line);
        } else corner = start;
      }
    }
    if (m.type === 'arc') {
      const r = offsetRadius(m, comp);
      if (r < -0.001) {
        warn(m.line, `공구경 보정: R${+m.r.toFixed(3)} 안쪽에는 반지름 ${comp.r}인 공구가 들어가지 않습니다`);
        go(m, target);
      } else if (r < 0.01) go(m, target);
      else {
        const from = at ?? m.from,
          arc = { c: m.c, r, dir: m.dir },
          sweep = Math.abs(arcSw({ ...m, ...arc, from, to: { ...m.to, x: target[0], y: target[1] } }).sw);
        if (sweep > Math.abs(arcSw(m).sw) + 1) {
          narrow(m.line);
          go(m, target);
        } else go(m, target, arc);
      }
    } else {
      const d = tangent(m, true),
        from = at ?? m.from;
      if ((target[0] - from.x) * d[0] + (target[1] - from.y) * d[1] < -0.01) narrow(m.line);
      go(m, target);
    }
    // 바깥 모서리는 모서리를 중심으로 둥글게 돈다
    if (corner)
      go(m, corner, { c: [m.to.x, m.to.y], r: comp.r, dir: Math.abs(turn) > EPS ? Math.sign(turn) : -comp.side });
  });
  return out;
}
