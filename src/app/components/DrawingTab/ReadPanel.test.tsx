import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReadResult } from '@/app/models/drawing';
import { ReadPanel } from './ReadPanel';

const label = { s: '35', x: 1, y: 1, w: 1, h: 1, a: 0, used: true };
const read: ReadResult<unknown> = {
  page: { items: [], fills: [], texts: [], W: 1, H: 1 },
  fail: '',
  issues: [{ msg: '치수 2를 보세요' }],
  labels: [label],
  paths: [],
  info: [],
  project: {},
};
const setup = (next: Partial<ReadResult<unknown>> = {}) => {
  const props = { onFix: vi.fn(async () => true), onUndo: vi.fn(), onConfirm: vi.fn(), onFocusLabel: vi.fn() };
  render(<ReadPanel read={{ ...read, ...next }} fixes={[]} confirmed={false} {...props} />);
  return props;
};

it('확인할 곳을 보여 주고 확인을 받는다', async () => {
  const { onConfirm } = setup();
  expect(screen.getByText('확인할 곳이 1개 있습니다.')).toBeInTheDocument();
  expect(screen.getByText('치수 2를 보세요')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: /확인했습니다/ }));
  expect(onConfirm).toHaveBeenCalled();
});

it('숫자를 고치면 넘기고, 그대로 두면 다시 읽지 않는다', async () => {
  const { onFix } = setup();
  const input = screen.getByLabelText('읽은 숫자 1');
  await userEvent.click(input);
  await userEvent.tab();
  expect(onFix).not.toHaveBeenCalled();
  await userEvent.clear(input);
  await userEvent.type(input, '36{Enter}');
  expect(onFix).toHaveBeenCalledExactlyOnceWith(label, '36');
});

it('읽지 못한 도면에는 확인 버튼이 없다', () => {
  setup({ fail: '밀링 도면입니다', issues: [] });
  expect(screen.getByText('밀링 도면입니다', { exact: false })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /G코드/ })).not.toBeInTheDocument();
});

it('고치지 않기로 하면 원래 숫자로 돌아간다', async () => {
  const { onFix } = setup();
  onFix.mockResolvedValue(false);
  const input = screen.getByLabelText('읽은 숫자 1');
  await userEvent.clear(input);
  await userEvent.type(input, '36{Enter}');
  await waitFor(() => expect(input).toHaveValue('35'));
});
