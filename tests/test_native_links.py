import threading
import unittest
from bridge.native_links import NativeLinks


class NativeLinkTests(unittest.TestCase):
    def test_verified_ethernet_is_preferred_then_falls_back_without_blocking_fleet(self):
        entered, release = threading.Event(), threading.Event()
        reachable = {'http://192.0.2.10/': True}
        def probe(url):
            entered.set()
            release.wait(2)
            return reachable.get(url, False)
        now = [100]
        links = NativeLinks({'printer': {'address': 'printer.example', 'ethernetAddress': '192.0.2.10', 'name': 'Mainsail'}},
                            probe=probe, clock=lambda: now[0])
        cfg = [{'id': 'printer', 'ip': 'printer.example', 'type': 'klipper'}]
        try:
            first = links.snapshot(cfg)
            self.assertEqual(first['printer']['url'], 'http://printer.example/')
            self.assertTrue(entered.wait(1))
            release.set()
            links.wait_for_checks()
            preferred = links.snapshot(cfg)['printer']
            self.assertEqual(preferred['url'], 'http://192.0.2.10/')
            self.assertEqual(preferred['connection'], 'Ethernet')
            reachable.clear()
            now[0] += 31
            links.snapshot(cfg)
            links.wait_for_checks()
            self.assertEqual(links.snapshot(cfg)['printer']['url'], 'http://printer.example/')
            changed = links.snapshot([dict(cfg[0], ip='replacement.example')])['printer']
            self.assertEqual(changed['url'], 'http://replacement.example/')
        finally:
            links.close()
