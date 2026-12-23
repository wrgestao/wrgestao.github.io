/* WR Rotina+ V2 — edição de atendimento, cortesia (R$ 0), repasse %/R$, financeiro por período,
   agenda mobile, retorno, histórico da cliente e Ruby local. Sem rede: tudo sai do `state` da conta.
   Depende dos globais do app; carregar depois de reativacao-3.js e ruby-*.js. */
(() => {
  const $ = id => document.getElementById(id);
  const n = v => Number(v) || 0;
  const r2 = v => Math.round((n(v) + Number.EPSILON) * 100) / 100;
  const centavos = v => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6;
  const iso = d => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
  const hoje = () => iso(new Date());
  const somaDias = (s, k) => { const [a, m, d] = s.split('-').map(Number); return iso(new Date(a, m - 1, d + k)); };
  const dias = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
  const br = s => s ? s.split('-').reverse().join('/') : '—';
  const horas = a => String(a.hora || '').split('-').map(x => x.trim());
  const cliente = id => state.clientes.find(c => c.id === id);
  const nomeCliente = id => cliente(id)?.nome || 'Cliente';
  const ordem = (a, b) => (a.data + a.hora).localeCompare(b.data + b.hora);
  const validos = () => state.agendamentos.filter(a => !a.cancelado && a.status !== 'solicitado');
  function el(tag, attrs = {}, ...filhos) {
    const e = document.createElement(tag);
    Object.entries(attrs).forEach(([k, v]) => { if (k === 'text') e.textContent = v; else if (k === 'class') e.className = v; else if (k.startsWith('on')) e[k] = v; else e.setAttribute(k, v); });
    e.append(...filhos.filter(x => x != null));
    return e;
  }

  /* ---------- Cálculos (puros, testáveis) ---------- */
  function calcRepasse(tipo, base, total) {
    if (tipo === 'pct') return r2(n(total) * Math.min(100, Math.max(0, n(base))) / 100);
    if (tipo === 'fixo') return r2(Math.max(0, n(base)));
    return 0;
  }
  // Regra vigente do parceiro, usada só para PRÉ-PREENCHER um atendimento novo ou quando o parceiro muda.
  function regraParceiro(p, total) {
    const pct = n(p?.comissao_pct), fixo = n(p?.repasse_fixo);
    if (pct > 0 && fixo > 0) return { tipo: 'fixo', base: r2(n(total) * pct / 100 + fixo) };
    if (pct > 0) return { tipo: 'pct', base: pct };
    if (fixo > 0) return { tipo: 'fixo', base: fixo };
    return { tipo: 'nenhum', base: 0 };
  }
  // Atendimento anterior à V2 não tem regra gravada: o valor em R$ já salvo vira "fixo".
  const regraDoAtendimento = a => a.repasse_tipo ? { tipo: a.repasse_tipo, base: n(a.repasse_base) }
    : n(a.comissao) > 0 ? { tipo: 'fixo', base: n(a.comissao) } : { tipo: 'nenhum', base: 0 };

  /* Mesma convenção dos cartões existentes: competência pela data do atendimento; custos diretos
     contam quando o atendimento já ocorreu ou já teve recebimento. */
  const FORMAS = { pix: 'Pix', dinheiro: 'Dinheiro', debito: 'Débito', credito: 'Crédito', boleto: 'Boleto', transferencia: 'Transferência', outro: 'Outro' };
  const balde = categoria => {
    const c = String(categoria || '');
    return /insumo|materia/i.test(c) ? 'insumos' : /desloc|transport/i.test(c) ? 'transporte' : /repasse|comiss/i.test(c) ? 'repasses' : 'despesas';
  };
  /* Sem dupla contagem:
     - gasto vinculado a um atendimento substitui o custo digitado nele (mesma categoria);
     - compra para estoque sai do caixa, mas não do líquido (o que pesa é o consumo informado no atendimento). */
  function financeiro(st, ini, fim, ref = hoje()) {
    const dentro = x => x.data >= ini && x.data <= fim;
    const r = { recebido: 0, pendente: 0, despesas: 0, insumos: 0, transporte: 0, repasses: 0, estoque: 0, atendimentos: 0, cortesias: 0 };
    const vinculos = new Set((st.despesas || []).filter(d => d.agendamento_id != null && d.tipo !== 'estoque').map(d => d.agendamento_id + ':' + balde(d.categoria)));
    let diretosCaixa = 0;
    (st.agendamentos || []).filter(dentro).forEach(a => {
      const pago = getPaid(a);
      r.recebido += pago; // inclui sinal retido de cancelado
      if (a.cancelado || a.status === 'solicitado') return;
      r.atendimentos++;
      if (n(a.valor) === 0) r.cortesias++;
      r.pendente += getBalance(a);
      if (a.data > ref && pago <= 0) return;
      [['insumos', a.insumos], ['transporte', a.deslocamento], ['repasses', a.comissao]].forEach(([k, v]) => {
        if (vinculos.has(a.id + ':' + k)) return;
        r[k] += n(v);
        if (k !== 'insumos') diretosCaixa += n(v);
      });
    });
    let pagos = 0;
    (st.despesas || []).filter(dentro).forEach(d => {
      pagos += n(d.valor);
      r[d.tipo === 'estoque' ? 'estoque' : balde(d.categoria)] += n(d.valor);
    });
    r.liquido = r.recebido - r.despesas - r.insumos - r.transporte - r.repasses;
    r.caixa = r.recebido - pagos - diretosCaixa;
    Object.keys(r).forEach(k => { r[k] = r2(r[k]); });
    return r;
  }
  function detalhar(st, ini, fim) {
    const itens = (st.despesas || []).filter(d => d.data >= ini && d.data <= fim).sort((a, b) => a.data.localeCompare(b.data));
    const somar = chave => itens.reduce((m, d) => { const k = chave(d); m[k] = r2((m[k] || 0) + n(d.valor)); return m; }, {});
    return { itens, porCategoria: somar(d => d.categoria), porPagamento: somar(d => FORMAS[d.forma_pagamento] || 'Não informado') };
  }
  function periodo(chave, ref = new Date()) {
    const a = ref.getFullYear(), m = ref.getMonth(), d = ref.getDate();
    if (chave === 'hoje') return [iso(ref), iso(ref)];
    if (chave === '7d') return [iso(new Date(a, m, d - 6)), iso(ref)];
    if (chave === 'semana') return [iso(new Date(a, m, d - ref.getDay())), iso(new Date(a, m, d - ref.getDay() + 6))];
    if (chave === 'anterior') return [iso(new Date(a, m - 1, 1)), iso(new Date(a, m, 0))];
    if (chave === 'ano') return [a + '-01-01', a + '-12-31'];
    return [iso(new Date(a, m, 1)), iso(new Date(a, m + 1, 0))];
  }
  function historicoCliente(st, id, ref = hoje()) {
    const ags = st.agendamentos.filter(a => a.cliente_id === id).sort(ordem);
    const ok = ags.filter(a => !a.cancelado && a.status !== 'solicitado');
    const feitos = ok.filter(a => a.data <= ref);
    const datas = [...new Set(feitos.map(a => a.data))];
    return {
      ags, visitas: feitos.length, recebido: r2(ags.reduce((s, a) => s + getPaid(a), 0)),
      pendente: r2(ok.reduce((s, a) => s + getBalance(a), 0)),
      ultimo: datas.at(-1) || '', proximo: ok.find(a => a.data > ref)?.data || '',
      intervalo: datas.length > 1 ? Math.round(dias(datas[0], datas.at(-1)) / (datas.length - 1)) : 0
    };
  }
  function horariosLivres(st, data) {
    const ini = timeToMinutes(st.perfil?.hora_inicio || '08:00'), fim = timeToMinutes(st.perfil?.hora_fim || '19:00');
    const ocup = st.agendamentos.filter(a => !a.cancelado && a.data === data)
      .map(a => { const [i, f] = horas(a); return [timeToMinutes(i), timeToMinutes(f) + n(a.intervalo)]; }).sort((a, b) => a[0] - b[0]);
    const livres = []; let c = ini;
    ocup.forEach(([i, f]) => { if (i - c >= 30) livres.push([c, Math.min(i, fim)]); c = Math.max(c, f); });
    if (fim - c >= 30) livres.push([c, fim]);
    return livres.filter(([a, b]) => b > a).map(([a, b]) => minutesToTime(a) + '–' + minutesToTime(b));
  }

  /* ---------- Cortesia ---------- */
  const estadoBase = window.paymentState;
  window.paymentState = a => !a.cancelado && a.status !== 'solicitado' && n(a.valor) === 0 ? 'Cortesia' : estadoBase(a);

  /* ---------- Modal: repasse + edição ---------- */
  let editId = null, partidaEdicao = null;
  const com = $('agComissao');
  const grupo = com.closest('.form-group');
  grupo.querySelector('label').textContent = 'Repasse ao parceiro';
  const selTipo = el('select', { id: 'agRepasseTipo', 'aria-label': 'Tipo de repasse' },
    new Option('Sem repasse', 'nenhum'), new Option('% do total', 'pct'), new Option('R$ fixo', 'fixo'));
  const inBase = el('input', { id: 'agRepasseBase', type: 'number', min: '0', step: '0.01', value: '0', 'aria-label': 'Percentual ou valor do repasse' });
  const nota = el('small', { id: 'agRepasseNota' });
  com.type = 'hidden';
  grupo.append(selTipo, inBase, nota);

  /* Local/parceiro vêm antes dos custos: é dele que sai a sugestão de repasse. */
  $('agInsumos').closest('.feature-box').before($('agTipoLocal').closest('.form-group'), $('wrapMeet'), $('wrapSalaoSelect'), $('wrapEnderecoInput'));

  // Ajustes manuais ficam guardados por parceiro/local enquanto o formulário está aberto.
  let manual = {}, chaveAtual = null, integralEscolhido = false, pctAnterior = null;
  const noSalao = () => $('agTipoLocal').value === 'salao';
  const chaveLocal = () => noSalao() ? 'p:' + $('agSalao').value : 'l:' + $('agTipoLocal').value;
  const emEdicao = () => editId == null ? null : state.agendamentos.find(x => x.id === editId);
  const integral = () => $('agStatus').value === 'pago';
  function recalcularRepasse() {
    const total = precificarAtendimento().total, chave = chaveLocal();
    const sugerida = () => noSalao() ? regraParceiro(state.saloes.find(s => s.id === Number($('agSalao').value)), total) : { tipo: 'nenhum', base: 0 };
    if (!manual[chave] || chave !== chaveAtual) {
      const r = manual[chave] || sugerida();
      selTipo.value = r.tipo; inBase.value = r.base;
    }
    chaveAtual = chave;
    const tipo = selTipo.value;
    inBase.hidden = tipo === 'nenhum';
    com.value = calcRepasse(tipo, inBase.value, total);
    nota.textContent = tipo === 'nenhum' ? '' : 'Repasse: ' + formatBRL(com.value) + (manual[chave] ? '' : ' (sugerido pelo cadastro)') + '. Fica gravado neste atendimento.';
  }
  const rotuloSinal = $('agSinalPago').closest('.form-group').querySelector('label');
  const notaPago = el('small', { id: 'agPagoNota' });
  $('agSinalPago').closest('.form-group').append(notaPago);
  function ajustarPagamento(total) {
    const atual = emEdicao(), antes = atual ? getPaid(atual) : 0;
    // Na edição, "Integral" só registra dinheiro novo se a pessoa escolher; mudar o valor não marca nada sozinho.
    if (atual && !integralEscolhido) $('agStatus').value = total - antes < 0.005 ? 'pago' : 'pendente';
    const cheio = integral(), pct = $('agSinalPct'), sinal = $('agSinalPago');
    if (cheio && !pct.disabled) { pctAnterior = pct.value; pct.value = 0; sinal.value = 0; }
    if (!cheio && pct.disabled) pct.value = pctAnterior || 30;
    pct.disabled = sinal.disabled = cheio;
    rotuloSinal.textContent = atual ? 'Novo recebimento agora (R$)' : 'Sinal recebido (R$)';
    notaPago.textContent = atual ? 'Já recebido: ' + formatBRL(antes) + '. O histórico de pagamentos não é apagado.'
      : cheio ? 'Valor integral recebido: não há sinal a cobrar.' : '';
  }
  const notaReserva = $('agSinalPct').closest('.feature-box').querySelector(':scope > small');
  function renderResumo() {
    const p = precificarAtendimento(), box = $('agResumoPreco'), atual = emEdicao();
    if (p.taxa === null) return;
    const antes = atual ? getPaid(atual) : 0;
    const novo = integral() ? Math.max(0, p.total - antes) : n($('agSinalPago').value);
    const recebido = r2(antes + novo);
    const custo = { repasses: n(com.value), insumos: n($('agInsumos').value), transporte: n($('agDeslocamento').value) };
    // Mesma regra do financeiro: gasto vinculado substitui o custo digitado da mesma categoria.
    const vinculados = {};
    if (atual) (state.despesas || []).filter(d => d.agendamento_id === atual.id && d.tipo !== 'estoque')
      .forEach(d => { const k = balde(d.categoria); vinculados[k] = n(vinculados[k]) + n(d.valor); });
    Object.keys(custo).forEach(k => { if (k in vinculados) custo[k] = vinculados[k]; });
    const liquido = r2(p.total - custo.repasses - custo.insumos - custo.transporte);
    const exigido = Math.round(p.total * (Number($('agSinalPct').value) || 0)) / 100;
    notaReserva.textContent = (p.total === 0 ? 'Cortesia: não há sinal a cobrar.'
      : recebido >= p.total - 0.001 ? 'Pagamento integral registrado: não há sinal pendente.'
      : exigido <= 0 ? 'Sem sinal exigido para esta reserva.'
      : recebido >= exigido - 0.001 ? 'Sinal registrado: falta só o saldo.'
      : 'Reserva pendente até registrar o sinal.') + (document.querySelector('#modalAgendamento .tag-demo') ? ' Pagamento é simulado, sem confirmação bancária.' : ' Registro manual: o app não confirma pagamento no banco.');
    box.className = 'v2-grade';
    box.replaceChildren(...[['bruto', 'Bruto', p.total], ['recebido', 'Recebido', recebido], ['pendente', 'Pendente', Math.max(0, r2(p.total - recebido))],
      ['repasse', 'Repasse', custo.repasses], ['insumos', 'Insumos', custo.insumos], ['transporte', 'Transporte', custo.transporte], ['liquido', 'Líquido previsto', liquido]]
      .map(([id, k, v]) => el('div', { class: 'v2-kpi', 'data-r': id }, el('small', { text: k }), el('strong', { text: formatBRL(v) }))));
    if (p.domicilio) box.append(el('small', { text: 'Bruto inclui taxa de deslocamento de ' + formatBRL(p.taxa) + '.' }));
    if (recebido > p.total + 0.001) box.append(el('small', { class: 'v2-alerta', text: 'Recebido maior que o total: revise o valor.' }));
  }
  const previaBase = window.atualizarPreviaSinal;
  window.atualizarPreviaSinal = () => { ajustarPagamento(precificarAtendimento().total); recalcularRepasse(); previaBase(); renderResumo(); };
  selTipo.onchange = inBase.oninput = () => { manual[chaveLocal()] = { tipo: selTipo.value, base: inBase.value }; window.atualizarPreviaSinal(); };
  $('agStatus').addEventListener('change', () => { integralEscolhido = true; });
  // Qualquer campo do formulário atualiza o resumo na hora (os ouvintes dos campos rodam antes).
  const formAg = $('agData').form;
  ['input', 'change'].forEach(ev => formAg.addEventListener(ev, e => { if (e.target !== selTipo && e.target !== inBase) window.atualizarPreviaSinal(); }));

  const modal = $('modalAgendamento');
  const titulo = modal.querySelector('.modal-header h3');
  const botaoSalvar = modal.querySelector('button[type="submit"]');
  function modoModal(editando) {
    titulo.textContent = editando ? 'Editar Atendimento' : 'Novo Atendimento';
    botaoSalvar.textContent = editando ? 'Salvar alterações' : 'Salvar Atendimento';
    manual = {}; chaveAtual = null; integralEscolhido = false; pctAnterior = null;
    $('agSinalPct').disabled = $('agSinalPago').disabled = false;
  }
  const novoBase = window.abrirNovoAgendamentoData;
  window.abrirNovoAgendamentoData = d => {
    editId = null; partidaEdicao = null; modoModal(false);
    novoBase(d);
    window.atualizarPreviaSinal();
    modal.querySelector('.modal-sheet').scrollTop = 0; // sempre começa do início
  };

  function escolher(select, valor, rotulo, extra = {}) {
    let o = [...select.options].find(x => x.value === String(valor));
    if (!o) { o = new Option(rotulo, valor); Object.entries(extra).forEach(([k, v]) => o.setAttribute(k, v)); select.add(o); }
    select.value = o.value;
  }
  window.editarAgendamento = id => {
    const a = state.agendamentos.find(x => x.id === id);
    if (!a || a.cancelado) return;
    window.abrirNovoAgendamentoData(a.data);
    editId = id; modoModal(true);
    const [ini, fim] = horas(a);
    const dur = timeToMinutes(fim) - timeToMinutes(ini);
    const base = r2(a.valor_base != null ? a.valor_base : n(a.valor) - n(a.taxa_deslocamento));
    $('agCliente').value = a.cliente_id; listarEnderecosCliente();
    escolher($('agServico'), a.servico, a.servico, { 'data-price': base, 'data-dur': dur });
    const extras = String(a.extras_texto || '').replace(/^\+\s*/, '').split(', ').filter(Boolean);
    const caixas = [...document.querySelectorAll('#agProdutosCheckboxes input[type="checkbox"]')];
    caixas.forEach(c => { c.checked = extras.includes(c.value); });
    const extrasForaCatalogo = extras.filter(x => !caixas.some(c => c.value === x));
    $('agData').value = a.data; $('agHora').value = ini; $('agHoraFim').value = fim;
    $('agValor').value = base.toFixed(2);
    $('agSinalPct').value = n(a.sinal_pct); $('agSinalPago').value = 0;
    $('agStatus').value = getBalance(a) < 0.01 ? 'pago' : 'pendente';
    $('agPrazo').value = a.prazo_horas || 24;
    $('agDeslocamento').value = n(a.deslocamento); $('agInsumos').value = n(a.insumos);
    escolher($('agIntervalo'), n(a.intervalo), n(a.intervalo) + ' min');
    $('agTipoLocal').value = a.tipo_local; toggleEnderecoDomicilio();
    $('agMeetUrl').value = a.meet_url || '';
    if (a.tipo_local === 'salao') {
      const p = state.saloes.find(s => s.id === a.parceiro_id) || state.saloes.find(s => s.nome === a.local_texto);
      escolher($('agSalao'), p ? p.id : '__atual', p ? p.nome : a.local_texto);
    }
    $('agDistancia').value = a.distancia_km ?? '';
    $('agTaxaManual').value = a.tipo_local === 'domicilio' ? n(a.taxa_deslocamento) : '';
    partidaEdicao = { extrasForaCatalogo, origem: a.origem_tipo };
    if (a.origem_tipo) $('rotaOrigem').value = a.origem_tipo;
    // O repasse gravado vale como ajuste manual do local atual: trocar e voltar não o perde.
    const gravada = regraDoAtendimento(a);
    manual = { [chaveLocal()]: gravada }; chaveAtual = null;
    window.atualizarPreviaSinal();
  };

  window.salvarAgendamento = e => {
    e.preventDefault();
    const atual = editId == null ? null : state.agendamentos.find(x => x.id === editId);
    if (editId != null && (!atual || atual.cancelado)) return alert('Este atendimento não pode mais ser editado. Atualize a agenda.');
    const tipoLocal = $('agTipoLocal').value;
    const meetUrl = tipoLocal === 'online' ? $('agMeetUrl').value.trim() : '';
    if (meetUrl && !meetUrl.startsWith('https://meet.google.com/')) return alert('O link da sala deve começar com https://meet.google.com/');
    let local = 'Online (Google Meet)', rota = '', parceiro;
    if (tipoLocal === 'salao') {
      const p = state.saloes.find(s => s.id === Number($('agSalao').value));
      if (!p && atual?.tipo_local === 'salao') { local = atual.local_texto; rota = atual.endereco_rota; parceiro = atual.parceiro_id; }
      else {
        local = p ? p.nome : 'Salão Parceiro'; rota = p ? p.endereco : ''; parceiro = p?.id;
        // Mesmo parceiro: mantém nome/endereço registrados no atendimento.
        if (atual && p && atual.tipo_local === 'salao' && (atual.parceiro_id === p.id || atual.local_texto === p.nome)) { local = atual.local_texto; rota = atual.endereco_rota; }
      }
    } else if (tipoLocal === 'domicilio') {
      const digitado = textoEndereco(lerEndereco('dom'));
      if (!digitado && atual?.tipo_local === 'domicilio') { local = atual.local_texto; rota = atual.endereco_rota; }
      else { rota = digitado || 'Endereço não informado'; local = 'Domicílio: ' + rota; }
    }
    const marcados = [...document.querySelectorAll('#agProdutosCheckboxes input[type="checkbox"]:checked')].map(c => c.value)
      .concat(partidaEdicao?.extrasForaCatalogo || []);
    const data = $('agData').value, ini = $('agHora').value, fim = $('agHoraFim').value, intervalo = Number($('agIntervalo').value);
    const mesmoHorario = atual && atual.data === data && atual.hora === `${ini} - ${fim}` && n(atual.intervalo) === intervalo;
    if (!(timeToMinutes(fim) > timeToMinutes(ini))) return alert('O término precisa ser depois do início.');
    if (!mesmoHorario && temConflito(data, ini, fim, editId, intervalo)) return alert('Horário indisponível: há conflito com outro atendimento ou com o tempo reservado para deslocamento.');
    const preco = precificarAtendimento();
    if (preco.taxa === null) return alert('Distância acima de 20 km: informe a taxa combinada, mesmo que seja zero.');
    const total = preco.total, pct = Number($('agSinalPct').value);
    const bruto = $('agValor').value;
    if (bruto === '' || !(Number(bruto) >= 0) || !centavos(total)) return alert('Informe um valor de R$ 0,00 ou mais, com até duas casas.');
    const antes = atual ? getPaid(atual) : 0;
    if (antes > total + 0.001) return alert('O total não pode ficar abaixo do que já foi recebido (' + formatBRL(antes) + ').');
    const novo = integral() ? r2(total - antes) : Number($('agSinalPago').value);
    if (!(novo >= 0) || !centavos(novo) || !(pct >= 0 && pct <= 100)) return alert('Revise o sinal e o percentual.');
    const pago = r2(antes + novo);
    if (pago > total + 0.001) return alert('O recebido não pode passar do total.');
    const tipo = selTipo.value, base = tipo === 'nenhum' ? 0 : n(inBase.value);
    if (base < 0 || (tipo === 'pct' && base > 100)) return alert('Repasse inválido: percentual de 0 a 100 ou valor positivo.');
    const distancia = preco.domicilio ? preco.km : null;
    const campos = {
      cliente_id: Number($('agCliente').value), parceiro_id: tipoLocal === 'salao' ? parceiro : undefined,
      data, hora: `${ini} - ${fim}`, servico: $('agServico').value, extras_texto: marcados.length ? '+ ' + marcados.join(', ') : '',
      valor: total, valor_base: preco.base, taxa_deslocamento: preco.taxa, distancia_km: distancia,
      origem_tipo: atual ? (atual.origem_tipo || null) : $('rotaOrigem').value,
      tempo_viagem_min: rotaCalculada?.minutos ?? (atual ? atual.tempo_viagem_min ?? null : null),
      sinal_pct: pct, sinal_exigido: Math.round(total * pct) / 100, prazo_horas: Number($('agPrazo').value) || 24,
      deslocamento: n($('agDeslocamento').value), insumos: n($('agInsumos').value),
      repasse_tipo: tipo, repasse_base: base, comissao: calcRepasse(tipo, base, total),
      intervalo, tipo_local: tipoLocal, meet_url: meetUrl, local_texto: local, endereco_rota: rota
    };
    if (atual) {
      // O histórico só cresce: pagamentos anteriores nunca são reescritos nem apagados.
      const historico = novo > 0 ? [...(atual.historico || []), { data: new Date().toISOString(), valor: novo }] : atual.historico;
      Object.assign(atual, campos, { recebido: pago, historico });
      if (atual.status !== 'solicitado') atual.status = pago >= total ? 'pago' : 'pendente';
    } else {
      state.agendamentos.push({ id: Date.now(), ...campos, status: pago >= total ? 'pago' : 'pendente', recebido: pago,
        historico: pago > 0 ? [{ data: new Date().toISOString(), valor: pago }] : [] });
    }
    selectedDate = data;
    editId = null; partidaEdicao = null;
    closeModal('modalAgendamento');
    saveState();
    showToast(atual ? 'Atendimento atualizado!' : 'Atendimento agendado!');
  };

  /* ---------- Parceiros: editar regra sem mexer no histórico ---------- */
  let parceiroEdit = null;
  document.head.append(el('style', { text: '#v2SalCancelar[hidden],#v2SalAviso[hidden],#v2Financeiro [hidden]{display:none!important}#agResumoPreco.v2-grade>small,#agResumoPreco [data-r=liquido]{grid-column:1/-1}' }));
  const formSal = $('salNome').form, btnSal = formSal.querySelector('button[type="submit"]');
  const salvarSalaoBase = window.salvarSalao;
  const endObrig = { salNumero: 'numero', salRua: 'rua', salBairro: 'bairro' };
  const avisoEdicao = el('p', { class: 'v2-alerta', id: 'v2SalAviso', hidden: '' });
  const cancelarSal = el('button', { type: 'button', class: 'btn btn-outline btn-block', id: 'v2SalCancelar', hidden: '', text: 'Cancelar edição', onclick: () => fimEdicaoParceiro() });
  formSal.prepend(avisoEdicao); btnSal.after(cancelarSal);
  // O uuid sobrevive a uma recarga do servidor (os ids locais são renumerados).
  const chaveDe = p => p._u || p.id;
  const parceiroEmEdicao = () => state.saloes.find(s => chaveDe(s) === parceiroEdit);
  function fimEdicaoParceiro() {
    Object.keys(endObrig).forEach(id => { $(id).required = true; });
    parceiroEdit = null; formSal.reset(); btnSal.textContent = '+ Salvar Parceiro';
    avisoEdicao.hidden = true; cancelarSal.hidden = true;
  }
  window.editarParceiro = id => {
    const p = state.saloes.find(s => s.id === id); if (!p) return;
    parceiroEdit = chaveDe(p);
    Object.entries({ salTipo: p.tipo_parceria || 'estabelecimento', salComissaoPct: n(p.comissao_pct), salRepasseFixo: n(p.repasse_fixo), salNome: p.nome, salCep: p.cep, salNumero: p.numero, salRua: p.rua, salBairro: p.bairro, salCidade: p.cidade, salComp: p.complemento })
      .forEach(([k, v]) => { $(k).value = v ?? ''; });
    btnSal.textContent = 'Salvar alterações';
    avisoEdicao.textContent = 'Editando: ' + p.nome; avisoEdicao.hidden = false; cancelarSal.hidden = false;
    // Parceiro antigo sem endereço: permite ajustar a regra sem obrigar o cadastro do endereço.
    Object.entries(endObrig).forEach(([campoId, k]) => { $(campoId).required = !!p[k]; });
    formSal.scrollIntoView({ block: 'start' });
  };
  window.salvarSalao = e => {
    e.preventDefault();
    const v = id => $(id).value.trim();
    const alvo = parceiroEdit == null ? null : parceiroEmEdicao();
    if (parceiroEdit != null && !alvo) { fimEdicaoParceiro(); showToast('Esse parceiro não existe mais.'); return; }
    const nome = v('salNome');
    if (!nome) { showToast('Informe o nome do parceiro.'); return; }
    if (state.saloes.some(s => s !== alvo && s.nome.trim().toLowerCase() === nome.toLowerCase())) { showToast('Já existe um parceiro com esse nome.'); return; }
    if (!alvo) { $('salNome').value = nome; return salvarSalaoBase(e); }
    // Fixa o vínculo por id antes de um possível novo nome.
    state.agendamentos.forEach(a => { if (a.tipo_local === 'salao' && a.parceiro_id == null && a.local_texto === alvo.nome) a.parceiro_id = alvo.id; });
    Object.assign(alvo, { tipo_parceria: v('salTipo'), comissao_pct: Math.min(100, Math.max(0, n(v('salComissaoPct')))), repasse_fixo: Math.max(0, n(v('salRepasseFixo'))),
      nome, cep: v('salCep'), numero: v('salNumero'), rua: v('salRua'), bairro: v('salBairro'), cidade: v('salCidade'), complemento: v('salComp') });
    alvo.endereco = !(alvo.rua || alvo.numero || alvo.bairro) ? '' : `${alvo.rua}, ${alvo.numero} - ${alvo.bairro}${alvo.cidade ? ', ' + alvo.cidade : ''}${alvo.complemento ? ' (' + alvo.complemento + ')' : ''}`;
    fimEdicaoParceiro();
    saveState();
    showToast('Parceiro atualizado. Atendimentos já registrados mantêm o repasse.');
  };
  // Sair da tela descarta a edição: um cadastro novo nunca sobrescreve o que estava aberto.
  const goViewBase = window.goView;
  window.goView = tela => { if (tela !== 'parceiros' && parceiroEdit != null) fimEdicaoParceiro(); return goViewBase(tela); };
  window.renderRelatorioParceiros = () => {
    const box = $('relParceiros'); if (!box) return;
    box.replaceChildren();
    state.saloes.forEach(p => {
      const ags = validos().filter(a => a.tipo_local === 'salao' && (a.parceiro_id != null ? a.parceiro_id === p.id : a.local_texto === p.nome));
      if (!ags.length) return;
      const soma = f => r2(ags.reduce((s, a) => s + f(a), 0));
      const antigos = soma(a => !a.repasse_tipo && !n(a.comissao) ? n(a.valor) * n(p.comissao_pct) / 100 + n(p.repasse_fixo) : 0);
      box.append(el('div', { class: 'v2-linha' }, el('strong', { text: p.nome }),
        el('div', { text: `${ags.length} atendimento(s) • Receita ${formatBRL(soma(a => n(a.valor)))} • Repasse registrado ${formatBRL(soma(a => n(a.comissao)))}` + (antigos ? ` • Antigos sem registro (estimativa): ${formatBRL(antigos)}` : '') })));
    });
    if (!box.childElementCount) box.textContent = 'Ainda não há atendimentos vinculados a parceiros.';
  };

  /* ---------- Retorno e histórico da cliente ---------- */
  const folha = el('div', { class: 'modal-backdrop', id: 'modalHistorico' },
    el('div', { class: 'modal-sheet', role: 'dialog', 'aria-modal': 'true' },
      el('div', { class: 'modal-header' }, el('h3', { id: 'histTitulo' }), el('button', { type: 'button', class: 'close-btn', text: '✕', 'aria-label': 'Fechar', onclick: () => folha.classList.remove('open') })),
      el('div', { id: 'histCorpo' })));
  document.body.append(folha);
  window.agendarRetorno = (id, emDias) => {
    const a = state.agendamentos.find(x => x.id === id); if (!a) return;
    folha.classList.remove('open');
    let data = somaDias(a.data, emDias);
    if (data < hoje()) data = somaDias(hoje(), emDias);
    window.abrirNovoAgendamentoData(data);
    $('agCliente').value = a.cliente_id; listarEnderecosCliente();
    if ([...$('agServico').options].some(o => o.value === a.servico)) { $('agServico').value = a.servico; recalcularAgendamento(); }
    $('agHora').value = horas(a)[0]; calcularHoraFim();
    $('agTipoLocal').value = a.tipo_local; toggleEnderecoDomicilio();
    if (a.parceiro_id != null && state.saloes.some(s => s.id === a.parceiro_id)) $('agSalao').value = a.parceiro_id;
    window.atualizarPreviaSinal();
    titulo.textContent = 'Retorno • ' + nomeCliente(a.cliente_id);
  };
  window.verHistorico = clienteId => {
    const h = historicoCliente(state, clienteId), corpo = $('histCorpo');
    $('histTitulo').textContent = nomeCliente(clienteId);
    corpo.replaceChildren(el('div', { class: 'v2-grade' }, ...[
      ['Visitas', h.visitas], ['Recebido', formatBRL(h.recebido)], ['A receber', formatBRL(h.pendente)],
      ['Última', br(h.ultimo)], ['Próxima', br(h.proximo)], ['Volta a cada', h.intervalo ? h.intervalo + ' dias' : '—']
    ].map(([k, v]) => el('div', { class: 'v2-kpi' }, el('small', { text: k }), el('strong', { text: String(v) })))));
    const ultimo = [...h.ags].reverse().find(a => !a.cancelado && a.data <= hoje());
    if (ultimo) corpo.append(el('p', { text: 'Agendar retorno em:' }), el('div', { class: 'v2-chips' },
      ...[15, 21, 30, 45].map(d => el('button', { type: 'button', class: 'btn btn-outline btn-sm', text: d + ' dias', onclick: () => window.agendarRetorno(ultimo.id, d) }))));
    [...h.ags].reverse().forEach(a => corpo.append(el('div', { class: 'v2-linha' },
      el('strong', { text: `${br(a.data)} ${horas(a)[0]} · ${a.servico}` }),
      el('div', { text: `${formatBRL(a.valor)} · ${window.paymentState(a)}` }))));
    if (!h.ags.length) corpo.append(el('p', { text: 'Sem atendimentos registrados.' }));
    folha.classList.add('open');
  };

  const cartaoBase = window.renderApptCard;
  window.renderApptCard = a => {
    const botoes = (a.status !== 'solicitado' && !a.cancelado ? `<button type="button" class="btn btn-navy btn-sm" onclick="editarAgendamento(${a.id})">✏️ Editar</button>` : '')
      + (a.status !== 'solicitado' && !a.cancelado && a.data <= hoje() ? `<button type="button" class="btn btn-outline btn-sm" onclick="agendarRetorno(${a.id},30)">↻ Retorno</button>` : '')
      + `<button type="button" class="btn btn-outline btn-sm" onclick="verHistorico(${Number(a.cliente_id)})">Histórico</button>`;
    return cartaoBase(a).replace('<div class="appt-actions">', '<div class="appt-actions">' + botoes);
  };

  /* ---------- Agenda mobile: faixa de 7 dias ---------- */
  const faixa = el('div', { id: 'v2Faixa', 'aria-label': 'Próximos dias' });
  const resumoDia = el('div', { id: 'v2Resumo', 'aria-live': 'polite' });
  $('agendaCalendarBox').prepend(faixa, resumoDia);
  function renderFaixa() {
    faixa.replaceChildren(...Array.from({ length: 14 }, (_, i) => {
      const d = somaDias(hoje(), i), qtd = validos().filter(a => a.data === d).length;
      const [a, m, dia] = d.split('-').map(Number);
      return el('button', { type: 'button', class: 'v2-dia' + (d === selectedDate ? ' on' : ''), 'aria-pressed': String(d === selectedDate), 'aria-label': `${br(d)}, ${qtd} atendimento(s)`, onclick: () => { selectCalDay(d); renderFaixa(); } },
        el('small', { text: i === 0 ? 'Hoje' : ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'][new Date(a, m - 1, dia).getDay()] }),
        el('b', { text: String(dia) }), el('small', { text: qtd ? '●'.repeat(Math.min(qtd, 3)) : '·' }));
    }));
    const doDia = validos().filter(a => a.data === selectedDate);
    const livres = horariosLivres(state, selectedDate);
    resumoDia.textContent = `${br(selectedDate)} · ${doDia.length} atendimento(s) · ${formatBRL(doDia.reduce((s, a) => s + n(a.valor), 0))} · Livre: ${livres.slice(0, 3).join(', ') || 'nada'}`;
  }
  const selBase = window.selectCalDay;
  window.selectCalDay = d => { selBase(d); renderFaixa(); };

  /* ---------- Financeiro por período ---------- */
  const fin = el('div', { class: 'card', id: 'v2Financeiro' });
  fin.innerHTML = `<h3>Financeiro por período</h3>
    <div class="form-group"><label for="v2Periodo">Período</label><select id="v2Periodo"><option value="mes">Este mês</option><option value="anterior">Mês passado</option><option value="7d">Últimos 7 dias</option><option value="ano">Este ano</option><option value="livre">Escolher datas</option><option value="fechamento">Fechar um mês</option></select></div>
    <div class="form-group" id="v2MesBox" hidden><label for="v2Mes">Mês do fechamento</label><input type="month" id="v2Mes"></div>
    <div class="form-row" id="v2Datas" hidden><div class="form-group"><label for="v2De">De</label><input type="date" id="v2De"></div><div class="form-group"><label for="v2Ate">Até</label><input type="date" id="v2Ate"></div></div>
    <div id="v2Linhas" aria-live="polite"></div>
    <small>Pela data do atendimento. Custos do atendimento contam depois que ele acontece ou recebe pagamento. Gasto vinculado a um atendimento substitui o custo digitado nele. Compra para estoque entra no saldo de caixa, não no líquido. Não desconta impostos.</small>
    <details id="v2Det"><summary>Detalhamento dos gastos</summary><div id="v2DetCorpo"></div></details>
    <button type="button" class="btn btn-outline btn-block" id="v2Csv">Exportar fechamento (CSV)</button>`;
  document.querySelector('#view-relatorios .section-head').after(fin);
  function intervalo() {
    const chave = $('v2Periodo').value;
    $('v2Datas').hidden = chave !== 'livre';
    $('v2MesBox').hidden = chave !== 'fechamento';
    let [de, ate] = periodo(chave === 'fechamento' ? 'mes' : chave);
    if (chave === 'livre') { de = $('v2De').value || de; ate = $('v2Ate').value || ate; }
    if (chave === 'fechamento') {
      if (!$('v2Mes').value) $('v2Mes').value = de.slice(0, 7);
      const [a, m] = $('v2Mes').value.split('-').map(Number);
      [de, ate] = periodo('mes', new Date(a, m - 1, 1));
    }
    return [de, ate];
  }
  const linhas = r => [
    ['Recebido', r.recebido], ['Pendente', r.pendente], ['(−) Despesas', r.despesas], ['(−) Insumos consumidos', r.insumos],
    ['(−) Transporte', r.transporte], ['(−) Repasses', r.repasses], ['(=) Líquido', r.liquido],
    ['Compras para estoque', r.estoque], ['Saldo de caixa', r.caixa]
  ];
  const item = (k, v) => el('div', { class: 'list-item' }, el('span', { text: k }), el('strong', { text: formatBRL(v) }));
  function renderFinanceiro() {
    const [de, ate] = intervalo(), box = $('v2Linhas'), det = $('v2DetCorpo');
    det.replaceChildren();
    if (de > ate) { box.textContent = 'A data inicial precisa ser anterior à final.'; return; }
    const r = financeiro(state, de, ate), d = detalhar(state, de, ate);
    box.replaceChildren(...linhas(r).map(([k, v]) => item(k, v)),
      el('small', { text: `${br(de)} a ${br(ate)} · ${r.atendimentos} atendimento(s)${r.cortesias ? ' · ' + r.cortesias + ' cortesia(s)' : ''}` }),
      ...(r.estoque > 0 && r.insumos === 0 ? [el('small', { class: 'v2-alerta', text: ' Há compra para estoque e nenhum consumo informado: preencha os insumos nos atendimentos para o líquido ficar correto.' })] : []));
    const bloco = (titulo, obj) => Object.keys(obj).length ? [el('h4', { text: titulo }), ...Object.entries(obj).map(([k, v]) => item(k, v))] : [];
    det.append(...bloco('Por categoria', d.porCategoria), ...bloco('Por pagamento', d.porPagamento),
      ...(d.itens.length ? [el('h4', { text: 'Lançamentos' }), ...d.itens.map(x => item(`${br(x.data)} · ${x.descricao}${x.tipo === 'estoque' ? ' (estoque)' : ''}`, x.valor))] : [el('small', { text: 'Nenhum gasto lançado no período.' })]));
  }
  function csvFechamento(st, ini, fim) {
    const num = v => Number(v).toFixed(2).replace('.', ',');
    const d = detalhar(st, ini, fim);
    const rows = [['Fechamento', br(ini), br(fim)], ...linhas(financeiro(st, ini, fim)).map(([k, v]) => [k, num(v)]), [],
      ['Data', 'Descrição', 'Categoria', 'Tipo', 'Pagamento', 'Valor'],
      ...d.itens.map(x => [br(x.data), x.descricao, x.categoria, x.tipo === 'estoque' ? 'Estoque' : 'Gasto', FORMAS[x.forma_pagamento] || '', num(x.valor)])];
    // Aspas e neutralização de fórmulas, como no export já existente.
    return '\uFEFF' + rows.map(l => l.map(v => { const t = String(v ?? ''); return '"' + (/^\s*[=+@-]/.test(t) && !/^-\d+(,\d+)?$/.test(t) ? "'" + t : t).replace(/"/g, '""') + '"'; }).join(';')).join('\n');
  }
  $('v2Csv').addEventListener('click', () => {
    const [de, ate] = intervalo();
    const link = el('a', { download: `fechamento_${de}_${ate}.csv` });
    link.href = URL.createObjectURL(new Blob([csvFechamento(state, de, ate)], { type: 'text/csv;charset=utf-8;' }));
    link.click();
  });
  ['v2Periodo', 'v2De', 'v2Ate', 'v2Mes'].forEach(id => $(id).addEventListener('change', renderFinanceiro));

  /* ---------- Compras e custos ---------- */
  const formDesp = $('despDesc').form, btnDesp = formDesp.querySelector('button[type="submit"]');
  const campo = (rotulo, id, ...opcoes) => el('div', { class: 'form-group' }, el('label', { for: id, text: rotulo }),
    el('select', { id }, ...opcoes.map(([v, t]) => el('option', { value: v, text: t }))));
  btnDesp.before(
    campo('Este gasto é', 'despTipo', ['despesa', 'Gasto / uso imediato'], ['estoque', 'Compra para estoque']),
    campo('Forma de pagamento', 'despForma', ...Object.entries(FORMAS)),
    campo('Vincular a um atendimento (opcional)', 'despAg', ['', 'Nenhum']));
  let despEdit = null;
  function opcoesAtendimento(atual) {
    const sel = $('despAg');
    const lista = state.agendamentos.filter(a => !a.cancelado && a.status !== 'solicitado').sort((a, b) => b.data.localeCompare(a.data));
    const recentes = lista.slice(0, 80);
    const vinculado = lista.find(a => a.id === atual);
    if (vinculado && !recentes.includes(vinculado)) recentes.push(vinculado);
    sel.replaceChildren(new Option('Nenhum', ''), ...recentes.map(a => new Option(`${br(a.data)} · ${(state.clientes.find(c => c.id === a.cliente_id) || {}).nome || 'Cliente'} · ${a.servico}`, a.id)));
    sel.value = vinculado ? vinculado.id : '';
  }
  function travaVinculo() { const est = $('despTipo').value === 'estoque'; $('despAg').disabled = est; if (est) $('despAg').value = ''; }
  $('despTipo').addEventListener('change', travaVinculo);
  function prepararGasto(d) {
    despEdit = d ? d.id : null;
    formDesp.reset();
    opcoesAtendimento(d ? d.agendamento_id : null);
    if (d) {
      if (![...$('despCat').options].some(o => o.value === d.categoria)) $('despCat').add(new Option(d.categoria, d.categoria));
      $('despDesc').value = d.descricao; $('despCat').value = d.categoria; $('despValor').value = d.valor; $('despData').value = d.data;
      $('despTipo').value = d.tipo || 'despesa'; $('despForma').value = d.forma_pagamento || 'outro';
    } else $('despData').value = hoje();
    travaVinculo();
    btnDesp.textContent = d ? 'Salvar alterações' : 'Salvar Despesa';
  }
  const openModalBase = window.openModal;
  window.openModal = id => { if (id === 'modalDespesa') prepararGasto(null); return openModalBase(id); };
  window.editarDespesa = id => { const d = state.despesas.find(x => x.id === id); if (!d) return; openModalBase('modalDespesa'); prepararGasto(d); };
  window.excluirDespesa = id => {
    const i = state.despesas.findIndex(x => x.id === id); if (i < 0) return;
    if (!confirm(`Excluir o gasto "${state.despesas[i].descricao}" de ${formatBRL(state.despesas[i].valor)}?`)) return;
    state.despesas.splice(i, 1); saveState(); showToast('Gasto excluído.');
  };
  window.salvarDespesa = e => {
    e.preventDefault();
    const valor = r2($('despValor').value), tipo = $('despTipo').value;
    if (!(valor >= 0) || $('despValor').value === '') { showToast('Informe um valor igual ou maior que zero.'); return; }
    const d = { descricao: $('despDesc').value.trim(), categoria: $('despCat').value, valor, data: $('despData').value,
      tipo, forma_pagamento: $('despForma').value, agendamento_id: tipo === 'estoque' || !$('despAg').value ? null : Number($('despAg').value) };
    if (!d.descricao || !d.data) return;
    const atual = state.despesas.find(x => x.id === despEdit);
    if (atual) Object.assign(atual, d); else state.despesas.push({ id: Date.now(), ...d });
    despEdit = null; formDesp.reset(); closeModal('modalDespesa'); saveState(); showToast('Gasto salvo!');
  };
  window.renderDespesas = () => {
    $('despesasList').replaceChildren(...[...state.despesas].sort((a, b) => String(b.data).localeCompare(a.data)).map(d => {
      const a = state.agendamentos.find(x => x.id === d.agendamento_id);
      const info = [br(d.data), d.categoria, FORMAS[d.forma_pagamento], d.tipo === 'estoque' ? 'estoque' : null, a ? 'atendimento de ' + br(a.data) : null].filter(Boolean).join(' • ');
      return el('div', { class: 'list-item' },
        el('div', {}, el('strong', { text: d.descricao }), el('div', { class: 'v2-info', text: info })),
        el('div', {}, el('strong', { text: '- ' + formatBRL(d.valor) }),
          el('button', { type: 'button', class: 'btn btn-outline btn-sm', text: 'Editar', onclick: () => window.editarDespesa(d.id) }),
          el('button', { type: 'button', class: 'btn btn-danger-soft btn-sm', text: '✕', 'aria-label': 'Excluir ' + d.descricao, onclick: () => window.excluirDespesa(d.id) })));
    }));
  };
  // Os cartões "Sobrou pra você" passam a seguir a mesma regra do fechamento.
  const kpisBase = window.renderKPIs;
  window.renderKPIs = () => {
    kpisBase();
    const r = financeiro(state, ...periodo('mes'));
    const por = (id, v) => { if ($(id)) $(id).textContent = formatBRL(v); };
    por('kpiLucro', r.liquido); por('relLucro', r.liquido); por('relDespesas', r.despesas + r.insumos + r.transporte + r.repasses);
  };

  const catDesp = $('despCat');
  ['Aluguel / espaço', 'Equipamentos', 'Divulgação', 'Taxas e impostos', 'Outras despesas'].forEach(c => catDesp.add(new Option(c, c)));

  /* ---------- Ruby: conversa local por intenções ---------- */
  const semAcento = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const AJUDA = 'Posso responder sobre: quanto entrou ou sobrou (hoje, semana, mês, mês passado, ano), quem está devendo, agenda de hoje ou amanhã, horários livres, quem chamar para retorno, serviço mais feito, despesas, repasses e o histórico de uma cliente (diga o nome).';
  function rubyResponder(st, pergunta, ref = new Date()) {
    const q = semAcento(pergunta).trim(), h = iso(ref);
    const tem = re => re.test(q);
    const ok = st.agendamentos.filter(a => !a.cancelado && a.status !== 'solicitado');
    const nome = id => st.clientes.find(c => c.id === id)?.nome || 'Cliente';
    const data = tem(/\bamanha\b/) ? somaDias(h, 1) : h;
    if (!q) return AJUDA;
    // Cliente citada pelo nome completo ou pelo primeiro nome (palavra inteira).
    const palavras = ' ' + q.replace(/[^a-z0-9]+/g, ' ') + ' ';
    const limpa = c => semAcento(c.nome).replace(/[^a-z0-9]+/g, ' ').trim();
    let achadas = st.clientes.filter(c => limpa(c) && palavras.includes(' ' + limpa(c) + ' '));
    if (!achadas.length) achadas = st.clientes.filter(c => { const p = limpa(c).split(' ')[0]; return p.length >= 3 && palavras.includes(' ' + p + ' '); });
    if (achadas.length > 1) return 'Encontrei mais de uma: ' + achadas.slice(0, 5).map(c => c.nome).join(', ') + '. Diga o nome completo.';
    if (achadas.length === 1) {
      const c = achadas[0], x = historicoCliente(st, c.id, h);
      return `${c.nome}: ${x.visitas} visita(s), ${formatBRL(x.recebido)} recebidos, ${formatBRL(x.pendente)} a receber. Última: ${br(x.ultimo)}. Próxima: ${br(x.proximo)}.`;
    }
    if (tem(/devendo|deve\b|devem|pendente|a receber|falta receber|cobrar/)) {
      const l = ok.filter(a => getBalance(a) >= 0.01).sort(ordem);
      if (!l.length) return 'Ninguém está devendo. Tudo em dia!';
      return `Falta receber ${formatBRL(l.reduce((s, a) => s + getBalance(a), 0))} em ${l.length} atendimento(s):\n` + l.slice(0, 5).map(a => `• ${nome(a.cliente_id)} — ${formatBRL(getBalance(a))} (${br(a.data)})`).join('\n');
    }
    if (tem(/livre|vaga|encaix|disponivel/)) { const l = horariosLivres(st, data); return l.length ? `Livre em ${br(data)}: ${l.join(', ')}.` : `Sem horário livre em ${br(data)}.`; }
    if (tem(/retorno|retornar|sumid|nao volt|reativ|chamar/)) {
      const l = st.clientes.map(c => ({ c, x: historicoCliente(st, c.id, h) })).filter(i => i.x.ultimo && !i.x.proximo && dias(i.x.ultimo, h) >= Math.max(30, i.x.intervalo)).sort((a, b) => a.x.ultimo.localeCompare(b.x.ultimo));
      return l.length ? 'Vale chamar:\n' + l.slice(0, 5).map(i => `• ${i.c.nome} — há ${dias(i.x.ultimo, h)} dias`).join('\n') : 'Nenhuma cliente atrasada para retorno agora.';
    }
    if (tem(/servico|mais feito|mais vend|mais pedid/)) {
      const m = new Map(); ok.filter(a => a.data <= h).forEach(a => { const s = String(a.servico).replace(/\s*\(\d+min\)$/, ''); m.set(s, (m.get(s) || 0) + 1); });
      return m.size ? 'Mais feitos:\n' + [...m].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([s, k]) => `• ${s} — ${k}x`).join('\n') : 'Ainda não há atendimentos realizados.';
    }
    const chave = tem(/mes passado|ultimo mes/) ? 'anterior' : tem(/\bano\b/) ? 'ano' : tem(/semana/) ? 'semana' : tem(/\bhoje\b/) ? 'hoje' : 'mes';
    const rotulo = { anterior: 'no mês passado', ano: 'neste ano', semana: 'nesta semana', hoje: 'hoje', mes: 'neste mês' }[chave];
    if (tem(/lucro|sobrou|liquido|recebi|ganhei|entrou|faturei|faturamento|despesa|gast|insumo|transporte|desloca|repasse|comiss|financeiro|resumo|quanto/)) {
      const [de, ate] = periodo(chave, ref), r = financeiro(st, de, ate, h);
      if (tem(/repasse|comiss/)) return `Repasses ${rotulo}: ${formatBRL(r.repasses)}.`;
      if (tem(/insumo/)) return `Insumos ${rotulo}: ${formatBRL(r.insumos)}.`;
      if (tem(/transporte|desloca/)) return `Transporte ${rotulo}: ${formatBRL(r.transporte)}.`;
      return `${rotulo[0].toUpperCase() + rotulo.slice(1)}: recebido ${formatBRL(r.recebido)}, pendente ${formatBRL(r.pendente)}, custos ${formatBRL(r.despesas + r.insumos + r.transporte + r.repasses)}, líquido ${formatBRL(r.liquido)} (sem impostos).`;
    }
    if (tem(/agenda|hoje|amanha|atendimento|horario/)) {
      const l = ok.filter(a => a.data === data).sort(ordem);
      return l.length ? `${br(data)}:\n` + l.map(a => `• ${horas(a)[0]} ${nome(a.cliente_id)} — ${a.servico}`).join('\n') : `Nada marcado em ${br(data)}.`;
    }
    return (tem(/\b(oi|ola|bom dia|boa tarde|boa noite|ajuda)\b/) ? 'Oi! ' : 'Não entendi essa. ') + AJUDA;
  }
  /* Um único chat flutuante: abre sobre a tela atual, sem navegar nem fechar formulários.
     A conversa fica só na memória desta aba e é apagada ao sair ou trocar de conta. */
  let conversa = null, chat = null;
  const contaAtual = () => typeof user === 'undefined' ? 'demo' : user?.id || null;
  const fabBase = $('rubyFab');
  if (fabBase) {
    const fab = fabBase.cloneNode(true); // a cópia não leva o clique antigo, que navegava para Relatórios
    fabBase.replaceWith(fab);
    fab.title = 'Conversar com a Ruby';
    fab.setAttribute('aria-controls', 'v2Chat'); fab.setAttribute('aria-haspopup', 'dialog');
    conversa = el('div', { id: 'v2Conversa', role: 'log', 'aria-live': 'polite', 'aria-label': 'Conversa com a Ruby' });
    const campo = el('input', { id: 'v2Pergunta', type: 'text', maxlength: '160', placeholder: 'Pergunte à Ruby…', 'aria-label': 'Pergunte à Ruby', autocomplete: 'off', enterkeyhint: 'send' });
    const perguntar = t => {
      if (!t.trim() || !contaAtual()) return;
      conversa.append(el('div', { class: 'v2-eu', text: t }), el('div', { class: 'v2-ruby', text: rubyResponder(state, t) }));
      while (conversa.childElementCount > 40) conversa.firstElementChild.remove();
      conversa.lastElementChild.previousElementSibling.scrollIntoView({ block: 'nearest' });
      conversa.scrollTop = conversa.scrollHeight;
    };
    const minimizar = el('button', { type: 'button', class: 'close-btn', id: 'v2ChatMin', text: '—' });
    const fechar = el('button', { type: 'button', class: 'close-btn', id: 'v2ChatFechar', text: '✕', 'aria-label': 'Fechar o chat' });
    const titulo = el('strong', { text: 'Ruby' });
    const avatar = fab.querySelector('svg').cloneNode(true);
    avatar.setAttribute('width', '34'); avatar.setAttribute('height', '34');
    const topo = el('div', { class: 'v2-chat-topo' }, avatar, titulo, minimizar, fechar);
    chat = el('section', { id: 'v2Chat', role: 'dialog', 'aria-label': 'Chat com a Ruby', hidden: '' }, topo,
      el('div', { class: 'v2-chat-corpo' }, conversa,
        el('div', { class: 'v2-chips' }, ...['Quem está devendo?', 'Agenda de amanhã', 'Horários livres hoje', 'Quanto sobrou no mês?', 'Quem chamar para retorno?']
          .map(t => el('button', { type: 'button', class: 'btn btn-outline btn-sm', text: t, onclick: () => perguntar(t) }))),
        el('form', { onsubmit: e => { e.preventDefault(); perguntar(campo.value); campo.value = ''; campo.focus(); } }, campo, el('button', { type: 'submit', class: 'btn btn-green btn-sm', text: 'Enviar' })),
        el('small', { text: 'Respostas calculadas neste aparelho com os dados da sua conta. Nada é enviado para fora.' })));
    document.body.append(chat);
    let voltarPara = null;
    const estado = novo => { // 'aberto' | 'minimizado' | 'fechado'
      const antes = chat.hidden ? 'fechado' : chat.classList.contains('min') ? 'minimizado' : 'aberto';
      if (antes === 'fechado' && novo === 'aberto') voltarPara = document.activeElement;
      chat.hidden = novo === 'fechado';
      chat.classList.toggle('min', novo === 'minimizado');
      fab.setAttribute('aria-expanded', String(novo === 'aberto'));
      fab.setAttribute('aria-label', novo === 'aberto' ? 'Fechar o chat da Ruby' : 'Abrir o chat da Ruby');
      minimizar.textContent = novo === 'minimizado' ? '▴' : '—';
      minimizar.setAttribute('aria-label', novo === 'minimizado' ? 'Restaurar o chat' : 'Minimizar o chat');
      if (novo === 'aberto') { campo.focus({ preventScroll: true }); conversa.scrollTop = conversa.scrollHeight; }
      else if (novo === 'fechado' && antes !== 'fechado') (voltarPara?.isConnected && voltarPara !== document.body ? voltarPara : fab).focus({ preventScroll: true });
      else if (novo === 'minimizado') minimizar.focus({ preventScroll: true });
    };
    fab.onclick = () => estado(chat.hidden || chat.classList.contains('min') ? 'aberto' : 'fechado');
    minimizar.onclick = () => estado(chat.classList.contains('min') ? 'aberto' : 'minimizado');
    titulo.onclick = avatar.onclick = () => { if (chat.classList.contains('min')) estado('aberto'); };
    fechar.onclick = () => estado('fechado');
    chat.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); estado('fechado'); } });
    estado('fechado');
    chat.limpar = () => { conversa.replaceChildren(); campo.value = ''; estado('fechado'); };
  }
  // Sem conta conectada (tela de login) não há chat.
  function mostrarRuby() { const fab = $('rubyFab'); if (fab) fab.style.display = contaAtual() ? 'flex' : 'none'; }
  mostrarRuby();

  document.head.append(el('style', { text: `
    #v2Faixa{display:flex;gap:8px;overflow-x:auto;padding:2px 0 8px;scroll-snap-type:x proximity}
    .v2-dia{flex:0 0 52px;min-height:64px;display:grid;justify-items:center;align-content:center;border:1px solid var(--border);border-radius:14px;background:var(--card);color:var(--navy);cursor:pointer;scroll-snap-align:start}
    .v2-dia b{font-size:18px}.v2-dia small{font-size:10px;color:var(--muted)}
    .v2-dia.on{background:var(--navy);color:#fff;border-color:var(--navy)}.v2-dia.on small{color:#4ADE80}
    #v2Resumo{font-size:12px;color:var(--muted);margin:0 0 10px}
    #explodedDayList .card,#agendaList .card{border-left:4px solid var(--blue)}
    .appt-actions{flex-wrap:wrap}.appt-actions .btn{min-height:36px}.appt-footer{flex-wrap:wrap;gap:8px}
    .v2-chips{display:flex;gap:6px;flex-wrap:wrap;margin:8px 0}
    .v2-grade{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:12px}
    .v2-kpi{border:1px solid var(--border);border-radius:10px;padding:8px;text-align:center;display:grid}.v2-kpi small{color:var(--muted)}
    .v2-linha{padding:8px 0;border-bottom:1px solid var(--border);overflow-wrap:anywhere}
    #v2Chat{position:fixed;z-index:80;left:8px;right:8px;bottom:calc(150px + env(safe-area-inset-bottom,0px));height:min(520px,calc(100dvh - 170px));display:flex;flex-direction:column;background:var(--card);border:1px solid var(--border);border-radius:18px;box-shadow:0 12px 40px rgba(15,23,42,.35);overflow:hidden}
    #v2Chat[hidden]{display:none}#v2Chat.min{height:auto}#v2Chat.min .v2-chat-corpo{display:none}
    .v2-chat-topo{display:flex;align-items:center;gap:8px;padding:8px 10px;background:var(--navy);color:#fff;line-height:1}.v2-chat-topo strong{flex:1;cursor:pointer}
    .v2-chat-corpo{flex:1;min-height:0;display:flex;flex-direction:column;padding:8px 10px}
    #v2Conversa{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;display:flex;flex-direction:column;gap:6px}
    #v2Conversa:empty::before{content:'Oi! Pergunte sobre agenda, pagamentos ou quanto sobrou.';color:var(--muted);font-size:13px}
    .v2-chat-corpo .v2-chips{flex-wrap:nowrap;overflow-x:auto;flex:none}.v2-chat-corpo .v2-chips .btn{flex:none}
    .v2-eu,.v2-ruby{padding:8px 10px;border-radius:12px;font-size:13px;white-space:pre-line;max-width:92%;overflow-wrap:anywhere}
    .v2-eu{align-self:flex-end;background:var(--blue-soft)}.v2-ruby{align-self:flex-start;background:var(--green-soft)}
    #v2Chat form{display:flex;gap:6px;margin-bottom:6px;flex:none}#v2Pergunta{flex:1;min-width:0;font-size:16px;padding:8px 10px;border:1px solid var(--border);border-radius:10px}
    @media (min-width:1024px){#v2Chat{left:auto;right:28px;width:380px;bottom:96px;height:min(540px,calc(100dvh - 120px))}}
    /* Com formulário aberto o mascote sobe para o canto de cima, sem cobrir campos nem o botão Salvar. */
    body:has(.modal-backdrop.open) #rubyFab{z-index:80!important;top:8px!important;bottom:auto!important;right:8px!important;width:46px!important;height:46px!important}
    body:has(.modal-backdrop.open) #rubyFab svg{width:40px;height:40px}
  ` }));

  /* ---------- Integração com o ciclo de renderização ---------- */
  let donoDados = null;
  const tudoBase = window.renderAll;
  window.renderAll = () => {
    tudoBase();
    // Troca de conta/saída: apaga conversa e histórico abertos.
    const dono = typeof user === 'undefined' ? 'demo' : user?.id || null;
    if (dono !== donoDados) { donoDados = dono; chat?.limpar(); folha.classList.remove('open'); $('histCorpo').replaceChildren(); editId = null; parceiroEdit = null; }
    document.querySelectorAll('#saloesList .list-item').forEach((item, i) => {
      const p = state.saloes[i]; if (!p) return;
      item.lastElementChild.prepend(el('button', { type: 'button', class: 'btn btn-outline btn-sm', text: 'Editar', onclick: () => window.editarParceiro(p.id) }));
      const regra = [n(p.comissao_pct) > 0 ? n(p.comissao_pct).toLocaleString('pt-BR') + '%' : null, n(p.repasse_fixo) > 0 ? formatBRL(p.repasse_fixo) + ' fixo' : null].filter(Boolean).join(' + ');
      item.firstElementChild.append(el('div', { class: 'v2-info', text: 'Repasse: ' + (regra || 'nenhum') }));
    });
    document.querySelectorAll('#clientesList .list-item').forEach((item, i) => {
      const c = state.clientes[i]; if (!c) return;
      item.lastElementChild.append(el('button', { type: 'button', class: 'btn btn-outline btn-sm', text: 'Histórico', onclick: () => window.verHistorico(c.id) }));
    });
    mostrarRuby();
    renderFaixa();
    renderFinanceiro();
  };

  window.WRV2 = { calcRepasse, regraParceiro, regraDoAtendimento, financeiro, detalhar, csvFechamento, periodo, historicoCliente, horariosLivres, rubyResponder };
  window.renderAll();
})();
