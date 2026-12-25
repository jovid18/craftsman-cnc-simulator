import presets from '@/app/models/turning-presets.json';
import type { TurningProjectInput } from '@/app/models/turning-project';
import { drawingSheet } from './drawing-sheet';
import { generate } from './gcode';
import { fmt } from './geometry';
import { normalizeProject } from './project';

const sheetOf = (no: number) => {
  const project = normalizeProject((presets as unknown as TurningProjectInput[])[no - 1]);
  return { project, sheet: drawingSheet(project, generate(project).geo) };
};

// 도면만 보고 프로그램을 쓰므로 빠진 치수가 있으면 안 된다
it.each(presets.map((_, i) => i + 1))('공개도면 %i번은 적힌 치수만으로 모든 점의 좌표를 구할 수 있다', (no) => {
  const { project, sheet } = sheetOf(no),
    { op1, op2, s } = project;
  const lengths = sheet.lengths.map((q) => ({ from: fmt(q.from), to: fmt(q.to) }));
  // 양 끝에서 길이를 더해 가며 닿는 Z
  const reached = new Set(['0', fmt(-s.partL)]);
  for (let before = -1; before !== reached.size;) {
    before = reached.size;
    for (const { from, to } of lengths) {
      if (reached.has(from)) reached.add(to);
      if (reached.has(to)) reached.add(from);
    }
  }
  const left = op1.grooves.flatMap((g) => [+g.zl, +g.zl + +g.w]).map((z) => -s.partL - z);
  const needed = [
    ...op2.segs.map((q) => +q.z),
    ...op2.grooves.flatMap((g) => [+g.zl, +g.zl + +g.w]),
    ...op2.threads.flatMap((t) => [+t.zs, +t.ze]),
    ...left,
  ].map(fmt);
  expect(needed.filter((z) => !reached.has(z))).toEqual([]);

  const written = new Set(sheet.diameters.map((q) => fmt(q.d))),
    labels = sheet.labels.map((q) => q.text).join(' ');
  for (const t of op2.threads) {
    expect(labels).toContain(`M${t.m}×${t.p}`);
    written.add(fmt(+t.m));
  }
  const diameters = [...op1.segs, ...op2.segs].map((q) => fmt(+q.x)),
    grooves = [...op1.grooves, ...op2.grooves].map((g) => fmt(+g.d));
  expect([...diameters, ...grooves].filter((d) => !written.has(d))).toEqual([]);

  for (const q of op2.segs) if (q.t !== 'G01') expect(labels).toContain(`R${q.r}`);
  for (const q of [...op1.segs, ...op2.segs])
    if (q.ct && +q.cv !== (q.ct === 'C' ? s.noteC : s.noteR)) expect(labels).toContain(`${q.ct}${q.cv}`);
});

it('좌표가 아니라 구간의 길이를 적는다', () => {
  const { sheet } = sheetOf(1);
  expect(sheet.lengths).toContainEqual({ from: -17, to: -35, row: 0 });
  expect(sheet.lengths).toContainEqual({ from: 0, to: -95, row: 2 });
  expect(sheet.labels.map((q) => q.text)).toEqual(['R22', 'R1', 'M28×1.5', 'C1.5', 'R7']);
});
