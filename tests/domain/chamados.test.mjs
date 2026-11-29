import test from 'node:test';
import assert from 'node:assert/strict';
import { proximoIdChamado, validarAnexo, indicadoresSuporte, LIMITE_ANEXOS, LIMITE_ANEXO_BYTES } from '../../public/js/domain/chamados.js';
import { classificarSla } from '../../public/js/domain/sla.js';

test('proximoIdChamado começa em TK-001', () => {
  assert.equal(proximoIdChamado([], []), 'TK-001');
  assert.equal(proximoIdChamado(undefined, undefined), 'TK-001');
});

test('proximoIdChamado usa o maior número, não a quantidade de chamados', () => {
  assert.equal(proximoIdChamado([{ id: 'TK-001' }, { id: 'TK-003' }], []), 'TK-004');
});

test('proximoIdChamado não reaproveita número de chamado que está na lixeira', () => {
  // cenário do defeito: TK-001..TK-003, o TK-002 foi para a lixeira; antes o próximo virava TK-003 (duplicado)
  const ativos = [{ id: 'TK-001' }, { id: 'TK-003' }];
  const lixeira = [{ id: 'TK-002' }];
  assert.equal(proximoIdChamado(ativos, lixeira), 'TK-004');
});

test('proximoIdChamado ignora ids fora do padrão e passa de 999', () => {
  assert.equal(proximoIdChamado([{ id: 'X-9' }, { id: 'TK-abc' }, { id: 'TK-999' }], []), 'TK-1000');
});

test('validarAnexo aceita dentro dos limites e recusa arquivo grande ou excesso de anexos', () => {
  assert.equal(validarAnexo({ size: 1000 }, 0).ok, true);
  assert.equal(validarAnexo({ size: LIMITE_ANEXO_BYTES + 1 }, 0).ok, false);
  assert.equal(validarAnexo({ size: LIMITE_ANEXO_BYTES }, 0).ok, true);
  assert.equal(validarAnexo({ size: 10 }, LIMITE_ANEXOS).ok, false);
  assert.match(validarAnexo({ size: 10 }, LIMITE_ANEXOS).erro, /anexos/);
});

const H = 3600000;
const agora = Date.parse('2026-11-28T12:00:00Z');
const iso = (msAtras) => new Date(agora - msAtras).toISOString();

test('indicadoresSuporte conta abertos e SLA próximo (≤ 4 h) só entre os abertos', () => {
  const tickets = [
    { id: 'a', status: 'novo', sla_due_at: new Date(agora + 2 * H).toISOString(), created_at: iso(10 * H) },
    { id: 'b', status: 'andamento', sla_due_at: new Date(agora + 30 * H).toISOString(), created_at: iso(5 * H) },
    { id: 'c', status: 'novo', sla_due_at: new Date(agora - 1 * H).toISOString(), created_at: iso(30 * H) },
    { id: 'd', status: 'fechado', sla_due_at: new Date(agora + 1 * H).toISOString(), created_at: iso(30 * H), resolved_at: iso(1 * H) }
  ];
  const r = indicadoresSuporte(tickets, agora, classificarSla);
  assert.equal(r.abertos, 3);
  assert.equal(r.slaProximo, 1);
});

test('indicadoresSuporte conta fechado (encerrado pelo técnico) em resolvidos e no MTTR', () => {
  const tickets = [
    { status: 'resolvido', created_at: iso(10 * H), resolved_at: iso(6 * H) },   // 4 h
    { status: 'fechado', created_at: iso(20 * H), resolved_at: iso(12 * H) }     // 8 h
  ];
  const r = indicadoresSuporte(tickets, agora, classificarSla);
  assert.equal(r.resolvidos7dias, 2);
  assert.equal(r.mttrHoras, 6);
});

test('indicadoresSuporte usa resolved_at, não updated_at, e só conta os últimos 7 dias', () => {
  const tickets = [
    { status: 'resolvido', created_at: iso(100 * H), resolved_at: iso(98 * H), updated_at: iso(1 * H) },       // duração 2 h, edição recente
    { status: 'fechado', created_at: iso(400 * H), resolved_at: iso(300 * H) }                                // há mais de 7 dias
  ];
  const r = indicadoresSuporte(tickets, agora, classificarSla);
  assert.equal(r.resolvidos7dias, 1);
  assert.equal(r.mttrHoras, 51); // (2 + 100) / 2
});

test('indicadoresSuporte sem dados devolve zeros e tolera datas inválidas', () => {
  assert.deepEqual(indicadoresSuporte([], agora, classificarSla), { abertos: 0, slaProximo: 0, resolvidos7dias: 0, mttrHoras: 0 });
  const r = indicadoresSuporte([{ status: 'fechado', created_at: 'lixo', resolved_at: 'lixo' }], agora, classificarSla);
  assert.equal(r.resolvidos7dias, 0);
  assert.equal(r.mttrHoras, 0);
});
