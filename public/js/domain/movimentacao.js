/**
 * Regras puras de movimentação de ativos (issue #47 e base da #46).
 *
 * Toda alocação, devolução ou inativação-com-ativos passa por aqui: as regras
 * de negócio (colaborador inativo não recebe ativo, pendência de inativo) e a
 * construção do registro de Histórico de ativos ficam num lugar só, para a
 * alocação manual e o termo de responsabilidade não divergirem.
 */

export const TIPO_MOVIMENTACAO = {
  ALOCACAO: 'ALOCACAO',
  DEVOLUCAO: 'DEVOLUCAO',
  INATIVACAO: 'INATIVACAO'
};

// tipo (campo `tipo` já usado pelo Histórico) correspondente a cada movimentação
const TIPO_HISTORICO = {
  ALOCACAO: 'alocacao',
  DEVOLUCAO: 'desalocacao',
  INATIVACAO: 'inativacao'
};

export function alocacoesAtivasDe(allocations, employeeId) {
  return (allocations || []).filter(function (al) {
    return al.status === 'active' && String(al.employee_id) === String(employeeId);
  });
}

/**
 * Lista de colaboradores exibida na tela de Alocações: ativos + inativos que
 * ainda têm ativos em posse (filtro por posse, não só por status). Colaborador
 * inativo sem ativos some da lista.
 */
export function colaboradoresNaListaDeAlocacao(employees, allocations) {
  const resultado = [];
  (employees || []).forEach(function (emp) {
    const pendentes = alocacoesAtivasDe(allocations, emp.id);
    const inativo = emp.status === 'inactive';
    if (!inativo || pendentes.length > 0) {
      resultado.push({ employee: emp, inativo: inativo, pendentes: pendentes });
    }
  });
  return resultado;
}

/** Regras de alocação validadas fora da interface (também valem para API/importação). */
export function validarAlocacao(employee, asset) {
  if (!employee) return { ok: false, erro: 'Colaborador não encontrado.' };
  if (employee.status !== 'active') {
    return { ok: false, erro: 'Colaborador inativo não pode receber novas alocações.' };
  }
  if (!asset) return { ok: false, erro: 'Ativo não encontrado.' };
  if (asset.status !== 'available') {
    return { ok: false, erro: 'O ativo ' + asset.uid + ' não está disponível para alocação.' };
  }
  return { ok: true };
}

export function descricaoAtivo(asset) {
  return asset ? ((asset.brand || '') + ' ' + (asset.model || '')).trim() : '';
}

/**
 * Registro de Histórico de ativos de uma movimentação. `origem: 'sistema'`
 * impede edição/exclusão manual — o registro não pode ser ignorado.
 */
export function criarRegistroHistorico(dados) {
  const tipoMov = dados.tipoMovimentacao;
  if (!TIPO_HISTORICO[tipoMov]) throw new Error('Tipo de movimentação inválido: ' + tipoMov);
  if (!dados.asset) throw new Error('Movimentação sem ativo.');
  const agora = dados.agora || new Date().toISOString();
  const nome = dados.employee ? dados.employee.name : 'Desconhecido';
  const estado = dados.estado || 'integro';
  const parecerBase = {
    ALOCACAO: 'Equipamento alocado para ' + nome + '.',
    DEVOLUCAO: 'Equipamento devolvido por ' + nome + '.',
    INATIVACAO: 'Colaborador ' + nome + ' inativado com este ativo ainda em sua posse (pendente de devolução ou realocação).'
  }[tipoMov];
  return {
    id: 'H' + (dados.idSufixo || (Date.now() + '-' + Math.random().toString(36).slice(2, 7))),
    asset_uid: dados.asset.uid,
    asset_desc: descricaoAtivo(dados.asset),
    usuario_anterior: nome,
    usuario_novo: dados.usuarioNovo || '',
    condicao: estado,
    tipo: TIPO_HISTORICO[tipoMov],
    tipo_movimentacao: tipoMov,
    colaborador_id: dados.employee ? dados.employee.id : null,
    estado: estado,
    alocacao_id: dados.alocacaoId || null,
    termo_id: dados.termoId || null,
    usuario_responsavel_id: dados.responsavel ? (dados.responsavel.id || dados.responsavel.username || null) : null,
    parecer: parecerBase + (dados.observacao ? ' Obs: ' + dados.observacao : ''),
    fotos: dados.fotos || [],
    foto: null,
    autor: dados.responsavel ? dados.responsavel.name : 'Sistema',
    autor_role: dados.responsavel ? dados.responsavel.role : 'sistema',
    origem: 'sistema',
    created_at: agora
  };
}

/**
 * Executa várias gravações como uma unidade (tudo ou nada): se qualquer
 * gravação falhar, as já feitas são revertidas para o valor anterior.
 * `store` = { get(chave), set(chave, valor) }.
 */
export function aplicarAtomicamente(store, escritas) {
  const anteriores = [];
  try {
    escritas.forEach(function (w) {
      anteriores.push({ chave: w.chave, valor: store.get(w.chave) });
      store.set(w.chave, w.valor);
    });
  } catch (erro) {
    for (let i = anteriores.length - 1; i >= 0; i--) {
      try { store.set(anteriores[i].chave, anteriores[i].valor); } catch (e) { /* melhor esforço */ }
    }
    throw erro;
  }
}

function clonar(v) { return JSON.parse(JSON.stringify(v)); }

/**
 * Serviço único de movimentação. Opera sobre cópias do estado e devolve as
 * gravações a aplicar (via aplicarAtomicamente) — movimento e histórico saem
 * sempre juntos.
 * estado = { assets, allocations, history, employees }
 */
export function alocar(estado, p) {
  const asset = estado.assets.find(function (a) { return a.uid === p.assetUid; });
  const employee = estado.employees.find(function (e) { return String(e.id) === String(p.employeeId); });
  const v = validarAlocacao(employee, asset);
  if (!v.ok) throw new Error(v.erro);
  const assets = clonar(estado.assets);
  const allocations = clonar(estado.allocations);
  const history = clonar(estado.history);
  assets.find(function (a) { return a.uid === p.assetUid; }).status = 'assigned';
  const agora = p.agora || new Date().toISOString();
  const alocacao = {
    id: p.alocacaoId || ('al' + Date.now() + Math.random().toString(36).slice(2, 6)),
    employee_id: p.employeeId, asset_uid: p.assetUid, date: agora, status: 'active',
    historico_registrado: true, termo_id: p.termoId || null
  };
  allocations.push(alocacao);
  history.push(criarRegistroHistorico({
    tipoMovimentacao: TIPO_MOVIMENTACAO.ALOCACAO, asset: asset, employee: employee,
    estado: p.estado, termoId: p.termoId, responsavel: p.responsavel, observacao: p.observacao,
    fotos: p.fotos, agora: agora, alocacaoId: alocacao.id
  }));
  return { assets: assets, allocations: allocations, history: history, alocacao: alocacao };
}

export function devolver(estado, p) {
  const allocations = clonar(estado.allocations);
  const alloc = allocations.find(function (a) { return a.id === p.alocacaoId; });
  if (!alloc || alloc.status !== 'active') throw new Error('Alocação ativa não encontrada.');
  const assets = clonar(estado.assets);
  const asset = assets.find(function (a) { return a.uid === alloc.asset_uid; });
  if (!asset) throw new Error('Ativo da alocação não encontrado.');
  const employee = estado.employees.find(function (e) { return String(e.id) === String(alloc.employee_id); });
  const history = clonar(estado.history);
  const estadoAtivo = p.estado || 'integro';
  // Alocação legada (anterior a este serviço): nunca teve um evento real de
  // ALOCACAO no histórico — só era coberta pelo gerador automático
  // (gerarHistoricoAutomatico), que para de cobri-la assim que
  // historico_registrado vira true, logo abaixo. Materializa o evento aqui
  // antes de marcar o flag, para não perder o registro da alocação original
  // (achado da revisão do PR #48).
  const eraLegado = !alloc.historico_registrado;
  alloc.status = 'inactive';
  alloc.devolvido_em = p.agora || new Date().toISOString();
  alloc.historico_registrado = true;
  asset.status = estadoAtivo === 'avariado' ? 'maintenance' : 'available';
  if (p.observacao) asset.observacao = p.observacao;
  if (eraLegado) {
    history.push(criarRegistroHistorico({
      tipoMovimentacao: TIPO_MOVIMENTACAO.ALOCACAO, asset: asset, employee: employee,
      estado: 'integro', termoId: null, responsavel: null, observacao: null,
      fotos: null, agora: alloc.date, alocacaoId: alloc.id
    }));
  }
  history.push(criarRegistroHistorico({
    tipoMovimentacao: TIPO_MOVIMENTACAO.DEVOLUCAO, asset: asset, employee: employee,
    estado: estadoAtivo, termoId: p.termoId, responsavel: p.responsavel, observacao: p.observacao,
    fotos: p.fotos, agora: alloc.devolvido_em, alocacaoId: alloc.id
  }));
  return { assets: assets, allocations: allocations, history: history, alocacao: alloc };
}

/**
 * Realocação: devolução + alocação no mesmo passo (dois registros de histórico:
 * DEVOLUCAO do colaborador anterior e ALOCACAO ao novo).
 */
export function realocar(estado, p) {
  const dev = devolver(estado, { alocacaoId: p.alocacaoId, estado: p.estado, observacao: p.observacao, responsavel: p.responsavel, agora: p.agora, termoId: p.termoId });
  const uid = dev.alocacao.asset_uid;
  // o ativo volta a "available" na devolução; a alocação seguinte o reserva ao novo colaborador
  const ativoLiberado = dev.assets.find(function (a) { return a.uid === uid; });
  if (ativoLiberado.status === 'maintenance') {
    throw new Error('Ativo avariado não pode ser realocado direto; envie para manutenção primeiro.');
  }
  const novo = alocar({ assets: dev.assets, allocations: dev.allocations, history: dev.history, employees: estado.employees }, {
    assetUid: uid, employeeId: p.novoEmployeeId, responsavel: p.responsavel, estado: p.estado,
    observacao: p.observacao, agora: p.agora, termoId: p.termoId
  });
  return novo;
}

/** Registro de INATIVACAO para uma posse pendente de colaborador inativo (não altera a alocação). */
export function registrarInativacao(estado, p) {
  const asset = estado.assets.find(function (a) { return a.uid === p.alocacao.asset_uid; });
  if (!asset) throw new Error('Ativo da alocação não encontrado.');
  const history = clonar(estado.history);
  history.push(criarRegistroHistorico({
    tipoMovimentacao: TIPO_MOVIMENTACAO.INATIVACAO, asset: asset, employee: p.employee,
    estado: p.estado, responsavel: p.responsavel, agora: p.agora, alocacaoId: p.alocacao.id
  }));
  return { history: history };
}

/**
 * Inativações de colaborador com ativos ainda não registradas no histórico.
 * Idempotente: um registro INATIVACAO por (colaborador, ativo) enquanto a posse durar.
 */
export function inativacoesPendentesDeRegistro(employees, allocations, history) {
  const pendentes = [];
  (employees || []).forEach(function (emp) {
    if (emp.status !== 'inactive') return;
    alocacoesAtivasDe(allocations, emp.id).forEach(function (al) {
      const jaRegistrado = (history || []).some(function (h) {
        return h.tipo_movimentacao === TIPO_MOVIMENTACAO.INATIVACAO &&
          String(h.colaborador_id) === String(emp.id) && h.alocacao_id === al.id;
      });
      if (!jaRegistrado) pendentes.push({ employee: emp, alocacao: al });
    });
  });
  return pendentes;
}

/**
 * Garante, antes de (re)enviar um termo para assinatura, que suas alocações
 * existem e refletem a posse atual. Alocações de um termo revertidas na
 * expiração não são recriadas sozinhas ao reenviar — o colaborador podia
 * assinar por um equipamento já realocado para outra pessoa ou simplesmente
 * sem nenhuma alocação ativa (achado da revisão do PR #48). Item já vinculado
 * ao termo (reenvio de um termo ainda 'enviado') não é tocado; item cujo
 * ativo segue em posse do mesmo colaborador sem termo é relinkado (caso
 * retroativo); caso contrário o ativo precisa estar 'available' para ser
 * realocado — senão a operação falha e o termo não deve ser reenviado.
 * `termo` = { id, colaborador_id, itens: [{ asset_uid, estado, observacao, imagens }] }.
 */
export function revalidarAlocacoesTermo(estado, termo, responsavel) {
  let atual = estado;
  (termo.itens || []).forEach(function (item) {
    const vinculada = atual.allocations.find(function (al) {
      return al.termo_id === termo.id && al.asset_uid === item.asset_uid && al.status === 'active';
    });
    if (vinculada) return;
    const asset = atual.assets.find(function (a) { return a.uid === item.asset_uid; });
    if (!asset) throw new Error('Ativo ' + item.asset_uid + ' não encontrado.');
    const jaEmPosse = atual.allocations.find(function (al) {
      return al.status === 'active' && !al.termo_id && al.asset_uid === item.asset_uid && String(al.employee_id) === String(termo.colaborador_id);
    });
    if (jaEmPosse) {
      atual = {
        assets: atual.assets, history: atual.history, employees: atual.employees,
        allocations: atual.allocations.map(function (al) {
          return al === jaEmPosse ? Object.assign({}, al, { termo_id: termo.id, termo_status: 'pendente', termo_retroativo: true }) : al;
        })
      };
      return;
    }
    if (asset.status !== 'available') {
      throw new Error('O ativo ' + item.asset_uid + ' não está mais disponível (foi realocado desde a expiração do termo). Cancele este termo e crie um novo.');
    }
    const r = alocar(atual, {
      assetUid: item.asset_uid, employeeId: termo.colaborador_id, estado: item.estado,
      observacao: item.observacao, fotos: item.imagens, termoId: termo.id, responsavel: responsavel
    });
    r.allocations = r.allocations.map(function (al) {
      return al.id === r.alocacao.id ? Object.assign({}, al, { termo_status: 'pendente' }) : al;
    });
    atual = { assets: r.assets, allocations: r.allocations, history: r.history, employees: atual.employees };
  });
  return atual;
}

/** Exclusão definitiva: só ativo inativo ou descartado e sem alocação ativa. */
export function validarExclusaoDefinitiva(asset, allocations) {
  if (!asset) return { ok: false, erro: 'Ativo não encontrado.' };
  if (asset.status !== 'inactive' && asset.status !== 'discarded') {
    return { ok: false, erro: 'Só ativos inativos ou descartados podem ser excluídos definitivamente.' };
  }
  const ativa = (allocations || []).some(function (al) { return al.status === 'active' && al.asset_uid === asset.uid; });
  if (ativa) return { ok: false, erro: 'O ativo ainda tem alocação ativa. Devolva o equipamento antes de excluí-lo.' };
  return { ok: true };
}

/**
 * Histórico preservado na exclusão definitiva: o registro da exclusão e, para cada
 * alocação legada (sem `historico_registrado`, cujos eventos só eram calculados na
 * tela e sumiriam junto com a alocação), os eventos de alocação e de devolução.
 * p = { asset, allocations, employees, responsavel, agora }
 */
export function registrosDeExclusao(p) {
  const agora = p.agora || new Date().toISOString();
  const asset = p.asset;
  const registros = [];
  (p.allocations || []).filter(function (al) { return al.asset_uid === asset.uid && !al.historico_registrado; }).forEach(function (al) {
    const employee = (p.employees || []).find(function (e) { return String(e.id) === String(al.employee_id); }) || null;
    registros.push(criarRegistroHistorico({ tipoMovimentacao: TIPO_MOVIMENTACAO.ALOCACAO, asset: asset, employee: employee, estado: 'integro', agora: al.date, alocacaoId: al.id }));
    if (al.status === 'inactive') {
      registros.push(criarRegistroHistorico({ tipoMovimentacao: TIPO_MOVIMENTACAO.DEVOLUCAO, asset: asset, employee: employee, estado: 'integro', agora: al.devolvido_em || al.date, alocacaoId: al.id }));
    }
  });
  registros.push({
    id: 'H' + Date.now() + '-' + Math.random().toString(36).slice(2, 7),
    asset_uid: asset.uid,
    asset_desc: descricaoAtivo(asset),
    usuario_anterior: '—',
    condicao: 'integro',
    tipo: 'status',
    status_anterior: asset.status,
    status_novo: 'excluido',
    motivo: 'Exclusão definitiva',
    parecer: 'Ativo excluído definitivamente do sistema (estava ' + asset.status + '). O número do UID não será reutilizado.',
    fotos: [],
    foto: null,
    autor: p.responsavel ? p.responsavel.name : 'Sistema',
    autor_role: p.responsavel ? p.responsavel.role : 'sistema',
    origem: 'sistema',
    created_at: agora
  });
  return registros;
}

if (typeof window !== 'undefined') {
  window.MovDomain = {
    TIPO_MOVIMENTACAO: TIPO_MOVIMENTACAO, alocacoesAtivasDe: alocacoesAtivasDe,
    colaboradoresNaListaDeAlocacao: colaboradoresNaListaDeAlocacao, validarAlocacao: validarAlocacao,
    criarRegistroHistorico: criarRegistroHistorico, aplicarAtomicamente: aplicarAtomicamente,
    alocar: alocar, devolver: devolver, realocar: realocar,
    inativacoesPendentesDeRegistro: inativacoesPendentesDeRegistro, registrarInativacao: registrarInativacao,
    revalidarAlocacoesTermo: revalidarAlocacoesTermo,
    validarExclusaoDefinitiva: validarExclusaoDefinitiva, registrosDeExclusao: registrosDeExclusao,
    alocacaoAtivaDoAtivo: alocacaoAtivaDoAtivo, validarMudancaStatus: validarMudancaStatus, descartar: descartar
  };
}

/**
 * Alocação ativa de um ativo (por uid), ou undefined.
 */
export function alocacaoAtivaDoAtivo(allocations, asset) {
  if (!asset) return undefined;
  return (allocations || []).find(function (al) { return al.status === 'active' && al.asset_uid === asset.uid; });
}

/**
 * Troca MANUAL de status (ISSUE-009, itens 1 e 2). O status do ativo tem de andar junto com as
 * alocações: sem isto, um ativo alocado marcado "Disponível" podia ser alocado a outra pessoa
 * (duas alocações ativas), e um ativo marcado "Alocado" ficava sem dono.
 * Quem muda isso é a movimentação (alocar/devolver), não a troca manual.
 */
export function validarMudancaStatus(asset, allocations, novoStatus, employees) {
  if (!asset) return { ok: false, erro: 'Ativo não encontrado.' };
  if (novoStatus === 'discarded') {
    return { ok: false, erro: 'Para descartar o ativo use a opção Descartar.' };
  }
  const ativa = alocacaoAtivaDoAtivo(allocations, asset);
  if (ativa && novoStatus !== 'assigned') {
    const emp = (employees || []).find(function (e) { return String(e.id) === String(ativa.employee_id); });
    return { ok: false, erro: 'Este ativo está alocado' + (emp ? ' a ' + emp.name : '') + '. Faça a devolução na tela Alocações antes de mudar o status.' };
  }
  if (!ativa && novoStatus === 'assigned') {
    return { ok: false, erro: 'Para marcar como Alocado, aloque o ativo a um colaborador na tela Alocações.' };
  }
  return { ok: true };
}

/**
 * Descarte coerente com as alocações (ISSUE-009, item 2): encerra a alocação ativa (devolução
 * registrada no Histórico, o equipamento sai de "Meus dispositivos") e registra o descarte no
 * Histórico, o que antes não acontecia. Devolve { assets, allocations, history }.
 */
export function descartar(estado, p) {
  if (!p.motivo) throw new Error('Informe o motivo do descarte.');
  let atual = { assets: clonar(estado.assets), allocations: clonar(estado.allocations), employees: estado.employees, history: clonar(estado.history) };
  const alvo = atual.assets.find(function (a) { return a.id === p.assetId; });
  if (!alvo) throw new Error('Ativo não encontrado.');
  const statusAnterior = alvo.status;
  const ativa = alocacaoAtivaDoAtivo(atual.allocations, alvo);
  if (ativa) {
    const r = devolver(atual, { alocacaoId: ativa.id, estado: 'integro', observacao: 'Ativo descartado: ' + p.motivo, responsavel: p.responsavel, agora: p.agora });
    atual = { assets: r.assets, allocations: r.allocations, employees: estado.employees, history: r.history };
  }
  const asset = atual.assets.find(function (a) { return a.id === p.assetId; });
  asset.status = 'discarded';
  asset.observacao = p.motivo;
  atual.history.push({
    id: 'H' + (Date.now() + '-' + Math.random().toString(36).slice(2, 7)),
    asset_uid: asset.uid,
    asset_desc: descricaoAtivo(asset),
    usuario_anterior: '—',
    usuario_novo: '',
    condicao: 'integro',
    tipo: 'status',
    status_anterior: statusAnterior,
    status_novo: 'discarded',
    motivo: p.motivo,
    parecer: 'Ativo descartado. Motivo: ' + p.motivo,
    fotos: [],
    foto: null,
    autor: p.responsavel ? p.responsavel.name : 'Sistema',
    autor_role: p.responsavel ? p.responsavel.role : 'sistema',
    origem: 'sistema',
    created_at: p.agora || new Date().toISOString()
  });
  return { assets: atual.assets, allocations: atual.allocations, history: atual.history };
}
