import { useEffect, useRef, useState } from 'react';
import type { Printer } from '../model';
import { usePageVisible } from '../hooks';

export function CameraView({ printer, hostAvailable, demo, suspended = false }: { printer: Printer; hostAvailable: boolean; demo: boolean; suspended?: boolean }) {
  const [live, setLive] = useState(false), [failed, setFailed] = useState(false), [received, setReceived] = useState<number | null>(null);
  const [tick, setTick] = useState(Date.now), [onScreen, setOnScreen] = useState(true);
  const container = useRef<HTMLDivElement>(null);
  const visible = usePageVisible();
  const active = hostAvailable && visible && onScreen && !suspended;
  const snapshot = printer.camera.snapshot_url || (demo ? printer.camera.url + '/snapshot' : null);
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined' || !container.current) return;
    const observer = new IntersectionObserver(entries => setOnScreen(entries[0]?.isIntersecting ?? true), { rootMargin: '100px' });
    observer.observe(container.current); return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (!active || live || !snapshot || !printer.camera.available) return;
    setTick(Date.now());
    const timer = setInterval(() => setTick(Date.now()), 30000);
    return () => clearInterval(timer);
  }, [active, live, snapshot, printer.camera.available]);
  if (!printer.camera.available) return null;
  const query = demo ? '?demo=1&' : '?';
  return <div ref={container} className={'camera-view ' + (live || snapshot && !failed ? 'camera-open' : 'camera-compact')}>
    {live ? <>
      <img src={active ? printer.camera.url + (demo ? '?demo=1' : '') : undefined} hidden={!active} alt={printer.name + ' camera'} onError={() => { setLive(false); setFailed(true); }} />
      {!active && <span className="camera-message">Live video paused while hidden or disconnected.</span>}
      <div className="camera-caption"><span>Live video</span><button type="button" onClick={() => { setLive(false); setFailed(false); }}>Close camera</button></div>
    </> : <>
      {snapshot && !failed && <img src={hostAvailable && (active || received !== null) ? snapshot + query + 't=' + tick : undefined} alt={printer.name + ' snapshot'} onLoad={() => { setReceived(Date.now()); setFailed(false); }} onError={() => setFailed(true)} />}
      <div className="camera-caption"><span>{failed ? 'Snapshot unavailable' : snapshot ? received ? 'Snapshot received ' + new Date(received).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) + (!active ? ' · updates paused' : '') : 'Loading snapshot…' : 'Camera preview'}</span><div>
        {snapshot && <button type="button" disabled={!active} onClick={() => { setFailed(false); setTick(Date.now()); }}>Refresh image</button>}
        <button type="button" disabled={!active} onClick={() => { setFailed(false); setLive(true); }}>Open camera</button>
      </div></div>
    </>}
  </div>;
}
