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

  it('덜 깎인 곳의 줄과 Z, 지름을 알린다', () => {
    const line = texts[2].split('\n').indexOf('X42.') + 2;
    expect(check('X42.', 'X44.')).toMatch(
      new RegExp(`미절삭 – 2차 ${line}행, Z-5\\d\\.\\d 근처: 도면은 ∅42, 지금은 ∅44`),
    );
  });
  it('원호 방향이 반대면 그 원호의 줄을 알린다', () => {
    const line = texts[2].split('\n').indexOf('G03 X14. Z-7. R7.') + 1;
    expect(check('G03 X14. Z-7. R7.', 'G02 X14. Z-7. R7.')).toContain(`과절삭 – 2차 ${line}행`);
  });
  it('마지막 모서리의 라운드가 빠지면 알린다', () =>
    expect(check('X45.\nG03 X49. Z-62. R2.', 'X49.\nG01 Z-62.')).toMatch(/미절삭 – 2차 .*Z-60/));
  it('나사 옆의 홈을 한 번만 넣어 폭이 모자라면 알린다', () =>
    expect(check('W1.\nX24.\nG04 P1000\nX39.\n', '')).toContain(
      `미절삭 – 2차 ${texts[2].split('\n').indexOf('G01 X24. F0.05') + 1}행, 홈 Z-30 ~ Z-35`,
    ));
  it('나사 바깥지름이 다르면 알린다', () =>
    expect(check('X25.\nX28. Z-18.5', 'X26.\nX29. Z-18.5')).toContain('나사 바깥지름이 ∅28.8'));
  it('여러 곳이 틀리면 모두 알린다', () => {
    const wrong = { 1: texts[1].replace('X45.\nX49. Z-2.', 'X49.'), 2: texts[2].replace('X42.', 'X44.') },
      found = levels(checkTurning(project, wrong, geo)).join();
    expect(found).toContain('미절삭 – 1차');
    expect(found).toContain('미절삭 – 2차');
  });
  it('소수점이 여러 줄에서 빠지면 하나로 묶는다', () => {
    const wrong = { ...texts, 2: texts[2].replace(/(\d)\.(?=\s|$)/gm, '$1') },
      found = levels(checkTurning(project, wrong, geo));
    expect(found).toHaveLength(1);
    expect(found[0][1]).toMatch(/개 줄에 소수점이 없습니다/);
  });
  it('쓴 단계만 검사하고, 비운 1차는 정답 소재로 본다', () => {
    const only = { 1: '', 2: texts[2] };
    expect(levels(checkTurning(project, only, geo, { ops: [2], before: texts[1] }))).toEqual([]);
  });

  it('나사 공정이 빠지면 알린다', () => {
    const cut = { ...texts, 2: texts[2].slice(0, texts[2].indexOf('T0700')) + 'M05\nM30\n%' };
    expect(levels(checkTurning(project, cut, geo)).join()).toContain('나사 M28×1.5 가공이 없습니다');
  });
  it('나사 피치가 다르면 알린다', () => expect(check('F1.5', 'F2.0')).toContain('피치가 2입니다'));
  it('나사 골지름이 다르면 알린다', () => expect(check('X26.22', 'X27.5')).toContain('골지름이 ∅27.5'));
  it('나사가 짧으면 알린다', () => expect(check('X26.22 Z-32.', 'X26.22 Z-25.')).toContain('Z-25에서 끝납니다'));
  it('나사가 늦게 시작하면 알린다', () => expect(check('X30. Z5. T0707', 'X30. Z-22. T0707')).toContain('시작합니다'));
  it('골지름이 교재마다 조금 다른 것은 받아들인다', () => expect(check('X26.22', 'X26.38')).toBe(''));

  it('나사를 G76 대신 G92로 깎아도 받아들인다', () => {
    const passes = 'G92 X27.3 Z-32. F1.5\nX26.9\nX26.62\nX26.42\nX26.32\nX26.22';
    const other = { ...texts, 2: texts[2].replace(/G76 P.*\nG76 X.*/, passes) };
    expect(other[2]).toContain('G92');
    expect(levels(checkTurning(project, other, geo))).toEqual([]);
  });

  it('소수점이 빠지면 알린다', () => expect(check('X42.', 'X42')).toContain('소수점이 없습니다: X42 → X42.'));
  it('보정번호가 빠지거나 다르면 알린다', () => {
    expect(check(' T0101', '')).toContain('T0101을 넣으세요');
    expect(check('T0101', 'T0103')).toContain('보정번호는 3번');
  });
  it('잘못 쓴 글자가 있는 줄을 먼저 알린다', () => {
    const { project, texts, geo } = setup(1),
      wrong = { ...texts, 2: texts[2].replace('G01 X20.', 'GO1 X20.') },
      line = wrong[2].split('\n').indexOf('GO1 X20.');
    expect(levels(checkTurning(project, wrong, geo))[0]).toEqual([
      'warn',
      `2차 ${line + 1}행: 읽을 수 없는 글자가 있습니다: GO1`,
      { op: 2, line },
    ]);
  });
  it('띄어쓰기, 붙여 쓰기, 설명은 틀린 것이 아니다', () =>
    expect(check('G00 X55. Z5. T0101 M08', 'g00x55.Z 5. T0101 M08 (황삭 시작)')).toBe(''));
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

// 학생이 2번 도면을 직접 쓰다가 만난 증상
describe('공개도면 2번을 직접 쓸 때', () => {
  const { project, texts, geo } = setup(2);
  const check = (from: string, to: string) => {
    expect(texts[2]).toContain(from);
    const text = texts[2].replace(from, to);
    return { lines: text.split('\n'), found: levels(checkTurning(project, { ...texts, 2: text }, geo)) };
  };

  it('G71을 X8부터 시작해 앞면에 토막이 남으면 알린다', () => {
    const { found } = check('N100 G00 X0.', 'N100 G00 X8.');
    expect(found.map(([, text]) => text)).toEqual([expect.stringMatching(/^미절삭 – 2차 앞면.*∅8/)]);
  });
  it('나사 앞의 모따기가 빠지면 알린다', () => {
    const { found } = check('X35.\nX38. Z-43.5', 'X38.');
    expect(found.join()).toMatch(/미절삭 – 2차 .*Z-4[23]/);
  });
  it('원호를 빠뜨리면 G71 줄이 아니라 그 자리를 다듬은 줄과 지름을 알린다', () => {
    const { lines, found } = check('G00 X32. Z-26.\nG01 X30.\nG02 Z-32. R20.\nG01 X32.\n', '');
    expect(found.join()).toContain(`2차 ${lines.indexOf('G01 Z-37.') + 1}행, Z-29`);
    expect(found.join()).toContain('지금은 ∅30,');
  });
  it('2차에서 깎지 않은 마지막 모서리도 가까운 줄을 알린다', () => {
    const { lines, found } = check('X45.\nG03 X49. Z-66. R2.', 'X49.');
    expect(found.join()).toMatch(new RegExp(`2차 ${lines.lastIndexOf('X49.') + 1}행 근처, Z-64`));
  });
});
