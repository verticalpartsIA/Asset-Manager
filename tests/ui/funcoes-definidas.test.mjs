import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// Rede de segurança contra apagar uma função por engano: toda função que uma
// tela ou botão chama precisa estar declarada em index.html.
const HTML = fs.readFileSync(new URL('../../public/index.html', import.meta.url), 'utf8');

const declaradas = new Set();
for (const m of HTML.matchAll(/(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(/g)) declaradas.add(m[1]);

function handlersEmAtributos() {
  const nomes = new Set();
  for (const m of HTML.matchAll(/\bon(?:click|change|input|submit|keydown|blur|focus)=(?:\\?['"])?\s*([A-Za-z_$][\w$]*)\(/g)) nomes.add(m[1]);
  return nomes;
}

test('todo handler de botão ou campo (onclick, onchange...) aponta para função declarada', () => {
  const faltando = [...handlersEmAtributos()].filter((n) => !declaradas.has(n) && n !== 'function' && n !== 'event');
  assert.deepEqual(faltando, [], 'handlers sem função: ' + faltando.join(', '));
});

test('as telas do menu têm a função de renderização que showPage chama', () => {
  const chamadas = [...HTML.matchAll(/if \(pageName === '([\w-]+)'\) (\w+)\(/g)];
  assert.ok(chamadas.length >= 10, 'showPage deveria ter ao menos 10 telas');
  for (const [, tela, fn] of chamadas) assert.ok(declaradas.has(fn), 'tela "' + tela + '" chama ' + fn + ', que não existe');
});
