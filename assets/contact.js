/* WR Gestão Tech — envio de contato, separado das estatísticas.
   Ativar somente após homologação do /api/contato e do sitekey público. */
(function () {
  'use strict';
  var form = document.getElementById('wr-contact-form');
  if (!form) return;
  var fields = document.getElementById('wr-contact-fields');
  var submit = document.getElementById('wr-contact-submit');
  var status = document.getElementById('wr-contact-status');
  var security = document.getElementById('wr-contact-security');
  var inputNames = ['nome', 'empresa', 'contato', 'processo'];
  var sitekey = (form.dataset.sitekey || '').trim();
  var ENDPOINT = 'https://contato.wrgestao.com/api/contato';
  var active = window.location.origin === 'https://wrgestao.com' && form.dataset.enabled === 'true' && sitekey && window.isSecureContext &&
    typeof window.crypto.randomUUID === 'function' && form.getAttribute('action') === ENDPOINT;
  var token = '', widgetId, loading = false, sending = false, pending = null, stopped = false;
  function show(message, state, focus) {
    status.textContent = message;
    status.dataset.state = state || '';
    if (focus) status.focus();
  }
  function updateButton() { submit.disabled = !active || !token || sending || stopped; }
  function lockInputs(lock) { inputNames.forEach(function (name) { form.elements[name].readOnly = lock; }); }
  function contactValid(value) {
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return true;
    if (!/^\+?[0-9().\s-]+$/.test(value)) return false;
    var digits = value.replace(/\D/g, '');
    if ((digits.length === 12 || digits.length === 13) && digits.slice(0,2) === '55') digits = digits.slice(2);
    return /^\d{10,11}$/.test(digits);
  }
  function getPayload() {
    var data = {};
    inputNames.forEach(function (name) {
      var field = form.elements[name];
      field.setCustomValidity('');
      data[name] = field.value.trim();
      if ((name === 'nome' || name === 'processo') && !data[name]) field.setCustomValidity('Preencha este campo.');
      if (name === 'contato' && !contactValid(data[name])) field.setCustomValidity('Informe um WhatsApp com DDD ou e-mail válido.');
    });
    if (!form.reportValidity()) return null;
    return {
      idempotency_key: window.crypto.randomUUID(), nome: data.nome, empresa: data.empresa,
      contato: data.contato, processo: data.processo, website: form.elements.website.value
    };
  }
  function clearToken() {
    token = '';
    updateButton();
    if (widgetId !== undefined && window.turnstile) {
      try { window.turnstile.reset(widgetId); }
      catch (_) { stopped = true; updateButton(); show('Verificação indisponível. Utilize o formulário atual.', 'error', false); }
    }
  }
  function loadSecurity() {
    if (!active || loading || widgetId !== undefined) return;
    loading = true;
    security.hidden = false;
    show('Carregando a verificação de segurança…', '', false);
    var script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.onload = function () {
      try {
        widgetId = window.turnstile.render(security, {
          sitekey: sitekey, action: 'wr_contact', size: window.innerWidth <= 540 ? 'compact' : 'normal',
          'response-field': false,
          callback: function (value) {
            token = value;
            if (!sending && !pending && !status.dataset.state) show('Verificação concluída. Pode enviar sua mensagem.', '', false);
            updateButton();
          },
          'expired-callback': function () {
            token = '';
            updateButton();
            if (!sending) show('A verificação expirou. Aguarde a nova verificação.', '', false);
          },
          'error-callback': function () {
            token = '';
            updateButton();
            if (!sending) show('Não foi possível verificar agora. Tente novamente ou utilize o formulário atual.', 'error', false);
          }
        });
      } catch (_) { show('Verificação indisponível. Utilize o formulário atual.', 'error', false); }
    };
    script.onerror = function () { show('Verificação indisponível. Utilize o formulário atual.', 'error', false); };
    document.head.appendChild(script);
  }
  // Mesmo sem configuração, jamais permitir submit nativo, GET ou envio ao Google.
  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    if (!active || !token || sending || stopped) return;
    var payload = pending || getPayload();
    if (!payload) return;
    pending = payload;
    sending = true;
    lockInputs(true);
    updateButton();
    show('Enviando sua mensagem…', '', false);
    var controller = new AbortController();
    var timer = window.setTimeout(function () { controller.abort(); }, 20000);
    var result = null, code = 0;
    try {
      var response = await fetch(ENDPOINT, {
        method: 'POST', mode: 'cors', credentials: 'omit', cache: 'no-store', redirect: 'error',
        referrerPolicy: 'no-referrer', signal: controller.signal,
        headers: {'Content-Type': 'application/json', 'Accept': 'application/json'},
        body: JSON.stringify(Object.assign({}, payload, {turnstile_token: token}))
      });
      code = response.status;
      try { result = await response.json(); } catch (_) {}
    } catch (_) {}
    finally {
      window.clearTimeout(timer);
      sending = false;
    }
    if (code === 200 && result && result.ok === true && result.status === 'recebido') {
      pending = null;
      lockInputs(false);
      form.reset();
      if (typeof CustomEvent === 'function' && document.dispatchEvent) document.dispatchEvent(new CustomEvent('wr:formulario-enviado'));
      show('Mensagem recebida! Obrigado. Entraremos em contato pelo canal informado.', 'success', true);
    } else if (code === 400 && result && result.ok === false && !stopped) {
      // O contrato do backend rejeita validação inválida antes de aceitar dados.
      pending = null;
      lockInputs(false);
      show('Revise os campos e tente novamente.', 'error', true);
    } else if (code === 409) {
      // Não trocar a chave quando o servidor sinaliza conflito — nenhum novo envio automático.
      stopped = true;
      show('Não conseguimos confirmar esta solicitação. Entre em contato por e-mail e mencione a tentativa anterior.', 'error', true);
    } else if (code === 403 || code === 429) {
      show('Aguarde a nova verificação e tente novamente. Os mesmos dados serão mantidos para evitar duplicidade.', 'error', true);
    } else {
      show('Não foi possível confirmar o envio agora. Tente novamente com os mesmos dados, sem recarregar a página. Evite enviar também pelo formulário Google para não duplicar a solicitação.', 'error', true);
    }
    clearToken();
  });
  inputNames.forEach(function (name) {
    form.elements[name].addEventListener('input', function () { this.setCustomValidity(''); });
  });
  // Interesse escolhido no CTA: só prefixa o campo do processo, preservando o que foi digitado.
  var INTERESSES = {rotina: 'Interesse: Rotina+ (teste de 14 dias)', caixa: 'Interesse: Controle de caixa e margem (orçamento)'};
  if (document.addEventListener) document.addEventListener('click', function (event) {
    var link = event.target.closest && event.target.closest('a[data-interesse]');
    var prefix = link && INTERESSES[link.getAttribute('data-interesse')];
    var field = form.elements.processo;
    if (!prefix || field.readOnly) return; // tentativa pendente: não muda o que será reenviado
    var text = field.value;
    Object.keys(INTERESSES).forEach(function (key) {
      if (text.split('\n')[0] === INTERESSES[key]) text = text.slice(INTERESSES[key].length + 1);
    });
    var next = prefix + '\n' + text;
    if (next.length <= field.maxLength) field.value = next;
    field.setCustomValidity('');
  });
  if (!active) return;
  fields.disabled = false;
  show('Preencha os campos para iniciar a verificação.', '', false);
  // A verificação é necessária para o envio e não carrega só por navegar na home.
  form.addEventListener('focusin', loadSecurity, {once: true});
  form.addEventListener('pointerdown', loadSecurity, {once: true});
  updateButton();
})();
