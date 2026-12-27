import json
import tempfile
import threading
import unittest
import io
import zipfile
import time
import urllib.request
import urllib.error
from types import SimpleNamespace
from unittest.mock import patch
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from bridge.moonraker import MoonrakerAdapter
from bridge.base import Adapter
from bridge.dashboard import Dashboard
from bridge.print_files import PrintFiles


class MoonrakerFiles(unittest.TestCase):
    def test_files_upload_and_start_use_distinct_endpoints(self):
        calls = []
        class Printer(BaseHTTPRequestHandler):
            def log_message(self, *args): pass
            def do_GET(self):
                payload = {'result': [{'path': 'parts/cube.gcode', 'size': 123, 'modified': 42}]}
                data = json.dumps(payload).encode()
                self.send_response(200); self.send_header('Content-Length',str(len(data))); self.end_headers(); self.wfile.write(data)
            def do_POST(self):
                body = self.rfile.read(int(self.headers.get('Content-Length',0)))
                calls.append((self.path,body,self.headers.get('Content-Type')))
                data=b'{"result":"ok"}'
                self.send_response(200);self.send_header('Content-Length',str(len(data)));self.end_headers();self.wfile.write(data)
        host=ThreadingHTTPServer(('127.0.0.1',0),Printer)
        worker=threading.Thread(target=host.serve_forever,daemon=True);worker.start()
        ad=MoonrakerAdapter({'id':'printer','ip':'127.0.0.1:%d'%host.server_port})
        ad.base='http://'+ad.ip
        try:
            self.assertEqual(ad.list_print_files()[0]['path'],'parts/cube.gcode')
            ad.upload_print_file('safe.gcode',b'G28\n')
            self.assertEqual(len(calls),1,'Upload must never start a job')
            self.assertEqual(calls[0][0],'/server/files/upload')
            self.assertIn(b'name="print"\r\n\r\nfalse',calls[0][1])
            ad.start_file('parts/cube.gcode',{})
            self.assertEqual(calls[1][0],'/printer/print/start?filename=parts%2Fcube.gcode')
            with self.assertRaises(ValueError):ad.upload_print_file('../config.cfg',b'unsafe')
        finally:
            host.shutdown();worker.join();host.server_close()


class DispatchTests(unittest.TestCase):
    def test_start_is_confirmed_only_after_matching_new_job_observation(self):
        class Printer(Adapter):
            def list_print_files(self):return [{'path':'cube.gcode','size':123,'modified':42}]
            def inspect_print_file(self,path):return {'plates':[], 'expected_filename':path}
            def start_file(self,path,options):pass
        with tempfile.TemporaryDirectory() as folder:
            cfg={'id':'printer','ip':'printer.example','type':'klipper'}
            ad=Printer(cfg);ad.update(online=True,state='standby')
            dashboard=Dashboard(str(Path(folder)/'db.sqlite3'))
            card=dashboard.fleet([cfg],{'printer':ad})['printers'][0]
            dashboard.update_item(card['ci_id'],{'evidence':'Supervised fixture'})
            dashboard.enable_controls(card['ci_id'],True)
            service=PrintFiles(dashboard)
            selected=service.prepare(card['ci_id'],'cube.gcode',[cfg],{'printer':ad})
            request={'request_id':'start','ticket':selected['ticket'],'bed_clear':True,'profile_checked':True}
            self.assertEqual(service.start(card['ci_id'],request,[cfg],{'printer':ad})['outcome'],'accepted')
            ad.update(state='printing',filename='different.gcode')
            self.assertEqual(dashboard.fleet([cfg],{'printer':ad})['printers'][0]['last_command']['outcome'],'accepted')
            ad.update(state='printing',filename='cube.gcode')
            self.assertEqual(dashboard.fleet([cfg],{'printer':ad})['printers'][0]['last_command']['outcome'],'confirmed')

    def test_connected_but_stale_can_browse_without_granting_write_permission(self):
        class Printer(Adapter):
            def list_print_files(self):return [{'path':'cube.gcode','size':123,'modified':42}]
            def upload_print_file(self,name,data):raise AssertionError('Must not upload while stale')
        with tempfile.TemporaryDirectory() as folder:
            cfg={'id':'printer','ip':'printer.example','type':'klipper'}
            ad=Printer(cfg);ad.update(online=True,state='complete');ad.observed_at=time.time()-60
            dashboard=Dashboard(str(Path(folder)/'db.sqlite3'))
            card=dashboard.fleet([cfg],{'printer':ad})['printers'][0]
            service=PrintFiles(dashboard)
            self.assertEqual(len(service.listing(card['ci_id'],[cfg],{'printer':ad})['files']),1)
            with self.assertRaises(ValueError):service.upload(card['ci_id'],'x.gcode',b'G28',[cfg],{'printer':ad})

    def test_start_requires_clearance_and_unchanged_selection_and_never_retries(self):
        class Printer(Adapter):
            calls=0
            files=[{'path':'cube.gcode','size':123,'modified':42}]
            def list_print_files(self):return self.files
            def inspect_print_file(self,path):return {'plates':[], 'expected_filename':path}
            def start_file(self,path,options):
                self.calls+=1
                raise TimeoutError('reply lost')
        with tempfile.TemporaryDirectory() as folder:
            cfg={'id':'printer','ip':'printer.example','type':'klipper'}
            ad=Printer(cfg);ad.update(online=True,state='standby')
            dashboard=Dashboard(str(Path(folder)/'db.sqlite3'))
            card=dashboard.fleet([cfg],{'printer':ad})['printers'][0]
            dashboard.update_item(card['ci_id'],{'evidence':'Supervised fixture'})
            dashboard.enable_controls(card['ci_id'],True)
            service=PrintFiles(dashboard)
            selection=service.prepare(card['ci_id'],'cube.gcode',[cfg],{'printer':ad})
            req={'request_id':'start-1','ticket':selection['ticket'],'bed_clear':False,'profile_checked':True}
            with self.assertRaises(ValueError):service.start(card['ci_id'],req,[cfg],{'printer':ad})
            req['bed_clear']=True
            result=service.start(card['ci_id'],req,[cfg],{'printer':ad})
            self.assertEqual(result['outcome'],'unknown')
            self.assertEqual(service.start(card['ci_id'],req,[cfg],{'printer':ad})['outcome'],'unknown')
            self.assertEqual(ad.calls,1)
            blocked=service.prepare(card['ci_id'],'cube.gcode',[cfg],{'printer':ad})
            with self.assertRaisesRegex(ValueError,'previous start'):
                service.start(card['ci_id'],dict(req,request_id='another-request',ticket=blocked['ticket']),[cfg],{'printer':ad})
            service.resolve_not_started(card['ci_id'],{'request_id':'start-1','confirmed_not_started':True},[cfg],{'printer':ad})

            changed=service.prepare(card['ci_id'],'cube.gcode',[cfg],{'printer':ad})
            ad.files=[{'path':'cube.gcode','size':124,'modified':43}]
            with self.assertRaisesRegex(ValueError,'file changed'):service.start(card['ci_id'],dict(req,request_id='start-2',ticket=changed['ticket']),[cfg],{'printer':ad})
            self.assertEqual(ad.calls,1)


class BambuFiles(unittest.TestCase):
    def test_relative_nlst_entries_are_resolved_without_sizing_directories(self):
        import ftplib
        from bridge.bambu import BambuAdapter
        class FTP:
            def __init__(self,**kwargs):pass
            def connect(self,*args):pass
            def login(self,*args):pass
            def prot_p(self):pass
            def mlsd(self,folder):raise ftplib.error_perm('MLSD not supported')
            def nlst(self,folder):return ['cache','model'] if folder=='/' else ['cube.gcode.3mf'] if folder=='/cache' else []
            def size(self,path):
                if path!='/cache/cube.gcode.3mf':raise ftplib.error_perm('Not a file')
                return 123
            def quit(self):pass
            def close(self):pass
        ad=BambuAdapter({'id':'a1','ip':'unused','model':'A1 mini'})
        with patch('bridge.bambu.ImplicitFTPS',FTP):
            self.assertEqual(ad.list_print_files(),[{'path':'cache/cube.gcode.3mf','size':123,'modified':0}])

    def test_archive_inspection_and_correlated_start_use_selected_plate(self):
        from bridge.bambu import BambuAdapter
        from bridge import mqtt
        archive=io.BytesIO()
        with zipfile.ZipFile(archive,'w') as z:
            z.writestr('Metadata/plate_2.gcode','; test sliced gcode\nG28\n')
            z.writestr('Metadata/project_settings.config',json.dumps({'printer_model':'Bambu Lab A1 mini'}))
        class FTP:
            def __init__(self,**kwargs):pass
            def connect(self,*args):pass
            def login(self,*args):pass
            def prot_p(self):pass
            def retrbinary(self,command,callback):callback(archive.getvalue())
            def quit(self):pass
            def close(self):pass
        ad=BambuAdapter({'id':'a1','ip':'unused','serial':'fixture','model':'A1 mini'})
        packets=[]
        class MQTT:
            def sendall(self,packet):
                stream=io.BytesIO(packet)
                _,flags,body=mqtt.read_packet(stream.read)
                _,payload=mqtt.parse_publish(flags,body)
                message=json.loads(payload)['print'];packets.append(message)
                ad.on_report({'sequence_id':message['sequence_id'],'command':message['command'],'result':'SUCCESS'})
        ad._mqtt_socket=MQTT()
        with patch('bridge.bambu.ImplicitFTPS',FTP):
            details=ad.inspect_print_file('cache/cube.gcode.3mf')
            self.assertEqual(details['plates'],[2])
            opts={'plate':2,'external_spool':True,'bed_leveling':True}
            ad.validate_start_options('cache/cube.gcode.3mf',details,opts)
            ad.start_file('cache/cube.gcode.3mf',opts)
        self.assertEqual(packets[0]['param'],'Metadata/plate_2.gcode')
        self.assertEqual(packets[0]['url'],'ftp:///cache/cube.gcode.3mf')
        self.assertFalse(packets[0]['use_ams'])
        self.assertIsNone(ad.snapshot()['_observed_at'],'An ACK alone is not a printer-state observation')


class FileHttpFlow(unittest.TestCase):
    def test_review_and_confirm_start_through_real_http_routes_with_simulated_printer(self):
        import server
        from bridge.config import ConfigStore
        from bridge.demo import SimulatedPrinter
        with tempfile.TemporaryDirectory() as folder:
            store=ConfigStore(str(Path(folder)/'printers.json'))
            cfg,error=store.upsert({'id':'printer','name':'Test printer','type':'klipper','ip':'not-a-real-printer.example'})
            self.assertIsNone(error)
            ad=SimulatedPrinter(cfg);ad.update(online=True,state='standby')
            dashboard=Dashboard(str(Path(folder)/'db.sqlite3'))
            card=dashboard.fleet([cfg],{'printer':ad})['printers'][0]
            dashboard.update_item(card['ci_id'],{'evidence':'Simulated HTTP fixture'})
            dashboard.enable_controls(card['ci_id'],True)
            class Handler(server.Handler):pass
            Handler.store=store;Handler.hub=SimpleNamespace(adapters={'printer':ad},lock=threading.Lock())
            host=ThreadingHTTPServer(('127.0.0.1',0),Handler)
            host.verbose=False;host.lan=False;host.dashboard=dashboard;host.print_files=PrintFiles(dashboard)
            worker=threading.Thread(target=host.serve_forever,daemon=True);worker.start()
            base='http://127.0.0.1:%d/api/'%host.server_port
            def api(path,body=None):
                request=urllib.request.Request(base+path,data=json.dumps(body).encode() if body is not None else None,headers={'Content-Type':'application/json'})
                with urllib.request.urlopen(request,timeout=3) as response:return json.load(response)
            try:
                listing=api('files/'+card['ci_id'])
                selected=api('files/'+card['ci_id']+'/prepare',{'path':listing['files'][0]['path']})
                request={'request_id':'http-start','ticket':selected['ticket'],'profile_checked':True,'bed_clear':False}
                with self.assertRaises(urllib.error.HTTPError) as caught:api('files/'+card['ci_id']+'/start',request)
                self.assertEqual(caught.exception.code,400);caught.exception.close()
                self.assertEqual(ad.snapshot()['state'],'standby')
                request['bed_clear']=True
                self.assertEqual(api('files/'+card['ci_id']+'/start',request)['command']['outcome'],'accepted')
                observed=api('fleet')['printers'][0]
                self.assertEqual(observed['job']['state'],'printing')
                self.assertEqual(observed['last_command']['outcome'],'confirmed')
            finally:
                host.shutdown();worker.join();host.server_close()
