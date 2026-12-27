// @vitest-environment node
import presets from '@/app/models/milling-presets.json';
import programs from '../preset-gcode/milling.json';
import { hasError } from '../grading';
import { compareMilling, runMilling } from './grade';
import { ANSWER, CENTER, HEAD, JOB, REVERSED, TAIL } from './grade-samples';

const answer = runMilling(JOB, ANSWER);
const grade = (text: string) => {
  const student = runMilling(JOB, text),
    { checks } = compareMilling(JOB, answer, student);
  return { student, checks, text: checks.map(([, t]) => t).join('\n') };
};
const change = (from: string, to: string) => {
  expect(ANSWER).toContain(from);
  return grade(ANSWER.replace(from, to));
};
const errors = (text: string) =>
  runMilling(JOB, text)
    .errors.filter(([level]) => level === 'err')
    .map(([, t]) => t)
    .join('\n');

describe('밀링 결과물 비교', () => {
  it('정답에는 에러가 없다', () => expect(errors(ANSWER)).toBe(''));
  it.each([
    ['도는 방향이 반대', REVERSED],
    ['공구 중심 좌표로 두 번에 나눠 깎음', CENTER],
  ])('%s여도 결과가 같으면 합격', (_, text) => {
    expect(errors(text)).toBe('');
    expect(grade(text).text).toBe('모의 정답과 결과물이 같습니다');
  });
  it('방향을 바꾸고 보정을 그대로 두면 다르다', () =>
    expect(hasError(grade(REVERSED.replace('G42', 'G41')).checks)).toBe(true));
  // 곧은 옆면은 0.25mm 칸으로 보면 놓친다
  it.each([
    ['남으면', 'X55.1 Y49.', '남았습니다'],
    ['더 깎이면', 'X54.9 Y49.', '더 깎였습니다'],
  ])('곧은 옆면이 0.1mm %s 알린다', (_, to, message) => {
    const { text, checks } = change('X55. Y49.', to);
    expect(text).toContain(`옆면이 0.1 mm ${message}`);
    expect(checks[0][2]?.line).toBeGreaterThan(20);
  });
  it('0.03mm는 같은 것으로 본다', () => expect(hasError(change('X55. Y49.', 'X55.03 Y49.').checks)).toBe(false));
  it('깊이가 다르면 알린다', () => {
    expect(change('Z-4. F100', 'Z-4.1 F100').text).toContain('0.1 mm 깊습니다');
    expect(change('Z-4. F100', 'Z-3.5 F100').text).toContain('0.5 mm 얕습니다');
  });
  it('구멍을 빼먹으면 가공하지 않았다고 알린다', () =>
    expect(change('G83 G99 Z-25. R3. Q3. F100\n', '').text).toMatch(/덜 깎음/));
  it('구멍 위치가 0.1mm 어긋나면 알린다', () =>
    expect(hasError(grade(ANSWER.replaceAll('X30. Y30.', 'X30.1 Y30.')).checks)).toBe(true));
  it('구멍이 관통하지 않으면 알린다', () => expect(hasError(change('Z-25.', 'Z-18.').checks)).toBe(true));
  it('외곽을 깎지 않으면 다르다', () =>
    expect(grade(HEAD.slice(0, HEAD.indexOf('T05')) + TAIL).text).toContain('가공하지 않았습니다'));
});

describe('밀링 에러와 시간', () => {
  it.each([
    ['충돌', ANSWER.replace('G01 Z-4.', 'G00 Z-4.').replace('X-10. Y-10. S', 'X10. Y10. S'), '충돌'],
    ['공구 표에 없는 공구', ANSWER.replace('T05', 'T07'), '공구 표에 없는 공구'],
    ['이송 속도', ANSWER.replaceAll(' F100', ''), '이송 속도(F)가 없습니다'],
    ['빈 프로그램', '%\nM30', '깎는 동작이 없습니다'],
  ])('%s', (_, text, message) => expect(errors(text)).toContain(message));

  it('같은 길을 또 지나가면 헛이송으로 알린다', () => {
    const loop = ANSWER.slice(ANSWER.indexOf('G41 X5.'), ANSWER.indexOf(TAIL)),
      twice = runMilling(JOB, ANSWER.replace(loop, loop + loop)),
      again = (run: typeof twice) => run.timing.idles.filter((i) => i.again).reduce((s, i) => s + i.seconds, 0);
    expect(again(twice) - again(answer)).toBeGreaterThan(60);
    expect(hasError(compareMilling(JOB, answer, twice).checks)).toBe(false);
  });
});

it.each(presets.map((p, i) => [i + 1, p.stock] as const))(
  '밀링 공개도면 %i번은 에러가 없고 자신과 같다',
  (no, stock) => {
    const job = { ...JOB, stock: { ...stock, top: 0 } },
      run = runMilling(job, programs[no - 1].join('\n'));
    expect(run.errors.filter(([level]) => level === 'err')).toEqual([]);
    expect(hasError(compareMilling(job, run, run).checks)).toBe(false);
  },
);

// 끝이 평평한 공구는 종류가 달라도 지름만큼 깎는다
it.each([
  ['tap', 8, 'G84 G99 Z-12. R5. F250', -12],
  ['ream', 8, 'G85 G99 Z-12. R5. F60', -12],
  ['cbore', 14, 'G82 G99 Z-8. R5. P500 F60', -8],
  ['face', 40, 'G01 Z-1. F200\nX35.', -1],
] as const)('%s 공구로 깎은 모양을 안다', (kind, d, cut, z) => {
  const job = { ...JOB, tools: [{ no: 7, kind, d }] },
    run = runMilling(
      job,
      `G90 G54 G40 G49 G80 G17\nT07 M06\nG43 H07 Z20.\nS300 M03\nG00 X30. Y30.\nZ5.\n${cut}\nG80\nG00 Z100.\nM05\nM30`,
    );
  expect(run.errors.filter(([level]) => level === 'err')).toEqual([]);
  expect(run.surface.height(30 + d / 2 - 0.1, 30) <= z).toBe(true);
  expect(run.surface.height(30, 30 + d / 2 + 0.1)).toBe(0);
});
