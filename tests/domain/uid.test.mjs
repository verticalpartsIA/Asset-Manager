import test from 'node:test';
import assert from 'node:assert/strict';
import { formatarUid, proximoSequencial } from '../../public/js/domain/uid.js';

test('formatarUid preenche com zeros à esquerda até 3 dígitos', () => {
  assert.equal(formatarUid(1), '001');
  assert.equal(formatarUid(42), '042');
  assert.equal(formatarUid(1000), '1000');
});

test('proximoSequencial começa em 1 quando o tipo ainda não tem sequência', () => {
  const resultado = proximoSequencial({}, 'CL');
  assert.equal(resultado.numero, 1);
  assert.deepEqual(resultado.sequencia, { CL: 1 });
});

test('proximoSequencial incrementa a partir do valor atual', () => {
  const resultado = proximoSequencial({ CL: 7 }, 'CL');
  assert.equal(resultado.numero, 8);
  assert.deepEqual(resultado.sequencia, { CL: 8 });
});

test('proximoSequencial não altera o objeto original (imutável)', () => {
  const original = { NB: 5 };
  proximoSequencial(original, 'NB');
  assert.deepEqual(original, { NB: 5 });
});

test('a sequência de um tipo não afeta a de outro', () => {
  const r = proximoSequencial({ NB: 31, CL: 2 }, 'CL');
  assert.equal(r.numero, 3);
  assert.deepEqual(r.sequencia, { NB: 31, CL: 3 });
});

test('o número nunca volta: chamadas seguidas sempre crescem, mesmo com lacunas', () => {
  let seq = { NB: 31 };
  const vistos = [];
  for (let i = 0; i < 3; i++) { const r = proximoSequencial(seq, 'NB'); vistos.push(r.numero); seq = r.sequencia; }
  assert.deepEqual(vistos, [32, 33, 34]);
});
