// @vitest-environment node
import turning from './preset-gcode/turning.json';
import milling from './preset-gcode/milling.json';
import textbook from './preset-gcode/textbook-milling.json';
import presets from '@/app/models/milling-presets.json';
import { answerLines } from './answer-lines';
import { hasError } from './grading';
import { compareMilling, defaultMillingJob, runMilling } from './milling/grade';
import { ANSWER, CENTER, JOB } from './milling/grade-samples';
import { compareTurning, defaultTurningJob, runTurning } from './turning/grade';

const mill = (student: string, answer = ANSWER, job = JOB) => {
  const right = runMilling(job, answer);
  return answerLines({ 1: student, 2: '' }, { 1: answer, 2: '' }, (t) => {
    const run = runMilling(job, t[1]);
    return !hasError(run.errors) && !hasError(compareMilling(job, right, run).checks);
  });
};
const row = (text: string, part: string) => text.split('\n').findIndex((l) => l.includes(part));

describe('정답의 줄', () => {
  it('틀린 줄만 정답의 줄과 짝짓는다', () => {
    const student = ANSWER.replace('X55. Y49. R6.', 'X55. Y49. R60.');
    expect(mill(student)).toEqual([
      { op: 1, at: row(ANSWER, 'X55. Y49. R6.'), count: 1, lines: ['G02 X55. Y49. R6.'] },
    ]);
  });
  it('틀린 곳이 드러난 줄이 아니라 잘못 쓴 줄을 찾는다', () =>
    expect(mill(ANSWER.replace('Z-4. F100', 'Z-3.5 F100'))).toEqual([
      { op: 1, at: row(ANSWER, 'Z-4. F100'), count: 1, lines: ['G01 Z-4. F100'] },
    ]));
  it('빠뜨린 줄과 더 쓴 줄도 찾는다', () => {
    const at = row(ANSWER, 'G83');
    expect(mill(ANSWER.replace('G83 G99 Z-25. R3. Q3. F100\n', ''))).toEqual([
      { op: 1, at, count: 0, lines: ['G83 G99 Z-25. R3. Q3. F100'] },
    ]);
    const extra = row(ANSWER, 'G40 Y-10.');
    expect(mill(ANSWER.replace('G40 Y-10.', 'X30.\nY30.\nG40 Y-10.'))).toEqual([
      { op: 1, at: extra, count: 2, lines: [] },
    ]);
  });
  it('두 곳이 틀리면 둘 다 찾는다', () =>
    expect(
      mill(ANSWER.replace('X55. Y49. R6.', 'X55. Y49. R60.').replace('X10. Y55.', 'X12. Y55.')).map((c) => c.lines[0]),
    ).toEqual(['X10. Y55.', 'G02 X55. Y49. R6.']));
  it('다른 방법으로 깎았으면 짝짓지 않는다', () => expect(mill(CENTER.replaceAll('X60.', 'X59.'))).toEqual([]));
  it('쓰는 방식만 다르거나 시간만 더 걸리는 줄은 넣지 않는다', () => {
    const job = { ...defaultMillingJob(), stock: { ...presets[1].stock, top: 0 } },
      wrong = textbook[1]
        .join('\n')
        .replace(/G2 X68\.536 Y5\.465 R5\.0(?![^]*G2 X68\.536 Y5\.465)/, 'G02 X68.536 Y5.465 R532.0'),
      found = mill(wrong, milling[1].join('\n'), job);
    expect(found).toHaveLength(1);
    expect(found[0].lines).toEqual(['G2 X68.536 Y5.465 R5.0']);
  });
  it('선반도 몇 차의 줄인지 찾는다', () => {
    const job = defaultTurningJob(),
      answer = { 1: turning[0].op1.join('\n'), 2: turning[0].op2.join('\n') },
      right = runTurning(job, answer),
      found = answerLines({ ...answer, 2: answer[2].replace('G01 X20.', 'G01 X19.') }, answer, (t) => {
        const run = runTurning(job, t);
        return !hasError(run.errors) && !hasError(compareTurning(job, right, run).checks);
      });
    expect(found).toEqual([
      { op: 2, at: row(answer[2], 'G01 X20.'), count: 1, lines: [expect.stringContaining('G01 X20.')] },
    ]);
  });
});
