import { act, cleanup, render, screen, within, waitFor } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import userEvent from '@testing-library/user-event';
import { App } from './App';
import { DashboardApi } from './api';
import { FleetClient } from './fleet-client';
import { wireFleet } from './test/fixtures';

afterEach(cleanup);
it('keeps retired printers in equipment without counting them in the live fleet or attention', async () => {
  const raw = wireFleet();
  const retired = structuredClone(raw.printers[0]);
  retired.ci_id = 'ci-retired'; retired.id = 'retired'; retired.name = 'Former printer';
  retired.lifecycle = 'retired'; retired.configured = false; retired.connection.state = 'offline';
  raw.printers.push(retired);
  const client = new FleetClient(async () => raw); await client.refresh();
  render(<App api={new DashboardApi(false)} client={client} />);
  const summary = within(screen.getByRole('region', { name: 'Fleet summary' }));
  expect(within(summary.getByRole('button', { name: 'All printers' })).getByText('1')).toBeTruthy();
  expect(screen.getByText('No printers need review')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Former printer' })).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: /Equipment/ }));
  expect(screen.getByRole('heading', { name: 'Former printer' })).toBeTruthy();
  expect(screen.getByText('retired')).toBeTruthy();
});

it('shows one host problem while preserving last-known fleet counts on connection loss', async () => {
  let offline = false;
  const client = new FleetClient(async () => { if (offline) throw new TypeError('Connection refused'); return wireFleet(); });
  await client.refresh();
  render(<App api={new DashboardApi(false)} client={client} />);
  expect(within(screen.getByLabelText('Printing now')).getByText('1')).toBeTruthy();
  await act(async () => { await client.refresh(); });
  offline = true;
  await act(async () => { await client.refresh(); });
  expect(screen.getByRole('alert').textContent).toContain('Dashboard host');
  expect(within(screen.getByLabelText('Printing now')).getByText('1')).toBeTruthy();
  expect(screen.getByRole('button', { name: /Dashboard host disconnected/ }).textContent).toContain('1');
  expect(screen.getByText('Host disconnected')).toBeTruthy();
});

it('opens the exact printers counted by each summary, then opens a selected printer', async () => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  const raw = wireFleet();
  const ready = structuredClone(raw.printers[0]);
  ready.ci_id = 'ci-ready'; ready.id = 'ready'; ready.name = 'Ready printer'; ready.job.state = 'complete';
  const offline = structuredClone(ready);
  offline.ci_id = 'ci-offline'; offline.id = 'offline'; offline.name = 'Offline printer'; offline.connection.state = 'offline';
  raw.printers.push(ready, offline);
  const otherPrinting = { ...structuredClone(raw.printers[0]), ci_id: 'ci-printing-2', id: 'printing-2', name: 'Other printing printer' };
  const otherReady = { ...structuredClone(ready), ci_id: 'ci-ready-2', id: 'ready-2', name: 'Other ready printer' };
  raw.printers.push(otherPrinting, otherReady);
  const client = new FleetClient(async () => raw); await client.refresh();
  render(<App api={new DashboardApi(false)} client={client} />);
  await userEvent.hover(screen.getByRole('button', { name: 'Printing now' }));
  expect(screen.getByRole('tooltip').textContent).toContain('Test printer');
  expect(screen.getByRole('tooltip').textContent).not.toContain('Ready printer');
  await userEvent.click(screen.getByRole('button', { name: 'Click to open' }));
  let group = screen.getByRole('dialog', { name: 'Printing now' });
  expect(within(group).getByRole('button', { name: /Test printer/ })).toBeTruthy();
  expect(within(group).queryByRole('button', { name: /Ready printer/ })).toBeNull();
  await userEvent.click(within(group).getByRole('button', { name: 'Close Printing now' }));
  await userEvent.click(within(screen.getByRole('region', { name: 'Fleet summary' })).getByRole('button', { name: 'Ready / finished' }));
  group = screen.getByRole('dialog', { name: 'Ready / finished' });
  expect(within(group).getByRole('button', { name: /Ready printer/ })).toBeTruthy();
  expect(within(group).queryByRole('button', { name: /Offline printer/ })).toBeNull();
  await userEvent.click(within(group).getByRole('button', { name: /Ready printer/ }));
  expect(screen.getByRole('dialog', { name: 'Ready printer' })).toBeTruthy();
});

it.each(['All printers', 'Printing now', 'Ready / finished'])('opens a single printer directly from %s', async label => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  const raw = wireFleet();
  if (label === 'Ready / finished') raw.printers[0].job.state = 'complete';
  const client = new FleetClient(async () => raw); await client.refresh();
  render(<App api={new DashboardApi(false)} client={client} />);
  await userEvent.click(within(screen.getByRole('region', { name: 'Fleet summary' })).getByRole('button', { name: label }));
  expect(screen.getByRole('dialog', { name: 'Test printer' })).toBeTruthy();
  expect(screen.getAllByRole('dialog')).toHaveLength(1);
  expect(screen.queryByText(/Select a printer to open its details/)).toBeNull();
});

it('keeps one printer dialog and its equipment editor stable across repeated fleet updates', async () => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  const raw = wireFleet();
  const client = new FleetClient(async () => raw); await client.refresh();
  render(<App api={new DashboardApi(false)} client={client} />);
  await userEvent.click(screen.getByRole('button', { name: 'Test printer' }));
  await userEvent.click(screen.getByRole('button', { name: 'Equipment record' }));
  const editor = screen.getByRole('dialog', { name: 'Edit Test printer' });
  await userEvent.type(within(editor).getByRole('textbox', { name: 'Owner' }), 'Draft owner');
  for (let poll = 0; poll < 4; poll++) await act(async () => { await client.refresh(); });
  expect(screen.getAllByRole('dialog')).toHaveLength(2);
  expect(screen.getByRole('dialog', { name: 'Edit Test printer' })).toBe(editor);
  expect((within(editor).getByRole('textbox', { name: 'Owner' }) as HTMLInputElement).value).toBe('Draft owner');
  await userEvent.click(within(editor).getByRole('button', { name: 'Cancel' }));
  expect(screen.getAllByRole('dialog')).toHaveLength(1);
  await userEvent.click(screen.getByRole('button', { name: 'Close Test printer' }));
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('opens saved connection settings inside the dashboard from printer details', async () => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  const api = new DashboardApi(false, async () => new Response(JSON.stringify({printers:[{id:'printer',name:'Test printer',type:'klipper',ip:'printer.example',updateInterval:5000}]})));
  const client = new FleetClient(async () => wireFleet()); await client.refresh();
  render(<App api={api} client={client} />);
  await userEvent.click(screen.getByRole('button', { name: 'Test printer' }));
  await userEvent.click(screen.getByRole('button', { name: 'Connection settings' }));
  const editor = await screen.findByRole('dialog', { name: 'Connection · Test printer' });
  expect((within(editor).getByRole('textbox', { name: 'IP address or hostname' }) as HTMLInputElement).value).toBe('printer.example');
  expect(screen.getAllByRole('dialog')).toHaveLength(1);
  expect(screen.getByRole('heading', { name: 'Connections, in one place.' })).toBeTruthy();
});

it('reviews a discovered printer before saving and confirms removing its connection', async () => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  let records: Array<Record<string, unknown>> = [{id:'printer',name:'Test printer',type:'klipper',ip:'printer.example'}];
  const writes: Array<{path:string;method:string;body:Record<string,unknown>}> = [];
  const api = new DashboardApi(false, async (input, init) => {
    const path = new URL(String(input)).pathname, method = init?.method || 'GET';
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    if (method !== 'GET') writes.push({path,method,body});
    let result: unknown = {printers:records};
    if (path === '/api/discover') result = {found:[{name:'Prusa fixture',type:'prusalink',ip:'prusa.example',known:false}]};
    else if (method === 'POST') { const printer = {...body,id:'new-prusa'}; records.push(printer); result = {printer}; }
    else if (method === 'DELETE') { records = records.filter(p => p.id !== 'new-prusa'); result = {deleted:true}; }
    return new Response(JSON.stringify(result));
  });
  const client = new FleetClient(async () => wireFleet()); await client.refresh();
  render(<App api={api} client={client} />);
  await userEvent.click(screen.getByRole('button', { name: /Connections & setup/ }));
  await screen.findByRole('article', { name: 'Test printer connection' });
  expect(writes).toHaveLength(0);
  await userEvent.click(screen.getByRole('button', { name: 'Search network' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Set up Prusa fixture' }));
  const editor = screen.getByRole('dialog', { name: 'Add a printer' });
  expect(writes.map(item => item.path)).toEqual(['/api/discover']);
  await userEvent.type(within(editor).getByLabelText('PrusaLink password'),'test-only-password');
  await userEvent.click(within(editor).getByRole('button', { name: 'Save connection' }));
  const card = await screen.findByRole('article', { name: 'Prusa fixture connection' });
  expect(writes[1]).toMatchObject({path:'/api/printers',body:{ip:'prusa.example',type:'prusalink',accessCode:'test-only-password'}});
  await userEvent.click(within(card).getByRole('button', { name: 'Edit connection' }));
  await userEvent.click(screen.getByRole('button', { name: 'Remove connection' }));
  expect(writes).toHaveLength(2);
  const confirmation = screen.getByRole('dialog', { name: 'Remove Prusa fixture connection?' });
  await userEvent.click(within(confirmation).getByRole('button', { name: 'Remove connection' }));
  await waitFor(() => expect(screen.queryByRole('article', { name: 'Prusa fixture connection' })).toBeNull());
  expect(writes[2]).toMatchObject({path:'/api/printers/new-prusa',method:'DELETE'});
});
