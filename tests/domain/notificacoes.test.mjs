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

import {
  audienciaDe, aplicarLeituras, marcarLidas, limparVisiveis, contarNaoLidasUsuario
} from '../../public/js/domain/notificacoes.js';

const n1 = { id: 'N1', type: 'estoque' };
const n2 = { id: 'N2', type: 'checklist' };
const n3 = { id: 'N3', type: 'sla' };
const todas = [n1, n2, n3];

test('audienciaDe: só estoque é da equipe; o resto é de todos', () => {
  assert.equal(audienciaDe('estoque'), 'equipe');
  assert.equal(audienciaDe('checklist'), 'todos');
  assert.equal(audienciaDe('sla'), 'todos');
  assert.equal(audienciaDe(undefined), 'todos');
});

test('aplicarLeituras: usuário comum não vê estoque e vê o resto como não lido', () => {
  const r = aplicarLeituras(todas, [], 'user');
  assert.deepEqual(r.map((n) => n.id), ['N2', 'N3']);
  assert.ok(r.every((n) => n.read === false));
});

test('aplicarLeituras: aplica lida e esconde as limpas', () => {
  const leituras = [
    { notificacao_id: 'N2', user_id: 'u1', lida_em: '2026-01-01', limpa_em: null },
    { notificacao_id: 'N3', user_id: 'u1', lida_em: '2026-01-01', limpa_em: '2026-01-02' }
  ];
  const r = aplicarLeituras(todas, leituras, 'admin');
  assert.deepEqual(r.map((n) => [n.id, n.read]), [['N1', false], ['N2', true]]);
});

test('marcarLidas grava só as indicadas, sem duplicar nem mutar', () => {
  const l0 = [];
  const l1 = marcarLidas(l0, ['N1', 'N2'], 'u1', '2026-05-05T00:00:00.000Z');
  assert.equal(l1.length, 2);
  assert.equal(l0.length, 0);
  const l2 = marcarLidas(l1, ['N1'], 'u1', '2027-01-01T00:00:00.000Z');
  assert.equal(l2.length, 2);
  assert.equal(l2.find((l) => l.notificacao_id === 'N1').lida_em, '2026-05-05T00:00:00.000Z');
});

test('limparVisiveis: usuário comum só limpa o que vê; o admin continua vendo tudo', () => {
  const leiturasUser = limparVisiveis(todas, [], 'user', 'u1', '2026-05-05T00:00:00.000Z');
  assert.deepEqual(leiturasUser.map((l) => l.notificacao_id).sort(), ['N2', 'N3']);
  assert.equal(aplicarLeituras(todas, leiturasUser, 'user').length, 0);
  // leituras são por usuário: o admin tem as dele, vazias
  assert.equal(aplicarLeituras(todas, [], 'admin').length, 3);
});

test('contarNaoLidasUsuario considera perfil, lidas e limpas do usuário', () => {
  const leituras = [{ notificacao_id: 'N2', user_id: 'u1', lida_em: 'x', limpa_em: null }];
  assert.equal(contarNaoLidasUsuario(todas, leituras, 'admin'), 2);
  assert.equal(contarNaoLidasUsuario(todas, leituras, 'user'), 1);
});
