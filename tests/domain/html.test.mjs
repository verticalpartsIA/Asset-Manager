import test from 'node:test';
import assert from 'node:assert/strict';
import { escapar, urlDados } from '../../public/js/domain/html.js';

test('escapar troca os cinco caracteres perigosos', () => {
  assert.equal(escapar('<img src=x onerror=alert(1)>'), '&lt;img src=x onerror=alert(1)&gt;');
  assert.equal(escapar('a & b "c" \'d\''), 'a &amp; b &quot;c&quot; &#39;d&#39;');
});

test('escapar trata nulo, indefinido e número', () => {
  assert.equal(escapar(null), '');
  assert.equal(escapar(undefined), '');
  assert.equal(escapar(0), '0');
  assert.equal(escapar(12.5), '12.5');
});

test('escapar não escapa duas vezes quando aplicado uma vez a texto simples', () => {
  assert.equal(escapar('João da Silva'), 'João da Silva');
  assert.equal(escapar('R&D'), 'R&amp;D');
});

test('escapar impede sair de um atributo com aspas', () => {
  const v = escapar('x" onmouseover="alert(1)');
  assert.ok(!v.includes('"'));
});

test('urlDados aceita data URL em base64 de imagem e de arquivo', () => {
  assert.equal(urlDados('data:image/png;base64,iVBORw0KGgo='), 'data:image/png;base64,iVBORw0KGgo=');
  assert.equal(urlDados('data:application/pdf;base64,JVBERi0xLjQ='), 'data:application/pdf;base64,JVBERi0xLjQ=');
  assert.equal(urlDados('data:;base64,AAAA'), 'data:;base64,AAAA');
});

test('urlDados recusa o que não é data URL em base64', () => {
  assert.equal(urlDados('javascript:alert(1)'), '');
  assert.equal(urlDados('https://exemplo.com/a.png'), '');
  assert.equal(urlDados('data:text/html,<script>alert(1)</script>'), '');
  assert.equal(urlDados('data:image/png;base64,AAAA" onerror="x'), '');
  assert.equal(urlDados(null), '');
  assert.equal(urlDados(''), '');
});
