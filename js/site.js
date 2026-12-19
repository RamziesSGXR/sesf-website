const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];

// Phone menu
const menu = $('.menu'), nav = $('#nav');
menu.onclick = () => menu.setAttribute('aria-expanded', nav.classList.toggle('open'));

// Discord online count (needs the server widget switched on; stays hidden otherwise)
const live = $('.live');
if (live) fetch('https://discord.com/api/guilds/1208840911392477268/widget.json').then(r => r.ok ? r.json() : Promise.reject()).then(d => {
  if (!d.presence_count) return;
  $('b', live).textContent = d.presence_count.toLocaleString(); live.hidden = false;
}).catch(() => {});

// Videos load from YouTube only when played
$$('.video').forEach(a => a.addEventListener('click', e => {
  if (e.ctrlKey || e.metaKey || location.protocol === 'file:') return; // YouTube refuses embeds on local files
  e.preventDefault();
  const f = document.createElement('iframe');
  f.src = `https://www.youtube-nocookie.com/embed/${a.dataset.yt}?autoplay=1`;
  f.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture'; f.allowFullscreen = true; f.title = a.textContent.trim();
  f.referrerPolicy = 'strict-origin-when-cross-origin';
  const box = document.createElement('div'); box.className = 'video'; box.append(f); a.replaceWith(box);
}));

// Filters, linkable as posters.html#award
const box = $('.filterable');
if (box) {
  const set = (f, save) => {
    const b = $(`.chips [data-f="${CSS.escape(f)}"]`, box); if (!b) return;
    $$('.chips button', box).forEach(x => x.setAttribute('aria-pressed', x === b));
    $$('[data-cat]', box).forEach(x => x.classList.toggle('off', f !== 'all' && x.dataset.cat !== f));
    if (save) history.replaceState(null, '', f === 'all' ? location.pathname : '#' + f);
  };
  $('.chips', box).onclick = e => { const b = e.target.closest('button'); if (b) set(b.dataset.f, true); };
  const go = () => set(location.hash.slice(1) || 'all'); go(); addEventListener('hashchange', go);
}

// Poster viewer
if ($('.poster')) {
  const d = document.createElement('dialog'); d.setAttribute('aria-label', 'Poster viewer');
  d.innerHTML = '<button class="p" aria-label="Previous poster">‹</button><img alt=""><button class="n" aria-label="Next poster">›</button><p></p><button class="x" aria-label="Close">×</button>';
  document.body.append(d);
  let list = [], i = 0;
  const show = n => { i = (n + list.length) % list.length; const a = list[i], t = $('img', a).alt; const im = $('img', d); im.src = a.href; im.alt = t; $('p', d).textContent = `${t} (${i + 1} of ${list.length})`; };
  $$('.poster').forEach(a => a.addEventListener('click', e => { if (e.ctrlKey || e.metaKey) return; e.preventDefault(); list = $$('.poster:not(.off)'); show(list.indexOf(a)); d.showModal(); }));
  d.onclick = e => { if (e.target.closest('.p')) show(i - 1); else if (e.target.closest('.n')) show(i + 1); else if (e.target.tagName !== 'IMG') d.close(); };
  d.onkeydown = e => { if (e.key === 'ArrowLeft') show(i - 1); if (e.key === 'ArrowRight') show(i + 1); };
}

// Reinforce stratagem
const strat = $('.strat');
if (strat) {
  const code = 'UDRLU', cells = $$('.code i'), msg = $('.msg'); let at = 0, seen = false;
  new IntersectionObserver(e => seen = e[0].isIntersecting, { threshold: .6 }).observe(strat);
  const press = k => {
    if (at >= code.length) at = 0;
    at = k === code[at] ? at + 1 : k === code[0] ? 1 : 0;
    cells.forEach((c, n) => c.classList.toggle('on', n < at)); msg.textContent = '';
    if (at === code.length) { msg.textContent = 'Stratagem accepted. Opening Discord.'; setTimeout(() => location.href = $('a.btn', strat).href, 900); }
  };
  $('.pad').onclick = e => { const b = e.target.closest('button'); if (b) press(b.dataset.k); };
  addEventListener('keydown', e => {
    const k = { ArrowUp: 'U', ArrowDown: 'D', ArrowLeft: 'L', ArrowRight: 'R' }[e.key];
    if (k && seen && !$('dialog[open]')) { e.preventDefault(); press(k); }
  });
}
