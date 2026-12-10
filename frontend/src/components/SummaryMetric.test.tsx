import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { SummaryMetric } from './SummaryMetric';
afterEach(cleanup);
it('opens the group from the hover popup action', async () => {
  const onClick = vi.fn();
  render(<SummaryMetric label="Printing now" value={1} foot="in progress" preview={['Test printer']} onClick={onClick} />);
  await userEvent.hover(screen.getByRole('button', { name: 'Printing now' }));
  await userEvent.click(screen.getByText('Click to open'));
  expect(onClick).toHaveBeenCalledOnce();
  expect(screen.queryByRole('tooltip')).toBeNull();
});

it('keeps the popup action available when tabbing from the card', async () => {
  const onClick = vi.fn();
  render(<SummaryMetric label="Printing now" value={1} foot="in progress" preview={['Test printer']} onClick={onClick} />);
  await userEvent.tab();
  await userEvent.tab();
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Click to open' }));
  await userEvent.keyboard('{Enter}');
  expect(onClick).toHaveBeenCalledOnce();
});

it('never previews a zero count, including when an open group becomes empty', async () => {
  const onClick = vi.fn();
  const { rerender } = render(<SummaryMetric label="Printing now" value={0} foot="in progress" preview={[]} onClick={onClick} />);
  const card = screen.getByRole('button', { name: 'Printing now' });
  await userEvent.hover(card);
  expect(screen.queryByRole('tooltip')).toBeNull();
  await userEvent.tab();
  expect(screen.queryByRole('tooltip')).toBeNull();
  rerender(<SummaryMetric label="Printing now" value={1} foot="in progress" preview={['Test printer']} onClick={onClick} />);
  await userEvent.unhover(card); await userEvent.hover(card);
  expect(screen.getByRole('tooltip').textContent).toContain('Test printer');
  rerender(<SummaryMetric label="Printing now" value={0} foot="in progress" preview={[]} onClick={onClick} />);
  expect(screen.queryByRole('tooltip')).toBeNull();
});
