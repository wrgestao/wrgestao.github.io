# Cópia cifrada do Admin: sem login, sem rede, só dados fictícios.
import asyncio, pathlib, sys, json, base64, hashlib
from playwright.async_api import async_playwright
s = (pathlib.Path(__file__).resolve().parent.parent / 'admin/index.html').read_text()
part = lambda a, b: s[s.index(a):s.index(b, s.index(a))]
js = part('function el(t,txt,c)', 'function inp(') + part('function inp(t,v,ph)', '\n') + '\n' + part('function baixar(nome', 'function csv(') + part('/* Exportação de dados pessoais', 'function hoje(){')
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(accept_downloads=True); erros = []
        pg.on('pageerror', lambda e: erros.append(str(e)))
        await pg.route('https://teste.local/', lambda r: r.fulfill(content_type='text/html', body='<meta charset=utf-8><body></body>'))
        await pg.goto('https://teste.local/'); await pg.add_script_tag(content=js)
        await pg.evaluate("()=>{window.r=baixarCifrado('x.json.enc',[{email:'ficticio@exemplo.test'}])}")
        i = pg.locator('dialog input'); await i.nth(0).fill('senha-ficticia-longa'); await i.nth(1).fill('outra-senha-ficticia'); await pg.click('text=Gerar arquivo')
        dif = 'iguais nos dois campos' in await pg.inner_text('dialog')
        await i.nth(1).fill('senha-ficticia-longa')
        async with pg.expect_download() as d: await pg.click('text=Gerar arquivo')
        raw = pathlib.Path(await (await d.value).path()).read_text()
        await pg.evaluate("()=>{window.r=baixarCifrado('y',[1])}"); await pg.click('text=Cancelar'); cancel = await pg.evaluate('window.r')
        await b.close()
    e = json.loads(raw); u = lambda k: base64.b64decode(e[k])
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    plain = AESGCM(hashlib.pbkdf2_hmac('sha256', b'senha-ficticia-longa', u('salt'), 310000, 32)).decrypt(u('iv'), u('data'), None)
    ok = not erros and dif and cancel is False and 'ficticio@' not in raw and json.loads(plain)[0]['email'] == 'ficticio@exemplo.test'
    print('admin export cifrado: PASS' if ok else f'FAIL {erros}'); sys.exit(not ok)
asyncio.run(main())
