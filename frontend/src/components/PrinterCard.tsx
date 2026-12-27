import type { Printer } from '../model';
import { presentPrinter, type ClientState } from '../fleet-client';
import { ageText, duration, familyNames, printerLabel, temp } from '../view';
import { CameraView } from './CameraView';
import { Button } from './ui';

export type PrinterCardProps = { printer: Printer; state: ClientState; now: number; compact: boolean; demo: boolean; suspended?: boolean; onOpen: () => void; onFiles: () => void };
export function PrinterCard({ printer: p, state, now, compact, demo, suspended, onOpen, onFiles }: PrinterCardProps) {
  const presented = presentPrinter(p, state, now);
  const progress = p.job.progress == null ? null : Math.min(100, Math.max(0, p.job.progress * 100));
  const activeJob = ['printing', 'paused'].includes(p.job.state);
  const tone = presented.lastKnown ? 'muted' : presented.state !== 'online' || ['error', 'paused'].includes(p.job.state) ? 'warning' : p.job.state === 'printing' ? 'success' : 'neutral';
  return <article className={'printer-card ' + (presented.lastKnown ? 'last-known' : '')} aria-label={p.name + ' printer'}>
    <div className="card-heading"><div className="printer-title"><button type="button" className="printer-name" onClick={onOpen}>{p.name}</button><span>{p.source_notes?.model || familyNames[p.type] || p.type}</span></div><span className={'badge ' + tone}>{printerLabel(p, state, now)}</span></div>
    <div className="job-block"><strong className="job-name" title={p.job.filename}>{p.job.filename || (p.job.state === 'standby' ? 'Ready for a print' : 'No print reported')}</strong>
      {activeJob ? <><div className="progress-description"><span>{presented.lastKnown || presented.state === 'stale' ? 'Last known progress' : p.job.remaining == null ? 'Estimating time…' : 'About ' + duration(p.job.remaining) + ' remaining'}</span><b>{progress == null ? '—' : Math.round(progress) + '%'}</b></div><div className="progress-track" role="progressbar" aria-label={p.name + ' print progress'} aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress ?? undefined}><span style={{ width: (progress ?? 0) + '%' }} /></div></> : <p className="muted">{p.job.state === 'complete' ? 'Finished · check the bed before printing again' : p.job.state === 'cancelled' ? 'Last print cancelled' : 'No active print'}</p>}
    </div>
    <div className="card-readings">{p.technology === 'resin' ? p.readings.chamber != null && <span>Vat / chamber <b>{temp(p.readings.chamber)}</b></span> : <><span>Nozzle <b>{temp(p.readings.nozzle)}</b></span><span>Bed <b>{temp(p.readings.bed)}</b></span></>}{activeJob && p.job.layer != null && <span>Layer <b>{p.job.layer}{p.job.total_layers ? ' / ' + p.job.total_layers : ''}</b></span>}</div>
    <div className="card-tools"><Button variant={activeJob ? 'primary' : 'secondary'} onClick={onOpen}>{p.job.state === 'paused' ? 'Resume / manage print' : activeJob ? 'Manage print' : 'View printer'}</Button>{p.capabilities.files && !activeJob && <Button variant="primary" disabled={state.status !== 'connected'} onClick={onFiles}>Files & print</Button>}</div>
    {!compact && <CameraView printer={p} hostAvailable={state.status === 'connected'} demo={demo} suspended={suspended} />}
    <div className="card-footer"><span className={'source-age ' + (presented.canCommand ? '' : 'age-warning')}>{presented.lastKnown ? 'Last heard ' : 'Updated '}{ageText(presented.age).toLowerCase()}</span></div>
  </article>;
}
