// @vitest-environment node
import presets from '@/app/models/milling-presets.json';
import type { MillingProject } from '@/app/models/milling-project';
import { millingSheet, spread } from './drawing-sheet';
import { arcInfo, outerLoops, pStart } from './geometry';

it.each(presets.map((_, i) => i + 1))('공개도면 %i번은 적힌 치수만으로 모든 좌표를 정할 수 있다', (no) => {
  const project = (presets as unknown as MillingProject[])[no - 1],
    { dims, radii, holes } = millingSheet(project),
    values = (side: keyof typeof dims) => dims[side].map((d) => d.value),
    has = (list: number[], v: number) => list.some((q) => Math.abs(q - v) <= 0.006);
  const check = (loops: ReturnType<typeof outerLoops>, xs: number[], ys: number[]) => {
    for (const prims of loops)
      for (const p of prims) {
        const [x, y] = pStart(p),
          circle = prims.length === 2 && prims.every((q) => q[0] === 'A');
        if (!circle) expect([has(xs, x), has(ys, y)]).toEqual([true, true]);
        if (p[0] === 'A' && !circle) expect(radii.map((r) => r.text)).toContain(`R${+arcInfo(p).r.toFixed(2)}`);
      }
  };
  check(outerLoops(project.outer), values('bottom'), values('left'));
  check(
    project.pockets!.map((p) => p.prims),
    values('top'),
    values('right'),
  );
  for (const h of holes) expect([has(values('top'), h.x), has(values('right'), h.y)]).toEqual([true, true]);
});

it('치수 글자는 순서를 지키며 겹치지 않게 벌린다', () => {
  expect(spread([10, 10.5, 30], 2)).toEqual([9.25, 11.25, 30]);
  const out = spread([1, 1.1, 1.2, 2, 9], 2.5);
  out.slice(1).forEach((v, i) => expect(v - out[i]).toBeGreaterThanOrEqual(2.5 - 1e-6));
});
