/**
 * Regras puras dos relatórios e exportações: busca sem erro com campo ausente,
 * montagem de CSV (aspas, ponto e vírgula, quebras de linha e fórmulas) e
 * agrupamento por mês em ordem cronológica. Não tocam DOM nem storage.
 */

/** Busca por substring, sem lançar erro quando o campo não existe. */
export function textoContem(valor, termoMinusculo) {
  return String(valor == null ? '' : valor).toLowerCase().indexOf(termoMinusculo) !== -1;
}

/**
 * Um campo de CSV (separador `;`). Entre aspas quando tem `;`, aspas ou quebra
 * de linha; texto que começa com `=`, `+`, `-` ou `@` ganha um apóstrofo na
 * frente para o Excel não interpretar como fórmula.
 */
export function campoCsv(valor) {
  var s = String(valor == null ? '' : valor);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  if (/[;"\r\n]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
  return s;
}

export function montarCsv(linhas) {
  return (linhas || []).map(function (linha) { return linha.map(campoCsv).join(';'); }).join('\r\n');
}

/**
 * Conta itens por mês de `getData(item)` (ISO ou Date), em ordem cronológica.
 * Item sem data válida é ignorado. Rótulo no formato do navegador (pt-BR).
 * @returns {{chave: string, rotulo: string, total: number}[]}
 */
export function agruparPorMes(itens, getData) {
  var grupos = {};
  (itens || []).forEach(function (item) {
    var d = new Date(getData(item));
    if (isNaN(d.getTime())) return;
    var chave = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
    if (!grupos[chave]) grupos[chave] = { chave: chave, data: new Date(d.getFullYear(), d.getMonth(), 1), total: 0 };
    grupos[chave].total++;
  });
  return Object.keys(grupos).sort().map(function (chave) {
    var g = grupos[chave];
    return { chave: chave, rotulo: g.data.toLocaleString('pt-BR', { month: 'short', year: 'numeric' }), total: g.total };
  });
}

if (typeof window !== 'undefined') {
  window.RelatoriosDomain = { textoContem: textoContem, campoCsv: campoCsv, montarCsv: montarCsv, agruparPorMes: agruparPorMes };
}
