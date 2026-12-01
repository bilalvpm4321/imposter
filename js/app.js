/* ==========================================================================
   Impostor – game logic
   Flow: setup -> pass the phone (hold to reveal) -> discussion timer -> result
   ========================================================================== */
(() => {
  'use strict';

  /* ---------- Constants & helpers ---------- */

  const STORE_KEY = 'impostor.v1';
  const LIMITS = { players: [3, 15], minutes: [1, 10] };
  const SPIN_DURATION = 2200; // ms for the random-pick spin animation
  const RING = 2 * Math.PI * 100; // timer ring circumference (r = 100)

  const app = document.getElementById('app');

  const rand = n => Math.floor(Math.random() * n);
  const clamp = (v, [lo, hi]) => Math.min(hi, Math.max(lo, v));
  const shuffle = arr => {
    const out = [...arr];
    for (let i = out.length - 1; i > 0; i--) {
      const j = rand(i + 1);
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  };
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const maxImpostors = players => Math.max(1, Math.floor((players - 1) / 2));
  const fmtTime = secs => `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;

  /* ---------- Persistent settings & word history ---------- */

  const storage = {
    read() { try { return JSON.parse(localStorage.getItem(STORE_KEY)) || {}; } catch { return {}; } },
    write(data) { try { localStorage.setItem(STORE_KEY, JSON.stringify(data)); } catch { /* storage unavailable */ } }
  };

  const TURN_OPTIONS = [0, 10, 15, 20, 30];

  const saved = storage.read();
  const allCategories = Object.keys(WORDS);
  const settings = {
    players: 5, impostors: 1, minutes: 3, hint: true,
    darkMode: false, turnTime: 0, oneTimeReveal: false,
    names: [], cats: allCategories,
    ...saved.settings
  };
  settings.cats = settings.cats.filter(c => WORDS[c]);
  if (!settings.cats.length) settings.cats = allCategories;
  if (!TURN_OPTIONS.includes(settings.turnTime)) settings.turnTime = 0;
  const seen = new Set(saved.seen || []);

  const persist = () => storage.write({ settings, seen: [...seen].slice(-400) });
  const playerName = i => (settings.names[i] || '').trim() || `Player ${i + 1}`;
  const wordCount = () => settings.cats.reduce((sum, c) => sum + WORDS[c].length, 0);

  function applyTheme() {
    document.documentElement.dataset.theme = settings.darkMode ? 'dark' : 'light';
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = settings.darkMode ? '#11173b' : '#2338E8';
  }
  applyTheme();

  /* ---------- Game state ---------- */

  let game = null;
  let timerId = null;
  let settingsOpen = false;
  let onNamesScreen = false;
  let autoPassTimer = null;

  function newGame() {
    clearTimeout(autoPassTimer);
    const pool = settings.cats.flatMap(cat => WORDS[cat].map(word => ({ word, cat })));
    let fresh = pool.filter(item => !seen.has(item.word));
    if (!fresh.length) { seen.clear(); fresh = pool; }
    const pick = fresh[rand(fresh.length)];
    seen.add(pick.word);
    persist();

    const ids = shuffle([...Array(settings.players).keys()]);
    game = {
      ...pick,
      imposters: new Set(ids.slice(0, settings.impostors)),
      index: 0,
      starter: rand(settings.players),
      revealedOnce: false,
      turnOffset: 0,
      turnEndAt: 0,
      endAt: 0, total: 0, buzzed: false
    };
  }

  /* ---------- Rendering ---------- */

  function render(html, name) {
    app.className = `screen ${name}`;
    app.innerHTML = html;
    window.scrollTo(0, 0);
  }

  const stepper = (key, title, hint, value, [min, max]) => `
    <div class="row">
      <div><strong>${title}</strong><small>${hint}</small></div>
      <div class="stepper">
        <button data-action="step" data-key="${key}" data-dir="-1" aria-label="Decrease ${title}" ${value <= min ? 'disabled' : ''}>−</button>
        <output aria-label="${title}">${value}</output>
        <button data-action="step" data-key="${key}" data-dir="1" aria-label="Increase ${title}" ${value >= max ? 'disabled' : ''}>+</button>
      </div>
    </div>`;

  const gearIcon = `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="3"/>
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>
    </svg>`;

  function renderSettingsModal() {
    if (!settingsOpen) return '';
    const turnPills = TURN_OPTIONS.map(secs =>
      `<button class="pill" data-action="turn-time" data-secs="${secs}" aria-pressed="${settings.turnTime === secs}">${secs === 0 ? 'Off' : `${secs}s`}</button>`
    ).join('');

    return `
      <div class="modal-backdrop" data-action="close-backdrop">
        <div class="modal" role="dialog" aria-modal="true" aria-labelledby="settings-title">
          <div class="modal-head">
            <h2 id="settings-title">Settings</h2>
            <button class="modal-close" data-action="close-settings" aria-label="Close settings">✕</button>
          </div>
          <div class="modal-body">
            <div class="row">
              <div><strong>Dark mode</strong><small>Switch between light and dark theme</small></div>
              <button class="switch" role="switch" data-action="toggle-dark" aria-checked="${settings.darkMode}" aria-label="Dark mode"></button>
            </div>
            <div class="row row-col">
              <div><strong>Per-player turn timer</strong><small>Time limit for each player to give their hint</small></div>
              <div class="pills" role="group" aria-label="Per-player turn timer">${turnPills}</div>
            </div>
            <div class="row">
              <div><strong>One-time word reveal</strong><small>Card can only be opened once, then auto-passes to the next player</small></div>
              <button class="switch" role="switch" data-action="toggle-onetime" aria-checked="${settings.oneTimeReveal}" aria-label="One-time word reveal"></button>
            </div>
          </div>
          <button class="btn primary" data-action="close-settings">Done</button>
        </div>
      </div>`;
  }

  function setupScreen() {
    onNamesScreen = false;
    clearInterval(timerId);
    clearTimeout(autoPassTimer);
    settings.impostors = Math.min(settings.impostors, maxImpostors(settings.players));

    const chips = allCategories.map(cat =>
      `<button class="chip" data-action="cat" data-cat="${esc(cat)}" aria-pressed="${settings.cats.includes(cat)}">${esc(cat)}</button>`
    ).join('');

    render(`
      <header class="hero">
        <div class="hero-top">
          <h1>Impostor</h1>
          <button class="settings-btn" data-action="open-settings" aria-label="Open settings">
            ${gearIcon}
            <span>Settings</span>
          </button>
        </div>
        <p>Everyone gets the same secret word except one. Give hints and find the bluffer.</p>
      </header>
      <div class="sheet">
        ${stepper('players', 'Players', 'Who is playing', settings.players, LIMITS.players)}
        ${stepper('impostors', 'Impostors', `Up to ${maxImpostors(settings.players)} for this group`, settings.impostors, [1, maxImpostors(settings.players)])}
        ${stepper('minutes', 'Discussion', 'Minutes before the vote', settings.minutes, LIMITS.minutes)}
        <div class="row">
          <div><strong>Category hint for impostor</strong><small>Impostor sees the category, not the word</small></div>
          <button class="switch" role="switch" data-action="hint" aria-checked="${settings.hint}" aria-label="Category hint for impostor"></button>
        </div>
        <div class="cats-head"><h2>Categories</h2><small>${wordCount()} words in play</small></div>
        <div class="chips">${chips}</div>
        <div class="chip-tools">
          <button class="link" data-action="cats-all">Select all</button>
          <button class="link" data-action="cats-none">Clear</button>
        </div>
      </div>
      <footer class="dock">
        <button class="btn primary" data-action="enter-names" ${settings.cats.length ? '' : 'disabled'}>Enter names</button>
        ${settings.cats.length ? '' : '<small>Pick at least one category</small>'}
      </footer>
      ${renderSettingsModal()}
    `, 'setup');
  }

  function namesScreen() {
    onNamesScreen = true;
    const nameInputs = Array.from({ length: settings.players }, (_, i) =>
      `<div class="name-row">
        <label class="name-label" for="name-${i}">Player ${i + 1}</label>
        <input id="name-${i}" data-name="${i}" maxlength="20" placeholder="Enter name" value="${esc(settings.names[i] || '')}" aria-label="Name of player ${i + 1}">
      </div>`
    ).join('');

    render(`
      <header class="hero">
        <div class="hero-top">
          <button class="link back-link" data-action="quit">← Back to options</button>
          <button class="settings-btn" data-action="open-settings" aria-label="Open settings">
            ${gearIcon}
            <span>Settings</span>
          </button>
        </div>
        <h1 class="names-title">Players</h1>
        <p>Enter names for all ${settings.players} players, or leave blank for defaults.</p>
      </header>
      <div class="sheet">
        <div class="names-section">
          <div class="cats-head" style="padding-top:16px">
            <h2>Player Names</h2>
            <button class="link" data-action="clear-names" style="color:var(--accent)">Clear</button>
          </div>
          <div class="name-list">${nameInputs}</div>
        </div>
      </div>
      <footer class="dock">
        <button class="btn primary" data-action="start">Start game</button>
      </footer>
      ${renderSettingsModal()}
    `, 'setup');
    app.querySelector('#name-0')?.focus();
  }

  /** Re-render setup/names screen while keeping scroll position and focus. */
  function refreshSetup(focusSelector) {
    const y = window.scrollY;
    onNamesScreen ? namesScreen() : setupScreen();
    window.scrollTo(0, y);
    if (focusSelector) app.querySelector(focusSelector)?.focus({ preventScroll: true });
  }

  const handIcon = `
    <svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M22 34V16a4 4 0 0 1 8 0v14M30 28V12a4 4 0 0 1 8 0v18M38 30V16a4 4 0 0 1 8 0v22c0 11-6 18-16 18-8 0-12-4-17-12l-5-9a4 4 0 0 1 7-4l3 5"/>
    </svg>`;

  function passScreen() {
    clearTimeout(autoPassTimer);
    game.revealedOnce = false;
    const i = game.index;
    const last = i === settings.players - 1;
    const isImpostor = game.imposters.has(i);

    const face = isImpostor
      ? `<small>You are the</small><strong>Impostor</strong><em>${settings.hint ? `Hint: ${esc(game.cat)}` : 'No hint. Blend in.'}</em>`
      : `<small>The secret word is</small><strong>${esc(game.word)}</strong><em>Category: ${esc(game.cat)}</em>`;

    const lede = settings.oneTimeReveal
      ? 'Hold once to see your role. Letting go locks the card and passes to the next player.'
      : 'Hold the card to see your role. Let go before passing the phone on.';

    const nextLabel = settings.oneTimeReveal
      ? 'Auto-passes after reveal'
      : (last ? 'Who goes first?' : 'Hide and pass on');

    render(`
      <div class="play">
        <div class="top-bar">
          <p class="progress">Player ${i + 1} of ${settings.players}</p>
          <button class="link" data-action="quit">End game</button>
        </div>
        <h2 class="who">${esc(playerName(i))}</h2>
        <p class="lede">${lede}</p>
        <div class="reveal ${isImpostor ? 'is-impostor' : 'is-crew'}" role="button" tabindex="0" aria-label="Hold to reveal your role">
          <div class="face">${face}</div>
          <div class="cover">${handIcon}<span>Hold to reveal</span></div>
        </div>
        <button class="btn light" data-action="next" disabled>${nextLabel}</button>
      </div>
    `, 'pass');
  }

  function starterScreen() {
    const names = Array.from({ length: settings.players }, (_, i) => playerName(i));
    const listItems = names.map((n, i) => `<li class="spin-name" data-idx="${i}">${esc(n)}</li>`).join('');

    render(`
      <div class="play">
        <div class="top-bar">
          <p class="progress">Who goes first?</p>
          <button class="link" data-action="quit">End game</button>
        </div>
        <h2 class="who">🎲</h2>
        <p class="lede">Picking a random player to start…</p>
        <div class="spin-reel-wrap" aria-live="polite" aria-atomic="true">
          <ul class="spin-reel" id="spin-reel">${listItems}</ul>
        </div>
        <button class="btn light" data-action="discuss" disabled id="discuss-btn">Start discussion</button>
      </div>
    `, 'pass');

    // Animate: rapidly cycle through names, then land on starter
    const reel = document.getElementById('spin-reel');
    const btn = document.getElementById('discuss-btn');
    const whoEl = app.querySelector('.who');
    const ledeEl = app.querySelector('.lede');
    const starterIdx = game.starter;
    const items = Array.from(reel.querySelectorAll('.spin-name'));

    let current = 0;
    let interval = 80;
    let elapsed = 0;
    const target = starterIdx;

    items.forEach(el => el.classList.remove('active'));

    const spin = () => {
      items[current % items.length].classList.remove('active');
      current++;
      const idx = current % items.length;
      items[idx].classList.add('active');
      elapsed += interval;

      // Slow down as we approach the end
      if (elapsed > SPIN_DURATION * 0.6) interval = Math.min(interval * 1.12, 300);

      if (elapsed >= SPIN_DURATION) {
        // Force land on the actual winner
        items[idx].classList.remove('active');
        items[target].classList.add('active');
        whoEl.textContent = playerName(target);
        ledeEl.textContent = `${playerName(target)} starts the discussion!`;
        btn.removeAttribute('disabled');
        return;
      }
      setTimeout(spin, interval);
    };

    setTimeout(spin, 100);
  }

  function currentSpeaker() {
    return (game.starter + game.turnOffset) % settings.players;
  }

  function advanceTurn() {
    game.turnOffset += 1;
    game.turnEndAt = Date.now() + settings.turnTime * 1000;
    const speakerEl = document.getElementById('speaker-name');
    if (speakerEl) speakerEl.textContent = playerName(currentSpeaker());
  }

  function discussScreen() {
    game.total = settings.minutes * 60;
    game.endAt = Date.now() + game.total * 1000;
    game.buzzed = false;
    game.turnOffset = 0;
    game.turnEndAt = settings.turnTime ? Date.now() + settings.turnTime * 1000 : 0;

    const hasTurnTimer = settings.turnTime > 0;
    const headline = hasTurnTimer
      ? `<h2 class="who" id="speaker-name">${esc(playerName(currentSpeaker()))}</h2>`
      : `<h2 class="who">${esc(playerName(game.starter))} starts</h2>`;
    const lede = hasTurnTimer
      ? `Give your hint within ${settings.turnTime}s, then pass the turn.`
      : 'Go around the circle. Each player says one hint about the word. Then vote.';

    render(`
      <div class="play">
        <div class="top-bar">
          <p class="progress">Discussion</p>
          <button class="link" data-action="quit">End game</button>
        </div>
        ${headline}
        <p class="lede">${lede}</p>
        <div class="timer" id="timer">
          <svg viewBox="0 0 240 240" aria-hidden="true">
            <circle class="track" cx="120" cy="120" r="100"/>
            <circle class="bar" id="bar" cx="120" cy="120" r="100" stroke-dasharray="${RING}" stroke-dashoffset="0"/>
          </svg>
          <output id="time" role="timer"></output>
        </div>
        ${hasTurnTimer ? '<p class="total-time" id="total-time"></p>' : ''}
        <div class="stack">
          ${hasTurnTimer ? '<button class="btn light" data-action="next-turn">Next player →</button>' : ''}
          <button class="btn ${hasTurnTimer ? 'ghost' : 'light'}" data-action="reveal">Reveal impostor</button>
          <button class="btn ghost" data-action="add-minute">Add 1 minute</button>
        </div>
      </div>
    `, 'discuss');

    tick();
    timerId = setInterval(tick, 250);
  }

  function tick() {
    const remaining = Math.max(0, Math.ceil((game.endAt - Date.now()) / 1000));
    const time = document.getElementById('time');
    if (!time) return clearInterval(timerId);

    if (settings.turnTime > 0) {
      let turnRemaining = Math.max(0, Math.ceil((game.turnEndAt - Date.now()) / 1000));
      if (turnRemaining === 0 && remaining > 0) {
        navigator.vibrate?.([120]);
        advanceTurn();
        turnRemaining = settings.turnTime;
      }
      time.textContent = `${turnRemaining}s`;
      document.getElementById('bar').style.strokeDashoffset = RING * (1 - turnRemaining / settings.turnTime);
      const totalEl = document.getElementById('total-time');
      if (totalEl) totalEl.textContent = `Total discussion: ${fmtTime(remaining)}`;
    } else {
      time.textContent = fmtTime(remaining);
      document.getElementById('bar').style.strokeDashoffset = RING * (1 - remaining / game.total);
    }

    const done = remaining === 0;
    document.getElementById('timer').classList.toggle('done', done);
    if (done && !game.buzzed) {
      game.buzzed = true;
      navigator.vibrate?.([200, 100, 200]);
    }
  }

  function resultScreen() {
    clearInterval(timerId);
    const names = [...game.imposters].sort((a, b) => a - b).map(i => esc(playerName(i)));
    const plural = names.length > 1;

    render(`
      <div class="play">
        <p class="progress">${plural ? 'The impostors were' : 'The impostor was'}</p>
        <h2 class="who red">${names.join(' & ')}</h2>
        <div class="word-card">
          <small>The secret word was</small>
          <strong>${esc(game.word)}</strong>
          <em>${esc(game.cat)}</em>
        </div>
        <div class="stack">
          <button class="btn light" data-action="again">Play again</button>
          <button class="btn ghost" data-action="quit">Change settings</button>
        </div>
      </div>
    `, 'result');
  }

  /* ---------- Hold-to-reveal ---------- */

  function setRevealed(on) {
    const card = app.querySelector('.reveal');
    if (!card) return;
    if (on) {
      if (settings.oneTimeReveal && card.dataset.locked === 'true') return;
      card.classList.add('revealed');
      if (game) game.revealedOnce = true;
      if (!settings.oneTimeReveal) app.querySelector('[data-action="next"]')?.removeAttribute('disabled');
    } else {
      card.classList.remove('revealed');
      if (settings.oneTimeReveal && game?.revealedOnce && card.dataset.locked !== 'true') {
        card.dataset.locked = 'true';
        card.classList.add('locked');
        const coverText = card.querySelector('.cover span');
        if (coverText) coverText.textContent = 'Locked — passing on…';
        autoPassTimer = setTimeout(() => actions.next(), 450);
      }
    }
  }

  app.addEventListener('pointerdown', e => { if (e.target.closest('.reveal')) setRevealed(true); });
  ['pointerup', 'pointercancel'].forEach(type => window.addEventListener(type, () => setRevealed(false)));
  app.addEventListener('contextmenu', e => { if (e.target.closest('.reveal')) e.preventDefault(); });
  app.addEventListener('keydown', e => {
    if (e.key === 'Escape' && settingsOpen) { actions['close-settings'](); return; }
    if (e.target.closest('.reveal') && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); setRevealed(true); }
  });
  app.addEventListener('keyup', e => {
    if (e.target.closest('.reveal') && (e.key === ' ' || e.key === 'Enter')) setRevealed(false);
  });
  window.addEventListener('blur', () => setRevealed(false));

  /* ---------- Actions ---------- */

  const actions = {
    'open-settings'() {
      if (settingsOpen) return;
      settingsOpen = true;
      app.insertAdjacentHTML('beforeend', renderSettingsModal());
    },
    'close-settings'() {
      settingsOpen = false;
      app.querySelector('.modal-backdrop')?.remove();
    },
    'close-backdrop'(el, e) {
      if (e.target === el) actions['close-settings']();
    },
    'toggle-dark'(el) {
      settings.darkMode = !settings.darkMode;
      applyTheme();
      persist();
      el.setAttribute('aria-checked', String(settings.darkMode));
    },
    'turn-time'(el) {
      settings.turnTime = Number(el.dataset.secs);
      persist();
      app.querySelectorAll('.pills .pill').forEach(pill => {
        pill.setAttribute('aria-pressed', String(Number(pill.dataset.secs) === settings.turnTime));
      });
    },
    'toggle-onetime'(el) {
      settings.oneTimeReveal = !settings.oneTimeReveal;
      persist();
      el.setAttribute('aria-checked', String(settings.oneTimeReveal));
    },
    step(el) {
      const { key, dir } = el.dataset;
      const range = key === 'impostors' ? [1, maxImpostors(settings.players)] : LIMITS[key];
      settings[key] = clamp(settings[key] + Number(dir), range);
      persist();
      refreshSetup(`[data-action="step"][data-key="${key}"][data-dir="${dir}"]:not(:disabled)`);
    },
    hint() { settings.hint = !settings.hint; persist(); refreshSetup('[data-action="hint"]'); },
    cat(el) {
      const cat = el.dataset.cat;
      settings.cats = settings.cats.includes(cat) ? settings.cats.filter(c => c !== cat) : [...settings.cats, cat];
      persist();
      refreshSetup(`[data-cat="${CSS.escape(cat)}"]`);
    },
    'cats-all'() { settings.cats = [...allCategories]; persist(); refreshSetup(); },
    'cats-none'() { settings.cats = []; persist(); refreshSetup(); },
    'enter-names': namesScreen,
    'clear-names'() { settings.names = []; persist(); namesScreen(); },
    start() { newGame(); passScreen(); },
    next() {
      game.index += 1;
      game.index < settings.players ? passScreen() : starterScreen();
    },
    'next-turn'() { advanceTurn(); tick(); },
    'add-minute'() { game.endAt += 60000; game.total += 60; game.buzzed = false; tick(); },
    reveal: resultScreen,
    again() { newGame(); passScreen(); },
    discuss: discussScreen,
    quit: setupScreen
  };

  app.addEventListener('click', e => {
    const el = e.target.closest('[data-action]');
    if (el && !el.disabled) actions[el.dataset.action]?.(el, e);
  });

  app.addEventListener('input', e => {
    const index = e.target.dataset.name;
    if (index === undefined) return;
    settings.names[Number(index)] = e.target.value;
    persist();
  });

  /* ---------- Boot ---------- */

  setupScreen();

  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('sw.js').catch(() => { /* offline support is optional */ });
  }
})();
