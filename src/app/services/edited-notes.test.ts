// @vitest-environment node
import { notesAfterEdit } from './edited-notes';

const before = ['%', 'G1 Z-4.0', 'X10.0', 'Y5.0', 'G2 X1.0 Y2.0 R3.0', 'M5'];
const notes = ['시작', '내려감', 'X로', 'Y로', '원호', '정지'];

it('고치지 않으면 원래 해설 그대로다', () => {
  expect(notesAfterEdit(before, notes, before)).toEqual(notes);
});

it('숫자만 고친 줄은 고치기 전을 보여 주고, 나머지는 그대로다', () => {
  const after = before.with(2, 'X12.0');
  expect(notesAfterEdit(before, notes, after)).toEqual(notes.with(2, '직접 고친 줄 – 고치기 전: X10.0'));
});

it('줄을 넣거나 지워도 다른 줄의 해설이 밀리지 않는다', () => {
  expect(notesAfterEdit(before, notes, before.toSpliced(5, 0, 'M9'))).toEqual(notes.toSpliced(5, 0, '직접 고친 줄'));
  expect(notesAfterEdit(before, notes, before.toSpliced(3, 1))).toEqual(notes.toSpliced(3, 1));
});

it('움직임을 바꾸면 이어지는 줄에 틀린 해설을 붙이지 않는다', () => {
  const [, , x, y, arc, stop] = notesAfterEdit(before, notes, before.with(1, 'G0 Z-4.0'));
  expect([x, y]).toEqual(['앞에서 고친 G코드를 이어서 따르는 줄', '앞에서 고친 G코드를 이어서 따르는 줄']);
  expect([arc, stop]).toEqual(['원호', '정지']);
});

it('떨어진 두 곳을 고쳐도 줄마다 해설이 하나씩 있다', () => {
  const after = before.with(0, '(메모)').with(5, 'M05');
  const got = notesAfterEdit(before, notes, after);
  expect(got).toHaveLength(after.length);
  expect(got.slice(1, 5)).toEqual(notes.slice(1, 5));
});
