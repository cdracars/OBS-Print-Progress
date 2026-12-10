export function wireFleet() {
  return {
    version: 1, mode: 'live', generated_at: 100,
    equipment: [],
    printers: [{
      ci_id: 'ci-printer', id: 'printer', name: 'Test printer', class: 'printer',
      type: 'klipper', technology: 'filament', lifecycle: 'active', revision: 1,
      owner: '', location: '', evidence: '', relationships: [], configured: true,
      connection: { state: 'online', age: 2, observed_at: 98, stale: false, message: '' },
      job: { state: 'printing', filename: 'cube.gcode', progress: 0.4, elapsed: 1200, remaining: 1800, layer: 10, total_layers: 25, token: 'job-1' },
      readings: { nozzle: 210, bed: 60, chamber: null },
      capabilities: { controls: true, controls_enabled: true, actions: ['pause', 'cancel'], files: true, can_enable: false, toolpath: true, monitoring: 'fixture', control_reason: 'Supervised fixture' },
      camera: { available: true, url: '/api/camera/printer' }, native_url: 'http://printer.example/'
    }]
  };
}
