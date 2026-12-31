# CTAs, deduplicação, UTMs e Admin comparativo com rede e Supabase SIMULADOS.
# Uso: RADAR=/caminho/radarclientes python3 _testes/conversao.py
import asyncio, json, mimetypes, os, pathlib, re, sys
from urllib.parse import urlsplit
from playwright.async_api import async_playwright
ROOT = pathlib.Path(__file__).resolve().parent.parent
RADAR = pathlib.Path(os.environ['RADAR'])
falhas, total = [], 0
def ok(c, nome):
    global total
    total += 1
    if not c: falhas.append(nome)
async def ctx(b, env, consent='sim', w=390, gpc=False, status=204):
    c = await b.new_context(viewport={'width': w, 'height': 800})
    if consent: await c.add_init_script(f"if(!localStorage.getItem('wr_consent_estatisticas'))localStorage.setItem('wr_consent_estatisticas','{consent}')")
    if gpc: await c.add_init_script("Object.defineProperty(navigator,'globalPrivacyControl',{get:()=>true})")
    await c.add_init_script("addEventListener('click',e=>{if(e.target.closest('a[href]'))e.preventDefault()})")
    async def rota(r):
        u = urlsplit(r.request.url)
        if 'registrar_evento' in r.request.url:
            if r.request.method == 'OPTIONS': return await r.fulfill(status=204, headers={'access-control-allow-origin':'*','access-control-allow-headers':'*'})
            d = json.loads(r.request.post_data); env.append(d)
            return await r.fulfill(status=404 if status == 404 and 'p_utm_content' in d else 204, headers={'access-control-allow-origin':'*'})
        if u.hostname == 'wrgestao.com':
            f = RADAR / u.path[len('/radarclientes/'):] if u.path.startswith('/radarclientes/') else ROOT / u.path.lstrip('/')
            if f.is_dir(): f = f / 'index.html'
            if f.is_file(): return await r.fulfill(path=str(f), content_type=mimetypes.guess_type(f.name)[0])
        await r.abort()
    await c.route('**/*', rota)
    return c
UTM = '?utm_source=linkedin&utm_medium=organic_social&utm_campaign=jan2027_caixa&utm_content=post_01'
CASOS = {'/': {'a[href="#servicos"].hero-more':'Ver serviços', '.hero .secondary':'WhatsApp', '.hero .primary':'Conte sua dor', '.header-link':'Acessar app',
               '.trial-link':'Teste 14 dias', '.radar-strip a':'RadarClientes', '.footer-mail':'E-mail', 'footer a[href*="youtube"]':'YouTube',
               'footer a[href*="tiktok"]':'TikTok', 'footer a[href*="instagram"]':'Instagram', '.contact-note a[href*="docs.google"]':'Formulário Google'},
         '/radarclientes/': {'a[href="#demo-interativa"]':'Demo', 'a[href="#preco"]':'RadarClientes', '#checkout-cta':'Kiwify', 'a[href="como-usar.html"] >> nth=0':'Guia'}}
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        for caminho, casos in CASOS.items():
            env = []; c = await ctx(b, env); pg = await c.new_page(); await pg.goto('https://wrgestao.com' + caminho + UTM); await pg.wait_for_timeout(400)
            ok([e['p_evento'] for e in env].count('pageview') == 1, f'{caminho}: um pageview')
            ok(env and env[0].get('p_utm_content') == 'post_01' and env[0].get('p_utm_campaign') == 'jan2027_caixa', f'{caminho}: UTMs')
            for sel, rotulo in casos.items():
                env.clear(); el = pg.locator(sel).first
                await el.evaluate('e=>{e.click();e.click()}'); await pg.wait_for_timeout(120)
                got = [e['p_elemento'] for e in env if e['p_evento'] == 'clique_cta']
                ok(got == [rotulo], f'{caminho} {sel}: {got} != {rotulo}')
            env.clear(); await pg.evaluate("document.dispatchEvent(new CustomEvent('wr:formulario-enviado'))"); await pg.wait_for_timeout(150)
            ok([e.get('p_elemento') for e in env] == ['Formulário (envio)'], f'{caminho}: envio confirmado')
            ok('@' not in json.dumps(env) and 'https://' not in json.dumps(env), f'{caminho}: sem PII/URL')
            await c.close()
        for nome, kw in (('sem escolha', {'consent': None}), ('recusado', {'consent': 'nao'}), ('gpc', {'gpc': True})):
            env = []; c = await ctx(b, env, **kw); pg = await c.new_page(); await pg.goto('https://wrgestao.com/' + UTM)
            await pg.locator('.hero-more').evaluate('e=>e.click()'); await pg.evaluate("document.dispatchEvent(new CustomEvent('wr:formulario-enviado'))"); await pg.wait_for_timeout(300)
            ok(not env and not await pg.evaluate("sessionStorage.length"), f'{nome}: nada coletado'); await c.close()
        env = []; c = await ctx(b, env, status=404); pg = await c.new_page(); await pg.goto('https://wrgestao.com/' + UTM); await pg.wait_for_timeout(600)
        ok(len(env) == 2 and 'p_utm_content' not in env[1], f'banco antigo: reenvio sem content ({len(env)})'); await c.close()
        for w in (320, 390, 1440):
            c = await ctx(b, [], consent='nao', w=w); pg = await c.new_page()
            for path in ('/', '/radarclientes/'):
                await pg.goto('https://wrgestao.com' + path)
                ok(await pg.evaluate('document.documentElement.scrollWidth<=innerWidth'), f'{w} {path}: rolagem lateral')
                if os.environ.get('SHOTS') and path == '/': await pg.screenshot(path=f"{os.environ['SHOTS']}/home-{w}.png")
            await c.close()
        # Admin: comparativo com RPC simulada
        html = re.sub(r' integrity="sha384-[^"]+"', '', (ROOT / 'admin/index.html').read_text())
        per = lambda s: {'visitas': s+2, 'sessoes': s, 'sessoes_com_clique': 1, 'sessoes_com_envio': 0, 'leads': 1, 'por_origem': [{'nome':'linkedin','sessoes':s,'sessoes_com_clique':1}], 'por_cta': [{'nome':'WhatsApp','cliques':1,'sessoes':1}], 'por_campanha': []}
        for existe in (True, False):
            mock = """window.supabase={createClient:function(){var u={user:{id:'u'}};return{auth:{storageKey:'k',onAuthStateChange:function(f){setTimeout(function(){f('INITIAL_SESSION',u)},0)},getSession:async function(){return{data:{session:u}}},signOut:async function(){return{}}},
rpc:async function(n){if(n==='is_admin')return{data:true,error:null};if(n==='admin_analytics_comparativo')return %s;if(n==='admin_analytics_resumo')return{data:{visitas:3,sessoes:2,cliques:3,leads:1,ctas:[{nome:'Formulário (envio)',total:1}]},error:null};return{data:{},error:null}},
from:function(){var q={};['select','order','eq','ilike','gte','lte','or','in','limit','is','not','neq','range'].forEach(function(m){q[m]=function(){return q}});q.then=function(a,b){return Promise.resolve({data:[],count:0,error:null}).then(a,b)};return q}}}};""" % (json.dumps({'data': {'atual': per(4), 'anterior': per(0), 'ultimo_evento': '2026-12-30T18:33:00Z'}, 'error': None}) if existe else json.dumps({'data': None, 'error': {'code': 'PGRST202', 'message': 'not found'}}))
            c = await b.new_context(viewport={'width': 390, 'height': 800})
            async def rota(r):
                u = r.request.url
                if 'supabase.js' in u: return await r.fulfill(body=mock, content_type='application/javascript', headers={'access-control-allow-origin':'*'})
                if u == 'https://teste.local/admin/': return await r.fulfill(body=html, content_type='text/html')
                await r.fulfill(body='', content_type='text/plain')
            await c.route('**/*', rota); pg = await c.new_page(); erros = []; pg.on('pageerror', lambda e: erros.append(str(e)))
            await pg.goto('https://teste.local/admin/'); await pg.locator('#nav').get_by_text('Analytics').click()
            await pg.get_by_text('Comparativo com o período anterior').wait_for(); await pg.wait_for_timeout(500)
            sel = pg.locator('select').first; await sel.select_option('7'); await pg.wait_for_timeout(600); t = await pg.inner_text('body')
            if existe: ok('25% (1 de 4)' in t and '— (0 sessões)' in t and 'Último evento' in t, 'admin: comparativo e denominadores')
            else: ok('Indisponível' in t and 'Páginas mais vistas' in t, 'admin: sem migration não quebra')
            await pg.get_by_role('button', name='Não medir este aparelho').click(); await pg.wait_for_timeout(500)
            ok(await pg.evaluate("localStorage.getItem('wr_notrack')") == '1' and not erros, f'admin: modo interno {erros}'); await c.close()
        await b.close()
    print('\n'.join(falhas) if falhas else f'conversao: PASS {total}/{total}'); sys.exit(bool(falhas))
asyncio.run(main())
