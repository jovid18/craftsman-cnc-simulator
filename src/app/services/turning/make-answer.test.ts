// @vitest-environment node
import presets from '@/app/models/turning-presets.json';
import type { TurningProjectInput } from '@/app/models/turning-project';
import { hasError } from '../grading';
import { defaultTurningJob, runTurning } from './grade';
import { makeTurningAnswer } from './make-answer';
import { normalizeProject } from './project';

const PROJECT = normalizeProject((presets as unknown as TurningProjectInput[])[0]);

describe('선반 도면에서 만든 모의 정답', () => {
  it('도면의 길이와 채점기의 공구 번호를 쓰고, 검사에 걸리지 않는다', () => {
    const base = defaultTurningJob(),
      { texts, job, notes } = makeTurningAnswer(PROJECT, {
        ...base,
        partL: 80,
        tools: base.tools.map((t) => (t.kind === 'finish' ? { ...t, no: 2 } : t)),
      });
    expect(job.partL).toBe(95);
    expect(texts[2]).toContain('T0202');
    expect(notes).toEqual([]);
    expect(hasError(runTurning(job, texts).errors)).toBe(false);
  });
  it('필요한 공구가 목록에 없으면 알리고, 쓰지 않는 공구는 없어도 된다', () => {
    const base = defaultTurningJob(),
      without = (kind: string) => ({ ...base, tools: base.tools.filter((t) => t.kind !== kind) }),
      needs = (kind: string) => {
        try {
          return makeTurningAnswer(PROJECT, without(kind)).texts[1].includes('T-') ? '빠짐' : '';
        } catch (e) {
          return (e as Error).message;
        }
      };
    expect(needs('finish')).toBe('①의 공구에 정삭 공구가 없습니다.');
    expect(['', '①의 공구에 나사 공구가 없습니다.']).toContain(needs('thread'));
  });
  it('가공할 수 없는 형상이면 까닭을 알린다', () => {
    const short = { ...PROJECT, s: { ...PROJECT.s, stockL: 50 } };
    expect(() => makeTurningAnswer(short, defaultTurningJob())).toThrow('소재 길이가 제품 길이보다 짧습니다');
  });
});
