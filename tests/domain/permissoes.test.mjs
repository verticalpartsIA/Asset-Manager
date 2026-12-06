import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  ACOES, MODULOS, PERFIS, perfilDeNivel, padraoDoPerfil, acoesEfetivas, temAcao, modulosVisiveis,
  resumoGrupo, normalizarRetiradas, alternarGrupo, alternarAcao, diffRetiradas,
} from '../../public/js/domain/permissoes.js';

const casos = JSON.parse(fs.readFileSync(new URL('../fixtures/permissoes-casos.json', import.meta.url), 'utf8'));
const migracao = fs.readFileSync(new URL('../../supabase/migrations/20261205231500_asset_manager_acesso_base.sql', import.meta.url), 'utf8');

// ---------- T013: catálogo e padrões ----------
test('catálogo tem 25 ações em 11 módulos, com chave = módulo.ação e ordem estritamente crescente', () => {
  assert.equal(ACOES.length, 25);
  assert.equal(MODULOS.length, 11);
  assert.deepEqual(PERFIS, ['admin', 'tecnico', 'usuario']);
  ACOES.forEach((a) => assert.equal(a.chave, a.modulo + '.' + a.acao));
  for (let i = 1; i < ACOES.length; i++) assert.ok(ACOES[i].ordem > ACOES[i - 1].ordem, 'ordem fora de sequência em ' + ACOES[i].chave);
  assert.equal(new Set(ACOES.map((a) => a.chave)).size, 25);
});

test('todo módulo tem a ação "visualizar" (regra: Visualizar é pré-requisito das demais)', () => {
  MODULOS.forEach((m) => assert.ok(m.acoes.some((a) => a.acao === 'visualizar'), 'sem visualizar em ' + m.chave));
});

test('padrões: técnico 23, usuário 6, admin 25 (acesso de hoje, ver inventario-leituras.md)', () => {
  assert.equal(padraoDoPerfil('admin').length, 25);
  assert.equal(padraoDoPerfil('tecnico').length, 23);
  assert.equal(padraoDoPerfil('usuario').length, 6);
  assert.deepEqual(ACOES.filter((a) => !a.padrao_tecnico).map((a) => a.chave), ['termos.gerar', 'log.visualizar']);
  assert.deepEqual(padraoDoPerfil('usuario'), ['ativos.visualizar', 'termos.visualizar', 'termos.assinar_baixar',
    'suporte.visualizar', 'checklists.visualizar', 'checklists.executar']);
});

test('catálogo do módulo é idêntico ao seed da migração (não podem divergir)', () => {
  const re = /\('([a-z_.]+)',\s*'([a-z_]+)',\s*'([a-z_]+)',\s*'([^']+)',\s*(\d+),\s*(true|false),\s*(true|false)\)/g;
  const doSql = [];
  let m;
  while ((m = re.exec(migracao))) {
    doSql.push({ chave: m[1], modulo: m[2], acao: m[3], rotulo: m[4], ordem: Number(m[5]),
      padrao_tecnico: m[6] === 'true', padrao_usuario: m[7] === 'true' });
  }
  assert.equal(doSql.length, 25, 'seed da migração deveria ter 25 linhas');
  assert.deepEqual(ACOES, doSql);
});

test('perfilDeNivel segue a tabela de casos compartilhada com o teste SQL', () => {
  casos.perfilDeNivel.forEach((c) => assert.equal(perfilDeNivel(c.nivel), c.perfil, String(c.nivel)));
});

// ---------- T014: efetivas, temAcao, módulos visíveis ----------
test('administrador tem tudo e ignora retiradas', () => {
  assert.equal(acoesEfetivas('admin', []).length, 25);
  assert.equal(acoesEfetivas('admin', ['ativos.editar', 'log.visualizar']).length, 25);
});

test('técnico sem retirada = padrão; com retirada perde só aquela ação', () => {
  assert.equal(acoesEfetivas('tecnico', []).length, 23);
  const ef = acoesEfetivas('tecnico', ['ativos.editar']);
  assert.equal(ef.length, 22);
  assert.equal(temAcao(ef, 'ativos.editar'), false);
  assert.equal(temAcao(ef, 'ativos.cadastrar'), true);
  assert.equal(temAcao(ef, 'termos.gerar'), false); // spec 006: nunca vem de graça
});

test('cenário 2/3: Técnico só com Visualizar em Ativos; módulo sem Visualizar some do menu', () => {
  const r = normalizarRetiradas('tecnico', ['ativos.cadastrar', 'ativos.editar', 'ativos.alterar_status', 'ativos.descartar', 'ativos.etiqueta']).retiradas;
  const ef = acoesEfetivas('tecnico', r);
  assert.deepEqual(ef.filter((c) => c.startsWith('ativos.')), ['ativos.visualizar']);
  assert.ok(modulosVisiveis(ef).includes('ativos'));
  const semAtivos = acoesEfetivas('tecnico', normalizarRetiradas('tecnico', ['ativos.visualizar']).retiradas);
  assert.equal(modulosVisiveis(semAtivos).includes('ativos'), false);
});

test('menu: usuário vê Ativos, Termos, Suporte e Checklists; técnico vê todos menos Log; admin vê todos', () => {
  assert.deepEqual(modulosVisiveis(acoesEfetivas('usuario', [])), ['ativos', 'termos', 'suporte', 'checklists']);
  assert.equal(modulosVisiveis(acoesEfetivas('tecnico', [])).length, 10);
  assert.equal(modulosVisiveis(acoesEfetivas('admin', [])).length, 11);
  assert.equal(modulosVisiveis(acoesEfetivas('tecnico', [])).includes('log'), false);
});

test('temAcao tolera lista vazia e nula', () => {
  assert.equal(temAcao(null, 'ativos.visualizar'), false);
  assert.equal(temAcao([], 'ativos.visualizar'), false);
});

// ---------- T015: grupos, normalização e diff ----------
test('cenário 4: contador x/y e estado do cartão', () => {
  const todas = acoesEfetivas('tecnico', []);
  assert.deepEqual(resumoGrupo(todas, 'ativos', 'tecnico'), { marcadas: 6, total: 6, estado: 'todas' });
  const parcial = acoesEfetivas('tecnico', ['ativos.cadastrar', 'ativos.editar', 'ativos.alterar_status', 'ativos.descartar']);
  assert.deepEqual(resumoGrupo(parcial, 'ativos', 'tecnico'), { marcadas: 2, total: 6, estado: 'parcial' });
  const nenhuma = acoesEfetivas('tecnico', normalizarRetiradas('tecnico', ['ativos.visualizar']).retiradas);
  assert.deepEqual(resumoGrupo(nenhuma, 'ativos', 'tecnico'), { marcadas: 0, total: 6, estado: 'nenhuma' });
  // total conta só ações que o perfil tem: termos para o técnico = 2 (sem "Gerar")
  assert.equal(resumoGrupo(todas, 'termos', 'tecnico').total, 2);
  assert.equal(resumoGrupo(acoesEfetivas('usuario', []), 'estoque', 'usuario').total, 0);
});

test('caixa de grupo: desmarcar retira todas; marcar de novo devolve todas', () => {
  const r1 = alternarGrupo([], 'tecnico', 'ativos', false);
  assert.equal(r1.length, 6);
  assert.deepEqual(alternarGrupo(r1, 'tecnico', 'ativos', true), []);
  // não mexe nos outros módulos
  const r2 = alternarGrupo(['estoque.editar'], 'tecnico', 'ativos', false);
  assert.ok(r2.includes('estoque.editar') && r2.filter((c) => c.startsWith('ativos.')).length === 6);
});

test('alternarAcao: desmarcar Visualizar retira o módulo; marcar outra ação devolve Visualizar', () => {
  const sem = alternarAcao([], 'tecnico', 'estoque.visualizar', false);
  assert.deepEqual(sem, ['estoque.editar', 'estoque.visualizar']);
  assert.deepEqual(alternarAcao(sem, 'tecnico', 'estoque.editar', true), []); // módulo de 2 ações volta inteiro
  const ativosSem = alternarAcao([], 'tecnico', 'ativos.visualizar', false);
  assert.equal(ativosSem.length, 6);
  // marcar "Editar" devolve também "Visualizar"; as outras 4 ações seguem retiradas
  assert.deepEqual(alternarAcao(ativosSem, 'tecnico', 'ativos.editar', true),
    ['ativos.alterar_status', 'ativos.cadastrar', 'ativos.descartar', 'ativos.etiqueta']);
  assert.deepEqual(alternarAcao([], 'tecnico', 'ativos.editar', false), ['ativos.editar']);
  assert.deepEqual(alternarAcao(['ativos.editar'], 'tecnico', 'ativos.editar', true), []);
});

test('alternarAcao ignora chave inválida, fora do perfil e administrador', () => {
  assert.deepEqual(alternarAcao(['ativos.editar'], 'tecnico', 'nao.existe', false), ['ativos.editar']);
  assert.deepEqual(alternarAcao([], 'usuario', 'estoque.editar', false), []);
  assert.deepEqual(alternarAcao([], 'admin', 'ativos.editar', false), []);
});

test('normalizarRetiradas segue a tabela de casos compartilhada com o teste SQL', () => {
  casos.normalizar.forEach((c) => {
    const r = normalizarRetiradas(c.perfil, c.entrada);
    if (c.saida === null) assert.equal(r.ok, false, c.perfil + ' ' + JSON.stringify(c.entrada) + ' deveria ser recusado');
    else {
      assert.equal(r.ok, true, c.perfil + ' ' + JSON.stringify(c.entrada));
      assert.deepEqual(r.retiradas, c.saida, c.perfil + ' ' + JSON.stringify(c.entrada));
    }
  });
});

test('motivos de recusa: administrador, chave inexistente, ação fora do perfil (sem concessão acima do padrão)', () => {
  assert.equal(normalizarRetiradas('admin', []).motivo, 'admin');
  assert.equal(normalizarRetiradas('tecnico', ['nao.existe']).motivo, 'inexistente_ou_fora');
  assert.deepEqual(normalizarRetiradas('usuario', ['estoque.editar']).detalhe, ['estoque.editar']);
});

test('diffRetiradas lista adicionadas e removidas, em ordem', () => {
  assert.deepEqual(diffRetiradas(['ativos.editar'], ['ativos.descartar', 'ativos.editar']),
    { adicionadas: ['ativos.descartar'], removidas: [] });
  assert.deepEqual(diffRetiradas(['ativos.editar', 'estoque.editar'], ['estoque.editar']),
    { adicionadas: [], removidas: ['ativos.editar'] });
  assert.deepEqual(diffRetiradas(null, null), { adicionadas: [], removidas: [] });
});

// ---- Entrega C: efeito na tela (T022–T027) ----
import { perfilDeRole, retiradaEfetiva, paginaBloqueada, PAGINA_MODULO, SELETORES_POR_ACAO } from '../../public/js/domain/permissoes.js';

test('perfilDeRole converte o papel da tela no perfil do catálogo', () => {
  assert.equal(perfilDeRole('admin'), 'admin');
  assert.equal(perfilDeRole('tecnico'), 'tecnico');
  assert.equal(perfilDeRole('user'), 'usuario');
  assert.equal(perfilDeRole(undefined), 'usuario');
});

test('retiradaEfetiva: sem efetivas carregadas ou sem retirada, nada muda (regressão)', () => {
  for (const perfil of ['admin', 'tecnico', 'usuario']) {
    const efetivas = acoesEfetivas(perfil, []);
    for (const a of ACOES) {
      assert.equal(retiradaEfetiva(perfil, efetivas, a.chave), false, perfil + ' ' + a.chave);
      assert.equal(retiradaEfetiva(perfil, null, a.chave), false);
    }
    for (const pag of Object.keys(PAGINA_MODULO)) assert.equal(paginaBloqueada(perfil, efetivas, pag), false);
  }
});

test('retiradaEfetiva: só marca o que o perfil tem por padrão e foi retirado; administrador nunca', () => {
  const efetivas = acoesEfetivas('usuario', ['checklists.executar']);
  assert.equal(retiradaEfetiva('usuario', efetivas, 'checklists.executar'), true);
  assert.equal(retiradaEfetiva('usuario', efetivas, 'ativos.visualizar'), false);
  assert.equal(retiradaEfetiva('usuario', efetivas, 'ativos.editar'), false); // o usuário não tem por padrão: não é "retirada"
  assert.equal(retiradaEfetiva('admin', [], 'ativos.editar'), false);
});

test('Visualizar retirado bloqueia a página (inclusive meus-dispositivos) e só ela', () => {
  const efetivas = acoesEfetivas('usuario', ['ativos.visualizar']);
  assert.equal(paginaBloqueada('usuario', efetivas, 'ativos'), true);
  assert.equal(paginaBloqueada('usuario', efetivas, 'meus-dispositivos'), true);
  assert.equal(paginaBloqueada('usuario', efetivas, 'suporte'), false);
  assert.equal(paginaBloqueada('usuario', efetivas, 'configuracoes'), false);
});

test('mapas da tela só citam módulos e ações que existem no catálogo', () => {
  const chaves = new Set(ACOES.map((a) => a.chave));
  for (const chave of Object.keys(SELETORES_POR_ACAO)) assert.ok(chaves.has(chave), chave);
  for (const modulo of Object.values(PAGINA_MODULO)) assert.ok(chaves.has(modulo + '.visualizar'), modulo);
});
