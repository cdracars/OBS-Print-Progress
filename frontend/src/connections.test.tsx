import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { DashboardApi } from './api';
import { FleetClient } from './fleet-client';
import { connectionSchema } from './model';
import { wireFleet } from './test/fixtures';
import { ConnectionEditor } from './connections';
beforeAll(() => { HTMLDialogElement.prototype.showModal = function () { this.open = true; }; });
afterEach(cleanup);
it('preserves a saved credential and advanced settings while testing and saving an edited address', async () => {
  const record = connectionSchema.parse({ id:'bambu-test', name:'Bambu fixture', type:'bambu', ip:'old.example', serial:'TESTSERIAL', model:'A1 mini', accessCode:'********', updateInterval:7000, debug:true, flipHorizontal:true });
  const sent: Array<{path:string; body:Record<string,unknown>}> = [];
  const api = new DashboardApi(false, async (input, init) => {
    const path = new URL(String(input)).pathname;
    const body = JSON.parse(String(init?.body)); sent.push({path,body});
    return new Response(JSON.stringify(path.endsWith('/test') ? {ok:true,state:'standby'} : {printer:{...record,ip:body.ip}}));
  });
  const client = new FleetClient(async () => wireFleet()); await client.refresh();
  const saved = vi.fn(async () => {});
  render(<ConnectionEditor connection={record} session={{api,client,state:client.getSnapshot(),now:Date.now(),demo:false,notify:vi.fn()}} onClose={vi.fn()} onSaved={saved} />);
  const form = screen.getByRole('dialog');
  const password = within(form).getByLabelText('LAN access code');
  expect((password as HTMLInputElement).value).toBe('');
  const address = within(form).getByLabelText('IP address or hostname');
  await userEvent.clear(address); await userEvent.type(address,'new.example');
  await userEvent.click(within(form).getByRole('button',{name:'Test connection'}));
  await screen.findByText('Connected · standby');
  expect(sent[0].body).toMatchObject({originalId:'bambu-test',id:'bambu-test',ip:'new.example',accessCode:'********',serial:'TESTSERIAL',model:'A1 mini',updateInterval:7000,debug:true,flipHorizontal:true});
  await userEvent.click(within(form).getByRole('button',{name:'Save connection'}));
  await waitFor(() => expect(saved).toHaveBeenCalledOnce());
  expect(sent.map(request => request.path)).toEqual(['/api/test','/api/printers']);
});

it('keeps simulation away from saved credentials and network discovery', async () => {
  const transport = vi.fn(); const api = new DashboardApi(true, transport);
  await expect(api.connections()).rejects.toThrow('real workshop');
  await expect(api.discoverPrinters()).rejects.toThrow('real workshop');
  await expect(api.saveConnection({})).rejects.toThrow('real workshop');
  await expect(api.testConnection({})).rejects.toThrow('real workshop');
  await expect(api.removeConnection('test')).rejects.toThrow('real workshop');
  expect(transport).not.toHaveBeenCalled();
});
