(function(){
  var links=document.querySelector('header .navlinks');
  if(!links||document.getElementById('wr-menu'))return;
  var header=links.closest('header'), nav=links.closest('nav');
  var st=document.createElement('style');
  st.textContent='.wr-burger{display:none;width:44px;height:44px;flex:none;align-items:center;justify-content:center;background:transparent;border:1px solid #334155;border-radius:10px;color:#fff;cursor:pointer;padding:0}'+
  '.wr-menu{display:none;position:absolute;left:0;right:0;top:100%;background:#0F172A;border-top:1px solid #1E293B;box-shadow:0 16px 32px rgba(0,0,0,.35);padding:8px 16px 16px;max-height:calc(100dvh - 120px);overflow-y:auto}'+
  '.wr-menu a{display:flex;align-items:center;min-height:48px;padding:0 12px;border-radius:10px;color:#CBD5E1;text-decoration:none;font-weight:600;font-size:16px}'+
  '.wr-menu a:hover,.wr-menu a:active{background:#1E293B;color:#fff}'+
  '@media (max-width:1360px){header nav{gap:10px!important}.wr-burger{display:inline-flex}.wr-menu.open{display:block}}'+
  '.wr-burger svg{pointer-events:none}.wr-menu a.wr-mcta{display:none}'+
  '@media (max-width:520px){html body header nav .hdr-cta{display:none!important}.wr-menu a.wr-mcta{display:flex;justify-content:center;margin-top:8px;background:#15803D;color:#fff}}';
  document.head.appendChild(st);
  var b=document.createElement('button');
  b.type='button';b.className='wr-burger';
  b.setAttribute('aria-controls','wr-menu');
  var m=document.createElement('div');
  m.className='wr-menu';m.id='wr-menu';
  links.querySelectorAll('a').forEach(function(a){m.appendChild(a.cloneNode(true))});
  var cta=nav.querySelector('.hdr-cta');
  if(cta){var c=document.createElement('a');c.href=cta.href;c.textContent=cta.textContent;c.className='wr-mcta';m.appendChild(c);}
  function set(o){
    m.classList.toggle('open',o);
    b.setAttribute('aria-expanded',o);
    b.setAttribute('aria-label',o?'Fechar menu':'Abrir menu');
    b.innerHTML='<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="'+(o?'M6 6l12 12M18 6L6 18':'M4 7h16M4 12h16M4 17h16')+'"/></svg>';
  }
  set(false);
  b.addEventListener('click',function(){set(!m.classList.contains('open'))});
  m.addEventListener('click',function(e){if(e.target.closest('a'))set(false)});
  document.addEventListener('click',function(e){if(!header.contains(e.target))set(false)});
  document.addEventListener('keydown',function(e){if(e.key==='Escape')set(false)});
  nav.appendChild(b);header.appendChild(m);
  if(getComputedStyle(header).position==='static')header.style.position='relative';
})();
