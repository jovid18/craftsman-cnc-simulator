// @vitest-environment node
import presets from '@/app/models/milling-presets.json';
import type { MillingProject } from '@/app/models/milling-project';
import { hasError } from '../grading';
import { defaultMillingJob, runMilling } from './grade';
import { makeMillingAnswer } from './make-answer';
import { suggestMilling } from './suggest';

const PROJECT = presets[0] as unknown as MillingProject;
const JOB = defaultMillingJob();
const withTools = (change: (t: (typeof JOB.tools)[number]) => object) => ({
  ...JOB,
  tools: JOB.tools.map((t) => ({ ...t, ...change(t) })),
});

describe('밀링 도면에서 만든 모의 정답', () => {
  it.each([
    ['공개도면', PROJECT, JOB],
    ['공구 번호를 바꾼 공개도면', PROJECT, withTools((t) => (t.kind === 'fin' ? { no: 2 } : {}))],
    ['새 도면', { ...PROJECT, name: '새 도면' }, JOB],
  ])('%s: 처음부터 헛도는 시간을 줄인 G코드라 추천할 것이 없다', (_, project, base) => {
    const { texts, job } = makeMillingAnswer(project, base);
    expect(texts[1]).toContain('G98 G81 Z-3.0 R3.0 F100.0');
    expect(suggestMilling(job, texts[1], runMilling(job, texts[1])).items).toEqual([]);
  });
  it('도면의 소재 크기를 넣고, 채점기 검사에 걸리지 않는다', () => {
    const { texts, job, notes } = makeMillingAnswer(PROJECT, JOB);
    expect(job.stock).toEqual({ w: 70, h: 69, t: 21, top: 0 });
    expect(notes).toEqual([]);
    expect(hasError(runMilling(job, texts[1]).errors)).toBe(false);
  });
  it('채점기의 공구 번호를 쓴다', () => {
    const job = withTools((t) => (t.kind === 'fin' ? { no: 2 } : {})),
      made = makeMillingAnswer(PROJECT, job);
    expect(made.texts[1]).toContain('T02 M06');
    expect(made.texts[1]).not.toContain('T05');
    expect(hasError(runMilling(made.job, made.texts[1]).errors)).toBe(false);
  });
  it('드릴 지름이 도면의 구멍과 다르면 알린다', () => {
    const { notes } = makeMillingAnswer(
      PROJECT,
      withTools((t) => (t.kind === 'drill' ? { d: 6 } : {})),
    );
    expect(notes[0]).toEqual(['err', expect.stringContaining('구멍은 Ø8인데 드릴은 Ø6')]);
  });
  it('도면을 읽을 때 알린 것은 되풀이하지 않는다', () =>
    expect(makeMillingAnswer({ ...PROJECT, importWarn: ['이미 본 안내'] }, JOB).notes).toEqual([]));
  it('필요한 공구가 없으면 까닭을 알린다', () => {
    const without = (kind: string) => ({ ...JOB, tools: JOB.tools.filter((t) => t.kind !== kind) });
    expect(() => makeMillingAnswer(PROJECT, without('fin'))).toThrow('엔드밀이 없습니다');
    expect(() => makeMillingAnswer(PROJECT, without('drill'))).toThrow('센터드릴과 드릴');
  });
});
