import type { Printer } from '../model';
import { presentPrinter, type ClientState } from '../fleet-client';
import { ageText, duration, familyNames, printerLabel, temp } from '../view';
import { CameraView } from './CameraView';
import { Button, PrinterSymbol } from './ui';

export type PrinterCardProps = {
  printer: Printer; state: ClientState; now: number; compact: boolean; demo: boolean; suspended?: boolean;
  onOpen: () => void; onFiles: () => void;
};
export function PrinterCard({ printer: p, state, now, compact, demo, suspended, onOpen, onFiles }: PrinterCardProps) {
  const presented = presentPrinter(p, state, now);
  const progress = p.job.progress == null ? null : Math.min(100, Math.max(0, p.job.progress * 100));
  const tone = presented.lastKnown ? 'muted' : presented.state !== 'online' || p.job.state === 'error' ? 'warning' : p.job.state === 'printing' ? 'success' : p.job.state === 'paused' ? 'warning' : 'neutral';
  return <article className={`printer-card ${presented.lastKnown ? 'last-known' : ''}`} aria-label={`${p.name} printer`}>
    <div className="card-heading"><span className="printer-symbol"><PrinterSymbol /></span><div className="printer-title"><button type="button" className="printer-name" onClick={onOpen}>{p.name}</button><span>{familyNames[p.type] || p.type}{p.location ? ` · ${p.location}` : ''}</span></div><span className={`badge ${tone}`}>{printerLabel(p, state, now)}</span></div>
    {!compact && <CameraView printer={p} hostAvailable={state.status === 'connected'} demo={demo} suspended={suspended} />}
    <div className="job-block"><span className="overline">{presented.lastKnown ? 'LAST KNOWN JOB' : p.job.filename ? 'CURRENT / LAST REPORTED JOB' : 'WORKSPACE STATUS'}</span><strong className="job-name" title={p.job.filename}>{p.job.filename || (p.job.state === 'standby' ? 'Ready for what’s next.' : p.job.state === 'complete' ? 'Last print complete.' : 'No job reported')}</strong>
      <div className="progress-description"><span>{presented.lastKnown || presented.state === 'stale' ? 'Last known progress' : p.job.state === 'complete' ? 'Print complete' : p.job.remaining == null ? 'No finish estimate' : `${duration(p.job.remaining)} remaining`}</span><b>{progress == null ? '—' : `${Math.round(progress)}%`}</b></div>
      <div className="progress-track" role="progressbar" aria-label={`${p.name} print progress`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress ?? undefined}><span style={{ width: `${progress ?? 0}%` }} /></div>
    </div>
    <div className="card-readings">{p.technology === 'resin' ? <span>VAT / CHAMBER <b>{temp(p.readings.chamber)}</b></span> : <><span>NOZZLE <b>{temp(p.readings.nozzle)}</b></span><span>BED <b>{temp(p.readings.bed)}</b></span></>}{p.job.layer != null && <span>LAYER <b>{p.job.layer}{p.job.total_layers ? ` / ${p.job.total_layers}` : ''}</b></span>}</div>
    <div className="card-tools">{p.capabilities.files && <Button disabled={state.status !== 'connected'} onClick={onFiles}>Files & print</Button>}{p.native_url && <a href={p.native_url} target="_blank" rel="noopener noreferrer">{p.native_connection === 'Ethernet' ? 'Ethernet controls' : 'Native controls'} ↗</a>}</div>
    <div className="card-footer"><span className={`source-age ${presented.canCommand ? '' : 'age-warning'}`}>{presented.lastKnown ? 'Last heard ' : ''}{ageText(presented.age)}</span><button type="button" className="text-button" onClick={onOpen}>View printer ↗</button></div>
  </article>;
}
