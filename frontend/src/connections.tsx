import { useEffect, useState, type FormEvent } from 'react';
import type { Connection, DiscoveredPrinter, Equipment } from './model';
import type { Session } from './session';
import { familyNames, printerLabel } from './view';
import { Button, Dialog, InlineError, PrinterSymbol } from './components/ui';
import type { Confirmation } from './components/ConfirmDialog';

const families = Object.entries(familyNames);
const models = ['A1', 'A1 mini', 'P1S', 'P1P', 'P2S', 'X1 Carbon', 'H2D', 'H2S'];
const help: Record<string, string> = {
  klipper: 'Use the address you open Mainsail or Fluidd with. The dashboard bridges the connection; changing Moonraker CORS is unnecessary.',
  'snapmaker-u1': 'Use the IP address in the U1 touchscreen network settings.',
  bambu: 'Find the serial number and LAN access code on the printer. If local connections are refused, check LAN Only and Developer Mode. LAN Only disconnects Bambu Cloud and Handy remote access.',
  'elegoo-cc': 'Supports the original Centauri Carbon. Centauri Carbon 2 uses a different protocol.',
  'elegoo-resin': 'Supports SDCP WebSocket resin models such as Saturn 4 Ultra and Mars 5 Ultra. Their RTSP camera can be used in OBS as a Media Source.',
  prusalink: 'Use the PrusaLink password from Settings → Network → PrusaLink (user: maker). Firmware 5.1 or newer is supported; an older API key can be entered as the password.',
  'anycubic-p1': 'Experimental resin LAN support. Enable LAN mode and close Photon Workshop first; only one MQTT client can connect. Release/reconnect from printer details when switching applications.'
};

export function ConnectionsPage({ session, targetId, onTarget, onPrinter, onEquipment, onConfirm, onObs }: {
  session: Session; targetId: string | null; onTarget: (id: string | null) => void;
  onPrinter: (ci: string) => void; onEquipment: (record: Equipment) => void;
  onConfirm: (confirmation: Confirmation) => void; onObs: () => void;
}) {
  const [records, setRecords] = useState<Connection[] | null>(null), [error, setError] = useState('');
  const [found, setFound] = useState<DiscoveredPrinter[] | null>(null), [scanning, setScanning] = useState(false);
  const [seed, setSeed] = useState<DiscoveredPrinter | null>(null);
  const connected = session.state.status === 'connected';
  async function refresh() { setError(''); try { setRecords(await session.api.connections()); } catch (problem) { setError(problem instanceof Error ? problem.message : 'Connections unavailable.'); } }
  useEffect(() => {
    if (session.demo || !connected) return;
    let active = true;
    void session.api.connections().then(data => { if (active) { setRecords(data); setError(''); } }, problem => { if (active) setError(problem instanceof Error ? problem.message : 'Connections unavailable.'); });
    return () => { active = false; };
  }, [session.api, session.demo, connected]);
  if (session.demo) return <div className="empty-state"><h2>Your real connections stay separate.</h2><p>Discovery, credentials and connection changes are available in your real workshop.</p><a className="button secondary" href="/dashboard.html#connections">Open real connections</a></div>;
  const selected = records?.find(record => record.id === targetId);
  const missingTarget = !!(records && targetId && targetId !== '__new' && !selected);
  return <>
    <div className="section-heading split"><div><h2>Every printer starts with a connection.</h2><p>Manage addresses and access here. Open equipment records for ownership and maintenance, or OBS views for streaming.</p></div><div className="button-row"><Button disabled={!connected || scanning || !records} onClick={async () => {
      setScanning(true); setError('');
      try { setFound(await session.api.discoverPrinters()); } catch (problem) { setError(problem instanceof Error ? problem.message : 'Network search failed.'); }
      finally { setScanning(false); }
    }}>{scanning ? 'Searching your network…' : 'Search network'}</Button><Button disabled={!connected} onClick={() => void refresh()}>Refresh connections</Button><Button onClick={onObs}>OBS views →</Button></div></div>
    <InlineError>{error}</InlineError>
    {missingTarget && <InlineError>This connection is no longer configured. Refresh the connection list or add it again.</InlineError>}
    {!records && !error && <p role="status">{connected ? 'Loading saved connections…' : 'Waiting for the dashboard host…'}</p>}
    {found && <section className="discovery-panel"><h3>Found on your network</h3><p className="muted">Select a printer to review its settings before saving. Credentials are never guessed.</p>
      {!found.length && <p>No printers found. You can still add one by address.</p>}
      {found.map(item => { const known = item.known || records?.some(record => record.ip === item.ip); return <div className="discovery-row" key={`${item.type}:${item.ip}`}><div><strong>{item.name}</strong><small>{familyNames[item.type] || item.type} · {item.ip}</small></div>{known ? <span className="badge success">Already connected</span> : item.supported === false || !familyNames[item.type] ? <span className="badge neutral">Not supported yet</span> : <Button disabled={!connected} onClick={() => { setSeed(item); onTarget('__new'); }}>Set up {item.name}</Button>}</div>; })}
    </section>}
    <div className="connection-grid">{records?.map(record => {
      const printer = session.state.fleet?.printers.find(p => p.id === record.id);
      const equipment = session.state.fleet?.equipment.find(p => p.id === record.id) || printer;
      return <article className="connection-card" aria-label={`${printer?.name || record.name} connection`} key={record.id}>
        <div className="connection-heading"><span className="printer-symbol"><PrinterSymbol /></span><div><h3>{printer?.name || record.name}</h3><small>{familyNames[record.type] || record.type}{record.model ? ` · ${record.model}` : ''}</small></div><span className="badge neutral">{printer ? printerLabel(printer, session.state, session.now) : 'Awaiting observation'}</span></div>
        <dl><div><dt>Configured address</dt><dd>{record.ip}</dd></div><div><dt>Access</dt><dd>{record.accessCode ? 'Saved on this host' : 'Local connection'}</dd></div></dl>
        {printer?.connection.message && <p className="muted">{printer.connection.message}</p>}
        <div className="button-row"><Button disabled={!connected} onClick={() => onTarget(record.id)}>Edit connection</Button>{printer && <Button onClick={() => onPrinter(printer.ci_id)}>View printer</Button>}{equipment && <Button onClick={() => onEquipment(equipment)}>Equipment record</Button>}</div>
        {record.native_url && <a className="connection-native" href={record.native_url} target="_blank" rel="noopener noreferrer">{record.native_connection === 'Ethernet' ? 'Ethernet controls' : 'Native controls'} ↗</a>}
      </article>;
    })}</div>
    {records?.length === 0 && <div className="empty-state">No printers connected yet. Search your network or choose Add printer.</div>}
    {records && <details className="connection-advanced"><summary>Connection tools and compatibility</summary><p>KlipperScreen is the interface on an attached display. Open Mainsail, Fluidd or the verified native link for the printer’s own controls.</p><p>Existing setup tools remain available for troubleshooting: <a href="/setup-legacy.html">Open classic setup ↗</a>.</p></details>}
    {(targetId === '__new' || selected) && <ConnectionEditor key={`connection:${targetId}`} connection={selected || null} seed={seed} name={session.state.fleet?.printers.find(p => p.id === selected?.id)?.name}
      session={session} onClose={() => { onTarget(null); setSeed(null); }} onSaved={async () => { onTarget(null); setSeed(null); await refresh(); await session.client.refresh(); session.notify('Printer connection saved.'); }} onRemove={selected ? () => {
        const target = selected; onTarget(null);
        onConfirm({ title: `Remove ${target.name} connection?`, message: 'The dashboard will disconnect from this printer. Its equipment history remains. This does not stop a running print.', label: 'Remove connection', run: async () => { await session.api.removeConnection(target.id); await refresh(); await session.client.refresh(); session.notify('Printer connection removed.'); } });
      } : undefined} />}
  </>;
}

export function ConnectionEditor({ connection, seed, name, session, onClose, onSaved, onRemove }: {
  connection: Connection | null; seed?: DiscoveredPrinter | null; name?: string; session: Session;
  onClose: () => void; onSaved: () => Promise<void>; onRemove?: () => void;
}) {
  const [draft, setDraft] = useState(() => ({
    type: connection?.type || seed?.type || 'klipper', name: connection?.name || seed?.name || '', ip: connection?.ip || seed?.ip || '',
    serial: connection?.serial || seed?.serial || '', accessCode: '', model: connection?.model || seed?.model || 'A1',
    camera: connection?.camera || '', flipHorizontal: !!connection?.flipHorizontal, flipVertical: !!connection?.flipVertical,
    showChamber: !!connection?.showChamber, direct: !!connection?.direct
  }));
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const connected = session.state.status === 'connected';
  const credentialSaved = !!connection?.accessCode && connection.type === draft.type;
  const needsCredential = ['bambu', 'prusalink'].includes(draft.type);
  function field<K extends keyof typeof draft>(key: K, value: typeof draft[K]) { setDraft(previous => ({ ...previous, [key]: value })); setTestResult(null); }
  function payload() {
    return { ...draft, name: draft.name.trim(), ip: draft.ip.trim(), camera: draft.camera.trim(),
      ...(connection ? { id: connection.id, originalId: connection.id, updateInterval: connection.updateInterval, debug: connection.debug } : {}),
      mainboardId: connection?.mainboardId || seed?.mainboardId,
      serial: draft.type === 'bambu' ? draft.serial.trim() : undefined,
      model: draft.type === 'bambu' ? draft.model : connection?.type === draft.type ? connection.model : seed?.type === draft.type ? seed.model : undefined,
      accessCode: needsCredential ? draft.accessCode.trim() || (credentialSaved ? '********' : undefined) : undefined,
      showChamber: ['elegoo-cc', 'elegoo-resin'].includes(draft.type) || draft.showChamber || draft.type === 'bambu' && /X1|H2/i.test(draft.model),
      direct: ['klipper', 'snapmaker-u1'].includes(draft.type) && draft.direct
    };
  }
  async function save(event: FormEvent) {
    event.preventDefault(); if (!connected || busy) return;
    setBusy(true); setError('');
    try { await session.api.saveConnection(payload()); await onSaved(); }
    catch (problem) { setError(problem instanceof Error ? problem.message : 'Save did not complete. Refresh connections before retrying.'); }
    finally { setBusy(false); }
  }
  return <Dialog title={connection ? `Connection · ${name || connection.name}` : 'Add a printer'} eyebrow="CONNECTION SETTINGS" onClose={onClose} busy={busy}>
    <form onSubmit={save} autoComplete="off">
      <fieldset disabled={busy || !connected} className="connection-fields">
        <label>Printer family<select value={draft.type} onChange={e => { field('type', e.target.value); field('accessCode', ''); }}>{families.map(([type, label]) => <option key={type} value={type}>{label}</option>)}</select></label>
        <p className="connection-help">{help[draft.type]}</p>
        {!connection && <label>Display name<input required maxLength={120} value={draft.name} onChange={e => field('name', e.target.value)} /></label>}
        {connection && <p className="muted">Edit the display name and maintenance notes in this printer’s equipment record.</p>}
        <label>IP address or hostname<input required spellCheck={false} placeholder="192.168.1.50 or printer.local" value={draft.ip} onChange={e => field('ip', e.target.value)} /></label>
        {draft.type === 'bambu' && <><label>Serial number<input required spellCheck={false} value={draft.serial} onChange={e => field('serial', e.target.value)} /></label><label>Model<select value={draft.model} onChange={e => field('model', e.target.value)}>{Array.from(new Set([...models, draft.model])).map(model => <option key={model}>{model}</option>)}</select></label></>}
        {needsCredential && <label>{draft.type === 'prusalink' ? 'PrusaLink password' : 'LAN access code'}<input aria-label={draft.type === 'prusalink' ? 'PrusaLink password' : 'LAN access code'} type="password" autoComplete="new-password" required={!credentialSaved} placeholder={credentialSaved ? 'Saved · leave blank to keep' : 'Enter printer access code'} value={draft.accessCode} onChange={e => field('accessCode', e.target.value)} /><small>{credentialSaved ? 'Your saved credential stays on the host. Enter a replacement only to change it.' : 'Stored privately on your dashboard host.'}</small></label>}
        <details className="connection-options"><summary>Camera and advanced options</summary>
          <label>Camera URL<input placeholder="Automatic" spellCheck={false} value={draft.camera} onChange={e => field('camera', e.target.value)} /></label>
          <label className="check-row"><input type="checkbox" checked={draft.flipHorizontal} onChange={e => field('flipHorizontal', e.target.checked)} />Mirror camera</label>
          <label className="check-row"><input type="checkbox" checked={draft.flipVertical} onChange={e => field('flipVertical', e.target.checked)} />Flip camera upside down</label>
          <label className="check-row"><input type="checkbox" checked={draft.showChamber} onChange={e => field('showChamber', e.target.checked)} />Show chamber temperature in OBS</label>
          {['klipper', 'snapmaker-u1'].includes(draft.type) && <label className="check-row"><input type="checkbox" checked={draft.direct} onChange={e => field('direct', e.target.checked)} />Connect directly from OBS (advanced; needs Moonraker CORS)</label>}
          {draft.type === 'bambu' && /X1|P2S|H2/i.test(draft.model) && <p className="muted">This model uses RTSPS. Configure it as an OBS Media Source; browser conversion is unavailable.</p>}
        </details>
        <p className="muted">Saving an address, family or serial change reconnects this printer and disables supervised controls until you review them again.</p>
      </fieldset>
      {testResult && <p role="status" className={testResult.ok ? 'connection-test-ok' : 'attention-note'}>{testResult.message}</p>}<InlineError>{error}</InlineError>
      <div className="dialog-actions">{onRemove && <Button variant="danger" disabled={busy || !connected} onClick={onRemove}>Remove connection</Button>}<Button disabled={busy} onClick={onClose}>Cancel</Button><Button disabled={busy || !connected} onClick={async event => {
        if (!event.currentTarget.form?.reportValidity()) return;
        setBusy(true); setError(''); setTestResult(null);
        try { const result = await session.api.testConnection(payload()); setTestResult({ ok: result.ok, message: result.ok ? `Connected · ${result.state || 'status received'}` : result.message || 'No connection. Check the address and printer settings.' }); }
        catch (problem) { setError(problem instanceof Error ? problem.message : 'Connection test failed.'); }
        finally { setBusy(false); }
      }}>{busy ? 'Working…' : 'Test connection'}</Button><Button type="submit" variant="primary" disabled={busy || !connected}>Save connection</Button></div>
    </form>
  </Dialog>;
}
