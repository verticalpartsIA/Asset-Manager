import test from 'node:test';
import assert from 'node:assert/strict';
import {
  visivelPara, notificacoesVisiveis, contarNaoLidas, marcarVisiveisLidas,
  removerVisiveis, devePublicarAlertaEstoque, removerAlertasResolvidos
} from '../../public/js/domain/notificacoes.js';

const estoque = { id: 'N1', type: 'estoque', read: false, item_id: 'S1', status_estoque: 'Baixo' };
const checklist = { id: 'N2', type: 'checklist', read: false };
const lista = [estoque, checklist];

test('administrador e técnico veem todas as notificações', () => {
  assert.equal(notificacoesVisiveis(lista, 'admin').length, 2);
  assert.equal(notificacoesVisiveis(lista, 'tecnico').length, 2);
});

test('usuário comum não vê notificações de estoque', () => {
  for (const role of ['user', undefined]) {
    assert.deepEqual(notificacoesVisiveis(lista, role).map(n => n.id), ['N2']);
  }
});

test('contador reflete só as visíveis e não lidas', () => {
  assert.equal(contarNaoLidas(lista, 'admin'), 2);
  assert.equal(contarNaoLidas(lista, 'user'), 1);
  assert.equal(contarNaoLidas([], 'admin'), 0);
  assert.equal(contarNaoLidas(null, 'admin'), 0);
});

test('visivelPara tolera notificação nula', () => {
  assert.equal(visivelPara(null, 'user'), true);
  assert.equal(visivelPara(null, 'admin'), true);
});

test('marcar todas como lidas não altera o que o perfil não vê', () => {
  const r = marcarVisiveisLidas(lista, 'user');
  assert.equal(r.find(n => n.id === 'N2').read, true);
  assert.equal(r.find(n => n.id === 'N1').read, false);
  assert.equal(lista[1].read, false); // não muta a entrada
});

test('limpar remove só o que o perfil vê', () => {
  assert.deepEqual(removerVisiveis(lista, 'user').map(n => n.id), ['N1']);
  assert.deepEqual(removerVisiveis(lista, 'admin'), []);
});

test('alerta de estoque: publica quando não há alerta anterior', () => {
  assert.equal(devePublicarAlertaEstoque([], 'S1', 'Baixo'), true);
});

test('alerta de estoque: não repete o mesmo status (sem duplicar)', () => {
  assert.equal(devePublicarAlertaEstoque([estoque], 'S1', 'Baixo'), false);
});

test('alerta de estoque: publica quando o status piora', () => {
  assert.equal(devePublicarAlertaEstoque([estoque], 'S1', 'Esgotado'), true);
});

test('alerta de estoque: item disponível ou desconhecido não gera alerta', () => {
  assert.equal(devePublicarAlertaEstoque([], 'S1', 'Disponível'), false);
  assert.equal(devePublicarAlertaEstoque([], 'S1', undefined), false);
});

test('alerta de estoque: outro item não é afetado pelo alerta existente', () => {
  assert.equal(devePublicarAlertaEstoque([estoque], 'S2', 'Baixo'), true);
});

test('alerta de estoque: usa o mais recente (primeiro da lista)', () => {
  const novo = { id: 'N9', type: 'estoque', item_id: 'S1', status_estoque: 'Esgotado' };
  assert.equal(devePublicarAlertaEstoque([novo, estoque], 'S1', 'Esgotado'), false);
  assert.equal(devePublicarAlertaEstoque([novo, estoque], 'S1', 'Baixo'), true);
});

test('removerAlertasResolvidos tira só os alertas do item', () => {
  const outro = { id: 'N3', type: 'estoque', item_id: 'S2', status_estoque: 'Baixo' };
  const r = removerAlertasResolvidos([estoque, outro, checklist], 'S1');
  assert.deepEqual(r.map(n => n.id), ['N3', 'N2']);
});
