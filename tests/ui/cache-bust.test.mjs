import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// O deploy (.github/workflows/deploy-hostinger.yml, passo "Cache-bust dos módulos de domínio") troca
// o ?v= de cada módulo de public/js/domain/ pelo commit e reescreve os imports relativos entre eles.
// Os .js saem com max-age de 7 dias; sem isso o navegador mantém a cópia antiga. Estes testes garantem
// que o código continue no formato que o deploy sabe reescrever (e que o passo não seja removido).
const raiz = new URL('../../', import.meta.url);
const html = fs.readFileSync(new URL('public/index.html', raiz), 'utf8');
const dominio = new URL('public/js/domain/', raiz);
const arquivos = fs.readdirSync(dominio).filter((f) => f.endsWith('.js'));

test('toda tag de módulo de domínio no index.html tem ?v= (o deploy só reescreve as que têm)', () => {
  const tags = html.match(/<script[^>]*src="\.\/js\/domain\/[^"]*"/g) || [];
  assert.ok(tags.length >= 15, 'esperava ao menos 15 módulos na página, achei ' + tags.length);
  const sem = tags.filter((t) => !/src="\.\/js\/domain\/[A-Za-z0-9_]+\.js\?v=[0-9A-Za-z]+"/.test(t));
  assert.deepEqual(sem, [], 'tags de módulo sem ?v=<versão>: ' + sem.join(' | '));
});

test('todo módulo de js/domain é carregado pela página (senão ficaria sem cache-bust)', () => {
  const faltando = arquivos.filter((f) => !html.includes('./js/domain/' + f + '?v='));
  assert.deepEqual(faltando, [], 'módulos que a página não carrega com ?v=: ' + faltando.join(', '));
});

test('imports relativos entre módulos usam o formato que o deploy reescreve', () => {
  const ruins = [];
  for (const f of arquivos) {
    const linhas = fs.readFileSync(new URL(f, dominio), 'utf8').split('\n');
    linhas.forEach((l, i) => {
      if (/^\s*(import|export)\b.*\bfrom\s+["']\.{1,2}\//.test(l) || /\bimport\s*\(\s*["']\.{1,2}\//.test(l) || /^\s*import\s+["']\.{1,2}\//.test(l)) {
        // formato aceito: from './nome.js' (aspas simples, mesma pasta, sem query)
        if (!/\bfrom\s+'\.\/[A-Za-z0-9_]+\.js'/.test(l) || /import\s*\(/.test(l)) ruins.push(f + ':' + (i + 1) + ' ' + l.trim());
      }
    });
  }
  assert.deepEqual(ruins, [], 'imports fora do formato reescrito pelo deploy (use from \'./nome.js\'):\n' + ruins.join('\n'));
});

test('o deploy ainda tem o passo de cache-bust dos módulos e depende dos testes', () => {
  const deploy = fs.readFileSync(new URL('.github/workflows/deploy-hostinger.yml', raiz), 'utf8');
  assert.match(deploy, /name: Cache-bust dos módulos de domínio/);
  assert.match(deploy, /needs: testes/);
  assert.match(deploy, /uses: \.\/\.github\/workflows\/test\.yml/);
});
