// @vitest-environment node
import { type MillingJob, runMilling } from './grade';
import { ANSWER, HEAD, JOB, TAIL } from './grade-samples';
import { suggestMilling } from './suggest';

const suggest = (text: string, answer?: string, job: MillingJob = JOB) =>
  suggestMilling(job, text, runMilling(job, text), answer == null ? undefined : runMilling(job, answer).timing);
const change = (from: string, to: string) => {
  expect(ANSWER).toContain(from);
  return ANSWER.replace(from, to);
};
const edits = (s: ReturnType<typeof suggest>) => s.items.flatMap((i) => i.edits.map((e) => [e.before, e.after]));
const LOOP = ANSWER.slice(ANSWER.indexOf('G41 X5.'), ANSWER.indexOf(TAIL));

describe('밀링 개선 추천', () => {
  it('고칠 것이 없으면 추천하지 않는다', () => expect(suggest(ANSWER).items).toEqual([]));

  it('소재 밖에서 천천히 내려가면 G00으로 바꾸고, F와 G01은 다음 줄로 옮긴다', () => {
    const found = suggest(change('G00 Z2.\nG01 Z-4. F100', 'G01 Z-4. F100'));
    expect(edits(found)).toEqual([
      ['G01 Z-4. F100', 'G00 Z-4.'],
      ['G41 X5. D05', 'G01 G41 X5. D05 F100'],
    ]);
    expect(found.items[0].seconds).toBeCloseTo((24 / 100) * 60 - (24 / 8000) * 60, 1);
  });

  it('소재 위에서 내려가면 Z3까지만 G00으로 간다', () => {
    const found = suggest(ANSWER.replace(TAIL, `G00 Z20.\nX30. Y15.\nG01 Z-2.\nX40.\n${TAIL}`));
    expect(edits(found)).toEqual([['G01 Z-2.', 'G00 Z3.\nG01 Z-2.']]);
  });

  it('드릴의 시작 높이가 높으면 낮춘다', () => {
    expect(edits(suggest(change('G81 G99 Z-3. R3.', 'G81 G99 Z-3. R10.')))).toEqual([
      ['G81 G99 Z-3. R10. F100', 'G81 G99 Z-3. R3. F100'],
    ]);
  });

  it('같은 길을 한 번 더 돌면 그 줄들을 빼고, 다른 줄은 그대로 둔다', () => {
    const found = suggest(ANSWER.replace(LOOP, LOOP + LOOP));
    expect(found.items).toHaveLength(1);
    expect(found.items[0]).toMatchObject({ kind: 'drop' });
    expect(found.texts[1]).toBe(ANSWER);
  });

  it('이송은 정답이 쓴 값까지만 올린다', () => {
    const slow = ANSWER.replaceAll('F100', 'F60');
    expect(suggest(slow).items.map((i) => i.kind)).toEqual(['rapid']);
    const found = suggest(slow, ANSWER);
    expect(found.items.map((i) => i.kind)).toEqual(['feed', 'feed']);
    expect(found.texts[1]).toBe(ANSWER.replace('R3. F100', 'R3. F60'));
    expect(suggest(ANSWER, slow).items).toEqual([]);
  });

  // 소재에 바싹 붙었거나 바닥에 닿은 채로 급속이송하라고 하면 안 된다
  it.each([
    ['소재 옆 1mm를 따라가는 길', `G00 X-6. Y-10.\nG01 Z-4.\nY55.\nY-10.\nX-10.\n`],
    ['깎은 바닥에 닿아 지나가는 길', `G00 X0. Y-10.\nG01 Z-4.\nY60.\nX-6.\n`],
    ['X와 Y가 함께 움직이는 길', `G00 X-10. Y-10. Z-3.\nG01 X-40. Y60.\n`],
  ])('%s은 G00으로 바꾸지 않는다', (_, extra) => {
    const items = suggest(ANSWER.replace(TAIL, extra + TAIL)).items;
    expect(items.flatMap((i) => i.edits).filter((e) => /Y55|Y60|X-6/.test(e.before) && /G00/.test(e.after))).toEqual(
      [],
    );
  });

  it('윤곽을 도는 중간에는 G00을 끼워 넣지 않는다', () => {
    const extra = 'G00 X-6. Y-20.\nG01 Z-4.\nX30.\nG03 X40. Y-30. R10.\nG01 X80.\nG03 X90. Y-20. R10.\nG01 X95.\n',
      items = suggest(ANSWER.replace(TAIL, extra + TAIL)).items;
    expect(items.flatMap((i) => i.edits).filter((e) => e.before === 'G01 X80.')).toEqual([]);
  });

  it('같은 줄을 두 번 고치면 앞의 추천에 이어서 보여 준다', () => {
    const slow = change('G81 G99 Z-3. R3. F100', 'G81 G99 Z-3. R20. F60');
    expect(edits(suggest(slow, ANSWER)).filter(([before]) => before.startsWith('G81'))).toEqual([
      ['G81 G99 Z-3. R20. F60', 'G81 G99 Z-3. R20. F100'],
      ['G81 G99 Z-3. R20. F100', 'G81 G99 Z-3. R3. F100'],
    ]);
  });

  it('숫자를 쓰는 모양을 따라간다', () =>
    expect(edits(suggest(change('G81 G99 Z-3. R3.', 'G81 G99 Z-3.0 R10.0')))[0][1]).toContain('R3.0 '));

  it('에러가 있으면 추천하지 않는다', () => {
    const text = change('G00 Z2.\nG01 Z-4. F100', 'G01 Z-4. F100').replace('S1000 M03', 'S1000');
    expect(suggest(text).items).toEqual([]);
  });

  it('G91 상대 좌표에서는 높이를 끼워 넣지 않는다', () => {
    const text = `${HEAD}G00 Z20.\nX30. Y15.\nG91 G01 Z-22.\nX10.\nG90\n${TAIL}`;
    expect(edits(suggest(text)).filter(([, after]) => after.includes('Z3.'))).toEqual([]);
  });
});
