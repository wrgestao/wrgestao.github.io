/* WR Gestão Tech — estatísticas anônimas de visitas e cliques.
   Sem cookies de terceiros. Registra: página, botão clicado, origem da visita
   (ex.: instagram, linkedin, direto), tipo de aparelho e um identificador
   aleatório guardado só no navegador do visitante. */
(function () {
  var FORM = 'https://docs.google.com/forms/d/e/1FAIpQLSeF6Kr8mq-OnPauEpEk7klEFVfmtOmj5Qz8PxLcemAH0UwyvA/formResponse';
  var E = {
    tipo: 'entry.1109041876', pagina: 'entry.1341891028', alvo: 'entry.1990460705',
    origem: 'entry.188046008', visitante: 'entry.1364435156', dispositivo: 'entry.1384237596'
  };
  var DIAS_ORIGEM = 30;

  function ls(k, v) {
    try {
      if (v === undefined) return localStorage.getItem(k);
      if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v);
    } catch (e) { return null; }
  }

  var q;
  try { q = new URLSearchParams(location.search); } catch (e) { q = { get: function () { return null; }, has: function () { return false; } }; }

  // Link secreto do administrador: ?wr_admin=1 para de contar suas visitas; ?wr_admin=0 volta a contar.
  if (q.has('wr_admin')) {
    ls('wr_notrack', q.get('wr_admin') === '0' ? null : '1');
    try { alert(q.get('wr_admin') === '0' ? 'Contagem de visitas reativada neste navegador.' : 'Modo administrador: suas visitas não serão contadas neste navegador.'); } catch (e) {}
  }
  var desligado = ls('wr_notrack') === '1';

  // ---------- Origem da visita ----------
  function hostDe(url) { try { return new URL(url).hostname.replace(/^www\./, ''); } catch (e) { return ''; } }
  function nomeOrigem(h) {
    if (!h) return '';
    if (/instagram/.test(h)) return 'instagram';
    if (/facebook|fb\.com/.test(h)) return 'facebook';
    if (/linkedin|lnkd\.in/.test(h)) return 'linkedin';
    if (/whatsapp|wa\.me/.test(h)) return 'whatsapp';
    if (/google\./.test(h)) return 'google';
    if (/bing\.|duckduckgo|yahoo/.test(h)) return 'busca';
    if (/youtube|youtu\.be/.test(h)) return 'youtube';
    if (/kiwify/.test(h)) return 'kiwify';
    if (/t\.co$|twitter|x\.com/.test(h)) return 'x';
    return h;
  }
  (function definirOrigem() {
    var agora = Date.now();
    var utm = q.get('utm_source');
    if (utm) {
      var camp = q.get('utm_campaign');
      ls('wr_origem', (utm + (camp ? '/' + camp : '')).toLowerCase().slice(0, 60) + '|' + agora);
      return;
    }
    var ref = hostDe(document.referrer);
    var proprio = /(?:^|\.)(?:wrgestao\.com|wrgestao\.github\.io)$/.test(ref);
    if (ref && !proprio) { ls('wr_origem', nomeOrigem(ref) + '|' + agora); return; }
    var salvo = ls('wr_origem');
    if (salvo) {
      var t = +salvo.split('|')[1] || 0;
      if (agora - t < DIAS_ORIGEM * 864e5) return;
    }
    if (!proprio) ls('wr_origem', 'direto|' + agora);
  })();

  function origem() {
    var s = ls('wr_origem');
    return s ? s.split('|')[0] : 'direto';
  }

  function visitante() {
    var v = ls('wr_vid');
    if (!v) { v = Math.random().toString(36).slice(2, 10); ls('wr_vid', v); }
    return v;
  }

  var aparelho = /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) ? 'celular' : 'computador';

  function pagina() {
    var p = location.pathname.replace(/index\.html$/, '');
    return p || '/';
  }

  function enviar(tipo, alvo) {
    if (desligado) return;
    try {
      var d = new FormData();
      d.append(E.tipo, tipo);
      d.append(E.pagina, pagina());
      d.append(E.alvo, alvo || '');
      d.append(E.origem, origem());
      d.append(E.visitante, visitante());
      d.append(E.dispositivo, aparelho);
      if (navigator.sendBeacon && navigator.sendBeacon(FORM, d)) return;
      fetch(FORM, { method: 'POST', mode: 'no-cors', body: d, keepalive: true }).catch(function () {});
    } catch (e) {}
  }

  // ---------- Cliques importantes ----------
  function classificar(href) {
    if (!href) return '';
    if (/pay\.kiwify/.test(href)) return 'checkout';
    if (/teste\.html/.test(href)) return 'diagnostico';
    if (/Planilha_Modelo/i.test(href)) return 'planilha-modelo';
    if (/como-usar/.test(href)) return 'guia';
    if (/^mailto:/.test(href)) return 'email';
    if (/wa\.me|whatsapp/.test(href)) return 'whatsapp';
    if (/instagram\.com/.test(href)) return 'instagram';
    if (/linkedin\.com/.test(href)) return 'linkedin';
    if (/#dor$/.test(href)) return 'conte-sua-dor';
    if (/\/radarclientes\/?(\?|#|$)/.test(href)) return 'pagina-radar';
    return '';
  }
  document.addEventListener('click', function (ev) {
    var a = ev.target && ev.target.closest ? ev.target.closest('a[href]') : null;
    if (!a) return;
    var alvo = classificar(a.getAttribute('href') || '');
    if (alvo) enviar('clique', alvo);
  }, true);

  // API para os formulários do site e do teste
  window.wrTrack = enviar;
  window.wrOrigem = origem;

  enviar('visita', document.title ? document.title.slice(0, 80) : '');
})();
