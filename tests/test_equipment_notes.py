"""Equipment notes stay connected to their source without inventing live state."""
import json
from pathlib import Path
import tempfile
import unittest

from bridge.dashboard import Dashboard
from bridge.equipment_notes import equipment_notes


class EquipmentNotesTests(unittest.TestCase):
    def test_source_updates_appear_without_overwriting_operator_notes(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            source = root / 'printer.md'
            source.write_text('---\nmodel: Fixture\nfirmware: Klipper\nlast_updated: 2026-12-27\npassword: SECRET\n---\nPrivate body', encoding='utf8')
            binding = root / 'equipment-notes.json'
            binding.write_text(json.dumps({'root': str(root), 'printers': {'sam': 'printer.md'}}))
            app = Dashboard(str(root / 'inventory.sqlite3'))
            app.sync([{'id': 'sam', 'type': 'klipper'}])
            item = app.items()[0]
            self.assertEqual(item['source_notes']['model'], 'Fixture')
            self.assertNotIn('SECRET', json.dumps(item))
            self.assertNotIn('Private body', json.dumps(item))
            app.update_item(item['ci_id'], {'evidence': 'Operator note'})
            app.enable_controls(item['ci_id'], True)
            source.write_text('---\nmodel: Fixture\nfirmware: Kalico\n---', encoding='utf8')
            refreshed = app.items()[0]
            self.assertEqual(refreshed['source_notes']['firmware'], 'Kalico')
            self.assertEqual(refreshed['evidence'], 'Operator note')
            self.assertEqual(refreshed['ci_id'], item['ci_id'])
            source.unlink()
            self.assertNotIn('source_notes', app.items()[0])
            self.assertEqual(app.items()[0]['evidence'], 'Operator note')

    def test_only_explicit_allowed_sources_are_read(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            binding = root / 'equipment-notes.json'
            notes_root = root / 'notes'
            notes_root.mkdir()
            for relative in ('../outside.md', '.local/note.md', 'Dracars Vault/note.md'):
                source = notes_root / relative
                source.parent.mkdir(parents=True, exist_ok=True)
                source.write_text('---\nmodel: Excluded fixture\n---', encoding='utf8')
                binding.write_text(json.dumps({'root': str(notes_root), 'printers': {'sam': relative}}))
                self.assertIsNone(equipment_notes(binding, 'sam'))
            binding.write_text('malformed')
            self.assertIsNone(equipment_notes(binding, 'sam'))
