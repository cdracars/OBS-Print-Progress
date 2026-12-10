import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { DashboardApi } from '../api';
import { FleetClient } from '../fleet-client';
import { fleetSchema } from '../model';
import { wireFleet } from '../test/fixtures';
import { EquipmentDialog } from './EquipmentDialog';

beforeAll(() => { HTMLDialogElement.prototype.showModal = function () { this.open = true; }; });
afterEach(cleanup);
it('preserves an owner draft through polling and saves the operator entry', async () => {
  let saved: unknown;
  const api = new DashboardApi(false, async (_url, init) => { saved = JSON.parse(String(init?.body)); return new Response('{}'); });
  const client = new FleetClient(async () => wireFleet()); await client.refresh();
  const equipment = fleetSchema.parse(wireFleet()).printers[0];
  const session = { api, client, state: client.getSnapshot(), now: 1000, demo: false, notify: vi.fn() };
  const onClose = vi.fn();
  const props = { equipment, allEquipment: [equipment], session, onClose };
  const view = render(<EquipmentDialog {...props} />);
  await userEvent.type(screen.getByRole('textbox', { name: 'Owner' }), 'Workshop owner');
  view.rerender(<EquipmentDialog {...props} equipment={{ ...equipment, owner: 'An incoming value' }} session={{ ...session, now: 2000 }} />);
  expect((screen.getByRole('textbox', { name: 'Owner' }) as HTMLInputElement).value).toBe('Workshop owner');
  await userEvent.click(screen.getByRole('button', { name: 'Save record' }));
  await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  expect(saved).toMatchObject({ owner: 'Workshop owner', name: 'Test printer' });
});
