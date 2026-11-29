import test from 'node:test';
import assert from 'node:assert/strict';
import {
  podeEditarRegistro, aplicarEdicao, podeExcluirRegistro, marcarRegistroExcluido, registrosVisiveis,
  materializarAutomaticos, ehRegistroVirtual, foiEditado, foiExcluido
} from '../../public/js/domain/historicoEdicao.js';

const admin = { role: 'admin', name: 'Ana' };
const tecnico = { role: 'tecnico', name: 'Tito' };
const reg = { id: 'H1', asset_uid: 'VP-1', parecer: 'texto antigo', fotos: [], tipo_movimentacao: 'DEVOLUCAO', origem: 'sistema' };

test('só o Administrador edita, e não registro virtual nem excluído', () => {
  assert.equal(podeEditarRegistro(reg, 'admin'), true);
  assert.equal(podeEditarRegistro(reg, 'tecnico'), false);
  assert.equal(podeEditarRegistro(reg, 'user'), false);
  assert.equal(podeEditarRegistro(Object.assign({ _virtual: true }, reg), 'admin'), false);
  assert.equal(podeEditarRegistro(Object.assign({ _deleted_at: '2026-01-01' }, reg), 'admin'), false);
  assert.equal(podeEditarRegistro(null, 'admin'), false);
});

test('registro AUTO vindo do armazenamento (sem _virtual) é real e editável', () => {
  const real = Object.assign({}, reg, { id: 'AUTO-AL-7' });
  assert.equal(ehRegistroVirtual(real), false);
  assert.equal(podeEditarRegistro(real, 'admin'), true);
});

test('aplicarEdicao troca o parecer e devolve antes/depois para o Log', () => {
  const r = aplicarEdicao(reg, { parecer: '  texto novo  ' }, admin);
  assert.equal(r.ok, true);
  assert.equal(r.registro.parecer, 'texto novo');
  assert.deepEqual(r.antes, { parecer: 'texto antigo' });
  assert.deepEqual(r.depois, { parecer: 'texto novo' });
  assert.equal(reg.parecer, 'texto antigo'); // não muta
});

test('aplicarEdicao rejeita campo estrutural', () => {
  for (const campo of ['asset_uid', 'tipo', 'termo_id', 'origem', 'created_at', 'colaborador_id']) {
    const r = aplicarEdicao(reg, { [campo]: 'x' }, admin);
    assert.equal(r.ok, false, campo);
    assert.match(r.erro, /estrutural/);
  }
});

test('aplicarEdicao rejeita parecer vazio, sem mudança e perfil sem permissão', () => {
  assert.equal(aplicarEdicao(reg, { parecer: '   ' }, admin).ok, false);
  assert.equal(aplicarEdicao(reg, { parecer: 'texto antigo' }, admin).erro, 'Nada para alterar.');
  assert.equal(aplicarEdicao(reg, { parecer: 'x' }, tecnico).ok, false);
});

test('aplicarEdicao aceita trocar as fotos', () => {
  const r = aplicarEdicao(reg, { fotos: ['data:image/png;base64,AA'] }, admin);
  assert.equal(r.ok, true);
  assert.equal(r.registro.fotos.length, 1);
});

test('podeExcluirRegistro: só admin, e com motivo de bloqueio claro', () => {
  assert.equal(podeExcluirRegistro(reg, { perfil: 'admin' }).ok, true);
  assert.equal(podeExcluirRegistro(reg, { perfil: 'tecnico' }).ok, false);
  assert.equal(podeExcluirRegistro(Object.assign({ _virtual: true }, reg), { perfil: 'admin' }).ok, false);
  assert.equal(podeExcluirRegistro(Object.assign({ _deleted_at: 'x' }, reg), { perfil: 'admin' }).ok, false);
});

test('podeExcluirRegistro bloqueia o registro da alocação vigente, mas não o de alocação encerrada', () => {
  const aloc = Object.assign({}, reg, { tipo_movimentacao: 'ALOCACAO', alocacao_id: 'AL1' });
  const vigente = podeExcluirRegistro(aloc, { perfil: 'admin', alocacoes: [{ id: 'AL1', status: 'active' }] });
  assert.equal(vigente.ok, false);
  assert.match(vigente.motivo, /vigente/);
  assert.equal(podeExcluirRegistro(aloc, { perfil: 'admin', alocacoes: [{ id: 'AL1', status: 'returned' }] }).ok, true);
});

test('podeExcluirRegistro bloqueia registro ligado a termo assinado', () => {
  const comTermo = Object.assign({}, reg, { termo_id: 'T-1' });
  assert.equal(podeExcluirRegistro(comTermo, { perfil: 'admin', termos: [{ id: 'T-1', status: 'assinado' }] }).ok, false);
  assert.equal(podeExcluirRegistro(comTermo, { perfil: 'admin', termos: [{ id: 'T-1', status: 'rascunho' }] }).ok, true);
});

test('marcarRegistroExcluido exige motivo e marca a exclusão', () => {
  assert.throws(() => marcarRegistroExcluido(reg, ' ', '2026-01-01'), /motivo/);
  const r = marcarRegistroExcluido(reg, 'lançado por engano', '2026-11-29T10:00:00.000Z');
  assert.equal(foiExcluido(r), true);
  assert.equal(r._delete_reason, 'lançado por engano');
  assert.equal(foiEditado(r), false);
});

test('registrosVisiveis: admin vê excluídos, os demais não', () => {
  const lista = [reg, Object.assign({}, reg, { id: 'H2', _deleted_at: '2026-01-01' })];
  assert.equal(registrosVisiveis(lista, 'admin').length, 2);
  assert.equal(registrosVisiveis(lista, 'tecnico').length, 1);
});

const base = {
  ativos: [{ uid: 'VP-1', brand: 'Dell', model: 'X1' }],
  colaboradores: [{ id: 5, name: 'Beto' }],
  textos: { data: (d) => 'D(' + d + ')', statusChamado: (s) => s.toUpperCase() }
};

test('materializa só alocação encerrada e chamado concluído, com id determinístico', () => {
  const r = materializarAutomaticos(Object.assign({}, base, {
    alocacoes: [
      { id: 1, asset_uid: 'VP-1', employee_id: 5, status: 'returned', date: '2026-01-01' },
      { id: 2, asset_uid: 'VP-1', employee_id: 5, status: 'active', date: '2026-02-01' },
      { id: 3, asset_uid: 'VP-1', employee_id: 5, status: 'returned', date: '2026-03-01', historico_registrado: true }
    ],
    chamados: [
      { id: 'TK-1', asset_uid: 'VP-1', status: 'resolvido', subject: 'Tela', description: 'quebrou', created_at: '2026-04-01' },
      { id: 'TK-2', asset_uid: 'VP-1', status: 'novo', subject: 'Teclado', description: '', created_at: '2026-04-02' },
      { id: 'TK-3', status: 'fechado', subject: 'Sem ativo', created_at: '2026-04-03' }
    ],
    existentes: []
  }));
  assert.deepEqual(r.map((x) => x.id), ['AUTO-AL-1', 'AUTO-TK-TK-1']);
  assert.match(r[0].parecer, /Beto/);
  assert.match(r[1].parecer, /RESOLVIDO/);
});

test('materialização é idempotente: ignora ids que já existem', () => {
  const entrada = Object.assign({}, base, {
    alocacoes: [{ id: 1, asset_uid: 'VP-1', employee_id: 5, status: 'returned', date: '2026-01-01' }],
    chamados: [], existentes: [{ id: 'AUTO-AL-1' }]
  });
  assert.deepEqual(materializarAutomaticos(entrada), []);
});

test('materialização sem dados devolve lista vazia', () => {
  assert.deepEqual(materializarAutomaticos(), []);
});
