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
    removerAlertasResolvidos: removerAlertasResolvidos
  };
}
