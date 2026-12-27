"""Read explicitly bound equipment metadata; the notes remain their source of truth."""
import json
from pathlib import Path

FIELDS = ('model', 'firmware', 'interface', 'controller_host', 'build_volume', 'last_updated')


def equipment_notes(binding_path, alias):
    try:
        binding = json.loads(Path(binding_path).read_text(encoding='utf-8'))
        relative = Path(binding['printers'][alias])
        root = Path(binding['root']).resolve()
        source = (root / relative).resolve()
        if relative.is_absolute() or not source.is_relative_to(root):
            return None
        if any(part.casefold() in ('.local', 'dracars vault') for part in source.parts):
            return None
        # Read only scalar metadata from this one explicitly mapped note. Never
        # crawl notes, follow source references, or copy network/credential fields.
        with source.open(encoding='utf-8-sig') as stream:
            header = stream.read(16384).split('---', 2)
        if len(header) != 3 or header[0].strip():
            return None
        fields = {}
        for line in header[1].splitlines():
            key, separator, value = line.partition(':')
            if separator and key in FIELDS:
                fields[key] = value.strip().strip('\"\'')[:500]
        return dict(fields, source=source.relative_to(root).as_posix()) if fields else None
    except (OSError, ValueError, KeyError, TypeError):
        return None
