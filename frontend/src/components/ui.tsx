import { Component, useEffect, useRef, type ButtonHTMLAttributes, type PropsWithChildren, type ReactNode } from 'react';

export function Button({ variant = 'secondary', className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: string }) {
  return <button type="button" {...props} className={`button ${variant} ${className}`} />;
}
export function PrinterSymbol() {
  return <svg viewBox="0 0 40 40" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true"><path d="M8 33V6h24v27M5 34h30M8 11h24M20 11v7m-4 0h8v6h-8zM12 30h16l-3-4H15z" /></svg>;
}
export function Dialog({ title, eyebrow, onClose, children, wide = false, busy = false }: PropsWithChildren<{ title: string; eyebrow?: string; onClose: () => void; wide?: boolean; busy?: boolean }>) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    ref.current?.showModal();
    return () => { if (opener?.isConnected) opener.focus({ preventScroll: true }); };
  }, []);
  return <dialog ref={ref} className={wide ? 'dialog wide-dialog' : 'dialog'} aria-label={title} onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <div className="dialog-heading"><div>{eyebrow && <div className="eyebrow">{eyebrow}</div>}<h2>{title}</h2></div><button type="button" className="icon-button" disabled={busy} onClick={onClose} aria-label={`Close ${title}`}>×</button></div>
    {children}
  </dialog>;
}
export function InlineError({ children }: { children?: ReactNode }) { return children ? <div className="inline-error" role="alert">{children}</div> : null; }
export class DisplayBoundary extends Component<PropsWithChildren, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    return this.state.failed ? <main className="display-failure"><h1>The dashboard display couldn’t update.</h1><p>This is a display error. It does not establish that a printer disconnected or stopped.</p><Button onClick={() => window.location.reload()}>Reload dashboard</Button></main> : this.props.children;
  }
}
