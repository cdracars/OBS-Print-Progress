import io
import json
import unittest
from unittest.mock import patch
from bridge.moonraker import MoonrakerAdapter
from bridge.cameras import CameraPool

class SnapshotTests(unittest.TestCase):
    def test_discovery_uses_snapshot_not_stream(self):
        ad = MoonrakerAdapter({'id': 'fixture', 'ip': 'fixture.invalid'})
        ad.base = 'http://fixture.invalid'
        data = {'result': {'webcams': [{'enabled': True, 'stream_url': '/stream', 'snapshot_url': '/snapshot'}]}}
        with patch('bridge.moonraker.urllib.request.urlopen', return_value=io.BytesIO(json.dumps(data).encode())):
            self.assertEqual(ad.camera_snapshot_url(), 'http://fixture.invalid/snapshot')

    def test_snapshot_closes_response_and_does_not_open_stream_pool(self):
        ad = MoonrakerAdapter({'id': 'fixture', 'ip': 'fixture.invalid', 'camera': 'http://fixture.invalid/webcam/?action=stream'})
        class Handler:
            wfile = io.BytesIO()
            def send_response(self, status): self.status = status
            def send_header(self, *args): pass
            def end_headers(self): pass
        handler = Handler()
        response = io.BytesIO(b'\xff\xd8fixture\xff\xd9')
        pool = CameraPool()
        with patch('bridge.cameras.urllib.request.urlopen', return_value=response) as read:
            pool.snapshot(handler, ad)
        self.assertEqual(handler.status, 200)
        self.assertEqual(handler.wfile.getvalue(), b'\xff\xd8fixture\xff\xd9')
        self.assertTrue(response.closed)
        self.assertEqual(pool.sources, {})
        self.assertIn('action=snapshot', read.call_args.args[0])
