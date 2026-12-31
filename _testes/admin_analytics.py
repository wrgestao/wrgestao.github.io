# Renderiza só a aba Analytics do Admin com RPC simulada (sem login, sem rede).
import asyncio, pathlib, sys
from playwright.async_api import async_playwright
s = (pathlib.Path(__file__).resolve().parent.parent / 'admin/index.html').read_text()
view = s[s.index("views['Analytics']="):s.index("  ranking('CTAs mais clicados'")] + '};'
STUB = """window.views={};window.F={analytics:{dias:7}};
window.el=(t,x,c)=>{const e=document.createElement(t);if(x!=null)e.textContent=x;if(c)e.className=c;return e};
window.add=(p,...k)=>{k.forEach(n=>p.appendChild(n));return p};window.card=t=>add(el('div'),el('h2',t));
window.sel=()=>el('select');window.lab=(t,x)=>add(el('label',t),x);
window.comparativo=async()=>{};
window.api={rpc:async()=>({visitas:10,sessoes:4,leads:80,conversao:2000,paginas:[{nome:'/',total:10,sessoes:4,leads:80,conversao:2000,tempo:3,scroll:50}]})};"""
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(); erros = []
        pg.on('pageerror', lambda e: erros.append(str(e)))
        await pg.set_content('<div id="v"></div>'); await pg.evaluate(STUB)
        await pg.add_script_tag(content=view)
        await pg.evaluate("views['Analytics'](document.getElementById('v'),()=>{})")
        t = await pg.inner_text('#v'); await b.close()
    ok = not erros and '2.000%' not in t and '2000' not in t and 'Leads registrados (total)' in t and 'Sessões medidas' in t and 'Taxa de conversão oculta' in t
    print('admin analytics: PASS' if ok else f'FAIL {erros} {t}'); sys.exit(not ok)
asyncio.run(main())
