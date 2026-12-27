import presets from '@/app/models/milling-presets.json';
import { hasError } from '../grading';
import { compareMilling, runMilling } from '../milling/grade';
import { JOB } from '../milling/grade-samples';
import { suggestMilling } from '../milling/suggest';
import saved from './milling.json';
import programs from './textbook-milling.json';

// 오래 걸려서 네 파일로 나눠 함께 돌린다
export function checkSuggestions(part: number) {
  it.each(presets.map((p, i) => [i + 1, p.stock] as const).filter(([no]) => no % 4 === part))(
    '밀링 공개도면 %i번: 추천대로 고쳐도 에러가 없고 결과가 같고 문장이 어색하지 않다',
    (no, stock) => {
      const job = { ...JOB, stock: { ...stock, top: 0 } },
        text = programs[no - 1].join('\n'),
        run = runMilling(job, text),
        found = suggestMilling(job, text, run),
        after = runMilling(job, found.texts[1]);
      expect(hasError(after.errors)).toBe(false);
      expect(hasError(compareMilling(job, run, after).checks)).toBe(false);
      expect(after.timing.total).toBeCloseTo(run.timing.total - found.items.reduce((s, i) => s + i.seconds, 0), 3);
      for (const { edits: list, seconds } of found.items) {
        expect(seconds).toBeGreaterThanOrEqual(4);
        for (const e of list)
          for (const line of e.after.split('\n')) {
            expect(line).not.toMatch(/G0?0(?!\d).*F/);
            expect(line.match(/G0?[0-3](?!\d)/g)?.length ?? 0).toBeLessThanOrEqual(1);
          }
      }
      // 미리 만들어 둔 정답은 교재 방식에 추천을 모두 넣은 것이다
      expect(found.texts[1].split('\n')).toEqual(saved[no - 1]);
      // 고친 코드에 또 같은 추천을 하지 않는다
      expect(suggestMilling(job, found.texts[1], after).items).toEqual([]);
    },
  );
}
