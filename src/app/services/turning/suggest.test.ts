// @vitest-environment node
import programs from '../preset-gcode/turning.json';
import presets from '@/app/models/turning-presets.json';
import type { TurningProjectInput } from '@/app/models/turning-project';
import { hasError } from '../grading';
import { compareTurning, defaultTurningJob, runTurning, type TurningJob } from './grade';
import { normalizeProject } from './project';
import type { ProgramTexts } from './simulation';
import { suggestTurning } from './suggest';

const load = (no: number): { job: TurningJob; texts: ProgramTexts } => {
  const { stockD, stockL, partL, chuckL } = normalizeProject((presets as unknown as TurningProjectInput[])[no - 1]).s;
  return {
    job: { ...defaultTurningJob(), stockD, stockL, partL, chuckL },
    texts: { 1: programs[no - 1].op1.join('\n'), 2: programs[no - 1].op2.join('\n') },
  };
};

describe('선반 개선 추천', () => {
  const { job, texts } = load(1);
  const suggest = (t: ProgramTexts, answer?: ProgramTexts) =>
    suggestTurning(job, t, runTurning(job, t), answer && runTurning(job, answer).timing);
  const edits = (s: ReturnType<typeof suggest>) =>
    s.items.flatMap((i) => i.edits.map((e) => [e.op, e.before, e.after]));

  it('멀리서 천천히 다가가면 G00으로 바꾼다', () => {
    const from = 'G00 X36. Z-39.\nG01 X34.';
    expect(texts[2]).toContain(from);
    const slow = { ...texts, 2: texts[2].replace(from, 'G00 X60. Z20.\nG01 Z-39. F0.1\nX34.') };
    expect(edits(suggest(slow))).toEqual([
      [2, 'G01 Z-39. F0.1', 'G00 Z-39.'],
      [2, 'X34.', 'G01 X34. F0.1'],
    ]);
  });

  it('같은 길을 한 번 더 지나가면 뺀다', () => {
    const cut = 'G00 X36. Z-39.\nG01 X34.\nG02 Z-47. R22.\nG01 X36.\n',
      twice = {
        ...texts,
        2: texts[2].replace(
          cut,
          `${cut}G00 Z-39.\n${cut.slice(cut.indexOf('G01')).replace('X34.', 'X34. F0.05')}G00 Z-39.\n`,
        ),
      };
    expect(texts[2]).toContain(cut);
    const found = suggest(twice);
    expect(found.items.map((i) => i.kind)).toEqual(['drop']);
    expect(hasError(compareTurning(job, runTurning(job, texts), runTurning(job, found.texts)).checks)).toBe(false);
  });

  it('이송은 정답이 쓴 값까지만 올리고, G71 앞의 형상 줄은 건드리지 않는다', () => {
    const slow = { ...texts, 2: texts[2].replace('F0.2', 'F0.1') },
      found = suggest(slow, texts);
    expect(edits(found)).toEqual([[2, 'G71 P100 Q200 U0.2 W0.2 F0.1', 'G71 P100 Q200 U0.2 W0.2 F0.2']]);
    expect(found.texts).toEqual(texts);
  });
});

it.each(presets.map((_, i) => i + 1))('선반 공개도면 %i번: 추천대로 고쳐도 에러가 없고 결과가 같다', (no) => {
  const { job, texts } = load(no),
    run = runTurning(job, texts),
    found = suggestTurning(job, texts, run);
  if (!found.items.length) return;
  const after = runTurning(job, found.texts);
  expect(hasError(after.errors)).toBe(false);
  expect(hasError(compareTurning(job, run, after).checks)).toBe(false);
  expect(suggestTurning(job, found.texts, after).items).toEqual([]);
});
