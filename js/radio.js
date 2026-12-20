/* SESF Radio player. Made by builder/radio.py: change it there, not here. */
'use strict';

const VERSION = '1.2.1';
const JOIN_MIN_LEFT = 1.5;     // joining a clip with less than this left plays the next item instead
const MAX_CATCH_UP = 3 * 3600; // a station silent for longer than this (phone asleep for hours) starts afresh

const $ = (id) => document.getElementById(id);
const deck = $('deck');
const ui = {
  icon: $('nowIcon'), station: $('nowStation'), tag: $('nowTag'), what: $('nowWhat'), dot: $('onairDot'),
  play: $('playBtn'), playIcon: $('playIcon'), pauseIcon: $('pauseIcon'),
  prev: $('prevBtn'), next: $('nextBtn'), list: $('stations'),
  now: $('now'), dots: $('dots'),
};

let DATA = null;
let tuned = 0;           // index into DATA.stations
let playing = false;
let stations = [];       // per-station programme state
let prefetcher = null;   // warms the cache for the next item
let switching = false;   // true while the player changes item, so its own 'pause' is not taken for the listener's

function hourNow() {
  const d = new Date();
  return d.getHours() + d.getMinutes() / 60;
}
function fitsTime(time, hour) {
  if (time === 'Morning') return hour >= 5 && hour < 10;
  if (time === 'Night') return hour >= 20 || hour < 5;
  return true;
}
function rand(n) { return Math.floor(Math.random() * n); }
function pickRested(S, list) {
  const from = list.slice();
  for (let i = from.length - 1; i > 0; i--) { const k = rand(i + 1); [from[i], from[k]] = [from[k], from[i]]; }
  from.sort((a, b) => (S.linedUp[a.id] || 0) - (S.linedUp[b.id] || 0));
  return from.length ? from[rand(Math.min(from.length, Math.max(2, Math.floor(from.length / 3))))] : null;
}

function newStationState(station) {
  let heard = [];
  try { heard = (localStorage.getItem('sesf-radio-heard-' + station.id) || '').split(' ').filter(Boolean); } catch (e) { /* private mode */ }
  const linedUp = {};
  heard.forEach((id, i) => { linedUp[id] = i + 1; });
  return {
    station, queue: [], current: null, startedAt: 0, linedUp, lineUps: heard.length,
    sinceID: 0, sinceAdvert: 1, sinceTalk: 0, lastSegment: '', lastSong: '',
  };
}

function lastQueued(S) {
  return S.queue.length ? S.queue[S.queue.length - 1].id : (S.current ? S.current.id : '');
}

function pickClip(S, types, everyStation) {
  const hour = hourNow();
  const last = lastQueued(S);
  const any = [];
  for (const c of DATA.clips) {
    if (c.station !== S.station.id && !(everyStation && c.station === 'ALL')) continue;
    if (!types.includes(c.type) || !fitsTime(c.time, hour) || c.id === last) continue;
    any.push(c);
  }
  return pickRested(S, any);
}

function pickSong(S) {
  const mine = DATA.songs.filter((s) => s.station === S.station.id);
  const others = mine.filter((s) => s.id !== S.lastSong);
  return pickRested(S, others.length ? others : mine);
}

function push(S, item, isSong) {
  if (!item) return;
  S.queue.push({ ...item, isSong: !!isSong });
  S.linedUp[item.id] = ++S.lineUps;
}

function addSong(S) {
  const song = pickSong(S);
  if (!song) return false;
  push(S, pickClip(S, ['Intro']), false);
  push(S, song, true);
  S.lastSong = song.id;
  const hour = hourNow();
  const made = [], general = [];
  for (const c of DATA.clips) {
    if (c.station !== S.station.id || c.type !== 'Outro' || !fitsTime(c.time, hour)) continue;
    if (c.after_song === song.id) made.push(c);
    else if (!c.after_song) general.push(c);
  }
  const useGeneral = !made.length || (general.length && Math.random() < 0.25);
  push(S, pickRested(S, useGeneral ? general : made), false);
  return true;
}

function planSegment(S) {
  if (S.sinceID >= 2 || Math.random() < 0.3) {
    push(S, pickClip(S, ['ID']), false);
    S.sinceID = 0;
  } else {
    S.sinceID++;
  }

  if (S.station.id === 'SBS') {
    const roll = Math.random();
    if (S.sinceTalk >= 3 && roll < 0.5 && S.lastSegment !== 'TalkShow') {
      DATA.clips.filter((c) => c.station === 'SBS' && c.type === 'TalkShow').forEach((c) => push(S, c, false));
      S.sinceTalk = 0;
      S.lastSegment = 'TalkShow';
    } else if (roll < 0.8 || S.lastSegment === 'Song' || !addSong(S)) {
      push(S, pickClip(S, ['News']), false);
      S.sinceTalk++;
      S.lastSegment = 'News';
    } else {
      S.sinceTalk++;
      S.lastSegment = 'Song';
    }
  } else {
    addSong(S);
    S.lastSegment = 'Song';
  }

  if (S.sinceAdvert >= 2 || (S.sinceAdvert >= 1 && Math.random() < 0.5)) {
    push(S, pickClip(S, ['ShopAdvert', 'PublicNotice', 'Advert'], true), false);
    S.sinceAdvert = 0;
  } else {
    S.sinceAdvert++;
    if (S.station.id !== 'SBS' && Math.random() < 0.75) {
      push(S, pickClip(S, ['Chatter', 'Announcement'], false), false);
    }
  }
}
function nextItem(S, at) {
  for (let tries = 0; !S.queue.length && tries < 4; tries++) planSegment(S);
  S.current = S.queue.shift() || null;
  S.startedAt = at;
  const heard = Object.keys(S.linedUp).sort((a, b) => S.linedUp[a] - S.linedUp[b]).join(' ');
  try { localStorage.setItem('sesf-radio-heard-' + S.station.id, heard); } catch (e) { /* private mode */ }
}
function catchUp(S, now) {
  if (!S.current || now - S.startedAt > MAX_CATCH_UP) nextItem(S, now);
  for (let guard = 0; S.current && now - S.startedAt >= S.current.seconds && guard < 500; guard++) {
    nextItem(S, S.startedAt + S.current.seconds);
  }
  if (!S.current) return 0;
  let into = now - S.startedAt;
  if (S.current.seconds - into < JOIN_MIN_LEFT) {
    nextItem(S, now);
    into = 0;
  }
  return into;
}

function peekNext(S) {
  for (let tries = 0; !S.queue.length && tries < 4; tries++) planSegment(S);
  return S.queue[0] || null;
}

function onAirText(S) {
  const it = S.current;
  if (!it) return 'Off air';
  if (it.isSong) return it.title;
  switch (it.type) {
    case 'ID': return 'Station ID';
    case 'News': return 'The Hourly Assurance · ' + it.host;
    case 'TalkShow': return 'Morning Compliance with Buzz and Dot';
    case 'ShopAdvert':
    case 'Advert': return 'A word from our sponsors';
    case 'PublicNotice': return 'Public notice';
    case 'Announcement':
    case 'EventBulletin': return 'Base announcement · ' + it.host;
    default: return it.host || S.station.name;
  }
}

const nowSec = () => Date.now() / 1000;

let loadId = 0;          // each new item gets a number; a late event from an older load is ignored
let errorsInRow = 0;     // items that would not load, one after another
let retryTimer = 0;
let noSignal = false;
const keepAlive = new Audio('radio-files/audio/keepalive.mp3');
keepAlive.loop = true;
keepAlive.preload = 'auto';

function startTuned(fromStart) {
  const S = stations[tuned];
  const into = fromStart ? 0 : catchUp(S, nowSec());
  if (fromStart) S.startedAt = nowSec();
  if (!S.current) { render(); return; }
  const id = ++loadId;
  clearTimeout(retryTimer);
  switching = true;
  deck.src = S.current.src;
  const jump = into > 0.25;
  deck.muted = jump;
  if (jump) deck.addEventListener('loadedmetadata', () => {
    if (id !== loadId) return;
    const sound = () => { if (id === loadId) deck.muted = false; };
    if (!isFinite(deck.duration)) { sound(); return; }
    deck.addEventListener('seeked', sound, { once: true });
    try { deck.currentTime = Math.min(into, Math.max(0, deck.duration - 0.5)); } catch (e) { sound(); }
  }, { once: true });
  const p = deck.play();
  if (p && p.catch) p.catch((e) => { if (id === loadId && e && e.name === 'NotAllowedError') stopAll(); });
  if (keepAlive.paused) keepAlive.play().catch(() => { /* the radio still plays without it */ });
  prefetchNext();
  render();
}

function prefetchNext() {
  const next = peekNext(stations[tuned]);
  if (!next) return;
  if (!prefetcher) { prefetcher = new Audio(); prefetcher.preload = 'auto'; prefetcher.muted = true; }
  if (!prefetcher.src.endsWith(next.src)) prefetcher.src = next.src;
}

function onEnded() {
  if (!playing) return;
  const S = stations[tuned];
  nextItem(S, nowSec());
  startTuned(true);
}

function onError() {
  if (!playing) return;
  errorsInRow++;
  if (errorsInRow < 3) {
    const id = loadId;
    retryTimer = setTimeout(() => { if (playing && id === loadId) onEnded(); }, 800);
    return;
  }
  noSignal = true;
  render();
  const wait = Math.min(30, 5 * (errorsInRow - 2)) * 1000;
  retryTimer = setTimeout(() => { if (playing) startTuned(false); }, wait);
}

function stopAll() {
  playing = false;
  switching = false;
  loadId++;
  clearTimeout(retryTimer);
  deck.pause();
  keepAlive.pause();
  render();
}

function play() {
  playing = true;
  errorsInRow = 0;
  noSignal = false;
  startTuned(false);
}

function pause() {
  stopAll();
}

function tune(index) {
  const to = (index + stations.length) % stations.length;
  if (to === tuned && playing) return; // already on: keep playing as it is
  tuned = to;
  $('said').textContent = stations[to].station.name;
  try { localStorage.setItem('sesf-radio-station', stations[tuned].station.id); } catch (e) { /* private mode */ }
  if (playing) { errorsInRow = 0; noSignal = false; startTuned(false); }
  else { catchUp(stations[tuned], nowSec()); render(); }
}

function render() {
  const S = stations[tuned];
  if (!S) return;
  draw(S);
  ui.icon.src = S.station.mark;
  ui.icon.alt = S.station.name + ' logo';
  ui.station.textContent = S.station.name;
  ui.tag.textContent = S.station.tag + ' · ' + S.station.host;
  ui.what.textContent = !playing ? 'Press play' : noSignal ? 'No signal · trying again' : onAirText(S);
  ui.dot.classList.toggle('live', playing);
  ui.play.setAttribute('aria-label', playing ? 'Pause' : 'Play');
  ui.playIcon.toggleAttribute('hidden', playing);   // (SVG has no .hidden property)
  ui.pauseIcon.toggleAttribute('hidden', !playing);
  [...ui.dots.children].forEach((d, i) => d.classList.toggle('on', i === tuned));
  [...ui.list.querySelectorAll('.station')].forEach((b, i) => b.setAttribute('aria-pressed', String(i === tuned)));
  document.title = playing ? onAirText(S) + ' · ' + S.station.name : 'SESF Radio';

  if ('mediaSession' in navigator) {
    const art = new URL(S.station.icon, location.href).href;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: playing ? onAirText(S) : S.station.name,
      artist: S.station.name,
      album: 'SESF Radio',
      artwork: [{ src: art, sizes: '512x512', type: 'image/png' }],
    });
    navigator.mediaSession.playbackState = playing ? 'playing' : 'paused';
  }
}
function wireSwipe() {
  const art = [ui.icon, ui.station.parentElement];
  art.forEach((el) => el.classList.add('swipe-art'));
  let x0 = 0, y0 = 0, dx = 0, tracking = false, sideways = false, id = null;
  const move = (x, fade) => art.forEach((el) => {
    el.style.transform = x ? `translateX(${x}px)` : '';
    el.style.opacity = fade == null ? '' : String(fade);
  });
  ui.now.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button, input')) return;           // taps on the buttons stay taps
    if (e.button !== 0 || e.ctrlKey) return;
    tracking = true; sideways = false; dx = 0; x0 = e.clientX; y0 = e.clientY; id = e.pointerId;
  });
  ui.now.addEventListener('pointermove', (e) => {
    if (!tracking || e.pointerId !== id) return;
    if (e.pointerType === 'mouse' && e.buttons === 0) { tracking = false; art.forEach((el) => el.classList.remove('dragging')); move(0); return; }
    dx = e.clientX - x0;
    const dy = e.clientY - y0;
    if (!sideways) {
      if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) { tracking = false; return; } // a scroll, not a swipe
      if (Math.abs(dx) < 8) return;
      sideways = true;
      ui.now.setPointerCapture(id);
      art.forEach((el) => el.classList.add('dragging'));
    }
    move(dx, 1 - Math.min(0.6, Math.abs(dx) / 400));
  });
  const end = () => {
    if (!tracking) return;
    tracking = false;
    art.forEach((el) => el.classList.remove('dragging'));
    if (!sideways) return;
    const width = ui.now.clientWidth || 300;
    if (Math.abs(dx) > Math.min(80, width * 0.22)) {
      const dir = dx < 0 ? 1 : -1;
      move(-dir * width * 0.6, 0);                    // slide the old station out...
      setTimeout(() => {
        tune(tuned + dir);
        art.forEach((el) => el.classList.add('dragging'));
        move(dir * width * 0.6, 0);                   // ...and the new one in from the other side
        requestAnimationFrame(() => requestAnimationFrame(() => {
          art.forEach((el) => el.classList.remove('dragging'));
          move(0);
        }));
      }, 160);
      if (navigator.vibrate) navigator.vibrate(12);
    } else {
      move(0);
    }
  };
  ui.now.addEventListener('pointerup', end);
  ui.now.addEventListener('pointercancel', end);
}

function wireControls() {
  ui.play.addEventListener('click', () => (playing ? pause() : play()));
  ui.prev.addEventListener('click', () => tune(tuned - 1));
  ui.next.addEventListener('click', () => tune(tuned + 1));
  deck.addEventListener('ended', onEnded);
  deck.addEventListener('error', onError);
  deck.addEventListener('pause', () => { if (playing && !switching && !deck.ended && deck.error == null) { stopAll(); } });
  deck.addEventListener('playing', () => { switching = false; errorsInRow = 0; noSignal = false; render(); });
  window.addEventListener('online', () => { if (playing && noSignal) startTuned(false); });

  if ('mediaSession' in navigator) {
    const ms = navigator.mediaSession;
    ms.setActionHandler('play', play);
    ms.setActionHandler('pause', pause);
    ms.setActionHandler('stop', pause);
    ms.setActionHandler('nexttrack', () => tune(tuned + 1));
    ms.setActionHandler('previoustrack', () => tune(tuned - 1));
    try { ms.setActionHandler('seekto', null); } catch (e) { /* not supported */ }
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });
}

async function boot() {
  const res = await fetch('radio-files/radio.json', { cache: 'no-cache' });
  DATA = await res.json();
  stations = DATA.stations.map(newStationState);
  let saved = null;
  try { saved = localStorage.getItem('sesf-radio-station'); } catch (e) { /* private mode */ }
  const found = stations.findIndex((S) => S.station.id === saved);
  tuned = found >= 0 ? found : 0;
  stations.forEach((S) => catchUp(S, nowSec()));
  buildBand();
  ui.dots.replaceChildren(...stations.map(() => document.createElement('span')));
  wireControls();
  wireSwipe();
  render();
}

boot().catch((e) => {
  ui.station.textContent = 'Could not load the stations';
  ui.what.textContent = String(e && e.message || e);
});

// ---------------------------------------------------------------- The website's own screen

const stage = $('now'), sky = $('sky'), wave = $('wave'), clock = $('clock'), soon = $('soon'), mini = $('mini'), vol = $('vol'), popBtn = $('popBtn');
const SKY = { Liberty101: 'img/bg-earth.webp', BugStomp: 'radio-files/icons/BugStomp-sky.webp', FSMB: 'img/bg-fleet.webp', SBS: 'img/bg-dss.webp' };
const COLOUR = { Liberty101: '#ffe11a', BugStomp: '#ffa21f', FSMB: '#74bdf7', SBS: '#5fe3c4' };
let pop = null;   // the pop-out window, while it is open

function buildBand() {
  ui.list.replaceChildren(...stations.map((S, i) => {
    const li = document.createElement('li'), b = document.createElement('button');
    b.className = 'station'; b.dataset.st = S.station.id;
    b.innerHTML = '<img alt="" width="58" height="58"><span class="name"></span><span class="on-now"></span>';
    b.querySelector('img').src = S.station.mark;
    b.querySelector('.name').textContent = S.station.name;
    b.addEventListener('click', () => { tune(i); if (!playing) play(); });
    li.append(b); return li;
  }));
  stations.forEach((S) => {
    const d = document.createElement('div'); d.dataset.st = S.station.id; sky.append(d);
  });
  setInterval(onNow, 4000);
}

// What every station is playing at this moment; the tuned one is left to the player.
function onNow() {
  if (document.hidden) return;
  stations.forEach((S, i) => {
    if (!(playing && i === tuned)) catchUp(S, nowSec());
    const t = ui.list.querySelectorAll('.on-now')[i], text = onAirText(S);
    if (t && t.textContent !== text) t.textContent = text;
  });
}

function draw(S) {
  const id = S.station.id, text = !playing ? 'Press play' : noSignal ? 'No signal · trying again' : onAirText(S);
  stage.dataset.st = mini.dataset.st = id;
  stage.style.setProperty('--n', tuned);
  for (const d of sky.children) {
    const on = d.dataset.st === id;
    if (on && !d.style.backgroundImage) d.style.backgroundImage = `url(${SKY[id]})`;
    d.classList.toggle('on', on);
  }
  const song = playing && S.queue.find((q) => q.isSong);
  soon.textContent = song ? 'Coming up: ' + song.title : '';
  $('miniIcon').src = S.station.mark;
  $('miniUp').firstChild.textContent = S.station.name;
  $('miniUp').lastChild.textContent = text;
  mini.classList.toggle('go', playing);
  $('miniPlay').setAttribute('aria-label', playing ? 'Pause' : 'Play');
  onNow(); drawWave(); drawPop(S, text);
}

// The shape of what is playing, filled in as it goes. Drawn a few times a second and never while hidden, so it costs a game nothing.
const time = (s) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
function drawWave() {
  if (document.hidden) return;
  const it = stations[tuned] && stations[tuned].current, w = wave.clientWidth, h = wave.clientHeight, dpr = Math.min(2, window.devicePixelRatio || 1);
  if (!it || !w) return;
  if (wave.width !== Math.round(w * dpr)) { wave.width = Math.round(w * dpr); wave.height = Math.round(h * dpr); }
  const c = wave.getContext('2d'), all = it.wave || '', n = w < 420 ? all.length / 2 : all.length, step = wave.width / n;
  const at = playing && !deck.muted ? deck.currentTime / it.seconds : 0;
  c.clearRect(0, 0, wave.width, wave.height);
  for (let i = 0; i < n; i++) {
    const v = parseInt(all[Math.floor(i * all.length / n)], 36) / 35, bar = Math.max(2 * dpr, v * wave.height);
    c.fillStyle = (i + 0.5) / n <= at ? COLOUR[stations[tuned].station.id] : playing ? '#93a3b1a0' : '#93a3b160';
    c.fillRect(i * step, (wave.height - bar) / 2, Math.max(1, step * 0.58), bar);
  }
  clock.textContent = playing && !deck.muted ? time(Math.min(deck.currentTime, it.seconds)) + ' / ' + time(it.seconds) : '';
}
deck.addEventListener('timeupdate', drawWave);
addEventListener('resize', drawWave);

// The small bar takes over when the play button is off the screen
new IntersectionObserver((e) => {
  const on = !e[0].isIntersecting && e[0].boundingClientRect.top < innerHeight / 2;
  if (!on && mini.contains(document.activeElement)) ui.play.focus({ preventScroll: true });
  mini.classList.toggle('on', on); mini.inert = !on;
}).observe(ui.play);
$('miniPlay').addEventListener('click', () => (playing ? pause() : play()));
$('miniNext').addEventListener('click', () => tune(tuned + 1));
$('miniUp').addEventListener('click', () => { scrollTo({ top: 0 }); ui.play.focus({ preventScroll: true }); });

// Keys: space plays and pauses, left and right change station
document.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.altKey || e.metaKey || e.repeat || !DATA || e.target.closest('input')) return;
  if (e.key === 'ArrowRight') tune(tuned + 1);
  else if (e.key === 'ArrowLeft') tune(tuned - 1);
  else if (e.key === ' ' && !e.target.closest('button, a')) { e.preventDefault(); if (playing) pause(); else play(); }
});

// Volume
try { const v = parseFloat(localStorage.getItem('sesf-radio-volume')); if (v >= 0 && v <= 1) vol.value = v; } catch (e) { /* private mode */ }
function setVolume(v) {
  vol.value = v; deck.volume = +vol.value;
  if (pop) pop.document.querySelector('input').value = v;
  try { localStorage.setItem('sesf-radio-volume', vol.value); } catch (e) { /* private mode */ }
}
vol.addEventListener('input', () => setVolume(vol.value));
deck.volume = +vol.value;

// The pop-out: a small window that stays on top (Chrome and Edge on a computer)
if ('documentPictureInPicture' in window) {
  popBtn.hidden = $('popTip').hidden = false;
  popBtn.addEventListener('click', async () => {
    if (pop) { pop.close(); return; }
    try { pop = await documentPictureInPicture.requestWindow({ width: 360, height: 168 }); } catch (e) { return; }
    const d = pop.document, icon = (b) => $(b).innerHTML.replace(/ (id="[^"]*"|hidden(="")?)/g, '');
    d.title = 'SESF Radio'; d.documentElement.lang = 'en';
    const css = d.createElement('style');
    css.textContent = `*{box-sizing:border-box}body{margin:0;height:100vh;display:grid;grid-template-columns:84px minmax(0,1fr);gap:0 14px;align-items:center;padding:10px 14px;background:#0b1016;color:#fff;font:400 15px/1.3 Saira,system-ui,sans-serif;border-top:4px solid var(--st);overflow:hidden}
img{width:84px;height:84px}b,span{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}b{font-size:16px}span{color:var(--st);margin-top:2px}
div{display:flex;gap:8px;align-items:center;margin-top:10px}button{width:44px;height:40px;display:grid;place-items:center;padding:0;background:#1f2b38;border:1px solid #5b7188;color:#fff;cursor:pointer}button:hover{border-color:var(--st)}
.p{width:56px;background:var(--st);border-color:var(--st);color:#0b1016}svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:2.4}.p svg{fill:currentColor;stroke:none}.p svg+svg,.go .p svg{display:none}.go .p svg+svg{display:block}
input{flex:1;min-width:0;accent-color:var(--st)}:focus-visible{outline:3px solid #3d95dc;outline-offset:2px}`;
    d.head.append(css);
    d.body.innerHTML = `<img alt=""><section><b></b><span></span><div><button aria-label="Previous station">${icon('prevBtn')}</button><button class="p">${icon('playBtn')}</button><button aria-label="Next station">${icon('nextBtn')}</button><input type="range" min="0" max="1" step="0.01" aria-label="Volume"></div></section>`;
    const [back, go, next] = d.querySelectorAll('button');
    back.onclick = () => tune(tuned - 1); next.onclick = () => tune(tuned + 1); go.onclick = () => (playing ? pause() : play());
    const v = d.querySelector('input'); v.value = vol.value; v.oninput = () => setVolume(v.value);
    pop.addEventListener('pagehide', () => { pop = null; });
    render();
  });
}
function drawPop(S, text) {
  if (!pop) return;
  const d = pop.document;
  d.body.style.setProperty('--st', COLOUR[S.station.id]);
  d.body.classList.toggle('go', playing);
  d.querySelector('img').src = new URL(S.station.mark, location.href).href;
  d.querySelector('b').textContent = S.station.name;
  d.querySelector('span').textContent = text;
  d.querySelector('.p').setAttribute('aria-label', playing ? 'Pause' : 'Play');
}

// A phone call pauses the sound, and the phone may start it again by itself: follow it
deck.addEventListener('play', () => { if (!playing && !deck.paused) play(); });

// Only one radio tab plays at a time
if ('BroadcastChannel' in window) {
  const tabs = new BroadcastChannel('sesf-radio');
  deck.addEventListener('play', () => tabs.postMessage('on'));
  tabs.onmessage = () => { if (playing) stopAll(); };
}

// While the radio plays, other pages open in a new tab so the music carries on
document.addEventListener('click', (e) => {
  const a = e.target.closest && e.target.closest('a[href]');
  if (!a || a.getAttribute('href').startsWith('#')) return;
  if (playing) a.target = '_blank'; else a.removeAttribute('target');
}, true);
