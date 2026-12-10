import { useEffect, useRef, useState } from 'react';
import type { Activity, Equipment, Printer } from './model';
import type { Session } from './session';
import type { Confirmation } from './components/ConfirmDialog';
import { Button, InlineError } from './components/ui';
import { ageText, reasons } from './view';
import { presentPrinter } from './fleet-client';

export function ActivityPanel({ session }: { session: Session }) {
  const [activity, setActivity] = useState<Activity[]>([]), [error, setError] = useState('');
  const healthy = session.state.status === 'connected';
  useEffect(() => {
    if (!healthy) return;
    let active = true;
    const update = () => void session.api.activity().then(items => { if (active) { setActivity(items); setError(''); } }, problem => { if (active) setError(problem instanceof Error ? problem.message : 'Activity unavailable.'); });
    update(); const timer = setInterval(update, 10000);
    return () => { active = false; clearInterval(timer); };
  }, [session.api, healthy]);
  return <section className="activity-panel"><h2>Recent activity</h2><InlineError>{error}</InlineError>{activity.length ? <div className="timeline">{activity.map(event => <div key={event.id}><time>{new Date(event.at * 1000).toLocaleString()}</time><span><b>{event.name}</b> · {event.kind.replaceAll('_', ' ')}{typeof event.data.outcome === 'string' ? ` · ${event.data.outcome.replaceAll('_', ' ')}` : ''}</span></div>)}</div> : <p className="muted">Activity appears as equipment and observations change.</p>}</section>;
}

export function AttentionPage({ session, printers, onPrinter }: { session: Session; printers: Printer[]; onPrinter: (printer: Printer) => void }) {
  const issues = printers.filter(printer => reasons(printer, session.state, session.now).length > 0);
  return <><div className="section-heading"><h2>A clearer picture.</h2><p>Host connectivity, printer reports and camera availability have separate meanings.</p></div>
    {session.state.status !== 'connected' && <div className="issue-row"><div><h3>{session.state.status === 'disconnected' ? 'Dashboard host disconnected' : 'Dashboard host unavailable'}</h3><p>The last reported jobs may still be running. Commands are disabled until a trusted connection returns.</p></div><Button onClick={() => void session.client.refresh()}>Retry connection</Button></div>}
    {session.state.status !== 'connected' && issues.length > 0 && <h3>Last reported printer issues</h3>}
    {issues.map(printer => <div className="issue-row" key={printer.ci_id}><div><h3>{printer.name}</h3><p>{reasons(printer, session.state, session.now).join(' · ')}</p><small>{printer.connection.message} Connection update: {ageText(presentPrinter(printer, session.state, session.now).age)}</small></div><Button onClick={() => onPrinter(printer)}>Open printer →</Button></div>)}
    {!issues.length && session.state.status === 'connected' && <div className="empty-state">All clear. No printers currently need review.</div>}
    <ActivityPanel session={session} />
  </>;
}

export function EquipmentPage({ equipment, session, onEdit, onNew, onConfirm }: { equipment: Equipment[]; session: Session; onEdit: (equipment: Equipment) => void; onNew: () => void; onConfirm: (confirmation: Confirmation) => void }) {
  const [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  async function exportInventory() {
    setError(''); setBusy(true);
    try { const doc = await session.api.exportInventory(); const url = URL.createObjectURL(new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' })); const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'print-desk-inventory.json'; anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
    catch (problem) { setError(problem instanceof Error ? problem.message : 'Export failed.'); }
    finally { setBusy(false); }
  }
  return <><div className="section-heading split"><div><h2>Know what you have.</h2><p>Equipment identity, ownership, lifecycle and evidence. Live readings stay separate.</p></div><div className="button-row"><Button disabled={busy || session.state.status !== 'connected'} onClick={onNew}>＋ Add record</Button><Button disabled={busy || session.state.status !== 'connected'} onClick={() => void exportInventory()}>Export inventory</Button><Button disabled={busy || session.state.status !== 'connected'} onClick={() => input.current?.click()}>Import inventory</Button><input ref={input} className="visually-hidden" type="file" accept=".json,application/json" aria-label="Import inventory file" onChange={async event => {
    const file = event.target.files?.[0]; event.target.value = ''; if (!file) return; setBusy(true); setError('');
    try { if (file.size > 1000000) throw new Error('Inventory file exceeds 1 MB.'); const doc: unknown = JSON.parse(await file.text()); const summary = await session.api.previewInventory(doc); onConfirm({ title: 'Import equipment metadata?', message: `${summary} Connections and credentials are not imported.`, label: 'Import inventory', run: async () => { await session.api.importInventory(doc); await session.client.refresh(); session.notify('Inventory imported.'); } }); }
    catch (problem) { setError(problem instanceof Error ? problem.message : 'Import failed.'); }
    finally { setBusy(false); }
  }} /></div></div><InlineError>{error}</InlineError>
    <div className="equipment-list">{equipment.map(record => <div className="equipment-row" key={record.ci_id}><div><h3>{record.name}</h3><small>{record.class.replaceAll('_', ' ')} · {record.ci_id}<br />OBS alias: {record.id}</small></div><dl><div><dt>Lifecycle</dt><dd>{record.lifecycle}</dd></div><div><dt>Owner</dt><dd>{record.owner || 'Not recorded'}</dd></div><div><dt>Location</dt><dd>{record.location || 'Not recorded'}</dd></div></dl><Button onClick={() => onEdit(record)}>Edit record</Button></div>)}</div>{equipment.length === 0 && <div className="empty-state">No equipment enrolled. Add a record or connect a printer.</div>}
  </>;
}

export function ServicesPage({ equipment, onEdit }: { equipment: Equipment[]; onEdit: (equipment: Equipment) => void }) {
  return <><div className="section-heading"><h2>Connected, with context.</h2><p>A host outage affects visibility. It does not establish that autonomous prints stopped.</p></div><div className="service-reference"><div><small>REFERENCE SERVICE</small><strong>Workshop Printing</strong></div><span>→</span><div><small>OFFERING</small><strong>Local Operations</strong></div><span>→</span><div><small>APPLICATION</small><strong>Workshop dashboard</strong></div></div><h3>Recorded relationships</h3>{equipment.flatMap(record => record.relationships.map(link => <div className="relationship-card" key={`${record.ci_id}-${link.type}-${link.target}`}><b>{record.name}</b><span>{link.type.replaceAll('_', ' ')} → {equipment.find(target => target.ci_id === link.target)?.name || 'Unknown item'}</span><Button onClick={() => onEdit(record)}>Edit record</Button></div>))}{!equipment.some(record => record.relationships.length) && <p className="muted">No relationships recorded yet. Add them in an equipment record.</p>}</>;
}

export function ObsPage({ printers, demo, notify }: { printers: Printer[]; demo: boolean; notify: (message: string) => void }) {
  function overlay(printer: Printer, page: string) { const url = new URL('/' + page, window.location.origin); url.searchParams.set('printer', printer.id); return url.href; }
  if (demo) return <div className="empty-state">The simulation has no real OBS addresses. Return to your live fleet to copy its views.</div>;
  return <><div className="section-heading"><h2>Your workshop, on stream.</h2><p>Existing status and toolpath URLs stay compatible. Use them as OBS Browser sources.</p></div>{printers.filter(printer => printer.configured).map(printer => <div className="obs-row" key={printer.ci_id}><div><h3>{printer.name}</h3><input readOnly aria-label={`${printer.name} status overlay URL`} value={overlay(printer, 'printer.html')} /></div><div className="button-row"><a className="button secondary" href={overlay(printer, 'printer.html')} target="_blank" rel="noopener noreferrer">Open status ↗</a><Button onClick={async () => { try { await navigator.clipboard.writeText(overlay(printer, 'printer.html')); notify('OBS address copied.'); } catch { notify('Select and copy the overlay address from its field.'); } }}>Copy URL</Button>{printer.capabilities.toolpath && <a className="button secondary" href={overlay(printer, 'toolpath.html')} target="_blank" rel="noopener noreferrer">3D twin ↗</a>}</div></div>)}</>;
}
