import type { Suggestion } from '@/app/services/suggest';
import { lineMarks, lineNotes } from './line-notes';

const edit = (line: number, before: string, after: string) => ({ op: 1 as const, line, before, after });
const item = (part: Partial<Suggestion>): Suggestion => ({
  kind: 'approach',
  op: 1,
  from: 7,
  to: 7,
  seconds: 4,
  edits: [],
  ...part,
});

it('한 줄에 추천이 둘이면 처음과 마지막 모습만 보인다', () => {
  const notes = lineNotes(
    [],
    [
      item({ kind: 'feed', tool: 1, edits: [edit(7, 'G81 Z-3. R10. F60', 'G81 Z-3. R10. F100')] }),
      item({ edits: [edit(7, 'G81 Z-3. R10. F100', 'G81 Z-3. R3. F100')] }),
    ],
    [1],
  );
  expect(notes).toHaveLength(2);
  expect(lineMarks(notes, 1).get(7)?.change).toMatchObject({
    before: 'G81 Z-3. R10. F60',
    after: ['G81 Z-3. R3. F100'],
  });
});

it('틀린 곳을 추천보다 먼저 보이고, 옆에 적는 말에서는 행 번호를 뺀다', () => {
  const notes = lineNotes(
    [
      ['ok', '충돌 없음'],
      ['err', '줄을 모르는 문제'],
      ['err', '더 깎음 – 2차 17행, Z-17.0 근처: 정답은 ∅20', { op: 2, line: 16 }],
    ],
    [
      item({ edits: [edit(7, 'G1 Z-4.', 'G0 Z3.\nG1 Z-4.')] }),
      item({ kind: 'drop', from: 9, edits: [edit(9, 'X1.', '')] }),
    ],
    [1, 2],
  );
  expect(notes.map((n) => n.level)).toEqual(['err', 'tip', 'tip']);
  expect(lineMarks(notes, 2).get(16)?.problems).toEqual([{ level: 'err', text: '더 깎음 – Z-17.0 근처: 정답은 ∅20' }]);
  expect(lineMarks(notes, 1).get(7)?.change?.after).toEqual(['G0 Z3.', 'G1 Z-4.']);
  expect(lineMarks(notes, 1).get(9)?.change?.after).toEqual([]);
});
