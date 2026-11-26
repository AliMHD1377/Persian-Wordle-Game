/*
 * وردل فارسی — رابط کاربری و مدیریت وضعیت
 */
(function () {
  'use strict';

  var Core = window.WordleCore;
  var DATA = window.PERSIAN_WORDLE || {};
  // answers: واژه‌های پرکاربرد که به‌عنوان کلمه‌ی معما انتخاب می‌شوند
  // allowed: هر واژه‌ای که به‌عنوان حدس پذیرفته می‌شود (شامل answers)
  var ANSWERS = Array.isArray(DATA.answers)
    ? DATA.answers.slice()
    : (Array.isArray(DATA.words) ? DATA.words.slice() : []);
  var ALLOWED = Array.isArray(DATA.allowed) ? DATA.allowed.slice() : ANSWERS.slice();
  var VALID = {};
  ALLOWED.forEach(function (w) { VALID[Core.normalize(w)] = true; });

  var TITLE = 'وردل فارسی';
  var KEY = {
    mode: 'wfa:mode',
    daily: 'wfa:daily:',
    free: 'wfa:free',
    stats: 'wfa:stats'
  };

  var KEYBOARD_ROWS = [
    ['ض', 'ص', 'ث', 'ق', 'ف', 'غ', 'ع', 'ه', 'خ', 'ح', 'ج', 'چ'],
    ['ش', 'س', 'ی', 'ب', 'ل', 'ا', 'ت', 'ن', 'م', 'ک', 'گ'],
    ['ظ', 'ط', 'ز', 'ر', 'ذ', 'د', 'پ', 'و', 'ژ']
  ];

  /* ---------------- ذخیره‌سازی (با فالبک در حافظه) ---------------- */

  var store = (function () {
    var mem = {};
    var ok = true;
    try {
      var probe = '__wfa_probe__';
      window.localStorage.setItem(probe, '1');
      window.localStorage.removeItem(probe);
    } catch (e) {
      ok = false;
    }
    return {
      persistent: ok,
      get: function (k, fallback) {
        try {
          var raw = ok ? window.localStorage.getItem(k) : mem[k];
          if (raw == null) return fallback;
          return JSON.parse(raw);
        } catch (e) {
          return fallback;
        }
      },
      set: function (k, value) {
        try {
          var raw = JSON.stringify(value);
          if (ok) window.localStorage.setItem(k, raw);
          else mem[k] = raw;
        } catch (e) { /* حافظه پر است یا دسترسی نداریم */ }
      },
      remove: function (k) {
        try {
          if (ok) window.localStorage.removeItem(k);
          else delete mem[k];
        } catch (e) { /* نادیده */ }
      }
    };
  })();

  /* ---------------- عناصر ---------------- */

  var el = {};
  var boardRows = [];
  var boardTiles = [];
  var keyButtons = {};
  var state = null;
  var busy = false;
  var toastTimer = null;
  var countdownTimer = null;

  function $(id) { return document.getElementById(id); }

  /* ---------------- ابزارها ---------------- */

  function todayKey() { return Core.dateKey(new Date()); }
  function yesterdayKey() { return Core.dateKey(new Date(Date.now() - 86400000)); }

  function toast(message, ms) {
    var node = el.toast;
    node.textContent = message;
    node.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { node.classList.remove('show'); }, ms || 1600);
  }

  function announce(message) { el.live.textContent = message; }

  function activeRowIndex() { return state.guesses.length; }

  function isFinished() { return state.status === 'won' || state.status === 'lost'; }

  /* ---------------- تخته ---------------- */

  function buildBoard() {
    el.board.innerHTML = '';
    boardRows = [];
    boardTiles = [];
    for (var r = 0; r < Core.MAX_GUESSES; r++) {
      var row = document.createElement('div');
      row.className = 'row';
      row.setAttribute('role', 'row');
      var rowTiles = [];
      for (var c = 0; c < Core.WORD_LENGTH; c++) {
        var tile = document.createElement('div');
        tile.className = 'tile';
        tile.setAttribute('role', 'gridcell');
        row.appendChild(tile);
        rowTiles.push(tile);
      }
      el.board.appendChild(row);
      boardRows.push(row);
      boardTiles.push(rowTiles);
    }
  }

  function paintRow(index, word, statuses) {
    var chars = Core.letters(word);
    for (var c = 0; c < Core.WORD_LENGTH; c++) {
      var tile = boardTiles[index][c];
      tile.className = 'tile';
      tile.textContent = chars[c] || '';
      if (chars[c]) tile.classList.add('filled');
      if (statuses && statuses[c]) tile.classList.add(statuses[c]);
    }
  }

  function paintCurrentRow() {
    var index = activeRowIndex();
    if (index >= Core.MAX_GUESSES) return;
    var chars = Core.letters(state.current);
    for (var c = 0; c < Core.WORD_LENGTH; c++) {
      var tile = boardTiles[index][c];
      tile.className = 'tile';
      tile.textContent = chars[c] || '';
      if (chars[c]) tile.classList.add('filled');
    }
  }

  function syncBoard() {
    for (var r = 0; r < Core.MAX_GUESSES; r++) {
      if (r < state.guesses.length) {
        paintRow(r, state.guesses[r].word, state.guesses[r].statuses);
      } else if (r === activeRowIndex() && !isFinished()) {
        paintCurrentRow();
      } else {
        paintRow(r, '', null);
      }
    }
  }

  function revealRow(index, statuses) {
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var step = reduce ? 0 : 260;
    return new Promise(function (resolve) {
      statuses.forEach(function (status, c) {
        setTimeout(function () {
          var tile = boardTiles[index][c];
          tile.classList.add('flip');
          setTimeout(function () {
            tile.classList.remove('flip');
            tile.classList.add(status);
          }, reduce ? 0 : 270);
        }, c * step);
      });
      setTimeout(resolve, statuses.length * step + (reduce ? 0 : 420));
    });
  }

  function bounceRow(index) {
    for (var c = 0; c < Core.WORD_LENGTH; c++) {
      (function (tile, delay) {
        setTimeout(function () { tile.classList.add('bounce'); }, delay);
      })(boardTiles[index][c], c * 90);
    }
  }

  function shakeCurrentRow() {
    var index = activeRowIndex();
    if (index >= Core.MAX_GUESSES) return;
    var row = boardRows[index];
    row.classList.remove('shake');
    void row.offsetWidth;
    row.classList.add('shake');
    setTimeout(function () { row.classList.remove('shake'); }, 520);
  }

  /* ---------------- کیبورد ---------------- */

  function buildKeyboard() {
    el.keyboard.innerHTML = '';
    keyButtons = {};

    KEYBOARD_ROWS.forEach(function (row) {
      var rowEl = document.createElement('div');
      rowEl.className = 'krow';
      row.forEach(function (ch) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'key';
        btn.textContent = ch;
        btn.setAttribute('data-key', ch);
        btn.setAttribute('aria-label', 'حرف ' + ch);
        btn.addEventListener('click', function () { typeLetter(ch); });
        rowEl.appendChild(btn);
        keyButtons[ch] = btn;
      });
      el.keyboard.appendChild(rowEl);
    });

    var actionRow = document.createElement('div');
    actionRow.className = 'krow';

    var enter = document.createElement('button');
    enter.type = 'button';
    enter.className = 'key wide';
    enter.textContent = 'ورود';
    enter.setAttribute('aria-label', 'ثبت حدس');
    enter.addEventListener('click', submit);

    var del = document.createElement('button');
    del.type = 'button';
    del.className = 'key wide';
    del.textContent = 'حذف ⌫';
    del.setAttribute('aria-label', 'پاک کردن حرف');
    del.addEventListener('click', backspace);

    actionRow.appendChild(enter);
    actionRow.appendChild(del);
    el.keyboard.appendChild(actionRow);

    el.enter = enter;
    el.del = del;
  }

  function updateKeyboardColors() {
    var ch;
    for (ch in keyButtons) {
      if (!Object.prototype.hasOwnProperty.call(keyButtons, ch)) continue;
      keyButtons[ch].classList.remove('correct', 'present', 'absent');
    }
    var states = state.keyStates || {};
    for (ch in states) {
      if (!Object.prototype.hasOwnProperty.call(states, ch)) continue;
      var btn = keyButtons[ch];
      if (btn) btn.classList.add(states[ch]);
    }
  }

  /* ---------------- ورودی ---------------- */

  function typeLetter(ch) {
    if (busy || isFinished() || !state) return;
    if (Core.letters(state.current).length >= Core.WORD_LENGTH) return;
    state.current += ch;
    paintCurrentRow();
    var index = activeRowIndex();
    if (index < Core.MAX_GUESSES) {
      var tile = boardTiles[index][Core.letters(state.current).length - 1];
      if (tile) {
        tile.classList.add('pop');
        setTimeout(function () { tile.classList.remove('pop'); }, 130);
      }
    }
  }

  function backspace() {
    if (busy || isFinished() || !state) return;
    state.current = Core.letters(state.current).slice(0, -1).join('');
    paintCurrentRow();
  }

  function reject(message) {
    toast(message);
    announce(message);
    shakeCurrentRow();
  }

  function submit() {
    if (busy || isFinished() || !state) return;
    var guess = Core.normalize(state.current);
    if (Core.letters(guess).length < Core.WORD_LENGTH) { reject('کلمه باید ۵ حرف باشد'); return; }
    if (!Core.isValidShape(guess)) { reject('فقط حروف فارسی، دقیقاً ۵ حرف'); return; }
    if (!VALID[guess]) { reject('این کلمه در فهرست نیست'); return; }
    for (var i = 0; i < state.guesses.length; i++) {
      if (state.guesses[i].word === guess) { reject('این کلمه را قبلاً حدس زده‌ای'); return; }
    }

    var statuses = Core.evaluateGuess(guess, state.answer);
    var index = state.guesses.length;
    state.guesses.push({ word: guess, statuses: statuses });
    state.keyStates = Core.mergeKeyStates(state.keyStates, guess, statuses);
    state.current = '';
    busy = true;
    saveState();

    var won = statuses.every(function (s) { return s === Core.CORRECT; });

    revealRow(index, statuses).then(function () {
      updateKeyboardColors();
      busy = false;
      if (won) {
        state.status = 'won';
        bounceRow(index);
        saveState();
        announce('آفرین! در ' + Core.toFaDigits(state.guesses.length) + ' حدس درست گفتی.');
        setTimeout(function () { showResult(true); }, 780);
      } else if (state.guesses.length >= Core.MAX_GUESSES) {
        state.status = 'lost';
        saveState();
        announce('فرصت‌ها تمام شد. کلمه درست: ' + state.answer);
        setTimeout(function () { showResult(false); }, 350);
      } else {
        announce('حدس ثبت شد. ' + Core.toFaDigits(Core.MAX_GUESSES - state.guesses.length) + ' فرصت باقی است.');
        saveState();
      }
    });
  }

  /* ---------------- وضعیت بازی ---------------- */

  function payloadForSave() {
    return {
      answer: state.answer,
      guesses: state.guesses.map(function (g) { return g.word; }),
      status: state.status,
      recorded: !!state.recorded
    };
  }

  function storageKey(mode) {
    return mode === 'daily' ? KEY.daily + todayKey() : KEY.free;
  }

  function saveState() {
    if (!state || !state.answer) return;
    var payload = payloadForSave();
    if (payload.status !== 'playing' && !payload.recorded) {
      recordStats(payload.status === 'won');
      payload.recorded = true;
      state.recorded = true;
    }
    store.set(storageKey(state.mode), payload);
  }

  function loadSaved(mode) {
    return store.get(storageKey(mode), null);
  }

  function restore(payload) {
    state.answer = payload.answer;
    state.guesses = (payload.guesses || []).map(function (word) {
      return { word: word, statuses: Core.evaluateGuess(word, payload.answer) };
    });
    state.status = payload.status === 'won' || payload.status === 'lost' ? payload.status : 'playing';
    state.recorded = !!payload.recorded;
    if (state.guesses.length > Core.MAX_GUESSES) state.guesses = state.guesses.slice(0, Core.MAX_GUESSES);
    state.current = '';
    state.keyStates = {};
    state.guesses.forEach(function (g) {
      state.keyStates = Core.mergeKeyStates(state.keyStates, g.word, g.statuses);
    });
    updateKeyboardColors();
    syncBoard();
    updateModeUI();
    if (isFinished()) {
      showResult(state.status === 'won', true);
    } else {
      announce('بازی ادامه دارد. ' + Core.toFaDigits(state.guesses.length) + ' حدس ثبت شده.');
    }
  }

  function startGame(mode, allowRestore) {
    state = {
      mode: mode,
      answer: '',
      guesses: [],
      current: '',
      status: 'playing',
      keyStates: {},
      recorded: false
    };
    busy = false;
    store.set(KEY.mode, mode);

    if (allowRestore) {
      var saved = loadSaved(mode);
      if (saved && saved.answer && VALID[Core.normalize(saved.answer)]) {
        restore(saved);
        return;
      }
    }

    if (!ANSWERS.length) {
      el.board.innerHTML = '<p style="grid-column:1/-1">لیست کلمات بارگذاری نشد.</p>';
      return;
    }
    state.answer = mode === 'daily'
      ? ANSWERS[Core.dailyIndex(todayKey(), ANSWERS.length)]
      : ANSWERS[Math.floor(Math.random() * ANSWERS.length)];

    buildBoard();
    updateKeyboardColors();
    updateModeUI();
    announce(mode === 'daily' ? 'بازی روزانه شروع شد.' : 'بازی آزاد شروع شد.');
  }

  function updateModeUI() {
    var daily = state.mode === 'daily';
    el.modeDaily.setAttribute('aria-pressed', daily ? 'true' : 'false');
    el.modeFree.setAttribute('aria-pressed', daily ? 'false' : 'true');
    el.btnNew.hidden = daily;
    el.btnNew2.hidden = daily;
    if (daily) {
      el.modeLabel.textContent = 'روزانه — شماره ' + Core.toFaDigits(Core.dayNumber(todayKey()));
    } else {
      el.modeLabel.textContent = 'حالت آزاد — کلمه‌ی تصادفی';
    }
  }

  /* ---------------- آمار ---------------- */

  function loadStats() {
    var s = store.get(KEY.stats, null);
    if (!s || typeof s !== 'object') {
      s = { played: 0, wins: 0, streak: 0, maxStreak: 0, dist: [0, 0, 0, 0, 0, 0, 0], lastDaily: null };
    }
    if (!Array.isArray(s.dist) || s.dist.length !== Core.MAX_GUESSES + 1) {
      s.dist = [0, 0, 0, 0, 0, 0, 0];
    }
    return s;
  }

  function recordStats(won) {
    var s = loadStats();
    s.played += 1;
    if (won) {
      s.wins += 1;
      var bucket = Math.min(state.guesses.length, Core.MAX_GUESSES);
      if (bucket >= 1) s.dist[bucket - 1] += 1;
    }
    if (state.mode === 'daily') {
      var today = todayKey();
      if (s.lastDaily !== today) {
        if (won) s.streak = s.lastDaily === yesterdayKey() ? s.streak + 1 : 1;
        else s.streak = 0;
        s.lastDaily = today;
      }
      s.maxStreak = Math.max(s.maxStreak || 0, s.streak || 0);
    }
    store.set(KEY.stats, s);
    renderStats();
  }

  function renderStats() {
    var s = loadStats();
    var rate = s.played ? Math.round((s.wins / s.played) * 100) : 0;
    el.stPlayed.textContent = Core.toFaDigits(s.played);
    el.stWinRate.textContent = Core.toFaDigits(rate) + '٪';
    el.stStreak.textContent = Core.toFaDigits(s.streak || 0);
    el.stMax.textContent = Core.toFaDigits(s.maxStreak || 0);

    var max = Math.max.apply(null, s.dist.concat([1]));
    var html = '';
    for (var i = 0; i < Core.MAX_GUESSES; i++) {
      var value = s.dist[i] || 0;
      var width = Math.max(6, Math.round((value / max) * 100));
      var isBest = value > 0 && value === max;
      html += '<div class="dist-row"><span class="idx">' + Core.toFaDigits(i + 1) + '</span>' +
        '<span class="bar' + (isBest ? ' best' : '') + '" style="width:' + width + '%">' +
        Core.toFaDigits(value) + '</span></div>';
    }
    el.stDist.innerHTML = html;
  }

  /* ---------------- نتیجه و اشتراک‌گذاری ---------------- */

  function shareUrl() {
    if (location.protocol !== 'http:' && location.protocol !== 'https:') return '';
    return location.origin + location.pathname;
  }

  function shareText() {
    return Core.buildShareText({
      title: TITLE,
      mode: state.mode,
      dayNumber: state.mode === 'daily' ? Core.dayNumber(todayKey()) : null,
      statuses: state.guesses.map(function (g) { return g.statuses; }),
      won: state.status === 'won',
      maxGuesses: Core.MAX_GUESSES,
      url: shareUrl()
    });
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return legacyCopy(text); });
    }
    return Promise.resolve(legacyCopy(text));
  }

  function legacyCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-1000px';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch (e) {
      return false;
    }
  }

  function updateCountdown() {
    if (!el.resHint) return;
    if (state.mode !== 'daily') { el.resHint.textContent = ''; return; }
    var now = new Date();
    var next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 0);
    var diff = Math.max(0, next - now);
    var h = Math.floor(diff / 3600000);
    var m = Math.floor((diff % 3600000) / 60000);
    var sec = Math.floor((diff % 60000) / 1000);
    var pad = function (n) { return n < 10 ? '0' + n : '' + n; };
    el.resHint.textContent = 'کلمه‌ی روزانه‌ی بعدی تا ' + Core.toFaDigits(pad(h) + ':' + pad(m) + ':' + pad(sec)) + ' دیگر.';
  }

  function showResult(won, restored) {
    el.resEmoji.textContent = won ? (state.guesses.length === 1 ? '🏆' : '🎉') : '😕';
    el.resTitle.textContent = won
      ? 'آفرین! در ' + Core.toFaDigits(state.guesses.length) + ' حدس درست گفتی.'
      : 'فرصت‌ها تمام شد!';
    el.resSub.textContent = won ? '' : 'کلمه‌ی درست: ' + state.answer;
    el.btnNew2.hidden = state.mode === 'daily';
    updateCountdown();
    if (countdownTimer) clearInterval(countdownTimer);
    if (state.mode === 'daily') countdownTimer = setInterval(updateCountdown, 1000);
    if (!isFinished()) return;
    openModal(el.resultModal);
    if (restored) return;
  }

  /* ---------------- مودال‌ها ---------------- */

  function openModal(dialog) {
    if (!dialog) return;
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
  }

  function closeModal(dialog) {
    if (!dialog) return;
    if (typeof dialog.close === 'function') {
      if (dialog.open) dialog.close();
    } else {
      dialog.removeAttribute('open');
    }
    if (dialog === el.resultModal && countdownTimer) {
      clearInterval(countdownTimer);
      countdownTimer = null;
    }
  }

  function anyModalOpen() {
    return !!document.querySelector('dialog[open]');
  }

  /* ---------------- رویدادها ---------------- */

  function wireEvents() {
    document.addEventListener('keydown', function (e) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'Escape') return;

      if (anyModalOpen()) return;

      if (e.key === 'Enter') { e.preventDefault(); submit(); return; }
      if (e.key === 'Backspace') { e.preventDefault(); backspace(); return; }

      var ch = Core.normalize(e.key);
      if (ch.length === 1 && Core.PERSIAN_ALPHABET.indexOf(ch) !== -1) {
        e.preventDefault();
        typeLetter(ch);
      }
    });

    document.addEventListener('click', function (e) {
      var target = e.target;
      if (target && target.getAttribute && target.getAttribute('data-close') !== null) {
        closeModal(target.closest('dialog'));
      }
    });

    Array.prototype.forEach.call(document.querySelectorAll('dialog'), function (dialog) {
      dialog.addEventListener('click', function (e) {
        if (e.target === dialog) closeModal(dialog);
      });
      dialog.addEventListener('close', function () {
        if (dialog === el.resultModal && countdownTimer) {
          clearInterval(countdownTimer);
          countdownTimer = null;
        }
      });
    });

    el.btnHelp.addEventListener('click', function () { openModal(el.helpModal); });
    el.btnStats.addEventListener('click', function () { renderStats(); openModal(el.statsModal); });

    el.modeDaily.addEventListener('click', function () {
      if (state && state.mode === 'daily') return;
      startGame('daily', true);
    });
    el.modeFree.addEventListener('click', function () {
      if (state && state.mode === 'free') return;
      startGame('free', true);
    });

    var newGame = function () { closeModal(el.resultModal); startGame('free', false); };
    el.btnNew.addEventListener('click', newGame);
    el.btnNew2.addEventListener('click', newGame);

    el.btnShare.addEventListener('click', function () {
      copyText(shareText()).then(function (ok) {
        toast(ok ? 'کپی شد! حالا برای دوستانت بفرست.' : 'کپی نشد؛ دستی انتخاب کن.', 2200);
      });
    });

    el.btnResetStats.addEventListener('click', function () {
      if (window.confirm('همه‌ی آمار پاک شود؟')) {
        store.remove(KEY.stats);
        renderStats();
        toast('آمار پاک شد.');
      }
    });
  }

  /* ---------------- راه‌اندازی ---------------- */

  function init() {
    el = {
      board: $('board'),
      keyboard: $('keyboard'),
      toast: $('toast'),
      live: $('live'),
      modeLabel: $('mode-label'),
      btnNew: $('btn-new'),
      btnNew2: $('btn-new-2'),
      modeDaily: $('btn-mode-daily'),
      modeFree: $('btn-mode-free'),
      btnStats: $('btn-stats'),
      btnHelp: $('btn-help'),
      helpModal: $('help-modal'),
      statsModal: $('stats-modal'),
      resultModal: $('result-modal'),
      stPlayed: $('st-played'),
      stWinRate: $('st-winrate'),
      stStreak: $('st-streak'),
      stMax: $('st-max'),
      stDist: $('st-dist'),
      btnResetStats: $('btn-reset-stats'),
      btnShare: $('btn-share'),
      resEmoji: $('res-emoji'),
      resTitle: $('res-title'),
      resSub: $('res-sub'),
      resHint: $('res-hint')
    };

    buildBoard();
    buildKeyboard();
    wireEvents();

    var savedMode = store.get(KEY.mode, 'daily');
    startGame(savedMode === 'free' ? 'free' : 'daily', true);
    renderStats();

    if (!store.persistent) {
      toast('حافظه‌ی مرورگر در دسترس نیست؛ آمار ذخیره نمی‌شود.', 3000);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
