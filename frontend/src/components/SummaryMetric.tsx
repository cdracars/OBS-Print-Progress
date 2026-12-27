export function SummaryMetric({ label, value, foot, preview, onClick, className = '', ariaLabel, note, action = 'See printers' }: {
  label: string; value: number | null; foot: string; preview: string[]; onClick: () => void;
  className?: string; ariaLabel?: string; note?: string; action?: string;
}) {
  return <div className="metric-container"><button type="button" className={'metric ' + className} aria-label={(ariaLabel || label) + ', ' + (value ?? 'loading')} title={note || preview.join('\n')} onClick={onClick}>
    <strong>{value ?? '—'}</strong><span>{label}<small>{foot}</small></span><span className="visually-hidden">{action}</span>
  </button></div>;
}
