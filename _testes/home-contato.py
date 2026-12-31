"""QA local da home WR. Toda rede é interceptada; dados fictícios somente.
Execute: python _testes/home-contato.py
Aponte a variável CHROMIUM para um executável local se necessário."""
import json, os, re
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parent.parent
HTML = (ROOT / 'index.html').read_text()
ORIGIN = 'https://wrgestao.com'
ENDPOINT = 'https://contato.wrgestao.com/api/contato'
TURNSTILE = '''
window.__qaTurnstile = {count:0, options:null};
window.turnstile = {
  render(target, options) {
    window.__qaTurnstile.options = options;
    target.textContent = 'Verificação fictícia local';
    setTimeout(() => options.callback('mock-token-'+(++window.__qaTurnstile.count)),0);
    return 1;
  },
  reset(id) {
    const options=window.__qaTurnstile.options;
    setTimeout(() => options.callback('mock-token-'+(++window.__qaTurnstile.count)),0);
  }
};
'''
def scenario(browser, width, enabled=False, responses=None):
    page = browser.new_page(viewport={'width': width,'height': 900})
    calls, external, errors = [], [], []
    opts = responses[:] if responses else []
    page.on('pageerror', lambda e: errors.append(str(e)))
    def route(r):
        req = r.request
        url = req.url
        if url == ORIGIN+'/':
            # Force either scenario regardless of shipped configuration; never load real key.
            html,count=re.subn(r'data-enabled="(?:true|false)"',f'data-enabled="{str(enabled).lower()}"',HTML)
            assert count==1
            html,count=re.subn(r'data-sitekey="[^"]*"',f'data-sitekey="{"MOCK_TEST_ONLY" if enabled else ""}"',html)
            assert count==1
            r.fulfill(status=200,content_type='text/html',body=html)
        elif url == ORIGIN+'/assets/contact.js?v=20261231a':
            r.fulfill(status=200,content_type='application/javascript',path=ROOT/'assets/contact.js')
        elif url == ORIGIN+'/assets/track.js?v=20261231a':
            r.fulfill(status=200,content_type='application/javascript',path=ROOT/'assets/track.js')
        elif url.startswith('https://wrgestao.com/assets/wr-mono-branco.png'):
            r.fulfill(status=200,content_type='image/png',path=ROOT/'assets/wr-mono-branco.png')
        elif url == 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit':
            external.append('mock-turnstile')
            r.fulfill(status=200,content_type='application/javascript',body=TURNSTILE)
        elif url==ENDPOINT:
            cors={'Access-Control-Allow-Origin':ORIGIN,'Access-Control-Allow-Headers':'Content-Type,Accept','Access-Control-Allow-Methods':'POST,OPTIONS','Vary':'Origin'}
            if req.method=='OPTIONS':
                r.fulfill(status=204,headers=cors);return
            assert req.method=='POST' and req.headers['content-type']=='application/json'
            calls.append(req.post_data_json)
            status, body = opts.pop(0)
            r.fulfill(status=status,headers=cors,content_type='application/json',body=json.dumps(body))
        else:
            external.append(url)
            r.abort()
    page.route('**/*',route)
    page.goto(ORIGIN+'/')
    page.get_by_role('button',name='Recusar',exact=True).click()
    expect(page.get_by_role('heading',name='RadarClientes PRO — R$ 97,00')).to_be_visible()
    assert page.locator('#radar a').get_attribute('href')=='/radarclientes/'
    assert 'Pagamento único, licença sem expiração da versão adquirida.' in page.locator('#radar').inner_text()
    assert 'R$ 27,99' in page.locator('#rotina').inner_text()
    assert 'Sob consulta' in page.locator('.offer-strip').first.inner_text()
    assert len(page.locator('#wr-contact-form input:not([name=website]),#wr-contact-form textarea').all())==4
    assert page.locator('iframe').count()==0
    assert page.get_by_role('link',name='Abrir formulário Google').is_visible()
    for title,url in [('Instagram','https://www.instagram.com/wrgestaotech/'),('LinkedIn','https://www.linkedin.com/company/wrgestaotech/'),('YouTube','https://www.youtube.com/@wrgestaotech'),('TikTok','https://www.tiktok.com/@wrgestaotech')]:
        link=page.get_by_role('link',name=title,exact=True)
        assert link.get_attribute('href')==url and 'noopener' in link.get_attribute('rel')
    # Semantic fields and visible labels.
    for label in ['Seu nome','Empresa ou atividade','WhatsApp com DDD ou e-mail','Qual processo você precisa melhorar?']:
        expect(page.get_by_label(label,exact=False)).to_be_visible()
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), f'overflow width={width}'
    if not enabled:
        expect(page.get_by_role('button',name='Enviar mensagem')).to_be_disabled()
        assert not calls and 'mock-turnstile' not in external
        assert not errors
        page.close()
        return
    form = page.locator('#wr-contact-form')
    button=page.get_by_role('button',name='Enviar mensagem')
    name=page.get_by_label('Seu nome')
    contact=page.get_by_label('WhatsApp com DDD ou e-mail')
    process=page.get_by_label('Qual processo você precisa melhorar?')
    name.fill('Teste Interno')
    page.get_by_label('Empresa ou atividade').fill('Empresa Fictícia')
    process.fill('Validação local apenas.')
    contact.fill('contato invalido')
    expect(button).to_be_enabled()
    button.click()
    expect(contact).to_have_js_property('validationMessage','Informe um WhatsApp com DDD ou e-mail válido.')
    assert not calls
    contact.fill('(19) 99999-0000')
    expect(button).to_be_enabled()
    assert page.evaluate('window.__qaTurnstile.options.action')=='wr_contact'
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), f'overflow after challenge={width}'
    # First POST returns retry; second is successful, same key and exact form data, fresh captcha.
    button.click()
    expect(page.locator('#wr-contact-status')).to_contain_text('Não foi possível confirmar o envio')
    expect(name).to_have_js_property('readOnly',True)
    expect(button).to_be_enabled()
    button.click()
    expect(page.locator('#wr-contact-status')).to_contain_text('Mensagem recebida!')
    expect(name).to_have_value('')
    expect(name).to_have_js_property('readOnly',False)
    assert len(calls)==2 and calls[0]['idempotency_key']==calls[1]['idempotency_key']
    assert calls[0]['turnstile_token']!=calls[1]['turnstile_token']
    assert {k:v for k,v in calls[0].items() if k!='turnstile_token'}=={k:v for k,v in calls[1].items() if k!='turnstile_token'}
    assert set(calls[0])=={'idempotency_key','nome','empresa','contato','processo','website','turnstile_token'}
    assert calls[0]['website']==''
    storage=page.evaluate('JSON.stringify([localStorage,sessionStorage])')
    assert 'Teste Interno' not in storage and '99999' not in storage and 'Validação local' not in storage
    assert not errors
    # No network requests sent to analytics or Google, only blocked assets and mocked provider.
    assert not any('supabase' in u or 'docs.google.com' in u for u in external), external
    # Render blank form after successful mock exercise; QA screenshots are local, no publish.
    if os.environ.get('WR_UI_SCREENSHOTS'):
        page.locator('#contato').scroll_into_view_if_needed()
        page.screenshot(path=f'/tmp/wr-ui-form-{width}.png',full_page=False)
    page.close()

with sync_playwright() as p:
    binary=os.environ.get('CHROMIUM')
    browser=p.chromium.launch(**({'executable_path':binary} if binary else {}),args=['--no-sandbox'])
    for width in [320,390,1440]:
        scenario(browser,width)
        scenario(browser,width,True,[(503,{'ok':False,'code':'retry'}),(200,{'ok':True,'status':'recebido'})])
        print(f'PASS {width}px: native form, fallback, consent, Radar R$97, social links, invalid input, retry & dedup')
    browser.close()
print('PASS all isolated UI scenarios; production not accessed')
