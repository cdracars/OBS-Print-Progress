"""Manage the local dashboard host without keeping a terminal open."""
import argparse
import contextlib
import hashlib
import json
import os
from pathlib import Path
import secrets
import socket
import subprocess
import sys
import time
import urllib.request
import webbrowser

ROOT = Path(__file__).resolve().parent

@contextlib.contextmanager
def instance_lock(path):
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(str(path) + '.lock', 'a+b') as stream:
        stream.seek(0); stream.write(b'0'); stream.flush(); stream.seek(0)
        if os.name == 'nt':
            import msvcrt
            msvcrt.locking(stream.fileno(), msvcrt.LK_LOCK, 1)
        else:
            import fcntl
            fcntl.flock(stream.fileno(), fcntl.LOCK_EX)
        try:
            yield
        finally:
            stream.seek(0)
            if os.name == 'nt':
                msvcrt.locking(stream.fileno(), msvcrt.LK_UNLCK, 1)
            else:
                fcntl.flock(stream.fileno(), fcntl.LOCK_UN)

def info(record):
    try:
        with urllib.request.urlopen(record['url'] + 'api/info', timeout=1) as response:
            payload = json.load(response)
        return payload if payload.get('app') == 'print-desk' and payload.get('instance_id') == record['instance_id'] and payload.get('config_fingerprint') == record['config_fingerprint'] else None
    except (OSError, ValueError, KeyError):
        return None

def manage(args):
    runtime = Path(args.runtime).resolve()
    config = Path(args.config).resolve()
    fingerprint = hashlib.sha256(os.path.normcase(str(config)).encode()).hexdigest()
    with instance_lock(runtime):
        try:
            record = json.loads(runtime.read_text(encoding='utf8'))
        except (OSError, ValueError):
            record = {}
        running = bool(info(record)) if record else False
        if running and record.get('config_fingerprint') != fingerprint:
            raise ValueError('This launcher record belongs to another configuration. Use its configuration or a different runtime file.')
        if args.action in ('stop', 'restart') and running:
            request = urllib.request.Request(record['url'] + 'api/host/stop', data=json.dumps({'token': record['stop_token']}).encode(), headers={'Content-Type':'application/json'})
            with urllib.request.urlopen(request, timeout=3) as response:
                response.read()
            deadline = time.monotonic() + 8
            while info(record) and time.monotonic() < deadline:
                time.sleep(.1)
            running = bool(info(record))
            if running:
                raise ValueError('The dashboard is still shutting down. No process was forcibly stopped.')
            runtime.unlink(missing_ok=True)
        if args.action in ('start', 'restart') and not running:
            with socket.socket() as probe:
                try:
                    probe.bind(('127.0.0.1', args.port))
                except OSError:
                    probe.bind(('127.0.0.1', 0))
                port = probe.getsockname()[1]
            record = {'url': 'http://localhost:%d/' % port, 'instance_id': secrets.token_hex(16),
                      'stop_token': secrets.token_hex(32), 'config_fingerprint': fingerprint}
            environment = dict(os.environ, PRINTDESK_INSTANCE=record['instance_id'], PRINTDESK_STOP_TOKEN=record['stop_token'], PRINTDESK_CONFIG_FINGERPRINT=fingerprint)
            options = {'creationflags': subprocess.DETACHED_PROCESS | subprocess.CREATE_NEW_PROCESS_GROUP | subprocess.CREATE_NO_WINDOW} if os.name == 'nt' else {'start_new_session': True}
            log = runtime.parent / 'dashboard.log'
            with log.open('ab') as output:
                process = subprocess.Popen([sys.executable, '-u', str(ROOT / 'server.py'), '--port', str(port), '--host', '127.0.0.1', '--config', str(config), '--no-browser'], cwd=ROOT, env=environment, stdin=subprocess.DEVNULL, stdout=output, stderr=output, **options)
            record['pid'] = process.pid
            temporary = runtime.with_suffix('.tmp')
            temporary.write_text(json.dumps(record), encoding='utf8'); temporary.replace(runtime)
            deadline = time.monotonic() + 12
            while not info(record) and process.poll() is None and time.monotonic() < deadline:
                time.sleep(.15)
            running = bool(info(record))
            if not running:
                raise ValueError('The dashboard did not become ready. Check %s. The instance record was retained for recovery.' % log)
        result = {'running': running}
        if running:
            result.update({key: record[key] for key in ('url', 'instance_id', 'pid')})
            if args.action in ('start', 'restart') and not args.no_browser:
                webbrowser.open(record['url'])
        return result

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', nargs='?', choices=('start', 'status', 'stop', 'restart'), default='start')
    parser.add_argument('--config', default=str(ROOT / 'printers.json'))
    parser.add_argument('--runtime', default=str(ROOT / '.runtime' / 'host.json'))
    parser.add_argument('--port', type=int, default=8786)
    parser.add_argument('--no-browser', action='store_true')
    try:
        print(json.dumps(manage(parser.parse_args())))
    except (OSError, ValueError) as error:
        print(str(error), file=sys.stderr); sys.exit(1)

if __name__ == '__main__':
    main()
