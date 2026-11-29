/**
 * Regras puras de chamados de suporte: número do chamado, limites de anexo e
 * indicadores do painel técnico. Não tocam DOM nem storage.
 * (Recebe `classificarSla` por parâmetro, em vez de importar sla.js, para não
 * depender de outro módulo com URL possivelmente em cache.)
 */

export const LIMITE_ANEXOS = 3;
export const LIMITE_ANEXO_BYTES = 500 * 1024; // cada anexo vai dentro da linha do chamado no banco (sem Storage)

var CONCLUIDOS = ['resolvido', 'fechado'];
var HORA = 3600000;

/**
 * Próximo número `TK-NNN`: maior número já usado (chamados ativos E lixeira) + 1.
 * Não reaproveita número de chamado excluído nem restaurado.
 */
export function proximoIdChamado(tickets, lixeira) {
  var maior = 0;
  (tickets || []).concat(lixeira || []).forEach(function (t) {
    var m = /^TK-(\d+)$/.exec(String((t && t.id) || ''));
    if (m) maior = Math.max(maior, parseInt(m[1], 10));
  });
  return 'TK-' + String(maior + 1).padStart(3, '0');
}

/** Limite de tamanho e de quantidade de anexos de um chamado. */
export function validarAnexo(arquivo, totalAtual) {
  if ((totalAtual || 0) >= LIMITE_ANEXOS) return { ok: false, erro: 'Máximo de ' + LIMITE_ANEXOS + ' anexos por chamado.' };
  if (arquivo && arquivo.size > LIMITE_ANEXO_BYTES) return { ok: false, erro: 'Arquivo acima de ' + Math.round(LIMITE_ANEXO_BYTES / 1024) + ' KB.' };
  return { ok: true };
}

/**
 * Indicadores do painel técnico.
 * - abertos: chamados que não estão resolvidos nem fechados;
 * - slaProximo: abertos com prazo a vencer (classificação do SlaDomain);
 * - resolvidos7dias: resolvidos OU fechados nos últimos 7 dias;
 * - mttrHoras: tempo médio entre abertura e conclusão (resolvido ou fechado), em
 *   horas arredondadas; a conclusão é `resolved_at` (ou `updated_at`, se faltar).
 */
export function indicadoresSuporte(tickets, agora, classificarSla) {
  var lista = tickets || [];
  var abertos = 0, slaProximo = 0, resolvidos7dias = 0, somaHoras = 0, comDuracao = 0;
  lista.forEach(function (t) {
    var concluido = CONCLUIDOS.indexOf(t.status) !== -1;
    if (!concluido) {
      abertos++;
      if (classificarSla && classificarSla(t.status, t.sla_due_at, agora).situacao === 'proximo') slaProximo++;
      return;
    }
    var fim = new Date(t.resolved_at || t.updated_at).getTime();
    if (isNaN(fim)) return;
    if (agora - fim <= 7 * 24 * HORA) resolvidos7dias++;
    var inicio = new Date(t.created_at).getTime();
    if (!isNaN(inicio) && fim >= inicio) { somaHoras += (fim - inicio) / HORA; comDuracao++; }
  });
  return {
    abertos: abertos,
    slaProximo: slaProximo,
    resolvidos7dias: resolvidos7dias,
    mttrHoras: comDuracao ? Math.round(somaHoras / comDuracao) : 0
  };
}

if (typeof window !== 'undefined') {
  window.ChamadosDomain = {
    LIMITE_ANEXOS: LIMITE_ANEXOS, LIMITE_ANEXO_BYTES: LIMITE_ANEXO_BYTES,
    proximoIdChamado: proximoIdChamado, validarAnexo: validarAnexo, indicadoresSuporte: indicadoresSuporte
  };
}
