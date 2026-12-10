import { useState } from 'react';
import { Button, Dialog, InlineError } from './ui';

export type Confirmation = { title: string; message: string; label: string; run: () => Promise<void> };
export function ConfirmDialog({ confirmation, enabled, onClose }: { confirmation: Confirmation; enabled: boolean; onClose: () => void }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  return <Dialog title={confirmation.title} eyebrow="CHECK THE TARGET" onClose={onClose} busy={busy}>
    <p>{confirmation.message}</p><InlineError>{error}</InlineError><div className="dialog-actions"><Button onClick={onClose} disabled={busy}>Go back</Button><Button variant="danger" disabled={!enabled || busy} onClick={async () => {
      setBusy(true); setError('');
      try { await confirmation.run(); onClose(); }
      catch (problem) { setError(problem instanceof Error ? problem.message : 'The operation did not complete.'); }
      finally { setBusy(false); }
    }}>{busy ? 'Sending once…' : confirmation.label}</Button></div>
  </Dialog>;
}
