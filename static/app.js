/* ArticleSalad: cat clocks and alarms, step check-off, rolodex, dashboard.
   Plain browser JavaScript with no libraries. Saved state (alarms, checked
   steps, prep items) lives in this browser's localStorage only. */
(() => {
  'use strict';

  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode: state just won't persist */ } },
    del(k) { try { localStorage.removeItem(k); } catch { /* ignore */ } },
  };
  const pad2 = n => String(n).padStart(2, '0');
  const iso = d => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const halves = x => (Math.floor(x) || (x % 1 ? '' : '0')) + (x % 1 ? '½' : '');
  const clockTime = ms => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

  /* ---------------------------------------------------------- sound */
  let audio = null;
  function wakeAudio() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!audio && AC) audio = new AC();
    if (audio && audio.state === 'suspended') audio.resume();
  }
  ['pointerdown', 'keydown'].forEach(t => document.addEventListener(t, wakeAudio, { passive: true }));

  function meow(delay = 0) { // a synthesized meow: rising then falling sawtooth through a sweeping filter
    if (!audio) return;
    const t = audio.currentTime + delay;
    const o = audio.createOscillator(), f = audio.createBiquadFilter(), g = audio.createGain();
    o.type = 'sawtooth'; f.type = 'bandpass'; f.Q.value = 3;
    o.frequency.setValueAtTime(480, t);
    o.frequency.exponentialRampToValueAtTime(880, t + 0.18);
    o.frequency.exponentialRampToValueAtTime(380, t + 0.7);
    f.frequency.setValueAtTime(900, t);
    f.frequency.exponentialRampToValueAtTime(2400, t + 0.18);
    f.frequency.exponentialRampToValueAtTime(700, t + 0.7);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.6, t + 0.06);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.75);
    o.connect(f); f.connect(g); g.connect(audio.destination);
    o.start(t); o.stop(t + 0.8);
  }

  /* ---------------------------------------------------------- artwork */
  const CAT = `<svg viewBox="0 0 100 190" aria-hidden="true">
    <g class="cc-tail"><path d="M50 128 C43 148 58 162 50 184" stroke="#111" stroke-width="8" fill="none" stroke-linecap="round"/></g>
    <path d="M21 32 L26 3 L44 20 Z M79 32 L74 3 L56 20 Z" fill="#111"/>
    <path d="M27 11 L29 22 L37 19 Z M73 11 L71 22 L63 19 Z" fill="#c8102e"/>
    <rect x="22" y="56" width="56" height="78" rx="26" fill="#111"/>
    <ellipse cx="22" cy="100" rx="5" ry="8" fill="#fff"/><ellipse cx="78" cy="100" rx="5" ry="8" fill="#fff"/>
    <ellipse cx="50" cy="34" rx="31" ry="25" fill="#111"/>
    <ellipse cx="38" cy="30" rx="10" ry="11" fill="#fff"/><ellipse cx="62" cy="30" rx="10" ry="11" fill="#fff"/>
    <g class="cc-pupils"><ellipse cx="38" cy="31" rx="3.5" ry="7" fill="#111"/><ellipse cx="62" cy="31" rx="3.5" ry="7" fill="#111"/></g>
    <path d="M47 41 L53 41 L50 45 Z" fill="#e3a52b"/>
    <path d="M37 47 Q50 57 63 47 Q50 51 37 47 Z" fill="#fff"/>
    <path d="M30 44 L13 40 M30 47 L13 49 M70 44 L87 40 M70 47 L87 49" stroke="#fff" stroke-width="1"/>
    <path d="M40 58 L50 63 L40 68 Z M60 58 L50 63 L60 68 Z" fill="#c8102e"/><circle cx="50" cy="63" r="2.5" fill="#c8102e"/>
    <circle cx="50" cy="96" r="23" fill="#fbf6e9" stroke="#c9ced3" stroke-width="3"/>
    <path d="M50 75v5 M50 112v5 M29 96h5 M66 96h5" stroke="#111" stroke-width="2"/>
    <text class="cc-next" x="50" y="109" text-anchor="middle" font-size="7" font-family="monospace" font-weight="700" fill="#c8102e"></text>
    <line class="cc-h" x1="50" y1="96" x2="50" y2="84" stroke="#111" stroke-width="3.5" stroke-linecap="round"/>
    <line class="cc-m" x1="50" y1="96" x2="50" y2="78" stroke="#111" stroke-width="2.2" stroke-linecap="round"/>
    <line class="cc-s" x1="50" y1="99" x2="50" y2="76" stroke="#c8102e" stroke-width="1"/>
    <circle cx="50" cy="96" r="2.2" fill="#c8102e"/>
  </svg>`;

  const DANCER = `<svg viewBox="0 0 60 120" aria-hidden="true">
    <ellipse cx="30" cy="114" rx="22" ry="5" fill="#c3c9ce" stroke="#5f666b" stroke-width="1.5"/>
    <path class="dn-leg-l" d="M24 72 L20 104 L11 110 L27 110 L28 103 L30 76 Z" fill="#fff" stroke="#111" stroke-width="1.5"/>
    <path d="M36 72 L40 104 L49 110 L33 110 L32 103 L30 76 Z" fill="#fff" stroke="#111" stroke-width="1.5"/>
    <path d="M11 110 h16 v3 h-16 Z M33 110 h16 v3 h-16 Z" fill="#111"/>
    <g class="dn-hips">
      <path d="M38 46 L47 57 L39 66" fill="none" stroke="#111" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M38 46 L47 57 L39 66" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M20 44 Q30 40 40 44 L38 74 L22 74 Z" fill="#fff" stroke="#111" stroke-width="1.5"/>
      <path d="M26 44 L30 55 L34 44 Z" fill="#e6b48a" stroke="#111" stroke-width="1"/>
      <path d="M23 44 L19 35 L28 42 M37 44 L41 35 L32 42" fill="#fff" stroke="#c8102e" stroke-width="2"/>
      <rect x="21.5" y="65" width="17" height="4.5" fill="#e3a52b" stroke="#111" stroke-width="1"/>
      <circle cx="30" cy="67.2" r="1.6" fill="#c8102e"/>
      <g class="dn-arm">
        <path d="M22 46 L14 35 L11 22" fill="none" stroke="#111" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M22 46 L14 35 L11 22" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
        <circle cx="11" cy="20" r="2.6" fill="#e6b48a" stroke="#111" stroke-width="1"/>
      </g>
      <rect x="27" y="36" width="6" height="6" fill="#e6b48a"/>
      <circle cx="30" cy="30" r="8" fill="#e6b48a" stroke="#111" stroke-width="1"/>
      <path d="M21 31 Q18 16 31 14 Q44 13 41 25 L38 24 Q34 19 26 22 Q23 24 22.5 31 Z" fill="#111"/>
      <path d="M22 27 h2 v7 h-2 Z M36 27 h2 v7 h-2 Z" fill="#111"/>
      <path d="M27 34.5 Q30 36.5 33 33.5" stroke="#111" fill="none" stroke-width="1"/>
    </g>
  </svg>`;

  $$('[data-catclock]').forEach(b => { b.innerHTML = CAT; b.addEventListener('click', openPanel); });
  $$('[data-dancer]').forEach(s => { s.innerHTML = DANCER; });

  /* ---------------------------------------------------------- alarms */
  let alarms = store.get('as:alarms', []);
  function saveAlarms() { alarms.sort((a, b) => a.at - b.at); store.set('as:alarms', alarms); renderAlarms(); }
  window.addEventListener('storage', e => { if (e.key === 'as:alarms') { alarms = store.get('as:alarms', []); renderAlarms(); } });

  function addAlarm(at, label) {
    wakeAudio();
    alarms.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), at, label: label || 'Cat clock alarm' });
    saveAlarms();
    if ('Notification' in window && Notification.permission === 'default') {
      try { const p = Notification.requestPermission(); if (p && p.catch) p.catch(() => {}); } catch { /* old browsers */ }
    }
  }

  function renderAlarms() {
    const items = alarms.length
      ? alarms.map(a => `<li><span><b>${clockTime(a.at)}</b> ${esc(a.label)}</span><button type="button" data-del="${a.id}" aria-label="Delete alarm">✕</button></li>`).join('')
      : '<li class="empty">No alarms set. The cats are napping.</li>';
    $$('.alarm-list').forEach(ul => { ul.innerHTML = items; });
  }

  function countdown(ms) {
    if (ms <= 0) return 'now';
    const t = Math.ceil(ms / 1000), h = Math.floor(t / 3600), m = Math.floor(t % 3600 / 60), s = t % 60;
    return h ? `${h}:${pad2(m)}:${pad2(s)}` : `${m}:${pad2(s)}`;
  }

  const panel = $('#alarm-panel');
  function openPanel() { wakeAudio(); panel.hidden = false; panel.querySelector('input[name="label"]').focus(); }
  $('[data-close]', panel).addEventListener('click', () => { panel.hidden = true; });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') panel.hidden = true; });
  $$('.open-alarms').forEach(b => b.addEventListener('click', openPanel));
  $$('.test-meow').forEach(b => b.addEventListener('click', () => { wakeAudio(); meow(0); meow(0.9); }));
  $('#alarm-form').addEventListener('submit', e => {
    e.preventDefault();
    const f = e.target.elements;
    const mins = parseFloat(f.mins.value);
    let when = null;
    if (mins > 0) when = Date.now() + mins * 60000;
    else if (f.at.value) {
      const [h, m] = f.at.value.split(':').map(Number), d = new Date();
      d.setHours(h, m, 0, 0);
      if (d <= new Date()) d.setDate(d.getDate() + 1);
      when = d.getTime();
    }
    if (!when) { f.mins.focus(); return; }
    addAlarm(when, f.label.value.trim());
    e.target.reset();
  });

  let ringing = null, ringLoop = 0, ringStop = 0;
  const baseTitle = document.title;
  function startRing(a, now) {
    ringing = a;
    const late = now - a.at > 90000 ? ` (was due ${clockTime(a.at)})` : '';
    $('#alarm-ring .ring-label').textContent = a.label + late;
    $('#alarm-ring').hidden = false;
    document.body.classList.add('ringing');
    const ring = () => { meow(0); meow(0.9); document.title = document.title === baseTitle ? `🐈 ${a.label}` : baseTitle; };
    ring();
    ringLoop = setInterval(ring, 2500);
    ringStop = setTimeout(() => clearInterval(ringLoop), 5 * 60000); // quiet after 5 min; the banner stays
    if ('Notification' in window && Notification.permission === 'granted') {
      try { new Notification(`🐈 ${a.label}`, { body: 'Cat clock alarm', tag: a.id }); } catch { /* ignore */ }
    }
  }
  function stopRing() {
    clearInterval(ringLoop); clearTimeout(ringStop);
    ringing = null; document.title = baseTitle;
    $('#alarm-ring').hidden = true; document.body.classList.remove('ringing');
  }
  $('#alarm-ring').addEventListener('click', e => {
    const act = e.target.closest('[data-ring]'); if (!act || !ringing) return;
    const a = ringing; stopRing();
    if (act.dataset.ring === 'snooze') addAlarm(Date.now() + 5 * 60000, a.label);
  });

  function tick() {
    const now = new Date(), ms = now.getTime();
    const s = now.getSeconds(), m = now.getMinutes() + s / 60, h = now.getHours() % 12 + m / 60;
    const label = alarms[0] ? countdown(alarms[0].at - ms) : '';
    $$('[data-catclock]').forEach(el => {
      const dir = el.dataset.catclock === 'backwards' ? -1 : 1;
      [['.cc-h', h * 30], ['.cc-m', m * 6], ['.cc-s', s * 6]].forEach(([sel, deg]) => {
        const hand = el.querySelector(sel);
        if (hand) hand.setAttribute('transform', `rotate(${dir * deg} 50 96)`);
      });
      const t = el.querySelector('.cc-next'); if (t) t.textContent = label;
    });
    if (!ringing) {
      const due = alarms.find(a => a.at <= ms);
      if (due) { alarms = alarms.filter(a => a !== due); saveAlarms(); startRing(due, ms); }
    }
  }

  /* ---------------------------------------------------------- clicks shared by pages */
  document.addEventListener('click', e => {
    const del = e.target.closest('[data-del]');
    if (del) { alarms = alarms.filter(a => a.id !== del.dataset.del); saveAlarms(); return; }

    const timer = e.target.closest('button.timer');
    if (timer) {
      const card = timer.closest('[data-title]'), li = timer.closest('li.step');
      const lead = li && li.querySelector('.txt b');
      const label = [card && card.dataset.title, li && `Step ${+li.dataset.step + 1}${lead ? ': ' + lead.textContent.replace(/\.$/, '') : ''}`]
        .filter(Boolean).join(' · ');
      const at = Date.now() + +timer.dataset.min * 60000;
      addAlarm(at, label);
      const was = timer.textContent;
      timer.textContent = `⏲ set for ${clockTime(at)}`;
      setTimeout(() => { timer.textContent = was; }, 2500);
      return;
    }

    const tri = e.target.closest('li.tri');
    if (tri && !e.target.closest('a')) {
      const s = (+tri.dataset.s + 1) % 3;
      tri.dataset.s = s;
      s ? store.set(tri.dataset.key, s) : store.del(tri.dataset.key);
    }
  });

  /* ---------------------------------------------------------- recipe steps */
  function initSteps() {
    const card = $('article[data-slug]'); if (!card) return;
    const steps = $$('li.step', card); if (!steps.length) return;
    const key = 'as:steps:' + card.dataset.slug, bar = $('.stepbar', card);
    const WORD = ['not started', 'half done', 'done'];
    let st = store.get(key, []);
    bar.hidden = false;

    function paint() {
      let cur = -1;
      steps.forEach((li, i) => {
        const s = st[i] || 0;
        li.dataset.s = s;
        $('.box', li).setAttribute('aria-label', `Step ${i + 1}: ${WORD[s]}. Click to change.`);
        if (cur < 0 && s < 2) cur = i;
        li.classList.toggle('current', i === cur);
      });
      const score = steps.reduce((a, _, i) => a + (st[i] || 0), 0) / 2;
      $('.progress-text', bar).textContent = `${halves(score)} of ${steps.length} steps`;
      $('.progress-fill', bar).style.width = `${score / steps.length * 100}%`;
      return cur;
    }
    const save = () => { st.some(Boolean) ? store.set(key, st) : store.del(key); };
    const show = i => { if (i >= 0) steps[i].scrollIntoView({ block: 'center', behavior: 'smooth' }); };

    card.addEventListener('click', e => {
      if (e.target.closest('button.timer, a')) return;
      const li = e.target.closest('li.step'); if (!li) return;
      const i = +li.dataset.step;
      st[i] = ((st[i] || 0) + 1) % 3;
      save(); paint();
    });

    let resetArmed = 0;
    bar.addEventListener('click', e => {
      const b = e.target.closest('[data-act]'); if (!b) return;
      const cur = paint();
      switch (b.dataset.act) {
        case 'next': if (cur >= 0) { st[cur] = 2; save(); show(paint()); } break;
        case 'half': if (cur >= 0) { st[cur] = 1; save(); paint(); } break;
        case 'focus': {
          const on = document.body.classList.toggle('focus-mode');
          b.setAttribute('aria-pressed', on); show(cur); break;
        }
        case 'reset':
          if (resetArmed) { clearTimeout(resetArmed); resetArmed = 0; st = []; save(); paint(); b.textContent = 'Reset'; }
          else { b.textContent = 'Sure? Click again'; resetArmed = setTimeout(() => { resetArmed = 0; b.textContent = 'Reset'; }, 3000); }
          break;
      }
    });
    paint();
  }

  /* ---------------------------------------------------------- rolodex */
  function initRolodex() {
    const r = $('.rolodex'); if (!r) return;
    const cards = $$('.rcard', r); if (!cards.length) return;
    r.classList.add('js');
    let i = 0, lastWheel = 0;
    function show(n, dir) {
      i = (n + cards.length) % cards.length;
      cards.forEach((c, k) => { c.classList.toggle('on', k === i); c.classList.remove('flip-fwd', 'flip-back'); });
      void cards[i].offsetWidth; // restart the flip animation
      cards[i].classList.add(dir < 0 ? 'flip-back' : 'flip-fwd');
      $$('.rtabs button', r).forEach(b => b.classList.toggle('on', b.dataset.letter === cards[i].dataset.letter));
      $('.rcount', r).textContent = `card ${i + 1} of ${cards.length}`;
    }
    $('.rprev', r).addEventListener('click', () => show(i - 1, -1));
    $('.rnext', r).addEventListener('click', () => show(i + 1, 1));
    $$('.rtabs button', r).forEach(b => b.addEventListener('click', () => {
      const k = cards.findIndex(c => c.dataset.letter === b.dataset.letter);
      if (k >= 0) show(k, k >= i ? 1 : -1);
    }));
    $('.rstage', r).addEventListener('wheel', e => {
      if (Math.abs(e.deltaY) < 4) return;
      e.preventDefault();
      const now = Date.now(); if (now - lastWheel < 260) return; lastWheel = now;
      show(i + Math.sign(e.deltaY), Math.sign(e.deltaY));
    }, { passive: false });
    r.addEventListener('keydown', e => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); show(i + 1, 1); }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); show(i - 1, -1); }
    });
    show(0, 1);
  }

  /* ---------------------------------------------------------- dashboard */
  function initDashboard() {
    const node = $('#data'); if (!node) return;
    const D = JSON.parse(node.textContent);
    const SEASON_OF = ['winter', 'winter', 'spring', 'spring', 'spring', 'summer', 'summer', 'summer', 'fall', 'fall', 'fall', 'winter'];
    const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
    const startOfWeek = d => addDays(new Date(d.getFullYear(), d.getMonth(), d.getDate()), -((d.getDay() + 6) % 7));
    const fmt = (d, o) => d.toLocaleDateString(undefined, o);
    const on = d => { const k = iso(d), dow = (d.getDay() + 6) % 7; return D.plan.filter(e => (e.date ? e.date === k : e.dow === dow)); };
    const entry = e => `<span class="slot">${esc(e.slot)}</span>${e.recipe ? `<a href="recipes/${esc(e.recipe)}.html">${esc(e.text)}</a>` : esc(e.text)}`;
    const link = r => `<li><a href="recipes/${esc(r.slug)}.html">${esc(r.title)}</a>${r.time ? ` <small>· ${esc(r.time)}</small>` : ''}</li>`;
    let monday = startOfWeek(new Date());

    function render() {
      const today = iso(new Date());
      $('#week').innerHTML = Array.from({ length: 7 }, (_, i) => {
        const d = addDays(monday, i), items = on(d);
        return `<div class="day${iso(d) === today ? ' today' : ''}${i > 4 ? ' weekend' : ''}">
          <h4><span>${fmt(d, { weekday: 'short' })}</span><span>${fmt(d, { month: 'short', day: 'numeric' })}</span></h4>
          <ul>${items.map(e => `<li class="slot-${esc(e.slot)}">${entry(e)}</li>`).join('') || '<li class="empty">–</li>'}</ul></div>`;
      }).join('');
      $('.week-label').textContent = 'Week of ' + fmt(monday, { month: 'long', day: 'numeric', year: 'numeric' });

      const sat = addDays(monday, 5), sun = addDays(monday, 6);
      $('.weekend-label').textContent = `${fmt(sat, { month: 'short', day: 'numeric' })} – ${fmt(sun, { month: 'short', day: 'numeric' })}`;
      const prep = [sat, sun].flatMap(d => on(d).filter(e => e.slot === 'prep' || e.slot === 'shop').map(e => ({ e, d })));
      $('#weekend').innerHTML = prep.length ? prep.map(({ e, d }) => {
        const key = `as:prep:${iso(d)}:${e.text}`;
        return `<li class="tri slot-${esc(e.slot)}" data-key="${esc(key)}" data-s="${store.get(key, 0)}"><button type="button" class="box" aria-label="Not started, half done, done"></button><span class="txt"><span class="dow">${fmt(d, { weekday: 'short' })}</span>${entry(e)}</span></li>`;
      }).join('') : '<li class="empty">Nothing planned. Add prep lines to plan.txt.</li>';
      const ideas = D.recipes.filter(r => r.tags.includes('prep') || r.tags.includes('make-ahead'));
      $('#prep-ideas').innerHTML = ideas.length ? ideas.map(link).join('') : '<li class="empty">Tag a recipe <code>make-ahead</code> to list it here.</li>';

      const season = SEASON_OF[addDays(monday, 3).getMonth()];
      $('.season-label').textContent = season[0].toUpperCase() + season.slice(1);
      $('#produce').innerHTML = (D.seasonal[season] || []).map(p => `<li>${esc(p)}</li>`).join('');
      const sr = D.recipes.filter(r => r.season.includes(season) || r.season.includes('all'));
      $('#season-recipes').innerHTML = sr.length ? sr.map(link).join('') : '<li class="empty">No recipes for this season yet.</li>';
    }
    $('.wk-prev').addEventListener('click', () => { monday = addDays(monday, -7); render(); });
    $('.wk-next').addEventListener('click', () => { monday = addDays(monday, 7); render(); });
    $('.wk-today').addEventListener('click', () => { monday = startOfWeek(new Date()); render(); });
    render();
  }

  renderAlarms();
  initSteps();
  initRolodex();
  initDashboard();
  tick();
  setInterval(tick, 1000);
  document.addEventListener('visibilitychange', tick);
})();
