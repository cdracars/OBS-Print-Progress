"""Klipper / Moonraker printers (Voron, Snapmaker U1, Sovol, Creality K1 with
Moonraker, ...). Everything is proxied straight through, so the overlays see
the real Moonraker API but from the same origin - no CORS setup needed.
"""

import json
import math
import socket
import threading
import time
import urllib.error
import urllib.request
import uuid
from urllib.parse import urlsplit, urljoin, quote, parse_qsl, urlencode, urlunsplit

from .base import Adapter, describe_error, CommandRejected
from .httputil import send_error_json, CLIENT_GONE
from .print_files import safe_path, MAX_UPLOAD

HOP_HEADERS = {'connection', 'keep-alive', 'transfer-encoding', 'upgrade', 'proxy-connection', 'te', 'trailer'}


def positive_number(value):
    try:
        value = float(value)
        return value if math.isfinite(value) and value >= 0 else None
    except (ValueError, TypeError):
        return None


def remaining_estimate(state, elapsed, progress, slicer_total=None):
    if state == 'complete':
        return 0, 'complete'
    if state not in ('printing', 'paused'):
        return None, None
    elapsed, progress, total = map(positive_number, (elapsed, progress, slicer_total))
    if elapsed is not None and total is not None and total > elapsed:
        return total - elapsed, 'slicer'
    if elapsed and progress is not None and 0 < progress < 1:
        remaining = elapsed * (1 - progress) / progress
        return (remaining, 'elapsed-progress') if math.isfinite(remaining) else (None, None)
    return None, None


class MoonrakerAdapter(Adapter):
    kind = 'klipper'
    default_ports = (None, 7125)   # try port 80 (nginx) first, then Moonraker's own

    def __init__(self, cfg):
        super().__init__(cfg)
        self.base = None
        self.metadata_key = None
        self.metadata_lock = threading.Lock()
        self.slicer_total = None
        self.metadata_retry_at = 0

    # ---------------- connection ----------------

    def candidates(self):
        host = self.ip.rstrip('/')
        if host.startswith('http://') or host.startswith('https://'):
            return [host]
        if ':' in host.split('/')[0]:
            return ['http://' + host]
        return ['http://%s:%d' % (host, p) if p else 'http://' + host for p in self.default_ports]

    def resolve_base(self):
        last = None
        for base in self.candidates():
            try:
                with urllib.request.urlopen(base + '/server/info', timeout=4) as r:
                    info = json.loads(r.read().decode('utf-8'))
                if 'result' in info:
                    self.base = base
                    return base
            except Exception as err:
                last = err
        raise ConnectionError(describe_error(last) if last else 'Moonraker not found')

    def run(self):
        base = self.base or self.resolve_base()
        while not self.stop_event.is_set():
            try:
                url = base + '/printer/objects/query?print_stats&virtual_sdcard&extruder&heater_bed'
                with urllib.request.urlopen(url, timeout=5) as r:
                    st = json.loads(r.read().decode('utf-8'))['result']['status']
            except urllib.error.HTTPError as err:
                if err.code in (401, 403):
                    raise ConnectionError('Moonraker refused access (HTTP %d). Add this computer to trusted_clients in moonraker.conf.' % err.code)
                raise ConnectionError('Klipper not ready (HTTP %d)' % err.code)
            except Exception:
                self.base = None
                raise
            self.update_status(st)
            if self.stop_event.wait(3):
                return

    def update_status(self, status):
        ps = status.get('print_stats', {})
        state, filename = ps.get('state') or 'standby', ps.get('filename') or ''
        progress = status.get('virtual_sdcard', {}).get('progress')
        elapsed = ps.get('print_duration')
        remaining, source = remaining_estimate(state, elapsed, progress)
        self.update(online=True, message='', state=state, filename=filename,
                    progress=progress, elapsed=elapsed, remaining=remaining, remaining_source=source,
                    nozzle_target=status.get('extruder', {}).get('target'),
                    bed_target=status.get('heater_bed', {}).get('target'),
                    layer=(ps.get('info') or {}).get('current_layer'), total_layers=(ps.get('info') or {}).get('total_layer'),
                    nozzle=status.get('extruder', {}).get('temperature'), bed=status.get('heater_bed', {}).get('temperature'))
        key = (filename, self.snapshot()['_job_token'])
        if state not in ('printing', 'paused') or not filename:
            return
        with self.metadata_lock:
            if key != self.metadata_key:
                self.metadata_key, self.slicer_total, self.metadata_retry_at = key, None, 0
            if self.slicer_total is None and time.monotonic() >= self.metadata_retry_at:
                self.metadata_retry_at = time.monotonic() + 60
                try:
                    url = (self.base or self.resolve_base()) + '/server/files/metadata?filename=' + quote(filename, safe='')
                    with urllib.request.urlopen(url, timeout=3) as response:
                        self.slicer_total = positive_number(json.load(response)['result'].get('estimated_time')) or None
                except (OSError, ValueError, KeyError, TypeError, AttributeError):
                    # Metadata is optional; loss of an estimate isn't printer loss.
                    pass
            total = self.slicer_total
        remaining, source = remaining_estimate(state, elapsed, progress, total)
        with self.lock:
            if key == (self.state.get('filename'), self._job_token) and self.state.get('state') == state:
                self.state.update(remaining=remaining, remaining_source=source)

    def refresh_for_command(self):
        base = self.base or self.resolve_base()
        with urllib.request.urlopen(base + '/printer/objects/query?print_stats&virtual_sdcard&extruder&heater_bed', timeout=5) as response:
            st = json.load(response)['result']['status']
        self.update_status(st)

    def perform_command(self, action):
        operation = {'pause': 'pause', 'resume': 'resume', 'cancel': 'cancel'}[action]
        base = self.base or self.resolve_base()
        request = urllib.request.Request(base + '/printer/print/' + operation, data=b'', method='POST')
        try:
            with urllib.request.urlopen(request, timeout=5) as response:
                data = json.loads(response.read().decode() or '{}')
            if data.get('error'):
                raise CommandRejected('Moonraker rejected this command')
        except urllib.error.HTTPError as err:
            err.close()
            raise CommandRejected('Moonraker rejected the action (HTTP %d)' % err.code)

    # ---------------- proxy ----------------

    def list_print_files(self):
        base = self.base or self.resolve_base()
        with urllib.request.urlopen(base + '/server/files/list?root=gcodes', timeout=10) as response:
            return json.load(response)['result']

    def inspect_print_file(self, path):
        safe_path(path)
        return {'plates': [], 'expected_filename': path,
                'note': 'Sliced G-code only. Confirm the printer, nozzle, material and profile before starting.'}

    def upload_print_file(self, name, data):
        safe_path(name)
        if '/' in name or not data or len(data) > MAX_UPLOAD:
            raise ValueError('Choose a file up to 64 MiB with a simple filename')
        # Unique storage names avoid overwriting an existing job or operator file.
        stored = 'printdesk-' + uuid.uuid4().hex[:12] + '-' + name
        boundary = 'printdesk-' + uuid.uuid4().hex
        body = b''
        for key, value in (('root','gcodes'),('print','false')):
            body += ('--%s\r\nContent-Disposition: form-data; name="%s"\r\n\r\n%s\r\n' % (boundary,key,value)).encode()
        body += ('--%s\r\nContent-Disposition: form-data; name="file"; filename="%s"\r\nContent-Type: application/octet-stream\r\n\r\n' % (boundary,stored.replace('"','_'))).encode()
        body += data + ('\r\n--%s--\r\n' % boundary).encode()
        request = urllib.request.Request((self.base or self.resolve_base()) + '/server/files/upload', data=body,
                                         headers={'Content-Type':'multipart/form-data; boundary='+boundary})
        with urllib.request.urlopen(request, timeout=60) as response:
            result = json.load(response)
        if result.get('error'):
            raise ValueError('Printer rejected the upload')
        return {'path': stored}

    def start_file(self, path, options):
        safe_path(path)
        url = (self.base or self.resolve_base()) + '/printer/print/start?filename=' + quote(path, safe='')
        request = urllib.request.Request(url, data=b'', method='POST')
        try:
            with urllib.request.urlopen(request, timeout=8) as response:
                result = json.load(response)
            if result.get('error'):
                raise CommandRejected('Moonraker rejected the print start')
        except urllib.error.HTTPError as err:
            code=err.code;err.close()
            raise CommandRejected('Moonraker rejected the print start (HTTP %d)' % code)

    def handle(self, h, sub, query):
        if sub.startswith('/webcam'):
            return self.serve_camera(h)
        base = self.base
        if not base:
            try:
                base = self.resolve_base()
            except Exception as err:
                return send_error_json(h, 502, describe_error(err))
        if h.headers.get('Upgrade', '').lower() == 'websocket':
            return self.pipe_websocket(h, base, sub, query)
        url = base + sub + ('?' + query if query else '')
        self.proxy(h, url)

    def proxy(self, h, url):
        body = None
        if h.command in ('POST', 'PUT'):
            length = int(h.headers.get('Content-Length') or 0)
            body = h.rfile.read(length) if length else b''
        headers = {}
        for name in ('Range', 'Content-Type', 'Accept'):
            if h.headers.get(name):
                headers[name] = h.headers[name]
        req = urllib.request.Request(url, data=body, headers=headers, method=h.command)
        try:
            resp = urllib.request.urlopen(req, timeout=15)
        except urllib.error.HTTPError as err:
            resp = err
        except Exception as err:
            self.base = None
            return send_error_json(h, 502, describe_error(err))
        try:
            h.send_response(resp.status if hasattr(resp, 'status') else resp.code)
            for k, v in resp.headers.items():
                if k.lower() not in HOP_HEADERS and not k.lower().startswith('access-control'):
                    h.send_header(k, v)
            h.send_header('Connection', 'close')
            h.end_headers()
            if h.command == 'HEAD':
                return
            # read1 returns whatever has arrived, so MJPEG frames aren't held back
            read = getattr(resp, 'read1', resp.read)
            while True:
                chunk = read(65536)
                if not chunk:
                    break
                h.wfile.write(chunk)
                h.wfile.flush()
        except CLIENT_GONE:
            pass
        finally:
            resp.close()

    def pipe_websocket(self, h, base, sub, query):
        """Forward a websocket upgrade to Moonraker and relay raw bytes both ways."""
        parts = urlsplit(base)
        host, port = parts.hostname, parts.port or 80
        try:
            up = socket.create_connection((host, port), timeout=5)
        except Exception as err:
            return send_error_json(h, 502, describe_error(err))
        lines = ['GET %s%s HTTP/1.1' % (sub, '?' + query if query else ''), 'Host: %s:%d' % (host, port)]
        for k, v in h.headers.items():
            # Dropping Origin means Moonraker treats us like any non-browser client.
            if k.lower() not in ('host', 'origin'):
                lines.append('%s: %s' % (k, v))
        up.sendall(('\r\n'.join(lines) + '\r\n\r\n').encode('latin-1'))
        up.settimeout(None)
        client = h.connection
        client.settimeout(None)

        def pump(src, dst):
            try:
                while True:
                    data = src.recv(65536)
                    if not data:
                        break
                    dst.sendall(data)
            except OSError:
                pass
            finally:
                for s in (src, dst):
                    try:
                        s.shutdown(socket.SHUT_RDWR)
                    except OSError:
                        pass

        t = threading.Thread(target=pump, args=(up, client), daemon=True)
        t.start()
        pump(client, up)
        t.join(timeout=2)
        up.close()
        h.close_connection = True

    # ---------------- camera ----------------

    def camera_url(self):
        host = urlsplit(self.base or self.candidates()[0]).hostname
        web_root = 'http://%s/' % host  # webcams are usually served by nginx on port 80
        if self.cfg.get('camera'):
            return self.cfg['camera']
        try:
            with urllib.request.urlopen((self.base or self.resolve_base()) + '/server/webcams/list', timeout=4) as r:
                cams = json.loads(r.read().decode('utf-8'))['result']['webcams']
            for cam in cams:
                if cam.get('enabled', True) and cam.get('stream_url'):
                    return urljoin(web_root, cam['stream_url'])
        except Exception:
            pass
        return web_root + 'webcam/?action=stream'

    def serve_camera(self, h):
        self.proxy(h, self.camera_url())

    def camera_snapshot_url(self):
        base = self.base or self.candidates()[0]
        host = urlsplit(base).hostname
        web_root = 'http://%s/' % host
        custom = self.cfg.get('camera')
        if not custom:
            with urllib.request.urlopen((self.base or self.resolve_base()) + '/server/webcams/list', timeout=4) as response:
                cameras = json.load(response)['result']['webcams']
            for camera in cameras:
                if camera.get('enabled', True) and camera.get('snapshot_url'):
                    return urljoin(web_root, camera['snapshot_url'])
            raise ValueError('No snapshot address is configured for this camera')
        # Use the configured camera, rather than selecting a different webcam.
        parts = urlsplit(custom)
        query = dict(parse_qsl(parts.query))
        if query.get('action') == 'stream':
            query['action'] = 'snapshot'
            return urlunsplit(parts._replace(query=urlencode(query)))
        if parts.path.endswith('/stream'):
            return urlunsplit(parts._replace(path=parts.path[:-7] + '/snapshot'))
        if query.get('action') == 'snapshot' or parts.path.endswith('/snapshot'):
            return custom
        raise ValueError('This camera has no known still-image address. Open live video instead.')


class SnapmakerU1Adapter(MoonrakerAdapter):
    kind = 'snapmaker-u1'
    default_ports = (7125, None)   # U1 exposes Moonraker on 7125
