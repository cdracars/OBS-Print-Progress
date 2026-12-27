"""Single-file print dispatch. Upload is always separate from machine motion."""
import hashlib
import json
import posixpath
import re
import secrets
import threading
import time

from .base import CommandRejected

MAX_UPLOAD = 64 * 1024 * 1024


def safe_path(path, extensions=('.gcode', '.gco', '.g')):
    if not isinstance(path, str) or not path or len(path) > 500 or path.startswith('/') or '\\' in path:
        raise ValueError('Choose a relative printer file path')
    if any(c in path for c in '\r\n\0') or any(part in ('', '.', '..') for part in path.split('/')):
        raise ValueError('Invalid printer file path')
    if not path.lower().endswith(extensions):
        raise ValueError('Choose a sliced print file for this printer')
    return path


def file_version(item):
    return hashlib.sha256(json.dumps([item.get(k) for k in ('path','size','modified')]).encode()).hexdigest()


class PrintFiles:
    def __init__(self, dashboard, clock=time.time):
        self.dashboard, self.clock = dashboard, clock
        self.lock, self.tickets = threading.RLock(), {}

    def target(self, ci_id, configs, adapters, writing=False):
        card = next((c for c in self.dashboard.fleet(configs, adapters)['printers'] if c['ci_id']==ci_id), None)
        if not card or not card['configured']:
            raise ValueError('Printer connection not found')
        adapter = adapters.get(card['id'])
        if not adapter or not hasattr(adapter,'list_print_files'):
            raise ValueError('File selection is not implemented for this printer; use its native controls or slicer')
        if card['connection']['state'] not in ('online','stale') or writing and card['connection']['state']!='online':
            raise ValueError('Wait for a fresh online printer observation')
        if writing and card['lifecycle'] != 'active':
            raise ValueError('File changes require active equipment')
        return card, adapter

    def listing(self, ci_id, configs, adapters):
        card, adapter = self.target(ci_id, configs, adapters)
        files=[]
        for item in adapter.list_print_files()[:2000]:
            try:
                path=safe_path(item.get('path'), ('.gcode','.gco','.g','.3mf'))
                size=int(item.get('size') or 0)
                modified=float(item.get('modified') or 0)
            except (ValueError,TypeError,AttributeError):
                continue
            files.append({'path':path,'size':size,'modified':modified})
        files.sort(key=lambda f: (-f['modified'],f['path']))
        return {'files':files,'ci_id':ci_id,'name':card['name'],
                'can_upload':hasattr(adapter,'upload_print_file') and card['lifecycle']=='active' and card['connection']['state']=='online',
                'can_start':hasattr(adapter,'start_file') and card['lifecycle']=='active' and card['capabilities']['controls_enabled'] and card['job']['state'] in ('standby','complete','cancelled'),
                'controls_enabled':card['capabilities']['controls_enabled'],
                'reason':card['capabilities']['control_reason'],
                'extensions':'.gcode.3mf' if card['type']=='bambu' else '.gcode,.gco,.g'}

    def upload(self, ci_id, name, data, configs, adapters):
        card, adapter=self.target(ci_id,configs,adapters,writing=True)
        if not hasattr(adapter,'upload_print_file'):
            raise ValueError('Uploads are not supported for this printer')
        if not data or len(data)>MAX_UPLOAD:
            raise ValueError('Choose a non-empty file up to 64 MiB')
        with self.lock:
            result=adapter.upload_print_file(name,data)
            with self.dashboard.lock, self.dashboard.db() as db:
                self.dashboard._record(db,ci_id,'file_uploaded',{'path':result['path'],'size':len(data),'starts_print':False})
            return result

    def prepare(self, ci_id, path, configs, adapters):
        with self.lock:
            card, adapter=self.target(ci_id,configs,adapters)
            if not hasattr(adapter,'start_file'):
                raise ValueError('Starting files is not supported for this printer')
            item=next((f for f in self.listing(ci_id,configs,adapters)['files'] if f['path']==path),None)
            if not item:
                raise ValueError('File is no longer on this printer; refresh the list')
            details=adapter.inspect_print_file(path)
            self.tickets={k:v for k,v in self.tickets.items() if self.clock()-v['at']<180}
            if len(self.tickets)>=128:
                raise ValueError('Too many pending selections; wait before trying again')
            ticket=secrets.token_urlsafe(24)
            self.tickets[ticket]={'at':self.clock(),'ci_id':ci_id,'id':card['id'],'revision':card['revision'],
                                  'prior_job_token':card['job']['token'],'version':file_version(item),'path':path,'details':details}
            return dict(details,ticket=ticket,path=path,printer=card['name'],expires_in=180)

    def start(self, ci_id, request, configs, adapters):
        request_id=request.get('request_id')
        if not isinstance(request_id,str) or not re.fullmatch(r'[A-Za-z0-9_-]{1,100}',request_id):
            raise ValueError('A bounded unique request ID is required')
        with self.dashboard.lock:
            dispatch=self.dashboard.command_locks.setdefault('dispatch',threading.Lock())
        with dispatch, self.lock:
            previous=self.dashboard.get_command(request_id)
            identity={'ci_id':ci_id,'selection':request.get('ticket'),'options':request.get('options') or {}}
            if previous:
                if previous.get('action')!='start' or any(previous.get(k)!=v for k,v in identity.items()):
                    raise ValueError('Request ID belongs to another operation')
                return previous
            selected=self.tickets.get(request.get('ticket'))
            if not selected or selected['ci_id']!=ci_id or self.clock()-selected['at']>=180:
                raise ValueError('Selection expired. Choose the file again')
            if request.get('bed_clear') is not True or request.get('profile_checked') is not True:
                raise ValueError('Confirm the bed is clear and the file matches this printer, material and nozzle')
            with self.dashboard.lock, self.dashboard.db() as db:
                records=[json.loads(row[0]) for row in db.execute('SELECT data FROM commands')]
            if any(c['ci_id']==ci_id and c['action']=='start' and c['outcome'] in ('pending','accepted','unknown') for c in records):
                raise ValueError('A previous start is awaiting confirmation or review. Inspect and resolve it before sending another start')
            card, adapter=self.target(ci_id,configs,adapters)
            if hasattr(adapter,'refresh_for_command'):
                adapter.refresh_for_command()
            card,adapter=self.target(ci_id,configs,adapters,writing=True)
            if not card['capabilities']['controls_enabled']:
                raise ValueError('Enable supervised controls in the printer details first')
            if card['job']['state'] not in ('standby','complete','cancelled'):
                raise ValueError('Printer is busy or needs attention; no file was started')
            if card['revision']!=selected['revision'] or card['job']['token']!=selected['prior_job_token']:
                raise ValueError('Printer configuration or job changed. Choose the file again')
            item=next((f for f in self.listing(ci_id,configs,adapters)['files'] if f['path']==selected['path']),None)
            if not item or file_version(item)!=selected['version']:
                raise ValueError('Selected file changed. Refresh the list and review it again')
            options=request.get('options') or {}
            if hasattr(adapter,'validate_start_options'):
                adapter.validate_start_options(selected['path'],selected['details'],options)
            elif options:
                raise ValueError('This printer has no additional start options')
            # Archive inspection can take time. Recheck the live target after it,
            # immediately before recording and sending a motion-producing request.
            if hasattr(adapter,'refresh_for_command'):
                adapter.refresh_for_command()
            latest,adapter=self.target(ci_id,configs,adapters,writing=True)
            if (latest['revision']!=selected['revision'] or latest['job']['token']!=selected['prior_job_token'] or
                    latest['job']['state'] not in ('standby','complete','cancelled') or not latest['capabilities']['controls_enabled']):
                raise ValueError('Printer state changed during file inspection. Review the selection again')
            command=dict(identity,request_id=request_id,id=card['id'],action='start',at=self.clock(),
                         job_token=card['job']['token'],path=selected['path'],
                         expected_filename=selected['details']['expected_filename'],outcome='pending',message='Recorded before dispatch; never retried automatically.')
            self.dashboard._save_command(command)
            try:
                adapter.start_file(selected['path'],options)
                command.update(outcome='accepted',message='Start sent; waiting for a fresh matching print observation.')
            except CommandRejected as err:
                command.update(outcome='failed',message=str(err))
            except Exception:
                command.update(outcome='unknown',message='Start delivery is uncertain. Inspect the printer; do not resend automatically.')
            self.dashboard._save_command(command)
            self.tickets.pop(request.get('ticket'),None)
            return command

    def resolve_not_started(self, ci_id, request, configs, adapters):
        with self.dashboard.lock:
            dispatch=self.dashboard.command_locks.setdefault('dispatch',threading.Lock())
        with dispatch, self.lock:
            previous=self.dashboard.get_command(request.get('request_id'))
            if not previous or previous.get('ci_id')!=ci_id or previous.get('action')!='start' or previous['outcome']!='unknown':
                raise ValueError('There is no uncertain start to review for this printer')
            if request.get('confirmed_not_started') is not True:
                raise ValueError('Inspect the printer and explicitly confirm no print started')
            card, adapter=self.target(ci_id,configs,adapters,writing=True)
            if hasattr(adapter,'refresh_for_command'):adapter.refresh_for_command()
            card,adapter=self.target(ci_id,configs,adapters,writing=True)
            if card['job']['state'] not in ('standby','complete','cancelled'):
                raise ValueError('The printer may be busy. Do not resolve it as not started')
            previous.update(outcome='reviewed_not_started',message='Operator inspected the printer and recorded that no print started; the original request was not retried.')
            self.dashboard._save_command(previous)
            return previous
