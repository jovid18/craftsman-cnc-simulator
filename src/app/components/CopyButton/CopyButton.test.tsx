import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CopyButton } from './CopyButton';

it('복사하면 됐다고 알린다', async () => {
  const user = userEvent.setup();
  render(<CopyButton getText={() => 'G00 X0'} />);
  await user.click(screen.getByRole('button', { name: '복사' }));
  expect(await screen.findByRole('button', { name: '복사됨 ✓' })).toBeInTheDocument();
  expect(await navigator.clipboard.readText()).toBe('G00 X0');
});

it('복사하지 못하면 그 사실을 알린다', async () => {
  const user = userEvent.setup();
  vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('거부'));
  render(<CopyButton getText={() => 'x'} />);
  await user.click(screen.getByRole('button'));
  expect(await screen.findByText('복사하지 못했습니다')).toBeInTheDocument();
});
