"""Exercise the real Moonraker polling and command-refresh paths without hardware."""
import io
import json
import unittest
from unittest.mock import patch

from bridge.moonraker import MoonrakerAdapter, remaining_estimate


class MoonrakerEstimateTests(unittest.TestCase):
    def test_unknown_start_complete_and_overrun_estimates(self):
        cases = [
            (('printing', 0, 0, None), (None, None)),
            (('printing', 0, 0, 1800), (1800, 'slicer')),
            (('printing', 1200, .5, 900), (1200, 'elapsed-progress')),
            (('printing', 300, float('nan'), None), (None, None)),
            (('printing', float('inf'), .5, 900), (None, None)),
            (('cancelled', 300, .25, 1800), (None, None)),
            (('complete', 300, 1, 1800), (0, 'complete')),
        ]
        for values, expected in cases:
            with self.subTest(values=values):
                self.assertEqual(remaining_estimate(*values), expected)

    def test_poll_uses_slicer_time_without_counting_pause_duration(self):
        adapter = MoonrakerAdapter({'id': 'fixture', 'ip': 'fixture.invalid'})
        adapter.base = 'http://fixture.invalid'
        status = {'print_stats': {'state': 'paused', 'filename': 'parts/a b.gcode',
                                 'print_duration': 300, 'total_duration': 2400},
                  'virtual_sdcard': {'progress': .25}}
        requests = []
        def read(url, **kwargs):
            requests.append(url)
            result = {'status': status} if '/objects/query?' in url else {'estimated_time': 1800}
            return io.BytesIO(json.dumps({'result': result}).encode())
        with patch('bridge.moonraker.urllib.request.urlopen', side_effect=read), patch.object(adapter.stop_event, 'wait', return_value=True):
            adapter.run()
            self.assertEqual(adapter.snapshot()['remaining'], 1500)
            self.assertEqual(adapter.snapshot()['remaining_source'], 'slicer')
            adapter.refresh_for_command()
        metadata = [url for url in requests if '/files/metadata?' in url]
        self.assertEqual(len(metadata), 1, 'Reuse metadata across poll and command refresh')
        self.assertIn('filename=parts%2Fa%20b.gcode', metadata[0])

    def test_missing_metadata_falls_back_to_elapsed_and_progress(self):
        adapter = MoonrakerAdapter({'id': 'fixture', 'ip': 'fixture.invalid'})
        adapter.base = 'http://fixture.invalid'
        def read(url, **kwargs):
            if '/files/metadata?' in url:
                raise OSError('No metadata available')
            return io.BytesIO(json.dumps({'result': {'status': {
                'print_stats': {'state': 'printing', 'filename': 'part.gcode', 'print_duration': 300},
                'virtual_sdcard': {'progress': .25}}}}).encode())
        with patch('bridge.moonraker.urllib.request.urlopen', side_effect=read), patch.object(adapter.stop_event, 'wait', return_value=True):
            adapter.run()
        state = adapter.snapshot()
        self.assertTrue(state['online'])
        self.assertEqual(state['remaining'], 900)
        self.assertEqual(state['remaining_source'], 'elapsed-progress')

    def test_same_filename_new_job_refreshes_cached_metadata(self):
        adapter = MoonrakerAdapter({'id': 'fixture', 'ip': 'fixture.invalid'})
        adapter.base = 'http://fixture.invalid'
        status = {'print_stats': {'state': 'printing', 'filename': 'part.gcode', 'print_duration': 300},
                  'virtual_sdcard': {'progress': .25}}
        responses = [io.BytesIO(b'{"result":{"estimated_time":1800}}'),
                     io.BytesIO(b'{"result":{"estimated_time":2400}}')]
        with patch('bridge.moonraker.urllib.request.urlopen', side_effect=responses) as read:
            adapter.update_status(status)
            first = adapter.snapshot()
            status['print_stats']['state'] = 'complete'
            adapter.update_status(status)
            status['print_stats'].update(state='printing', print_duration=0)
            status['virtual_sdcard']['progress'] = 0
            adapter.update_status(status)
        self.assertEqual(read.call_count, 2)
        self.assertNotEqual(adapter.snapshot()['_job_token'], first['_job_token'])
        self.assertEqual(adapter.snapshot()['remaining'], 2400)
