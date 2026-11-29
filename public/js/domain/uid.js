/**
 * Regras puras de geração de UID de ativos. O número nunca é reaproveitado:
 * o UID identifica um único equipamento ao longo do tempo (decisão de
 * 28/11/2026, que substitui o reuso criado na issue #40).
 * Nenhuma função toca localStorage/Supabase, então podem ser testadas
 * isoladamente com `node --test`. index.html continua responsável por ler o
 * estado atual, chamar estas funções, e persistir o resultado (getData/saveData).
 */

export function formatarUid(numero) {
  return String(numero).padStart(3, '0');
}

/**
 * Gera o próximo número sequencial do tipo. A sequência só cresce.
 */
export function proximoSequencial(sequenciaPorTipo, tipo) {
  const atual = (sequenciaPorTipo && sequenciaPorTipo[tipo]) || 0;
  const numero = atual + 1;
  const sequencia = Object.assign({}, sequenciaPorTipo, { [tipo]: numero });
  return { numero: numero, sequencia: sequencia };
}

if (typeof window !== 'undefined') {
  window.UidDomain = {
    formatarUid: formatarUid,
    proximoSequencial: proximoSequencial
  };
}
