import { z } from 'zod';
import { commandSchema, fileListSchema, selectionSchema, connectionSchema, discoveredSchema, type Activity } from './model';

export class ApiError extends Error {
  constructor(public kind: 'network' | 'unauthorized' | 'server' | 'contract', message: string) { super(message); }
}
export class DashboardApi {
  constructor(public readonly demo: boolean, private transport: typeof fetch = fetch) {}
  private url(path: string) {
    const url = new URL('/api/' + path, window.location.origin);
    if (this.demo) url.searchParams.set('demo', '1');
    return url;
  }
  private async request(path: string, init: RequestInit = {}): Promise<unknown> {
    const controller = init.signal ? null : new AbortController();
    const timeout = controller ? setTimeout(() => controller.abort(), init.method ? 90000 : 30000) : undefined;
    try { return await this.send(path, { ...init, signal: init.signal || controller!.signal }); }
    finally { clearTimeout(timeout); }
  }
  private async send(path: string, init: RequestInit): Promise<unknown> {
    let response: Response;
    const transport = this.transport;
    try { response = await transport(this.url(path), { credentials: 'same-origin', cache: 'no-store', ...init }); }
    catch { throw new ApiError('network', init.method ? 'Connection interrupted. The request may have reached the printer; inspect it before trying again.' : 'Cannot reach the dashboard host.'); }
    if (response.status === 401) throw new ApiError('unauthorized', 'Sign in to access this workshop.');
    let data: unknown;
    try { data = await response.json(); }
    catch { throw new ApiError('contract', 'The host returned an unreadable response.'); }
    if (!response.ok) {
      const error = z.object({ error: z.object({ message: z.string() }) }).safeParse(data);
      throw new ApiError('server', error.success ? error.data.error.message : `Host returned HTTP ${response.status}.`);
    }
    return data;
  }
  private post(path: string, body: unknown) {
    return this.request(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  }
  private connectionAccess() {
    if (this.demo) throw new ApiError('server', 'Connection settings are available only in the real workshop.');
  }
  async connections() {
    this.connectionAccess();
    return z.object({ printers: z.array(connectionSchema) }).parse(await this.request('printers')).printers;
  }
  async discoverPrinters() {
    this.connectionAccess();
    return z.object({ found: z.array(discoveredSchema) }).parse(await this.post('discover', {})).found;
  }
  async saveConnection(record: unknown) {
    this.connectionAccess();
    return z.object({ printer: connectionSchema }).parse(await this.post('printers', record)).printer;
  }
  async testConnection(record: unknown) {
    this.connectionAccess();
    return z.object({ ok: z.boolean(), message: z.string().optional(), state: z.string().optional() }).parse(await this.post('test', record));
  }
  async removeConnection(id: string) {
    this.connectionAccess();
    return z.object({ deleted: z.boolean() }).parse(await this.request(`printers/${encodeURIComponent(id)}`, { method: 'DELETE' }));
  }
  fleet(signal: AbortSignal) { return this.request('fleet', { signal }); }
  async login(password: string) { await this.post('session', { password }); }
  async command(request: { id: string; ci_id: string; job_token: string | null; action: string; request_id: string }) {
    return z.object({ command: commandSchema }).parse(await this.post('commands', request)).command;
  }
  async controls(ci: string, enabled: boolean) { await this.post(`equipment/${encodeURIComponent(ci)}/controls`, { enabled }); }
  async saveEquipment(ci: string | null, record: unknown) { await this.post(ci ? `equipment/${encodeURIComponent(ci)}` : 'equipment', record); }
  async handoff(id: string, release: boolean) { await this.post(`connections/${encodeURIComponent(id)}`, { release }); }
  async activity(): Promise<Activity[]> {
    return z.object({ events: z.array(z.object({ id: z.number(), at: z.number(), name: z.string(), kind: z.string(), data: z.record(z.string(), z.unknown()) })) }).parse(await this.request('events')).events;
  }
  exportInventory() { return this.request('inventory/export'); }
  async previewInventory(doc: unknown) { return z.object({ summary: z.string() }).parse(await this.post('inventory/preview', doc)).summary; }
  async importInventory(doc: unknown) { await this.post('inventory/import', doc); }
  async files(ci: string) { return fileListSchema.parse(await this.request(`files/${encodeURIComponent(ci)}`)); }
  async prepare(ci: string, path: string) { return selectionSchema.parse(await this.post(`files/${encodeURIComponent(ci)}/prepare`, { path })); }
  async start(ci: string, request: unknown) {
    return z.object({ command: commandSchema }).parse(await this.post(`files/${encodeURIComponent(ci)}/start`, request)).command;
  }
  async resolveStart(ci: string, requestId: string) { await this.post(`files/${encodeURIComponent(ci)}/resolve`, { request_id: requestId, confirmed_not_started: true }); }
  async upload(ci: string, file: File) {
    return z.object({ path: z.string() }).parse(await this.request(`files/${encodeURIComponent(ci)}/upload?name=${encodeURIComponent(file.name)}`, {
      method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: file
    }));
  }
}
export function newRequestId() {
  return typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, '0')).join('');
}
