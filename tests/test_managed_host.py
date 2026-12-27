import json
import pathlib
import subprocess
import sys
import tempfile
import unittest
import urllib.error
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parents[1]

class ManagedHostTests(unittest.TestCase):
    def test_detached_start_reuse_private_runtime_and_stop(self):
        with tempfile.TemporaryDirectory(dir=ROOT, prefix='printdesk-demo-') as folder:
            config = pathlib.Path(folder) / 'printers.json'
            config.write_text('{"printers":[]}', encoding='utf8')
            runtime = pathlib.Path(folder) / 'host.json'
            def run(action):
                result = subprocess.run([sys.executable, str(ROOT / 'launch_dashboard.py'), action,
                    '--config', str(config), '--runtime', str(runtime), '--port', '0', '--no-browser'],
                    capture_output=True, text=True, timeout=20, cwd=ROOT)
                self.assertEqual(result.returncode, 0, result.stderr + result.stdout)
                return json.loads(result.stdout)
            try:
                first = run('start')
                self.assertTrue(first['running'])
                self.assertEqual(first['instance_id'], run('start')['instance_id'])
                self.assertEqual(first['instance_id'], run('status')['instance_id'])
                with urllib.request.urlopen(first['url'] + 'dashboard.html') as response:
                    self.assertIn('/web/assets/', response.read().decode())
                with self.assertRaises(urllib.error.HTTPError):
                    urllib.request.urlopen(urllib.request.Request(first['url'] + 'api/host/stop', data=b'{}', headers={'Content-Type':'application/json'}))
                for private in ('frontend/index.html', 'Frontend/index.html', '.runtime/probe.js', '.npm-cache/probe.js'):
                    with self.assertRaises(urllib.error.HTTPError):
                        urllib.request.urlopen(first['url'] + private)
                self.assertFalse(run('stop')['running'])
                self.assertFalse(run('status')['running'])
            finally:
                if runtime.exists():
                    run('stop')
