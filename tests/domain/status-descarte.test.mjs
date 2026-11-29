import test from 'node:test';
import assert from 'node:assert/strict';
import { validarMudancaStatus, descartar, alocacaoAtivaDoAtivo } from '../../public/js/domain/movimentacao.js';

const resp = { id: 'u1', name: 'Admin', role: 'admin' };
function estado() {
  return {
    employees: [{ id: 2, name: 'Bruno', status: 'active' }],
    assets: [
      { id: 'a1', uid: 'NB-1', brand: 'Dell', model: 'X', status: 'available' },
      { id: 'a2', uid: 'NB-2', brand: 'HP', model: 'Y', status: 'assigned' }
    ],
    allocations: [{ id: 'al1', employee_id: 2, asset_uid: 'NB-2', status: 'active', date: '2026-01-01T00:00:00Z', historico_registrado: true }],
    history: []
  };
}

test('ativo alocado não pode virar Disponível/Manutenção/Inativo na troca manual', () => {
  const e = estado();
  ['available', 'maintenance', 'inactive'].forEach(function (s) {
    const r = validarMudancaStatus(e.assets[1], e.allocations, s, e.employees);
    assert.equal(r.ok, false);
    assert.match(r.erro, /alocado a Bruno/);
  });
});

test('ativo sem alocação não pode ser marcado Alocado à mão', () => {
  const e = estado();
  const r = validarMudancaStatus(e.assets[0], e.allocations, 'assigned', e.employees);
  assert.equal(r.ok, false);
  assert.match(r.erro, /Alocações/);
});

test('trocas coerentes continuam permitidas', () => {
  const e = estado();
  assert.equal(validarMudancaStatus(e.assets[0], e.allocations, 'maintenance', e.employees).ok, true);
  assert.equal(validarMudancaStatus(e.assets[0], e.allocations, 'inactive', e.employees).ok, true);
  assert.equal(validarMudancaStatus(e.assets[1], e.allocations, 'assigned', e.employees).ok, true);
});

test('descarte pela troca de status é recusado (há fluxo próprio)', () => {
  const e = estado();
  assert.equal(validarMudancaStatus(e.assets[0], e.allocations, 'discarded', e.employees).ok, false);
});

test('descartar ativo disponível: muda status, guarda motivo e registra no Histórico', () => {
  const e = estado();
  const r = descartar(e, { assetId: 'a1', motivo: 'quebrou', responsavel: resp });
  assert.equal(r.assets.find((a) => a.id === 'a1').status, 'discarded');
  assert.equal(r.assets.find((a) => a.id === 'a1').observacao, 'quebrou');
  assert.equal(r.history.length, 1);
  assert.equal(r.history[0].tipo, 'status');
  assert.equal(r.history[0].status_novo, 'discarded');
  assert.equal(r.history[0].origem, 'sistema');
  assert.equal(r.allocations.length, 1);
});

test('descartar ativo alocado: encerra a alocação e registra devolução e descarte', () => {
  const e = estado();
  const r = descartar(e, { assetId: 'a2', motivo: 'obsoleto', responsavel: resp });
  assert.equal(r.assets.find((a) => a.id === 'a2').status, 'discarded');
  assert.equal(alocacaoAtivaDoAtivo(r.allocations, r.assets.find((a) => a.id === 'a2')), undefined);
  assert.equal(r.allocations[0].status, 'inactive');
  assert.deepEqual(r.history.map((h) => h.tipo), ['desalocacao', 'status']);
  assert.match(r.history[0].parecer, /descartado: obsoleto/);
});

test('descartar não altera o estado de entrada e exige motivo', () => {
  const e = estado();
  const antes = JSON.stringify(e);
  descartar(e, { assetId: 'a2', motivo: 'x', responsavel: resp });
  assert.equal(JSON.stringify(e), antes);
  assert.throws(() => descartar(e, { assetId: 'a2', motivo: '', responsavel: resp }), /motivo/);
  assert.throws(() => descartar(e, { assetId: 'zz', motivo: 'x', responsavel: resp }), /não encontrado/);
});
