import test from 'node:test';
import assert from 'node:assert/strict';
import { textoContem, campoCsv, montarCsv, agruparPorMes } from '../../public/js/domain/relatorios.js';

test('textoContem não falha com campo ausente e ignora maiúsculas', () => {
  assert.equal(textoContem(undefined, 'abc'), false);
  assert.equal(textoContem(null, 'abc'), false);
  assert.equal(textoContem('Dell Latitude', 'latit'), true);
  assert.equal(textoContem(123, '12'), true);
});

test('campoCsv deixa texto simples como está', () => {
  assert.equal(campoCsv('Notebook'), 'Notebook');
  assert.equal(campoCsv(0), '0');
  assert.equal(campoCsv(null), '');
});

test('campoCsv coloca entre aspas o que tem ponto e vírgula, aspas ou quebra de linha', () => {
  assert.equal(campoCsv('a;b'), '"a;b"');
  assert.equal(campoCsv('diz "oi"'), '"diz ""oi"""');
  assert.equal(campoCsv('linha1\nlinha2'), '"linha1\nlinha2"');
});

test('campoCsv neutraliza texto que o Excel leria como fórmula', () => {
  assert.equal(campoCsv('=SOMA(A1)'), "'=SOMA(A1)");
  assert.equal(campoCsv('+1'), "'+1");
  assert.equal(campoCsv('@cmd'), "'@cmd");
  assert.equal(campoCsv('-5'), "'-5");
});

test('montarCsv junta campos com ponto e vírgula e linhas com CRLF', () => {
  assert.equal(montarCsv([['UID', 'Modelo'], ['VP-1', 'X;Y']]), 'UID;Modelo\r\nVP-1;"X;Y"');
  assert.equal(montarCsv([]), '');
});

test('agruparPorMes ordena por mês (não pela ordem de entrada) e conta', () => {
  const itens = [{ d: '2026-09-15T12:00:00' }, { d: '2026-07-02T12:00:00' }, { d: '2026-09-01T12:00:00' }, { d: '2025-12-30T12:00:00' }];
  const r = agruparPorMes(itens, (i) => i.d);
  assert.deepEqual(r.map((g) => g.chave), ['2025-12', '2026-07', '2026-09']);
  assert.deepEqual(r.map((g) => g.total), [1, 1, 2]);
});

test('agruparPorMes ignora data ausente ou inválida', () => {
  const r = agruparPorMes([{ d: undefined }, { d: 'lixo' }, { d: '2026-03-10T12:00:00' }], (i) => i.d);
  assert.equal(r.length, 1);
  assert.equal(r[0].chave, '2026-03');
});

test('agruparPorMes dá um rótulo legível', () => {
  const r = agruparPorMes([{ d: '2026-03-10T12:00:00' }], (i) => i.d);
  assert.match(r[0].rotulo, /2026/);
});
