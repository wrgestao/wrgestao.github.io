# Consentimento de estatísticas em ambiente isolado: toda requisição externa é interceptada e abortada.
# Uso: python3 _testes/consentimento.py   (RADAR=caminho/como-usar.html para incluir o guia do Radar)
import asyncio, mimetypes, os, pathlib, re, sys
from urllib.parse import urlsplit
from playwright.async_api import async_playwright
ROOT = pathlib.Path(__file__).resolve().parent.parent
PAGINAS = ['/', '/parceiros/', '/termos.html', '/privacidade/']
if os.environ.get('RADAR'): PAGINAS.append('/radarclientes/como-usar.html')
falhas = []
def ok(c, nome):
    if not c: falhas.append(nome)

def analytics(env):
    return [e for e in env if e[0] == 'POST' or 'registrar_evento' in e[1] or 'formResponse' in e[1]]

async def contexto(b, env, gpc=False, dnt=False, notrack=False, w=390):
    c = await b.new_context(viewport={'width': w, 'height': 700})
    if gpc: await c.add_init_script("Object.defineProperty(navigator,'globalPrivacyControl',{get:()=>true})")
    if dnt: await c.add_init_script("Object.defineProperty(navigator,'doNotTrack',{get:()=>'1'})")
    if notrack: await c.add_init_script("localStorage.setItem('wr_notrack','1')")
    async def rota(r):
        u = urlsplit(r.request.url)
        if u.hostname == 'wrgestao.com':
            f = ROOT / u.path.lstrip('/')
            if u.path.startswith('/radarclientes/'): f = pathlib.Path(os.environ['RADAR'])
            if f.is_dir(): f = f / 'index.html'
            if f.is_file(): return await r.fulfill(path=str(f), content_type=mimetypes.guess_type(f.name)[0])
            return await r.fulfill(status=404)
        env.append((r.request.method, r.request.url, r.request.post_data or ''))
        await r.abort()
    await c.route('**/*', rota)
    return c

async def usar(pg):
    await pg.mouse.wheel(0, 4000); await pg.wait_for_timeout(200)
    await pg.evaluate("""()=>{const a=document.createElement('a');a.href='mailto:x@example.com';a.textContent='e';
      a.addEventListener('click',e=>e.preventDefault());document.body.appendChild(a);a.click();a.remove();
      document.dispatchEvent(new Event('visibilitychange'));dispatchEvent(new Event('pagehide'));}""")
    await pg.wait_for_timeout(400)

ARMAZENADO = "Object.keys(sessionStorage).filter(k=>k.startsWith('wr_analytics'))"
async def main():
    fontes = [ROOT / 'index.html' if c == '/' else ROOT / c.lstrip('/') for c in PAGINAS if not c.startswith('/radar')]
    fontes = [f / 'index.html' if f.is_dir() else f for f in fontes]
    if os.environ.get('RADAR'): fontes.append(pathlib.Path(os.environ['RADAR']))
    versoes = {f.name + ':' + str(f.parent.name): re.findall(r'assets/track\.js(\?v=\w+)?"', f.read_text()) for f in fontes}
    ok(len({tuple(v) for v in versoes.values()}) == 1 and all(v and v[0] for v in versoes.values()), f'versões de track.js divergentes {versoes}')
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--host-resolver-rules=MAP * ~NOTFOUND'])
        for caminho in PAGINAS:
            url = 'https://wrgestao.com' + caminho + '?utm_source=teste&email=pessoa@example.com'
            n = lambda s: f'{caminho}: {s}'
            env = []; c = await contexto(b, env); pg = await c.new_page(); await pg.goto(url); await usar(pg)
            ok(not analytics(env), n('envio antes do aceite'))
            ok(not await pg.evaluate(ARMAZENADO), n('gravou antes do aceite'))
            ok(await pg.is_visible('#wr-consent'), n('aviso ausente'))
            est = await pg.evaluate("[...document.querySelectorAll('#wr-consent button')].map(b=>{const s=getComputedStyle(b),r=b.getBoundingClientRect();return [s.backgroundColor,s.color,s.fontSize,s.fontWeight,s.borderWidth,Math.round(r.width),Math.round(r.height)].join()})")
            ok(len(est) == 2 and est[0] == est[1], n(f'botões sem destaque equivalente {est}'))
            # teclado: Recusar é alcançável por Tab e acionável por Enter
            for _ in range(6):
                await pg.keyboard.press('Tab')
                if await pg.evaluate('document.activeElement.textContent') == 'Recusar': break
            ok(await pg.evaluate('document.activeElement.textContent') == 'Recusar', n('Recusar fora do teclado'))
            await pg.keyboard.press('Enter'); await usar(pg)
            ok(not analytics(env) and not await pg.locator('#wr-consent').count(), n('recusa não respeitada'))
            await pg.reload(); await usar(pg)
            ok(not analytics(env) and not await pg.locator('#wr-consent').count(), n('recusa perdida no reload'))
            # aceite pelo botão de preferências
            await pg.click('.wr-consent-abrir'); await pg.click('#wr-consent button:has-text("Aceitar")'); await usar(pg)
            env1 = analytics(env)
            ok(any('registrar_evento' in e[1] for e in env1), n('aceite não ativou'))
            ok(not any('formResponse' in e[1] for e in env1), n('envio legado ao Google Forms'))
            corpo = ' '.join(e[1] + e[2] for e in env1)
            ok('pessoa@example.com' not in corpo and 'x@example.com' not in corpo and '?utm_source' not in corpo, n('PII ou URL completa enviada'))
            env.clear(); await pg.reload(); await pg.wait_for_timeout(500)
            ok(analytics(env) and not await pg.locator('#wr-consent').count(), n('aceite perdido no reload'))
            # revogação
            await pg.click('.wr-consent-abrir'); await pg.click('#wr-consent button:has-text("Recusar")'); await pg.wait_for_timeout(300); env.clear()
            await usar(pg)
            ok(not analytics(env), n('envio após revogação')); ok(not await pg.evaluate(ARMAZENADO), n('identificador após revogação'))
            await pg.reload(); await usar(pg); ok(not analytics(env), n('envio após revogação e reload'))
            await c.close()
            for sinal in ('gpc', 'dnt', 'notrack'):
                env = []; c = await contexto(b, env, **{sinal: True}); await c.add_init_script("localStorage.setItem('wr_consent_estatisticas','sim')")
                pg = await c.new_page(); await pg.goto(url); await usar(pg)
                ok(not analytics(env) and not await pg.locator('#wr-consent').count(), n(f'{sinal} ignorado'))
                await c.close()
        # o aviso não cobre o caminho até o contato
        for w in (320, 390, 1440):
            env = []; c = await contexto(b, env, w=w); pg = await c.new_page(); await pg.goto('https://wrgestao.com/')
            await pg.emulate_media(reduced_motion='reduce'); await pg.click('.primary'); await pg.wait_for_timeout(400)
            r = await pg.evaluate("[document.querySelector('iframe').getBoundingClientRect().top, document.getElementById('wr-consent').getBoundingClientRect().top, document.documentElement.scrollWidth-document.documentElement.clientWidth]")
            ok(r[0] < r[1] and r[2] == 0, f'{w}: aviso cobre o formulário ou rola para o lado {r}')
            await pg.screenshot(path=f'/tmp/e3/aviso-{w}.png'); await c.close()
        await b.close()
    print('\n'.join(falhas) if falhas else f'consentimento: PASS ({len(PAGINAS)} páginas)'); sys.exit(bool(falhas))
asyncio.run(main())
