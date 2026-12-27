import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import milling from '@/app/services/preset-gcode/textbook-milling.json';
import turning from '@/app/services/preset-gcode/turning.json';
import { GraderApp } from './GraderApp';

const type = (label: string, text: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value: text } });
const press = (name: string) =>
  userEvent.click(screen.getAllByRole('button', { name }).find((b) => !b.closest('[hidden]'))!);
const visible = (name: string) => screen.getAllByRole('region', { name }).find((r) => !r.closest('[hidden]'))!;
const ANSWER = '② 모의 정답',
  STUDENT = '③ 학생 채점';
const verdict = (name: string) => within(visible(name)).queryByRole('status');
// 검사한 코드에서 그 줄에 붙은 말과 밑에 끼운 줄
const shown = (name: string, line: number) =>
  within(visible(name))
    .getAllByRole('group', { name: /검사 표시$/ })
    .find((g) => !g.closest('[hidden]'))!
    .querySelector(`[data-line="${line - 1}"]`)!;
const MILL = milling[0].join('\n');

it('밀링: 정답을 검사한 뒤 학생을 채점하고, 고치면 결과를 지운다', async () => {
  render(<GraderApp />);
  type('모의 정답 G코드', MILL);
  type('학생 G코드', MILL);
  expect(screen.getAllByRole('button', { name: STUDENT })[0]).toBeDisabled();
  await press(ANSWER);
  await press('정답 검사');
  expect(verdict('모의 정답')).toHaveTextContent('정답으로 쓸 수 있습니다');
  // 통과한 검사는 따로 보여 주지 않는다
  expect(visible('모의 정답')).not.toHaveTextContent('충돌 없음');
  await press(STUDENT);
  await press('채점');
  expect(verdict('학생')).toHaveTextContent('합격');
  expect(verdict('학생')).not.toHaveTextContent('불합격');

  type('학생 G코드', MILL.replaceAll('Z-5.0', 'Z-4.5'));
  expect(verdict('학생')).toBeNull();
  await press(STUDENT);
  await press('채점');
  expect(verdict('학생')).toHaveTextContent('불합격 결과물이 정답과 다릅니다.');
});

it('정답에 에러가 있으면 학생을 채점하지 않는다', async () => {
  render(<GraderApp />);
  type('모의 정답 G코드', MILL.replaceAll('F100.0', ''));
  type('학생 G코드', MILL);
  await press(ANSWER);
  await press('정답 검사');
  expect(verdict('모의 정답')).toHaveTextContent('정답을 먼저 고쳐 주세요');
  expect(within(visible('모의 정답')).getByRole('button', { name: /^\d+행: .*F/ })).toBeInTheDocument();
  expect(shown('모의 정답', 8)).toHaveTextContent('이송 속도(F)가 없습니다');
  expect(screen.getAllByRole('button', { name: STUDENT })[0]).toBeDisabled();
});

it('소재를 바꾸면 앞의 결과를 지운다', async () => {
  render(<GraderApp />);
  type('모의 정답 G코드', MILL);
  await press(ANSWER);
  await press('정답 검사');
  await press('① 소재·공구·도면');
  const width = screen.getByLabelText(/가로 X/);
  await userEvent.clear(width);
  await userEvent.type(width, '80{Enter}');
  await press(ANSWER);
  expect(verdict('모의 정답')).toBeNull();
});

it('선반: 1차와 2차를 채점하고, 틀린 줄이 있는 단계를 바로 보여 준다', async () => {
  render(<GraderApp />);
  await press('선반');
  const { op1, op2 } = turning[0];
  type('모의 정답 G코드 1차', op1.join('\n'));
  type('모의 정답 G코드 2차', op2.join('\n'));
  type('학생 G코드 1차', op1.join('\n'));
  type('학생 G코드 2차', op2.join('\n').replace('G01 X20.', 'G01 X19.'));
  await press(ANSWER);
  await press('정답 검사');
  await press(STUDENT);
  await press('채점');
  expect(verdict('학생')).toHaveTextContent('불합격');
  // 잘못 쓴 줄을 먼저 가리키고, 그 때문에 틀린 곳이 다음이다
  expect(screen.getByRole('button', { name: /^2차 \d+행: 정답과 다르게 썼습니다/ })).toBeInTheDocument();
  await press('다음 ›');
  expect(screen.getByRole('button', { name: /더 깎음 – 2차/ })).toBeInTheDocument();
  expect(within(visible('학생')).getByRole('button', { name: '2차' })).toHaveAttribute('aria-pressed', 'true');
  expect(visible('학생').querySelector('.bad')).toHaveTextContent('더 깎음');
});

it('시간을 줄이는 추천을 코드 옆에 적고 하나씩 넘겨 본다', async () => {
  render(<GraderApp />);
  type('모의 정답 G코드', MILL);
  type('학생 G코드', MILL.replaceAll('F100.0', 'F60.0'));
  await press(ANSWER);
  await press('정답 검사');
  const answer = within(visible('모의 정답'));
  expect(shown('모의 정답', 28)).toHaveTextContent(
    /^깎는 것이 없는 길 · 2줄 함께 바꾸기 · .*28−G1 Z-4\.0 F100\.0\+G0 Z-4\.0$/,
  );
  expect(answer.getByRole('button', { name: '‹ 이전' })).toBeDisabled();
  await press('다음 ›');
  await press('다음 ›');
  expect(answer.getByRole('button', { name: /28~30행: 깎는 것이 없는 길.*G00/ })).toBeInTheDocument();
  const area = screen.getByLabelText<HTMLTextAreaElement>('모의 정답 G코드');
  // 줄을 누르면 입력 칸에서 그 줄을 고칠 수 있고, 다시 표시로 돌아온다
  expect(area.closest('[hidden]')).not.toBeNull();
  await userEvent.click(shown('모의 정답', 28).querySelector('code')!);
  expect(area.closest('[hidden]')).toBeNull();
  expect(area.value.slice(area.selectionStart, area.selectionEnd)).toBe('G1 Z-4.0 F100.0');
  await press('표시 보기');
  expect(area.closest('[hidden]')).not.toBeNull();
  expect(answer.queryByText(/이송을 정답만큼/)).toBeNull();
  await press(STUDENT);
  await press('채점');
  const student = within(visible('학생'));
  expect(shown('학생', 28)).toHaveTextContent('정답만큼 빠르게');
  expect(student.queryByText(/이송이 느립니다/)).toBeNull();
  expect(verdict('학생')).toHaveTextContent('합격');
});

it.each([
  ['밀링', 29],
  ['선반', 30],
])(
  '%s: 공개도면을 고르면 정답을 넣고 검사까지 한다',
  async (machine, count) => {
    render(<GraderApp />);
    await press(machine);
    await press('공개도면 고르기');
    expect(within(visible('도면으로 정답 만들기')).getAllByRole('button', { name: /^\d+번$/ })).toHaveLength(count);
    await press('3번');
    await waitFor(() => expect(verdict('모의 정답')).toHaveTextContent('정답으로 쓸 수 있습니다'), {
      timeout: 20_000,
    });
    // 도면에서 만든 정답에는 추천할 것도, 되돌릴 것도 없다
    expect(visible('모의 정답')).not.toHaveTextContent('추천');
    // 만든 그대로면 묻지 않고 다음 도면으로 바꾼다
    await press('① 소재·공구·도면');
    await press('공개도면 고르기');
    await press('1번');
    expect(screen.queryByRole('dialog')).toBeNull();
  },
  30_000,
);

it('추천을 정답에 모두 넣고, 되돌릴 수 있다', async () => {
  render(<GraderApp />);
  type('모의 정답 G코드', MILL);
  type('학생 G코드', MILL);
  await press(ANSWER);
  await press('정답 검사');
  const answer = screen.getByLabelText<HTMLTextAreaElement>('모의 정답 G코드');
  await press('추천 모두 적용');
  expect(answer.value).toContain('G98 G81 Z-3.0 R3.0 F100.0');
  expect(verdict('모의 정답')).toHaveTextContent('정답으로 쓸 수 있습니다');
  expect(screen.queryByRole('button', { name: '추천 모두 적용' })).toBeNull();
  // 교재 방식으로 쓴 학생도 결과물이 같으니 합격이다
  await press(STUDENT);
  await press('채점');
  expect(verdict('학생')).toHaveTextContent(/^합격/);
  // 학생 G코드는 대신 고치지 않는다
  expect(screen.queryByRole('button', { name: '추천 모두 적용' })).toBeNull();

  await press(ANSWER);
  await press('방금 적용한 것 되돌리기');
  expect(answer.value).toBe(MILL);
  expect(screen.queryByRole('button', { name: '방금 적용한 것 되돌리기' })).toBeNull();
  await press(STUDENT);
  expect(verdict('학생')).toBeNull();
});

it('추천을 하나씩 적용하거나 무시하고, 무시한 것은 모두 적용에서 뺀다', async () => {
  render(<GraderApp />);
  type('모의 정답 G코드', MILL);
  type('학생 G코드', MILL);
  await press(ANSWER);
  await press('정답 검사');
  const area = screen.getByLabelText<HTMLTextAreaElement>('모의 정답 G코드'),
    row = (n: number) => area.value.split('\n')[n - 1];
  const old8 = row(8),
    old18 = row(18);
  await press('8행 추천 무시');
  expect(screen.queryByRole('button', { name: '8행 추천 적용' })).toBeNull();
  expect(visible('모의 정답')).toHaveTextContent('무시한 추천 1개');
  // 함께 바꿔야 하는 줄은 한 번에 바뀐다
  expect(shown('모의 정답', 31)).toHaveTextContent('28행과 함께 바뀝니다');
  await press('28행 추천 적용');
  expect(row(28)).toBe('G0 Z-4.0');
  expect(row(31)).toMatch(/F100\.0$/);
  expect(row(18)).toBe(old18);
  // 다시 검사한 뒤에도 무시한 추천은 돌아오지 않는다
  expect(screen.queryByRole('button', { name: '8행 추천 적용' })).toBeNull();
  await press('추천 모두 적용');
  expect(row(8)).toBe(old8);
  expect(row(18)).toContain('R3.0');

  await press('다시 보기');
  expect(screen.getByRole('button', { name: '8행 추천 적용' })).toBeInTheDocument();
  // 적용한 차례의 반대로 하나씩 되돌린다
  await press('방금 적용한 것 되돌리기');
  expect(row(18)).toBe(old18);
  expect(row(28)).toBe('G0 Z-4.0');
  await press('방금 적용한 것 되돌리기');
  expect(area.value).toBe(MILL);

  // 학생 G코드는 고치지 않고 무시만 한다
  await press(STUDENT);
  await press('채점');
  const student = within(visible('학생'));
  expect(student.queryByRole('button', { name: /추천 적용$/ })).toBeNull();
  await userEvent.click(student.getByRole('button', { name: '8행 추천 무시' }));
  expect(visible('학생')).toHaveTextContent('무시한 추천 1개');
  expect(verdict('학생')).toHaveTextContent(/^합격/);
});

it('고른 도면을 정답과 학생 화면에서도 본다', async () => {
  render(<GraderApp />);
  await press('선반');
  await press(ANSWER);
  expect(within(visible('모의 정답')).queryByRole('button', { name: '도면' })).toBeNull();
  await press('① 소재·공구·도면');
  await press('공개도면 고르기');
  await press('1번');
  await waitFor(() => expect(verdict('모의 정답')).not.toBeNull(), { timeout: 20_000 });
  const answer = within(visible('모의 정답'));
  expect(answer.getByRole('button', { name: '3D 모형' })).toHaveAttribute('aria-pressed', 'true');
  await press('도면');
  expect(answer.getByRole('img', { name: '연습용 도면' })).toBeVisible();
  await press(STUDENT);
  expect(within(visible('학생')).getByRole('img', { name: '연습용 도면' })).toBeVisible();
}, 30_000);

it('드릴 지름이 도면과 다르면, 정답 화면으로 넘어가도 알림이 보인다', async () => {
  render(<GraderApp />);
  const drill = screen.getByLabelText('공구 2 지름');
  await userEvent.clear(drill);
  await userEvent.type(drill, '6{Enter}');
  await press('공개도면 고르기');
  await press('1번');
  await waitFor(() => expect(visible('모의 정답')).toHaveTextContent('구멍은 Ø8인데 드릴은 Ø6'), { timeout: 20_000 });
}, 30_000);

it.each([
  ['밀링', 'milling', '모의 정답 G코드'],
  ['선반', 'turning', '모의 정답 G코드 2차'],
] as const)('%s만 있는 채점기에는 기계를 고르는 단추가 없다', (name, machine, area) => {
  render(<GraderApp machines={[machine]} />);
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(`${name} G코드 채점기`);
  expect(screen.queryByRole('group', { name: '기계 선택' })).toBeNull();
  expect(screen.getByLabelText(area)).toBeInTheDocument();
  expect(screen.getAllByRole('region', { name: '도면으로 정답 만들기' })).toHaveLength(1);
});

it('학생이 틀린 줄 밑에 정답의 줄을 보여 준다', async () => {
  render(<GraderApp />);
  const code = milling[1].join('\n'),
    right = 'G2 X68.536 Y5.465 R5.0',
    at = code.lastIndexOf(right),
    row = code.slice(0, at).split('\n').length;
  type('모의 정답 G코드', code);
  type('학생 G코드', code.slice(0, at) + 'G2 X68.536 Y5.465 R532.0' + code.slice(at + right.length));
  await press(ANSWER);
  await press('정답 검사');
  await press(STUDENT);
  await press('채점');
  expect(verdict('학생')).toHaveTextContent('불합격');
  expect(shown('학생', row)).toHaveTextContent(/−G2 X68\.536 Y5\.465 R532\.0더 깎음.*\+G2 X68\.536 Y5\.465 R5\.0정답$/);
  // 학생 G코드는 그대로다
  expect(screen.getByLabelText<HTMLTextAreaElement>('학생 G코드').value).toContain('R532.0');
});

it('다른 줄에서 드러난 실수도 잘못 쓴 줄과 빠뜨린 줄을 가리킨다', async () => {
  render(<GraderApp />);
  const lines = MILL.split('\n'),
    drill = lines.findIndex((l) => l.includes('G83'));
  type('모의 정답 G코드', MILL);
  type('학생 G코드', lines.toSpliced(drill, 1).join('\n'));
  await press(ANSWER);
  await press('정답 검사');
  await press(STUDENT);
  await press('채점');
  expect(within(visible('학생')).getByRole('button', { name: `${drill}행 다음에 빠뜨린 줄이 있습니다` })).toBeVisible();
  expect(shown('학생', drill).querySelector('.new')).toHaveTextContent(/G83.*빠뜨린 줄$/);
  expect(shown('학생', drill).querySelector('.old')).toBeNull();
});

const setNumber = async (label: string, value: string) => {
  const field = screen.getAllByLabelText(label).find((f) => !f.closest('[hidden]'))!;
  await userEvent.clear(field);
  await userEvent.type(field, `${value}{Enter}`);
};
const toolRows = () =>
  within(visible('공구'))
    .getAllByRole('row')
    .slice(1)
    .map(
      (r) =>
        [...r.querySelectorAll('input')].map((f) => f.value).join('/') +
        r.lastElementChild!.previousElementSibling!.textContent,
    );

it.each([
  ['밀링', MILL, '', ['1/3정답', '3/8정답', '5/10정답학생']],
  ['선반', turning[0].op1.join('\n'), ' 1차', ['1정답', '3', '5정답', '7']],
])('%s: 공구마다 어느 G코드가 쓰는지 보여 준다', async (machine, code, op, rows) => {
  render(<GraderApp />);
  await press(machine);
  type(`모의 정답 G코드${op}`, code);
  if (machine === '밀링') type('학생 G코드', 'T05 M06');
  expect(toolRows()).toEqual(rows);
});

it('학생만 쓰는 공구는 채점 화면에서 넣고 바로 다시 채점한다', async () => {
  render(<GraderApp />);
  type('모의 정답 G코드', MILL);
  type('학생 G코드', MILL.replaceAll('T05', 'T07').replaceAll('H05', 'H07'));
  await press(ANSWER);
  await press('정답 검사');
  await press(STUDENT);
  await press('채점');
  expect(verdict('학생')).toHaveTextContent('불합격');
  const add = within(within(visible('학생')).getByRole('group', { name: 'T07 추가' }));
  // 정답에만 있는 공구를 먼저 골라 둔다
  expect(add.getByLabelText('T07 종류')).toHaveDisplayValue('엔드밀');
  expect(visible('학생')).not.toHaveTextContent('가공하지 않았습니다');
  await userEvent.click(add.getByRole('button', { name: '추가하고 다시 채점' }));
  expect(verdict('학생')).toHaveTextContent(/^합격/);
  await press('① 소재·공구·도면');
  expect(toolRows()).toEqual(['1/3정답학생', '3/8정답학생', '5/10정답', '7/10학생']);
});

it('선반도 학생이 더 쓴 공구를 넣고 채점한다', async () => {
  render(<GraderApp />);
  await press('선반');
  const [op1, op2] = [turning[0].op1.join('\n'), turning[0].op2.join('\n')];
  type('모의 정답 G코드 1차', op1);
  type('모의 정답 G코드 2차', op2);
  type('학생 G코드 1차', op1);
  type('학생 G코드 2차', op2.replaceAll('T0100', 'T0200').replaceAll('T0101', 'T0202'));
  await press(ANSWER);
  await press('정답 검사');
  await press(STUDENT);
  await press('채점');
  expect(verdict('학생')).toHaveTextContent('불합격');
  await press('추가하고 다시 채점');
  expect(verdict('학생')).toHaveTextContent(/^합격/);
});

it('공구 번호가 겹치면 그 줄에 알리고, 고칠 때까지 검사하지 않는다', async () => {
  render(<GraderApp />);
  type('모의 정답 G코드', MILL);
  await press('+ 공구 추가');
  await setNumber('공구 4 번호', '5');
  expect(toolRows().filter((r) => r.includes('번호가 겹칩니다'))).toHaveLength(2);
  await press(ANSWER);
  expect(screen.getByRole('button', { name: '정답 검사' })).toBeDisabled();
  await press('공구 고치기');
  await press('공구 4 삭제');
  await press(ANSWER);
  await press('정답 검사');
  expect(verdict('모의 정답')).toHaveTextContent('정답으로 쓸 수 있습니다');
});

it('직접 쓴 정답은 공구를 바꿔 모양이 달라지면 알린다', async () => {
  render(<GraderApp />);
  type('모의 정답 G코드', MILL);
  await press(ANSWER);
  await press('정답 검사');
  expect(visible('모의 정답')).not.toHaveTextContent('앞의 검사와 달라졌습니다');
  await press('① 소재·공구·도면');
  await setNumber('공구 3 지름', '8');
  await press(ANSWER);
  expect(verdict('모의 정답')).toBeNull();
  await press('정답 검사');
  expect(visible('모의 정답')).toHaveTextContent('앞의 검사와 달라졌습니다');
});

it('도면에서 만든 정답은 공구를 바꾸면 그 공구로 다시 만든다', async () => {
  render(<GraderApp />);
  await press('공개도면 고르기');
  await press('1번');
  await waitFor(() => expect(verdict('모의 정답')).not.toBeNull(), { timeout: 20_000 });
  const area = screen.getByLabelText<HTMLTextAreaElement>('모의 정답 G코드'),
    first = area.value;
  await press('① 소재·공구·도면');
  // 정답이 쓰지 않는 공구를 더하면 다시 검사하지 않아도 된다
  await press('+ 공구 추가');
  expect(screen.getAllByRole('button', { name: STUDENT })[0]).toBeEnabled();
  await setNumber('공구 3 번호', '9');
  await waitFor(() => expect(area.value).toContain('T09'), { timeout: 20_000 });
  expect(area.value).not.toBe(first);
  // 보던 화면에 머문다
  expect(visible('도면으로 정답 만들기')).toHaveTextContent('바뀐 공구로 ② 모의 정답의 G코드를 다시 만들었습니다');
  await press(ANSWER);
  expect(verdict('모의 정답')).toHaveTextContent('정답으로 쓸 수 있습니다');
}, 30_000);
