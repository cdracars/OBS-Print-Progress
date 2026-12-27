import { useState, type FormEvent } from 'react';
import type { Equipment } from '../model';
import type { Session } from '../session';
import { Button, Dialog, InlineError } from './ui';
import { EquipmentNotes } from './EquipmentNotes';

const classes = ['printer', 'host', 'camera', 'deployment', 'application', 'business_service', 'offering', 'technology_service'];
const relations = ['supports', 'controls', 'observes', 'runs_on', 'monitors', 'realized_by', 'has_offering'];
export function EquipmentDialog({ equipment, allEquipment, session, onClose, onConnection }: { equipment: Equipment | null; allEquipment: Equipment[]; session: Session; onClose: () => void; onConnection?: (id: string) => void }) {
  const [draft, setDraft] = useState(() => ({ name: equipment?.name || '', owner: equipment?.owner || '', location: equipment?.location || '', evidence: equipment?.evidence || '', lifecycle: equipment?.lifecycle || 'planned', class: equipment?.class || 'host' }));
  const [links, setLinks] = useState(equipment?.relationships || []), [linksChanged, setLinksChanged] = useState(false);
  const [relation, setRelation] = useState('supports'), [target, setTarget] = useState('');
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  function field(key: keyof typeof draft, value: string) { setDraft(previous => ({ ...previous, [key]: value })); }
  async function save(event: FormEvent) {
    event.preventDefault(); if (busy || session.state.status !== 'connected') return;
    setBusy(true); setError('');
    try {
      await session.api.saveEquipment(equipment?.ci_id || null, { ...draft, ...(linksChanged ? { relationships: links } : {}) });
      await session.client.refresh(); session.notify('Equipment record saved.'); onClose();
    } catch (problem) { setError(problem instanceof Error ? problem.message : 'Could not save record.'); }
    finally { setBusy(false); }
  }
  return <Dialog title={equipment ? `Edit ${equipment.name}` : 'Add equipment or service'} eyebrow="EQUIPMENT RECORD" onClose={onClose} busy={busy}>
    <form onSubmit={save}>
      {equipment && <EquipmentNotes equipment={equipment} />}
      {!equipment && <label>Record class<select value={draft.class} onChange={e => field('class', e.target.value)}>{classes.map(name => <option key={name} value={name}>{name.replaceAll('_', ' ')}</option>)}</select></label>}
      <label>Display name<input required maxLength={120} value={draft.name} onChange={e => field('name', e.target.value)} /></label>
      <div className="form-grid"><label>Owner<input maxLength={120} value={draft.owner} onChange={e => field('owner', e.target.value)} /></label><label>Location<input maxLength={120} value={draft.location} onChange={e => field('location', e.target.value)} /></label></div>
      <label>Lifecycle<select value={draft.lifecycle} onChange={e => field('lifecycle', e.target.value)}>{['planned', 'active', 'maintenance', 'retired'].map(name => <option key={name}>{name}</option>)}</select></label>
      <label>Qualification or maintenance notes<textarea rows={3} maxLength={500} placeholder="Model, firmware and what was actually checked" value={draft.evidence} onChange={e => field('evidence', e.target.value)} /></label>
      {equipment && <section className="relationship-editor"><h3>Relationships</h3>{links.map((link, index) => <div className="relationship-row" key={`${link.type}-${link.target}`}><span>{link.type.replaceAll('_', ' ')} → {allEquipment.find(record => record.ci_id === link.target)?.name || 'Unknown item'}</span><Button aria-label={`Remove relationship ${index + 1}`} onClick={() => { setLinks(links.filter((_, i) => i !== index)); setLinksChanged(true); }}>Remove</Button></div>)}<div className="form-grid"><label>Relationship<select value={relation} onChange={e => setRelation(e.target.value)}>{relations.map(name => <option key={name} value={name}>{name.replaceAll('_', ' ')}</option>)}</select></label><label>Related item<select value={target} onChange={e => setTarget(e.target.value)}><option value="">Choose existing item</option>{allEquipment.filter(item => item.ci_id !== equipment.ci_id).map(item => <option key={item.ci_id} value={item.ci_id}>{item.name} ({item.class})</option>)}</select></label></div><Button disabled={!target} onClick={() => { if (!links.some(link => link.type === relation && link.target === target)) { setLinks([...links, { type: relation, target }]); setLinksChanged(true); } }}>Add relationship</Button></section>}
      <p className="muted">Names can change without changing the equipment identity or existing OBS address. Manage its address and access in Connections & setup.</p><InlineError>{error}</InlineError>
      {equipment?.class === 'printer' && session.state.fleet?.printers.some(p => p.id === equipment.id && p.configured) && onConnection && <Button disabled={busy} onClick={() => onConnection(equipment.id)}>Connection settings</Button>}
      <div className="dialog-actions"><Button onClick={onClose} disabled={busy}>Cancel</Button><Button type="submit" variant="primary" disabled={busy || session.state.status !== 'connected'}>{busy ? 'Saving…' : 'Save record'}</Button></div>
    </form>
  </Dialog>;
}
