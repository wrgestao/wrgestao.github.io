/* WR Rotina+ — atalho flutuante da Ruby (canto inferior direito). Depende do #rubyCard criado por ruby-3.js. */
(() => {
  const card = document.getElementById('rubyCard');
  const svg = card && card.querySelector('svg');
  if (!svg) return;
  const b = document.createElement('button');
  b.type = 'button';
  b.id = 'rubyFab';
  b.setAttribute('aria-label', 'Abrir as dicas da Ruby');
  b.title = 'Dicas da Ruby';
  b.style.cssText = 'position:fixed;z-index:25;right:max(14px,calc(50% - 226px));bottom:calc(82px + env(safe-area-inset-bottom,0px));width:58px;height:58px;padding:0;border-radius:50%;border:2px solid #16A34A;background:#FFFFFF;box-shadow:0 6px 18px rgba(15,23,42,.28);cursor:pointer;display:flex;align-items:center;justify-content:center;line-height:0';
  const img = svg.cloneNode(true);
  img.setAttribute('width', '52'); img.setAttribute('height', '52'); img.setAttribute('aria-hidden', 'true');
  b.appendChild(img);
  b.addEventListener('click', () => {
    document.getElementById('nav-relatorios')?.click();
    requestAnimationFrame(() => { window.scrollTo({ top: 0, behavior: 'smooth' }); });
  });
  document.body.appendChild(b);
})();
