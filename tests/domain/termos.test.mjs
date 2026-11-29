import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validarItens, ativosDisponiveisParaTermo, podeTransicionar, estaExpirado, calcularExpiracao,
  gerarToken, hashToken, renderizarTemplate, validarImagem, linkWhatsapp, LIMITE_ITENS
} from '../../public/js/domain/termos.js';

const item = n => ({ asset_uid: 'A-' + n, estado: 'bom' });

test('aceita de 1 a 10 itens e bloqueia o 11º', () => {
  assert.equal(validarItens([item(1)]).ok, true);
  assert.equal(validarItens(Array.from({ length: LIMITE_ITENS }, (_, i) => item(i))).ok, true);
  const r = validarItens(Array.from({ length: LIMITE_ITENS + 1 }, (_, i) => item(i)));
  assert.equal(r.ok, false);
  assert.match(r.erro, /no máximo 10/);
});

test('rejeita lista vazia, item repetido e estado inválido', () => {
  assert.equal(validarItens([]).ok, false);
  assert.equal(validarItens([item(1), item(1)]).ok, false);
  assert.equal(validarItens([{ asset_uid: 'A-1', estado: 'quebrado' }]).ok, false);
});

test('só ativos disponíveis, sem alocação e sem termo em aberto', () => {
  const assets = [
    { uid: 'A', status: 'available' }, { uid: 'B', status: 'assigned' },
    { uid: 'C', status: 'available' }, { uid: 'D', status: 'available' }, { uid: 'E', status: 'maintenance' }
  ];
  const allocations = [{ asset_uid: 'C', status: 'active' }, { asset_uid: 'A', status: 'inactive' }];
  const termos = [{ status: 'enviado', itens: [{ asset_uid: 'D' }] }, { status: 'cancelado', itens: [{ asset_uid: 'A' }] }];
  assert.deepEqual(ativosDisponiveisParaTermo(assets, allocations, termos).map(a => a.uid), ['A']);
});

test('transições de status', () => {
  assert.equal(podeTransicionar('rascunho', 'enviado'), true);
  assert.equal(podeTransicionar('enviado', 'assinado'), true);
  assert.equal(podeTransicionar('enviado', 'enviado'), true);
  assert.equal(podeTransicionar('expirado', 'enviado'), true);
  assert.equal(podeTransicionar('assinado', 'cancelado'), false);
  assert.equal(podeTransicionar('cancelado', 'enviado'), false);
});

test('expiração do link', () => {
  const agora = new Date('2026-10-01T12:00:00Z');
  const exp = calcularExpiracao(agora, 7);
  assert.equal(exp, '2026-10-08T12:00:00.000Z');
  assert.equal(estaExpirado(exp, new Date('2026-10-08T11:59:59Z')), false);
  assert.equal(estaExpirado(exp, new Date('2026-10-08T12:00:00Z')), true);
});

test('token é aleatório, longo e o hash é determinístico e diferente do token', async () => {
  const t1 = gerarToken(), t2 = gerarToken();
  assert.equal(t1.length, 64);
  assert.notEqual(t1, t2);
  const h = await hashToken(t1);
  assert.equal(h, await hashToken(t1));
  assert.notEqual(h, t1);
  assert.equal(h.length, 64);
});

test('template substitui campos e escapa HTML', () => {
  const out = renderizarTemplate('Olá {{ nome }}, {{faltando}}!', { nome: '<b>Ana</b>' });
  assert.equal(out, 'Olá &lt;b&gt;Ana&lt;/b&gt;, !');
});

test('validação de imagens', () => {
  assert.equal(validarImagem({ type: 'image/png', size: 1000 }, 0).ok, true);
  assert.equal(validarImagem({ type: 'image/gif', size: 1000 }, 0).ok, false);
  assert.equal(validarImagem({ type: 'image/jpeg', size: 6 * 1024 * 1024 }, 0).ok, false);
  assert.equal(validarImagem({ type: 'image/jpeg', size: 10 }, 20).ok, false);
});

test('link do WhatsApp normaliza telefone brasileiro', () => {
  assert.match(linkWhatsapp('(11) 98888-7777', 'oi'), /^https:\/\/wa\.me\/5511988887777\?text=oi$/);
  assert.equal(linkWhatsapp('', 'oi'), null);
});

import {
  podeEditarTermo, camposEditaveisTermo, aplicarEdicaoTermo, podeExcluirTermo,
  validarMotivoExclusao, marcarExcluido, termosVisiveis
} from '../../public/js/domain/termos.js';

const rascunho = {
  id: 'T-1', status: 'rascunho', colaborador_id: 'u-c1', colaborador_nome: 'Cida',
  colaborador_documento: '529.982.247-25', colaborador_telefone: '(11) 91234-5678',
  itens: [{ asset_uid: 'VP-1', estado: 'bom', observacao: '' }], imagens: []
};
const admin = { role: 'admin', name: 'Ana', employee_id: 'u-a1' };

test('edição: só Administrador e só termo em rascunho', () => {
  assert.equal(podeEditarTermo(rascunho, 'admin'), true);
  assert.equal(podeEditarTermo(rascunho, 'tecnico'), false);
  assert.equal(podeEditarTermo(rascunho, 'user'), false);
  for (const status of ['enviado', 'assinado', 'cancelado', 'expirado']) {
    assert.equal(podeEditarTermo({ ...rascunho, status }, 'admin'), false, status);
  }
  assert.equal(podeEditarTermo({ ...rascunho, deleted_at: 'x' }, 'admin'), false);
  assert.deepEqual(camposEditaveisTermo({ ...rascunho, status: 'enviado' }, 'admin'), []);
  assert.ok(camposEditaveisTermo(rascunho, 'admin').includes('colaborador_documento'));
});

test('edição devolve termo novo e o par antes/depois só do que mudou', () => {
  const r = aplicarEdicaoTermo(rascunho, { colaborador_telefone: '(21) 98888-7777', colaborador_documento: rascunho.colaborador_documento }, admin, '2026-11-29T10:00:00.000Z');
  assert.equal(r.ok, true);
  assert.deepEqual(r.antes, { colaborador_telefone: '(11) 91234-5678' });
  assert.deepEqual(r.depois, { colaborador_telefone: '(21) 98888-7777' });
  assert.equal(r.termo.editado_por, 'Ana');
  assert.equal(r.termo.editado_em, '2026-11-29T10:00:00.000Z');
  assert.equal(rascunho.colaborador_telefone, '(11) 91234-5678'); // não muta
});

test('edição valida CPF, telefone e itens, e recusa campo não editável', () => {
  assert.equal(aplicarEdicaoTermo(rascunho, { colaborador_documento: '123.456.789-00' }, admin).erro, 'CPF inválido');
  assert.equal(aplicarEdicaoTermo(rascunho, { colaborador_telefone: '(00) 91234-5678' }, admin).erro, 'Telefone inválido');
  assert.equal(aplicarEdicaoTermo(rascunho, { itens: [] }, admin).ok, false);
  assert.match(aplicarEdicaoTermo(rascunho, { colaborador_nome: 'Outro' }, admin).erro, /não pode ser editado/);
  assert.equal(aplicarEdicaoTermo(rascunho, { colaborador_telefone: rascunho.colaborador_telefone }, admin).erro, 'Nada para alterar.');
});

test('edição recusada para quem não é Administrador ou termo não é rascunho', () => {
  assert.equal(aplicarEdicaoTermo(rascunho, { colaborador_telefone: '(21) 98888-7777' }, { role: 'tecnico' }).ok, false);
  assert.equal(aplicarEdicaoTermo({ ...rascunho, status: 'enviado' }, { colaborador_telefone: '(21) 98888-7777' }, admin).ok, false);
});

test('edição aceita limpar CPF e telefone (campos opcionais)', () => {
  const r = aplicarEdicaoTermo(rascunho, { colaborador_documento: '', colaborador_telefone: '' }, admin);
  assert.equal(r.ok, true);
  assert.equal(r.termo.colaborador_documento, '');
});

test('exclusão: só Administrador; assinado nunca; excluído não de novo', () => {
  assert.equal(podeExcluirTermo(rascunho, 'admin'), true);
  assert.equal(podeExcluirTermo({ ...rascunho, status: 'enviado' }, 'admin'), true);
  assert.equal(podeExcluirTermo({ ...rascunho, status: 'cancelado' }, 'admin'), true);
  assert.equal(podeExcluirTermo({ ...rascunho, status: 'assinado' }, 'admin'), false);
  assert.equal(podeExcluirTermo(rascunho, 'tecnico'), false);
  assert.equal(podeExcluirTermo(rascunho, 'user'), false);
  assert.equal(podeExcluirTermo({ ...rascunho, deleted_at: 'x' }, 'admin'), false);
});

test('motivo da exclusão é obrigatório', () => {
  assert.equal(validarMotivoExclusao('').ok, false);
  assert.equal(validarMotivoExclusao('  ab ').ok, false);
  assert.equal(validarMotivoExclusao(null).ok, false);
  assert.deepEqual(validarMotivoExclusao('  duplicado  '), { ok: true, motivo: 'duplicado' });
});

test('marcarExcluido registra autor, data, motivo e retenção de 5 anos, sem mudar o status', () => {
  const r = marcarExcluido(rascunho, admin, 'duplicado', '2026-11-29T10:00:00.000Z');
  assert.equal(r.deleted_at, '2026-11-29T10:00:00.000Z');
  assert.equal(r.deleted_by, 'u-a1');
  assert.equal(r.delete_reason, 'duplicado');
  assert.equal(r.retain_until, '2031-11-29T10:00:00.000Z');
  assert.equal(r.status, 'rascunho');
  assert.equal(rascunho.deleted_at, undefined);
});

test('marcarExcluido lança para motivo vazio, termo assinado e perfil sem permissão', () => {
  assert.throws(() => marcarExcluido(rascunho, admin, ' '), /motivo/);
  assert.throws(() => marcarExcluido({ ...rascunho, status: 'assinado' }, admin, 'x y z'), /não pode ser excluído/);
  assert.throws(() => marcarExcluido(rascunho, { role: 'tecnico' }, 'x y z'), /não pode ser excluído/);
});

test('visibilidade: admin vê tudo, técnico não vê excluídos, usuário só os próprios não excluídos', () => {
  const lista = [
    rascunho,
    { ...rascunho, id: 'T-2', colaborador_id: 'u-c2' },
    { ...rascunho, id: 'T-3', deleted_at: '2026-01-01' },
    { ...rascunho, id: 'T-4', colaborador_id: null }
  ];
  assert.equal(termosVisiveis(lista, admin).length, 4);
  assert.deepEqual(termosVisiveis(lista, { role: 'tecnico' }).map((t) => t.id), ['T-1', 'T-2', 'T-4']);
  assert.deepEqual(termosVisiveis(lista, { role: 'user', employee_id: 'u-c1' }).map((t) => t.id), ['T-1']);
  assert.deepEqual(termosVisiveis(lista, { role: 'user' }), []);
  assert.deepEqual(termosVisiveis(null, admin), []);
});


test('termo excluído não bloqueia o ativo para um novo termo', () => {
  const assets = [{ uid: 'VP-1', status: 'available' }];
  const termo = { status: 'rascunho', itens: [{ asset_uid: 'VP-1' }] };
  assert.equal(ativosDisponiveisParaTermo(assets, [], [termo]).length, 0);
  assert.equal(ativosDisponiveisParaTermo(assets, [], [{ ...termo, deleted_at: '2026-11-29T10:00:00.000Z' }]).length, 1);
});

import { termosComDadosInvalidos, termosSemVinculo, ehUuid } from '../../public/js/domain/termos.js';

test('termosComDadosInvalidos lista CPF/telefone fora do padrão e sinaliza assinado e editável', () => {
  const lista = [
    { id: 'A', status: 'rascunho', colaborador_nome: 'a', colaborador_documento: '123', colaborador_telefone: '(11) 91234-5678' },
    { id: 'B', status: 'assinado', colaborador_nome: 'b', colaborador_documento: '529.982.247-25', colaborador_telefone: '(00) 91234-5678' },
    { id: 'C', status: 'rascunho', colaborador_documento: '529.982.247-25', colaborador_telefone: '' },
    { id: 'D', status: 'rascunho', colaborador_documento: '1', deleted_at: '2026-01-01' },
    { id: 'E', status: 'enviado', colaborador_documento: '', colaborador_telefone: '' }
  ];
  const r = termosComDadosInvalidos(lista);
  assert.deepEqual(r.map((x) => x.id), ['A', 'B']);
  assert.deepEqual([r[0].cpf_invalido, r[0].telefone_invalido, r[0].editavel, r[0].assinado], [true, false, true, false]);
  assert.deepEqual([r[1].cpf_invalido, r[1].telefone_invalido, r[1].editavel, r[1].assinado], [false, true, false, true]);
  assert.deepEqual(termosComDadosInvalidos(null), []);
});

test('termosSemVinculo lista termos cujo colaborador não é um perfil (UUID), ignorando excluídos', () => {
  const uuid = '11111111-1111-4111-8111-111111111111';
  const lista = [{ id: 'A', colaborador_id: uuid }, { id: 'B', colaborador_id: 'E-7' }, { id: 'C', colaborador_id: null }, { id: 'D', colaborador_id: 'x', deleted_at: '2026-01-01' }];
  assert.deepEqual(termosSemVinculo(lista).map((t) => t.id), ['B', 'C']);
  assert.equal(ehUuid(uuid), true);
  assert.equal(ehUuid('E-7'), false);
  assert.equal(ehUuid(7), false);
});
