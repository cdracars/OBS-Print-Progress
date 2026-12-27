import { z } from 'zod';

const maybeNumber = z.number().finite().nullable().optional().default(null);
const recordFields = {
  ci_id: z.string().min(1), id: z.string().min(1), name: z.string().min(1),
  class: z.string().default('printer'), type: z.string().default('unknown'),
  owner: z.string().default(''), location: z.string().default(''), evidence: z.string().default(''),
  source_notes: z.object({ source: z.string(), model: z.string().optional(), firmware: z.string().optional(), interface: z.string().optional(), controller_host: z.string().optional(), build_volume: z.string().optional(), last_updated: z.string().optional() }).optional(),
  lifecycle: z.enum(['planned', 'active', 'maintenance', 'retired']).default('planned'),
  revision: z.number().default(1),
  relationships: z.array(z.object({ type: z.string(), target: z.string(), recorded_at: z.number().optional() })).default([])
};
export const equipmentSchema = z.object(recordFields).passthrough();
export const commandSchema = z.object({
  request_id: z.string(), action: z.string(), outcome: z.string(), message: z.string().default(''),
  path: z.string().optional(), at: z.number().optional()
}).passthrough();
const nativeUrl = z.string().refine(value => {
  try { const url = new URL(value); return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password; }
  catch { return false; }
});
export const printerSchema = equipmentSchema.extend({
  configured: z.boolean().default(false), technology: z.enum(['filament', 'resin']),
  connection: z.object({
    state: z.string(), observed_at: maybeNumber, age: maybeNumber,
    stale: z.boolean(), stale_after: z.number().positive().default(15), message: z.string().default('')
  }),
  job: z.object({
    state: z.string(), filename: z.string().default(''), progress: maybeNumber, elapsed: maybeNumber,
    remaining: maybeNumber, remaining_source: z.string().nullable().optional(), layer: maybeNumber, total_layers: maybeNumber,
    token: z.string().nullable().default(null), observed_at: maybeNumber, age: maybeNumber, updates: z.string().optional()
  }),
  readings: z.record(z.string(), z.number().finite().nullable()),
  capabilities: z.object({
    controls: z.boolean().default(false), controls_enabled: z.boolean().default(false),
    actions: z.array(z.enum(['pause', 'resume', 'cancel'])).default([]), files: z.boolean().default(false),
    can_enable: z.boolean().default(false), toolpath: z.boolean().default(false), chamber: z.boolean().default(false),
    monitoring: z.string().default('Qualification pending'), control_reason: z.string().default('')
  }),
  camera: z.object({ available: z.boolean(), url: z.string().refine(url => /^\/api\/camera\/[A-Za-z0-9_-]+$/.test(url)), snapshot_url: z.string().regex(/^\/api\/camera\/[A-Za-z0-9_-]+\/snapshot$/).nullable().optional() }),
  native_url: nativeUrl.nullable().optional().default(null), native_connection: z.string().optional(),
  last_command: commandSchema.optional()
});
export const fleetSchema = z.object({
  version: z.literal(1), mode: z.enum(['live', 'simulation']), generated_at: z.number().finite(),
  printers: z.array(printerSchema), equipment: z.array(equipmentSchema).default([])
}).refine(data => new Set(data.printers.map(p => p.ci_id)).size === data.printers.length &&
  new Set(data.printers.map(p => p.id)).size === data.printers.length, 'Printer identities must be unique');

export type Printer = z.infer<typeof printerSchema>;
export type Equipment = z.infer<typeof equipmentSchema>;
export type Fleet = z.infer<typeof fleetSchema>;
export type Command = z.infer<typeof commandSchema>;
export type PrinterAction = 'pause' | 'resume' | 'cancel';

export const fileListSchema = z.object({
  files: z.array(z.object({ path: z.string(), size: z.number(), modified: z.number() })),
  ci_id: z.string(), name: z.string(), can_upload: z.boolean(), can_start: z.boolean(),
  controls_enabled: z.boolean().default(false), reason: z.string(), extensions: z.string()
});
export const selectionSchema = z.object({
  ticket: z.string(), path: z.string(), printer: z.string(), expires_in: z.number(),
  plates: z.array(z.number().int()), bambu: z.boolean().optional(), model: z.string().optional(),
  note: z.string().default(''), plate_filaments: z.record(z.string(), z.number()).optional()
});
export type FileList = z.infer<typeof fileListSchema>;
export type FileSelection = z.infer<typeof selectionSchema>;
export type Activity = { id: number; at: number; name: string; kind: string; data: Record<string, unknown> };

export const connectionSchema = z.object({
  id: z.string(), name: z.string(), type: z.string(), ip: z.string(),
  serial: z.string().optional(), accessCode: z.string().optional(), model: z.string().optional(),
  camera: z.string().optional(), mainboardId: z.string().optional(),
  flipHorizontal: z.boolean().optional(), flipVertical: z.boolean().optional(), showChamber: z.boolean().optional(),
  direct: z.boolean().optional(), debug: z.boolean().optional(), updateInterval: z.number().optional(),
  native_url: nativeUrl.nullable().optional(), native_connection: z.string().nullable().optional()
});
export const discoveredSchema = z.object({
  ip: z.string(), name: z.string(), type: z.string(), model: z.string().optional(),
  serial: z.string().optional(), mainboardId: z.string().optional(), known: z.boolean().optional(), supported: z.boolean().optional()
});
export type Connection = z.infer<typeof connectionSchema>;
export type DiscoveredPrinter = z.infer<typeof discoveredSchema>;
