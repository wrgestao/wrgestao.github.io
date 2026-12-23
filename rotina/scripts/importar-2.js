/* WR Rotina+ — importação de clientes (colar lista ou CSV) com data do último atendimento.
   A data fica em clients.endereco.ultimo_atendimento (jsonb): sem migração e sem criar atendimento falso no financeiro. */
(function () {
  'use strict';
  const MAX = 500;
  const semAcento = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  function hoje() {
    const d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function lerData(t) {
    let m, a, me, d;
    if ((m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) { a = +m[1]; me = +m[2]; d = +m[3]; }
    else if ((m = t.match(/^(\d{1,2})[\/.-](\d{1,2})(?:[\/.-](\d{2}|\d{4}))?$/))) {
      d = +m[1]; me = +m[2];
      if (m[3]) a = +m[3] + (m[3].length === 2 ? 2000 : 0);
      else { a = +hoje().slice(0, 4); if (me + '' && String(me).padStart(2, '0') + String(d).padStart(2, '0') > hoje().slice(5).replace('-', '')) a--; }
    } else return null;
    const x = new Date(Date.UTC(a, me - 1, d));
    if (a < 2000 || x.getUTCMonth() !== me - 1 || x.getUTCDate() !== d) return '';
    const iso = x.toISOString().slice(0, 10);
    return iso > hoje() ? '' : iso;
  }
  function chaveFone(v) {
    let n = String(v || '').replace(/\D/g, '').replace(/^0+/, '');
    if ((n.length === 12 || n.length === 13) && n.startsWith('55')) n = n.slice(2);
    return n;
  }
  function campos(linha, sep) {
    const out = []; let cur = '', q = false;
    for (let i = 0; i < linha.length; i++) {
      const ch = linha[i];
      if (ch === '"') { if (q && linha[i + 1] === '"') { cur += '"'; i++; } else q = !q; }
      else if (ch === sep && !q) { out.push(cur); cur = ''; }
      else cur += ch;
    }
    out.push(cur);
    return out.map(s => s.trim()); // colunas vazias mantêm a posição
  }
  function analisar(texto, clientes, servicos = []) {
    const catalogo = new Set(servicos.map(s => semAcento(String(s.nome || '')).trim()).filter(Boolean));
    let colNome = -1, semColunaNome = false;
    const r = { novas: [], atualizar: [], iguais: 0, ignoradas: [], semNome: [], datasRuins: 0 };
    const porFone = new Map(), porNome = new Map();
    const indexar = item => {
      const f = chaveFone(item.c.whatsapp);
      if (f) porFone.set(f, item);
      porNome.set(semAcento(item.c.nome).replace(/\s+/g, ' ').trim(), item);
    };
    clientes.forEach(c => indexar({ c, existente: true }));
    const linhas = texto.split(/\r?\n/).map((l, k) => [l, k + 1]).filter(([l]) => l.trim());
    linhas.forEach(([linha, numero], i) => {
      const sep = linha.includes('\t') ? '\t' : linha.includes(';') ? ';' : ',';
      const cs = campos(linha, sep);
      if (i === 0 && cs.some(c => /^(nome|name|cliente|whatsapp|telefone|celular)$/.test(semAcento(c)))) {
        colNome = cs.findIndex(c => /^(nome|name|cliente)$/.test(semAcento(c)));
        semColunaNome = colNome < 0; // cabeçalho sem Nome: nenhuma linha pode virar cliente
        return;
      }
      // Com cabeçalho, o nome vem só da coluna Nome; sem ele, primeira coluna vazia = sem nome.
      const colunas = cs.length > 1;
      const faltaNome = semColunaNome || (colunas && (colNome >= 0 ? !cs[colNome] : !cs[0]));
      let nome = '', fone = '', data = ''; const resto = [];
      cs.forEach((c, col) => {
        if (!c) return;
        const d = lerData(c);
        if (d !== null) { if (d) data = d; else r.datasRuins++; return; }
        const k = chaveFone(c);
        if (!fone && /^[+\d\s().-]+$/.test(c) && k.length >= 10 && k.length <= 13) { fone = k; return; }
        // com coluna Nome, só ela vale (mesmo em linha com um único campo)
        const podeSerNome = !faltaNome && (colNome >= 0 ? (colunas ? col === colNome : colNome === 0) : !data && !catalogo.has(semAcento(c)));
        if (!nome && podeSerNome && /[a-zA-ZÀ-ÿ]/.test(c)) { nome = c.replace(/\s+/g, ' ').slice(0, 120); return; }
        resto.push(c);
      });
      if (!nome) { r.semNome.push(numero); return; }
      if (r.novas.length >= MAX) { r.ignoradas.push(linha.slice(0, 80)); return; }
      const servico = resto.join(', ').slice(0, 120);
      const n = semAcento(nome);
      let achou = fone ? porFone.get(fone) : null;
      if (!achou) { const p = porNome.get(n); if (p && (!fone || !chaveFone(p.c.whatsapp))) achou = p; }
      if (achou) {
        const atual = (achou.c.endereco || {}).ultimo_atendimento || '';
        if (data && data > atual) {
          if (achou.existente) r.atualizar.push({ c: achou.c, data, servico });
          else Object.assign(achou.c.endereco, { ultimo_atendimento: data }, servico ? { ultimo_servico: servico } : {});
        } else r.iguais++;
        return;
      }
      const c = { nome, whatsapp: fone, obs: '', endereco: {} };
      if (data) c.endereco.ultimo_atendimento = data;
      if (data && servico) c.endereco.ultimo_servico = servico; else if (servico) c.obs = servico;
      r.novas.push(c);
      indexar({ c, existente: false });
    });
    r.semColunaNome = semColunaNome;
    return r;
  }

  async function lerXlsx(buf) {
    const u8 = new Uint8Array(buf), dv = new DataView(buf), td = new TextDecoder();
    let e = u8.length - 22;
    while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw Error('zip');
    const arq = new Map(); let p = dv.getUint32(e + 16, true);
    for (let k = dv.getUint16(e + 10, true); k > 0; k--) {
      const nl = dv.getUint16(p + 28, true);
      arq.set(td.decode(u8.subarray(p + 46, p + 46 + nl)), { m: dv.getUint16(p + 10, true), c: dv.getUint32(p + 20, true), u: dv.getUint32(p + 24, true), o: dv.getUint32(p + 42, true) });
      p += 46 + nl + dv.getUint16(p + 30, true) + dv.getUint16(p + 32, true);
    }
    async function xml(nome) {
      const f = arq.get(nome);
      if (!f) return null;
      if (f.u > 2e7) throw Error('grande');
      const i = f.o + 30 + dv.getUint16(f.o + 26, true) + dv.getUint16(f.o + 28, true);
      let b = u8.subarray(i, i + f.c);
      if (f.m === 8) b = new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
      return new DOMParser().parseFromString(td.decode(b), 'application/xml');
    }
    const tags = (n, t) => [...n.getElementsByTagNameNS('*', t)];
    const texto = n => tags(n, 't').filter(t => t.parentNode.localName !== 'rPh').map(t => t.textContent).join('');
    const ss = await xml('xl/sharedStrings.xml'), strs = ss ? tags(ss, 'si').map(texto) : [];
    const sh = await xml('xl/worksheets/sheet1.xml');
    if (!sh) throw Error('planilha');
    const linhas = [];
    tags(sh, 'row').forEach(row => {
      const cs = [];
      tags(row, 'c').forEach(c => {
        const t = c.getAttribute('t'), v = tags(c, 'v')[0]?.textContent ?? '';
        let s = t === 's' ? (strs[+v] || '') : t === 'inlineStr' ? texto(c) : v;
        if ((!t || t === 'n') && /^\d{5}(\.\d+)?$/.test(s) && +s > 36526 && +s < 60000) s = new Date((Math.floor(+s) - 25569) * 864e5).toISOString().slice(0, 10);
        s = s.replace(/[\t\r\n"]+/g, ' ').trim();
        const ref = /^[A-Z]+/.exec(c.getAttribute('r') || '');
        const col = ref ? [...ref[0]].reduce((n, l) => n * 26 + l.charCodeAt(0) - 64, 0) - 1 : cs.length;
        if (col < 50) cs[col] = s;
      });
      if (cs.some(Boolean)) linhas.push(Array.from(cs, v => v || '').join('\t'));
    });
    return linhas.join('\n');
  }

  const sumidas = r => {
    const lim = new Date(Date.now() - 31 * 864e5).toISOString().slice(0, 10);
    return r.novas.map(c => c.endereco.ultimo_atendimento).concat(r.atualizar.map(x => x.data)).filter(d => d && d <= lim).length;
  };

  const css = document.createElement('style');
  css.textContent = `
  .wi-ov{position:fixed;inset:0;z-index:9998;background:rgba(15,23,42,.6);display:flex;align-items:center;justify-content:center;padding:14px}
  .wi-box{background:#fff;color:#0F172A;border-radius:20px;width:100%;max-width:440px;max-height:calc(100dvh - 28px);overflow-y:auto;padding:18px;box-sizing:border-box}
  .wi-box h3{margin:0 0 6px;font-size:17px}
  .wi-box p{margin:0 0 10px;font-size:12px;color:#64748B;line-height:1.45}
  .wi-box textarea{width:100%;box-sizing:border-box;min-height:140px;border:1px solid #E2E8F0;border-radius:12px;padding:10px;font:16px/1.4 system-ui}
  .wi-res{font-size:13px;margin:10px 0;line-height:1.5}
  .wi-res ul{margin:6px 0 0;padding-left:18px;color:#475569;font-size:12px}
  .wi-btn{display:block;width:100%;box-sizing:border-box;border:0;border-radius:12px;padding:13px;margin-top:8px;font:inherit;font-size:13px;font-weight:700;cursor:pointer;background:#F1F5F9;color:#0F172A;text-align:center}
  .wi-btn.ok{background:#16A34A;color:#fff}.wi-btn:disabled{opacity:.45;cursor:default}
  .wi-mod{font-size:12px;text-align:center;margin-top:8px;color:#64748B}
  .wi-mod a{color:#15803D;font-weight:700}
  #wiAbrir{margin-bottom:12px}`;
  document.head.append(css);

  function el(tag, cls, txt) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (txt != null) e.textContent = txt;
    return e;
  }
  let ov = null;
  function fechar() { if (ov) ov.remove(); ov = null; }
  function abrir() {
    if (!user || loading) return;
    if (!licencaOk()) return showToast('Ative seu teste ou assinatura para importar clientes.');
    fechar();
    const dono = user.id;
    ov = el('div', 'wi-ov');
    const b = el('div', 'wi-box');
    b.setAttribute('role', 'dialog'); b.setAttribute('aria-modal', 'true'); b.setAttribute('aria-label', 'Importar clientes');
    const ta = el('textarea'); ta.id = 'wiTexto';
    ta.placeholder = 'Ana Souza; 19 99999-1234; 20/09; Make social\nBia Lima; 19 98888-4321; 03/11/2026\nCarla Dias; 19 97777-0000';
    const fl = el('input'); fl.type = 'file'; fl.accept = '.xlsx,.csv,.txt,text/csv,text/plain,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'; fl.hidden = true; fl.id = 'wiArquivo';
    const bf = el('button', 'wi-btn', '📎 Escolher arquivo (Excel ou CSV)');
    const mod = el('div', 'wi-mod', 'Modelo pronto: ');
    [['Excel', 'xlsx'], ['CSV', 'csv']].forEach(([n, x], k) => {
      const a = el('a', null, 'baixar ' + n);
      a.href = '/rotina/modelos/WR-Rotina-modelo-clientes.' + x; a.download = '';
      mod.append(k ? ' · ' : '', a);
    }); bf.type = 'button'; bf.onclick = () => fl.click();
    const res = el('div', 'wi-res'); res.id = 'wiRes';
    const ok = el('button', 'wi-btn ok', 'Importar'); ok.type = 'button'; ok.id = 'wiOk';
    const can = el('button', 'wi-btn', 'Cancelar'); can.type = 'button'; can.onclick = fechar;
    function previa() {
      const r = analisar(ta.value, state.clientes, state.catalogo), n = r.novas.length + r.atualizar.length;
      res.replaceChildren();
      ok.disabled = !n;
      ok.textContent = n ? 'Importar ' + n + (n === 1 ? ' cliente' : ' clientes') : 'Importar';
      if (!ta.value.trim()) return;
      let t = r.novas.length + (r.novas.length === 1 ? ' cliente nova' : ' clientes novas');
      if (r.atualizar.length) t += ' · ' + r.atualizar.length + ' com data atualizada';
      if (r.iguais) t += ' · ' + r.iguais + ' já cadastrada(s)';
      res.append(el('strong', null, t));
      const s = sumidas(r);
      if (s) res.append(el('div', null, '📡 ' + s + (s === 1 ? ' vai aparecer' : ' vão aparecer') + ' no Radar de Reativação.'));
      if (r.datasRuins) res.append(el('div', null, '⚠️ ' + r.datasRuins + ' data(s) inválida(s) ou no futuro serão ignoradas.'));
      const ul = el('ul');
      r.novas.slice(0, 5).forEach(c => ul.append(el('li', null, c.nome + (c.whatsapp ? ' · ' + c.whatsapp : '') + (c.endereco.ultimo_atendimento ? ' · último: ' + formatDateBR(c.endereco.ultimo_atendimento) : ''))));
      if (r.semNome.length) res.append(el('div', null, '❌ ' + r.semNome.length + (r.semNome.length === 1 ? ' linha inválida' : ' linhas inválidas') + (r.semColunaNome ? ' (cabeçalho sem coluna Nome): linha ' : ' (sem nome): linha ') + r.semNome.slice(0, 10).join(', ') + (r.semNome.length > 10 ? '…' : '') + '. Não entra' + (r.semNome.length === 1 ? '.' : 'm.')));
      if (r.ignoradas.length) ul.append(el('li', null, r.ignoradas.length + ' linha(s) acima do limite de ' + MAX + ': não entram.'));
      if (ul.children.length) res.append(ul);
    }
    ta.oninput = previa;
    fl.onchange = async () => {
      const f = fl.files[0]; fl.value = '';
      if (!f) return;
      if (f.size > 2e6) return showToast('Arquivo grande demais (máx. 2 MB).');
      const buf = await f.arrayBuffer();
      let t;
      if (/\.xlsx$/i.test(f.name)) {
        try { t = await lerXlsx(buf); } catch (e) { return showToast('Não consegui ler esse Excel. Salve como CSV e tente de novo.'); }
        ta.value = t; return previa();
      }
      if (/\.xls$/i.test(f.name)) return showToast('Esse é o Excel antigo (.xls). Salve como .xlsx ou CSV.');
      try { t = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch (e) { t = new TextDecoder('windows-1252').decode(buf); }
      ta.value = t.replace(/^﻿/, ''); previa();
    };
    ok.onclick = () => {
      if (!user || user.id !== dono || loading || !licencaOk()) return fechar();
      const r = analisar(ta.value, state.clientes, state.catalogo);
      let id = Math.max(Date.now(), ...state.clientes.map(c => Number(c.id) || 0));
      r.novas.forEach(c => state.clientes.push({ id: ++id, ...c }));
      r.atualizar.forEach(x => { x.c.endereco = { ...(x.c.endereco || {}), ultimo_atendimento: x.data, ...(x.servico ? { ultimo_servico: x.servico } : {}) }; });
      fechar();
      saveState();
      goView('clientes');
      window.scrollTo(0, 0);
      const n = r.novas.length + r.atualizar.length;
      showToast(n + (n === 1 ? ' cliente importada!' : ' clientes importadas!'));
    };
    b.append(el('h3', null, 'Traga suas clientes'),
      el('p', null, 'Uma por linha: nome; WhatsApp; data do último atendimento; serviço. Só o nome é obrigatório. Pode colar direto do Excel ou do Google Planilhas. Nada entra no financeiro.'),
      ta, fl, bf, mod, res, ok, can);
    ov.append(b); document.body.append(ov);
    previa();
  }
  window.wrImportarClientes = abrir;
  window.wrAnalisarImportacao = analisar;

  const btn = el('button', 'btn btn-green btn-block', '📥 Importar minhas clientes'); btn.type = 'button'; btn.id = 'wiAbrir'; btn.onclick = abrir;
  const radar = document.getElementById('wrRadar');
  radar.parentNode.insertBefore(btn, radar);
  const orig = window.renderAll;
  window.renderAll = function () {
    orig.apply(this, arguments);
    if (ov && !user) fechar();
    const box = document.getElementById('onboard');
    if (box && !box.hidden && !state.clientes.length) {
      const b = el('button', 'btn btn-green btn-block', '📥 Já atende? Importe suas clientes');
      b.type = 'button'; b.style.marginTop = '10px'; b.onclick = abrir;
      box.insertBefore(b, box.lastElementChild);
    }
  };
  window.renderAll();
})();
