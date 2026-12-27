import { useState } from 'react';
import type { Equipment, Printer, PrinterAction, Command } from '../model';
import type { Session } from '../session';
import { newRequestId } from '../api';
import { presentPrinter } from '../fleet-client';
import { ageText, duration, familyNames, printerLabel, reasons, temp } from '../view';
import { Button, Dialog, InlineError } from './ui';
import { CameraView } from './CameraView';
import { EquipmentNotes } from './EquipmentNotes';
import { ConfirmDialog, type Confirmation } from './ConfirmDialog';

export function PrinterDetails({ printer: p, session, onClose, onEquipment, onFiles, onConnection, suspended }: { printer: Printer; session: Session; onClose: () => void; onEquipment: (equipment: Equipment) => void; onFiles: () => void; onConnection: () => void; suspended?: boolean }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [result, setResult] = useState<Command | null>(null), [notice, setNotice] = useState('');
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const connected = session.state.status === 'connected';
  const presented = presentPrinter(p, session.state, session.now);
  const issues = reasons(p, session.state, session.now);
  const latest = p.last_command && (!result || p.last_command.request_id === result.request_id) ? p.last_command : result;
  async function execute(operation: () => Promise<void>) {
    setBusy(true); setError(''); setNotice('');
    try { await operation(); await session.client.refresh(); }
    catch (problem) { setError(problem instanceof Error ? problem.message : 'Request did not complete. Inspect the printer.'); }
    finally { setBusy(false); }
  }
  function command(action: PrinterAction) {
    const request = { id: p.id, ci_id: p.ci_id, job_token: p.job.token, action, request_id: newRequestId() };
    const send = () => execute(async () => { setResult(await session.api.command(request)); });
    if (action === 'cancel') setConfirmation({ title: 'Cancel this print?', message: `${p.name} — ${p.job.filename || 'current job'}. This stops the selected print. It does not clear the build surface.`, label: 'Cancel this print', run: send });
    else void send();
  }
  return <><Dialog title={p.name} eyebrow={`${familyNames[p.type] || p.type} · ${p.technology}`} wide onClose={onClose} busy={busy}>
    <span className={`badge ${presented.canCommand && p.job.state === 'printing' ? 'success' : 'neutral'}`}>{printerLabel(p, session.state, session.now)}</span>
    {issues.length > 0 && <p className="attention-note">{issues.join(' · ')}</p>}
    {presented.lastKnown && <p className="attention-note">The host is unavailable. These are dated last-known readings; the print may still be running.</p>}
    <div className="detail-layout"><div><CameraView printer={p} hostAvailable={connected} demo={session.demo} suspended={suspended} />
      <div className="command-bar">{(['pause', 'resume', 'cancel'] as const).map(action => <Button key={action} variant={action === 'cancel' ? 'danger' : 'secondary'} disabled={busy || !presented.canCommand || !p.capabilities.actions.includes(action)} onClick={() => command(action)}>{action === 'cancel' ? 'Cancel print' : action === 'pause' ? 'Pause' : 'Resume'}</Button>)}</div>
      {latest && <div className={`command-outcome ${latest.outcome}`} role="status"><strong>{latest.action}: {latest.outcome.replaceAll('_', ' ')}</strong><span>{latest.message}</span></div>}
      <InlineError>{error}</InlineError>{notice && <p role="status">{notice}</p>}
      <p className="muted">{p.capabilities.control_reason}</p>{p.type === 'bambu' && <p className="muted">Pause/resume/cancel use Bambu Studio or the printer. File starts support an external spool.</p>}
      {p.job.remaining_source && p.job.state !== 'complete' && <p className="muted">{p.job.remaining_source === 'slicer' ? 'Remaining time uses the slicer estimate minus active print time.' : 'Remaining time is estimated from active print time and file progress.'}{p.job.state === 'paused' ? ' Time while paused is excluded; the estimate applies after resuming.' : ''}</p>}
    </div><div><span className="overline">{presented.lastKnown ? 'LAST KNOWN JOB' : 'CURRENT / LAST REPORTED JOB'}</span><h3 className="detail-filename">{p.job.filename || 'No job reported'}</h3>
      <div className="detail-readings">{(p.technology === 'resin' ? [['Vat / chamber', p.readings.chamber]] : [['Nozzle', p.readings.nozzle], ['Bed', p.readings.bed], ['Chamber', p.readings.chamber]]).map(([name, value]) => <div key={String(name)}><small>{name}</small><b>{temp(typeof value === 'number' ? value : null)}</b></div>)}<div><small>Remaining estimate</small><b>{p.job.state === 'complete' ? 'Complete' : duration(p.job.remaining)}</b></div></div>
      <dl className="detail-facts"><dt>Connection update</dt><dd>{ageText(presented.age)}</dd><dt>Owner</dt><dd>{p.owner || 'Not recorded'}</dd><dt>Lifecycle</dt><dd>{p.lifecycle}</dd><dt>Support evidence</dt><dd>{p.capabilities.monitoring}</dd></dl>
      {p.job.updates === 'continuous delta stream' && <p className="muted">Job values update when the printer reports a change.</p>}{p.connection.message && <p className="muted">{p.connection.message}</p>}<EquipmentNotes equipment={p} />{p.evidence && <p className="muted">{p.evidence}</p>}
      <div className="detail-links">{p.capabilities.files && <Button variant="primary" disabled={!connected} onClick={onFiles}>Files & print</Button>}<Button onClick={() => onEquipment(p)}>Equipment record</Button><Button onClick={onConnection}>Connection settings</Button>{p.native_url && <a href={p.native_url} target="_blank" rel="noopener noreferrer">{p.native_connection === 'Ethernet' ? 'Ethernet controls' : 'Native controls'} ↗</a>}</div>
      {p.capabilities.can_enable && <p><Button disabled={!connected || busy} onClick={() => {
        if (!p.evidence.trim() && !(p.source_notes?.model && p.source_notes?.firmware)) { setError('Link the existing model and firmware notes, or add equipment notes before enabling file printing.'); onEquipment(p); return; }
        setConfirmation({ title: 'Enable file printing?', message: `${p.name}: allow starting reviewed files on this printer. Each start still requires checking the selected file and the build surface.`, label: 'Enable file printing', run: () => execute(async () => { await session.api.controls(p.ci_id, true); setNotice('File printing enabled.'); }) });
      }}>Enable file printing</Button></p>}
      {p.capabilities.controls_enabled && <p><Button disabled={!connected || busy} onClick={() => void execute(async () => { await session.api.controls(p.ci_id, false); setNotice('File printing disabled.'); })}>Disable file printing</Button></p>}
      {p.last_command?.action === 'start' && p.last_command.outcome === 'unknown' && <p><Button disabled={!connected || busy} onClick={() => {
        const requestId = p.last_command!.request_id;
        setConfirmation({ title: 'Review uncertain start', message: `Inspect ${p.name} and its build surface. Confirm only if the request for ${p.last_command!.path || 'the selected file'} did not start a print.`, label: 'I checked: no print started', run: () => execute(async () => { await session.api.resolveStart(p.ci_id, requestId); }) });
      }}>Review uncertain start</Button></p>}
      {p.type === 'anycubic-p1' && <p><Button disabled={!connected || busy} onClick={() => void execute(async () => { await session.api.handoff(p.id, p.connection.state !== 'released'); })}>{p.connection.state === 'released' ? 'Reconnect to dashboard' : 'Release to Photon Workshop'}</Button></p>}
    </div></div>
  </Dialog>{confirmation && <ConfirmDialog confirmation={confirmation} enabled={connected} onClose={() => setConfirmation(null)} />}</>;
}
