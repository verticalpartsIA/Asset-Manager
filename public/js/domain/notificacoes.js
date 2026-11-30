/**
 * Regras puras de visibilidade e deduplicação das notificações (issue #55).
 * Nenhuma função toca DOM, localStorage ou Supabase — testadas via
 * `node --test` em tests/domain/notificacoes.test.mjs.
 *
 * Observação de segurança: estas regras filtram a exibição no navegador.
 * Enquanto `notifications` viver no `app_state` (um JSON por coleção), a RLS
 * não consegue separar registros por perfil; a garantia no backend depende de
 * levar a coleção para tabela própria.
 */

// Tipos de notificação de gestão, exibidos apenas para a equipe (Administrador e Técnico).
// Decisão registrada em specs/006 (Clarificação 2): Técnico vê alertas de estoque.
export const TIPOS_GESTAO = ['estoque'];
export const PERFIS_GESTAO = ['admin', 'tecnico'];

export function visivelPara(notif, role) {
  if (PERFIS_GESTAO.indexOf(role) !== -1) return true;
  return TIPOS_GESTAO.indexOf(notif && notif.type) === -1;
}

export function notificacoesVisiveis(lista, role) {
  return (lista || []).filter(function (n) { return visivelPara(n, role); });
}

export function contarNaoLidas(lista, role) {
  return notificacoesVisiveis(lista, role).filter(function (n) { return !n.read; }).length;
}

// "Marcar todas como lidas" só afeta o que o perfil enxerga.
export function marcarVisiveisLidas(lista, role) {
  return (lista || []).map(function (n) {
    return visivelPara(n, role) ? Object.assign({}, n, { read: true }) : n;
  });
}

// "Limpar" remove só o que o perfil enxerga; o resto fica intacto.
export function removerVisiveis(lista, role) {
  return (lista || []).filter(function (n) { return !visivelPara(n, role); });
}

function alertasDoItem(lista, itemId) {
  return (lista || []).filter(function (n) { return n.type === 'estoque' && n.item_id === itemId; });
}

/**
 * Um alerta por evento: só publica se o alerta mais recente do item (a lista
 * guarda do mais novo para o mais antigo) não tem o mesmo status. Como a lista
 * é compartilhada, vários navegadores não duplicam o mesmo alerta.
 */
export function devePublicarAlertaEstoque(lista, itemId, statusAtual) {
  if (statusAtual !== 'Baixo' && statusAtual !== 'Esgotado') return false;
  const alertas = alertasDoItem(lista, itemId);
  if (!alertas.length) return true;
  return alertas[0].status_estoque !== statusAtual;
}

// Item voltou a "Disponível": os alertas dele deixam de valer.
export function removerAlertasResolvidos(lista, itemId) {
  return (lista || []).filter(function (n) { return !(n.type === 'estoque' && n.item_id === itemId); });
}

// ---------------------------------------------------------------------------
// Estado por usuário (spec 006, FR07): lida e limpa valem só para quem marcou.
// Leitura = { notificacao_id, user_id, lida_em, limpa_em }.
// ---------------------------------------------------------------------------

/** Público de uma notificação nova: só alertas de estoque são da equipe; o resto continua visível a todos. */
export function audienciaDe(tipo) {
  return TIPOS_GESTAO.indexOf(tipo) !== -1 ? 'equipe' : 'todos';
}

function leituraDe(leituras, id) {
  return (leituras || []).find(function (l) { return l.notificacao_id === id; });
}

/** Lista que o usuário vê: visíveis ao perfil, sem as que ele limpou, com `read` conforme a leitura dele. */
export function aplicarLeituras(lista, leituras, role) {
  return notificacoesVisiveis(lista, role)
    .filter(function (n) { const l = leituraDe(leituras, n.id); return !(l && l.limpa_em); })
    .map(function (n) { const l = leituraDe(leituras, n.id); return Object.assign({}, n, { read: !!(l && l.lida_em) }); });
}

function upsertLeitura(leituras, id, userId, campos) {
  const out = (leituras || []).slice();
  const i = out.findIndex(function (l) { return l.notificacao_id === id; });
  const base = i >= 0 ? out[i] : { notificacao_id: id, user_id: userId, lida_em: null, limpa_em: null };
  const nova = Object.assign({}, base, campos);
  if (i >= 0) out[i] = nova; else out.push(nova);
  return out;
}

/** Marca como lidas as notificações indicadas, só para o usuário. */
export function marcarLidas(leituras, ids, userId, agora) {
  const quando = agora || new Date().toISOString();
  return (ids || []).reduce(function (acc, id) {
    const l = leituraDe(acc, id);
    return l && l.lida_em ? acc : upsertLeitura(acc, id, userId, { lida_em: quando });
  }, leituras || []);
}

/** "Limpar": esconde só para o usuário o que ele enxerga; não altera a lista compartilhada. */
export function limparVisiveis(lista, leituras, role, userId, agora) {
  const quando = agora || new Date().toISOString();
  return notificacoesVisiveis(lista, role).reduce(function (acc, n) {
    const l = leituraDe(acc, n.id);
    return l && l.limpa_em ? acc : upsertLeitura(acc, n.id, userId, { limpa_em: quando, lida_em: (l && l.lida_em) || quando });
  }, leituras || []);
}

/** Não lidas para o usuário (já considerando as que ele limpou). */
export function contarNaoLidasUsuario(lista, leituras, role) {
  return aplicarLeituras(lista, leituras, role).filter(function (n) { return !n.read; }).length;
}

if (typeof window !== 'undefined') {
  window.NotificacoesDomain = {
    TIPOS_GESTAO: TIPOS_GESTAO,
    PERFIS_GESTAO: PERFIS_GESTAO,
    visivelPara: visivelPara,
    notificacoesVisiveis: notificacoesVisiveis,
    contarNaoLidas: contarNaoLidas,
    marcarVisiveisLidas: marcarVisiveisLidas,
    removerVisiveis: removerVisiveis,
    devePublicarAlertaEstoque: devePublicarAlertaEstoque,
    removerAlertasResolvidos: removerAlertasResolvidos,
    audienciaDe: audienciaDe, aplicarLeituras: aplicarLeituras, marcarLidas: marcarLidas,
    limparVisiveis: limparVisiveis, contarNaoLidasUsuario: contarNaoLidasUsuario
  };
}
