import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { PrinterCard } from './PrinterCard';
import { fleetSchema } from '../model';
import { wireFleet } from '../test/fixtures';
import type { ClientState } from '../fleet-client';

afterEach(cleanup);
it('keeps an opened camera mounted while a live printer card updates', async () => {
  const data = fleetSchema.parse(wireFleet());
  const state: ClientState = { status: 'connected', fleet: data, receivedAt: 1000, error: null };
  const open = vi.fn();
  const props = { printer: data.printers[0], state, now: 1000, compact: false, demo: false, onOpen: open, onFiles: vi.fn() };
  const view = render(<PrinterCard {...props} />);
  await userEvent.click(screen.getByRole('button', { name: 'Open camera' }));
  const camera = screen.getByRole('img', { name: 'Test printer camera' });
  const updated = { ...props.printer, job: { ...props.printer.job, progress: 0.45 } };
  view.rerender(<PrinterCard {...props} printer={updated} now={2000} />);
  expect(screen.getByRole('img', { name: 'Test printer camera' })).toBe(camera);
  expect(screen.getByText('45%')).toBeTruthy();
  await userEvent.click(screen.getByRole('button', { name: 'Test printer' }));
  expect(open).toHaveBeenCalledOnce();
});
