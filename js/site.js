const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];

// Phone menu
const menu = $('.menu'), nav = $('#nav');
const toggle = on => { nav.classList.toggle('open', on); menu.setAttribute('aria-expanded', on); menu.textContent = on ? 'Close' : 'Menu'; };
menu.onclick = () => toggle(!nav.classList.contains('open'));
document.addEventListener('click', e => { if (nav.classList.contains('open') && !e.target.closest('.top')) toggle(false); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && nav.classList.contains('open')) { toggle(false); menu.focus(); } });

// Discord member and online counts, read from the public invite (stays hidden if Discord does not answer)
const lives = $$('.live[hidden]');
if (lives.length) fetch('https://discord.com/api/v10/invites/vb37pDcvXy?with_counts=true').then(r => r.ok ? r.json() : Promise.reject()).then(d => {
  const m = d.approximate_member_count, o = d.approximate_presence_count; if (!m || !o) return;
  lives.forEach(l => { $('span', l).innerHTML = `<b>${m.toLocaleString()}</b> members, <b>${o.toLocaleString()}</b> online now`; l.hidden = false; });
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
  // Long lists (the posters) open 24 at a time
  const more = $('.showmore', box), STEP = 24; let room = STEP;
  const trim = () => {
    if (!more) return;
    const L = $$('.poster:not(.off)', box); L.forEach((x, n) => x.classList.toggle('later', n >= room));
    more.hidden = L.length <= room; more.textContent = `Show more (${L.length - room} left)`;
  };
  if (more) more.onclick = () => { const n = room; room += STEP; trim(); $$('.poster:not(.off)', box)[n].focus({ preventScroll: true }); };
  const set = (f, save) => {
    const b = $(`.chips [data-f="${CSS.escape(f)}"]`, box); if (!b) return;
    $$('.chips button', box).forEach(x => x.setAttribute('aria-pressed', x === b));
    $$('[data-cat]', box).forEach(x => x.classList.toggle('off', f !== 'all' && x.dataset.cat !== f)); room = STEP; trim();
    if (save) history.replaceState(null, '', f === 'all' ? location.pathname : '#' + f);
  };
  $('.chips', box).onclick = e => { const b = e.target.closest('button'); if (!b) return; set(b.dataset.f, true);
    b.scrollIntoView({ block: 'nearest', inline: 'center' });
    if (box.getBoundingClientRect().top < 0) scrollTo({ top: box.getBoundingClientRect().top + scrollY - 69, behavior: 'instant' }); };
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
  let x0 = null, y0;
  d.addEventListener('touchstart', e => { x0 = e.touches.length === 1 ? e.touches[0].clientX : null; y0 = e.touches[0].clientY; }, { passive: true });
  d.addEventListener('touchend', e => {
    if (x0 === null || (window.visualViewport && visualViewport.scale > 1.05)) return; // leave pinch-zoomed posters alone
    const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0; x0 = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > 1.5 * Math.abs(dy)) show(i + (dx < 0 ? 1 : -1));
  }, { passive: true });
  d.onkeydown = e => { if (e.key === 'ArrowLeft') show(i - 1); if (e.key === 'ArrowRight') show(i + 1); };
}

// Long unit files start folded on phones
if (matchMedia('(max-width:860px)').matches) $$('.unit .prose').forEach(p => {
  if (p.scrollHeight < 620) return;
  const b = document.createElement('button'); b.className = 'expand'; p.classList.add('clamp');
  const label = () => { const shut = p.classList.contains('clamp'); b.textContent = shut ? 'Read the full file' : 'Show less'; b.setAttribute('aria-expanded', !shut); };
  b.onclick = () => { if (!p.classList.toggle('clamp')) return label(); label(); p.closest('.unit').scrollIntoView({ behavior: 'instant' }); };
  p.addEventListener('focusin', () => { p.classList.remove('clamp'); label(); });
  label(); p.after(b);
});
// Close the jump list after choosing a section
$$('.toc a').forEach(a => a.addEventListener('click', () => a.closest('details').open = false));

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
