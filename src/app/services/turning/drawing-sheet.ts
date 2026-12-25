import type { Segment, TurningProject } from '@/app/models/turning-project';
import type { GeneratedPrograms } from './gcode';
import { fmt, nz, type Prim, primPts } from './geometry';
import { shapePath } from './preview';

// 연습용 도면. 시험 도면처럼 좌표가 아니라 지름과 구간 길이를 적어, 좌표는 학생이 계산하게 한다.
// 단위는 mm이고 z는 도면의 오른쪽 끝이 0, 왼쪽이 -이다
export interface Sheet {
  length: number;
  radius: number;
  outline: string;
  /** 단마다 위아래로 긋는 모서리 선 */
  edges: { z: number; r: number }[];
  diameters: { z: number; d: number }[];
  /** row: 도면 아래 몇째 줄에 적는가 */
  lengths: { from: number; to: number; row: number }[];
  /** 나사·원호·모서리. z, r은 가리키는 곳 */
  labels: { z: number; r: number; text: string }[];
  notes: string[];
  threads: { from: number; to: number; r: number }[];
}
interface Span {
  from: number;
  to: number;
  d: number;
}

const spanOf = (g: { zl: unknown; w: unknown; d: unknown }): Span => {
  const zl = Number(g.zl);
  return { from: zl + Number(g.w), to: zl, d: Number(g.d) };
};
const middle = (p: Prim) => {
  const points = primPts(p, 0.1);
  return points[Math.floor((points.length - 1) / 2)];
};
const same = (a: number, b: number) => Math.abs(a - b) < 1e-6;

// 홈을 뺀 나머지에서 가장 넓은 자리
function freeMiddle(from: number, to: number, grooves: Span[]): number | null {
  let best = 0,
    at: number | null = null,
    start = from;
  for (const g of [...grooves, { from: to, to, d: 0 }].toSorted((a, b) => b.from - a.from)) {
    if (g.from > from || g.to < to) continue;
    if (start - g.from > best + 1e-6) [best, at] = [start - g.from, (start + g.from) / 2];
    start = Math.min(start, g.to);
  }
  return at;
}

export function drawingSheet(project: TurningProject, geo: GeneratedPrograms['geo']): Sheet {
  const { s, op1, op2 } = project,
    length = s.partL,
    chuck = -(length - s.chuckL);
  const points = [{ x: 0, z: 0 }, ...op2.segs.map((q: Segment) => ({ x: nz(q.x, 0), z: nz(q.z, 0) }))],
    flat = (i: number) => op2.segs[i - 1]?.t === 'G01' && same(points[i].x, points[i - 1].x) && points[i].x > 0;
  const threads = op2.threads.map((t) => ({ m: Number(t.m), p: Number(t.p), from: Number(t.zs), to: Number(t.ze) }));
  const grooves = op2.grooves.map(spanOf),
    // 1차는 왼쪽 끝이 원점이다
    left = op1.grooves.map(spanOf).map((g): Span => ({ from: -length - g.to, to: -length - g.from, d: g.d }));

  const diameters: Sheet['diameters'] = [...grooves, ...left].map((g) => ({ z: (g.from + g.to) / 2, d: g.d }));
  points.forEach(({ x, z }, i) => {
    if (i === 0 || !(x > 0)) return;
    if (flat(i)) {
      const threaded = threads.some((t) => same(t.m, x) && t.from <= points[i - 1].z + 1e-6 && t.to >= z - 1e-6),
        at = freeMiddle(points[i - 1].z, z, grooves);
      if (!threaded && at != null) diameters.push({ z: at, d: x });
    } else if (z > chuck + 1e-6 || !same(x, points.at(-1)!.x)) {
      // 테이퍼나 원호의 끝처럼 곧은 구간이 없는 지름
      const next = op2.segs[i];
      if (!flat(i + 1) && !(next && same(points[i + 1].z, z) && same(points[i + 1].x, x))) diameters.push({ z, d: x });
    }
  });
  const outer = Math.max(0, ...geo.g1.verts.map((v) => v.r * 2));
  if (outer) diameters.push({ z: freeMiddle(chuck, -length, left) ?? chuck, d: outer });

  const lengths: Sheet['lengths'] = [];
  const chain = (stops: number[], row: number) => {
    const sorted = [...new Set(stops.map((z) => Math.round(z * 1000) / 1000))].toSorted((a, b) => b - a);
    sorted.slice(1).forEach((to, i) => lengths.push({ from: sorted[i], to, row }));
  };
  const steps = [...points.map((q) => q.z), chuck];
  chain(steps, 0);
  chain([...left.flatMap((g) => [g.from, g.to]), -length], 0);
  for (const g of grooves) {
    const known = steps.some((z) => same(z, g.from) || same(z, g.to));
    chain(known ? [g.from, g.to] : [Math.min(...steps.filter((z) => z > g.from)), g.from, g.to], 1);
  }
  for (const t of threads)
    if (![...steps, ...grooves.map((g) => g.from)].some((z) => same(z, t.to))) chain([t.from, t.to], 1);
  chain([chuck, -length], 1);
  chain([0, -length], 2);

  const labels: Sheet['labels'] = threads.map((t) => ({
    z: (t.from + t.to) / 2,
    r: t.m / 2,
    text: `M${fmt(t.m)}×${fmt(t.p)}`,
  }));
  const label = (p: Prim, place: { z: number; r: number }) => {
    if (p.corner) {
      const usual = p.corner === 'C' ? s.noteC : s.noteR;
      if (!same(p.cv!, usual)) labels.push({ ...place, text: `${p.corner}${fmt(p.cv!)}` });
    } else if (p.k === 'A') labels.push({ ...place, text: `R${fmt(p.R)}` });
  };
  geo.g2.prims.forEach((p) => label(p, middle(p)));
  geo.g1.prims.forEach((p) => label(p, { z: -length - middle(p).z, r: middle(p).r }));

  return {
    length,
    radius: Math.max(outer / 2, ...points.map((q) => q.x / 2)),
    outline: shapePath(project, geo, 0.05),
    edges: [
      ...geo.g2.prims.flatMap(({ a, b }) => [a, b]),
      ...geo.g1.prims.map(({ b }) => ({ z: -length - b.z, r: b.r })).filter((q) => q.z < chuck),
    ].filter((q) => q.r > 0),
    diameters,
    lengths,
    labels: labels.toSorted((a, b) => a.z - b.z),
    notes: [`지시 없는 라운드 R${fmt(s.noteR)}`, `지시 없는 모따기 C${fmt(s.noteC)}`],
    threads: threads.map((t) => ({ from: t.from, to: t.to, r: t.m / 2 - 0.6 * t.p })),
  };
}
