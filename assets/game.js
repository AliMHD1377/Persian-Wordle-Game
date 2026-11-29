/*
 * وردل فارسی — منطق خالص بازی
 * بدون وابستگی؛ هم در مرورگر (window.WordleCore) و هم در Node (module.exports) کار می‌کند.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.WordleCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var WORD_LENGTH = 5;
  var MAX_GUESSES = 6;

  var PERSIAN_ALPHABET = [
    'ا', 'ب', 'پ', 'ت', 'ث', 'ج', 'چ', 'ح', 'خ', 'د', 'ذ', 'ر', 'ز', 'ژ',
    'س', 'ش', 'ص', 'ض', 'ط', 'ظ', 'ع', 'غ', 'ف', 'ق', 'ک', 'گ', 'ل', 'م',
    'ن', 'و', 'ه', 'ی'
  ];
  var ALPHABET_SET = PERSIAN_ALPHABET.reduce(function (acc, ch) {
    acc[ch] = true;
    return acc;
  }, {});

  // اعراب، کشیده، و نویسه‌های بی‌عرض
  var DIACRITICS = /[\u064B-\u0652\u0670\u0640]/g;
  var ZERO_WIDTH = /[\u200B-\u200F\u202A-\u202E\u2060\uFEFF]/g;

  /**
   * یکسان‌سازی نویسه‌های فارسی/عربی برای مقایسه.
   * ي ى ئ → ی ، ك → ک ، ة → ه ، آ أ إ ٱ → ا ، ؤ → و
   * نیم‌فاصله، فاصله، اعراب و نویسه‌های کنترلی حذف می‌شوند.
   */
  function normalize(input) {
    return String(input == null ? '' : input)
      .replace(ZERO_WIDTH, '')
      .replace(DIACRITICS, '')
      .replace(/[\u064A\u0649\u0626]/g, 'ی') // ي ى ئ
      .replace(/\u0643/g, 'ک') // ك
      .replace(/\u0629/g, 'ه') // ة
      .replace(/[\u0622\u0623\u0625\u0671]/g, 'ا') // آ أ إ ٱ
      .replace(/\u0624/g, 'و') // ؤ
      .replace(/\s+/g, '');
  }

  function letters(input) {
    var out = [];
    var str = normalize(input);
    for (var i = 0; i < str.length; i++) out.push(str[i]);
    return out;
  }

  /** آیا ورودی دقیقاً به شکل یک کلمه‌ی ۵ حرفی فارسی است؟ */
  function isValidShape(input) {
    var chars = letters(input);
    if (chars.length !== WORD_LENGTH) return false;
    for (var i = 0; i < chars.length; i++) {
      if (!ALPHABET_SET[chars[i]]) return false;
    }
    return true;
  }

  var CORRECT = 'correct';
  var PRESENT = 'present';
  var ABSENT = 'absent';

  /**
   * ارزیابی یک حدس نسبت به پاسخ با مدیریت صحیح حروف تکراری (الگوریتم دوگذری).
   * خروجی: آرایه‌ای از 'correct' | 'present' | 'absent'
   */
  function evaluateGuess(guess, answer) {
    var g = letters(guess);
    var a = letters(answer);
    var result = new Array(g.length);
    var remaining = {};
    var i;

    for (i = 0; i < g.length; i++) {
      if (i < a.length && g[i] === a[i]) {
        result[i] = CORRECT;
      } else {
        result[i] = null;
        if (i < a.length) {
          remaining[a[i]] = (remaining[a[i]] || 0) + 1;
        }
      }
    }
    for (i = 0; i < g.length; i++) {
      if (result[i] === CORRECT) continue;
      var left = remaining[g[i]] || 0;
      if (left > 0) {
        result[i] = PRESENT;
        remaining[g[i]] = left - 1;
      } else {
        result[i] = ABSENT;
      }
    }
    return result;
  }

  var RANK = { absent: 0, present: 1, correct: 2 };

  /** ادغام وضعیت حروف در وضعیت کیبورد (بالاترین رتبه برنده است). */
  function mergeKeyStates(map, guess, statuses) {
    var next = {};
    var key;
    for (key in map) if (Object.prototype.hasOwnProperty.call(map, key)) next[key] = map[key];
    var chars = letters(guess);
    for (var i = 0; i < chars.length; i++) {
      var ch = chars[i];
      var st = statuses[i];
      if (!st) continue;
      if (!next[ch] || RANK[st] > RANK[next[ch]]) next[ch] = st;
    }
    return next;
  }

  /** کلید تاریخ به شکل YYYY-MM-DD بر مبنای وقت محلی. */
  function dateKey(date) {
    var d = date || new Date();
    var m = d.getMonth() + 1;
    var day = d.getDate();
    return d.getFullYear() + '-' + (m < 10 ? '0' + m : m) + '-' + (day < 10 ? '0' + day : day);
  }

  var DAY_EPOCH = '2026-01-01';

  function keyToUTC(key) {
    var parts = String(key).split('-');
    return Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  }

  /** شماره‌ی روز نسبت به مبدأ (روز اول = ۱) */
  function dayNumber(key) {
    var diff = keyToUTC(key) - keyToUTC(DAY_EPOCH);
    return Math.floor(diff / 86400000) + 1;
  }

  /** هش FNV-1a — برای انتخاب قطعی کلمه‌ی روزانه روی همه‌ی دستگاه‌ها یکسان است. */
  function hashString(str) {
    var h = 0x811c9dc5;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
    }
    return h >>> 0;
  }

  function dailyIndex(key, length) {
    if (!length) return 0;
    return hashString('wordle-fa:' + key) % length;
  }

  /** مولد شبه‌تصادفی قطعی (mulberry32) */
  function seededRandom(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  var EMOJI = { correct: '🟩', present: '🟨', absent: '⬛' };
  var LRM = '\u200E'; // برای اینکه گرید ایموجی در متن راست‌به‌چپ به‌هم نریزد

  /* ---------------- امتیاز ---------------- */

  var BASE_SCORE = 110; // امتیاز برد در حدس اول، منهای ۱۰ برای همان حدس
  var SCORE_STEP = 10; // کسر به ازای هر حدس بیشتر
  var HINT_COST = 30; // هزینه‌ی هر بار کمک گرفتن

  /**
   * امتیاز یک بازی. باخت صفر است و امتیاز هرگز منفی نمی‌شود.
   *   برد در حدس اول: ۱۰۰ | حدس دوم: ۹۰ | ... | حدس ششم: ۵۰
   *   هر کمک: ۳۰ امتیاز کمتر
   */
  function gameScore(opts) {
    var o = opts || {};
    if (!o.won) return 0;
    var guesses = Number(o.guesses) || 1;
    if (guesses < 1) guesses = 1;
    if (guesses > MAX_GUESSES) guesses = MAX_GUESSES;
    var hints = Math.max(0, Number(o.hints) || 0);
    return Math.max(0, BASE_SCORE - SCORE_STEP * guesses - HINT_COST * hints);
  }

  /** بالاترین امتیاز ممکن (برد در حدس اول بدون کمک) */
  function maxScore() {
    return gameScore({ won: true, guesses: 1, hints: 0 });
  }

  /**
   * جای یک حرفِ نمایان‌نشده را برای «کمک» انتخاب می‌کند.
   * revealed: آرایه‌ی اندیس‌های نمایان‌شده — خروجی: اندیس تصادفی یا -۱
   */
  function nextHintIndex(revealed, length, random) {
    var taken = {};
    (revealed || []).forEach(function (i) { taken[i] = true; });
    var free = [];
    for (var i = 0; i < (length || WORD_LENGTH); i++) if (!taken[i]) free.push(i);
    if (!free.length) return -1;
    var r = typeof random === 'function' ? random() : Math.random();
    var index = Math.floor(r * free.length);
    if (index >= free.length) index = free.length - 1;
    if (index < 0) index = 0;
    return free[index];
  }

  /**
   * ساخت متن اشتراک‌گذاری.
   * statuses: آرایه‌ای از آرایه‌های وضعیت (یک آرایه برای هر حدس)
   */
  function buildShareText(opts) {
    var o = opts || {};
    var title = o.title || 'وردل فارسی';
    var statuses = o.statuses || [];
    var tries = statuses.length;
    var won = !!o.won;
    var score = (won ? tries : 'X') + '/' + (o.maxGuesses || MAX_GUESSES);
    var hintMark = o.hints ? ' 💡' + toFaDigits(o.hints) : '';
    var head = (o.mode === 'daily' && o.dayNumber
      ? title + ' ' + toFaDigits(o.dayNumber) + ' — ' + score
      : title + ' (حالت آزاد) — ' + score) + hintMark;

    var rows = statuses.map(function (row) {
      return LRM + row.map(function (st) { return EMOJI[st] || '⬛'; }).join('');
    });

    var lines = [head].concat(rows);
    if (o.url) lines.push(o.url);
    return lines.join('\n');
  }

  var FA_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
  function toFaDigits(value) {
    return String(value).replace(/[0-9]/g, function (d) { return FA_DIGITS[Number(d)]; });
  }

  return {
    WORD_LENGTH: WORD_LENGTH,
    MAX_GUESSES: MAX_GUESSES,
    PERSIAN_ALPHABET: PERSIAN_ALPHABET,
    CORRECT: CORRECT,
    PRESENT: PRESENT,
    ABSENT: ABSENT,
    DAY_EPOCH: DAY_EPOCH,
    BASE_SCORE: BASE_SCORE,
    SCORE_STEP: SCORE_STEP,
    HINT_COST: HINT_COST,
    gameScore: gameScore,
    maxScore: maxScore,
    nextHintIndex: nextHintIndex,
    normalize: normalize,
    letters: letters,
    isValidShape: isValidShape,
    evaluateGuess: evaluateGuess,
    mergeKeyStates: mergeKeyStates,
    dateKey: dateKey,
    dayNumber: dayNumber,
    hashString: hashString,
    dailyIndex: dailyIndex,
    seededRandom: seededRandom,
    buildShareText: buildShareText,
    toFaDigits: toFaDigits
  };
});
