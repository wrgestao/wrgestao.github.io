"""CTAs com interesse e WhatsApp. Rede interceptada, dados fictícios. Uso: python3 _testes/interesse.py"""
import importlib.util, json, pathlib, sys
from playwright.sync_api import sync_playwright, expect
ROOT = pathlib.Path(__file__).resolve().parent.parent
src = (ROOT / '_testes/home-contato.py').read_text()
ns = {'__file__': str(ROOT / '_testes/home-contato.py')}
exec(src.split('def scenario(')[0], ns)
ORIGIN, ENDPOINT, TURNSTILE = ns['ORIGIN'], ns['ENDPOINT'], ns['TURNSTILE']
R = 'Interesse: Rotina+ (teste de 14 dias)'; C = 'Interesse: Controle de caixa e margem (orçamento)'
n = 0
def ok(c, nome):
    global n
    assert c, nome
    n += 1

with sync_playwright() as p:
    b = p.chromium.launch(args=['--no-sandbox'])
    for w in (320, 390, 1440):
        pg = b.new_page(viewport={'width': w, 'height': 800}); calls, fora, erros = [], [], []
        respostas = [(503, {'ok': False, 'code': 'retry'}), (200, {'ok': True, 'status': 'recebido'})]
        pg.on('pageerror', lambda e: erros.append(str(e)))
        def rota(r):
            url = r.request.url
            if url.startswith(ORIGIN + '/'):
                f = ROOT / url[len(ORIGIN) + 1:].split('?')[0].split('#')[0]
                if f.is_dir(): f = f / 'index.html'
                if f.is_file():
                    tipo = {'.js': 'application/javascript', '.png': 'image/png'}.get(f.suffix, 'text/html')
                    return r.fulfill(path=str(f), content_type=tipo)
                return r.fulfill(status=404)
            if url.startswith('https://challenges.cloudflare.com/turnstile/'):
                return r.fulfill(content_type='application/javascript', body=TURNSTILE)
            if url == ENDPOINT:
                cors = {'Access-Control-Allow-Origin': ORIGIN, 'Access-Control-Allow-Headers': 'Content-Type,Accept', 'Access-Control-Allow-Methods': 'POST,OPTIONS'}
                if r.request.method == 'OPTIONS': return r.fulfill(status=204, headers=cors)
                calls.append(r.request.post_data_json); s, body = respostas.pop(0)
                return r.fulfill(status=s, headers=cors, content_type='application/json', body=json.dumps(body))
            fora.append(url); r.abort()
        pg.route('**/*', rota); pg.goto(ORIGIN + '/')
        pg.get_by_role('button', name='Recusar', exact=True).click()
        campo = pg.locator('#contato-processo')
        rot = pg.get_by_role('link', name='Solicitar 14 dias grátis'); orc = pg.get_by_role('link', name='Solicitar orçamento')
        pg.click('.hero .primary'); ok(campo.input_value() == '', 'CTA genérico não prefixa')
        rot.focus(); pg.keyboard.press('Enter'); ok(campo.input_value() == R + '\n', 'teclado Rotina+')
        ok(pg.url.endswith('#contato'), 'âncora')
        pg.keyboard.press('Tab'); ok(pg.evaluate("document.activeElement.closest('#contato') !== null"), 'Tab segue no contato')
        campo.fill(R + '\nSalão fictício\nsegunda linha')
        orc.click(); ok(campo.input_value() == C + '\nSalão fictício\nsegunda linha', 'troca de interesse preserva texto')
        orc.click(); ok(campo.input_value() == C + '\nSalão fictício\nsegunda linha', 'sem prefixo duplicado')
        campo.fill('Texto livre'); rot.click(); ok(campo.input_value() == R + '\nTexto livre', 'preserva digitado')
        pg.go_back(); pg.go_forward(); ok(campo.input_value() == R + '\nTexto livre', 'voltar/avançar na âncora')
        pg.goto(ORIGIN + '/privacidade/'); pg.go_back(); pg.wait_for_load_state()
        v = campo.input_value(); ok(v in ('', R + '\nTexto livre'), 'retorno de outra página sem duplicar: ' + repr(v))
        campo.fill('x' * 2800); rot.click(); ok(campo.input_value() == 'x' * 2800, 'limite: não corta texto')
        campo.fill(''); rot.click()
        pg.locator('#contato-nome').fill('Teste Interno'); pg.locator('#contato-canal').fill('teste@example.com')
        botao = pg.get_by_role('button', name='Enviar mensagem'); expect(botao).to_be_enabled(); botao.click()
        expect(pg.locator('#wr-contact-status')).to_contain_text('Não foi possível confirmar')
        orc.click(); ok(campo.input_value() == R + '\n', 'pendente: CTA não altera')
        expect(botao).to_be_enabled(); botao.click(); expect(pg.locator('#wr-contact-status')).to_contain_text('Mensagem recebida!')
        ok(len(calls) == 2 and calls[0]['processo'] == R and calls[1]['processo'] == R, 'payload')
        ok(set(calls[0]) == {'idempotency_key', 'nome', 'empresa', 'contato', 'processo', 'website', 'turnstile_token'}, 'contrato igual')
        z = pg.get_by_role('link', name='WhatsApp (19) 98129-2312', exact=True)
        ok(z.get_attribute('href').startswith('https://wa.me/5519981292312?text=') and 'noreferrer' in z.get_attribute('rel'), 'WhatsApp')
        ok(z.bounding_box()['height'] >= 44, 'alvo WhatsApp')
        ok(pg.evaluate('document.documentElement.scrollWidth<=innerWidth'), 'rolagem lateral')
        ok(pg.get_by_role('link', name='Abrir formulário Google').is_visible(), 'fallback Forms')
        ok(not erros and not [u for u in fora if 'supabase' in u or 'wa.me' in u or 'docs.google' in u], f'rede/erros {erros} {fora}')
        if w != 1440:
            pg.locator('.contact-whats').screenshot(path=f'/tmp/whats-{w}.png')
        pg.close()
    b.close()
print(f'interesse: {n} PASS / 0 FAIL')
