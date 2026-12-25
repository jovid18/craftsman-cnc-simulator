// @vitest-environment node
import presets from '@/app/models/turning-presets.json';
import type { TurningProjectInput } from '@/app/models/turning-project';
import { checkTurning } from './check';
import { generate } from './gcode';
import { normalizeProject } from './project';
import { turningToolUse } from './tool-use';

const setup = (no: number) => {
  const project = normalizeProject((presets as unknown as TurningProjectInput[])[no - 1]),
    { op1, op2, geo } = generate(project);
  return { project, geo, texts: { 1: op1.map(([c]) => c).join('\n'), 2: op2.map(([c]) => c).join('\n') } };
};
const levels = (checks: ReturnType<typeof checkTurning>) => checks.filter(([level]) => level !== 'ok');

it.each(presets.map((_, i) => i + 1))('공개도면 %i번은 검사에 걸리는 것이 없다', (no) => {
  const { project, texts, geo } = setup(no);
  expect(levels(checkTurning(project, texts, geo))).toEqual([]);
});

describe('G코드를 잘못 고치면 알린다', () => {
  const { project, texts, geo } = setup(1);
  const check = (from: string, to: string) => {
    expect(texts[2]).toContain(from);
    return levels(checkTurning(project, { ...texts, 2: texts[2].replace(from, to) }, geo)).join();
  };

  it('지름을 작게 고치면 과절삭', () => expect(check('G01 X20.', 'G01 X19.')).toContain('과절삭'));
  it('지름을 크게 고치면 미절삭', () => expect(check('X42.', 'X44.')).toContain('미절삭'));
  it('소재 안으로 급속 이동하면 충돌', () =>
    expect(check('G00 X55. Z5. T0101 M08', 'G00 X20. Z-30. T0101 M08')).toContain('충돌'));
});

it('공구별 요약은 공구 순서대로 가공·회전·이송을 모은다', () => {
  const { project, texts } = setup(1);
  const use = turningToolUse(project, 2, texts[2]);
  expect(use.map((t) => [t.no, t.name, t.work])).toEqual([
    [1, '황삭', '황삭 G71'],
    [3, '정삭', '정삭 G70'],
    [5, '홈', ''],
    [7, '나사', '나사 G76'],
  ]);
  expect(use[0]).toMatchObject({ spindle: 'G96 S180', feed: 'F0.2' });
  for (const t of use) expect(t.length).toBeGreaterThan(0);
  expect(use.at(-1)!.end).toBe(texts[2].split('\n').length - 1);
});
