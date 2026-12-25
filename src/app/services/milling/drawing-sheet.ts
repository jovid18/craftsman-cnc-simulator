import type { MillingProject, Point, Prim } from '@/app/models/milling-project';
import { arcInfo, ellInfo, outerLoops, pStart, samplePrims } from './geometry';

/** 원점에서 잰 치수. from은 치수선이 시작하는 형상 위의 자리 */
export interface Ordinate {
  value: number;
  from: number;
}
export interface MillingSheet {
  bosses: string[];
  pockets: { path: string; depth: number }[];
  holes: { x: number; y: number; d: number }[];
  /** 외곽의 치수는 아래와 왼쪽, 포켓과 구멍의 치수는 위와 오른쪽에 적는다 */
  dims: Record<'bottom' | 'left' | 'top' | 'right', Ordinate[]>;
  radii: { x: number; y: number; text: string; pocket: boolean }[];
}

export const round = (v: number) => +v.toFixed(2);

const pathOf = (prims: Prim[]) =>
  samplePrims(prims, 3)
    .map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(3)} ${(-y).toFixed(3)}`)
    .join('') + 'Z';

// 한 바퀴를 도는 원은 끝점 대신 중심과 지름을 적는다
function circleOf(prims: Prim[]): { c: Point; r: number } | null {
  const arcs = prims.filter((p) => p[0] === 'A');
  if (arcs.length !== prims.length) return null;
  const [first] = arcs,
    same = arcs.every((p) => Math.hypot(p[1][0] - first[1][0], p[1][1] - first[1][1]) < 0.01);
  return same ? { c: first[1], r: arcInfo(first).r } : null;
}

// 같은 값은 한 번만 적는다. 치수선은 적는 쪽에 가장 가까운 점에서 시작한다
function ordinates(points: Point[], axis: 0 | 1, near: 'low' | 'high'): Ordinate[] {
  const found = new Map<number, number>();
  for (const p of points) {
    const value = round(p[axis]),
      from = p[1 - axis],
      now = found.get(value);
    if (now == null || (near === 'low' ? from < now : from > now)) found.set(value, from);
  }
  return [...found].map(([value, from]) => ({ value, from })).sort((a, b) => a.value - b.value);
}

// 학생이 좌표를 정할 수 있도록 모든 꼭짓점의 치수와 R을 적는다
export function millingSheet(project: MillingProject): MillingSheet {
  const { pockets = [], holes = [] } = project,
    bosses = outerLoops(project.outer),
    corners = (loops: Prim[][]) =>
      loops.flatMap((prims) => {
        const circle = circleOf(prims);
        return circle ? [circle.c] : prims.flatMap((p) => (p[0] === 'E' ? [pStart(p), p[1]] : [pStart(p)]));
      }),
    outer = corners(bosses),
    inner = [...corners(pockets.map((p) => p.prims)), ...holes.map((h): Point => [h.x, h.y])];
  const radii = (loops: Prim[][], pocket: boolean) =>
    loops.flatMap((prims) => {
      const circle = circleOf(prims);
      if (circle) return [{ x: circle.c[0], y: circle.c[1] - circle.r + 2, text: `Ø${round(circle.r * 2)}`, pocket }];
      return prims.flatMap((p) => {
        if (p[0] === 'L') return [];
        if (p[0] === 'E') {
          const e = ellInfo(p),
            [x, y] = e.at(e.t0 + e.sw / 2);
          return [{ x, y, text: `타원 ${round(e.a)}×${round(e.b)}`, pocket }];
        }
        const { a0, sw, r } = arcInfo(p),
          a = a0 + sw / 2,
          // 큰 원호는 중심 쪽에, 작은 원호는 바깥쪽에 적어야 선과 겹치지 않는다
          at = r >= 4 ? r - 2.6 : r + 2.2;
        return [{ x: p[1][0] + at * Math.cos(a), y: p[1][1] + at * Math.sin(a), text: `R${round(r)}`, pocket }];
      });
    });
  return {
    bosses: bosses.map(pathOf),
    pockets: pockets.map((p) => ({ path: pathOf(p.prims), depth: p.depth })).sort((a, b) => a.depth - b.depth),
    holes,
    dims: {
      bottom: ordinates(outer, 0, 'low'),
      left: ordinates(outer, 1, 'low'),
      top: ordinates(inner, 0, 'high'),
      right: ordinates(inner, 1, 'high'),
    },
    radii: [
      ...radii(bosses, false),
      ...radii(
        pockets.map((p) => p.prims),
        true,
      ),
    ],
  };
}

// 글자끼리 겹치지 않게 gap 이상 벌린다. 순서와 가운데는 지킨다
export function spread(values: number[], gap: number): number[] {
  const groups: { sum: number; n: number }[] = [];
  const start = ({ sum, n }: { sum: number; n: number }) => sum / n - ((n - 1) * gap) / 2;
  for (const v of values) {
    groups.push({ sum: v, n: 1 });
    while (groups.length > 1) {
      const b = groups[groups.length - 1],
        a = groups[groups.length - 2];
      if (start(b) - (start(a) + (a.n - 1) * gap) >= gap - 1e-9) break;
      groups.splice(-2, 2, { sum: a.sum + b.sum, n: a.n + b.n });
    }
  }
  return groups.flatMap((g) => Array.from({ length: g.n }, (_, i) => start(g) + i * gap));
}
