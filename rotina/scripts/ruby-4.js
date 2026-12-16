/* WR Rotina+ — Ruby • Consultora IA. Sem chaves: a IA é chamada só pela Edge Function ruby-insights. */
(() => {
  const AVATAR = `<svg viewBox="0 0 96 96" width="64" height="64" role="img" aria-label="Ruby, cocker spaniel de cara branca e orelhas pretas">
<circle cx="48" cy="48" r="47" fill="#FFFFFF" stroke="#2563EB" stroke-opacity=".18" stroke-width="2"/>
<path d="M30 73q18 12 36 0l2 8q-20 13-40 0z" fill="#16A34A"/>
<path d="M48 14c19 0 27 14 27 31 0 20-12 35-27 35S21 65 21 45c0-17 8-31 27-31z" fill="#FFFFFF" stroke="#0F172A" stroke-width="2.2"/>
<path d="M31 21C17 19 10 32 10 49c0 8-3 14-1 21 2 8 9 11 16 9 8-2 10-10 9-19-1-12-4-22 2-32 2-4 0-6-5-7z" fill="#0F172A"/>
<path d="M65 21c14-2 21 11 21 28 0 8 3 14 1 21-2 8-9 11-16 9-8-2-10-10-9-19 1-12 4-22-2-32-2-4 0-6 5-7z" fill="#0F172A"/>
<circle cx="39" cy="42" r="4" fill="#0F172A"/><circle cx="57" cy="42" r="4" fill="#0F172A"/>
<circle cx="40.4" cy="40.6" r="1.3" fill="#FFFFFF"/><circle cx="58.4" cy="40.6" r="1.3" fill="#FFFFFF"/>
<path d="M40 55q8-6 16 0 0 7-8 9-8-2-8-9z" fill="#0F172A"/>
<path d="M48 64v4m-9-1q5 6 9 1 4 5 9-1" fill="none" stroke="#0F172A" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
<circle cx="48" cy="84" r="7" fill="#2563EB" stroke="#FFFFFF" stroke-width="2"/>
<path d="m44.8 84 2.3 2.4 4.3-4.6" fill="none" stroke="#FFFFFF" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

  // Métricas agregadas dos últimos 30 dias. Nenhum dado de cliente sai daqui (só contagens).
  function rubyMetricas(st, agora = new Date()) {
    const iso = d => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
    const hoje = iso(agora), ini = iso(new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() - 29));
    const na = d => d >= ini && d <= hoje, n = v => Number(v) || 0, r2 = v => Math.round(v * 100) / 100;
    const min = h => { const [a, b] = String(h || '').trim().split(':').map(Number); return a * 60 + (b || 0); };
    const pago = a => Math.min(n(a.valor), Math.max(0, a.recebido != null ? n(a.recebido) : a.status === 'pago' ? n(a.valor) : 0));
    const todos = (st.agendamentos || []).filter(a => a.status !== 'solicitado');
    const periodo = todos.filter(a => na(a.data)), ativos = periodo.filter(a => !a.cancelado);
    const soma = (l, f) => r2(l.reduce((s, x) => s + f(x), 0));
    const recebido = soma(periodo, pago);
    const despesas = r2(soma((st.despesas || []).filter(d => na(d.data)), d => n(d.valor))
      + soma(ativos.filter(a => a.data <= hoje || pago(a) > 0), a => n(a.deslocamento) + n(a.insumos) + n(a.comissao)));
    // Só nomes do catálogo entram no ranking; texto livre vira "Outros".
    const catalogo = (st.catalogo || []).filter(i => i.tipo === 'servico').map(i => i.nome).sort((a, b) => b.length - a.length);
    const cont = new Map();
    ativos.forEach(a => {
      const nome = catalogo.find(c => String(a.servico || '').startsWith(c)) || 'Outros';
      cont.set(nome, (cont.get(nome) || 0) + 1);
    });
    const local = t => ativos.filter(a => a.tipo_local === t);
    const porCliente = new Map();
    todos.filter(a => !a.cancelado).forEach(a => {
      const c = porCliente.get(a.cliente_id) || { passados: 0, ultimo: '', futuro: false, noPeriodo: false };
      if (a.data <= hoje) { c.passados++; if (a.data > c.ultimo) c.ultimo = a.data; } else c.futuro = true;
      if (a.data >= ini) c.noPeriodo = true;
      porCliente.set(a.cliente_id, c);
    });
    const cs = [...porCliente.values()];
    const expediente = Math.max(0, min(st.perfil?.hora_fim || '19:00') - min(st.perfil?.hora_inicio || '08:00'));
    const ocupados = ativos.reduce((s, a) => { const [i, f] = String(a.hora || '').split('-'); return s + (Math.max(0, min(f) - min(i)) || 0); }, 0);
    return {
      periodo_dias: 30,
      faturamento_recebido: recebido,
      valor_a_receber: soma(ativos, a => Math.max(0, n(a.valor) - pago(a))),
      despesas, lucro_liquido: r2(recebido - despesas),
      margem_pct: recebido ? r2((recebido - despesas) / recebido * 100) : 0,
      atendimentos: ativos.length,
      ticket_medio: ativos.length ? r2(soma(ativos, a => n(a.valor)) / ativos.length) : 0,
      top_servicos: [...cont].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([nome, quantidade]) => ({ nome, quantidade })),
      deslocamento_domicilio: soma(local('domicilio'), a => n(a.deslocamento)),
      receita_domicilio: soma(local('domicilio'), a => n(a.valor)),
      deslocamento_parceiros: soma(local('salao'), a => n(a.deslocamento)),
      receita_parceiros: soma(local('salao'), a => n(a.valor)),
      clientes_ativos: cs.filter(c => c.noPeriodo).length,
      recorrentes_sem_agenda_30d: cs.filter(c => c.passados >= 2 && !c.futuro && c.ultimo < ini).length,
      ocupacao_agenda_pct: expediente ? Math.min(100, r2(ocupados / (expediente * 30) * 100)) : 0,
    };
  }
  window.rubyMetricas = rubyMetricas;

  const view = document.getElementById('view-relatorios');
  if (!view) return;
  const demo = document.currentScript.dataset.modo === 'demo';
  const card = document.createElement('div');
  card.className = 'card'; card.id = 'rubyCard';
  card.innerHTML = `<div style="display:flex;gap:12px;align-items:center">
  <div style="flex:none;line-height:0">${AVATAR}</div>
  <div><h3 style="font-size:15px;color:#0F172A">Dicas da Ruby • Insights da Semana</h3>
  <div style="font-size:12px;color:#2563EB;font-weight:600">Ruby • Consultora IA do WR Rotina+</div>
  <div data-r="data" style="font-size:11px;color:#64748B"></div></div></div>
<div data-r="texto" aria-live="polite" style="font-size:13px;line-height:1.55;white-space:pre-line;margin-top:12px;color:#0F172A"></div>
<button data-r="btn" type="button" class="btn btn-block" style="background:#16A34A;color:#FFFFFF;margin-top:12px">Pedir dicas da semana</button>
<small data-r="nota" style="display:block;margin-top:8px;color:#64748B"></small>`;
  view.querySelector('.section-head').after(card);
  const el = k => card.querySelector(`[data-r="${k}"]`);
  const convite = 'Oi! Eu sou a Ruby. Posso farejar os números dos seus últimos 30 dias e te trazer 3 ideias para a semana.';
  function mostrar(texto, quando) {
    el('texto').textContent = texto;
    el('data').textContent = quando ? 'Análise de ' + new Date(quando).toLocaleDateString('pt-BR') : '';
    el('btn').style.display = quando ? 'none' : '';
  }

  if (demo) {
    mostrar('Sua semana tem movimento e um ticket saudável, mas ainda há dinheiro parado em atendimentos a receber.\n\n1. Envie hoje o Pix das cobranças pendentes, começando pelas de maior valor.\n2. Ofereça dois horários livres de terça ou quarta às clientes que não voltam há um mês.\n3. Agrupe os atendimentos em domicílio por bairro para gastar menos com deslocamento.', new Date());
    el('nota').textContent = 'Simulação com dados fictícios. Na demonstração, nenhuma IA é chamada.';
    return;
  }

  el('nota').textContent = 'Uma análise a cada 7 dias. A Ruby usa o Google Gemini e recebe só totais, contagens e nomes dos serviços do seu catálogo: nada de nome de cliente, CPF, telefone ou e-mail.';
  const SEMANA = 7 * 864e5;
  let dono = null, ocupada = false;
  async function carregar() {
    const uid = user?.id || null;
    if (uid !== dono) { dono = uid; mostrar(convite); }
    if (!uid || ocupada) return;
    const { data, error } = await sb.from('ai_insights').select('insight_texto,created_at')
      .gt('created_at', new Date(Date.now() - SEMANA).toISOString())
      .order('created_at', { ascending: false }).limit(1).maybeSingle();
    if (error || user?.id !== uid || ocupada) return;
    data ? mostrar(data.insight_texto, data.created_at) : mostrar(convite);
  }
  el('btn').addEventListener('click', async () => {
    if (ocupada || !user || loading) return;
    const uid = user.id;
    ocupada = true; el('btn').disabled = true; mostrar('Farejando seus números...');
    try {
      const { data, error } = await sb.functions.invoke('ruby-insights', { body: { metricas: rubyMetricas(state) } });
      if (error) {
        let msg = 'A Ruby não conseguiu analisar agora. Tente de novo em alguns minutos.';
        try { msg = (await error.context.json()).erro || msg; } catch {}
        throw new Error(msg);
      }
      if (user?.id === uid) mostrar(data.insight_texto, data.created_at);
    } catch (e) {
      if (user?.id === uid) mostrar(e.message);
    } finally { ocupada = false; el('btn').disabled = false; }
  });
  mostrar(convite);
  document.getElementById('nav-relatorios')?.addEventListener('click', carregar);
  sb.auth.onAuthStateChange(() => setTimeout(carregar, 0));
})();
