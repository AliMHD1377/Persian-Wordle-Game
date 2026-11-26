#!/usr/bin/env node
/*
 * ساخت assets/words.js از data/words.json + اعتبارسنجی لیست کلمات.
 *
 *   node scripts/build-words.mjs           # ساخت فایل
 *   node scripts/build-words.mjs --check   # فقط بررسی هم‌خوانی (برای CI)
 *
 * ساختار data/words.json:
 *   {
 *     "answers": [...],   // واژه‌های پرکاربرد که به‌عنوان کلمه‌ی معما استفاده می‌شوند
 *     "extra":   [...]    // واژه‌های دیگری که فقط به‌عنوان حدس پذیرفته می‌شوند (اختیاری)
 *   }
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Core = require('../assets/game.js');

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dataPath = join(root, 'data', 'words.json');
const outPath = join(root, 'assets', 'words.js');
const checkOnly = process.argv.includes('--check');

const ZWNJ = '\u200C';
// فاصله، نویسه‌های بی‌عرض (به‌جز نیم‌فاصله)، اعراب و کشیده
const BAD_RAW = /[\s\u200B\u200D-\u200F\u064B-\u0652\u0640]/;
const BAD_EDGE = new RegExp('^' + ZWNJ + '|' + ZWNJ + '$');
const ALLOWED = new Set(Core.PERSIAN_ALPHABET);

function fail(message) {
  console.error('✖ ' + message);
  process.exit(1);
}

if (!existsSync(dataPath)) fail('data/words.json پیدا نشد.');
const data = JSON.parse(readFileSync(dataPath, 'utf8'));
const answersRaw = Array.isArray(data) ? data : data.answers || data.words;
const extraRaw = Array.isArray(data) ? [] : data.extra || [];

if (!Array.isArray(answersRaw)) fail('data/words.json باید {"answers": [...], "extra": [...]} باشد.');
if (!Array.isArray(extraRaw)) fail('فیلد extra باید آرایه باشد.');

function validate(entry, source, index) {
  const word = String(entry).trim();
  if (BAD_RAW.test(word)) return `#${index} ${source} «${word}» فاصله/اعراب/نویسه‌ی نامجاز دارد`;
  if (BAD_EDGE.test(word)) return `#${index} ${source} «${word}» با نیم‌فاصله شروع یا تمام می‌شود`;
  const norm = Core.normalize(word);
  if (norm.length !== Core.WORD_LENGTH) {
    return `#${index} ${source} «${word}» بعد از یکسان‌سازی ${norm.length} حرف است`;
  }
  for (const ch of norm) {
    if (!ALLOWED.has(ch)) return `#${index} ${source} «${word}» حرف غیرفارسی «${ch}» دارد`;
  }
  return null;
}

const problems = [];
answersRaw.forEach((w, i) => { const p = validate(w, 'answers', i); if (p) problems.push(p); });
extraRaw.forEach((w, i) => { const p = validate(w, 'extra', i); if (p) problems.push(p); });

if (problems.length) {
  console.error(`✖ ${problems.length} کلمه‌ی نامعتبر پیدا شد:`);
  problems.slice(0, 40).forEach((p) => console.error('  - ' + p));
  if (problems.length > 40) console.error(`  ... و ${problems.length - 40} مورد دیگر`);
  process.exit(1);
}

// امتیاز نگارش: نیم‌فاصله (املای درست ترکیب‌ها) و «آ» ترجیح داده می‌شوند
const spellingScore = (word) => (word.includes(ZWNJ) ? 2 : 0) + (word.includes('\u0622') ? 1 : 0);
const canonical = new Map();
const answerKeys = new Set();

function insert(word, isAnswer) {
  const norm = Core.normalize(word);
  if (isAnswer) answerKeys.add(norm);
  const current = canonical.get(norm);
  if (!current || spellingScore(word) > spellingScore(current)) canonical.set(norm, word);
}

answersRaw.forEach((w) => insert(String(w).trim(), true));
extraRaw.forEach((w) => insert(String(w).trim(), false));

const byNorm = [...canonical.entries()].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
const allowed = byNorm.map(([, display]) => display);
const answers = byNorm.filter(([norm]) => answerKeys.has(norm)).map(([, display]) => display);

if (!answers.length) fail('فهرست answers خالی است.');

const header = [
  '/*',
  ' * لیست کلمات بازی — این فایل خودکار از data/words.json ساخته می‌شود.',
  ' * برای ویرایش، data/words.json را تغییر بده و «npm run build» را اجرا کن.',
  ` * کلمه‌های معما: ${answers.length} — کل واژه‌های قابل قبول: ${allowed.length}`,
  ' */',
  '',
].join('\n');
const body = 'window.PERSIAN_WORDLE = ' + JSON.stringify({ answers, allowed }, null, 0) + ';\n';
const output = header + body;

const merged = answersRaw.length + extraRaw.length - allowed.length;
const promoted = answersRaw.length - answers.length;

if (checkOnly) {
  const current = existsSync(outPath) ? readFileSync(outPath, 'utf8') : '';
  if (current !== output) fail('assets/words.js با data/words.json هم‌خوان نیست. «npm run build» را اجرا کن.');
  console.log(`✔ لیست کلمات معتبر است (${answers.length} کلمه‌ی معما از ${allowed.length} واژه‌ی مجاز).`);
  process.exit(0);
}

writeFileSync(outPath, output, 'utf8');
console.log(`✔ assets/words.js ساخته شد.`);
console.log(`  کلمه‌های معما: ${answers.length}`);
console.log(`  واژه‌های قابل قبول برای حدس: ${allowed.length}`);
if (merged > 0) console.log(`  تکراری‌های ادغام‌شده: ${merged}`);
if (promoted > 0) console.log(`  ℹ ${promoted} واژه در answers با نگارش بهتری در extra ادغام شد.`);

const used = new Set();
allowed.forEach((w) => Core.normalize(w).split('').forEach((ch) => used.add(ch)));
const missing = Core.PERSIAN_ALPHABET.filter((ch) => !used.has(ch));
if (missing.length) console.log('  ℹ حروف استفاده‌نشده در لیست: ' + missing.join(' '));
