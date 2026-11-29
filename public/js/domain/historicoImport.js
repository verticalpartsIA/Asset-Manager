/**
 * Importação do Histórico de ativos (ClickUp, CSV ou JSON) — ISSUE-021.
 * Regras puras: ler CSV de verdade (aspas, vírgula dentro do texto), validar tipos e datas,
 * não duplicar o que já foi importado e marcar `origem: 'importado'`.
 */

export const LIMITE_ARQUIVO_BYTES = 2 * 1024 * 1024;
export const LIMITE_LINHAS = 2000;
const MAX = { uid: 60, desc: 200, usuario: 120, parecer: 2000 };

/** CSV com ; ou , (detectado no cabeçalho), aspas duplas e quebra de linha dentro de aspas. */
export function lerCsv(texto) {
  const t = String(texto == null ? '' : texto).replace(/^﻿/, '');
  const primeira = t.split(/\r?\n/)[0] || '';
  const sep = (primeira.match(/;/g) || []).length >= (primeira.match(/,/g) || []).length ? ';' : ',';
  const linhas = [];
  let campo = '', linha = [], aspas = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (aspas) {
      if (c === '"') { if (t[i + 1] === '"') { campo += '"'; i++; } else aspas = false; }
      else campo += c;
    } else if (c === '"') aspas = true;
    else if (c === sep) { linha.push(campo); campo = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && t[i + 1] === '\n') i++;
      linha.push(campo); campo = '';
      if (linha.some(function (v) { return v.trim() !== ''; })) linhas.push(linha);
      linha = [];
    } else campo += c;
  }
  linha.push(campo);
  if (linha.some(function (v) { return v.trim() !== ''; })) linhas.push(linha);
  if (linhas.length < 2) return [];
  const cab = linhas[0].map(function (h) { return h.trim(); });
  return linhas.slice(1).map(function (valores) {
    const o = {};
    cab.forEach(function (h, i) { o[h] = valores[i] != null ? valores[i].trim() : ''; });
    return o;
  });
}

function texto(v, max) {
  if (v == null) return '';
  if (typeof v === 'string') return v.trim().slice(0, max);
  if (typeof v === 'number' || typeof v === 'boolean') return String(v).slice(0, max);
  return null; // objeto ou lista: não dá para usar como texto
}

function primeiro(r, nomes) {
  for (let i = 0; i < nomes.length; i++) if (r[nomes[i]] != null && r[nomes[i]] !== '') return r[nomes[i]];
  return '';
}

/** Chave de duplicidade: mesmo ativo, mesmo texto, mesmo responsável e mesmo dia. */
export function chaveRegistro(uid, parecer, usuario, dia) {
  return [uid, parecer, usuario, dia || ''].map(function (p) { return String(p).trim().toLowerCase().replace(/\s+/g, ' '); }).join('|');
}

/**
 * Converte as linhas lidas em registros de histórico válidos.
 * Devolve { validos, ignorados: [{ linha, motivo }], duplicados, dataAjustada }.
 * `ctx` = { existentes: registros já no histórico, employees, autor: {name, role}, agora }.
 */
export function prepararImportacao(registros, ctx) {
  const agora = ctx.agora || new Date().toISOString();
  const lista = Array.isArray(registros) ? registros : [];
  const vistos = new Set((ctx.existentes || []).map(function (h) {
    return chaveRegistro(h.asset_uid || '', h.parecer || '', h.usuario_anterior || '', String(h.created_at || '').slice(0, 10));
  }));
  const resultado = { validos: [], ignorados: [], duplicados: 0, dataAjustada: 0 };
  if (lista.length > LIMITE_LINHAS) {
    resultado.ignorados.push({ linha: 0, motivo: 'O arquivo tem ' + lista.length + ' linhas; o limite é ' + LIMITE_LINHAS + '.' });
    return resultado;
  }
  lista.forEach(function (r, idx) {
    const linha = idx + 2; // a linha 1 do CSV é o cabeçalho
    if (!r || typeof r !== 'object' || Array.isArray(r)) { resultado.ignorados.push({ linha: linha, motivo: 'Linha em formato inválido.' }); return; }
    const uid = texto(primeiro(r, ['asset_uid', 'uid', 'Ativo', 'ativo', 'UID']), MAX.uid);
    const parecer = texto(primeiro(r, ['parecer', 'description', 'Descrição', 'descricao', 'content', 'Description', 'Nome', 'name', 'Nome da tarefa']), MAX.parecer);
    const desc = texto(primeiro(r, ['asset_desc', 'modelo', 'Modelo']), MAX.desc);
    const usuario = texto(primeiro(r, ['usuario_anterior', 'assignee', 'Responsável', 'responsavel', 'Assignee']), MAX.usuario);
    const condicao = texto(primeiro(r, ['condicao', 'status', 'Status', 'condição']), 40);
    if (uid === null || parecer === null || desc === null || usuario === null || condicao === null) {
      resultado.ignorados.push({ linha: linha, motivo: 'Campo com formato inválido (esperado texto).' }); return;
    }
    if (!uid && !parecer) { resultado.ignorados.push({ linha: linha, motivo: 'Sem ativo e sem descrição.' }); return; }
    const dataBruta = primeiro(r, ['created_at', 'date', 'Data de criação']);
    let createdAt = agora;
    if (dataBruta !== '' && dataBruta != null) {
      const d = new Date(typeof dataBruta === 'number' && dataBruta < 1e11 ? dataBruta * 1000 : dataBruta);
      if (!isNaN(d.getTime())) createdAt = d.toISOString();
      else resultado.dataAjustada++;
    }
    const nomeUsuario = usuario || '—';
    const chave = chaveRegistro(uid || 'NÃO INFORMADO', parecer, nomeUsuario, createdAt.slice(0, 10));
    if (vistos.has(chave)) { resultado.duplicados++; return; }
    vistos.add(chave);
    const iguais = (ctx.employees || []).filter(function (e) { return e && e.name && usuario && e.name.trim().toLowerCase() === usuario.toLowerCase(); });
    resultado.validos.push({
      id: 'H' + Date.parse(agora) + '_' + idx,
      asset_uid: uid || 'NÃO INFORMADO',
      asset_desc: desc,
      usuario_anterior: nomeUsuario,
      usuario_novo: '',
      colaborador_id: iguais.length === 1 ? iguais[0].id : null,
      condicao: condicao.toLowerCase().indexOf('avari') !== -1 ? 'avariado' : 'integro',
      tipo: 'importado',
      parecer: parecer || 'Registro importado do ClickUp sem descrição detalhada.',
      foto: null,
      fotos: [],
      autor: ctx.autor ? ctx.autor.name : 'Sistema',
      autor_role: ctx.autor ? ctx.autor.role : 'sistema',
      origem: 'importado',
      created_at: createdAt
    });
  });
  return resultado;
}

if (typeof window !== 'undefined') {
  window.HistoricoImportDomain = { lerCsv: lerCsv, prepararImportacao: prepararImportacao, LIMITE_ARQUIVO_BYTES: LIMITE_ARQUIVO_BYTES, LIMITE_LINHAS: LIMITE_LINHAS };
}
