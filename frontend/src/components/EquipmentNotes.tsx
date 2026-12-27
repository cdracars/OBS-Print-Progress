import { Fragment } from 'react';
import type { Equipment } from '../model';

export function EquipmentNotes({ equipment }: { equipment: Equipment }) {
  const notes = equipment.source_notes;
  if (!notes) return null;
  return <section aria-label="Equipment notes"><h3>Equipment notes</h3>
    <dl className="detail-facts">{([['Model', notes.model], ['Firmware', notes.firmware], ['Interface', notes.interface], ['Controller / host', notes.controller_host], ['Build volume', notes.build_volume]] as const).filter(([, value]) => value).map(([label, value]) => <Fragment key={label}><dt>{label}</dt><dd>{value}</dd></Fragment>)}</dl>
    <p className="muted">Source: {notes.source}{notes.last_updated ? ` · Updated ${notes.last_updated}` : ''}. Documented equipment details; current connection and job readings come from the printer.</p>
  </section>;
}
