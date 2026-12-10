import { useId, useState } from 'react';

export function SummaryMetric({ label, value, foot, preview, onClick, className = '', ariaLabel, note, action = 'See printers →' }: {
  label: string; value: number | null; foot: string; preview: string[]; onClick: () => void;
  className?: string; ariaLabel?: string; note?: string; action?: string;
}) {
  const id = useId();
  const [peek, setPeek] = useState(false);
  const showPeek = peek && value !== null && value > 0;
  return <div className="metric-container" onMouseEnter={() => setPeek(true)} onMouseLeave={() => setPeek(false)}
    onFocus={() => setPeek(true)} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setPeek(false); }}
    onKeyDown={event => { if (event.key === 'Escape') setPeek(false); }}>
    <button type="button" className={`metric ${className}`} aria-label={ariaLabel || label} aria-describedby={showPeek ? id : undefined}
      onClick={() => { setPeek(false); onClick(); }}>
      <span>{label}</span><div><strong>{value ?? '—'}</strong><small>{foot}</small></div>
      {note && <p>{note}</p>}<b className="metric-action">{action}</b>
    </button>
    {showPeek && <div className="metric-preview" role="tooltip" id={id}><strong>{label}</strong>
      {preview.length ? <ul>{preview.map((text, index) => <li key={index}>{text}</li>)}</ul> : <p>{value === null ? 'Waiting for the workshop…' : 'No printers in this group.'}</p>}
      <button type="button" className="metric-preview-open" onClick={() => { setPeek(false); onClick(); }}>Click to open</button>
    </div>}
  </div>;
}
