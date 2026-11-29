import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validarCpf, formatarCpf, mascararCpf,
  validarTelefoneBR, formatarTelefone, normalizarE164
} from '../../public/js/domain/documentos.js';

// Casos da issue #56
test('CPF válido com máscara', () => {
  assert.equal(validarCpf('529.982.247-25'), true);
});

test('CPF válido sem máscara', () => {
  assert.equal(validarCpf('52998224725'), true);
});

test('CPF com sequência repetida é inválido', () => {
  assert.equal(validarCpf('111.111.111-11'), false);
  assert.equal(validarCpf('00000000000'), false);
});

test('CPF com dígito verificador errado é inválido', () => {
  assert.equal(validarCpf('123.456.789-00'), false);
});

test('CPF incompleto, vazio ou nulo é inválido', () => {
  assert.equal(validarCpf('1234'), false);
  assert.equal(validarCpf(''), false);
  assert.equal(validarCpf(null), false);
});

test('formatarCpf aplica máscara progressiva e ignora não-dígitos', () => {
  assert.equal(formatarCpf('5299'), '529.9');
  assert.equal(formatarCpf('52998224725'), '529.982.247-25');
  assert.equal(formatarCpf('529.982.247-25999'), '529.982.247-25');
});

test('mascararCpf oculta os extremos e devolve vazio se incompleto', () => {
  assert.equal(mascararCpf('529.982.247-25'), '***.982.247-**');
  assert.equal(mascararCpf('123'), '');
});

test('telefone celular válido', () => {
  const r = validarTelefoneBR('(11) 91234-5678');
  assert.deepEqual([r.valido, r.tipo], [true, 'celular']);
});

test('telefone fixo é válido, mas bloqueado quando exige celular', () => {
  const fixo = validarTelefoneBR('(11) 1234-5678'); // caso literal da issue
  assert.deepEqual([fixo.valido, fixo.tipo], [true, 'fixo']);
  assert.equal(validarTelefoneBR('(11) 1234-5678', { exigirCelular: true }).valido, false);
});

test('DDD inexistente é inválido', () => {
  assert.equal(validarTelefoneBR('(00) 91234-5678').valido, false);
  assert.equal(validarTelefoneBR('(10) 91234-5678').valido, false);
});

test('dígitos faltando é inválido', () => {
  assert.equal(validarTelefoneBR('(11) 9123-456').valido, false);
});

test('celular sem o 9 após o DDD é inválido', () => {
  assert.equal(validarTelefoneBR('(11) 81234-5678').valido, false);
});

test('aceita prefixo +55', () => {
  assert.equal(validarTelefoneBR('+55 11 91234-5678').valido, true);
});

test('formatarTelefone aplica máscara de celular e de fixo', () => {
  assert.equal(formatarTelefone('11912345678'), '(11) 91234-5678');
  assert.equal(formatarTelefone('1132345678'), '(11) 3234-5678');
  assert.equal(formatarTelefone('119'), '(11) 9');
  assert.equal(formatarTelefone(''), '');
});

test('normalizarE164 gera +55 e rejeita inválido', () => {
  assert.equal(normalizarE164('(11) 91234-5678'), '+5511912345678');
  assert.equal(normalizarE164('+55 11 91234-5678'), '+5511912345678');
  assert.equal(normalizarE164('(00) 91234-5678'), '');
});

// Mesma tabela de casos usada em supabase/tests/spec-006-rls.test.sql (paridade JS ↔ SQL)
import { readFileSync } from 'node:fs';
const casos = JSON.parse(readFileSync(new URL('../fixtures/documentos-casos.json', import.meta.url), 'utf8'));

test('paridade: casos compartilhados de CPF', () => {
  for (const c of casos.cpf) assert.equal(validarCpf(c.valor), c.valido, 'CPF ' + c.valor);
});

test('paridade: casos compartilhados de telefone', () => {
  for (const c of casos.telefone) assert.equal(validarTelefoneBR(c.valor).valido, c.valido, 'Telefone ' + c.valor);
});
