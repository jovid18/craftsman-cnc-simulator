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
        tools: { ...base.tools, finish: 2 },
      });
    expect(job.partL).toBe(95);
    expect(texts[2]).toContain('T0202');
    expect(notes).toEqual([]);
    expect(hasError(runTurning(job, texts).errors)).toBe(false);
  });
  it('가공할 수 없는 형상이면 까닭을 알린다', () => {
    const short = { ...PROJECT, s: { ...PROJECT.s, stockL: 50 } };
    expect(() => makeTurningAnswer(short, defaultTurningJob())).toThrow('소재 길이가 제품 길이보다 짧습니다');
  });
});
