#!/usr/bin/env python3
"""Título e manifest do app = Rotina+ (local; externos bloqueados)."""
import functools, http.server, json, os, pathlib, threading
from playwright.sync_api import sync_playwright
ROOT=pathlib.Path(__file__).resolve().parents[1]
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a): pass
s=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Q,directory=str(ROOT)));threading.Thread(target=s.serve_forever,daemon=True).start()
url=f'http://127.0.0.1:{s.server_port}/'
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(); pg.route('**/*',lambda r:r.continue_() if r.request.url.startswith(url) else r.abort())
    pg.goto(url+'rotina/app/')
    assert pg.title()=='Rotina+', pg.title()
    assert pg.get_attribute('meta[name=apple-mobile-web-app-title]','content')=='Rotina+'
    m=json.loads((ROOT/pg.get_attribute('link[rel=manifest]','href').lstrip('/')).read_text())
    assert m['name']==m['short_name']=='Rotina+' and m['start_url']=='/rotina/app/' and m['id']=='/rotina/app/'
    b.close()
s.shutdown(); print('app_titulo: PASS')
