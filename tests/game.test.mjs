import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Core = require('../assets/game.js');

test('normalize: نویسه‌های عربی و نیم‌فاصله و اعراب را یکسان می‌کند', () => {
  assert.equal(Core.normalize('كتاب'), 'کتاب'); // ك عربی
  assert.equal(Core.normalize('ميروم'), 'میروم'); // ي عربی + نیم‌فاصله
  assert.equal(Core.normalize('كتابة'), 'کتابه');
  assert.equal(Core.normalize('آسمان'), 'اسمان');
  assert.equal(Core.normalize('مُدَرِّس'), 'مدرس');
  assert.equal(Core.normalize(' مؤمن '), 'مومن');
  assert.equal(Core.normalize('گل\u200cها'), 'گلها');
  assert.equal(Core.normalize(null), '');
  assert.equal(Core.normalize(undefined), '');
});

test('letters: حرف‌ها را جدا برمی‌گرداند و نیم‌فاصله را دور می‌ریزد', () => {
  assert.deepEqual(Core.letters('گل\u200cها'), ['گ', 'ل', 'ه', 'ا']);
  assert.equal(Core.letters('کتاب').length, 4);
});

test('isValidShape: فقط ۵ حرف فارسی معتبر است', () => {
  assert.equal(Core.isValidShape('مدرسه'), true);
  assert.equal(Core.isValidShape('آسمان'), true); // آ → ا
  assert.equal(Core.isValidShape('کتاب'), false); // ۴ حرف
  assert.equal(Core.isValidShape('مدرسه‌ها'), false); // بیش از ۵ حرف
  assert.equal(Core.isValidShape('Mدرسه'), false); // حرف لاتین
  assert.equal(Core.isValidShape('مدر3ه'), false);
  assert.equal(Core.isValidShape(''), false);
  assert.equal(Core.WORD_LENGTH, 5);
});

test('isValidShape: حروف فارسی با نویسه‌ی عربی هم پذیرفته می‌شوند', () => {
  assert.equal(Core.isValidShape('مدرسه'), true);
  assert.equal(Core.isValidShape('مدرسة'), true);
});

test('evaluateGuess: بازخورد پایه در سه حالت', () => {
  assert.deepEqual(Core.evaluateGuess('مدرسه', 'مدرسه'), [
    'correct', 'correct', 'correct', 'correct', 'correct',
  ]);
  // «مرداب» در برابر «مدرسه»
  assert.deepEqual(Core.evaluateGuess('مرداب', 'مدرسه'), [
    'correct', 'present', 'present', 'absent', 'absent',
  ]);
  // «برفکد» و برعکسش «دکفرب» → فقط حرف وسط سرِ جای خود است و بقیه جابه‌جا
  assert.deepEqual(Core.evaluateGuess('برفکد', 'دکفرب'), [
    'present', 'present', 'correct', 'present', 'present',
  ]);
});

test('evaluateGuess: حروف تکراری دقیق شمرده می‌شوند', () => {
  // پاسخ «گلگون» دو «گ» دارد؛ حدس با پنج «گ» باید فقط دو تا را رنگی کند
  assert.deepEqual(Core.evaluateGuess('گگگگگ', 'گلگون'), [
    'correct', 'absent', 'correct', 'absent', 'absent',
  ]);
  // پاسخ «گلگون» و حدس «گنوگل» → دو گ، یک ل، یک و، یک ن، یک گ
  assert.deepEqual(Core.evaluateGuess('گنوگل', 'گلگون'), [
    'correct', 'present', 'present', 'present', 'present',
  ]);
  // پاسخ با یک «ر» و حدس با دو «ر» → یکی present و دیگری absent
  assert.deepEqual(Core.evaluateGuess('ررررر', 'مدرسه'), [
    'absent', 'absent', 'correct', 'absent', 'absent',
  ]);
});

test('evaluateGuess: طول حدس و پاسخ مستقل است', () => {
  const result = Core.evaluateGuess('مدرسه', 'مدرس');
  assert.equal(result.length, 5);
  assert.deepEqual(result, ['correct', 'correct', 'correct', 'correct', 'absent']);
});

test('mergeKeyStates: بالاترین وضعیت برنده است و تنزل نمی‌کند', () => {
  let map = {};
  map = Core.mergeKeyStates(map, 'مدرسه', ['absent', 'present', 'absent', 'absent', 'absent']);
  assert.equal(map['د'], 'present');

  map = Core.mergeKeyStates(map, 'دبستان', ['correct', 'absent', 'absent', 'absent', 'absent']);
  assert.equal(map['د'], 'correct', 'present به correct ارتقا می‌یابد');

  map = Core.mergeKeyStates(map, 'دنیای', ['absent', 'absent', 'absent', 'absent', 'absent']);
  assert.equal(map['د'], 'correct', 'correct با absent تنزل نمی‌کند');

  // «آ» و «ا» یک حرف حساب می‌شوند
  map = Core.mergeKeyStates(map, 'آسمان', ['present', 'absent', 'absent', 'absent', 'absent']);
  assert.equal(map['ا'], 'present');

  map = Core.mergeKeyStates(map, 'ابری', ['correct', 'absent', 'absent', 'absent', 'absent']);
  assert.equal(map['ا'], 'correct');
  assert.equal(map['ب'], 'absent');
  assert.equal(map['ی'], 'absent');
});

test('dateKey و dayNumber', () => {
  assert.equal(Core.dateKey(new Date(2026, 0, 1)), '2026-01-01');
  assert.equal(Core.dateKey(new Date(2026, 10, 5)), '2026-11-05');
  assert.equal(Core.dayNumber('2026-01-01'), 1);
  assert.equal(Core.dayNumber('2026-01-31'), 31);
  assert.equal(Core.dayNumber('2027-01-01'), 366);
});

test('dailyIndex: قطعی، تکرارپذیر و در محدوده‌ی طول لیست', () => {
  const a = Core.dailyIndex('2026-11-26', 500);
  const b = Core.dailyIndex('2026-11-26', 500);
  assert.equal(a, b);
  assert.ok(a >= 0 && a < 500);
  const keys = ['2026-11-20', '2026-11-21', '2026-11-22', '2026-11-23', '2026-11-24'];
  keys.forEach((k) => {
    const idx = Core.dailyIndex(k, 500);
    assert.ok(Number.isInteger(idx) && idx >= 0 && idx < 500);
  });
  assert.equal(Core.dailyIndex('2026-11-26', 0), 0);
});

test('seededRandom: قطعی و در بازه‌ی [0,1)', () => {
  const r1 = Core.seededRandom(42);
  const r2 = Core.seededRandom(42);
  const a = [r1(), r1(), r1()];
  const b = [r2(), r2(), r2()];
  assert.deepEqual(a, b);
  a.forEach((v) => assert.ok(v >= 0 && v < 1));
  assert.notDeepEqual(a, [r2(), r2(), r2()]);
});

test('buildShareText: گرید ایموجی و عنوان درست', () => {
  const text = Core.buildShareText({
    title: 'وردل فارسی',
    mode: 'daily',
    dayNumber: 330,
    won: true,
    statuses: [
      ['absent', 'present', 'absent', 'absent', 'absent'],
      ['correct', 'correct', 'correct', 'correct', 'correct'],
    ],
  });
  const lines = text.split('\n');
  assert.equal(lines[0], 'وردل فارسی ۳۳۰ — 2/6');
  assert.equal(lines[1], '\u200E⬛🟨⬛⬛⬛');
  assert.equal(lines[2], '\u200E🟩🟩🟩🟩🟩');
  assert.equal(lines.length, 3);
  assert.ok(lines[1].startsWith('\u200E'), 'هر سطر با LRM شروع می‌شود تا در RTL به‌هم نریزد');
});

test('buildShareText: حالت آزاد و باخت', () => {
  const text = Core.buildShareText({
    title: 'وردل فارسی',
    mode: 'free',
    won: false,
    statuses: [['absent', 'absent', 'absent', 'absent', 'absent']],
    maxGuesses: 6,
    url: 'https://example.com/wordle/',
  });
  const lines = text.split('\n');
  assert.equal(lines[0], 'وردل فارسی (حالت آزاد) — X/6');
  assert.equal(lines[2], 'https://example.com/wordle/');
});

test('toFaDigits: ارقام لاتین را فارسی می‌کند', () => {
  assert.equal(Core.toFaDigits('1402/05/09'), '۱۴۰۲/۰۵/۰۹');
  assert.equal(Core.toFaDigits(0), '۰');
  assert.equal(Core.toFaDigits(6), '۶');
});

test('gameScore: هر حدس و هر کمک از امتیاز کم می‌کند', () => {
  assert.equal(Core.gameScore({ won: true, guesses: 1, hints: 0 }), 100);
  assert.equal(Core.gameScore({ won: true, guesses: 2, hints: 0 }), 90);
  assert.equal(Core.gameScore({ won: true, guesses: 6, hints: 0 }), 50);
  assert.equal(Core.gameScore({ won: true, guesses: 1, hints: 1 }), 70);
  assert.equal(Core.gameScore({ won: true, guesses: 3, hints: 2 }), 20);
  assert.equal(Core.gameScore({ won: false, guesses: 6, hints: 0 }), 0, 'باخت امتیاز ندارد');
  assert.equal(Core.gameScore({ won: true, guesses: 6, hints: 5 }), 0, 'امتیاز منفی نمی‌شود');
  assert.equal(Core.gameScore({}), 0);
  assert.equal(Core.maxScore(), 100);
  assert.equal(Core.HINT_COST, 30);
});

test('nextHintIndex: جای خالی تصادفی می‌دهد و تکراری نمی‌دهد', () => {
  assert.equal(Core.nextHintIndex([], 5, () => 0), 0);
  assert.equal(Core.nextHintIndex([0, 1], 5, () => 0), 2);
  assert.equal(Core.nextHintIndex([0, 1], 5, () => 0.99), 4);
  assert.equal(Core.nextHintIndex([1, 3], 5, () => 0.5), 2);
  assert.equal(Core.nextHintIndex([0, 1, 2, 3, 4], 5, () => 0.5), -1, 'همه نمایان شده‌اند');
  assert.equal(Core.nextHintIndex([1], 5, () => 1), 4, 'لبه‌ی بالای بازه');
  // بدون تابع تصادفی هم باید اندیس معتبر بدهد
  for (let i = 0; i < 20; i++) {
    const index = Core.nextHintIndex([2], 5);
    assert.ok(index >= 0 && index < 5 && index !== 2);
  }
});

test('buildShareText: استفاده از کمک با 💡 نشان داده می‌شود', () => {
  const withHint = Core.buildShareText({
    title: 'وردل فارسی',
    mode: 'daily',
    dayNumber: 10,
    won: true,
    hints: 2,
    statuses: [['correct', 'correct', 'correct', 'correct', 'correct']],
  });
  assert.equal(withHint.split('\n')[0], 'وردل فارسی ۱۰ — 1/6 💡۲');

  const noHint = Core.buildShareText({
    title: 'وردل فارسی',
    mode: 'daily',
    dayNumber: 10,
    won: true,
    statuses: [['correct', 'correct', 'correct', 'correct', 'correct']],
  });
  assert.equal(noHint.split('\n')[0], 'وردل فارسی ۱۰ — 1/6', 'بدون کمک، نشانه‌ای اضافه نمی‌شود');
});
