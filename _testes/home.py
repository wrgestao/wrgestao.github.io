# Teste da home em ambiente isolado: nada sai para a rede e nada é enviado.
# Uso: AXE=caminho/axe.min.js python3 _testes/home.py
import asyncio, mimetypes, os, pathlib, re, sys
from urllib.parse import urlsplit
from playwright.async_api import async_playwright
ROOT = pathlib.Path(__file__).resolve().parent.parent
FORM = 'https://docs.google.com/forms/d/e/1FAIpQLScOmpuZn2xAM0NeyGC8maw-h1QugILeWgZJEQvB9YS3hBJQTA/viewform'
falhas = []
def ok(c, nome):
    if not c: falhas.append(nome)

async def abrir(b, w, caminho='/', gpc=False):
    pg = await b.new_page(viewport={'width': w, 'height': 844}); fora = []
    if gpc: await pg.add_init_script("Object.defineProperty(navigator,'globalPrivacyControl',{get:()=>true})")
    async def rota(r):
        u = urlsplit(r.request.url)
        if u.hostname == 'wrgestao.com':
            f = ROOT / u.path.lstrip('/')
            if f.is_dir(): f = f / 'index.html'
            if f.is_file(): return await r.fulfill(path=str(f), content_type=mimetypes.guess_type(f.name)[0])
            return await r.fulfill(status=404)
        fora.append((r.request.method, u.hostname)); await r.abort()
    await pg.route('**/*', rota)
    await pg.goto('https://wrgestao.com' + caminho)
    return pg, fora

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        for w in (320, 390, 1440):
            pg, _ = await abrir(b, w)
            ok(await pg.evaluate('document.documentElement.scrollWidth<=document.documentElement.clientWidth'), f'{w}: rolagem lateral')
            ok(await pg.evaluate("[...document.querySelectorAll('a')].filter(a=>a.getClientRects().length&&!a.closest('p')&&!a.classList.contains('skip')).every(a=>a.getBoundingClientRect().height>=44)"), f'{w}: alvo < 44px')
            ok(await pg.evaluate("[...document.querySelectorAll('a[href^=\"#\"]')].every(a=>document.getElementById(a.hash.slice(1)))"), f'{w}: âncora morta')
            for h in await pg.evaluate("[...document.querySelectorAll('a[href^=\"/\"]')].map(a=>a.getAttribute('href').split(/[?#]/)[0])"):
                ok((ROOT / h.lstrip('/')).is_file() or (ROOT / h.lstrip('/') / 'index.html').is_file(), f'link quebrado {h}')
            await pg.emulate_media(reduced_motion='reduce'); await pg.click('.primary'); await pg.wait_for_timeout(500)
            ok(await pg.evaluate("Math.abs(document.getElementById('contato').getBoundingClientRect().top)<80"), f'{w}: CTA não leva ao contato')
            ok(await pg.get_attribute('iframe', 'src') == FORM + '?embedded=true', 'iframe alterado')
            ok(await pg.locator('iframe').count() == 1 and await pg.locator('form').count() == 0, 'há outro formulário')
            txt = await pg.inner_text('main')
            for t in ('R$ 355', 'R$ 27,99', '14 dias grátis', 'Serviço em validação', 'Automação de processos', 'Indicadores'):
                ok(t in txt, f'texto ausente: {t}')
            ok(not re.search('radar', txt, re.I), 'Radar na home')
            if os.environ.get('AXE'):
                for c in ('/', '/privacidade/'):
                    pa, _ = await abrir(b, w, c)
                    await pa.add_script_tag(content=pathlib.Path(os.environ['AXE']).read_text())
                    v = await pa.evaluate("async()=>(await axe.run(document,{iframes:false})).violations.map(v=>v.id+':'+v.nodes.length)")
                    ok(not v, f'{w} {c} axe {v}'); await pa.close()
            await pg.close()
        pg, fora = await abrir(b, 390, gpc=True); await pg.wait_for_timeout(1500)
        ok(not [x for x in fora if x[0] == 'POST'], f'GPC não bloqueou a medição: {fora}')
        await b.close()
    print('\n'.join(falhas) if falhas else 'home: PASS'); sys.exit(bool(falhas))
asyncio.run(main())
