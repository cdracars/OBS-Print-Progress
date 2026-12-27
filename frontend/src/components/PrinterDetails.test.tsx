import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it } from 'vitest';
import { App } from '../App';
import { DashboardApi } from '../api';
import { FleetClient } from '../fleet-client';
import { wireFleet } from '../test/fixtures';

afterEach(cleanup);

it('resumes a paused job directly with existing equipment notes and no enable step', async () => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  const raw = wireFleet();
  const printer = raw.printers[0];
  printer.job.state = 'paused';
  printer.capabilities.actions = ['resume', 'cancel'];
  printer.capabilities.controls_enabled = false;
  printer.capabilities.can_enable = true;
  const fleet = { ...raw, printers: [{ ...printer, source_notes: { source: 'printers/fixture.md', model: 'Fixture printer', firmware: 'Klipper' } }] };
  const writes: Array<{ path: string; body: Record<string, unknown> }> = [];
  const api = new DashboardApi(false, async (input, init) => {
    const body = JSON.parse(String(init?.body));
    writes.push({ path: new URL(String(input)).pathname, body });
    return new Response(JSON.stringify({ ...body, outcome: 'accepted', message: 'Sent once' }));
  });
  const client = new FleetClient(async () => fleet); await client.refresh();
  render(<App api={api} client={client} />);
  await userEvent.click(screen.getByRole('button', { name: 'Test printer' }));
  expect(screen.getAllByText('Fixture printer')[0]).toBeTruthy();
  expect(screen.getByText('Klipper')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Pause' })).toBeNull();
  await userEvent.click(screen.getByText('Printer information & settings'));
  await userEvent.click(screen.getByRole('button', { name: 'Resume' }));
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(writes[0].body).toMatchObject({ id: 'printer', ci_id: 'ci-printer', job_token: 'job-1', action: 'resume' });
  expect(writes[0].path).toBe('/api/commands');
  expect(screen.queryByText('Enable supervised controls?')).toBeNull();
});
