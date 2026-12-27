import { useState } from 'react';
import type { Equipment, Printer, PrinterAction, Command } from '../model';
import type { Session } from '../session';
import { newRequestId } from '../api';
import { presentPrinter } from '../fleet-client';
import { ageText, duration, familyNames, printerLabel, temp } from '../view';
import { Button, Dialog, InlineError } from './ui';
import { CameraView } from './CameraView';
import { EquipmentNotes } from './EquipmentNotes';
import { ConfirmDialog, type Confirmation } from './ConfirmDialog';

const actionNames = { pause: 'Pause', resume: 'Resume', cancel: 'Cancel print' };
function outcomeText(command: Command) {
  const label = actionNames[command.action as PrinterAction] || command.action;
  if (command.outcome === 'confirmed') return ({ pause: 'Print paused', resume: 'Printing resumed', cancel: 'Print cancelled' } as Record<string, string>)[command.action] || 'Printer confirmed the change';
  if (command.outcome === 'accepted') return label + ' sent. Waiting for the printer to confirm.';
  if (command.outcome === 'unknown') return 'Could not confirm ' + command.action + '. Check the printer before trying again.';
  if (command.outcome === 'failed') return label + ' was rejected. ' + command.message;
  return 'Sending ' + command.action + '…';
}
export function PrinterDetails({ printer: p, session, onClose, onEquipment, onFiles, onConnection, suspended }: { printer: Printer; session: Session; onClose: () => void; onEquipment: (equipment: Equipment) => void; onFiles: () => void; onConnection: () => void; suspended?: boolean }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [result, setResult] = useState<Command | null>(null), [notice, setNotice] = useState('');
  const [pendingAction, setPendingAction] = useState<PrinterAction | null>(null);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const connected = session.state.status === 'connected';
  const presented = presentPrinter(p, session.state, session.now);
  const candidate = p.last_command && (!result || p.last_command.request_id === result.request_id) ? p.last_command : result;
  const latest = candidate?.job_token === p.job.token && candidate?.action !== 'start' ? candidate : null;
  const activeJob = ['printing', 'paused'].includes(p.job.state);
  const actions: PrinterAction[] = p.type === 'bambu' ? [] : p.job.state === 'printing' ? ['pause', 'cancel'] : p.job.state === 'paused' ? ['resume', 'cancel'] : [];
  const progress = p.job.progress == null ? null : Math.min(100, Math.max(0, Math.round(p.job.progress * 100)));
  async function execute(operation: () => Promise<void>) {
    setBusy(true); setError(''); setNotice('');
    try { await operation(); await session.client.refresh(); }
    catch (problem) { setError(problem instanceof Error ? problem.message : 'Request did not complete. Inspect the printer.'); }
    finally { setBusy(false); setPendingAction(null); }
  }
  function command(action: PrinterAction) {
    if (busy) return;
    const request = { id: p.id, ci_id: p.ci_id, job_token: p.job.token, action, request_id: newRequestId() };
    const send = () => { setPendingAction(action); return execute(async () => { setResult(await session.api.command(request)); }); };
    if (action === 'cancel') setConfirmation({ title: 'Cancel this print?', message: p.name + ' — ' + (p.job.filename || 'current print') + '. This stops the print. Check the bed before starting another.', label: 'Cancel this print', run: send });
    else void send();
  }
  return <><Dialog title={p.name} eyebrow={p.source_notes?.model || familyNames[p.type] || p.type} wide onClose={onClose} busy={busy}>
    <div className="printer-status-line"><span className={'badge ' + (p.job.state === 'paused' ? 'warning' : p.job.state === 'printing' ? 'success' : 'neutral')}>{printerLabel(p, session.state, session.now)}</span><span className="muted">Updated {ageText(presented.age).toLowerCase()}</span></div>
    {presented.lastKnown && <p className="attention-note">Host unavailable. These are last-known readings; the print may still be running.</p>}
    <div className="printer-workspace"><section className="current-print" aria-label="Current print">
      <p className="job-context">{activeJob ? 'Current print' : 'Last print'}</p><h3 className="detail-filename">{p.job.filename || 'No print reported'}</h3>
      {activeJob && <><div className="job-timing"><div><strong>{p.job.remaining == null ? 'Estimating…' : duration(p.job.remaining)}</strong><span>estimated remaining{p.job.state === 'paused' ? ' after resuming' : ''}</span></div><div><strong>{progress == null ? '—' : progress + '%'}</strong><span>complete</span></div>{p.job.layer != null && <div><strong>{p.job.layer}{p.job.total_layers ? ' / ' + p.job.total_layers : ''}</strong><span>layers</span></div>}</div><div className="progress-track" role="progressbar" aria-label="Current print progress" aria-valuenow={progress ?? undefined} aria-valuemin={0} aria-valuemax={100}><span style={{ width: (progress || 0) + '%' }} /></div></>}
      {p.job.state === 'complete' && <p className="completion-note">Print finished. Check the bed before starting another.</p>}
      <div className="command-bar">{actions.map(action => <Button key={action} variant={action === 'cancel' ? 'danger' : 'primary'} disabled={busy || !presented.canCommand || !p.capabilities.actions.includes(action)} aria-describedby={!p.capabilities.actions.includes(action) || !presented.canCommand ? 'control-restriction' : undefined} onClick={() => command(action)}>{pendingAction === action ? action === 'resume' ? 'Resuming…' : action === 'pause' ? 'Pausing…' : 'Cancelling…' : actionNames[action]}</Button>)}{p.capabilities.files && !activeJob && <Button variant="primary" disabled={!connected} onClick={onFiles}>Files & print</Button>}</div>
      {actions.length > 0 && (!presented.canCommand || !p.capabilities.actions.includes(actions[0])) && <p id="control-restriction" className="attention-note">{p.capabilities.control_reason}</p>}
      {p.type === 'bambu' && activeJob && <p className="muted">Use Bambu Studio or the printer for pause, resume and cancel.</p>}
      {latest && <div className={'command-outcome ' + latest.outcome} role="status"><strong>{outcomeText(latest)}</strong></div>}
      <InlineError>{error}</InlineError>{notice && <p role="status">{notice}</p>}
      <div className="detail-readings">{(p.technology === 'resin' ? [['Vat / chamber', p.readings.chamber]] : [['Nozzle', p.readings.nozzle], ['Bed', p.readings.bed], ...(p.capabilities.chamber || p.readings.chamber != null ? [['Chamber', p.readings.chamber]] : [])]).map(([name, value]) => <div key={String(name)}><small>{name}</small><b>{temp(typeof value === 'number' ? value : null)}</b></div>)}</div>
      {activeJob && <p className="estimate-note">{p.job.remaining_source === 'slicer' ? 'Time estimate from the sliced file.' : p.job.remaining_source === 'elapsed-progress' ? 'Time estimate from active print time and progress.' : 'The estimate updates as the printer reports progress.'} Paused time is excluded.</p>}
    </section><aside className="printer-camera"><CameraView printer={p} hostAvailable={connected} demo={session.demo} suspended={suspended || !!confirmation} /></aside></div>
    <details className="printer-information"><summary>Printer information & settings</summary>
      <EquipmentNotes equipment={p} />{p.evidence && <div><h3>Maintenance notes</h3><p>{p.evidence}</p></div>}
      <div className="detail-links">{p.capabilities.files && activeJob && <Button disabled={!connected} onClick={onFiles}>Browse files</Button>}<Button onClick={() => onEquipment(p)}>Equipment record</Button><Button onClick={onConnection}>Connection settings</Button>{p.native_url && <a className="button secondary" href={p.native_url} target="_blank" rel="noopener noreferrer">{p.type === 'klipper' ? 'Open Mainsail / printer page' : 'Open printer page'}</a>}</div>
      {p.capabilities.can_enable && <p><Button disabled={!connected || busy} onClick={() => {
        if (!p.evidence.trim() && !(p.source_notes?.model && p.source_notes?.firmware)) { setError('Link existing model and firmware notes, or add equipment notes before enabling file printing.'); return; }
        setConfirmation({ title: 'Enable file printing?', message: 'Allow starting reviewed files on ' + p.name + '. Each start still requires checking the selected file and the bed.', label: 'Enable file printing', run: () => execute(async () => { await session.api.controls(p.ci_id, true); setNotice('File printing enabled.'); }) });
      }}>Enable file printing</Button></p>}
      {p.capabilities.controls_enabled && <p><Button disabled={!connected || busy} onClick={() => void execute(async () => { await session.api.controls(p.ci_id, false); setNotice('File printing disabled.'); })}>Disable file printing</Button></p>}
      {p.last_command?.action === 'start' && p.last_command.outcome === 'unknown' && <p><Button disabled={!connected || busy} onClick={() => {
        const requestId = p.last_command!.request_id;
        setConfirmation({ title: 'Did this print start?', message: 'Inspect ' + p.name + ' and its bed before confirming that no print started.', label: 'I checked: no print started', run: () => execute(async () => { await session.api.resolveStart(p.ci_id, requestId); }) });
      }}>Did this print start?</Button></p>}
      {p.type === 'anycubic-p1' && <p><Button disabled={!connected || busy} onClick={() => void execute(async () => { await session.api.handoff(p.id, p.connection.state !== 'released'); })}>{p.connection.state === 'released' ? 'Reconnect to dashboard' : 'Release to Photon Workshop'}</Button></p>}
      <details><summary>Technical details</summary><dl className="detail-facts"><dt>Owner</dt><dd>{p.owner || 'Not recorded'}</dd><dt>Equipment status</dt><dd>{p.lifecycle}</dd><dt>Support evidence</dt><dd>{p.capabilities.monitoring}</dd></dl>{p.connection.message && <p>{p.connection.message}</p>}{p.last_command && <p>{p.last_command.action}: {p.last_command.message}{typeof p.last_command.at === 'number' ? ' · ' + new Date(p.last_command.at * 1000).toLocaleString() : ''}</p>}</details>
    </details>
  </Dialog>{confirmation && <ConfirmDialog confirmation={confirmation} enabled={connected} onClose={() => setConfirmation(null)} />}</>;
}
