/*
 * تست دودی (smoke test) رابط کاربری: app.js را در یک DOM کوچک دست‌ساز اجرا می‌کند
 * تا مطمئن شویم راه‌اندازی، تایپ، ثبت حدس، برد/باخت و آمار بدون خطا کار می‌کنند.
 */
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Core = require('../assets/game.js');
const root = join(dirname(fileURLToPath(import.meta.url)), '..');

/* ---------------- DOM کوچک ---------------- */

class Element {
  constructor(tag) {
    this.tagName = String(tag).toUpperCase();
    this.children = [];
    this.parentNode = null;
    this.attrs = Object.create(null);
    this._classes = new Set();
    this._listeners = Object.create(null);
    this._html = '';
    this.textContent = '';
    this.style = {};
    this.hidden = false;
    this.open = false;
    this.offsetWidth = 0;
    this.id = '';
  }

  get className() { return [...this._classes].join(' '); }
  set className(value) {
    this._classes = new Set(String(value).split(/\s+/).filter(Boolean));
  }

  get classList() {
    const el = this;
    return {
      add(...names) { names.forEach((n) => n && el._classes.add(n)); },
      remove(...names) { names.forEach((n) => el._classes.delete(n)); },
      contains(name) { return el._classes.has(name); },
      toggle(name, force) {
        const on = force === undefined ? !el._classes.has(name) : !!force;
        if (on) el._classes.add(name); else el._classes.delete(name);
        return on;
      },
    };
  }

  get innerHTML() { return this._html; }
  set innerHTML(value) {
    this._html = String(value);
    if (this._html === '') this.children = [];
  }

  appendChild(child) { child.parentNode = this; this.children.push(child); return child; }
  removeChild(child) {
    this.children = this.children.filter((c) => c !== child);
    child.parentNode = null;
    return child;
  }
  remove() { if (this.parentNode) this.parentNode.removeChild(this); }

  setAttribute(name, value) {
    this.attrs[name] = String(value);
    if (name === 'open') this.open = true;
  }
  getAttribute(name) {
    return Object.prototype.hasOwnProperty.call(this.attrs, name) ? this.attrs[name] : null;
  }
  hasAttribute(name) { return name in this.attrs; }

  addEventListener(type, handler) {
    (this._listeners[type] = this._listeners[type] || []).push(handler);
  }
  dispatch(type, event) {
    (this._listeners[type] || []).forEach((handler) => handler(event));
  }

  matches(selector) {
    const match = /^([a-zA-Z]+)?(?:\[([a-zA-Z-]+)\])?$/.exec(selector);
    if (!match) return false;
    if (match[1] && this.tagName !== match[1].toUpperCase()) return false;
    if (match[2] && !(match[2] in this.attrs)) return false;
    return true;
  }
  closest(selector) {
    let node = this;
    while (node) {
      if (node.matches && node.matches(selector)) return node;
      node = node.parentNode;
    }
    return null;
  }
  querySelectorAll(selector) {
    const found = [];
    const walk = (node) => {
      node.children.forEach((child) => {
        if (child.matches(selector)) found.push(child);
        walk(child);
      });
    };
    walk(this);
    return found;
  }

  showModal() { this.open = true; this.attrs.open = ''; this.dispatch('open', {}); }
  close() { this.open = false; delete this.attrs.open; this.dispatch('close', {}); }
}

function createDom() {
  const ids = new Map();
  const doc = {
    readyState: 'complete',
    _listeners: Object.create(null),
    getElementById(id) {
      if (!ids.has(id)) {
        const el = new Element(id.endsWith('-modal') ? 'dialog' : 'div');
        el.id = id;
        ids.set(id, el);
      }
      return ids.get(id);
    },
    createElement(tag) { return new Element(tag); },
    addEventListener(type, handler) {
      (this._listeners[type] = this._listeners[type] || []).push(handler);
    },
    dispatch(type, event) {
      (this._listeners[type] || []).forEach((handler) => handler(event));
    },
    querySelectorAll(selector) { return [...ids.values()].filter((el) => el.matches(selector)); },
    querySelector(selector) { return this.querySelectorAll(selector)[0] || null; },
  };
  return doc;
}

function createLocalStorage() {
  const data = new Map();
  return {
    data,
    getItem(key) { return data.has(key) ? data.get(key) : null; },
    setItem(key, value) { data.set(key, String(value)); },
    removeItem(key) { data.delete(key); },
    clear() { data.clear(); },
  };
}

/** مثل مرورگرهایی که localStorage را بلاک کرده‌اند (مثلاً حالت private بعضی مرورگرها) */
function createDisabledLocalStorage() {
  const boom = () => { throw new Error('localStorage disabled'); };
  return { getItem: boom, setItem: boom, removeItem: boom, clear: boom };
}

/* ---------------- راه‌اندازی بازی در محیط مجازی ---------------- */

// تایمرهای هر تست را نگه می‌داریم تا پس از پایان تست پاک شوند
// (وگرنه setInterval شمارش معکوس، پروسه‌ی تست را زنده نگه می‌دارد).
const disposers = [];
afterEach(() => {
  while (disposers.length) disposers.pop()();
});

function bootGame(options = {}) {
  const document = createDom();
  const localStorage = options.localStorage
    || (options.storageDisabled ? createDisabledLocalStorage() : createLocalStorage());
  const intervals = new Set();
  const sandbox = {
    console,
    document,
    localStorage,
    location: {
      protocol: 'http:',
      origin: 'http://localhost:8080',
      pathname: '/persian-wordle/',
      href: 'http://localhost:8080/persian-wordle/',
    },
    navigator: { clipboard: { writeText: () => Promise.resolve() } },
    confirm: () => true,
    setTimeout,
    clearTimeout,
    setInterval(fn, ms) {
      const id = setInterval(fn, ms);
      intervals.add(id);
      return id;
    },
    clearInterval(id) {
      intervals.delete(id);
      clearInterval(id);
    },
    matchMedia: () => ({ matches: true }), // انیمیشن‌ها بی‌درنگ اجرا می‌شوند
  };
  sandbox.window = sandbox;
  sandbox.self = sandbox;

  const context = vm.createContext(sandbox);
  for (const file of ['assets/words.js', 'assets/game.js', 'assets/app.js']) {
    vm.runInContext(readFileSync(join(root, file), 'utf8'), context, { filename: file });
  }
  disposers.push(() => {
    intervals.forEach((id) => clearInterval(id));
    intervals.clear();
  });
  return {
    sandbox,
    document,
    localStorage,
    answers: sandbox.PERSIAN_WORDLE.answers,
    allowed: sandbox.PERSIAN_WORDLE.allowed,
  };
}

function press(document, key) {
  document.dispatch('keydown', {
    key,
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    preventDefault() {},
  });
}

function typeWord(document, word) {
  for (const ch of Core.letters(word)) press(document, ch);
  press(document, 'Enter');
}

/** دکمه‌ی «کمک» روی کیبورد روی‌صفحه */
function hintButton(document) {
  return document
    .getElementById('keyboard')
    .querySelectorAll('BUTTON')
    .find((button) => String(button.textContent).includes('💡'));
}

function hintedTiles(row) {
  return row.children
    .map((tile, position) => ({ tile, position }))
    .filter((item) => item.tile.classList.contains('hinted'));
}

const tick = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

/* ---------------- تست‌ها ---------------- */

test('راه‌اندازی: تخته ۶×۵ و کیبورد ۳۲ حرفی ساخته می‌شود', () => {
  const { document, answers } = bootGame();

  const board = document.getElementById('board');
  assert.equal(board.children.length, 6, 'شش ردیف');
  board.children.forEach((row) => assert.equal(row.children.length, 5, 'هر ردیف ۵ خانه'));

  const buttons = document.getElementById('keyboard').querySelectorAll('BUTTON');
  const letters = buttons.filter((b) => Core.PERSIAN_ALPHABET.includes(b.textContent));
  assert.equal(letters.length, 32, 'همه‌ی ۳۲ حرف فارسی روی کیبورد');
  assert.ok(answers.length > 0, 'لیست کلمه‌های معما بارگذاری شده');
  assert.match(document.getElementById('mode-label').textContent, /روزانه/);
});

test('تایپ و پاک کردن حروف روی تخته اثر می‌گذارد', () => {
  const { document } = bootGame();
  const row = document.getElementById('board').children[0];

  press(document, 'م');
  press(document, 'د');
  assert.equal(row.children[0].textContent, 'م');
  assert.equal(row.children[1].textContent, 'د');
  assert.ok(row.children[0].classList.contains('filled'));

  press(document, 'Backspace');
  assert.equal(row.children[1].textContent, '');
  assert.equal(row.children[0].textContent, 'م');

  // نویسه‌ی عربی باید مثل فارسی پذیرفته شود
  press(document, 'ي');
  assert.equal(row.children[1].textContent, 'ی');

  // بیش از ۵ حرف پذیرفته نمی‌شود (تا اینجا «م ی» تایپ شده است)
  press(document, 'ا');
  press(document, 'ب');
  press(document, 'پ');
  press(document, 'ت');
  assert.equal(row.children[4].textContent, 'پ', 'پنجمین حرف پذیرفته شده');
  assert.equal(
    Core.letters(row.children.map((c) => c.textContent).join('')).length,
    5,
    'حرف ششم نادیده گرفته شده'
  );
});

test('حدس کوتاه یا نادرست رد می‌شود، ردیف تکان می‌خورد و ذخیره نمی‌شود', async () => {
  const { document, localStorage } = bootGame();
  const toast = document.getElementById('toast');
  const row = document.getElementById('board').children[0];
  const dailyKey = 'wfa:daily:' + Core.dateKey(new Date());

  typeWord(document, 'کتاب'); // ۴ حرفی
  await tick();
  assert.match(toast.textContent, /۵ خانه|۵ حرف/);
  assert.ok(row.classList.contains('shake'));
  assert.equal(localStorage.getItem(dailyKey), null);

  // پاک کردن و فرستادن ۵ حرف فارسی که در فهرست نیست
  for (let i = 0; i < 5; i++) press(document, 'Backspace');
  typeWord(document, 'ژژژژژ');
  await tick();
  assert.match(toast.textContent, /فهرست/);
  assert.equal(row.children[0].classList.contains('absent'), false, 'ردیف رنگی نشده');
  assert.equal(localStorage.getItem(dailyKey), null);
});

test('برد: ردیف سبز می‌شود، کیبورد رنگ می‌گیرد، آمار و مودال نتیجه ثبت می‌شود', async () => {
  const { document, localStorage, answers } = bootGame();
  const today = Core.dateKey(new Date());
  const answer = answers[Core.dailyIndex(today, answers.length)];

  typeWord(document, answer);
  await tick(1500);

  const row = document.getElementById('board').children[0];
  for (let c = 0; c < 5; c++) {
    assert.ok(row.children[c].classList.contains('correct'), 'خانه‌ی ' + c + ' سبز است');
  }

  const buttons = document.getElementById('keyboard').querySelectorAll('BUTTON');
  const correctKeys = buttons.filter((b) => b.classList.contains('correct'));
  const distinct = new Set(Core.letters(answer));
  assert.equal(correctKeys.length, distinct.size, 'همه‌ی حروف متمایز پاسخ روی کیبورد سبز شده‌اند');
  correctKeys.forEach((b) => assert.ok(distinct.has(b.textContent)));

  const stats = JSON.parse(localStorage.getItem('wfa:stats'));
  assert.equal(stats.played, 1);
  assert.equal(stats.wins, 1);
  assert.equal(stats.dist[0], 1);
  assert.equal(stats.streak, 1);
  assert.equal(stats.lastDaily, today);

  const saved = JSON.parse(localStorage.getItem('wfa:daily:' + today));
  assert.equal(saved.status, 'won');
  assert.equal(saved.recorded, true);
  assert.equal(saved.guesses[0], answer);

  assert.equal(document.getElementById('result-modal').open, true, 'مودال نتیجه باز است');
  assert.match(document.getElementById('res-title').textContent, /آفرین/);
  assert.match(document.getElementById('res-hint').textContent, /کلمه‌ی روزانه‌ی بعدی/);
});

test('حدس تکراری رد می‌شود', async () => {
  const { document, answers, allowed, localStorage } = bootGame();
  const today = Core.dateKey(new Date());
  const answer = answers[Core.dailyIndex(today, answers.length)];
  const other = allowed.find((w) => Core.normalize(w) !== Core.normalize(answer));

  typeWord(document, other);
  await tick(120);
  const before = JSON.parse(localStorage.getItem('wfa:daily:' + today));
  assert.equal(before.guesses.length, 1);

  typeWord(document, other);
  await tick();
  assert.match(document.getElementById('toast').textContent, /قبلاً/);
  const after = JSON.parse(localStorage.getItem('wfa:daily:' + today));
  assert.equal(after.guesses.length, 1, 'حدس تکراری ثبت نشده');
});

test('باخت پس از ۶ حدس: پاسخ نمایش داده می‌شود و زنجیره صفر می‌شود', async () => {
  const { document, localStorage, answers, allowed } = bootGame();
  const today = Core.dateKey(new Date());
  const answer = answers[Core.dailyIndex(today, answers.length)];
  const wrong = allowed.filter((w) => Core.normalize(w) !== Core.normalize(answer)).slice(0, 6);
  assert.equal(wrong.length, 6);

  for (const word of wrong) {
    typeWord(document, word);
    await tick(120);
  }
  await tick(1500);

  const stats = JSON.parse(localStorage.getItem('wfa:stats'));
  assert.equal(stats.played, 1);
  assert.equal(stats.wins, 0);
  assert.equal(stats.streak, 0);
  assert.equal(document.getElementById('result-modal').open, true);
  assert.match(document.getElementById('res-sub').textContent, new RegExp(answer));

  const saved = JSON.parse(localStorage.getItem('wfa:daily:' + today));
  assert.equal(saved.status, 'lost');
  assert.equal(saved.guesses.length, 6);
});

test('اگر حافظه‌ی مرورگر بلاک باشد، بازی بدون خطا و با حافظه‌ی موقت کار می‌کند', async () => {
  const { document, answers } = bootGame({ storageDisabled: true });
  assert.match(document.getElementById('toast').textContent, /حافظه/, 'کاربر خبردار می‌شود');

  const today = Core.dateKey(new Date());
  const answer = answers[Core.dailyIndex(today, answers.length)];
  typeWord(document, answer);
  await tick(1500);

  const row = document.getElementById('board').children[0];
  for (let c = 0; c < 5; c++) {
    assert.ok(row.children[c].classList.contains('correct'), 'بازی بدون حافظه هم کامل کار می‌کند');
  }
  assert.equal(document.getElementById('result-modal').open, true);
});

test('حالت آزاد: سوئیچ می‌کند، «بازی جدید» کلمه‌ی تازه می‌سازد', () => {
  const { document } = bootGame();
  const freeBtn = document.getElementById('btn-mode-free');

  freeBtn.dispatch('click', {});
  assert.equal(freeBtn.getAttribute('aria-pressed'), 'true');
  assert.match(document.getElementById('mode-label').textContent, /آزاد/);
  assert.equal(document.getElementById('btn-new').hidden, false);

  document.getElementById('btn-new').dispatch('click', {});
  assert.equal(document.getElementById('board').children.length, 6);
});

test('پس از رفرش، بازی روزانه‌ی نیمه‌تمام بازیابی می‌شود', async () => {
  const first = bootGame();
  const today = Core.dateKey(new Date());
  const answer = first.answers[Core.dailyIndex(today, first.answers.length)];
  const other = first.allowed.find((w) => Core.normalize(w) !== Core.normalize(answer));

  typeWord(first.document, other);
  await tick(120);
  assert.ok(first.localStorage.getItem('wfa:daily:' + today), 'حدس ذخیره شده');

  // همان localStorage با یک صفحه‌ی تازه (شبیه‌سازی رفرش)
  const second = bootGame({ localStorage: first.localStorage });
  const restoredRow = second.document.getElementById('board').children[0];
  assert.equal(
    Core.normalize(restoredRow.children.map((c) => c.textContent).join('')),
    Core.normalize(other),
    'حروف حدس قبلی روی تخته برگشته‌اند'
  );
  assert.ok(
    restoredRow.children.some(
      (c) => c.classList.contains('correct') || c.classList.contains('present') || c.classList.contains('absent')
    ),
    'رنگ‌ها بازیابی شده‌اند'
  );

  // و ادامه‌ی بازی ممکن است
  const answerRow = answer;
  typeWord(second.document, answerRow);
  await tick(1500);
  assert.equal(second.document.getElementById('result-modal').open, true);
  const stats = JSON.parse(first.localStorage.getItem('wfa:stats'));
  assert.equal(stats.played, 1, 'آمار فقط یک بار ثبت شده');
  assert.equal(stats.wins, 1);
});

/* ---------------- کمک (تقلب با هزینه‌ی امتیاز) ---------------- */

test('کمک: یک حرف نمایان می‌شود، ۳۰ امتیاز کم می‌کند و برد را ممکن می‌کند', async () => {
  const { document, localStorage, answers } = bootGame();
  const today = Core.dateKey(new Date());
  const answer = answers[Core.dailyIndex(today, answers.length)];
  const letters = Core.letters(answer);

  const button = hintButton(document);
  assert.ok(button, 'دکمه‌ی کمک روی کیبورد هست');

  assert.match(document.getElementById('score-line').innerHTML, /امتیاز فعلی/);
  assert.match(document.getElementById('score-line').innerHTML, /۱۰۰/, 'امتیاز اولیه ۱۰۰ است');

  button.dispatch('click', {});

  const row = document.getElementById('board').children[0];
  const revealed = hintedTiles(row);
  assert.equal(revealed.length, 1, 'دقیقاً یک حرف نمایان شد');
  const position = revealed[0].position;
  assert.equal(revealed[0].tile.textContent, letters[position], 'حرفِ درست در جای درست');
  assert.match(document.getElementById('score-line').innerHTML, /کمک/);
  assert.match(document.getElementById('score-line').innerHTML, /۷۰/, 'امتیاز فعلی به ۷۰ رسید');

  // با حرفِ داده‌شده، بقیه‌ی حروف را تایپ کن → برد در حدس اول
  letters.forEach((ch, index) => { if (index !== position) press(document, ch); });
  press(document, 'Enter');
  await tick(1500);

  assert.equal(document.getElementById('result-modal').open, true);
  const stats = JSON.parse(localStorage.getItem('wfa:stats'));
  assert.equal(stats.wins, 1);
  assert.equal(stats.helped, 1, 'بازی با کمک جداگانه شمرده می‌شود');
  assert.equal(stats.score, 70, '۱۰۰ امتیاز برد منهای ۳۰ امتیاز کمک');
  assert.match(document.getElementById('res-score').textContent, /امتیاز این بازی: ۷۰/);

  // متن اشتراک‌گذاری هم باید نشان بدهد که کمک گرفته شده
  const saved = JSON.parse(localStorage.getItem('wfa:daily:' + today));
  assert.equal(saved.hintsUsed, 1, 'کمک در ذخیره‌سازی ثبت شده');
});

test('کمک پس از رفرش صفحه باقی می‌ماند', () => {
  const first = bootGame();
  hintButton(first.document).dispatch('click', {});

  const before = hintedTiles(first.document.getElementById('board').children[0])
    .map((item) => ({ position: item.position, letter: item.tile.textContent }));
  assert.equal(before.length, 1);

  const second = bootGame({ localStorage: first.localStorage });
  const after = hintedTiles(second.document.getElementById('board').children[0])
    .map((item) => ({ position: item.position, letter: item.tile.textContent }));

  assert.deepEqual(after, before, 'حرف راهنما و جای آن بعد از رفرش برمی‌گردد');
});

test('کمک: بیشتر از ۵ حرف نمایان نمی‌شود و بعد از پایان بازی اثری ندارد', async () => {
  const { document, answers } = bootGame();
  const today = Core.dateKey(new Date());
  const answer = answers[Core.dailyIndex(today, answers.length)];

  const button = hintButton(document);
  const row = document.getElementById('board').children[0];

  for (let i = 0; i < 7; i++) button.dispatch('click', {}); // دو بار اضافه
  assert.equal(hintedTiles(row).length, 5, 'همه‌ی حروف نمایان شد و بیشتر نشد');
  assert.equal(button.textContent, '💡 تمام');
  assert.equal(button.disabled, true, 'دکمه غیرفعال می‌شود');

  press(document, 'Enter'); // همه‌ی حروف داده شده → برد
  await tick(1500);
  assert.equal(document.getElementById('result-modal').open, true);

  const snapshot = row.children.map((tile) => tile.className);
  button.dispatch('click', {});
  assert.deepEqual(row.children.map((tile) => tile.className), snapshot, 'بعد از پایان بازی تغییری نمی‌کند');
  assert.equal(Core.letters(answer).length, 5);
});
