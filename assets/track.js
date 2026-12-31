/* WR Gestão Tech — métricas de páginas públicas, sem dados de formulários. */
(function () {
  'use strict';
  if (window.__wrAnalytics) return;
  window.__wrAnalytics = true;
  var API = 'https://bkgvjuiadxgzjalfjvez.supabase.co/rest/v1/rpc/registrar_evento_analytics';
  var KEY = 'sb_publishable_oJPD1akOsDjZ-yhhhLEnPA_66A1BA8t';
  var q = new URLSearchParams(location.search), disabled = false;
  try {
    if (q.has('wr_admin')) {
      if (q.get('wr_admin') === '0') localStorage.removeItem('wr_notrack');
      else localStorage.setItem('wr_notrack','1');
    }
    disabled = localStorage.getItem('wr_notrack') === '1';
    localStorage.removeItem('wr_vid'); localStorage.removeItem('wr_origem');
  } catch (_) { disabled = q.get('wr_admin') === '1'; }
  var page = location.pathname.replace(/index\.html$/,'') || '/';
  if (page === '/termos' || page === '/termos/') page='/termos.html';
  if (!/\.html$/.test(page) && !page.endsWith('/')) page+='/';
  var pages=['/','/rotina/','/parceiros/','/radarclientes/','/radarclientes/como-usar.html','/termos.html','/privacidade/','/suporte/'];
  var sid, visit, attribution, ultimo='', ultimoEm=0;
  // Vocabulário fechado (mesmo do RPC): valor fora da lista não é enviado nem guardado.
  var UTM={source:/^(linkedin|instagram|ig|tiktok|youtube|proposta|portal|app-sem-licenca)$/,
    medium:/^(organic_social|organic_video|document|social)$/,
    campaign:/^(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)20(2[6-9])_(caixa|rotina|radar)$/,
    content:/^(bio|link_in_bio|(post|video|story|reel)_s([1-9]|[1-4][0-9]|5[0-3])|proposta_v[1-9])$/};
  function safeUtm(k,v) { v=(v||'').toLowerCase(); return UTM[k].test(v)?v:null; }
  function referrer() {
    var h; try {h=new URL(document.referrer).hostname.toLowerCase();}catch(_){return 'direto';}
    if (/(^|\.)(wrgestao\.com|wrgestao\.github\.io)$/.test(h))return 'interno';
    var labels=[[/instagram/,'instagram'],[/facebook|fb\.com/,'facebook'],[/linkedin|lnkd\.in/,'linkedin'],[/whatsapp|wa\.me/,'whatsapp'],[/google\./,'google'],[/bing\.|duckduckgo|yahoo/,'busca'],[/youtube|youtu\.be/,'youtube'],[/(^|\.)tiktok\.com$/,'tiktok'],[/kiwify/,'kiwify'],[/^(t\.co|x\.com|twitter\.com)$/,'x'],[/linktr\.ee/,'linktree']];
    for(var i=0;i<labels.length;i++)if(labels[i][0].test(h))return labels[i][1];
    return 'outros';
  }
  window.wrOrigem=function(){return attribution?(attribution.source?(attribution.source+(attribution.campaign?'/'+attribution.campaign:'')):attribution.origin):referrer();};
  if(pages.indexOf(page)<0)return;

  // Consentimento: nada é coletado, gravado ou enviado antes do "Aceitar".
  var CHAVE='wr_consent_estatisticas', INTERNO='wr_notrack', escolha=null, iniciado=false, ativo=false, retomar=null, pausar=null;
  // Lido a cada uso: o modo interno pode mudar em outra aba (Admin) sem recarregar esta.
  function bloqueado(){
    var interno=disabled;
    try{interno=localStorage.getItem(INTERNO)==='1';}catch(_){}
    return interno||navigator.globalPrivacyControl===true||navigator.doNotTrack==='1';
  }
  function ler(){try{escolha=localStorage.getItem(CHAVE);}catch(_){}return escolha;}
  function permitido(){return !bloqueado()&&ler()==='sim';}
  function limpar(){try{sessionStorage.removeItem('wr_analytics_sid');sessionStorage.removeItem('wr_analytics_attribution');}catch(_){}}
  function parar(){limpar();if(ativo){ativo=false;if(pausar)pausar();}}
  function aplicar(){
    if(!permitido()){parar();return;}
    if(!iniciado){iniciar();}else if(!ativo&&retomar){ativo=true;retomar();}
  }
  // Escolha de consentimento é independente do modo interno: nunca é apagada por ele.
  function escolher(v){escolha=v; try{localStorage.setItem(CHAVE,v);}catch(_){} aplicar();}
  var bloqueioVisto=bloqueado();
  function sincronizar(){
    aplicar();
    var agora=bloqueado();
    if(agora===bloqueioVisto)return;
    bloqueioVisto=agora;
    var aberta=!!caixa; fechar();
    if(aberta||(!agora&&!ler()))abrir();
  }
  var caixa=null, volta=null;
  function fechar(){
    if(!caixa)return;
    caixa.remove();caixa=null;
    document.body.style.paddingBottom='';document.documentElement.style.scrollPaddingBottom='';
    if(volta){volta.focus();volta=null;}
  }
  function botao(texto,acao){var b=document.createElement('button');b.type='button';b.textContent=texto;b.addEventListener('click',acao);return b;}
  function abrir(){
    if(caixa)return;
    caixa=document.createElement('section');caixa.id='wr-consent';caixa.setAttribute('aria-label','Preferências de estatísticas');
    var t=document.createElement('p'), acoes=document.createElement('div'), a=document.createElement('a');
    a.href='/privacidade/';a.textContent='Política de privacidade';
    if(bloqueado()){
      t.textContent='Estatísticas desativadas pelo seu navegador ou neste aparelho. ';
      acoes.appendChild(botao('Fechar',fechar));
    }else{
      t.textContent='Podemos medir o uso das páginas (visitas, cliques, rolagem e tempo)? É opcional e não inclui o que você digita. '+(ler()?'Escolha atual: '+(escolha==='sim'?'aceito':'recusado')+'. ':'');
      acoes.appendChild(botao('Recusar',function(){escolher('nao');fechar();}));
      acoes.appendChild(botao('Aceitar',function(){escolher('sim');fechar();}));
    }
    t.appendChild(a);caixa.appendChild(t);caixa.appendChild(acoes);
    var pular=document.querySelector('.skip');
    document.body.insertBefore(caixa,pular?pular.nextSibling:document.body.firstChild);
    var h=caixa.offsetHeight+'px';
    document.body.style.paddingBottom=h;document.documentElement.style.scrollPaddingBottom=h;
  }
  var css=document.createElement('style');
  css.textContent='#wr-consent{position:fixed;left:0;right:0;bottom:0;z-index:1000;max-height:60vh;overflow:auto;display:flex;flex-wrap:wrap;gap:.6rem 1.25rem;align-items:center;justify-content:center;padding:.75rem 1rem calc(.75rem + env(safe-area-inset-bottom));background:#fff;color:#172033;border-top:2px solid #0f172a;box-shadow:0 -4px 18px rgba(15,23,42,.16);font:400 14px/1.5 system-ui,sans-serif}#wr-consent p{margin:0;max-width:62ch}#wr-consent a{color:#176837;text-decoration:underline}#wr-consent div{display:flex;gap:.75rem}#wr-consent button,.wr-consent-abrir{min-height:44px;min-width:120px;padding:.5rem 1rem;border:2px solid #0f172a;border-radius:10px;background:#fff;color:#0f172a;font:700 14px system-ui,sans-serif;cursor:pointer}#wr-consent button:focus-visible,.wr-consent-abrir:focus-visible,#wr-consent a:focus-visible{outline:3px solid #2563eb;outline-offset:3px}.wr-consent-abrir{display:block;margin:.75rem auto 0;border-width:1px;font-weight:600}';
  document.head.appendChild(css);
  var rodape=document.querySelector('footer')||document.body;
  var preferencias=botao('Preferências de estatísticas',function(){volta=preferencias;fechar();volta=preferencias;abrir();var b=caixa&&caixa.querySelector('button');if(b)b.focus();});
  preferencias.className='wr-consent-abrir';rodape.appendChild(preferencias);
  addEventListener('storage',function(e){
    if(e.key===INTERNO||e.key===null)sincronizar();
    else if(e.key===CHAVE){aplicar();if(e.newValue)fechar();}
  });
  addEventListener('focus',sincronizar);addEventListener('pageshow',sincronizar);
  document.addEventListener('visibilitychange',function(){if(!document.hidden)sincronizar();});
  if(permitido())iniciar(); else {limpar(); if(!bloqueado()&&!ler())abrir();}

  function iniciar(){
  iniciado=true;ativo=true;
  try {
    sid=sessionStorage.getItem('wr_analytics_sid');
    if(!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(sid||'')){sid=crypto.randomUUID();sessionStorage.setItem('wr_analytics_sid',sid);}
    visit=crypto.randomUUID();
    var origin=referrer(), hasUtm=['utm_source','utm_medium','utm_campaign','utm_content'].some(function(k){return q.has(k);});
    var saved; try{saved=JSON.parse(sessionStorage.getItem('wr_analytics_attribution'));}catch(_){}
    attribution={origin:origin,source:safeUtm('source',q.get('utm_source')),medium:safeUtm('medium',q.get('utm_medium')),campaign:safeUtm('campaign',q.get('utm_campaign')),content:safeUtm('content',q.get('utm_content'))};
    if(!hasUtm && origin==='interno' && saved && ['direto','interno','instagram','facebook','linkedin','whatsapp','google','busca','youtube','tiktok','kiwify','x','linktree','outros'].indexOf(saved.origin)>=0){
      attribution={origin:saved.origin,source:safeUtm('source',saved.source),medium:safeUtm('medium',saved.medium),campaign:safeUtm('campaign',saved.campaign),content:safeUtm('content',saved.content)};
    }
    sessionStorage.setItem('wr_analytics_attribution',JSON.stringify(attribution));
  } catch (_) { return; }
  var ua=navigator.userAgent, device=/Mobi|Android|iPhone|iPad/i.test(ua)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1)?'mobile':'desktop';
  var browser=/Edg\//.test(ua)?'Edge':/OPR\//.test(ua)?'Opera':/Firefox|FxiOS/.test(ua)?'Firefox':/Chrome|CriOS/.test(ua)?'Chrome':/Safari/.test(ua)?'Safari':'Outros';
  var dimensions=Math.min(99999,Math.max(0,Math.round(screen.width||0)))+'x'+Math.min(99999,Math.max(0,Math.round(screen.height||0)));
  function send(event,element,seconds,closing) {
    if(!permitido()){parar();return;}
    var data={p_session_id:sid,p_visita_id:visit,p_evento:event,p_pagina:page,p_origem:attribution.origin,p_dispositivo:device,p_resolucao:dimensions,p_navegador:browser};
    if(element!=null)data.p_elemento=element;
    if(seconds!=null)data.p_tempo_segundos=seconds;
    if(attribution.source)data.p_utm_source=attribution.source;
    if(attribution.medium)data.p_utm_medium=attribution.medium;
    if(attribution.campaign)data.p_utm_campaign=attribution.campaign;
    if(attribution.content)data.p_utm_content=attribution.content;
    // O beacon suporta formulário URL-encoded no RPC. O fetch autenticado com
    // chave pública também é tentado para tempo; o banco faz upsert idempotente.
    if(closing && navigator.sendBeacon){try{navigator.sendBeacon(API+'?apikey='+encodeURIComponent(KEY),new URLSearchParams(data));}catch(_){}}
    function postar(corpo){return fetch(API,{method:'POST',headers:{apikey:KEY,'Content-Type':'application/json'},body:JSON.stringify(corpo),keepalive:true,credentials:'omit',referrerPolicy:'no-referrer'});}
    // Banco anterior à migration: sem p_utm_content (404) e sem a origem 'tiktok' (400). Reenvia uma vez.
    try{postar(data).then(function(r){
      if((r.status!==404&&r.status!==400)||!(data.p_utm_content||data.p_origem==='tiktok')||!permitido())return;
      delete data.p_utm_content;if(data.p_origem==='tiktok')data.p_origem='outros';
      return postar(data);
    }).catch(function(){});}catch(_){}
  }
  // Compatibilidade com a planilha anterior: somente eventos antigos e
  // identificador de sessão, nunca títulos dinâmicos, valores de inputs ou URL.
  function classify(a){
    var u;try{u=new URL(a.getAttribute('href'),location.href);}catch(_){return null;}
    var h=u.hostname, p=u.pathname;
    if(h==='dashboard.kiwify.com'&&p.indexOf('/join/affiliate/')===0)return ['Parceiros',null];
    if(h==='pay.kiwify.com.br')return ['Kiwify','checkout'];
    if(h==='wa.me'||/(^|\.)whatsapp\.com$/.test(h))return ['WhatsApp','whatsapp'];
    if(u.protocol==='mailto:')return ['E-mail','email'];
    if(/(^|\.)instagram\.com$/.test(h))return ['Instagram','instagram'];
    if(/(^|\.)linkedin\.com$/.test(h))return ['LinkedIn','linkedin'];
    if(/(^|\.)youtube\.com$/.test(h))return ['YouTube'];
    if(/(^|\.)tiktok\.com$/.test(h))return ['TikTok'];
    if(h==='docs.google.com'&&p.indexOf('/forms/')===0)return ['Formulário Google'];
    if(!/(^|\.)(wrgestao\.com|wrgestao\.github\.io)$/.test(h))return null;
    if(/^\/rotina\/app\/?$/.test(p))return ['Acessar app'];
    if(u.hash==='#servicos')return ['Ver serviços'];
    if(u.hash==='#demo-interativa')return ['Demo'];
    if(u.hash==='#preco')return ['RadarClientes'];
    if(u.hash==='#inscricao')return ['Teste 14 dias',null];
    if(u.hash==='#contato')return [/14 dias|teste/i.test(a.textContent||'')?'Teste 14 dias':'Conte sua dor',null];
    if(/^\/parceiros\/?$/.test(p))return ['Parceiros',null];
    if(/planilha.modelo/i.test(p))return ['Planilha modelo','planilha-modelo'];
    if(/como-usar/.test(p))return ['Guia','guia'];
    if(u.hash==='#dor')return ['Conte sua dor','conte-sua-dor'];
    if(/^\/radarclientes\/?$/.test(p))return ['RadarClientes','pagina-radar'];
    return null;
  }
  document.addEventListener('click',function(e){
    var a=e.target&&e.target.closest?e.target.closest('a[href]'):null, label=a&&classify(a);
    if(!label)return;
    var chave=label[0]+'|'+a.getAttribute('href'), agora=Date.now();
    if(chave===ultimo&&agora-ultimoEm<1000)return; // toque duplo conta uma vez
    ultimo=chave;ultimoEm=agora;
    send('clique_cta',label[0]);
  },true);
  // Disparado por contact.js só após o servidor confirmar o recebimento; sem campos.
  document.addEventListener('wr:formulario-enviado',function(){send('clique_cta','Formulário (envio)');});
  send('pageview');
  var thresholds=[25,50,75,100], reached={}, pending=false;
  function scroll(){
    pending=false;
    if(document.hidden)return;
    var height=Math.max(document.documentElement.scrollHeight,document.body?document.body.scrollHeight:0,innerHeight);
    var depth=Math.min(100,Math.round(100*(Math.max(0,scrollY)+innerHeight)/height));
    thresholds.forEach(function(n){if(depth>=n&&!reached[n]){reached[n]=true;send('scroll',String(n));}});
  }
  function checkScroll(){if(!pending){pending=true;requestAnimationFrame(scroll);}}
  addEventListener('scroll',checkScroll,{passive:true});addEventListener('resize',checkScroll,{passive:true});
  addEventListener('load',checkScroll,{once:true});checkScroll();
  var start=document.hidden?null:performance.now(), elapsed=0,last=-1;
  function stop(){
    if(start!==null){elapsed+=performance.now()-start;start=null;}
    var seconds=Math.min(14400,Math.floor(elapsed/1000));
    if(seconds!==last){last=seconds;send('tempo_pagina',null,seconds,true);}
  }
  document.addEventListener('visibilitychange',function(){
    if(document.hidden)stop();else{if(start===null)start=performance.now();checkScroll();}
  });
  addEventListener('pagehide',stop);
  addEventListener('pageshow',function(){if(!document.hidden&&start===null)start=performance.now();});
  // Novo aceite na mesma página: identificadores novos e contagem de tempo do zero.
  pausar=function(){elapsed=0;start=null;};
  retomar=function(){
    sid=crypto.randomUUID();visit=crypto.randomUUID();reached={};elapsed=0;last=-1;start=document.hidden?null:performance.now();
    try{sessionStorage.setItem('wr_analytics_sid',sid);sessionStorage.setItem('wr_analytics_attribution',JSON.stringify(attribution));}catch(_){}
    send('pageview');checkScroll();
  };
  }
})();
