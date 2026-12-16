/* WR Rotina+ — Radar de Reativação + Recibo Digital. 100% client-side.
   Depende dos globais do app: state, renderAll, renderApptCard, paymentState, getPaid, formatBRL, formatDateBR, goView, showToast. */
(function () {
  'use strict';
  const NAVY = '#0F172A', GREEN = '#16A34A', WHITE = '#FFFFFF';
  const FAIXAS = [30, 45, 60];
  let faixa = 30;

  function el(tag, cls, txt) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (txt != null) e.textContent = txt;
    return e;
  }
  function hojeISO() {
    const d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function diasEntre(de, ate) {
    return Math.round((Date.parse(ate + 'T00:00:00Z') - Date.parse(de + 'T00:00:00Z')) / 86400000);
  }
  function numeroWa(v) {
    let n = String(v || '').replace(/\D/g, '').replace(/^0+/, '');
    if (n.length === 10 || n.length === 11) n = '55' + n;
    return /^55\d{10,11}$/.test(n) ? n : '';
  }
  const pago = ag => paymentState(ag) === 'Pago' && getPaid(ag) > 0;
  let reciboAg = null;

  function calcular() {
    const hoje = hojeISO(), ultimo = new Map(), comFuturo = new Set();
    state.agendamentos.forEach(a => {
      if (a.cancelado || !/^\d{4}-\d{2}-\d{2}$/.test(a.data || '')) return;
      if (a.data > hoje || (a.data === hoje && !pago(a))) { comFuturo.add(a.cliente_id); return; }
      if (a.status === 'solicitado') return;
      const u = ultimo.get(a.cliente_id);
      if (!u || a.data > u.data || (a.data === u.data && String(a.hora) > String(u.hora))) ultimo.set(a.cliente_id, a);
    });
    const out = [];
    state.clientes.forEach(c => {
      let a = ultimo.get(c.id);
      const e = c.endereco || {}, imp = e.ultimo_atendimento; // data trazida na importação
      if (/^\d{4}-\d{2}-\d{2}$/.test(imp || '') && imp <= hoje && (!a || imp > a.data)) a = { data: imp, servico: e.ultimo_servico || '' };
      if (!a || comFuturo.has(c.id)) return; // quem já tem horário marcado não está sumida
      out.push({ cliente: c, ag: a, dias: diasEntre(a.data, hoje) });
    });
    return out.sort((x, y) => y.dias - x.dias);
  }

  function linkReativacao(item) {
    const num = numeroWa(item.cliente.whatsapp);
    if (!num) return '';
    const p = state.perfil, pub = p._pub || {};
    const primeiro = String(item.cliente.nome || '').trim().split(/\s+/)[0];
    const quem = p.studio || p.nome;
    let t = 'Oi' + (primeiro ? ', ' + primeiro : '') + '! 😊 ' + (quem ? 'Aqui é ' + quem + '. ' : '') +
      'Faz um tempinho desde o seu último atendimento' + (item.ag.servico ? ' (' + item.ag.servico + ')' : '') +
      ' e lembrei de você. Que tal agendarmos um novo horário?';
    t += pub.ativa && pub.slug
      ? '\n\nVocê pode escolher o melhor dia por aqui:\n' + location.origin + '/rotina/agendar/?p=' + encodeURIComponent(pub.slug)
      : '\n\nMe diz qual dia fica melhor pra você!';
    return 'https://wa.me/' + num + '?text=' + encodeURIComponent(t);
  }

  function renderRadar(lista) {
    const box = document.getElementById('wrRadar');
    box.replaceChildren();
    box.append(el('h3', 'wr-h', '📡 Radar de Reativação'), el('div', 'wr-sub', 'Clientes sumidas, sem horário marcado'));
    const tabs = el('div', 'wr-chips');
    FAIXAS.forEach(f => {
      const b = el('button', 'wr-chip' + (f === faixa ? ' on' : ''), '+' + f + ' dias (' + lista.filter(i => i.dias > f).length + ')');
      b.type = 'button';
      b.setAttribute('aria-pressed', String(f === faixa));
      b.onclick = () => { faixa = f; renderRadar(calcular()); };
      tabs.append(b);
    });
    box.append(tabs);
    const vis = lista.filter(i => i.dias > faixa);
    if (!vis.length) { box.append(el('div', 'wr-vazio', 'Nenhuma cliente sem retornar há mais de ' + faixa + ' dias.')); return; }
    vis.forEach(i => {
      const row = el('div', 'wr-row'), info = el('div', 'wr-info');
      info.append(el('strong', null, i.cliente.nome), el('span', null, i.ag.servico || 'Atendimento'),
        el('span', 'wr-dias', 'Não retorna há ' + i.dias + ' dias · último em ' + formatDateBR(i.ag.data)));
      row.append(info);
      const href = linkReativacao(i);
      if (href) {
        const a = el('a', 'wr-wa', 'Chamar no WhatsApp');
        a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer';
        row.append(a);
      } else row.append(el('span', 'wr-semwa', 'WhatsApp inválido ou ausente'));
      box.append(row);
    });
  }

  function renderResumos(lista) {
    const n = FAIXAS.map(f => lista.filter(i => i.dias > f).length);
    ['wrResumoHome', 'wrResumoRel'].forEach(id => {
      const b = document.getElementById(id);
      b.hidden = id === 'wrResumoHome' && !n[0];
      b.replaceChildren(el('strong', null, '📡 Radar de Reativação'),
        el('span', null, n[0] ? n[0] + (n[0] === 1 ? ' cliente sumida' : ' clientes sumidas') + ' · +30d: ' + n[0] + ' · +45d: ' + n[1] + ' · +60d: ' + n[2] : 'Nenhuma cliente sumida há mais de 30 dias'),
        el('em', null, 'Ver →'));
    });
  }

  /* ---------- Recibo ---------- */
  function dadosRecibo(ag) {
    const c = state.clientes.find(x => x.id === ag.cliente_id) || {}, p = state.perfil;
    const base = ag._u ? String(ag._u).replace(/-/g, '').slice(0, 8) : String(ag.id).padStart(6, '0');
    let local = ag.local_texto || '';
    if (ag.tipo_local === 'online') local = 'Atendimento online';
    else if (ag.tipo_local === 'salao' && ag.endereco_rota) local += (local ? ' — ' : '') + ag.endereco_rota;
    return {
      ref: 'WRR-' + base.toUpperCase(),
      estudio: p.studio || p.nome || 'Profissional',
      foto: p.foto_url || '',
      cliente: c.nome || 'Cliente', whats: numeroWa(c.whatsapp),
      servico: ag.servico || 'Atendimento',
      quando: formatDateBR(ag.data) + (ag.hora ? ' • ' + ag.hora : ''),
      local: local || '—',
      valor: formatBRL(getPaid(ag))
    };
  }

  function textoRecibo(d) {
    return '🧾 *Comprovante de Atendimento*\n*' + d.estudio + '*\n\n' +
      '*Ref.:* ' + d.ref + '\n*Cliente:* ' + d.cliente + '\n*Serviço:* ' + d.servico +
      '\n*Data/horário:* ' + d.quando + '\n*Local:* ' + d.local + '\n*Valor pago:* ' + d.valor +
      '\n\n✅ *PAGO*\nAgradecemos a preferência!\n\n_Documento sem valor fiscal._';
  }

  function carregarImg(src) {
    return new Promise(ok => {
      if (!src) return ok(null);
      const i = new Image();
      if (!/^data:/.test(src)) i.crossOrigin = 'anonymous';
      i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src;
    });
  }

  function quebrar(ctx, txt, max) {
    const linhas = []; let atual = '';
    String(txt).split(/\s+/).forEach(pal => {
      let t = atual ? atual + ' ' + pal : pal;
      if (ctx.measureText(t).width <= max) { atual = t; return; }
      if (atual) linhas.push(atual);
      atual = pal;
      while (ctx.measureText(atual).width > max) {
        const ch = Array.from(atual); let k = ch.length;
        while (k > 1 && ctx.measureText(ch.slice(0, k).join('')).width > max) k--;
        linhas.push(ch.slice(0, k).join('')); atual = ch.slice(k).join('');
      }
    });
    if (atual) linhas.push(atual);
    if (linhas.length > 4) { linhas.length = 4; linhas[3] += '…'; }
    return linhas;
  }

  async function desenhar(d) {
    const W = 1080, M = 84, F = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
    const img = await carregarImg(d.foto);
    const cv = document.createElement('canvas'), x = cv.getContext('2d');
    cv.width = W;
    const font = (px, w) => { x.font = (w || 400) + ' ' + px + 'px ' + F; };
    font(38, 600);
    const campos = [['CLIENTE', d.cliente], ['SERVIÇO', d.servico], ['DATA E HORÁRIO', d.quando], ['LOCAL', d.local]]
      .map(([k, v]) => [k, quebrar(x, v, W - 2 * M)]);
    font(46, 700);
    const nome = quebrar(x, d.estudio, W - 2 * M);
    const topo = 300 + nome.length * 56;
    cv.height = topo + 190 + campos.reduce((s, c) => s + 76 + c[1].length * 48, 0) + 440;
    x.fillStyle = WHITE; x.fillRect(0, 0, W, cv.height);
    x.fillStyle = NAVY; x.fillRect(0, 0, W, topo);
    x.fillStyle = GREEN; x.fillRect(0, topo, W, 10);
    x.save(); x.beginPath(); x.arc(W / 2, 150, 94, 0, 2 * Math.PI); x.clip();
    if (img) {
      const s = Math.min(img.width, img.height);
      x.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, W / 2 - 94, 56, 188, 188);
    } else {
      x.fillStyle = GREEN; x.fillRect(0, 0, W, 300);
      x.fillStyle = WHITE; font(96, 700); x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillText((Array.from(d.estudio)[0] || 'W').toUpperCase(), W / 2, 154);
    }
    x.restore();
    x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.fillStyle = WHITE; font(46, 700);
    nome.forEach((l, i) => x.fillText(l, W / 2, 310 + i * 56));
    let y = topo + 100;
    x.fillStyle = NAVY; font(52, 800); x.fillText('Comprovante de Atendimento', W / 2, y);
    y += 52; x.fillStyle = '#64748B'; font(30, 500); x.fillText('Ref. ' + d.ref, W / 2, y);
    y += 38; x.textAlign = 'left';
    campos.forEach(([k, linhas]) => {
      y += 46; x.fillStyle = '#64748B'; font(25, 600); x.fillText(k, M, y);
      x.fillStyle = NAVY; font(38, 600);
      linhas.forEach(l => { y += 48; x.fillText(l, M, y); });
      y += 30;
    });
    y += 40;
    x.fillStyle = '#F0FDF4'; x.beginPath();
    if (x.roundRect) x.roundRect(M, y, W - 2 * M, 210, 28); else x.rect(M, y, W - 2 * M, 210);
    x.fill();
    x.textAlign = 'center'; x.fillStyle = '#64748B'; font(27, 600); x.fillText('VALOR PAGO', W / 2, y + 66);
    x.fillStyle = GREEN; font(88, 800); x.fillText(d.valor, W / 2, y + 162);
    y += 254;
    x.fillStyle = GREEN; x.beginPath();
    if (x.roundRect) x.roundRect(W / 2 - 140, y, 280, 82, 41); else x.rect(W / 2 - 140, y, 280, 82);
    x.fill();
    x.fillStyle = WHITE; font(38, 800); x.fillText('✓ PAGO', W / 2, y + 55);
    x.fillStyle = '#94A3B8'; font(24, 400); x.fillText('Documento sem valor fiscal · Gerado no WR Rotina+ · wrgestao.com/rotina', W / 2, cv.height - 40);
    return cv;
  }

  function fecharRecibo() {
    const m = document.getElementById('wrRecibo');
    if (m) m.remove();
    document.removeEventListener('keydown', esc);
  }
  function esc(e) { if (e.key === 'Escape') fecharRecibo(); }

  window.wrAbrirRecibo = function (id) {
    const ag = state.agendamentos.find(a => a.id === id);
    if (!ag || !pago(ag)) return showToast('Recibo disponível só para atendimentos pagos.');
    fecharRecibo();
    reciboAg = ag;
    const d = dadosRecibo(ag);
    const ov = el('div', 'wr-ov'); ov.id = 'wrRecibo';
    ov.onclick = e => { if (e.target === ov) fecharRecibo(); };
    const m = el('div', 'wr-modal');
    m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true'); m.setAttribute('aria-label', 'Comprovante de Atendimento');
    const head = el('div', 'wr-mhead');
    const x = el('button', 'wr-x', '×'); x.type = 'button'; x.setAttribute('aria-label', 'Fechar'); x.onclick = fecharRecibo;
    const av = el('div', 'wr-av');
    if (d.foto) { const im = el('img'); im.alt = ''; im.src = d.foto; av.append(im); } else av.textContent = (Array.from(d.estudio)[0] || 'W').toUpperCase();
    head.append(x, av, el('div', 'wr-est', d.estudio));
    const body = el('div', 'wr-mbody');
    body.append(el('h3', null, 'Comprovante de Atendimento'), el('div', 'wr-ref', 'Ref. ' + d.ref));
    [['Cliente', d.cliente], ['Serviço', d.servico], ['Data e horário', d.quando], ['Local', d.local]].forEach(([k, v]) => {
      const f = el('div', 'wr-campo'); f.append(el('small', null, k), el('div', null, v)); body.append(f);
    });
    const val = el('div', 'wr-valor'); val.append(el('small', null, 'Valor pago'), el('div', null, d.valor));
    body.append(val, el('div', 'wr-selo', '✓ PAGO'));
    const b1 = el('button', 'wr-btn navy', 'Baixar Imagem do Recibo (.PNG)'); b1.type = 'button';
    b1.onclick = async () => {
      b1.disabled = true;
      try {
        const cv = await desenhar(d);
        const blob = await new Promise((ok, no) => cv.toBlob(b => b ? ok(b) : no(Error('toBlob')), 'image/png'));
        const a = el('a'), url = URL.createObjectURL(blob);
        a.href = url; a.download = 'recibo-' + d.ref + '.png';
        document.body.append(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 30000);
      } catch (e) { showToast('Não foi possível gerar a imagem.'); }
      b1.disabled = false;
    };
    const b2 = el('a', 'wr-btn green', 'Enviar Comprovante no WhatsApp');
    b2.href = 'https://wa.me/' + d.whats + '?text=' + encodeURIComponent(textoRecibo(d));
    b2.target = '_blank'; b2.rel = 'noopener noreferrer';
    body.append(b1, b2, el('div', 'wr-fiscal', 'Documento sem valor fiscal.'));
    m.append(head, body); ov.append(m); document.body.append(ov);
    document.addEventListener('keydown', esc);
    x.focus();
  };

  /* ---------- Montagem ---------- */
  const css = el('style');
  css.textContent = `
  #wrRadar .wr-h{font-size:15px;margin:0}
  .wr-sub,.wr-vazio{font-size:12px;color:#64748B;margin-top:3px}
  .wr-vazio{padding:12px 0 2px}
  .wr-chips{display:flex;gap:6px;margin:10px 0 4px;flex-wrap:wrap}
  .wr-chip{border:1px solid #E2E8F0;background:#fff;color:${NAVY};border-radius:999px;padding:8px 11px;font-size:12px;font-weight:600;cursor:pointer}
  .wr-chip.on{background:${NAVY};border-color:${NAVY};color:#fff}
  .wr-row{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:11px 0;border-top:1px solid #F1F5F9}
  .wr-info{display:flex;flex-direction:column;gap:2px;min-width:0;font-size:12px;color:#475569;overflow-wrap:anywhere}
  .wr-info strong{font-size:14px;color:${NAVY}}
  .wr-dias{color:#B45309;font-weight:600}
  .wr-wa{flex:0 0 auto;max-width:42%;text-align:center;background:${GREEN};color:#fff;border-radius:10px;padding:10px;font-size:12px;font-weight:700;text-decoration:none}
  .wr-semwa{font-size:11px;color:#94A3B8;max-width:38%;text-align:right}
  .wr-resumo{display:flex;flex-direction:column;align-items:flex-start;gap:3px;width:100%;text-align:left;background:#F0FDF4;border:1px solid #BBF7D0;border-radius:14px;padding:11px 13px;margin-bottom:12px;color:${NAVY};cursor:pointer;font:inherit}
  .wr-resumo[hidden]{display:none}
  .wr-resumo strong{font-size:13px}.wr-resumo span{font-size:12px;color:#475569}.wr-resumo em{font-size:12px;color:${GREEN};font-style:normal;font-weight:700}
  .wr-ov{position:fixed;inset:0;z-index:9999;background:rgba(15,23,42,.6);display:flex;align-items:center;justify-content:center;padding:14px}
  .wr-modal{position:relative;background:${WHITE};color:${NAVY};border-radius:20px;width:100%;max-width:400px;max-height:calc(100vh - 28px);max-height:calc(100dvh - 28px);overflow-y:auto;box-shadow:0 20px 50px rgba(15,23,42,.35)}
  .wr-mhead{position:relative;background:${NAVY};color:#fff;text-align:center;padding:20px 44px 16px;border-bottom:4px solid ${GREEN}}
  .wr-x{position:absolute;top:8px;right:8px;width:40px;height:40px;border:0;border-radius:50%;background:rgba(255,255,255,.12);color:#fff;font-size:24px;cursor:pointer}
  .wr-av{width:72px;height:72px;border-radius:50%;background:${GREEN};margin:0 auto 8px;display:flex;align-items:center;justify-content:center;font-size:30px;font-weight:700;overflow:hidden}
  .wr-av img{width:100%;height:100%;object-fit:cover}
  .wr-est{font-size:16px;font-weight:700;overflow-wrap:anywhere}
  .wr-mbody{padding:16px 20px 18px}
  .wr-mbody h3{font-size:17px;text-align:center;margin:0}
  .wr-ref{text-align:center;font-size:11px;color:#64748B;margin:4px 0 10px}
  .wr-campo{padding:7px 0;border-top:1px solid #F1F5F9;font-size:14px;font-weight:600;overflow-wrap:anywhere}
  .wr-campo small,.wr-valor small{display:block;font-size:10px;font-weight:600;color:#64748B;text-transform:uppercase;letter-spacing:.05em}
  .wr-valor{background:#F0FDF4;border-radius:14px;text-align:center;padding:12px;margin-top:8px}
  .wr-valor div{font-size:30px;font-weight:800;color:${GREEN}}
  .wr-selo{width:max-content;margin:12px auto;background:${GREEN};color:#fff;border-radius:999px;padding:7px 20px;font-weight:800;font-size:14px}
  .wr-btn{display:block;box-sizing:border-box;width:100%;border:0;border-radius:12px;padding:13px;margin-top:8px;text-align:center;font:inherit;font-size:13px;font-weight:700;color:#fff;text-decoration:none;cursor:pointer}
  .wr-btn.navy{background:${NAVY}}.wr-btn.green{background:${GREEN}}.wr-btn:disabled{opacity:.6}
  .wr-fiscal{text-align:center;font-size:10px;color:#94A3B8;margin-top:10px}`;
  document.head.append(css);

  const radar = el('div', 'card'); radar.id = 'wrRadar';
  const lc = document.getElementById('clientesList').closest('.card');
  lc.parentNode.insertBefore(radar, lc.parentNode.querySelector('.back-bar').nextSibling);
  function resumo(id) {
    const b = el('button', 'wr-resumo'); b.type = 'button'; b.id = id;
    b.onclick = () => { goView('clientes'); };
    return b;
  }
  const ag = document.getElementById('view-agenda');
  ag.insertBefore(resumo('wrResumoHome'), document.getElementById('agendaCalendarBox'));
  const rel = document.getElementById('view-relatorios');
  rel.insertBefore(resumo('wrResumoRel'), rel.querySelector('.card'));

  const cardOrig = window.renderApptCard;
  window.renderApptCard = function (a) {
    const html = cardOrig(a);
    if (!pago(a)) return html;
    return html.replace('<div class="appt-actions">', '<div class="appt-actions"><button type="button" class="btn btn-green btn-sm" onclick="wrAbrirRecibo(' + Number(a.id) + ')">🧾 Recibo</button>');
  };
  const allOrig = window.renderAll;
  window.renderAll = function () {
    allOrig.apply(this, arguments);
    if (reciboAg && !state.agendamentos.includes(reciboAg)) { reciboAg = null; fecharRecibo(); } // logout/recarga
    const l = calcular(); renderRadar(l); renderResumos(l);
  };
  window.renderAll();
})();
