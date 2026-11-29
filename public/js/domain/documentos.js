/**
 * Validação e formatação de CPF e telefone brasileiro (issue #56).
 * Funções puras: não tocam DOM, localStorage nem Supabase — testadas via
 * `node --test` em tests/domain/documentos.test.mjs.
 */

// DDDs existentes no Brasil (Anatel).
const DDDS_VALIDOS = new Set([
  11, 12, 13, 14, 15, 16, 17, 18, 19,
  21, 22, 24, 27, 28,
  31, 32, 33, 34, 35, 37, 38,
  41, 42, 43, 44, 45, 46, 47, 48, 49,
  51, 53, 54, 55,
  61, 62, 63, 64, 65, 66, 67, 68, 69,
  71, 73, 74, 75, 77, 79,
  81, 82, 83, 84, 85, 86, 87, 88, 89,
  91, 92, 93, 94, 95, 96, 97, 98, 99
]);

export function somenteDigitos(valor) {
  return String(valor == null ? '' : valor).replace(/\D/g, '');
}

function digitoVerificadorCpf(digitos, tamanho) {
  let soma = 0;
  for (let i = 0; i < tamanho; i++) soma += Number(digitos[i]) * (tamanho + 1 - i);
  const resto = (soma * 10) % 11;
  return resto === 10 ? 0 : resto;
}

export function validarCpf(valor) {
  const d = somenteDigitos(valor);
  if (d.length !== 11) return false;
  if (/^(\d)\1{10}$/.test(d)) return false; // 111.111.111-11 etc.
  return digitoVerificadorCpf(d, 9) === Number(d[9])
    && digitoVerificadorCpf(d, 10) === Number(d[10]);
}

// Máscara progressiva 000.000.000-00 (aceita entrada parcial).
export function formatarCpf(valor) {
  const d = somenteDigitos(valor).slice(0, 11);
  let r = d.slice(0, 3);
  if (d.length > 3) r += '.' + d.slice(3, 6);
  if (d.length > 6) r += '.' + d.slice(6, 9);
  if (d.length > 9) r += '-' + d.slice(9, 11);
  return r;
}

// Para listagem e log (LGPD): ***.123.456-**
export function mascararCpf(valor) {
  const d = somenteDigitos(valor);
  if (d.length !== 11) return '';
  return '***.' + d.slice(3, 6) + '.' + d.slice(6, 9) + '-**';
}

/**
 * Valida telefone brasileiro (com ou sem +55).
 * Retorna { valido, tipo: 'celular'|'fixo'|null, motivo? }.
 * Com `exigirCelular`, fixo é rejeitado (uso para WhatsApp).
 */
export function validarTelefoneBR(valor, opcoes) {
  const exigirCelular = !!(opcoes && opcoes.exigirCelular);
  let d = somenteDigitos(valor);
  if ((d.length === 12 || d.length === 13) && d.startsWith('55')) d = d.slice(2);
  if (d.length !== 10 && d.length !== 11) {
    return { valido: false, tipo: null, motivo: 'quantidade de dígitos' };
  }
  if (!DDDS_VALIDOS.has(Number(d.slice(0, 2)))) {
    return { valido: false, tipo: null, motivo: 'DDD inexistente' };
  }
  const celular = d.length === 11;
  if (celular && d[2] !== '9') {
    return { valido: false, tipo: null, motivo: 'celular deve começar com 9' };
  }
  if (exigirCelular && !celular) {
    return { valido: false, tipo: 'fixo', motivo: 'celular obrigatório' };
  }
  return { valido: true, tipo: celular ? 'celular' : 'fixo' };
}

// Máscara progressiva (00) 00000-0000 ou (00) 0000-0000.
export function formatarTelefone(valor) {
  let d = somenteDigitos(valor);
  if (d.length > 11 && d.startsWith('55')) d = d.slice(2);
  d = d.slice(0, 11);
  if (d.length === 0) return '';
  let r = '(' + d.slice(0, 2);
  if (d.length >= 2) r += ')';
  if (d.length > 2) {
    const corte = d.length > 10 ? 7 : 6;
    r += ' ' + d.slice(2, corte);
    if (d.length > corte) r += '-' + d.slice(corte);
  }
  return r;
}

// Formato internacional para envio por WhatsApp: +5511912345678.
export function normalizarE164(valor) {
  if (!validarTelefoneBR(valor).valido) return '';
  let d = somenteDigitos(valor);
  if (!d.startsWith('55') || d.length < 12) d = '55' + d;
  return '+' + d;
}

if (typeof window !== 'undefined') {
  window.DocumentosDomain = {
    somenteDigitos: somenteDigitos,
    validarCpf: validarCpf,
    formatarCpf: formatarCpf,
    mascararCpf: mascararCpf,
    validarTelefoneBR: validarTelefoneBR,
    formatarTelefone: formatarTelefone,
    normalizarE164: normalizarE164
  };
}
