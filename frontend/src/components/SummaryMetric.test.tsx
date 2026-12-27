import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { SummaryMetric } from './SummaryMetric';
afterEach(cleanup);
it('announces the count and opens directly by keyboard', async () => {
 const open = vi.fn();
 render(<SummaryMetric label="Printing now" value={1} foot="in progress" preview={['Test printer']} onClick={open} />);
 await userEvent.tab();
 expect(document.activeElement).toBe(screen.getByRole('button', {name:'Printing now, 1'}));
 await userEvent.keyboard('{Enter}'); expect(open).toHaveBeenCalledOnce();
 expect(screen.queryByRole('tooltip')).toBeNull();
});
it('announces an empty group without an extra popup', async () => {
 render(<SummaryMetric label="Ready" value={0} foot="no active print" preview={[]} onClick={vi.fn()} />);
 await userEvent.hover(screen.getByRole('button', {name:'Ready, 0'}));
 expect(screen.queryByRole('tooltip')).toBeNull();
});
