// @vitest-environment node
import presets from '@/app/models/turning-presets.json';
import type { TurningProjectInput, TurningSettings } from '@/app/models/turning-project';
import { hasError } from '../grading';
import { generate } from './gcode';
import { compareTurning, defaultTurningJob, runTurning, type TurningJob } from './grade';
import { normalizeProject } from './project';
import type { ProgramTexts } from './simulation';

const setup = (no: number, change: Partial<TurningSettings> = {}) => {
  const project = normalizeProject((presets as unknown as TurningProjectInput[])[no - 1]);
  Object.assign(project.s, change);
  const { op1, op2 } = generate(project),
    { stockD, stockL, partL, chuckL } = project.s,
    job: TurningJob = { ...defaultTurningJob(), stockD, stockL, partL, chuckL };
  return { job, texts: { 1: op1.map(([c]) => c).join('\n'), 2: op2.map(([c]) => c).join('\n') } };
};
const grade = (job: TurningJob, answer: ProgramTexts, student: ProgramTexts) => {
  const { checks } = compareTurning(job, runTurning(job, answer), runTurning(job, student));
  return { checks, text: checks.map(([, t]) => t).join('\n') };
};
const errors = (job: TurningJob, texts: ProgramTexts) =>
  runTurning(job, texts)
    .errors.filter(([level]) => level === 'err')
    .map(([, t]) => t)
    .join('\n');

it.each(presets.map((_, i) => i + 1))('선반 공개도면 %i번은 에러가 없고, 황삭 깊이가 달라도 같다', (no) => {
  const { job, texts } = setup(no),
    other = setup(no, { g71d: 2, allowU: 0.4 }).texts;
  expect(other[2]).not.toBe(texts[2]);
  expect(errors(job, texts)).toBe('');
  expect(grade(job, texts, other).checks.filter(([level]) => level !== 'ok')).toEqual([]);
});

describe('선반 결과물 비교', () => {
  const { job, texts } = setup(1);
  const change = (op: 1 | 2, from: string | RegExp, to: string) => {
    expect(texts[op]).toMatch(from);
    return { ...texts, [op]: texts[op].replace(from, to) };
  };

  it('지름이 다르면 그 줄을 알린다', () => {
    const { checks, text } = grade(job, texts, change(2, 'G01 X20.', 'G01 X19.'));
    expect(text).toMatch(/더 깎음 – 2차 \d+행.*정답은 ∅20, 학생은 ∅19/);
    expect(checks[0][2]).toMatchObject({ op: 2 });
  });
  it('1차에서 틀린 곳은 1차 줄로 알린다', () => {
    const { checks } = grade(job, texts, { ...texts, 1: texts[1].replaceAll('X49.', 'X48.') });
    expect(checks[0][0]).toBe('err');
    expect(checks[0][2]).toMatchObject({ op: 1 });
  });
  it('나사 줄이 없거나 피치가 다르면 알린다', () => {
    expect(grade(job, texts, change(2, /G76.*\n?/g, '')).text).toMatch(/나사.*가공이 없습니다/);
    expect(grade(job, texts, change(2, /(G76 X.*F)1\.5/, '$12.0')).text).toMatch(/피치가 2/);
  });
  it('나사를 다른 위치에서 시작해도 길이가 같으면 합격', () =>
    expect(hasError(grade(job, texts, change(2, /Z5\.( T0707)/, 'Z4.$1')).checks)).toBe(false));
  it('2차가 비어 있으면 알린다', () =>
    expect(grade(job, texts, { ...texts, 2: '' }).text).toBe('2차 G코드가 없습니다'));
  it('1차만 있는 문제도 비교한다', () => {
    const only = { 1: texts[1], 2: '' };
    expect(hasError(grade(job, only, only).checks)).toBe(false);
    expect(hasError(grade(job, only, { 1: texts[1].replaceAll('X49.', 'X48.'), 2: '' }).checks)).toBe(true);
  });
  it('공구 표에 없는 공구를 알린다', () =>
    expect(errors(job, change(1, /T0101/g, 'T0202'))).toContain('T02는 공구 표에 없는 공구입니다'));
});

it('같은 종류의 공구를 둘 써도 채점한다', () => {
  const { job, texts } = setup(1),
    second = { ...texts, 2: texts[2].replaceAll('T0100', 'T0200').replaceAll('T0101', 'T0202') },
    more: TurningJob = { ...job, tools: [...job.tools, { no: 2, kind: 'rough' }] };
  expect(second[2]).not.toBe(texts[2]);
  expect(errors(job, second)).toContain('T02는 공구 표에 없는 공구입니다');
  expect(errors(more, second)).toBe('');
  expect(hasError(grade(more, texts, second).checks)).toBe(false);
});
