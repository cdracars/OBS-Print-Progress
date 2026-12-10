import { useEffect, useRef, useState } from 'react';
import type { Printer } from '../model';
import { usePageVisible } from '../hooks';
import { PrinterSymbol } from './ui';

export function CameraView({ printer, hostAvailable, demo, suspended = false }: { printer: Printer; hostAvailable: boolean; demo: boolean; suspended?: boolean }) {
  const [requested, setRequested] = useState(false), [loaded, setLoaded] = useState(false), [error, setError] = useState(false);
  const [onScreen, setOnScreen] = useState(true);
  const container = useRef<HTMLDivElement>(null);
  const visible = usePageVisible();
  const active = requested && hostAvailable && visible && onScreen && !suspended;
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined' || !container.current) return;
    const observer = new IntersectionObserver(entries => setOnScreen(entries[0]?.isIntersecting ?? true), { rootMargin: '200px' });
    observer.observe(container.current); return () => observer.disconnect();
  }, []);
  useEffect(() => { if (!active) setLoaded(false); }, [active]);
  if (!printer.camera.available) return <div className="camera-unavailable"><PrinterSymbol /><span>Camera not available for this printer</span></div>;
  const url = printer.camera.url + (demo ? '?demo=1' : '');
  return <div className={`camera-view ${requested ? 'camera-open' : ''}`} ref={container}>
    {requested ? <>
      <img src={active ? url : undefined} hidden={!active} alt={`${printer.name} camera`} onLoad={() => setLoaded(true)} onError={() => { setRequested(false); setError(true); }} />
      {(!active || !loaded) && <span className="camera-message" role="status">{!hostAvailable ? 'Preview paused · host disconnected' : !active ? 'Preview paused' : 'Connecting to camera…'}</span>}
      <button className="camera-close" onClick={() => setRequested(false)} type="button">Close camera</button>
    </> : <><PrinterSymbol /><span>{error ? 'Camera unavailable. Printer status is separate.' : 'A closer look, when you need it.'}</span><button type="button" disabled={!hostAvailable} onClick={() => { setError(false); setLoaded(false); setRequested(true); }}>{error ? 'Retry camera' : 'Open camera'}</button></>}
  </div>;
}
