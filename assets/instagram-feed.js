(() => {
  'use strict';
  const section = document.getElementById('novidades');
  const grid = document.getElementById('wr-ig-posts');
  if (!section || !grid || !section.dataset.feedUrl) return;
  const url = (value, instagram = false) => {
    if (typeof value !== 'string' || !value.trim()) return null;
    try {
      const parsed = new URL(value);
      if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return null;
      if (instagram && (!['instagram.com', 'www.instagram.com'].includes(parsed.hostname) ||
          !/^\/(p|reel|tv)\/[\w-]+\/?$/.test(parsed.pathname))) return null;
      return parsed.href;
    } catch { return null; }
  };
  const date = value => {
    const numeric = typeof value === 'number' || (typeof value === 'string' && /^\d{10,13}$/.test(value));
    const result = new Date(numeric ? Number(value) * (Number(value) < 1e12 ? 1000 : 1) : (value || NaN));
    return Number.isNaN(result.getTime()) ? null : result;
  };
  const make = (tag, className, text) => {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text) el.textContent = text;
    return el;
  };
  function normalize(payload) {
    const list = Array.isArray(payload) ? payload :
      [payload?.posts, payload?.data, payload?.items, payload?.feed, payload?.data?.posts, payload?.data?.items].find(Array.isArray);
    if (!list) return [];
    const seen = new Set();
    return list.map(post => {
      if (!post || typeof post !== 'object') return null;
      const link = url(post.permalink || post.postUrl || post.link || post.url, true);
      if (!link) return null;
      const kind = String(post.media_type || post.mediaType || post.type || '').toUpperCase();
      const thumb = post.thumbnail_url || post.thumbnailUrl || post.thumbnail || post.sizes?.medium?.mediaUrl ||
        post.sizes?.small?.mediaUrl || post.image_url || post.imageUrl || post.image;
      const media = post.media_url || post.mediaUrl;
      const caption = typeof post.caption === 'string' ? post.caption : (typeof post.description === 'string' ? post.description : '');
      return {link, image: url(thumb) || (!['VIDEO', 'REEL', 'REELS'].includes(kind) ? url(media) : null),
        date: date(post.timestamp || post.published_at || post.publishedAt || post.created_at || post.createdAt || post.date),
        caption: caption.replace(/\s+/g, ' ').trim()};
    }).filter(Boolean).sort((a,b) => (b.date?.getTime() || 0) - (a.date?.getTime() || 0))
      .filter(post => { if (seen.has(post.link)) return false; seen.add(post.link); return true; }).slice(0,6);
  }
  const format = new Intl.DateTimeFormat('pt-BR', {day:'2-digit', month:'short', year:'numeric', timeZone:'America/Sao_Paulo'});
  function card(post) {
    const article = make('article', 'wr-ig-card');
    const cover = () => make('div', 'wr-ig-cover', 'Publicação no Instagram');
    if (post.image) {
      const image = make('img');
      image.alt = 'Imagem da publicação da WR Gestão Tech';
      image.loading = 'lazy'; image.decoding = 'async'; image.referrerPolicy = 'no-referrer';
      image.width = 360; image.height = 360;
      image.addEventListener('error', () => image.replaceWith(cover()), {once:true});
      image.src = post.image;
      article.append(image);
    } else article.append(cover());
    const body = make('div', 'wr-ig-body');
    if (post.date) {
      const time = make('time', '', format.format(post.date));
      time.dateTime = post.date.toISOString();
      body.append(time);
    }
    const chars = Array.from(post.caption);
    body.append(make('p', '', chars.length > 120 ? chars.slice(0,119).join('').trimEnd() + '…' : post.caption || 'Veja esta publicação da WR Gestão Tech.'));
    const link = make('a', 'wr-ig-link', 'Ver no Instagram');
    link.href = post.link; link.target = '_blank'; link.rel = 'noopener noreferrer';
    body.append(link); article.append(body); return article;
  }
  const endpoint = url(section.dataset.feedUrl);
  if (!endpoint) return;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  fetch(endpoint, {signal:controller.signal, credentials:'omit', referrerPolicy:'no-referrer'})
    .then(response => { if (!response.ok) throw new Error('Feed indisponível'); return response.json(); })
    .then(payload => {
      const posts = normalize(payload);
      if (posts.length) grid.replaceChildren(...posts.map(card));
    })
    .catch(() => { /* Mantém o card de fallback já disponível no HTML. */ })
    .finally(() => clearTimeout(timer));
})();
