"""Non-blocking checks of explicitly recorded native dashboard addresses."""
import threading
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor, wait
from urllib.parse import urlsplit


def http_url(address):
    try:
        value = str(address or '').strip()
        url = value if '://' in value else 'http://' + value
        parsed = urlsplit(url)
        if parsed.scheme not in ('http', 'https') or not parsed.hostname or parsed.username or parsed.password:
            return None
        return url.rstrip('/') + '/'
    except ValueError:
        return None


def reachable(url):
    try:
        with urllib.request.urlopen(url, timeout=2) as response:
            # Do not treat a redirect to another host as the verified dashboard.
            return response.status == 200 and urlsplit(response.url).hostname == urlsplit(url).hostname
    except Exception:
        return False


class NativeLinks:
    def __init__(self, records=None, probe=reachable, clock=time.time):
        self.records, self.probe, self.clock = records or {}, probe, clock
        self.pool = ThreadPoolExecutor(max_workers=4, thread_name_prefix='native-link')
        self.lock, self.checks = threading.Lock(), {}

    def snapshot(self, configs):
        result = {}
        with self.lock:
            for cfg in configs:
                if cfg.get('type') not in ('klipper', 'snapmaker-u1', 'elegoo-cc'):
                    continue
                current = http_url(cfg.get('ip'))
                if not current:
                    continue
                record = self.records.get(cfg['id'], {})
                original, ethernet = http_url(record.get('address')), http_url(record.get('ethernetAddress'))
                link = {'url': current, 'connection': 'Configured address', 'checking': False}
                if ethernet and current in (original, ethernet):
                    check = self.checks.get(ethernet)
                    if check and check[0].done():
                        if check[0].result():
                            link.update(url=ethernet, connection='Ethernet', checked_at=check[1])
                    if not check or check[0].done() and self.clock() - check[1] >= 30:
                        self.checks[ethernet] = (self.pool.submit(self.probe, ethernet), self.clock())
                    link['checking'] = not self.checks[ethernet][0].done()
                result[cfg['id']] = link
        return result

    def wait_for_checks(self):
        with self.lock:
            pending = [item[0] for item in self.checks.values()]
        wait(pending)

    def close(self):
        self.pool.shutdown(wait=False)
