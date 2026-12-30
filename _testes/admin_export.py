# Página inteira do Admin com Supabase SIMULADO: sem login real, sem rede, dados fictícios.
import asyncio, pathlib, sys, json, base64, hashlib, re, os
from playwright.async_api import async_playwright
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
ROOT = pathlib.Path(__file__).resolve().parent.parent
HTML = pathlib.Path(os.environ.get('ADMIN_HTML', ROOT / 'admin/index.html')).read_text()
HTML = re.sub(r' integrity="sha384-[^"]+"', '', HTML)
MOCK = """window.supabase={createClient:function(){var cb,L=localStorage;
var ses=function(){var u=L.getItem('sess');return u?{user:{id:u}}:null},espera=function(){return new Promise(function(r){setTimeout(r,+L.getItem('atraso')||0)})};
addEventListener('storage',function(e){if(e.key==='sess'&&!L.getItem('mudo')&&cb)cb(e.newValue?'SIGNED_IN':'SIGNED_OUT',ses())});
function q(t){var p={},ini=0;['select','order','eq','ilike','gte','lte','or','in','limit','is','not','neq'].forEach(function(m){p[m]=function(){return p}});
p.range=function(a){ini=a;return p};p.then=function(a,b){return (t==='wr_leads'?espera():Promise.resolve()).then(function(){var all=t==='wr_leads'?[{id:1,email:'ficticio@exemplo.test'}]:[];return{data:all.slice(ini),count:all.length,error:null}}).then(a,b)};return p}
window.__emit=function(e){cb(e,ses())};
return{auth:{storageKey:'k',onAuthStateChange:function(f){cb=f;setTimeout(function(){f('INITIAL_SESSION',ses())},0)},getSession:async function(){return{data:{session:ses()}}},signOut:async function(){L.removeItem('sess');return{}}},
rpc:async function(n){return{data:n==='is_admin'?L.getItem('admin')!=='nao':{},error:null}},from:q}}};"""
SENHA = 'senha-ficticia-longa'
async def main():
    falhas, n = [], 0
    async with async_playwright() as p:
        b = await p.chromium.launch()
        async def nova():
            ctx = await b.new_context(accept_downloads=True)
            async def rota(r):
                u = r.request.url
                if 'supabase.js' in u: return await r.fulfill(body=MOCK, content_type='application/javascript', headers={'access-control-allow-origin': '*'})
                if u == 'https://teste.local/admin/': return await r.fulfill(body=HTML, content_type='text/html')
                if u == 'https://teste.local/vazio': return await r.fulfill(body='', content_type='text/html')
                await r.fulfill(body='', content_type='application/javascript')
            await ctx.route('**/*', rota)
            outra = await ctx.new_page(); await outra.goto('https://teste.local/vazio'); await outra.evaluate("localStorage.setItem('sess','u1')")
            pg = await ctx.new_page(); baixados = []; pg.on('download', lambda d: baixados.append(d))
            await pg.goto('https://teste.local/admin/'); await pg.locator('#nav').get_by_text('CRM & Leads').click()
            return ctx, pg, outra, baixados
        async def abrir(pg):
            await pg.get_by_role('button', name='Cópia cifrada do histórico').click(); await pg.wait_for_selector('dialog input[type=password]')
        async def enviar(pg):
            i = pg.locator('dialog input[type=password]')
            if await i.count():
                await i.nth(0).fill(SENHA); await i.nth(1).fill(SENHA); await pg.get_by_role('button', name='Gerar arquivo').click()
        def confere(cond, nome):
            nonlocal n; n += 1
            if not cond: falhas.append(nome)
        ctx, pg, o, dl = await nova(); await abrir(pg); await enviar(pg); await pg.wait_for_timeout(1500)
        confere(len(dl) == 1, 'caminho feliz baixa')
        if dl:
            raw = pathlib.Path(await dl[0].path()).read_text(); e = json.loads(raw); u = lambda k: base64.b64decode(e[k])
            chave = lambda s: hashlib.pbkdf2_hmac('sha256', s.encode(), u('salt'), 310000, 32)
            confere('ficticio@' not in raw and json.loads(AESGCM(chave(SENHA)).decrypt(u('iv'), u('data'), None))[0]['email'] == 'ficticio@exemplo.test', 'cifrado e legível com a senha')
            for nome, k, dado in (('senha errada', chave('outra-senha-ficticia'), u('data')), ('adulterado', chave(SENHA), bytes([u('data')[0] ^ 1]) + u('data')[1:])):
                try: AESGCM(k).decrypt(u('iv'), dado, None); confere(False, nome)
                except Exception: confere(True, nome)
        await ctx.close()
        async def cenario(nome, antes=None, durante=None, fecha=False, botao=None):
            ctx, pg, o, dl = await nova()
            if antes: await antes(pg, o)
            if botao: await pg.get_by_role('button', name=botao).click()
            else: await abrir(pg)
            await durante(pg, o); await pg.wait_for_timeout(400)
            if fecha: confere(await pg.locator('dialog input[type=password]').count() == 0, nome + ': diálogo removido')
            if not botao: await enviar(pg)
            await pg.wait_for_timeout(1800); confere(not dl, nome + ': sem download'); await ctx.close()
        ev = lambda js: (lambda pg, o: pg.evaluate(js))
        outra = lambda js: (lambda pg, o: o.evaluate(js))
        await cenario('logout na mesma aba', durante=ev("document.getElementById('sair').onclick()"), fecha=True)
        await cenario('logout em outra aba', durante=outra("localStorage.removeItem('sess')"), fecha=True)
        await cenario('sessão expirada sem evento', antes=outra("localStorage.setItem('mudo','1')"), durante=outra("localStorage.removeItem('sess')"))
        await cenario('outra conta sem evento', antes=outra("localStorage.setItem('mudo','1')"), durante=outra("localStorage.setItem('sess','u2')"))
        await cenario('admin revogado', durante=outra("localStorage.setItem('admin','nao')"))
        async def relogin(pg, o):
            await o.evaluate("localStorage.removeItem('sess')"); await pg.wait_for_timeout(200); await o.evaluate("localStorage.setItem('sess','u1')")
        await cenario('logout e novo login', durante=relogin, fecha=True)
        async def cancelar(pg, o): await pg.get_by_role('button', name='Cancelar').click()
        await cenario('cancelamento', durante=cancelar, fecha=True)
        async def lento(pg, o): await o.evaluate("localStorage.setItem('mudo','1');localStorage.setItem('atraso','1500')")
        async def sai_na_leitura(pg, o):
            await enviar(pg); await pg.wait_for_timeout(300); await o.evaluate("localStorage.removeItem('sess')")
        await cenario('sessão cai durante a leitura', antes=lento, durante=sai_na_leitura)
        async def sai_na_cifra(pg, o):
            await pg.evaluate("(()=>{const f=crypto.subtle.encrypt.bind(crypto.subtle);crypto.subtle.encrypt=async(...a)=>{const r=await f(...a);localStorage.removeItem('sess');return r}})()")
        await cenario('sessão cai após cifrar', durante=sai_na_cifra)
        async def sai_no_csv(pg, o): await pg.wait_for_timeout(200); await o.evaluate("localStorage.removeItem('sess')")
        await cenario('CSV: sessão cai durante a leitura', antes=lento, durante=sai_no_csv, botao=re.compile('Exportar histórico .CSV'))
        await b.close()
    print(f'admin export: {n - len(falhas)} PASS / {len(falhas)} FAIL', falhas or ''); sys.exit(bool(falhas))
asyncio.run(main())
