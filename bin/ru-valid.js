#!/usr/bin/env node
'use strict';

var rv = require('../src/ru-validators.js');
var fs = require('node:fs');

var TYPES = ['inn', 'ogrn', 'snils', 'bik', 'account'];
var MODES = ['auto', 'standard', 'rkc'];

var HELP = [
  'ru-valid — формальная проверка российских реквизитов по контрольным суммам',
  '',
  'Использование:',
  '  ru-valid [опции] <номер> [<номер> ...]',
  '  номера можно передать по одному в строке через stdin',
  '',
  'Опции:',
  '  --type <inn|ogrn|snils|bik|account>  тип реквизита (по умолчанию — по количеству цифр)',
  '  --bik <9 цифр>                       БИК для проверки расчётного счёта',
  '  --mode <auto|standard|rkc>           схема контрольного ключа счёта (по умолчанию auto)',
  '  --json                               вывести результат в JSON',
  '  -h, --help                           эта справка',
  '  -v, --version                        версия',
  '',
  'Коды выхода:',
  '  0 — все значения корректны',
  '  1 — есть некорректные значения',
  '  2 — ошибка в аргументах',
  '',
  'Проверяется только формальная корректность (длина и контрольная сумма).',
  'Существование ИНН, банка или счёта не проверяется.'
].join('\n');

function parseArgs(argv) {
  var opts = { type: null, bik: null, mode: 'auto', json: false, help: false, version: false };
  var values = [];
  var i;
  for (i = 0; i < argv.length; i++) {
    var arg = argv[i];
    if (arg === '-h' || arg === '--help') {
      opts.help = true;
    } else if (arg === '-v' || arg === '--version') {
      opts.version = true;
    } else if (arg === '--json') {
      opts.json = true;
    } else if (arg === '--type' || arg === '--bik' || arg === '--mode') {
      var next = argv[++i];
      if (next === undefined) throw new Error('Не указано значение для ' + arg);
      opts[arg.slice(2)] = next;
    } else if (arg.indexOf('--type=') === 0) {
      opts.type = arg.slice(7);
    } else if (arg.indexOf('--bik=') === 0) {
      opts.bik = arg.slice(6);
    } else if (arg.indexOf('--mode=') === 0) {
      opts.mode = arg.slice(7);
    } else if (arg === '--') {
      values = values.concat(argv.slice(i + 1));
      break;
    } else if (arg.length > 1 && arg[0] === '-') {
      throw new Error('Неизвестная опция: ' + arg);
    } else {
      values.push(arg);
    }
  }
  return { opts: opts, values: values };
}

function labelOf(res) {
  if (res.kind === 'ogrn' && res.subtype === 'ogrnip') return 'ОГРНИП';
  return rv.KIND_LABELS[res.kind] || 'Значение';
}

function formatResult(res) {
  var mark = res.ok ? 'OK  ' : 'FAIL';
  var value = res.normalized || '(пусто)';
  var tail;
  if (res.ok) {
    tail = res.kind === 'account' && res.scheme === 'rkc' ? 'корректно (схема РКЦ)' : 'корректно';
  } else {
    tail = res.reason;
  }
  return mark + ' ' + labelOf(res) + ' ' + value + ' — ' + tail;
}

function main() {
  var parsed;
  try {
    parsed = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(err.message);
    console.error('Справка: ru-valid --help');
    process.exitCode = 2;
    return;
  }

  var opts = parsed.opts;
  var values = parsed.values;

  if (opts.help) {
    console.log(HELP);
    return;
  }
  if (opts.version) {
    console.log(rv.VERSION);
    return;
  }

  if (opts.type !== null && TYPES.indexOf(opts.type) === -1) {
    console.error('Неизвестный тип: ' + opts.type + '. Допустимо: ' + TYPES.join(', '));
    process.exitCode = 2;
    return;
  }
  if (MODES.indexOf(opts.mode) === -1) {
    console.error('Неизвестная схема: ' + opts.mode + '. Допустимо: ' + MODES.join(', '));
    process.exitCode = 2;
    return;
  }

  if (values.length === 0 && !process.stdin.isTTY) {
    try {
      var text = fs.readFileSync(0, 'utf8');
      values = text
        .split(/\r?\n/)
        .map(function (s) { return s.trim(); })
        .filter(function (s) { return s.length > 0; });
    } catch (err) {
      // stdin недоступен — покажем сообщение о пустом вводе ниже
    }
  }

  if (values.length === 0) {
    console.error('Не передано ни одного значения. Справка: ru-valid --help');
    process.exitCode = 2;
    return;
  }

  var results = values.map(function (value) {
    return rv.validate(value, {
      type: opts.type || undefined,
      bik: opts.bik || undefined,
      mode: opts.mode
    });
  });

  if (opts.json) {
    console.log(JSON.stringify(results, null, 2));
  } else {
    results.forEach(function (res) { console.log(formatResult(res)); });
  }

  process.exitCode = results.every(function (r) { return r.ok; }) ? 0 : 1;
}

main();
