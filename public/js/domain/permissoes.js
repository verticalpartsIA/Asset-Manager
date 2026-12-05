/**
 * Controle de acesso por módulo e usuário (spec 007). Funções puras.
 *
 * Modelo: acesso efetivo = perfil-base (vem do portal) + retiradas. Na v1 só se RETIRAM ações abaixo do padrão
 * do perfil; conceder acima do padrão fica fora. O Administrador sempre tem tudo e não é editável.
 * O servidor aplica a mesma regra (catálogo e `acesso_definir` na migração 20261205231500). O catálogo abaixo
 * é conferido contra o seed da migração por tests/domain/permissoes.test.mjs; os casos de normalização são
 * compartilhados com supabase/tests/spec-007-rls.test.sql (tests/fixtures/permissoes-casos.json).
 */

export const PERFIS = ['admin', 'tecnico', 'usuario'];

// [módulo, rótulo do módulo, [[ação, rótulo, ordem, padrão técnico, padrão usuário], ...]]
const DEFINICAO = [
  ['dashboard', 'Dashboard', [['visualizar', 'Visualizar', 10, true, false]]],
  ['relatorios', 'Relatórios', [['visualizar', 'Visualizar', 20, true, false], ['exportar', 'Exportar', 21, true, false]]],
  ['ativos', 'Ativos', [
    ['visualizar', 'Visualizar', 30, true, true], ['cadastrar', 'Cadastrar', 31, true, false],
    ['editar', 'Editar', 32, true, false], ['alterar_status', 'Alterar status', 33, true, false],
    ['descartar', 'Descartar', 34, true, false], ['etiqueta', 'Gerar etiqueta/QR', 35, true, false]]],
  ['estoque', 'Estoque', [['visualizar', 'Visualizar', 40, true, false], ['editar', 'Editar', 41, true, false]]],
  ['colaboradores', 'Colaboradores', [['visualizar', 'Visualizar', 50, true, false]]],
  ['alocacoes', 'Alocações', [
    ['visualizar', 'Visualizar', 60, true, false], ['criar', 'Criar', 61, true, false], ['encerrar', 'Encerrar', 62, true, false]]],
  ['termos', 'Termos de responsabilidade', [
    ['visualizar', 'Visualizar', 70, true, true], ['gerar', 'Gerar', 71, false, false],
    ['assinar_baixar', 'Assinar/Baixar', 72, true, true]]],
  ['suporte', 'Suporte', [['visualizar', 'Visualizar', 80, true, true], ['atender', 'Atender/Responder', 81, true, false]]],
  ['historico', 'Histórico de Ativos', [['visualizar', 'Visualizar', 90, true, false]]],
  ['checklists', 'Checklists', [
    ['visualizar', 'Visualizar', 100, true, true], ['criar', 'Criar', 101, true, false], ['executar', 'Executar', 102, true, true]]],
  ['log', 'Log do Sistema', [['visualizar', 'Visualizar', 110, false, false]]],
];

/** Lista plana de ações, na ordem do catálogo. */
export const ACOES = DEFINICAO.flatMap(([modulo, , acoes]) => acoes.map(([acao, rotulo, ordem, tecnico, usuario]) => ({
  chave: modulo + '.' + acao, modulo: modulo, acao: acao, rotulo: rotulo, ordem: ordem,
  padrao_tecnico: tecnico, padrao_usuario: usuario,
})));

/** Módulos com suas ações, para montar o painel. */
export const MODULOS = DEFINICAO.map(([chave, rotulo]) => ({
  chave: chave, rotulo: rotulo, acoes: ACOES.filter((a) => a.modulo === chave),
}));

const CHAVES = new Set(ACOES.map((a) => a.chave));
const comparar = (a, b) => (a < b ? -1 : a > b ? 1 : 0); // ordem de bytes, igual a `collate "C"` do banco

/** Mesma regra de asset_manager.perfil_de_nivel() e de is_admin()/is_staff(). */
export function perfilDeNivel(nivel) {
  const n = String(nivel == null ? '' : nivel);
  if (/admin/i.test(n)) return 'admin';
  if (/(t[eé]cnic|suporte)/i.test(n)) return 'tecnico';
  return 'usuario';
}

function temPorPadrao(a, perfil) {
  if (perfil === 'admin') return true;
  return perfil === 'tecnico' ? a.padrao_tecnico : a.padrao_usuario;
}

/** Chaves que o perfil tem por padrão. */
export function padraoDoPerfil(perfil) {
  return ACOES.filter((a) => temPorPadrao(a, perfil)).map((a) => a.chave);
}

/** Ações efetivas: padrão do perfil menos as retiradas. Administrador ignora retiradas. */
export function acoesEfetivas(perfil, retiradas) {
  const r = new Set(perfil === 'admin' ? [] : (retiradas || []));
  return padraoDoPerfil(perfil).filter((c) => !r.has(c));
}

export function temAcao(efetivas, chave) {
  return (efetivas || []).indexOf(chave) >= 0;
}

/** Chaves dos módulos que a pessoa enxerga (tem "Visualizar"), na ordem do menu. */
export function modulosVisiveis(efetivas) {
  return MODULOS.filter((m) => temAcao(efetivas, m.chave + '.visualizar')).map((m) => m.chave);
}

/** Contador do cartão do módulo: {marcadas, total, estado: 'todas' | 'parcial' | 'nenhuma'}. total = ações do perfil. */
export function resumoGrupo(efetivas, modulo, perfil) {
  const doPerfil = ACOES.filter((a) => a.modulo === modulo && temPorPadrao(a, perfil));
  const marcadas = doPerfil.filter((a) => temAcao(efetivas, a.chave)).length;
  const total = doPerfil.length;
  const estado = total > 0 && marcadas === total ? 'todas' : marcadas === 0 ? 'nenhuma' : 'parcial';
  return { marcadas: marcadas, total: total, estado: estado };
}

/**
 * Valida e normaliza as retiradas de um perfil. Recusa administrador, chave inexistente ou que o perfil não tem
 * (v1: sem concessão acima do padrão). "Visualizar" retirado retira todas as ações do módulo que o perfil tem.
 * Devolve {ok:true, retiradas} (únicas, em ordem de bytes) ou {ok:false, motivo}.
 */
export function normalizarRetiradas(perfil, retiradas) {
  if (perfil === 'admin') return { ok: false, motivo: 'admin' };
  const entrada = Array.from(new Set(retiradas || []));
  const invalidas = entrada.filter((c) => {
    const a = ACOES.find((x) => x.chave === c);
    return !CHAVES.has(c) || !temPorPadrao(a, perfil);
  });
  if (invalidas.length) return { ok: false, motivo: 'inexistente_ou_fora', detalhe: invalidas };
  const modulosSemVisualizar = new Set(entrada.filter((c) => c.endsWith('.visualizar')).map((c) => c.split('.')[0]));
  const saida = ACOES.filter((a) => temPorPadrao(a, perfil) && (entrada.indexOf(a.chave) >= 0 || modulosSemVisualizar.has(a.modulo)))
    .map((a) => a.chave).sort(comparar);
  return { ok: true, retiradas: saida };
}

/** Marca ou desmarca um grupo inteiro (caixa do cartão). Devolve as novas retiradas, já normalizadas. */
export function alternarGrupo(retiradas, perfil, modulo, marcar) {
  const doModulo = ACOES.filter((a) => a.modulo === modulo && temPorPadrao(a, perfil)).map((a) => a.chave);
  const base = (retiradas || []).filter((c) => doModulo.indexOf(c) < 0);
  const novas = marcar ? base : base.concat(doModulo);
  return normalizarRetiradas(perfil, novas).retiradas;
}

/**
 * Marca ou desmarca uma ação. Desmarcar "Visualizar" retira o módulo inteiro; marcar outra ação com
 * "Visualizar" retirado devolve "Visualizar" (as demais ações do módulo seguem retiradas).
 */
export function alternarAcao(retiradas, perfil, chave, marcar) {
  const modulo = chave.split('.')[0];
  const viz = modulo + '.visualizar';
  const a = ACOES.find((x) => x.chave === chave);
  if (!a || !temPorPadrao(a, perfil) || perfil === 'admin') return (retiradas || []).slice();
  let r = (retiradas || []).slice();
  if (marcar) {
    r = r.filter((c) => c !== chave);
    if (chave !== viz && r.indexOf(viz) >= 0) r = r.filter((c) => c !== viz);
  } else if (r.indexOf(chave) < 0) {
    r.push(chave);
  }
  // com Visualizar devolvido e ações ainda retiradas, o módulo continua visível: não reexpandir
  const res = chave !== viz && marcar ? { ok: true, retiradas: r.sort(comparar) } : normalizarRetiradas(perfil, r);
  return res.ok ? res.retiradas : (retiradas || []).slice();
}

/** Diferença entre dois conjuntos de retiradas (para a auditoria e a tela). */
export function diffRetiradas(antes, depois) {
  const a = new Set(antes || []);
  const d = new Set(depois || []);
  return {
    adicionadas: Array.from(d).filter((c) => !a.has(c)).sort(comparar),
    removidas: Array.from(a).filter((c) => !d.has(c)).sort(comparar),
  };
}

if (typeof window !== 'undefined') {
  window.PermissoesDomain = {
    PERFIS: PERFIS, MODULOS: MODULOS, ACOES: ACOES, perfilDeNivel: perfilDeNivel, padraoDoPerfil: padraoDoPerfil,
    acoesEfetivas: acoesEfetivas, temAcao: temAcao, modulosVisiveis: modulosVisiveis, resumoGrupo: resumoGrupo,
    normalizarRetiradas: normalizarRetiradas, alternarGrupo: alternarGrupo, alternarAcao: alternarAcao,
    diffRetiradas: diffRetiradas,
  };
}
