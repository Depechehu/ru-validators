'use strict';

// Тесты конструктора обращений (web/obrashcheniya.html):
// 1) страница автономна — нет внешних запросов и подключаемых ресурсов;
// 2) ядро (script#core) собирает документ для каждого типа обращения;
// 3) незаполненные обязательные поля отмечаются, необязательные — не ломают текст;
// 4) встроенная проверка ИНН/ОГРН совпадает с правилами ru-validators.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const HTML_PATH = path.join(__dirname, '..', 'web', 'obrashcheniya.html');
const html = fs.readFileSync(HTML_PATH, 'utf8');

function loadCore() {
  const m = /<script id="core">([\s\S]*?)<\/script>/.exec(html);
  assert.ok(m, 'В HTML должен быть <script id="core">');
  const sandbox = { module: { exports: {} } };
  vm.runInNewContext(m[1], sandbox, { filename: 'obrashcheniya-core.js' });
  return sandbox.module.exports;
}

const core = loadCore();

test('HTML: базовая разметка и русский язык страницы', () => {
  assert.match(html, /^<!DOCTYPE html>/i);
  assert.match(html, /<html lang="ru">/);
  assert.match(html, /<meta charset="utf-8">/);
  assert.match(html, /<meta name="viewport"/);
  assert.match(html, /<title>[^<]+<\/title>/);
  assert.match(html, /<script id="core">/);
});

test('HTML: автономность — нет внешних ресурсов и сетевых запросов', () => {
  assert.doesNotMatch(html, /<script[^>]+\bsrc\s*=/i, 'внешний скрипт');
  assert.doesNotMatch(html, /<link[^>]+\bhref\s*=/i, 'внешняя таблица стилей или шрифт');
  assert.doesNotMatch(html, /@import\s/i, '@import');
  assert.doesNotMatch(html, /url\(\s*['"]?https?:\/\//i, 'внешний url()');
  assert.doesNotMatch(html, /\bfetch\s*\(/, 'fetch()');
  assert.doesNotMatch(html, /\bXMLHttpRequest\b/, 'XMLHttpRequest');
  assert.doesNotMatch(html, /sendBeacon\s*\(/, 'sendBeacon()');
  assert.doesNotMatch(html, /<img[^>]+\bsrc\s*=\s*['"]https?:\/\//i, 'внешняя картинка');
  assert.doesNotMatch(html, /<iframe\b/i, 'iframe');
});

test('Ядро: у каждого типа обращения есть название, поля, текст, приложения и подсказка', () => {
  assert.ok(Array.isArray(core.TYPES) && core.TYPES.length >= 9);
  const ids = new Set();
  for (const t of core.TYPES) {
    assert.ok(t.id && !ids.has(t.id), 'уникальный id: ' + t.id);
    ids.add(t.id);
    assert.ok(t.name && t.tagline, 'название и подпись: ' + t.id);
    assert.ok(t.docTitle && /^[А-ЯЁ ]+$/.test(t.docTitle), 'заголовок документа: ' + t.id);
    assert.ok(t.toOrgLabel, 'подпись адресата: ' + t.id);
    assert.ok(Array.isArray(t.fields) && t.fields.length > 0, 'поля: ' + t.id);
    assert.ok(t.body && t.body.includes('{{'), 'шаблон текста: ' + t.id);
    assert.ok(Array.isArray(t.docs) && t.docs.length > 0, 'приложения: ' + t.id);
    assert.ok(t.help && t.help.length > 20, 'подсказка: ' + t.id);
  }
});

test('Ядро: поле demand — выпадающий список с вариантами', () => {
  for (const t of core.TYPES) {
    const demand = t.fields.find((f) => f.id === 'demand');
    if (demand) {
      assert.equal(demand.type, 'select', t.id);
      assert.ok(Array.isArray(demand.options) && demand.options.length >= 2, t.id);
    }
  }
});

function withDate(values) {
  return Object.assign({ doc_date: '2026-12-26' }, values);
}

test('Ядро: для каждого типа собирается полный документ по примеру', () => {
  for (const t of core.TYPES) {
    const res = core.buildDocument(t.id, withDate(t.sample));
    assert.equal(res.ok, true, t.id + ': ' + JSON.stringify(res.missing));
    assert.ok(res.missing.length === 0, t.id);
    assert.equal(res.title, t.docTitle, t.id);
    assert.ok(res.text.includes(t.docTitle), t.id + ': заголовок');
    assert.ok(res.text.includes(t.sample.to_org), t.id + ': адресат');
    assert.ok(res.text.includes(t.sample.from_name), t.id + ': заявитель');
    assert.ok(res.text.includes('Приложения:'), t.id + ': приложения');
    assert.ok(res.text.includes('Подпись:'), t.id + ': подпись');
    assert.doesNotMatch(res.text, /\{\{/, t.id + ': остались плейсхолдеры');
    // Строка подписи намеренно раздвинута пробелами, остальные строки — без двойных пробелов.
    const bodyLines = res.text.split('\n').filter((line) => !line.includes('Подпись:'));
    for (const line of bodyLines) {
      assert.doesNotMatch(line, /\s{2,}/, t.id + ': лишние пробелы в строке: ' + line);
    }
    assert.ok(res.text.endsWith('\n'), t.id + ': перевод строки в конце');
  }
});

test('Ядро: дата формата YYYY-MM-DD выводится как ДД.ММ.ГГГГ', () => {
  assert.equal(core.formatDate('2026-12-26'), '26.12.2026');
  assert.equal(core.formatDate('26.12.2026'), '26.12.2026');
  const res = core.buildDocument('tovar-brak', withDate(core.TYPES[0].sample));
  assert.ok(res.text.includes('26.12.2026'));
});

test('Ядро: пустые обязательные поля отмечаются и не исчезают бесследно', () => {
  const res = core.buildDocument('tovar-brak', {});
  assert.equal(res.ok, false);
  assert.ok(res.missing.length > 0);
  assert.ok(res.missing.includes('Продавец (магазин, организация, ИП)'));
  assert.ok(res.missing.includes('Дата документа'));
  assert.ok(res.text.includes('________'));
  assert.ok(res.text.includes('чек или иной документ, подтверждающий покупку'), 'подставляется запасной текст для необязательного поля');
});

test('Ядро: необязательные поля можно не заполнять', () => {
  const sample = Object.assign({}, core.TYPES[6].sample); // полиция
  delete sample.damage;
  delete sample.evidence;
  const res = core.buildDocument('police', withDate(sample));
  assert.equal(res.ok, true);
  assert.ok(res.text.includes('Причинённый ущерб: не указан'));
  assert.ok(res.text.includes('доказательства: не указаны'));
});

test('Ядро: дополнительные приложения из строки добавляются в список', () => {
  const res = core.buildDocument('tovar-brak', Object.assign(withDate(core.TYPES[0].sample), {
    extra_docs: 'Копия ответа магазина от 10.12.2026\n\nВидеозапись осмотра'
  }));
  assert.ok(res.text.includes('4. Копия ответа магазина от 10.12.2026'));
  assert.ok(res.text.includes('5. Видеозапись осмотра'));
});

test('Ядро: реквизиты в шапке — должность, ФИО, адрес, ИНН, ОГРН', () => {
  const res = core.buildDocument('tovar-brak', Object.assign(withDate(core.TYPES[0].sample), {
    to_addr: '125009, г. Москва, ул. Правды, д. 1',
    to_inn: '7707083893',
    to_ogrn: '1027700132195'
  }));
  assert.ok(res.text.includes('Генеральному директору Иванову И. И.'));
  assert.ok(res.text.includes('Адрес: 125009, г. Москва, ул. Правды, д. 1'));
  assert.ok(res.text.includes('ИНН: 7707083893'));
  assert.ok(res.text.includes('ОГРН: 1027700132195'));
  assert.equal(res.checks.length, 2);
  assert.ok(res.checks.every((c) => c.ok));
});

test('Ядро: проверка ИНН и ОГРН совпадает с правилами ru-validators', () => {
  assert.equal(core.validateInn('7707083893').ok, true);
  assert.equal(core.validateInn('500100732259').ok, true);
  assert.equal(core.validateInn('7707083894').ok, false);
  assert.equal(core.validateInn('770708389').ok, false);
  assert.equal(core.validateInn('770708389a').ok, false);
  assert.equal(core.validateOgrn('1027700132195').ok, true);
  assert.equal(core.validateOgrn('304500116000157').ok, true);
  assert.equal(core.validateOgrn('1027700132196').ok, false);
  assert.equal(core.validateOgrn('10277001321950').ok, false);

  const bad = core.buildDocument('tovar-brak', Object.assign(withDate(core.TYPES[0].sample), { to_inn: '7707083894' }));
  assert.equal(bad.checks[0].ok, false);
  assert.match(bad.checks[0].reason, /Контрольная сумма/);
});

test('Ядро: имя файла содержит тип и дату', () => {
  assert.equal(core.fileName('tovar-brak', { doc_date: '2026-12-26' }), 'tovar-brak-26-12-2026');
  assert.equal(core.fileName('police', {}), 'police-data');
});

test('Ядро: неизвестный тип — понятная ошибка', () => {
  assert.throws(() => core.buildDocument('net-takogo', {}), /Неизвестный тип обращения/);
});
