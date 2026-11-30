/**
 * Regras puras dos Termos de responsabilidade (issue #46): limites, ativos
 * disponíveis, máquina de status, expiração, token de assinatura e template.
 * A interface e a página pública de assinatura usam estas mesmas funções.
 */

import { validarCpf, validarTelefoneBR } from './documentos.js';
import { calcularRetencao } from './retencao.js';

export const LIMITE_ITENS = 10;
export const LIMITE_IMAGEM_BYTES = 5 * 1024 * 1024;
export const LIMITE_IMAGENS_POR_TERMO = 20;
export const FORMATOS_IMAGEM = ['image/jpeg', 'image/png', 'image/webp'];
export const VALIDADE_PADRAO_DIAS = 7;

export const STATUS_TERMO = {
  RASCUNHO: 'rascunho',
  ENVIADO: 'enviado',
  ASSINADO: 'assinado',
  EXPIRADO: 'expirado',
  CANCELADO: 'cancelado'
};

export const ESTADOS_ITEM = ['novo', 'bom', 'usado', 'avariado'];

const TRANSICOES = {
  rascunho: ['enviado', 'cancelado'],
  enviado: ['enviado', 'assinado', 'expirado', 'cancelado'], // enviado→enviado = reenvio
  assinado: [],
  expirado: ['enviado', 'cancelado'], // reenviar gera novo link
  cancelado: []
};

export function podeTransicionar(de, para) {
  return (TRANSICOES[de] || []).indexOf(para) !== -1;
}

/** 1 a 10 itens, sem repetição, com estado válido. */
export function validarItens(itens) {
  if (!Array.isArray(itens) || itens.length === 0) return { ok: false, erro: 'Selecione ao menos 1 equipamento.' };
  if (itens.length > LIMITE_ITENS) return { ok: false, erro: 'Um termo aceita no máximo ' + LIMITE_ITENS + ' equipamentos.' };
  const vistos = {};
  for (const item of itens) {
    if (vistos[item.asset_uid]) return { ok: false, erro: 'Equipamento ' + item.asset_uid + ' repetido no termo.' };
    vistos[item.asset_uid] = true;
    if (ESTADOS_ITEM.indexOf(item.estado) === -1) return { ok: false, erro: 'Informe o estado do equipamento ' + item.asset_uid + '.' };
  }
  return { ok: true };
}

/** Só ativos 'available' e sem alocação ativa nem termo em aberto. */
export function ativosDisponiveisParaTermo(assets, allocations, termos) {
  const alocados = {};
  (allocations || []).forEach(function (al) { if (al.status === 'active') alocados[al.asset_uid] = true; });
  const emTermo = {};
  (termos || []).forEach(function (t) {
    if (t.deleted_at) return; // termo excluído (spec 006) já devolveu os equipamentos
    if (t.status === STATUS_TERMO.RASCUNHO || t.status === STATUS_TERMO.ENVIADO) {
      (t.itens || []).forEach(function (i) { emTermo[i.asset_uid] = true; });
    }
  });
  return (assets || []).filter(function (a) { return a.status === 'available' && !alocados[a.uid] && !emTermo[a.uid]; });
}

export function validarImagem(arquivo, totalAtual) {
  if (FORMATOS_IMAGEM.indexOf(arquivo.type) === -1) return { ok: false, erro: 'Formato não aceito (use JPG, PNG ou WEBP).' };
  if (arquivo.size > LIMITE_IMAGEM_BYTES) return { ok: false, erro: 'Imagem acima de 5 MB.' };
  if ((totalAtual || 0) >= LIMITE_IMAGENS_POR_TERMO) return { ok: false, erro: 'Máximo de ' + LIMITE_IMAGENS_POR_TERMO + ' imagens por termo.' };
  return { ok: true };
}

export function calcularExpiracao(agora, dias) {
  const base = agora instanceof Date ? agora : new Date(agora);
  return new Date(base.getTime() + (dias || VALIDADE_PADRAO_DIAS) * 86400000).toISOString();
}

export function estaExpirado(expiraEm, agora) {
  return new Date(expiraEm).getTime() <= (agora instanceof Date ? agora.getTime() : (agora == null ? Date.now() : agora));
}

/** Token aleatório criptograficamente seguro (hex, 256 bits). */
export function gerarToken() {
  const bytes = new Uint8Array(32);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes).map(function (b) { return b.toString(16).padStart(2, '0'); }).join('');
}

/** Só o hash é armazenado; o token em claro vai apenas no link enviado. */
export async function hashToken(token) {
  const dados = new TextEncoder().encode(token);
  const h = await globalThis.crypto.subtle.digest('SHA-256', dados);
  return Array.from(new Uint8Array(h)).map(function (b) { return b.toString(16).padStart(2, '0'); }).join('');
}

function escaparHtml(v) {
  return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

/** Substitui {{campo}} no texto do modelo; campos desconhecidos viram vazio. Escapa HTML. */
export function renderizarTemplate(conteudo, vars) {
  return String(conteudo || '').replace(/\{\{\s*([a-z0-9_]+)\s*\}\}/gi, function (_, k) {
    return escaparHtml(vars && vars[k] != null ? vars[k] : '');
  });
}

export function listaEquipamentosTexto(itens, descricoes) {
  return (itens || []).map(function (i, n) {
    const d = descricoes && descricoes[i.asset_uid] ? descricoes[i.asset_uid] : '';
    return (n + 1) + '. ' + i.asset_uid + (d ? ' - ' + d : '') + ' — estado: ' + i.estado + (i.observacao ? ' (' + i.observacao + ')' : '');
  }).join('\n');
}

export const TEMPLATE_PADRAO = {
  versao: 1,
  conteudo:
    'TERMO DE RESPONSABILIDADE PELO USO DE EQUIPAMENTOS\n\n' +
    'Eu, {{colaborador_nome}}, CPF {{colaborador_documento}}, cargo {{colaborador_cargo}}, declaro ter recebido da VerticalParts, em {{data}}, os equipamentos abaixo relacionados, nas condições descritas:\n\n' +
    '{{equipamentos}}\n\n' +
    'Comprometo-me a: (i) utilizá-los exclusivamente para fins profissionais; (ii) zelar por sua conservação; (iii) comunicar imediatamente ao setor de TI qualquer defeito, perda, furto ou roubo; e (iv) devolvê-los quando solicitado ou ao término do vínculo, nas mesmas condições, ressalvado o desgaste natural.\n\n' +
    'Estou ciente de que danos causados por mau uso, negligência ou dolo poderão ser apurados na forma da lei e das políticas internas da empresa.'
};

/** Link de WhatsApp com mensagem pré-preenchida (solução inicial, sem provedor). */
export function linkWhatsapp(telefone, mensagem) {
  let num = String(telefone || '').replace(/\D/g, '');
  if (!num) return null;
  if (num.length <= 11) num = '55' + num;
  return 'https://wa.me/' + num + '?text=' + encodeURIComponent(mensagem);
}

export function mensagemEnvio(nome, link, expiraEm) {
  return 'Olá, ' + nome + '! Segue o link para leitura e assinatura do seu Termo de Responsabilidade de equipamentos (VerticalParts): ' +
    link + ' — válido até ' + new Date(expiraEm).toLocaleDateString('pt-BR') + '.';
}

// ---------------------------------------------------------------------------
// Edição, exclusão e visibilidade por perfil (spec 006). Perfis: 'admin' | 'tecnico' | 'user'.
// A regra vale na interface e é reforçada no banco (RLS + gatilhos).
// ---------------------------------------------------------------------------

/** Campos de um termo em rascunho que o Administrador pode editar. O colaborador não troca (mexeria nas alocações). */
export const CAMPOS_EDITAVEIS_TERMO = ['colaborador_documento', 'colaborador_telefone', 'itens', 'imagens'];

/** Só o Administrador edita, e só termo em rascunho e não excluído (FR01, FR13). */
export function podeEditarTermo(termo, perfil) {
  return perfil === 'admin' && !!termo && termo.status === STATUS_TERMO.RASCUNHO && !termo.deleted_at;
}

export function camposEditaveisTermo(termo, perfil) {
  return podeEditarTermo(termo, perfil) ? CAMPOS_EDITAVEIS_TERMO.slice() : [];
}

/**
 * Aplica uma edição a um termo em rascunho. Devolve { ok, termo, antes, depois } (antes/depois só dos campos
 * que mudaram, para o Log) ou { ok:false, erro }.
 */
export function aplicarEdicaoTermo(termo, mudancas, usuario, agora) {
  const perfil = usuario && usuario.role;
  if (!podeEditarTermo(termo, perfil)) {
    return { ok: false, erro: 'Somente o Administrador edita, e só termo em rascunho.' };
  }
  const chaves = Object.keys(mudancas || {});
  const proibida = chaves.find(function (k) { return CAMPOS_EDITAVEIS_TERMO.indexOf(k) === -1; });
  if (proibida) return { ok: false, erro: 'O campo "' + proibida + '" não pode ser editado.' };

  const antes = {};
  const depois = {};
  chaves.forEach(function (k) {
    if (JSON.stringify(mudancas[k]) !== JSON.stringify(termo[k])) { antes[k] = termo[k]; depois[k] = mudancas[k]; }
  });
  if (!Object.keys(depois).length) return { ok: false, erro: 'Nada para alterar.' };

  if ('colaborador_documento' in depois) {
    const v = String(depois.colaborador_documento || '').trim();
    if (v && !validarCpf(v)) return { ok: false, erro: 'CPF inválido' };
    depois.colaborador_documento = v;
  }
  if ('colaborador_telefone' in depois) {
    const v = String(depois.colaborador_telefone || '').trim();
    if (v && !validarTelefoneBR(v).valido) return { ok: false, erro: 'Telefone inválido' };
    depois.colaborador_telefone = v;
  }
  if ('itens' in depois) {
    const r = validarItens(depois.itens);
    if (!r.ok) return { ok: false, erro: r.erro };
  }

  const novo = Object.assign({}, termo, depois, {
    editado_em: agora || new Date().toISOString(),
    editado_por: usuario.name || ''
  });
  return { ok: true, termo: novo, antes: antes, depois: depois };
}

/** Admin exclui (logicamente) termo que não está assinado e ainda não foi excluído (FR01-FR03). */
export function podeExcluirTermo(termo, perfil) {
  return perfil === 'admin' && !!termo && termo.status !== STATUS_TERMO.ASSINADO && !termo.deleted_at;
}

export function validarMotivoExclusao(texto) {
  const motivo = String(texto == null ? '' : texto).trim();
  if (motivo.length < 3) return { ok: false, erro: 'Informe o motivo da exclusão.' };
  return { ok: true, motivo: motivo };
}

/** Termo marcado como excluído: autor, data, motivo e retenção de 5 anos. Não muda o status. */
export function marcarExcluido(termo, usuario, motivo, agora) {
  const m = validarMotivoExclusao(motivo);
  if (!m.ok) throw new Error(m.erro);
  if (!podeExcluirTermo(termo, usuario && usuario.role)) throw new Error('Este termo não pode ser excluído.');
  const quando = agora || new Date().toISOString();
  return Object.assign({}, termo, {
    deleted_at: quando,
    deleted_by: (usuario && (usuario.employee_id || usuario.id)) || null,
    deleted_by_nome: (usuario && usuario.name) || '',
    delete_reason: m.motivo,
    retain_until: calcularRetencao(quando)
  });
}

/**
 * Termos que o usuário enxerga: Administrador vê todos (inclusive excluídos); Técnico vê os não excluídos;
 * Usuário vê só os não excluídos em que consta como colaborador (FR04).
 */
export function termosVisiveis(lista, usuario) {
  const perfil = usuario && usuario.role;
  const todos = Array.isArray(lista) ? lista : [];
  if (perfil === 'admin') return todos.slice();
  const ativos = todos.filter(function (t) { return !t.deleted_at; });
  if (perfil === 'tecnico') return ativos;
  const eu = usuario && (usuario.employee_id != null ? usuario.employee_id : usuario.id);
  if (eu == null || eu === '') return [];
  return ativos.filter(function (t) { return t.colaborador_id != null && String(t.colaborador_id) === String(eu); });
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function ehUuid(v) { return typeof v === 'string' && UUID_RE.test(v); }

/**
 * Termos (não excluídos) com CPF ou telefone fora do padrão, para o Administrador corrigir. Termo assinado fica
 * sinalizado e não é editável; só rascunho se edita (os demais: cancelar e emitir outro).
 */
export function termosComDadosInvalidos(lista) {
  const out = [];
  (Array.isArray(lista) ? lista : []).forEach(function (t) {
    if (!t || t.deleted_at) return;
    const doc = String(t.colaborador_documento || '').trim();
    const tel = String(t.colaborador_telefone || '').trim();
    const cpfInvalido = !!doc && !validarCpf(doc);
    const telefoneInvalido = !!tel && !validarTelefoneBR(tel).valido;
    if (!cpfInvalido && !telefoneInvalido) return;
    out.push({
      id: t.id, colaborador_nome: t.colaborador_nome, status: t.status,
      cpf_invalido: cpfInvalido, telefone_invalido: telefoneInvalido,
      assinado: t.status === STATUS_TERMO.ASSINADO, editavel: t.status === STATUS_TERMO.RASCUNHO
    });
  });
  return out;
}

/** Termos (não excluídos) cujo colaborador não está vinculado a um perfil: o dono não os vê em "Meus termos". */
export function termosSemVinculo(lista) {
  return (Array.isArray(lista) ? lista : []).filter(function (t) { return t && !t.deleted_at && !ehUuid(t.colaborador_id); });
}

if (typeof window !== 'undefined') {
  window.TermosDomain = {
    LIMITE_ITENS: LIMITE_ITENS, STATUS_TERMO: STATUS_TERMO, ESTADOS_ITEM: ESTADOS_ITEM, VALIDADE_PADRAO_DIAS: VALIDADE_PADRAO_DIAS,
    TEMPLATE_PADRAO: TEMPLATE_PADRAO, podeTransicionar: podeTransicionar, validarItens: validarItens,
    ativosDisponiveisParaTermo: ativosDisponiveisParaTermo, validarImagem: validarImagem,
    calcularExpiracao: calcularExpiracao, estaExpirado: estaExpirado, gerarToken: gerarToken, hashToken: hashToken,
    renderizarTemplate: renderizarTemplate, listaEquipamentosTexto: listaEquipamentosTexto,
    linkWhatsapp: linkWhatsapp, mensagemEnvio: mensagemEnvio,
    CAMPOS_EDITAVEIS_TERMO: CAMPOS_EDITAVEIS_TERMO, podeEditarTermo: podeEditarTermo, camposEditaveisTermo: camposEditaveisTermo,
    aplicarEdicaoTermo: aplicarEdicaoTermo, podeExcluirTermo: podeExcluirTermo, validarMotivoExclusao: validarMotivoExclusao,
    marcarExcluido: marcarExcluido, termosVisiveis: termosVisiveis,
    ehUuid: ehUuid, termosComDadosInvalidos: termosComDadosInvalidos, termosSemVinculo: termosSemVinculo
  };
}
