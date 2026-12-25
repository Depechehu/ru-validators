'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const rv = require('../src/ru-validators.js');

const ROOT = path.join(__dirname, '..');
const CLI = path.join(ROOT, 'bin', 'ru-valid.js');

// ---------- ИНН ----------

test('ИНН: корректные значения', () => {
  for (const value of ['7707083893', '500100732259', '7707 083893', '500100-732259']) {
    const r = rv.validateInn(value);
    assert.equal(r.ok, true, `${value}: ${r.reason}`);
    assert.equal(r.kind, 'inn');
    assert.equal(r.code, null);
    assert.equal(r.reason, null);
  }
  assert.equal(rv.validateInn('7707083893').normalized, '7707083893');
});

test('ИНН: ошибки', () => {
  let r = rv.validateInn('7707083894');
  assert.equal(r.ok, false);
  assert.equal(r.code, 'checksum');
  assert.match(r.reason, /последняя цифра должна быть 3, а указана 4/);

  r = rv.validateInn('500100732239');
  assert.equal(r.ok, false);
  assert.equal(r.code, 'checksum');
  assert.match(r.reason, /11-я цифра должна быть 5, а указана 3/);

  r = rv.validateInn('500100732250');
  assert.equal(r.ok, false);
  assert.equal(r.code, 'checksum');
  assert.match(r.reason, /12-я цифра должна быть 9, а указана 0/);

  assert.equal(rv.validateInn('770708389').code, 'bad_length');
  assert.equal(rv.validateInn('77070838ab').code, 'bad_chars');
  assert.equal(rv.validateInn('0000000000').code, 'zeros');
  assert.equal(rv.validateInn('').code, 'empty');
  assert.equal(rv.validateInn(null).code, 'empty');
});

// ---------- ОГРН / ОГРНИП ----------

test('ОГРН и ОГРНИП: корректные значения', () => {
  let r = rv.validateOgrn('1027700132195');
  assert.equal(r.ok, true, r.reason);
  assert.equal(r.kind, 'ogrn');
  assert.equal(r.subtype, 'ogrn');

  r = rv.validateOgrn('304500116000157');
  assert.equal(r.ok, true, r.reason);
  assert.equal(r.subtype, 'ogrnip');
});

test('ОГРН: ошибки', () => {
  let r = rv.validateOgrn('1027700132196');
  assert.equal(r.ok, false);
  assert.equal(r.code, 'checksum');
  assert.match(r.reason, /13-я цифра должна быть 5, а указана 6/);

  r = rv.validateOgrn('304500116000158');
  assert.equal(r.ok, false);
  assert.equal(r.code, 'checksum');
  assert.match(r.reason, /15-я цифра должна быть 7, а указана 8/);

  assert.equal(rv.validateOgrn('102770013219').code, 'bad_length');
  assert.equal(rv.validateOgrn('0000000000000').code, 'zeros');
  assert.equal(rv.validateOgrn('10277001321a5').code, 'bad_chars');
});

// ---------- СНИЛС ----------

test('СНИЛС: корректные значения', () => {
  for (const value of ['112-233-445 95', '11223344595', '087-654-303 00']) {
    const r = rv.validateSnils(value);
    assert.equal(r.ok, true, `${value}: ${r.reason}`);
    assert.equal(r.kind, 'snils');
  }
});

test('СНИЛС: ошибки', () => {
  let r = rv.validateSnils('112-233-445 94');
  assert.equal(r.ok, false);
  assert.equal(r.code, 'checksum');
  assert.match(r.reason, /ожидается 95, а указано 94/);

  r = rv.validateSnils('087-654-303 01');
  assert.equal(r.ok, false);
  assert.match(r.reason, /ожидается 00, а указано 01/);

  assert.equal(rv.validateSnils('1122334459').code, 'bad_length');
  assert.equal(rv.validateSnils('00000000000').code, 'zeros');
});

// ---------- БИК ----------

test('БИК: формат', () => {
  assert.equal(rv.validateBik('044525225').ok, true);
  assert.equal(rv.validateBik('044030653').ok, true);

  let r = rv.validateBik('014525225');
  assert.equal(r.ok, false);
  assert.equal(r.code, 'format');
  assert.match(r.reason, /начинаться с 04/);

  r = rv.validateBik('040025225');
  assert.equal(r.ok, false);
  assert.equal(r.code, 'format');
  assert.match(r.reason, /не может быть 00/);

  assert.equal(rv.validateBik('44525225').code, 'bad_length');
});

// ---------- Расчётный счёт ----------

test('Расчётный счёт: стандартная схема', () => {
  const r = rv.validateAccount('40702810305310000014', '042202894');
  assert.equal(r.ok, true, r.reason);
  assert.equal(r.kind, 'account');
  assert.equal(r.scheme, 'standard');

  const bad = rv.validateAccount('40702810105310000014', '042202894');
  assert.equal(bad.ok, false);
  assert.equal(bad.code, 'checksum');
  assert.match(bad.reason, /должна быть 3/);
});

test('Расчётный счёт: схема РКЦ (корреспондентские счета)', () => {
  const cases = [
    ['30101810400000000225', '044525225', '4'],
    ['30101810500000000653', '044030653', '5'],
    ['30101810700000000187', '044525187', '7']
  ];

  for (const [account, bik, key] of cases) {
    const r = rv.validateAccount(account, bik);
    assert.equal(r.ok, true, `${account}: ${r.reason}`);
    assert.equal(r.scheme, 'rkc');
    assert.equal(String(rv.accountKey(account, bik, 'rkc')), key);
  }

  const wrongMode = rv.validateAccount('30101810400000000225', '044525225', { mode: 'standard' });
  assert.equal(wrongMode.ok, false);
  assert.equal(wrongMode.code, 'checksum');

  const rkcOnStandard = rv.validateAccount('40702810305310000014', '042202894', { mode: 'rkc' });
  assert.equal(rkcOnStandard.ok, false);
});

test('Расчётный счёт: ошибки входа', () => {
  let r = rv.validateAccount('40702810305310000014');
  assert.equal(r.ok, false);
  assert.equal(r.code, 'bik_required');

  r = rv.validateAccount('40702810305310000014', '12345');
  assert.equal(r.ok, false);
  assert.equal(r.code, 'bik_invalid');

  assert.equal(rv.validateAccount('123', '042202894').code, 'bad_length');
  assert.equal(rv.validateAccount('4070281030531000001a', '042202894').code, 'bad_chars');

  assert.equal(rv.accountKey('40702810305310000014', '042202894'), 3);
  assert.equal(rv.accountKey('bad', '042202894'), null);
});

// ---------- Определение типа и универсальная проверка ----------

test('detectKind: определяет тип по длине', () => {
  assert.equal(rv.detectKind('7707083893'), 'inn');
  assert.equal(rv.detectKind('500100732259'), 'inn');
  assert.equal(rv.detectKind('1027700132195'), 'ogrn');
  assert.equal(rv.detectKind('304500116000157'), 'ogrn');
  assert.equal(rv.detectKind('11223344595'), 'snils');
  assert.equal(rv.detectKind('044525225'), 'bik');
  assert.equal(rv.detectKind('40702810305310000014'), 'account');
  assert.equal(rv.detectKind('12345'), null);
  assert.equal(rv.detectKind('привет'), null);
  assert.equal(rv.detectKind(''), null);
});

test('validate: универсальная проверка', () => {
  assert.equal(rv.validate('7707083893').ok, true);
  assert.equal(rv.validate('044525225').ok, true);
  assert.equal(rv.validate('112-233-445 95').ok, true);

  const acc = rv.validate('40702810305310000014', { bik: '042202894' });
  assert.equal(acc.ok, true, acc.reason);
  assert.equal(acc.scheme, 'standard');

  const noBik = rv.validate('40702810305310000014');
  assert.equal(noBik.ok, false);
  assert.equal(noBik.code, 'bik_required');

  const unknown = rv.validate('12345');
  assert.equal(unknown.ok, false);
  assert.equal(unknown.code, 'unknown_type');

  const forced = rv.validate('7707083893', { type: 'snils' });
  assert.equal(forced.ok, false);
  assert.equal(forced.code, 'bad_length');
});

// ---------- Веб-страница ----------

test('web/index.html соответствует шаблону и ядру', () => {
  const out = execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'build-web.js'), '--check'], {
    encoding: 'utf8'
  });
  assert.match(out, /актуален/);
});

test('веб-страница автономна: без внешних ресурсов и сетевых вызовов', () => {
  const html = fs.readFileSync(path.join(ROOT, 'web', 'index.html'), 'utf8');
  assert.ok(html.includes('window.RuValidators'), 'ядро встроено в страницу');
  assert.ok(html.includes('Валидатор российских реквизитов'));
  assert.ok(!/<script[^>]*\bsrc\s*=/i.test(html), 'нет внешних скриптов');
  assert.ok(!/<link[^>]*\bhref\s*=/i.test(html), 'нет внешних стилей');
  assert.ok(!/https?:\/\//i.test(html), 'нет внешних URL');
  assert.ok(!/\bfetch\s*\(/.test(html), 'нет fetch');
  assert.ok(!/XMLHttpRequest/.test(html), 'нет XMLHttpRequest');
});

// ---------- CLI ----------

function runCli(args, input) {
  return spawnSync(process.execPath, [CLI].concat(args), { encoding: 'utf8', input: input });
}

test('CLI: корректный ИНН — код 0', () => {
  const r = runCli(['7707083893']);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /OK\s+ИНН 7707083893/);
});

test('CLI: некорректный ИНН — код 1 и причина', () => {
  const r = runCli(['7707083894']);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /FAIL ИНН 7707083894/);
  assert.match(r.stdout, /должна быть 3/);
});

test('CLI: счёт с БИК и JSON-вывод', () => {
  const r = runCli(['--json', '--bik', '042202894', '40702810305310000014']);
  assert.equal(r.status, 0, r.stderr);
  const data = JSON.parse(r.stdout);
  assert.equal(data.length, 1);
  assert.equal(data[0].ok, true);
  assert.equal(data[0].scheme, 'standard');
});

test('CLI: несколько значений через stdin', () => {
  const r = runCli([], '7707083893\n7707083894\n');
  assert.equal(r.status, 1);
  const lines = r.stdout.trim().split(/\r?\n/);
  assert.equal(lines.length, 2);
  assert.match(lines[0], /^OK/);
  assert.match(lines[1], /^FAIL/);
});

test('CLI: справка и версия', () => {
  const help = runCli(['--help']);
  assert.equal(help.status, 0);
  assert.match(help.stdout, /Использование/);

  const ver = runCli(['--version']);
  assert.equal(ver.status, 0);
  assert.equal(ver.stdout.trim(), rv.VERSION);
});

test('CLI: ошибка аргументов — код 2', () => {
  const r = runCli(['--type', 'passport', '123']);
  assert.equal(r.status, 2);
  const bad = runCli(['--unknown-flag']);
  assert.equal(bad.status, 2);
});
