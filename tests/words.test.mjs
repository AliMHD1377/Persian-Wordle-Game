import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Core = require('../assets/game.js');
const root = join(dirname(fileURLToPath(import.meta.url)), '..');

const data = JSON.parse(readFileSync(join(root, 'data', 'words.json'), 'utf8'));
const answers = data.answers;
const extra = data.extra || [];
const ZWNJ = '\u200C';
// فاصله، اعراب و نویسه‌های کنترلی — نیم‌فاصله مجاز است
const BAD_RAW = /[\s\u200B\u200D-\u200F\u064B-\u0652\u0640]/;
const ALLOWED = new Set(Core.PERSIAN_ALPHABET);

function inspect(word) {
  const shown = JSON.stringify(word);
  if (BAD_RAW.test(word)) return `${shown} (فاصله/اعراب/نویسه‌ی نامجاز)`;
  if (word.startsWith(ZWNJ) || word.endsWith(ZWNJ)) return `${shown} (نیم‌فاصله‌ی اضافه در ابتدا/انتها)`;
  const norm = Core.normalize(word);
  if (norm.length !== Core.WORD_LENGTH) return `${shown} (طول ${norm.length})`;
  for (const ch of norm) {
    if (!ALLOWED.has(ch)) return `${shown} (حرف غیرفارسی ${ch})`;
  }
  return null;
}

test('ساختار data/words.json درست است', () => {
  assert.ok(Array.isArray(answers), 'فیلد answers آرایه است');
  assert.ok(Array.isArray(extra), 'فیلد extra آرایه است');
  assert.ok(answers.length >= 200, `حداقل ۲۰۰ کلمه‌ی معما لازم است (فعلی: ${answers.length})`);
  assert.ok(answers.length + extra.length >= 500, 'مجموع واژه‌ها باید دست‌کم ۵۰۰ باشد');
});

test('همه‌ی واژه‌ها دقیقاً ۵ حرف فارسی دارند', () => {
  const bad = [];
  answers.forEach((w) => { const p = inspect(w); if (p) bad.push('answers ' + p); });
  extra.forEach((w) => { const p = inspect(w); if (p) bad.push('extra ' + p); });
  assert.deepEqual(bad, [], 'واژه‌های نامعتبر: ' + bad.join(' | '));
});

test('درون هر لیست واژه‌ی تکراری وجود ندارد', () => {
  const report = [];
  for (const [source, list] of [['answers', answers], ['extra', extra]]) {
    const seen = new Set();
    for (const word of list) {
      const key = Core.normalize(word);
      if (seen.has(key)) report.push(`${source}: ${word}`);
      seen.add(key);
    }
  }
  assert.deepEqual(report, [], 'تکراری‌ها: ' + report.join(' | '));
});

test('هر کلمه‌ی معما در فهرست واژه‌های مجاز هم هست', () => {
  const sandbox = { window: {} };
  vm.runInNewContext(readFileSync(join(root, 'assets', 'words.js'), 'utf8'), sandbox);
  const bundle = sandbox.window.PERSIAN_WORDLE;
  const allowedKeys = new Set([...bundle.allowed].map(Core.normalize));
  const missing = [...bundle.answers].filter((w) => !allowedKeys.has(Core.normalize(w)));
  assert.equal(missing.length, 0, 'کلمه‌های معما خارج از لیست مجاز: ' + missing.join(' | '));
});

test('نگارش ویژه حفظ شده است: «آ» و نیم‌فاصله', () => {
  const all = [...answers, ...extra];
  const withAlefMadda = all.filter((w) => w.includes('\u0622'));
  const withZwnj = all.filter((w) => w.includes(ZWNJ));
  assert.ok(withAlefMadda.length > 0, 'واژه‌های دارای «آ» باید با «آ» ذخیره شوند');
  assert.ok(withZwnj.length > 0, 'واژه‌های دارای نیم‌فاصله نباید سرِهم‌چسبیده ذخیره شوند');
  withZwnj.forEach((w) => assert.equal(Core.letters(w).length, Core.WORD_LENGTH, `${w} باید ۵ حرف باشد`));
});

test('assets/words.js با data/words.json هم‌خوان است', () => {
  execFileSync(process.execPath, [join(root, 'scripts', 'build-words.mjs'), '--check'], { stdio: 'pipe' });

  const sandbox = { window: {} };
  vm.runInNewContext(readFileSync(join(root, 'assets', 'words.js'), 'utf8'), sandbox);
  const bundle = sandbox.window.PERSIAN_WORDLE;
  assert.ok(Array.isArray(bundle.answers) && Array.isArray(bundle.allowed));
  assert.ok(bundle.answers.length > 0);
  assert.ok(bundle.allowed.length >= bundle.answers.length);
  assert.equal(new Set(bundle.allowed.map(Core.normalize)).size, bundle.allowed.length, 'واژه‌ی تکراری در خروجی');
  assert.equal(new Set(bundle.answers.map(Core.normalize)).size, bundle.answers.length);
});

test('واژه‌های مجاز همه‌ی ۳۲ حرف الفبا را پوشش می‌دهند', () => {
  const used = new Set();
  [...answers, ...extra].forEach((w) => Core.normalize(w).split('').forEach((ch) => used.add(ch)));
  const missing = Core.PERSIAN_ALPHABET.filter((ch) => !used.has(ch));
  assert.deepEqual(missing, [], 'حروف استفاده‌نشده: ' + missing.join(' '));
});
