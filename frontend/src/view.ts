import type { Printer } from './model';
import type { ClientState } from './fleet-client';
import { presentPrinter } from './fleet-client';

export const familyNames: Record<string, string> = {
  klipper: 'Klipper · Moonraker', 'snapmaker-u1': 'Snapmaker U1', bambu: 'Bambu Lab',
  'elegoo-cc': 'Centauri Carbon', 'elegoo-resin': 'Elegoo · Resin', prusalink: 'PrusaLink', 'anycubic-p1': 'Photon P1 · Resin'
};
export const jobNames: Record<string, string> = { printing: 'Printing', paused: 'Paused', complete: 'Complete', cancelled: 'Cancelled', standby: 'Ready', error: 'Needs attention' };
export function ageText(age: number | null) {
  if (age === null) return 'No observation yet';
  if (age < 3) return 'Just received';
  if (age < 60) return `${Math.floor(age)}s ago`;
  if (age < 3600) return `${Math.floor(age / 60)}m ago`;
  return `${Math.floor(age / 3600)}h ago`;
}
export function duration(seconds: number | null | undefined) {
  if (seconds == null || !Number.isFinite(seconds)) return 'Not reported';
  const minutes = Math.max(0, Math.round(seconds / 60));
  return minutes >= 60 ? `${Math.floor(minutes / 60)}h ${minutes % 60}m` : `${minutes}m`;
}
export function temp(value: number | null | undefined) { return value == null ? 'Not reported' : `${Math.round(value)}°C`; }
export function reasons(printer: Printer, state: ClientState, now: number) {
  const result: string[] = [];
  const connection = state.status === 'connected' ? presentPrinter(printer, state, now).state : printer.connection.state;
  if (connection !== 'online') result.push(({ offline: 'Offline', stale: 'Status is stale', released: 'Connection released' } as Record<string, string>)[connection] || 'Connection unavailable');
  if (printer.job.state === 'paused') result.push('Print paused');
  if (printer.job.state === 'error') result.push('Printer reported an error');
  if (printer.lifecycle === 'maintenance') result.push('In maintenance');
  if (printer.last_command?.action === 'start' && printer.last_command.outcome === 'unknown') result.push('Uncertain print start');
  return result;
}
export function printerLabel(printer: Printer, state: ClientState, now: number) {
  const connection = presentPrinter(printer, state, now);
  if (!connection.canCommand) return connection.connectionLabel;
  if (printer.lifecycle === 'retired') return 'Retired';
  if (printer.lifecycle === 'planned') return 'Planned';
  return jobNames[printer.job.state] || 'Unknown job state';
}
