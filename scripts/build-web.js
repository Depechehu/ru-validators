#!/usr/bin/env node
'use strict';

// Собирает автономную страницу web/index.html:
// встраивает ядро src/ru-validators.js в шаблон scripts/web-template.html.
// Запуск: node scripts/build-web.js [--check]
//   --check — только проверить, что web/index.html соответствует шаблону и ядру.

const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const templatePath = path.join(__dirname, 'web-template.html');
const corePath = path.join(root, 'src', 'ru-validators.js');
const outPath = path.join(root, 'web', 'index.html');
const PLACEHOLDER = '/*__CORE__*/';

function build() {
  const template = fs.readFileSync(templatePath, 'utf8');
  const core = fs.readFileSync(corePath, 'utf8');

  if (!template.includes(PLACEHOLDER)) {
    throw new Error('В шаблоне нет метки ' + PLACEHOLDER);
  }
  if (core.includes('</script')) {
    throw new Error('Ядро содержит </script — встраивать в страницу небезопасно');
  }

  return template.replace(PLACEHOLDER, () => core);
}

function main() {
  const output = build();
  const checkOnly = process.argv.includes('--check');

  if (checkOnly) {
    const current = fs.existsSync(outPath) ? fs.readFileSync(outPath, 'utf8') : null;
    if (current !== output) {
      console.error('web/index.html устарел: выполните node scripts/build-web.js');
      process.exitCode = 1;
      return;
    }
    console.log('web/index.html актуален');
    return;
  }

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, output, 'utf8');
  console.log('Собрано: web/index.html (' + Buffer.byteLength(output, 'utf8') + ' байт)');
}

try {
  main();
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
}
