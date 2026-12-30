# Prévia local da branch: python3 _testes/previa.py  ->  http://127.0.0.1:8765/__previa
# Só escuta em 127.0.0.1. Estatísticas bloqueadas por CSP; o formulário aparece sem permissão de envio.
import functools, http.server, pathlib, re
ROOT = pathlib.Path(__file__).resolve().parent.parent
PAINEL = """<!doctype html><meta charset="utf-8"><title>Prévia 320 e 390 px</title>
<style>body{margin:16px;font:14px system-ui;background:#cbd5e1}div{display:flex;gap:24px;flex-wrap:wrap}iframe{height:760px;border:0;background:#fff}</style>
<p><b>Prévia local.</b> Não envia cadastro. Role cada quadro até o fim do formulário.</p>
<div><section>320 px<br><iframe width="320" src="/#contato"></iframe></section><section>390 px<br><iframe width="390" src="/#contato"></iframe></section></div>"""
CSP = "connect-src 'none'; form-action 'none'; frame-src 'self' https://docs.google.com"
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_GET(self):
        path = self.path.split('?')[0]
        if path == '/__previa': return self.enviar(PAINEL)
        f = pathlib.Path(self.translate_path(path))
        if f.is_dir() and path.endswith('/'): f = f / 'index.html'
        if f.is_file() and f.suffix == '.html':
            s = f.read_text(encoding='utf-8')
            s = s.replace('<iframe ', '<iframe sandbox="allow-scripts allow-same-origin" ')
            s = re.sub(r'href="https://docs\.google\.com/forms/[^"]*"', 'href="#contato"', s)
            return self.enviar(s)
        return super().do_GET()
    def enviar(self, texto):
        dados = texto.encode()
        self.send_response(200)
        self.send_header('Content-Type', 'text/html; charset=utf-8'); self.send_header('Content-Security-Policy', CSP)
        self.send_header('Cache-Control', 'no-store'); self.send_header('Content-Length', str(len(dados)))
        self.end_headers(); self.wfile.write(dados)
if __name__ == '__main__':
    print('http://127.0.0.1:8765/__previa  (Ctrl+C para parar)')
    http.server.ThreadingHTTPServer(('127.0.0.1', 8765), functools.partial(H, directory=str(ROOT))).serve_forever()
