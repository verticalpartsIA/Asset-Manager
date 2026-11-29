import test from 'node:test';
import assert from 'node:assert/strict';
import { calcularRetencao, venceu, ANOS_RETENCAO } from '../../public/js/domain/retencao.js';

test('retenção é de 5 anos', () => {
  assert.equal(ANOS_RETENCAO, 5);
  assert.equal(calcularRetencao('2026-11-29T10:00:00.000Z'), '2031-11-29T10:00:00.000Z');
});

test('29/02 cai em 28/02 quando o ano de destino não é bissexto', () => {
  assert.equal(calcularRetencao('2024-02-29T12:00:00.000Z'), '2029-02-28T12:00:00.000Z');
});

test('29/02 de outro ciclo bissexto também cai em 28/02', () => {
  assert.equal(calcularRetencao('2020-02-29T12:00:00.000Z'), '2025-02-28T12:00:00.000Z');
});

test('31/01 e fim de mês se mantêm', () => {
  assert.equal(calcularRetencao('2026-01-31T00:00:00.000Z'), '2031-01-31T00:00:00.000Z');
});

test('data inválida lança erro', () => {
  assert.throws(() => calcularRetencao('nao-e-data'), /inválida/);
});

test('venceu: antes, depois e ausente', () => {
  const limite = '2031-11-29T10:00:00.000Z';
  assert.equal(venceu(limite, '2031-11-29T09:59:59.000Z'), false);
  assert.equal(venceu(limite, '2031-11-29T10:00:01.000Z'), true);
  assert.equal(venceu(null, '2040-01-01'), false);
  assert.equal(venceu('lixo', '2040-01-01'), false);
});
