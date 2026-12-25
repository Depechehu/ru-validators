/*!
 * ru-validators — формальная проверка российских реквизитов по контрольным суммам.
 * ИНН (10/12 цифр), ОГРН/ОГРНИП (13/15), СНИЛС (11), БИК (9), расчётный счёт (20, вместе с БИК).
 *
 * Ноль зависимостей. UMD: Node.js (require) и браузер (window.RuValidators).
 * Важно: проверяется только формальная корректность (длина и контрольная сумма).
 * Существование ИНН, банка или счёта не проверяется.
 *
 * Лицензия: MIT.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.RuValidators = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var VERSION = '0.1.0';

  var KIND_LABELS = {
    inn: 'ИНН',
    ogrn: 'ОГРН',
    ogrnip: 'ОГРНИП',
    snils: 'СНИЛС',
    bik: 'БИК',
    account: 'Расчётный счёт'
  };

  // Пробелы (включая неразрывный) и дефисы разных видов — разделители, которые убираем.
  var SEPARATORS = /[\s\u00A0\u2010-\u2015\-]/g;

  function normalize(value) {
    if (value === null || value === undefined) return '';
    return String(value).replace(SEPARATORS, '');
  }

  function isDigits(s) {
    return /^\d+$/.test(s);
  }

  function fail(kind, normalized, code, reason) {
    return { ok: false, kind: kind, normalized: normalized, code: code, reason: reason };
  }

  function pass(kind, normalized, extra) {
    var res = { ok: true, kind: kind, normalized: normalized, code: null, reason: null };
    if (extra) {
      for (var key in extra) {
        if (Object.prototype.hasOwnProperty.call(extra, key)) res[key] = extra[key];
      }
    }
    return res;
  }

  function labelOf(kind) {
    return KIND_LABELS[kind] || 'Значение';
  }

  // Общая проверка: не пусто, только цифры, допустимая длина, не все нули.
  function prepare(kind, value, allowedLengths) {
    var normalized = normalize(value);
    if (normalized === '') {
      return { error: fail(kind, normalized, 'empty', 'Пустое значение') };
    }
    if (!isDigits(normalized)) {
      return {
        error: fail(kind, normalized, 'bad_chars', 'Допускаются только цифры; пробелы и дефисы можно использовать как разделители')
      };
    }
    if (allowedLengths.indexOf(normalized.length) === -1) {
      var expected = allowedLengths.join(' или ');
      return {
        error: fail(kind, normalized, 'bad_length', 'Ожидается ' + expected + ' цифр, а введено ' + normalized.length)
      };
    }
    if (/^0+$/.test(normalized)) {
      return { error: fail(kind, normalized, 'zeros', labelOf(kind) + ' не может состоять из одних нулей') };
    }
    return { normalized: normalized };
  }

  function checksumMod11(digits, weights) {
    var sum = 0;
    for (var i = 0; i < weights.length; i++) sum += digits[i] * weights[i];
    return (sum % 11) % 10;
  }

  // ИНН: 10 цифр (юрлицо) или 12 цифр (физлицо).
  function validateInn(value) {
    var kind = 'inn';
    var p = prepare(kind, value, [10, 12]);
    if (p.error) return p.error;
    var s = p.normalized;
    var d = s.split('').map(Number);

    if (s.length === 10) {
      var weights10 = [2, 4, 10, 3, 5, 9, 4, 6, 8];
      var expected10 = checksumMod11(d, weights10);
      if (d[9] !== expected10) {
        return fail(
          kind, s, 'checksum',
          'Контрольная сумма не сошлась: последняя цифра должна быть ' + expected10 + ', а указана ' + d[9]
        );
      }
      return pass(kind, s);
    }

    var weights11 = [7, 2, 4, 10, 3, 5, 9, 4, 6, 8];
    var weights12 = [3, 7, 2, 4, 10, 3, 5, 9, 4, 6, 8];
    var expected11 = checksumMod11(d, weights11);
    var expected12 = checksumMod11(d, weights12);

    if (d[10] !== expected11 || d[11] !== expected12) {
      var parts = [];
      if (d[10] !== expected11) parts.push('11-я цифра должна быть ' + expected11 + ', а указана ' + d[10]);
      if (d[11] !== expected12) parts.push('12-я цифра должна быть ' + expected12 + ', а указана ' + d[11]);
      return fail(kind, s, 'checksum', 'Контрольная сумма не сошлась: ' + parts.join('; '));
    }
    return pass(kind, s);
  }

  // ОГРН (13 цифр) и ОГРНИП (15 цифр).
  function validateOgrn(value) {
    var kind = 'ogrn';
    var p = prepare(kind, value, [13, 15]);
    if (p.error) return p.error;
    var s = p.normalized;
    var d = s.split('').map(Number);

    if (s.length === 13) {
      var expected13 = (Number(s.slice(0, 12)) % 11) % 10;
      if (d[12] !== expected13) {
        return fail(
          kind, s, 'checksum',
          'Контрольная сумма не сошлась: 13-я цифра должна быть ' + expected13 + ', а указана ' + d[12]
        );
      }
      return pass(kind, s, { subtype: 'ogrn' });
    }

    var expected15 = (Number(s.slice(0, 14)) % 13) % 10;
    if (d[14] !== expected15) {
      return fail(
        kind, s, 'checksum',
        'Контрольная сумма не сошлась: 15-я цифра должна быть ' + expected15 + ', а указана ' + d[14]
      );
    }
    return pass(kind, s, { subtype: 'ogrnip' });
  }

  // СНИЛС: 11 цифр, контрольное число — две последние цифры.
  function validateSnils(value) {
    var kind = 'snils';
    var p = prepare(kind, value, [11]);
    if (p.error) return p.error;
    var s = p.normalized;
    var d = s.split('').map(Number);

    var sum = 0;
    for (var i = 0; i < 9; i++) sum += d[i] * (9 - i);

    var expected;
    if (sum < 100) {
      expected = sum;
    } else if (sum === 100 || sum === 101) {
      expected = 0;
    } else {
      expected = sum % 101;
      if (expected === 100) expected = 0;
    }

    var actual = d[9] * 10 + d[10];
    if (expected !== actual) {
      return fail(
        kind, s, 'checksum',
        'Контрольное число не сошлось: ожидается ' + pad2(expected) + ', а указано ' + pad2(actual)
      );
    }
    return pass(kind, s);
  }

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  // БИК: 9 цифр, начинается с 04, код территории (разряды 3–4) не 00.
  function validateBik(value) {
    var kind = 'bik';
    var p = prepare(kind, value, [9]);
    if (p.error) return p.error;
    var s = p.normalized;

    if (s.slice(0, 2) !== '04') {
      return fail(kind, s, 'format', 'БИК российской кредитной организации должен начинаться с 04');
    }
    if (s.slice(2, 4) === '00') {
      return fail(kind, s, 'format', 'Код территории в разрядах 3–4 не может быть 00');
    }
    return pass(kind, s);
  }

  // Контрольный ключ расчётного счёта (Письмо Банка России от 08.09.1997 № 515).
  // mode = 'standard' — счёт открыт в кредитной организации: берутся разряды 7–9 БИК;
  // mode = 'rkc'      — счёт открыт в подразделении Банка России (РКЦ):
  //                     разряды 5–6 БИК, дополненные слева нулём до трёх цифр.
  // Возвращает ожидаемую 9-ю цифру счёта (0–9) или null при неверном формате входа.
  var ACCOUNT_WEIGHTS = [7, 1, 3];

  function accountKey(account, bik, mode) {
    var acc = normalize(account);
    var b = normalize(bik);
    if (!/^\d{20}$/.test(acc) || !/^\d{9}$/.test(b)) return null;

    var scheme = mode === 'rkc' ? 'rkc' : 'standard';
    var prefix = scheme === 'rkc' ? b.slice(4, 6).padStart(3, '0') : b.slice(6, 9);
    // 9-я цифра (контрольный ключ) при расчёте приравнивается нулю.
    var accountZeroed = acc.slice(0, 8) + '0' + acc.slice(9);
    var digits = prefix + accountZeroed; // 23 цифры

    var sum = 0;
    for (var i = 0; i < 23; i++) {
      sum += (Number(digits[i]) * ACCOUNT_WEIGHTS[i % 3]) % 10;
    }
    return ((sum % 10) * 3) % 10;
  }

  // Расчётный счёт: 20 цифр, нужен БИК.
  // options.mode: 'auto' (по умолчанию), 'standard', 'rkc'.
  function validateAccount(value, bik, options) {
    var kind = 'account';
    var opts = options || {};
    var mode = opts.mode || 'auto';

    var p = prepare(kind, value, [20]);
    if (p.error) return p.error;
    var s = p.normalized;

    if (bik === null || bik === undefined || normalize(bik) === '') {
      return fail(kind, s, 'bik_required', 'Для проверки расчётного счёта нужен БИК (9 цифр)');
    }
    var bikCheck = validateBik(bik);
    if (!bikCheck.ok) {
      return fail(kind, s, 'bik_invalid', 'БИК указан некорректно: ' + bikCheck.reason);
    }
    var b = bikCheck.normalized;
    var actual = Number(s[8]);

    function matches(scheme) {
      return accountKey(s, b, scheme) === actual;
    }

    if (mode === 'standard' || mode === 'rkc') {
      if (matches(mode)) return pass(kind, s, { scheme: mode });
      var expected = accountKey(s, b, mode);
      var schemeNote = mode === 'rkc' ? ' (схема РКЦ: разряды 5–6 БИК, дополненные слева нулём)' : '';
      return fail(
        kind, s, 'checksum',
        'Контрольный ключ не сошёлся' + schemeNote + ': 9-я цифра счёта должна быть ' + expected + ', а указана ' + actual
      );
    }

    // auto: сначала стандартная схема, затем схема РКЦ.
    if (matches('standard')) return pass(kind, s, { scheme: 'standard' });
    if (matches('rkc')) return pass(kind, s, { scheme: 'rkc' });

    return fail(
      kind, s, 'checksum',
      'Контрольный ключ не сошёлся: при стандартной схеме 9-я цифра должна быть ' +
        accountKey(s, b, 'standard') + ', по схеме РКЦ — ' + accountKey(s, b, 'rkc') +
        ', а указана ' + actual
    );
  }

  // Тип реквизита по количеству цифр (эвристика; для счёта нужен БИК).
  function detectKind(value) {
    var s = normalize(value);
    if (!s || !isDigits(s)) return null;
    switch (s.length) {
      case 9:
        return s.slice(0, 2) === '04' ? 'bik' : null;
      case 10:
      case 12:
        return 'inn';
      case 11:
        return 'snils';
      case 13:
      case 15:
        return 'ogrn';
      case 20:
        return 'account';
      default:
        return null;
    }
  }

  // Универсальная проверка: тип определяется по длине или задаётся в options.type.
  // options.bik нужен для расчётного счёта; options.mode — схема ключа счёта.
  function validate(value, options) {
    var opts = options || {};
    var type = opts.type || detectKind(value);

    if (type === 'inn') return validateInn(value);
    if (type === 'ogrn') return validateOgrn(value);
    if (type === 'snils') return validateSnils(value);
    if (type === 'bik') return validateBik(value);
    if (type === 'account') return validateAccount(value, opts.bik, { mode: opts.mode });

    return fail(
      type || null,
      normalize(value),
      'unknown_type',
      'Не удалось определить тип реквизита: проверьте количество цифр или укажите тип явно'
    );
  }

  return {
    VERSION: VERSION,
    KIND_LABELS: KIND_LABELS,
    normalize: normalize,
    detectKind: detectKind,
    validate: validate,
    validateInn: validateInn,
    validateOgrn: validateOgrn,
    validateSnils: validateSnils,
    validateBik: validateBik,
    validateAccount: validateAccount,
    accountKey: accountKey
  };
});
