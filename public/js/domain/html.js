/**
 * Escape de texto e de URLs de dados para montar HTML por concatenação.
 * Funções puras (não tocam DOM nem storage), testáveis com `node --test`.
 * Regra: todo texto que vem de usuário, de importação ou do portal e entra
 * em `innerHTML` passa por `escapar`; todo `src`/`href` de anexo passa por
 * `urlDados`.
 */

var MAPA = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function escapar(valor) {
  return String(valor == null ? '' : valor).replace(/[&<>"']/g, function (c) { return MAPA[c]; });
}

// Aceita só URLs de dados em base64 (o que o FileReader/canvas geram). Qualquer
// outra coisa (javascript:, http:, texto com aspas) vira string vazia.
var URL_DADOS = /^data:([a-z0-9.+-]+\/[a-z0-9.+-]+)?(;[a-z0-9=.+-]+)*;base64,[a-z0-9+/=\s]*$/i;

export function urlDados(valor) {
  var s = String(valor == null ? '' : valor);
  return URL_DADOS.test(s) ? s : '';
}

if (typeof window !== 'undefined') {
  window.HtmlDomain = { escapar: escapar, urlDados: urlDados };
}
