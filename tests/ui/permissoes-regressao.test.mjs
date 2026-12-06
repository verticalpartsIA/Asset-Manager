import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ACOES, PERFIS, acoesEfetivas, retiradaEfetiva, paginaBloqueada, PAGINA_MODULO, SELETORES_POR_ACAO } from '../../public/js/domain/permissoes.js';

const html = fs.readFileSync(new URL('../../public/index.html', import.meta.url), 'utf8');

// Spec 007 / T027 — sem retirada gravada, nenhum perfil perde ou ganha nada na tela.
test('sem retiradas, nenhum botão e nenhuma página é escondida, para nenhum perfil', () => {
  for (const perfil of PERFIS) {
    const efetivas = acoesEfetivas(perfil, []);
    const escondidos = Object.keys(SELETORES_POR_ACAO).filter((chave) => retiradaEfetiva(perfil, efetivas, chave));
    assert.deepEqual(escondidos, [], perfil);
    const paginas = Object.keys(PAGINA_MODULO).filter((p) => paginaBloqueada(perfil, efetivas, p));
    assert.deepEqual(paginas, [], perfil);
  }
});

test('sem resposta do banco (efetivas nulas) a tela não esconde nada', () => {
  for (const perfil of PERFIS) {
    assert.equal(ACOES.some((a) => retiradaEfetiva(perfil, null, a.chave)), false);
    assert.equal(Object.keys(PAGINA_MODULO).some((p) => paginaBloqueada(perfil, null, p)), false);
  }
});

test('cada seletor do mapa de botões ainda existe no index.html (o mapa não envelhece)', () => {
  for (const [chave, seletores] of Object.entries(SELETORES_POR_ACAO)) {
    for (const sel of seletores) {
      const id = sel.match(/^#([\w-]+)$/);
      const onclick = sel.match(/^\[onclick\^="([\w]+)\("\]$/);
      const exato = sel.match(/^\[onclick="([\w]+\(\))"\]$/);
      if (id) assert.ok(html.includes('id="' + id[1] + '"'), chave + ' ' + sel);
      else if (onclick) assert.ok(html.includes('onclick="' + onclick[1] + '(') || html.includes("onclick=\\'" + onclick[1] + '(') || html.includes('onclick=\\"' + onclick[1] + '('), chave + ' ' + sel);
      else if (exato) assert.ok(html.includes('onclick="' + exato[1] + '"'), chave + ' ' + sel);
      else assert.fail('seletor fora do padrão: ' + sel);
    }
  }
});

test('index.html liga o efeito do acesso: carga no login, bloqueio no showPage e página "Sem permissão"', () => {
  assert.match(html, /iniciarPollingNotificacoes\(\);\s*carregarAcessoEfetivo\(\);/);
  assert.match(html, /if \(acessoPaginaBloqueada\(pageName\)\) \{ pageName = 'sem-permissao'/);
  assert.ok(html.includes('id="page-sem-permissao"'));
  assert.ok(html.includes('id="log-view-acessos"'));
});

test('a página bloqueada não dispara nenhum render (nenhum dado é carregado)', () => {
  const ini = html.indexOf('function showPage(');
  const trecho = html.slice(ini, html.indexOf('window.addEventListener(\'popstate\'', ini));
  const guarda = trecho.indexOf("pageName = 'sem-permissao'");
  const primeiroRender = trecho.indexOf("if (pageName === 'dashboard') renderDashboard()");
  assert.ok(guarda > 0 && primeiroRender > guarda, 'o bloqueio precisa vir antes de qualquer render');
});
