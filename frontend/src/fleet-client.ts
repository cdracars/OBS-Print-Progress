import { ZodError } from 'zod';
import { ApiError } from './api';
import { fleetSchema, type Fleet, type Printer } from './model';

export type ClientState = {
  status: 'starting' | 'connected' | 'disconnected' | 'unauthorized' | 'error';
  fleet: Fleet | null; receivedAt: number | null; error: string | null;
};
export class FleetClient {
  private state: ClientState = { status: 'starting', fleet: null, receivedAt: null, error: null };
  private listeners = new Set<() => void>();
  private pending: Promise<void> | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private controller: AbortController | null = null;
  private active = false;
  private failures = 0;
  private generation = 0;
  constructor(private load: (signal: AbortSignal) => Promise<unknown>, private now = Date.now) {}
  getSnapshot = () => this.state;
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  private update(state: ClientState) { this.state = state; this.listeners.forEach(listener => listener()); }
  refresh = (): Promise<void> => {
    if (this.pending) return this.pending;
    const generation = this.generation;
    const controller = new AbortController(); this.controller = controller;
    const timeout = setTimeout(() => controller.abort(), 8000);
    this.pending = (async () => {
      try {
        const fleet = fleetSchema.parse(await this.load(controller.signal));
        if (generation !== this.generation) return;
        this.failures = 0;
        this.update({ status: 'connected', fleet, receivedAt: this.now(), error: null });
      } catch (error) {
        if (generation !== this.generation) return;
        this.failures++;
        const kind = error instanceof ZodError ? 'contract' : error instanceof ApiError ? error.kind : 'network';
        const status = kind === 'unauthorized' ? 'unauthorized' : kind === 'network' ? 'disconnected' : 'error';
        const message = kind === 'contract' ? 'The host response did not match the dashboard data contract. Last-known values are retained.' : error instanceof Error ? error.message : 'Cannot update the dashboard.';
        this.update({ ...this.state, status, error: message });
      } finally {
        clearTimeout(timeout);
        if (this.controller === controller) { this.pending = null; this.controller = null; }
      }
    })();
    return this.pending;
  };
  start() {
    if (this.active) return;
    this.active = true;
    const generation = this.generation;
    const loop = async () => {
      await this.refresh();
      if (this.active && generation === this.generation) this.timer = setTimeout(loop, Math.min(15000, 2000 * 2 ** Math.min(this.failures, 3)));
    };
    void loop();
  }
  stop() { this.active = false; this.generation++; clearTimeout(this.timer); this.controller?.abort(); this.controller = null; this.pending = null; }
}

export function presentPrinter(printer: Printer, client: ClientState, now: number) {
  const elapsed = client.receivedAt === null ? 0 : Math.max(0, now - client.receivedAt) / 1000;
  const age = printer.connection.age === null ? null : printer.connection.age + elapsed;
  const connected = client.status === 'connected';
  const stale = printer.connection.stale || age === null || age > printer.connection.stale_after;
  const state = connected ? printer.connection.state === 'online' && stale ? 'stale' : printer.connection.state : 'host-unavailable';
  const connectionLabel = state === 'host-unavailable' ? 'Host disconnected' : ({ online: 'Online', offline: 'Offline', stale: 'Stale data', released: 'Connection released' })[state] || 'Unknown connection';
  return { age, state, connectionLabel, lastKnown: !connected, canCommand: connected && state === 'online' };
}
