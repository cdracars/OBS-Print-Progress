import { describe, expect, it } from 'vitest';
import { FleetClient, presentPrinter } from './fleet-client';
import { wireFleet } from './test/fixtures';

describe('fleet connection and observations', () => {
  it('preserves last-known printer state and ages it when the dashboard host disconnects', async () => {
    let clock = 1000, offline = false;
    const client = new FleetClient(async () => {
      if (offline) throw new TypeError('Failed to fetch');
      return wireFleet();
    }, () => clock);
    await client.refresh();
    const before = client.getSnapshot().fleet!;
    offline = true; clock = 21000;
    await client.refresh();
    const disconnected = client.getSnapshot();
    expect(disconnected.status).toBe('disconnected');
    expect(disconnected.fleet).toBe(before);
    expect(disconnected.fleet!.printers[0].connection.state).toBe('online');
    const card = presentPrinter(before.printers[0], disconnected, clock);
    expect(card.connectionLabel).toBe('Host disconnected');
    expect(card.age).toBe(22);
    expect(card.canCommand).toBe(false);
    offline = false; clock = 25000;
    await client.refresh();
    expect(client.getSnapshot().status).toBe('connected');
    expect(presentPrinter(client.getSnapshot().fleet!.printers[0], client.getSnapshot(), clock).age).toBe(2);
  });
  it('rejects a malformed response without replacing trusted printer data', async () => {
    let malformed = false;
    const client = new FleetClient(async () => malformed ? { printers: [{ name: 'wrong target' }] } : wireFleet());
    await client.refresh(); const good = client.getSnapshot().fleet;
    malformed = true; await client.refresh();
    expect(client.getSnapshot().status).toBe('error');
    expect(client.getSnapshot().fleet).toBe(good);
    expect(client.getSnapshot().error).toContain('data contract');
  });
  it('does not let an old request overwrite a newly restarted client', async () => {
    let first: ((value: unknown) => void) | undefined, calls = 0;
    const fresh = wireFleet(); fresh.printers[0].name = 'New session';
    const client = new FleetClient(async () => {
      calls++;
      if (calls === 1) return new Promise(resolve => { first = resolve; });
      return fresh;
    });
    client.start(); client.stop(); client.start();
    await client.refresh();
    first?.(wireFleet());
    await Promise.resolve();
    expect(client.getSnapshot().fleet?.printers[0].name).toBe('New session');
    client.stop();
  });
});
