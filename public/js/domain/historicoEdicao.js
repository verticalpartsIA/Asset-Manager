/**
 * Edição, exclusão lógica e materialização de registros do Histórico de Ativos (spec 006, FR05 e FR11).
 * Funções puras. O banco reforça as mesmas regras (gatilho historico_protege): só o Administrador altera,
 * só parecer/fotos mudam, a versão anterior é empilhada pelo servidor e o registro da alocação vigente
 * não pode ser excluído.
 *
 * Metadados vindos do servidor ficam em chaves com prefixo `_` (`_edited_at`, `_edited_by`, `_versions`,
 * `_deleted_at`, `_delete_reason`) e nunca entram no `details` gravado; `_virtual` marca o registro montado na hora.
 */

export const CAMPOS_EDITAVEIS_HISTORICO = ['parecer', 'fotos', 'foto'];
export const LIMITE_FOTOS_REGISTRO = 6;
export const LIMITE_FOTO_BYTES = 5 * 1024 * 1024;
export const FORMATOS_FOTO = ['image/jpeg', 'image/png', 'image/webp'];
const STATUS_CHAMADO_CONCLUIDO = ['resolvido', 'fechado'];

/**
 * Registro virtual: montado na hora pela tela e ainda não gravado (marcado com `_virtual: true` por quem o monta).
 * Um registro AUTO-… vindo do armazenamento já é real e editável.
 */
export function ehRegistroVirtual(registro) {
  return !!registro && registro._virtual === true;
}

export function foiEditado(registro) {
  return !!registro && !!registro._edited_at;
}

export function foiExcluido(registro) {
  return !!registro && !!registro._deleted_at;
}

export function podeEditarRegistro(registro, perfil) {
  return perfil === 'admin' && !!registro && !ehRegistroVirtual(registro) && !foiExcluido(registro);
}

/** Fotos do registro como lista única: `fotos` (atual) mais o campo antigo `foto` (uma só), sem repetir. */
export function fotosDoRegistro(registro) {
  if (!registro) return [];
  const lista = Array.isArray(registro.fotos) ? registro.fotos.filter(Boolean) : [];
  if (registro.foto && lista.indexOf(registro.foto) === -1) lista.unshift(registro.foto);
  return lista;
}

/** Valida um arquivo de foto antes de entrar na edição: formato, tamanho e limite por registro. */
export function validarFotoRegistro(arquivo, totalAtual) {
  if (!arquivo || FORMATOS_FOTO.indexOf(arquivo.type) === -1) return { ok: false, erro: 'Formato não aceito (use JPG, PNG ou WEBP).' };
  if (arquivo.size > LIMITE_FOTO_BYTES) return { ok: false, erro: 'Imagem acima de 5 MB.' };
  if ((totalAtual || 0) >= LIMITE_FOTOS_REGISTRO) return { ok: false, erro: 'Máximo de ' + LIMITE_FOTOS_REGISTRO + ' fotos por registro.' };
  return { ok: true };
}

/** Resumo de antes/depois para o Log: imagens viram contagem (nunca o conteúdo em base64). */
export function resumoEdicaoParaLog(campos) {
  const out = {};
  Object.keys(campos || {}).forEach(function (k) {
    const v = campos[k];
    if (k === 'fotos') out.fotos = (Array.isArray(v) ? v.length : 0) + ' foto(s)';
    else if (k === 'foto') out.foto = v ? '1 foto (campo antigo)' : '(vazio)';
    else out[k] = v;
  });
  return out;
}

/**
 * Aplica edição de parecer/fotos. Devolve { ok, registro, antes, depois } (para o Log) ou { ok:false, erro }.
 * Não grava marcas de edição no registro: o selo "Editado" e as versões vêm do servidor.
 */
export function aplicarEdicao(registro, mudancas, usuario) {
  if (!podeEditarRegistro(registro, usuario && usuario.role)) {
    return { ok: false, erro: 'Somente o Administrador edita registros do histórico.' };
  }
  const chaves = Object.keys(mudancas || {});
  const proibida = chaves.find(function (k) { return CAMPOS_EDITAVEIS_HISTORICO.indexOf(k) === -1; });
  if (proibida) return { ok: false, erro: 'O campo "' + proibida + '" é estrutural e não pode ser editado.' };
  const antes = {};
  const depois = {};
  chaves.forEach(function (k) {
    if (JSON.stringify(mudancas[k]) !== JSON.stringify(registro[k])) { antes[k] = registro[k]; depois[k] = mudancas[k]; }
  });
  if (!Object.keys(depois).length) return { ok: false, erro: 'Nada para alterar.' };
  if ('parecer' in depois) {
    const p = String(depois.parecer == null ? '' : depois.parecer).trim();
    if (!p) return { ok: false, erro: 'O parecer não pode ficar vazio.' };
    depois.parecer = p;
  }
  if ('fotos' in depois) {
    const f = depois.fotos;
    if (!Array.isArray(f)) return { ok: false, erro: 'Fotos inválidas.' };
    if (f.length > LIMITE_FOTOS_REGISTRO) return { ok: false, erro: 'Máximo de ' + LIMITE_FOTOS_REGISTRO + ' fotos por registro.' };
    if (f.some(function (x) { return typeof x !== 'string' || x.indexOf('data:image/') !== 0; })) return { ok: false, erro: 'Fotos inválidas.' };
  }
  if ('foto' in depois && depois.foto !== null && (typeof depois.foto !== 'string' || depois.foto.indexOf('data:image/') !== 0)) {
    return { ok: false, erro: 'Foto inválida.' };
  }
  return { ok: true, registro: Object.assign({}, registro, depois), antes: antes, depois: depois };
}

/**
 * Exclusão lógica permitida? contexto = { perfil, alocacoes, termos }.
 * Bloqueia: não-admin, registro virtual, já excluído, registro da alocação vigente e registro ligado a termo assinado.
 */
export function podeExcluirRegistro(registro, contexto) {
  const ctx = contexto || {};
  if (ctx.perfil !== 'admin') return { ok: false, motivo: 'Somente o Administrador exclui registros do histórico.' };
  if (!registro) return { ok: false, motivo: 'Registro inexistente.' };
  if (ehRegistroVirtual(registro)) return { ok: false, motivo: 'Registro automático ainda não gravado não pode ser excluído.' };
  if (foiExcluido(registro)) return { ok: false, motivo: 'Registro já excluído.' };
  if (registro.tipo_movimentacao === 'ALOCACAO' && registro.alocacao_id != null) {
    const vigente = (ctx.alocacoes || []).some(function (al) {
      return String(al.id) === String(registro.alocacao_id) && al.status === 'active';
    });
    if (vigente) return { ok: false, motivo: 'O registro da alocação vigente não pode ser excluído.' };
  }
  if (registro.termo_id) {
    const termo = (ctx.termos || []).find(function (t) { return t.id === registro.termo_id; });
    if (termo && termo.status === 'assinado') return { ok: false, motivo: 'Registro ligado a termo assinado não pode ser excluído.' };
  }
  return { ok: true };
}

/** Marca a exclusão lógica (o servidor completa autor, data e retenção). Exige motivo. */
export function marcarRegistroExcluido(registro, motivo, agora) {
  const m = String(motivo == null ? '' : motivo).trim();
  if (m.length < 3) throw new Error('Informe o motivo da exclusão.');
  return Object.assign({}, registro, { _deleted_at: agora || new Date().toISOString(), _delete_reason: m });
}

/** Lista visível: Administrador vê tudo (exclusões marcadas); os demais não veem excluídos. */
export function registrosVisiveis(lista, perfil) {
  const todos = Array.isArray(lista) ? lista : [];
  return perfil === 'admin' ? todos.slice() : todos.filter(function (r) { return !foiExcluido(r); });
}

/**
 * Registros automáticos (hoje virtuais) que já podem virar registros reais, com id determinístico
 * (AUTO-AL-<id>, AUTO-TK-<id>). Só materializa o que já encerrou — alocação devolvida e chamado
 * resolvido/fechado —, para o texto gravado não ficar desatualizado. Idempotente: ignora ids existentes.
 * Parâmetros: { alocacoes, chamados, ativos, colaboradores, existentes, textos } — `textos` injeta o rótulo
 * de status do chamado e a formatação de data para manter esta função pura.
 */
export function materializarAutomaticos(entrada) {
  const e = entrada || {};
  const ja = {};
  (e.existentes || []).forEach(function (r) { if (r && r.id) ja[r.id] = true; });
  const ativos = e.ativos || [];
  const colaboradores = e.colaboradores || [];
  const fmt = (e.textos && e.textos.data) || function (d) { return String(d); };
  const rotulo = (e.textos && e.textos.statusChamado) || function (s) { return s; };
  const novos = [];

  (e.alocacoes || []).forEach(function (al) {
    if (al.historico_registrado || al.status === 'active') return;
    const id = 'AUTO-AL-' + al.id;
    if (ja[id]) return;
    const ativo = ativos.find(function (a) { return a.uid === al.asset_uid; });
    const emp = colaboradores.find(function (c) { return String(c.id) === String(al.employee_id); });
    const nome = emp ? emp.name : 'Colaborador removido';
    ja[id] = true;
    novos.push({
      id: id, asset_uid: al.asset_uid, asset_desc: ativo ? ((ativo.brand || '') + ' ' + (ativo.model || '')).trim() : '',
      usuario_anterior: nome, condicao: 'integro', tipo: 'desalocacao',
      parecer: 'Equipamento foi alocado para ' + nome + ' em ' + fmt(al.date) + ' e posteriormente desalocado.',
      foto: null, autor: 'Sistema (Alocações)', autor_role: 'sistema', origem: 'sistema', created_at: al.date
    });
  });

  (e.chamados || []).forEach(function (t) {
    if (!t.asset_uid || STATUS_CHAMADO_CONCLUIDO.indexOf(t.status) === -1) return;
    const id = 'AUTO-TK-' + t.id;
    if (ja[id]) return;
    const ativo = ativos.find(function (a) { return a.uid === t.asset_uid; });
    ja[id] = true;
    novos.push({
      id: id, asset_uid: t.asset_uid, asset_desc: ativo ? ((ativo.brand || '') + ' ' + (ativo.model || '')).trim() : '',
      usuario_anterior: t.requester_name || '—', condicao: 'integro', tipo: 'ocorrencia',
      parecer: 'Chamado ' + t.id + ' (' + rotulo(t.status) + '): ' + t.subject + '. ' + (t.description || '') +
        (t.atendido_por_nome ? ' Atendido por ' + t.atendido_por_nome + '.' : ''),
      foto: t.imagem || null, autor: t.atendido_por_nome || 'Central de Suporte (Chamados)', autor_role: 'sistema',
      origem: 'sistema', created_at: t.created_at
    });
  });
  return novos;
}

if (typeof window !== 'undefined') {
  window.HistoricoEdicaoDomain = {
    CAMPOS_EDITAVEIS_HISTORICO: CAMPOS_EDITAVEIS_HISTORICO, LIMITE_FOTOS_REGISTRO: LIMITE_FOTOS_REGISTRO,
    fotosDoRegistro: fotosDoRegistro, validarFotoRegistro: validarFotoRegistro, resumoEdicaoParaLog: resumoEdicaoParaLog, ehRegistroVirtual: ehRegistroVirtual, foiEditado: foiEditado,
    foiExcluido: foiExcluido, podeEditarRegistro: podeEditarRegistro, aplicarEdicao: aplicarEdicao,
    podeExcluirRegistro: podeExcluirRegistro, marcarRegistroExcluido: marcarRegistroExcluido,
    registrosVisiveis: registrosVisiveis, materializarAutomaticos: materializarAutomaticos
  };
}
