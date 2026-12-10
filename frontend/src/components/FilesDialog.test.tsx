import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { DashboardApi } from '../api';
import { FleetClient } from '../fleet-client';
import { fleetSchema } from '../model';
import { wireFleet } from '../test/fixtures';
import { FilesDialog } from './FilesDialog';

beforeAll(() => { HTMLDialogElement.prototype.showModal = function () { this.open = true; }; });
afterEach(cleanup);
it('requires file and bed confirmation and does not offer to resend an uncertain start', async () => {
  const raw = wireFleet(); raw.printers[0].job.state = 'complete';
  const fleet = fleetSchema.parse(raw); let starts = 0;
  const api = new DashboardApi(false, async (input, init) => {
    const path = String(input);
    let result: unknown;
    if (path.endsWith('/prepare')) result = { ticket: 'selection', path: 'cube.gcode', printer: 'Test printer', expires_in: 180, plates: [], note: 'Fixture' };
    else if (path.endsWith('/start')) { starts++; result = { command: { request_id: JSON.parse(String(init?.body)).request_id, action: 'start', outcome: 'unknown', message: 'Inspect the printer; delivery is uncertain.' } }; }
    else result = { ci_id: 'ci-printer', name: 'Test printer', files: [{ path: 'cube.gcode', size: 100, modified: 1 }], can_upload: true, can_start: true, controls_enabled: true, reason: '', extensions: '.gcode' };
    return new Response(JSON.stringify(result));
  });
  const client = new FleetClient(async () => raw); await client.refresh();
  const session = { api, client, state: client.getSnapshot(), now: Date.now(), demo: false, notify: vi.fn() };
  render(<FilesDialog printer={fleet.printers[0]} session={session} onClose={vi.fn()} />);
  await userEvent.click(await screen.findByRole('button', { name: 'Review cube.gcode' }));
  await userEvent.click(screen.getByRole('button', { name: 'Start this print' }));
  expect(starts).toBe(0);
  await userEvent.click(screen.getByRole('checkbox', { name: /matches this printer/ }));
  await userEvent.click(screen.getByRole('checkbox', { name: /bed is clear/ }));
  await userEvent.click(screen.getByRole('button', { name: 'Start this print' }));
  await waitFor(() => expect(screen.getByText('unknown')).toBeTruthy());
  expect((screen.getByRole('button', { name: 'Request recorded' }) as HTMLButtonElement).disabled).toBe(true);
  expect(starts).toBe(1);
});
