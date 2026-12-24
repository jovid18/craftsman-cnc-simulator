import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NumberField } from './NumberField';

it('다 쓴 뒤에만 값을 넘기고, 비우면 앞의 값으로 돌아간다', async () => {
  const onCommit = vi.fn();
  render(<NumberField aria-label="깊이" value={30} onCommit={onCommit} />);
  const input = screen.getByLabelText('깊이');
  await userEvent.clear(input);
  await userEvent.type(input, '25');
  expect(onCommit).not.toHaveBeenCalled();
  await userEvent.keyboard('{Enter}');
  expect(onCommit).toHaveBeenCalledExactlyOnceWith(25);
  await userEvent.clear(input);
  await userEvent.tab();
  expect(onCommit).toHaveBeenCalledOnce();
  expect(input).toHaveValue(30);
});
