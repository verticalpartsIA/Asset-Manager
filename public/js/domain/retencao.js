/**
 * Retenção de registros excluídos logicamente (spec 006, FR12): 5 anos.
 * Funções puras; o banco aplica a mesma regra (retain_until = deleted_at + 5 anos).
 */

export const ANOS_RETENCAO = 5;

/** ISO de deleted_at + 5 anos; 29/02 cai em 28/02 quando o ano de destino não é bissexto. */
export function calcularRetencao(deletedAt) {
  const d = new Date(deletedAt);
  if (isNaN(d.getTime())) throw new Error('Data de exclusão inválida.');
  const dia = d.getUTCDate();
  const r = new Date(d.getTime());
  r.setUTCDate(1);
  r.setUTCFullYear(r.getUTCFullYear() + ANOS_RETENCAO);
  const ultimo = new Date(Date.UTC(r.getUTCFullYear(), r.getUTCMonth() + 1, 0)).getUTCDate();
  r.setUTCDate(Math.min(dia, ultimo));
  return r.toISOString();
}

/** Vencido: já passou de retain_until e pode ser eliminado. */
export function venceu(retainUntil, agora) {
  if (!retainUntil) return false;
  const limite = new Date(retainUntil).getTime();
  if (isNaN(limite)) return false;
  return new Date(agora || Date.now()).getTime() > limite;
}

if (typeof window !== 'undefined') {
  window.RetencaoDomain = { ANOS_RETENCAO: ANOS_RETENCAO, calcularRetencao: calcularRetencao, venceu: venceu };
}
