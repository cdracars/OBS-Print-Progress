import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import type { Command, FileList, FileSelection, Printer } from '../model';
import type { Session } from '../session';
import { newRequestId } from '../api';
import { presentPrinter } from '../fleet-client';
import { Button, Dialog, InlineError } from './ui';

export function FilesDialog({ printer: p, session, onClose }: { printer: Printer; session: Session; onClose: () => void }) {
  const { api } = session;
  const [listing, setListing] = useState<FileList | null>(null), [loading, setLoading] = useState(true), [busy, setBusy] = useState(false);
  const [error, setError] = useState(''), [notice, setNotice] = useState(''), [search, setSearch] = useState('');
  const [selection, setSelection] = useState<FileSelection | null>(null), [preparedAt, setPreparedAt] = useState(0);
  const [plate, setPlate] = useState(''), [externalSpool, setExternalSpool] = useState(false), [bedLevel, setBedLevel] = useState(true);
  const [profile, setProfile] = useState(false), [bed, setBed] = useState(false), [attempted, setAttempted] = useState(false), [requestId, setRequestId] = useState('');
  const [outcome, setOutcome] = useState<Command | null>(null);
  const connected = session.state.status === 'connected';
  const [enabledHere, setEnabledHere] = useState(false);
  const printingEnabled = p.capabilities.controls_enabled || enabledHere;
  const current = presentPrinter(p, session.state, session.now);
  const expired = selection && session.now - preparedAt >= selection.expires_in * 1000;
  const canStart = listing?.can_start && current.canCommand && printingEnabled && p.lifecycle === 'active' && ['standby', 'complete', 'cancelled'].includes(p.job.state) && !expired;
  const latest = p.last_command?.request_id === requestId ? p.last_command : outcome;
  useEffect(() => {
    let mounted = true;
    void api.files(p.ci_id).then(data => { if (mounted) { setListing(data); setLoading(false); } }, problem => { if (mounted) { setError(problem instanceof Error ? problem.message : 'Cannot read printer files.'); setLoading(false); } });
    return () => { mounted = false; };
  }, [api, p.ci_id]);
  async function reload() {
    setLoading(true); setError(''); setSelection(null); setOutcome(null); setAttempted(false); setRequestId('');
    try { setListing(await api.files(p.ci_id)); } catch (problem) { setError(problem instanceof Error ? problem.message : 'Cannot read files.'); }
    finally { setLoading(false); }
  }
  async function review(path: string) {
    setBusy(true); setError(''); setNotice('');
    try { const selected = await api.prepare(p.ci_id, path); setSelection(selected); setPreparedAt(Date.now()); setRequestId(newRequestId()); setAttempted(false); setOutcome(null); setPlate(selected.plates.length === 1 ? String(selected.plates[0]) : ''); setProfile(false); setBed(false); setExternalSpool(false); setBedLevel(true); }
    catch (problem) { setError(problem instanceof Error ? problem.message : 'Could not inspect file.'); }
    finally { setBusy(false); }
  }
  async function upload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]; event.target.value = ''; if (!file) return;
    if (file.size === 0 || file.size > 64 * 1048576) { setError('Choose a non-empty sliced file up to 64 MiB.'); return; }
    setBusy(true); setError(''); setNotice('Uploading only. No print will start…');
    try { const uploaded = await api.upload(p.ci_id, file); await reload(); await review(uploaded.path); setNotice(`Uploaded ${uploaded.path}. Review it before starting.`); }
    catch (problem) { setError(`${problem instanceof Error ? problem.message : 'Upload did not complete.'} Refresh files before uploading again.`); }
    finally { setBusy(false); }
  }
  async function start(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!selection || !canStart || busy || attempted || !profile || !bed || !event.currentTarget.reportValidity()) return;
    setAttempted(true); setBusy(true); setError('');
    try {
      const options = selection.bambu ? { plate: Number(plate), external_spool: externalSpool, bed_leveling: bedLevel } : {};
      setOutcome(await api.start(p.ci_id, { ticket: selection.ticket, request_id: requestId, bed_clear: bed, profile_checked: profile, options }));
      await session.client.refresh();
    } catch (problem) { setError(`${problem instanceof Error ? problem.message : 'Start outcome is uncertain.'} Inspect the printer before making another request. This request will not be resent.`); }
    finally { setBusy(false); }
  }
  return <Dialog title={`Files · ${p.name}`} eyebrow="FILES & PRINT" wide onClose={onClose} busy={busy}>
    <div className="file-readiness"><p>{!current.canCommand ? 'Waiting for a fresh printer connection.' : !['standby', 'complete', 'cancelled'].includes(p.job.state) ? 'You can browse files. Finish or cancel the current print before starting another.' : printingEnabled ? 'Ready to review a file. Check the bed before starting.' : 'File printing is not enabled for this printer.'}</p>{!printingEnabled && p.capabilities.can_enable && <Button disabled={busy || !connected} onClick={async () => { setBusy(true); setError(''); try { await api.controls(p.ci_id, true); setEnabledHere(true); setListing(await api.files(p.ci_id)); await session.client.refresh(); if (selection) await review(selection.path); } catch (problem) { setError(problem instanceof Error ? problem.message : 'Could not enable file printing.'); } finally { setBusy(false); } }}>Enable file printing</Button>}</div>
    {!connected && <div className="attention-note">Host unavailable. File changes and print starts are disabled.</div>}
    {loading ? <p role="status">Loading files from this printer…</p> : selection ? <form onSubmit={start}>
      <div className="file-selection"><small>PRINTER</small><strong>{p.name}</strong><small>SLICED FILE</small><strong>{selection.path}</strong>{selection.model && <><small>SLICED PRINTER MODEL</small><strong>{selection.model}</strong></>}</div>
      <p className="muted">{selection.note} Selection expires in three minutes.</p>
      {selection.bambu && <><label>Plate<select required value={plate} onChange={e => setPlate(e.target.value)} disabled={busy || attempted}><option value="">Choose a plate</option>{selection.plates.map(number => <option key={number} value={number}>Plate {number}{(selection.plate_filaments?.[String(number)] || 0) > 1 ? ' · multiple materials; use Bambu Studio' : ''}</option>)}</select></label><label className="check-row"><input type="checkbox" required checked={externalSpool} disabled={busy || attempted} onChange={e => setExternalSpool(e.target.checked)} />Use the loaded external spool (AMS is not supported here).</label><label className="check-row"><input type="checkbox" checked={bedLevel} disabled={busy || attempted} onChange={e => setBedLevel(e.target.checked)} />Level the bed before printing.</label></>}
      <label className="check-row"><input type="checkbox" required checked={profile} disabled={busy || attempted} onChange={e => setProfile(e.target.checked)} />I checked that this sliced file matches this printer, nozzle, material and build plate.</label>
      <label className="check-row"><input type="checkbox" required checked={bed} disabled={busy || attempted} onChange={e => setBed(e.target.checked)} />I checked this printer’s bed is clear and ready.</label>
      {expired && !attempted && <p className="attention-note">Selection expired. <Button disabled={busy} onClick={() => void review(selection.path)}>Refresh review</Button></p>}
      {latest && <div className={`command-outcome ${latest.outcome}`} role="status"><strong>{latest.outcome}</strong><span>{latest.message}</span></div>}
      {!canStart && !attempted && <p className="muted">{!printingEnabled ? 'Enable file printing above to start a new print.' : 'The printer must be online, active and ready or finished before another print starts.'}</p>}
      <InlineError>{error}</InlineError><div className="dialog-actions"><Button onClick={() => void reload()} disabled={busy || !connected}>Back to files</Button><Button variant="primary" type="submit" disabled={busy || attempted || !canStart}>{busy ? 'Sending once…' : attempted ? latest?.outcome === 'confirmed' ? 'Print observed' : 'Request recorded' : 'Start this print'}</Button></div>
    </form> : <>
      <p className="muted">Files stored on {p.name}. Uploads never start automatically. Slice models for this exact printer first.</p><div className="file-toolbar"><input type="search" aria-label="Search printer files" placeholder="Find a file…" value={search} onChange={e => setSearch(e.target.value)} /><Button onClick={() => void reload()} disabled={busy || !connected}>Refresh</Button>{listing?.can_upload && <label className={`button secondary file-upload ${busy || !connected ? 'disabled' : ''}`}>Upload sliced file<input type="file" aria-label="Upload sliced file" accept={listing.extensions} disabled={busy || !connected} onChange={event => void upload(event)} /></label>}</div>
      <p className="muted">{listing?.reason}</p>{notice && <p role="status">{notice}</p>}<InlineError>{error}</InlineError>
      <div className="file-list">{listing?.files.filter(file => file.path.toLowerCase().includes(search.toLowerCase())).map(file => <div className="file-row" key={file.path}><div><strong>{file.path}</strong><small>{(file.size / 1048576).toFixed(2)} MiB{file.modified ? ` · ${new Date(file.modified * 1000).toLocaleString()}` : ''}</small></div><Button aria-label={`Review ${file.path}`} disabled={busy || !connected} onClick={() => void review(file.path)}>Review file</Button></div>)}{listing && listing.files.length > 0 && !listing.files.some(file => file.path.toLowerCase().includes(search.toLowerCase())) && <p>No files match your search.</p>}{listing?.files.length === 0 && <p>No sliced files found on this printer.</p>}</div>
    </>}
  </Dialog>;
}
