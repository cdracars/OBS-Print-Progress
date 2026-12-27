import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { DashboardApi } from './api';
import { FleetClient } from './fleet-client';
import type { Equipment, Printer } from './model';
import type { Session } from './session';
import { ageText, reasons, printerLabel } from './view';
import { useNow } from './hooks';
import { Button, Dialog, InlineError } from './components/ui';
import { SummaryMetric } from './components/SummaryMetric';
import { PrinterCard } from './components/PrinterCard';
import { PrinterDetails } from './components/PrinterDetails';
import { EquipmentDialog } from './components/EquipmentDialog';
import { FilesDialog } from './components/FilesDialog';
import { ConfirmDialog, type Confirmation } from './components/ConfirmDialog';
import { ConnectionsPage } from './connections';
import { AttentionPage, EquipmentPage, ObsPage, ServicesPage } from './pages';

const navigation = [['fleet', '', 'Printers'], ['equipment', '', 'Equipment'], ['attention', '', 'Attention & history'], ['services', '', 'Service map'], ['obs', '', 'OBS views'], ['connections', '', 'Connections & setup']] as const;
const primaryNavigation = [['fleet', 'Printers'], ['attention', 'Attention & history'], ['obs', 'OBS views'], ['connections', 'Settings']] as const;
type View = typeof navigation[number][0];
const headings: Record<View, [string, string]> = {
  fleet: ['Printers', ''],
  equipment: ['Equipment', 'Specifications, source notes and maintenance records.'],
  attention: ['Attention & history', 'Printer issues and recent workshop activity.'],
  services: ['Service map', 'Equipment and service relationships.'],
  connections: ['Connections & setup', 'Printer addresses, cameras and connection settings.'],
  obs: ['OBS views', 'Status and toolpath views for streaming.']
};
export function App({ api, client }: { api: DashboardApi; client: FleetClient }) {
  const state = useSyncExternalStore(client.subscribe, client.getSnapshot);
  const now = useNow(), [view, setView] = useState<View>(() => window.location.hash === '#connections' ? 'connections' : 'fleet'), [filter, setFilter] = useState('all'), [search, setSearch] = useState(''), [technology, setTechnology] = useState('all');
  const [compact, setCompact] = useState(() => { try { return localStorage.getItem('printdesk.compact') === 'true'; } catch { return false; } });
  const [detailsId, setDetailsId] = useState<string | null>(null), [filesId, setFilesId] = useState<string | null>(null), [equipmentId, setEquipmentId] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null), [toast, setToast] = useState('');
  const [loginOpen, setLoginOpen] = useState(false), [loginDismissed, setLoginDismissed] = useState(false);
  const [connectionTarget, setConnectionTarget] = useState<string | null>(null);
  const [summaryGroup, setSummaryGroup] = useState<string | null>(null);
  const main = useRef<HTMLElement>(null);
  useEffect(() => { client.start(); return () => client.stop(); }, [client]);
  useEffect(() => { if (!toast) return; const timer = setTimeout(() => setToast(''), 5000); return () => clearTimeout(timer); }, [toast]);
  useEffect(() => { main.current?.focus({ preventScroll: true }); }, [view]);
  const session: Session = { api, client, state, now, demo: api.demo, notify: setToast };
  const allPrinters = state.fleet?.printers || [];
  const printers = allPrinters.filter(printer => printer.lifecycle !== 'retired');
  const equipment = state.fleet?.equipment.length ? state.fleet.equipment : allPrinters;
  const connected = state.status === 'connected', hostIssue = state.status !== 'starting' && !connected;
  const printerIssues = printers.filter(printer => reasons(printer, state, now).length > 0);
  const attentionCount = printerIssues.length + (hostIssue ? 1 : 0);
  const hostTitle = state.status === 'disconnected' ? 'Dashboard host disconnected' : state.status === 'unauthorized' ? 'Workshop sign-in required' : 'Dashboard data unavailable';
  const attentionDescription = hostIssue ? hostTitle + (printerIssues.length ? `; ${printerIssues.length} last-reported printer issue${printerIssues.length === 1 ? '' : 's'}` : '') : printerIssues.length ? printerIssues.slice(0, 2).map(printer => `${printer.name} · ${reasons(printer, state, now).join(' · ')}`).concat(printerIssues.length > 2 ? [`+${printerIssues.length - 2} more`] : []).join('; ') : state.fleet ? 'No printers need review' : 'Connecting to the workshop';
  const lastSnapshotAge = state.receivedAt === null ? null : Math.max(0, now - state.receivedAt) / 1000;
  const detailPrinter = printers.find(printer => printer.ci_id === detailsId), filePrinter = printers.find(printer => printer.ci_id === filesId);
  const edited = equipment.find(item => item.ci_id === equipmentId) || null;
  const printingPrinters = printers.filter(p => p.connection.state === 'online' && p.job.state === 'printing');
  const readyPrinters = printers.filter(p => p.connection.state === 'online' && p.lifecycle === 'active' && ['standby', 'cancelled'].includes(p.job.state));
  const finishedPrinters = printers.filter(p => p.connection.state === 'online' && p.job.state === 'complete');
  const settingsOpen = ['connections', 'equipment', 'services'].includes(view);
  const summaryGroups = [
    { label: 'All printers', printers, foot: 'in your workshop' },
    { label: 'Printing now', printers: printingPrinters, foot: 'in progress' },
    { label: 'Finished', printers: finishedPrinters, foot: 'check the bed' },
    { label: 'Ready', printers: readyPrinters, foot: 'no active print' }
  ];
  const selectedGroup = summaryGroups.find(group => group.label === summaryGroup);
  const shown = printers.filter(p => (technology === 'all' || p.technology === technology) && (!search || [p.name, p.id, p.type, p.location].join(' ').toLowerCase().includes(search.toLowerCase())) && (filter === 'all' || filter === 'attention' && reasons(p, state, now).length > 0 || filter === 'printing' && printingPrinters.includes(p) || filter === 'idle' && readyPrinters.includes(p) || filter === 'finished' && finishedPrinters.includes(p)));
  function priority(p: Printer) {
    if (['paused', 'error'].includes(p.job.state) && p.connection.state === 'online') return 0;
    if (p.connection.state !== 'online') return 4;
    return p.job.state === 'complete' ? 1 : p.job.state === 'printing' ? 2 : 3;
  }
  shown.sort((a, b) => priority(a) - priority(b) || (a.job.state === 'printing' && b.job.state === 'printing' ? (a.job.remaining ?? Infinity) - (b.job.remaining ?? Infinity) : 0));
  const overlaysOpen = !!(detailsId || filesId || equipmentId || confirmation || summaryGroup);
  function openConnection(id = '__new') { setDetailsId(null); setEquipmentId(null); setFilesId(null); setSummaryGroup(null); setConnectionTarget(id); setView('connections'); }
  function openEquipment(item: Equipment) { setEquipmentId(item.ci_id); }
  return <><a className="skip-link" href="#main">Skip to printers</a><aside className="sidebar"><a className="brand" href="/dashboard.html"><span className="brand-mark">P<span>·</span></span><span>Print Desk</span></a>
    <nav aria-label="Workspace">{primaryNavigation.map(([id, title]) => <button key={id} type="button" aria-current={(id === view || id === 'connections' && settingsOpen) ? 'page' : undefined} className={(id === view || id === 'connections' && settingsOpen) ? 'selected' : ''} onClick={() => setView(id)}>{title}{id === 'attention' && attentionCount > 0 && <b className="nav-count">{attentionCount}</b>}</button>)}</nav></aside>
    <div className="app-shell"><header className="topbar"><span>WORKSHOP <b>/</b> {navigation.find(([id]) => id === view)?.[2]}</span><span className={`host-status ${connected ? 'healthy' : ''}`}><i />{connected ? api.demo ? 'Simulation · no printer connections' : 'Host connected' : state.status === 'starting' ? 'Connecting…' : state.status === 'unauthorized' ? 'Sign-in required' : 'Host unavailable · retrying'}</span></header>
      <main id="main" tabIndex={-1} ref={main}>
        {api.demo && <div className="demo-banner"><b>SIMULATED WORKSHOP</b><span>Sample printers. Controls affect simulation only.</span><a href="/dashboard.html">View real fleet →</a></div>}
        {hostIssue && <div className="host-banner" role="alert"><div><strong>{hostTitle}</strong><p>{state.error} {state.fleet ? `Last successful snapshot ${ageText(lastSnapshotAge).toLowerCase()}. These are last-known values; your prints may still be running.` : 'No trusted fleet data has been received.'}</p></div><Button onClick={() => state.status === 'unauthorized' ? setLoginOpen(true) : void client.refresh()}>{state.status === 'unauthorized' ? 'Sign in' : 'Retry now'}</Button></div>}
        <section className="page-heading"><div><h1>{headings[view][0]}</h1>{headings[view][1] && <p>{headings[view][1]}</p>}</div><div className="button-row"><Button variant="primary" disabled={api.demo} onClick={() => openConnection()}>Add printer</Button></div></section>
        {!connected && state.fleet && <p className="snapshot-note">Last-known counts from the previous host snapshot.</p>}
        {settingsOpen && <nav className="settings-tabs" aria-label="Settings">{(['connections', 'equipment', 'services'] as const).map(id => <button type="button" key={id} aria-current={view === id ? 'page' : undefined} onClick={() => setView(id)}>{id === 'connections' ? 'Connections & setup' : id === 'equipment' ? 'Equipment' : 'Service map'}</button>)}</nav>}
        {view === 'fleet' && <><section className="summary" aria-label="Fleet summary">
          {summaryGroups.map(group => <SummaryMetric key={group.label} label={group.label} value={state.fleet ? group.printers.length : null} foot={group.foot}
            className={group.label === 'Printing now' ? 'metric-printing' : ''} preview={group.printers.map(p => `${p.name} · ${printerLabel(p, state, now)}`)} action={group.printers.length === 1 ? 'Open printer' : 'See printers'} onClick={() => { if (group.printers.length === 1) { setSummaryGroup(null); setDetailsId(group.printers[0].ci_id); } else setSummaryGroup(group.label); }} />)}
          <SummaryMetric label="Needs attention" value={state.fleet || hostIssue ? attentionCount : null} foot={attentionCount ? 'to review' : state.fleet ? 'All clear' : 'Connecting'}
            className={`attention-metric ${attentionCount ? 'has-issues' : 'all-clear'}`} note={attentionDescription}
            preview={[...(hostIssue ? [hostTitle] : []), ...printerIssues.map(p => `${p.name} · ${reasons(p, state, now).join(' · ')}`)]}
            ariaLabel={`${attentionDescription}. ${attentionCount === 1 && !hostIssue ? 'Open printer details' : 'Open attention list'}`}
            action={attentionCount === 1 && !hostIssue ? 'Open printer →' : attentionCount ? 'Review issues →' : 'View activity →'}
            onClick={() => attentionCount === 1 && !hostIssue ? setDetailsId(printerIssues[0].ci_id) : setView('attention')} />
        </section><p className={'fleet-attention-note ' + (attentionCount ? 'has-issues' : '')}>{attentionDescription}</p></>}
        {view === 'fleet' && <><div className="fleet-toolbar"><div className="view-tools"><select aria-label="Filter printers" value={filter} onChange={e => setFilter(e.target.value)}><option value="all">All printers</option><option value="attention">Needs attention</option><option value="printing">Printing</option><option value="finished">Finished</option><option value="idle">Ready</option></select><input type="search" aria-label="Search printers" placeholder="Find a printer…" value={search} onChange={e => setSearch(e.target.value)} /><select aria-label="Printer technology" value={technology} onChange={e => setTechnology(e.target.value)}><option value="all">All technologies</option><option value="filament">Filament</option><option value="resin">Resin</option></select><Button aria-pressed={compact} onClick={() => { setCompact(!compact); try { localStorage.setItem('printdesk.compact', String(!compact)); } catch { /* Optional preference storage. */ } }}>{compact ? 'Full cards' : 'Compact'}</Button></div></div><div className={`printer-grid ${compact ? 'compact-grid' : ''}`}>{shown.map(printer => <PrinterCard key={printer.ci_id} printer={printer} state={state} now={now} compact={compact} demo={api.demo} suspended={overlaysOpen} onOpen={() => setDetailsId(printer.ci_id)} onFiles={() => setFilesId(printer.ci_id)} />)}</div>{!shown.length && <div className="empty-state">{!state.fleet ? 'Waiting for the dashboard host…' : !printers.length ? <>Your workshop starts here. <Button onClick={() => openConnection()}>Connect a printer</Button> or <a href="/dashboard.html?demo=1">explore the simulation</a>.</> : 'No printers match this view.'}</div>}</>}
        {view === 'connections' && <ConnectionsPage session={session} targetId={connectionTarget} onTarget={setConnectionTarget} onPrinter={setDetailsId} onEquipment={openEquipment} onConfirm={setConfirmation} onObs={() => setView('obs')} />}
        {view === 'attention' && <AttentionPage session={session} printers={printers} onPrinter={printer => setDetailsId(printer.ci_id)} />}
        {view === 'equipment' && <EquipmentPage equipment={equipment} session={session} onEdit={openEquipment} onNew={() => setEquipmentId('__new')} onConfirm={setConfirmation} />}
        {view === 'services' && <ServicesPage equipment={equipment} onEdit={openEquipment} />}
        {view === 'obs' && <ObsPage printers={printers} demo={api.demo} notify={setToast} />}
        
      </main></div>
    {selectedGroup && <Dialog title={selectedGroup.label} eyebrow="PRINTERS IN THIS GROUP" onClose={() => setSummaryGroup(null)}>
      {!connected && <p className="snapshot-note">Last-known group from the previous host snapshot.</p>}
      <p className="muted">{selectedGroup.printers.length} printer{selectedGroup.printers.length === 1 ? '' : 's'} · Select a printer to open its details.</p>
      <div className="summary-printer-list">{selectedGroup.printers.map(p => <button type="button" key={p.ci_id} onClick={() => { setSummaryGroup(null); setDetailsId(p.ci_id); }}>
        <span><strong>{p.name}</strong><small>{printerLabel(p, state, now)}{p.job.filename ? ` · ${p.job.filename}` : ''}</small></span><span aria-hidden="true">↗</span>
      </button>)}</div>
      {!selectedGroup.printers.length && <p>No printers in this group right now.</p>}
    </Dialog>}
    {detailPrinter && <PrinterDetails key={`details:${detailPrinter.ci_id}`} printer={detailPrinter} session={session} suspended={!!(filesId || equipmentId || confirmation)} onClose={() => setDetailsId(null)} onEquipment={openEquipment} onConnection={() => openConnection(detailPrinter.id)} onFiles={() => setFilesId(detailPrinter.ci_id)} />}
    {filePrinter && <FilesDialog key={`files:${filePrinter.ci_id}`} printer={filePrinter} session={session} onClose={() => setFilesId(null)} />}
    {equipmentId && <EquipmentDialog key={`equipment:${equipmentId}`} equipment={edited} allEquipment={equipment} session={session} onConnection={openConnection} onClose={() => setEquipmentId(null)} />}
    {confirmation && <ConfirmDialog confirmation={confirmation} enabled={connected} onClose={() => setConfirmation(null)} />}
    {(loginOpen || state.status === 'unauthorized' && !loginDismissed) && <Login session={session} onClose={() => { setLoginOpen(false); setLoginDismissed(true); }} />}
    {toast && <div className="toast" role="status">{toast}</div>}
  </>;
}

function Login({ session, onClose }: { session: Session; onClose: () => void }) {
  const [password, setPassword] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  return <Dialog title="Welcome to your desk." eyebrow="LOCAL WORKSHOP ACCESS" onClose={onClose} busy={busy}><form onSubmit={async event => { event.preventDefault(); setBusy(true); setError(''); try { await session.api.login(password); setPassword(''); await session.client.refresh(); onClose(); } catch (problem) { setError(problem instanceof Error ? problem.message : 'Sign-in failed.'); } finally { setBusy(false); } }}><p>Enter the password configured on your dashboard host.</p><label>Password<input type="password" required autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} /></label><InlineError>{error}</InlineError><div className="dialog-actions"><Button type="submit" variant="primary" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</Button></div></form></Dialog>;
}
