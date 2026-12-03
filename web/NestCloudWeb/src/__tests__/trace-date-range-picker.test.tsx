import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { TraceDateRangePicker } from '../modules/system/components/TraceDateRangePicker';

const today = '2026-12-03';

it('commits a chronological inclusive range only after two date selections', async () => {
  const user = userEvent.setup();
  const onChange = vi.fn();
  render(<TraceDateRangePicker value={{}} today={today} onChange={onChange} />);

  const trigger = screen.getByRole('button', { name: '日期范围' });
  await user.click(trigger);
  const calendar = within(screen.getByRole('dialog', { name: '选择日期范围' }));
  expect(calendar.getByRole('button', { name: today })).toHaveFocus();
  expect(calendar.getByRole('button', { name: today })).toHaveAttribute('aria-current', 'date');
  expect(calendar.getByRole('button', { name: '2026-12-04' })).toBeDisabled();
  expect(calendar.getByRole('button', { name: '下个月' })).toBeDisabled();
  await user.click(calendar.getByRole('button', { name: today }));
  expect(onChange).not.toHaveBeenCalled();
  expect(calendar.getByRole('status')).toHaveTextContent('选择结束日期');
  await user.click(calendar.getByRole('button', { name: '2026-12-01' }));
  expect(onChange).toHaveBeenCalledExactlyOnceWith({ startDate: '2026-12-01', endDate: today });
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(trigger).toHaveFocus();
});

it('discards a partial selection on Escape and allows choosing the same day by keyboard', async () => {
  const user = userEvent.setup();
  const onChange = vi.fn();
  render(<TraceDateRangePicker value={{}} today={today} onChange={onChange} />);
  const trigger = screen.getByRole('button', { name: '日期范围' });
  await user.click(trigger);
  await user.keyboard('{ArrowLeft}{Enter}{Escape}');
  expect(onChange).not.toHaveBeenCalled();
  expect(trigger).toHaveFocus();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  await user.keyboard('{Enter}{PageUp}');
  expect(screen.getByRole('button', { name: '2026-11-03' })).toHaveFocus();
  await user.keyboard('{Enter}{Enter}');
  expect(onChange).toHaveBeenCalledExactlyOnceWith({
    startDate: '2026-11-03',
    endDate: '2026-11-03',
  });
});

it('reflects a saved range and clears it from the calendar', async () => {
  const user = userEvent.setup();
  const onChange = vi.fn();
  render(
    <TraceDateRangePicker
      value={{ startDate: '2026-12-01', endDate: today }}
      today={today}
      onChange={onChange}
    />,
  );
  const trigger = screen.getByRole('button', { name: '日期范围' });
  await user.click(trigger);
  expect(
    screen.getByRole('button', { name: '2026-12-02' }).closest('[role="gridcell"]'),
  ).toHaveAttribute('aria-selected', 'true');
  await user.click(screen.getByRole('button', { name: '清除日期' }));
  expect(onChange).toHaveBeenCalledExactlyOnceWith({});
  expect(trigger).toHaveFocus();
});
