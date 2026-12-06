/* =====================================================================
 * VP Integration — SSO (token do vpsistema) + persistência no Supabase
 * (schema asset_manager, projeto Core ubdkoqxfwcraftesgmbw).
 *
 * Estratégia HÍBRIDA e segura para um app que nasceu em localStorage:
 *  - Fonte de verdade do app: tabela asset_manager.app_state (uma linha JSONB
 *    por coleção). Assim TODAS as telas passam a ler/gravar no Supabase sem
 *    reescrever a camada de render (que é síncrona e usa getData/saveData).
 *  - Espelho relacional (best-effort, não-fatal): ao salvar 'assets', também
 *    faz upsert na tabela tipada asset_manager.assets (onConflict uid) para o
 *    Painel Executivo/SQL enxergarem por coluna. Erro aqui nunca quebra o app.
 *
 * SSO: token-only (sem mexer no portal). O sso-proxy do vpsistema entrega
 * https://assetmanager.vpsistema.com/?sso_token=<JWT>. Aqui a gente lê esse
 * token, valida, pega o profile em public.profiles e monta a sessão do app.
 *
 * Requer (etapa manual no painel Supabase): expor o schema 'asset_manager' em
 * Settings → API → Exposed schemas. Sem isso o PostgREST responde 404.
 * ===================================================================== */
(function () {
  'use strict';

  var SUPABASE_URL = 'https://ubdkoqxfwcraftesgmbw.supabase.co';
  // Chave ANON é pública por design (protegida por RLS). Mesma do vpsistema.
  var SUPABASE_ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InViZGtvcXhmd2NyYWZ0ZXNnbWJ3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzUwNjUwMjcsImV4cCI6MjA5MDY0MTAyN30.s1A15nFQVne94gbz0511L2IYvHdTcgYeL0H8YU80iI8';
  var SCHEMA = 'asset_manager';

  // Espelho das chaves de localStorage do app (o app usa exatamente estas).
  var SK = {
    assets: 'am_assets', employees: 'am_employees', allocations: 'am_allocations',
    departamentos: 'am_departamentos', cargos: 'am_cargos', usuarios: 'am_usuarios',
    tema: 'am_tema', sessao: 'am_sessao', systemLog: 'am_system_log',
    sequenciaAtivos: 'am_sequencia_ativos', uidsLiberados: 'am_uids_liberados', tickets: 'am_tickets',
    ticketsTrash: 'am_tickets_trash', comments: 'am_comments', articles: 'am_articles',
    assetHistory: 'am_asset_history', termos: 'am_termos', termoTemplates: 'am_termo_templates',
    checklists: 'am_checklists', supplies: 'am_supplies',
    tiposAtivo: 'am_tipos_ativo', notifications: 'am_notifications',
    notifDedup: 'am_notif_dedup', emailQueue: 'am_email_queue', dashboardOrder: 'am_dashboard_order'
  };

  // Coleções sincronizadas no Supabase (sessao/tema ficam locais).
  // Nome lógico -> chave localStorage.
  var SYNCED = {
    assets: SK.assets, employees: SK.employees, allocations: SK.allocations,
    departamentos: SK.departamentos, cargos: SK.cargos, // contas locais (usuarios) não são mais sincronizadas
    systemLog: SK.systemLog, sequenciaAtivos: SK.sequenciaAtivos, uidsLiberados: SK.uidsLiberados,
    tickets: SK.tickets,
    ticketsTrash: SK.ticketsTrash, comments: SK.comments, articles: SK.articles,
    assetHistory: SK.assetHistory, termos: SK.termos, termoTemplates: SK.termoTemplates,
    checklists: SK.checklists, supplies: SK.supplies,
    tiposAtivo: SK.tiposAtivo, notifications: SK.notifications, notifDedup: SK.notifDedup,
    emailQueue: SK.emailQueue, dashboardOrder: SK.dashboardOrder
  };
  // localStorage key -> nome lógico da coleção
  var KEY_TO_COL = {};
  Object.keys(SYNCED).forEach(function (c) { KEY_TO_COL[SYNCED[c]] = c; });

  var client = null;
  var VP = window.VP = { ready: false, authed: false, session: null, user: null, enabled: false, _baseline: {} };

  function db() { return client.schema(SCHEMA); }

  // ---- Indicador de sincronização ----
  // Mostra um selo quando as alterações NÃO estão indo para o Supabase (sessão
  // SSO caiu/expirou → grava só no localStorage) e some quando está tudo certo.
  var _syncHide = null;
  function syncBadgeEl() {
    var el = document.getElementById('vp-sync');
    if (!el) {
      el = document.createElement('div');
      el.id = 'vp-sync';
      el.setAttribute('role', 'status');
      el.style.cssText = 'position:fixed;right:12px;bottom:12px;z-index:9997;display:none;align-items:center;gap:6px;font-family:Poppins,sans-serif;font-size:12px;font-weight:600;padding:6px 11px;border-radius:999px;border:1px solid transparent;box-shadow:0 4px 14px rgba(0,0,0,.18);';
      (document.body || document.documentElement).appendChild(el);
    }
    return el;
  }
  function _dot(c) { return '<span style="width:8px;height:8px;border-radius:50%;background:' + c + ';display:inline-block"></span>'; }
  VP.updateSync = function () {
    var el = syncBadgeEl();
    var synced = VP.enabled && VP.ready && !VP._saveErr && !VP._loadErr;
    if (_syncHide) { clearTimeout(_syncHide); _syncHide = null; }
    if (synced) {
      el.style.display = 'flex';
      el.style.background = 'rgba(16,185,129,.14)'; el.style.color = '#059669'; el.style.borderColor = 'rgba(16,185,129,.45)';
      el.style.cursor = 'default'; el.title = ''; el.onclick = null;
      el.innerHTML = _dot('#10b981') + 'Sincronizado';
      _syncHide = setTimeout(function () { el.style.display = 'none'; }, 4000); // some quando ok
    } else {
      el.style.display = 'flex';
      el.style.background = 'rgba(245,158,11,.16)'; el.style.color = '#b45309'; el.style.borderColor = 'rgba(245,158,11,.55)';
      el.style.cursor = 'pointer';
      el.title = 'Suas alterações estão salvas só neste navegador. Reentre pelo card do vpsistema.com para sincronizar com o servidor.';
      el.onclick = function () { try { window.open('https://vpsistema.com', '_blank', 'noopener'); } catch (e) {} };
      el.innerHTML = _dot('#f59e0b') + ((VP._saveErr || VP._loadErr) ? 'Falha ao sincronizar' : 'Não sincronizado') + ' — reentrar';
    }
  };

  // O supabase-js v2 NÃO lança exceção quando o banco recusa algo: devolve { error }.
  // Toda chamada abaixo confere r.error e trata como falha.
  // Banco ainda sem as tabelas do Lote 6 (migration não aplicada): o app segue em modo local para elas.
  function ehTabelaAusente(err) {
    return !!err && (err.code === 'PGRST205' || err.code === '42P01' || /could not find the table|does not exist/i.test(String(err.message || '')));
  }
  function ehErroDePermissao(err) {
    return !!err && (err.code === '42501' || /row-level security|permission denied/i.test(String(err.message || '')));
  }

  // Lê TODAS as linhas de uma tabela em páginas de 1000 (issue #6). O PostgREST
  // limita cada select a ~1000 linhas por padrão; sem paginar, coleções grandes
  // seriam truncadas silenciosamente — e com a gravação por registro (#4) os
  // registros além de 1000 poderiam ser tratados como "removidos".
  async function selectAllRows(table, columns) {
    var PAGE = 1000, from = 0, out = [];
    while (true) {
      var r = await db().from(table).select(columns).range(from, from + PAGE - 1);
      if (r && r.error) throw r.error;
      var rows = (r && r.data) || [];
      out = out.concat(rows);
      if (rows.length < PAGE) break;
      from += PAGE;
    }
    return out;
  }

  // ---- Merge 3-vias por registro (issue #2: evita lost-update) ----
  // Descobre o campo de identidade da coleção; null = coleção não-mesclável
  // (listas de strings, mapas) → grava por sobrescrita (comportamento antigo).
  function idResolver(col) {
    if (col === 'assets') return function (r) { return r && (r.uid != null ? r.uid : r.id); };
    var withId = { employees:1, allocations:1, tickets:1, ticketsTrash:1, comments:1,
                   articles:1, assetHistory:1, termos:1, termoTemplates:1, checklists:1, supplies:1, notifications:1 };
    if (withId[col]) return function (r) { return r && r.id; };
    return null;
  }
  // Aplica só as mudanças DESTE cliente (local vs baseline) sobre a cópia
  // ATUAL do servidor — preservando registros de outros usuários. Se algo
  // impedir um merge seguro (falta de id, tipo inesperado), devolve `local`
  // (= sobrescrita; nunca pior que hoje).
  function vpMerge(baseline, local, server, idOf) {
    if (!Array.isArray(local)) return local;
    if (!Array.isArray(server)) return local; // sem cópia no servidor → grava local
    baseline = Array.isArray(baseline) ? baseline : [];
    function mapById(arr) { var m = {}; for (var i=0;i<arr.length;i++){ var id=idOf(arr[i]); if(id==null||id==='') return null; m[id]=arr[i]; } return m; }
    var L = mapById(local), B = mapById(baseline), S = mapById(server);
    if (!L || !B || !S) return local; // algum registro sem id → sobrescrita segura
    var out = {}; Object.keys(S).forEach(function (k) { out[k] = S[k]; });
    Object.keys(L).forEach(function (k) { // insert/update deste cliente
      if (!(k in B) || JSON.stringify(L[k]) !== JSON.stringify(B[k])) out[k] = L[k];
    });
    Object.keys(B).forEach(function (k) { if (!(k in L)) delete out[k]; }); // delete deste cliente
    return Object.keys(out).map(function (k) { return out[k]; });
  }
  VP._merge = vpMerge; // exposto p/ teste

  // ---------------------------------------------------------------- SSO
  function readSSO() {
    var tok = null, ref = null;
    try {
      var q = new URLSearchParams(location.search);
      tok = q.get('sso_token'); ref = q.get('sso_refresh');
      if (!tok && location.hash) {
        var h = new URLSearchParams(location.hash.replace(/^#/, ''));
        tok = h.get('sso_token'); ref = ref || h.get('sso_refresh');
      }
    } catch (e) {}
    return { tok: tok, ref: ref };
  }

  function levelToRole(level) {
    var l = (level || '').toLowerCase();
    if (l.indexOf('admin') >= 0) return 'admin';
    if (l.indexOf('tecn') >= 0 || l.indexOf('técn') >= 0 || l.indexOf('suporte') >= 0) return 'tecnico';
    return 'user';
  }

  function profileToEmployee(profile) {
    return {
      id: profile.id,
      name: profile.name || profile.email || 'Colaborador',
      email: profile.email || '',
      depto: profile.department || '',
      cargo: profile.level || 'Colaborador',
      status: profile.is_active === false ? 'inactive' : 'active',
      is_department_lead: !!profile.is_department_lead,
      is_placeholder: !!profile.is_placeholder,
      source: 'vpsistema',
      created_at: profile.created_at || null
    };
  }

  async function buildSessionFromUser(user) {
    var prof = null;
    try {
      var p = await client.from('profiles').select('*').eq('id', user.id).single();
      prof = p.data;
    } catch (e) {}

    var session = {
      id: user.id,
      email: user.email,
      username: user.email,
      name: (prof && prof.name) || (user.email || '').split('@')[0],
      role: levelToRole(prof && prof.level),
      employee_id: prof && prof.id || null,
      department: prof && prof.department || null,
      sso: true
    };
    try { localStorage.setItem(SK.sessao, JSON.stringify(session)); } catch (e) {}
    VP.authed = true; VP.enabled = true; VP.session = session; VP.user = user;
    return session;
  }

  // Remove sso_token da URL depois de consumir (não deixa o JWT na barra).
  function cleanUrl() {
    try {
      var u = new URL(location.href);
      u.searchParams.delete('sso_token'); u.searchParams.delete('sso_refresh');
      history.replaceState({}, document.title, u.pathname + (u.search || '') + '');
    } catch (e) {}
  }

  VP.bootSSO = async function () {
    var s = readSSO();
    if (!s.tok) return false;
    if (!window.supabase || !window.supabase.createClient) {
      console.warn('[VP] supabase-js não carregou; SSO indisponível.');
      return false;
    }
    client = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON, {
      auth: { persistSession: !!s.ref, autoRefreshToken: !!s.ref, detectSessionInUrl: false },
      global: { headers: { Authorization: 'Bearer ' + s.tok } }
    });
    if (s.ref) { try { await client.auth.setSession({ access_token: s.tok, refresh_token: s.ref }); } catch (e) {} }

    var user = null;
    try { var r = await client.auth.getUser(s.tok); user = r.data && r.data.user; } catch (e) {}
    if (!user) { console.warn('[VP] sso_token inválido/expirado.'); return false; }

    await buildSessionFromUser(user, s.tok);
    cleanUrl();
    return true;
  };

  VP.bootExistingSession = async function () {
    if (!window.supabase || !window.supabase.createClient) return false;
    client = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
    });
    var session = null;
    try {
      var s = await client.auth.getSession();
      session = s.data && s.data.session;
    } catch (e) {}
    if (!session || !session.access_token) return false;
    var user = null;
    try {
      var r = await client.auth.getUser();
      user = r.data && r.data.user;
    } catch (e) {}
    if (!user) return false;
    await buildSessionFromUser(user, session.access_token);
    return true;
  };

  // Sair do Asset Manager NÃO pode derrubar o portal (decisão AUTH-Q8). O app recebe a MESMA sessão
  // do portal; chamar auth.signOut(), em qualquer escopo, revogaria essa sessão no servidor e
  // deslogaria a pessoa em todos os sistemas. Por isso só apagamos as cópias locais da sessão
  // (neste endereço) e deixamos de usar o token.
  VP.signOut = async function () {
    try { if (client && client.auth && typeof client.auth.stopAutoRefresh === 'function') await client.auth.stopAutoRefresh(); } catch (e) {}
    try {
      var chaves = [];
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && /^sb-.+-(auth-token|code-verifier)/.test(k)) chaves.push(k);
      }
      chaves.forEach(function (k) { localStorage.removeItem(k); });
    } catch (e) {}
    VP.authed = false; VP.enabled = false; VP.ready = false; VP.session = null; VP.user = null;
    client = null;
  };

  // -------------------------------------------------------------- LOAD
  VP.loadAll = async function () {
    if (!VP.authed) return;
    var staffSession = !!(VP.session && (VP.session.role === 'admin' || VP.session.role === 'tecnico'));
    var rows = [];
    VP._loadErr = false;
    try {
      var r = await db().from('app_state').select('collection,data');
      if (r.error) throw r.error;
      rows = r.data || [];
    } catch (e) { console.warn('[VP] app_state indisponível; seguindo com colaboradores do portal:', e && e.message); rows = []; VP._loadErr = true; }
    var map = {};
    rows.forEach(function (row) { map[row.collection] = row.data; });

    // Não-promovidas: fonte de verdade é o app_state (JSONB).
    Object.keys(SYNCED).forEach(function (col) {
      if (col === 'employees' || PROMOTED[col]) return;
      if (map[col] !== undefined && map[col] !== null) {
        if (col === 'checklists') { // o app usa objeto { ano: { semestre: [] } }; o servidor pode ter lista ou o objeto antigo
          var cl = clAchatar(map[col]);
          if (cl === null) { VP._loadErr = true; console.warn('[VP] checklists no servidor em formato inesperado; mantendo a cópia local'); return; }
          try { localStorage.setItem(SYNCED[col], JSON.stringify(Array.isArray(map[col]) ? clAgrupar(cl) : map[col])); } catch (e) {}
          VP._baseline[col] = cl;
          return;
        }
        try { localStorage.setItem(SYNCED[col], JSON.stringify(map[col])); } catch (e) {}
        VP._baseline[col] = map[col]; // baseline p/ o merge por registro (issue #2)
      }
    });

    var semearArtigos = false;
    // Coleção promovida com plano B no app_state (spec 006): usa a cópia do app_state como antes.
    function usarAppState(c) {
      if (map[c] !== undefined && map[c] !== null) {
        try { localStorage.setItem(SYNCED[c], JSON.stringify(map[c])); } catch (e) {}
        VP._baseline[c] = map[c];
      }
    }
    // Promovidas (issue #4): fonte de verdade são as tabelas tipadas (details).
    // Fallback p/ app_state se a tipada estiver vazia (transição/erro).
    for (var i = 0; i < PROMOTED_KEYS.length; i++) {
      var col = PROMOTED_KEYS[i], cfg = PROMOTED[col], arr = null;
      if (col === 'employees') continue;
      try { var t = await selectAllRows(cfg.table, cfg.cols || 'details'); arr = t.map(cfg.fromDb || function (x) { return x.details; }).filter(Boolean); }
      catch (e) {
        arr = null;
        if (cfg.autoritativa && ehTabelaAusente(e)) {
          cfg.ausente = true;
          if (cfg.comFallbackAppState) usarAppState(col); // sem tabela: segue no app_state, sem alarme
          continue; // (sem plano B: segue local, sem alarme)
        }
        VP._loadErr = true; console.warn('[VP] leitura de ' + cfg.table + ' falhou:', e && e.message);
      }
      // Tabela já existe mas a cópia dos dados ainda não foi feita: o vazio não pode apagar o que está no app_state.
      if (cfg.comFallbackAppState && arr && !arr.length && Array.isArray(map[col]) && map[col].length) {
        cfg.ausente = true; usarAppState(col); continue;
      }
      if (cfg.autoritativa) {
        cfg.ausente = false;
        if (arr && col === 'articles' && !arr.length) {
          // Base de conhecimento ainda vazia no servidor: os artigos iniciais do app ficam e, se for staff, sobem uma vez.
          VP._baseline[col] = [];
          if (staffSession) semearArtigos = true;
        } else if (arr) { // o servidor manda: vale inclusive vazio (cópias locais de outra pessoa não ficam)
          try { localStorage.setItem(SYNCED[col], JSON.stringify(arr)); } catch (e) {}
          VP._baseline[col] = arr;
        }
        continue; // nunca usa o app_state para estas coleções
      }
      if (arr && arr.length) {
        try { localStorage.setItem(SYNCED[col], JSON.stringify(arr)); } catch (e) {}
        VP._baseline[col] = arr;
      } else if (!staffSession && (col === 'assets' || col === 'allocations')) {
        try { localStorage.setItem(SYNCED[col], JSON.stringify([])); } catch (e) {}
        VP._baseline[col] = [];
      } else if (map[col] !== undefined && map[col] !== null) {
        try { localStorage.setItem(SYNCED[col], JSON.stringify(map[col])); } catch (e) {}
        VP._baseline[col] = map[col];
      }
    }
    await VP.loadPortalEmployees();
    VP.ready = true;
    VP.updateSync();
    if (semearArtigos) { try { VP.save(SYNCED.articles, JSON.parse(localStorage.getItem(SYNCED.articles) || '[]')); } catch (e) {} }
    return true;
  };

  // -------------------------------------------------------------- SAVE
  // Promoção relacional (issue #4): para assets/employees/allocations, as
  // tabelas TIPADAS são a fonte de verdade e a gravação é POR REGISTRO
  // (upsert só do que mudou + delete só do que saiu) — sem rewrite da coleção
  // inteira. O objeto do app vive em details (leitura lossless). As demais
  // coleções continuam no app_state (JSONB) com merge por registro (issue #2).
  var STATUS_MAP = { available:'Disponível', assigned:'Alocado', maintenance:'Manutenção', inactive:'Inativo', discarded:'Descartado' };
  var STATUS_OK = ['Disponível','Alocado','Manutenção','Inativo','Descartado'];
  function mapStatus(s) { return STATUS_MAP[s] || (STATUS_OK.indexOf(s) >= 0 ? s : 'Disponível'); }
  function num(v) { var n = parseFloat(v); return isNaN(n) ? null : n; }

  function assetToDb(a) {
    return {
      uid: a.uid, type_id: resolveTypeId(a.type), brand: a.marca || a.brand || null, model: a.modelo || a.model || null,
      serial_number: a.serial || a.serial_number || null, imei: a.imei || null,
      status: mapStatus(a.status), value: num(a.valor != null ? a.valor : a.value), details: a
    };
  }

  // Mapas de resolução (nome/uid/app_id -> id) carregados sob demanda.
  var maps = { dept:null, role:null, assetUid:null, empApp:null, typeByCode:null, typeByLabel:null };
  async function loadRefMaps() {
    if (!maps.dept) { try { var d = await db().from('departments').select('id,name'); maps.dept = {}; (d.data||[]).forEach(function(r){ maps.dept[r.name]=r.id; }); } catch(e){ maps.dept={}; } }
    if (!maps.role) { try { var j = await db().from('job_roles').select('id,name'); maps.role = {}; (j.data||[]).forEach(function(r){ maps.role[r.name]=r.id; }); } catch(e){ maps.role={}; } }
  }
  async function loadFkMaps() {
    try { var a = await selectAllRows('assets', 'id,uid'); maps.assetUid = {}; a.forEach(function(r){ maps.assetUid[r.uid]=r.id; }); } catch(e){ maps.assetUid={}; }
    try { var e = await selectAllRows('employees', 'id,app_id'); maps.empApp = {}; e.forEach(function(r){ if(r.app_id!=null) maps.empApp[String(r.app_id)]=r.id; }); } catch(e){ maps.empApp={}; }
  }
  // issue #8: resolve assets.type_id. O app guarda o CÓDIGO do tipo (NB/DK/PR…),
  // que diverge de alguns códigos do seed (DK↔DT, PR↔IM, KB↔TC, MS↔MO, OT↔OU),
  // então traduzimos código-do-app → rótulo → id (com fallback por código/rótulo).
  var APP_TYPE_TO_LABEL = { NB:'Notebook', DK:'Desktop', MN:'Monitor', PR:'Impressora',
                            CL:'Celular', TB:'Tablet', KB:'Teclado', MS:'Mouse', HS:'Headset', OT:'Outro' };
  async function loadTypeMap() {
    if (maps.typeByCode) return;
    maps.typeByCode = {}; maps.typeByLabel = {};
    try {
      var r = await db().from('asset_types').select('id,code,label');
      (r.data || []).forEach(function (t) {
        maps.typeByCode[t.code] = t.id;
        if (t.label) maps.typeByLabel[String(t.label).toLowerCase()] = t.id;
      });
    } catch (e) {}
  }
  function resolveTypeId(t) {
    if (t == null || t === '') return null;
    var label = APP_TYPE_TO_LABEL[t];
    if (label && maps.typeByLabel && maps.typeByLabel[label.toLowerCase()] != null) return maps.typeByLabel[label.toLowerCase()];
    if (maps.typeByCode && maps.typeByCode[t] != null) return maps.typeByCode[t];
    if (maps.typeByLabel && maps.typeByLabel[String(t).toLowerCase()] != null) return maps.typeByLabel[String(t).toLowerCase()];
    return null;
  }
  function employeeToDb(e) {
    return {
      app_id: String(e.id), full_name: e.name || null, email: e.email || null,
      is_active: e.status !== 'inactive',
      department_id: (maps.dept && maps.dept[e.depto]) || null,
      job_role_id: (maps.role && maps.role[e.cargo]) || null, details: e
    };
  }

  async function syncPortalEmployeeMirror(employees) {
    if (!Array.isArray(employees) || !employees.length) return;
    try {
      await loadRefMaps();
      var m = await db().from('employees').upsert(employees.map(employeeToDb), { onConflict: 'app_id' });
      if (m && m.error && !ehErroDePermissao(m.error)) throw m.error;
    } catch (e) {
      console.warn('[VP] espelho de colaboradores do portal falhou:', e && e.message);
    }
  }

  // ---- Termos de responsabilidade (issue #46): assinatura digital por link ----
  // Tabela asset_manager.termo_assinaturas (migration 20261002120000). Só o HASH
  // do token é gravado; a página pública /assinar/<token> usa RPCs próprias.
  // ---- Leituras de notificação POR USUÁRIO (spec 006, FR07) ----
  // Linha = { notificacao_id, user_id, lida_em, limpa_em }; a RLS só deixa cada um ver e gravar as próprias.
  VP.leituras = {
    _base: {},
    disponivel: function () {
      var cfg = PROMOTED.notifications;
      return !!(VP.ready && VP.authed && client && cfg && !cfg.ausente);
    },
    carregar: async function () {
      if (!VP.leituras.disponivel()) return null;
      var r = await db().from('notificacao_leituras').select('notificacao_id,user_id,lida_em,limpa_em');
      if (r.error) throw r.error;
      var out = r.data || [];
      VP.leituras._base = {};
      out.forEach(function (l) { VP.leituras._base[l.notificacao_id] = JSON.stringify(l); });
      return out;
    },
    // Grava só as linhas novas ou alteradas (e só as do próprio usuário).
    gravar: async function (lista) {
      if (!VP.leituras.disponivel() || !VP.user) return false;
      var meu = VP.user.id;
      var mudou = (lista || []).filter(function (l) { return l.user_id === meu && VP.leituras._base[l.notificacao_id] !== JSON.stringify(l); });
      if (!mudou.length) return true;
      var r = await db().from('notificacao_leituras').upsert(mudou, { onConflict: 'notificacao_id,user_id' });
      if (r && r.error) throw r.error;
      mudou.forEach(function (l) { VP.leituras._base[l.notificacao_id] = JSON.stringify(l); });
      return true;
    }
  };

  // ---- Controle de acesso por módulo (spec 007) ----
  // Funções do banco: minhas_permissoes, acesso_listar_pessoas, acesso_definir (migração 20261205231500).
  // Erro 42501 vira "Sem permissão"; qualquer outra falha vira mensagem genérica (o login nunca depende disto).
  function erroAcesso(e) {
    var err = new Error(e && e.code === '42501' ? 'Sem permissão' : 'Não foi possível concluir a operação. Tente novamente.');
    err.code = (e && e.code) || null;
    return err;
  }
  VP.permissoes = {
    // Ações efetivas da pessoa logada (array de chaves) ou null se o banco não responder: quem chama cai no padrão do perfil.
    carregar: async function () {
      if (!VP.authed || !client) return null;
      try {
        var r = await db().rpc('minhas_permissoes');
        if (r && r.error) return null;
        return Array.isArray(r && r.data) ? r.data : null;
      } catch (e) { return null; }
    }
  };
  VP.acesso = {
    // Só o Administrador (o banco recusa os demais). Devolve [{user_id, nome, email, departamento, nivel, perfil_base, ativo, retiradas}].
    listarPessoas: async function () {
      var r = await db().rpc('acesso_listar_pessoas');
      if (r && r.error) throw erroAcesso(r.error);
      return (r && r.data) || [];
    },
    // Substitui o conjunto de retiradas da pessoa (o banco valida perfil, chaves e grava a auditoria).
    salvar: async function (alvoId, retiradas) {
      var r = await db().rpc('acesso_definir', { p_alvo: alvoId, p_retiradas: retiradas || [] });
      if (r && r.error) throw erroAcesso(r.error);
      return true;
    },
    // Trilha geral (Log do Sistema), mais recentes primeiro. Só o Administrador lê.
    auditoriaGeral: async function () {
      var r = await db().from('acesso_auditoria').select('id,alterado_em,autor_id,alvo_id,antes,depois')
        .order('alterado_em', { ascending: false }).limit(200);
      if (r && r.error) throw erroAcesso(r.error);
      return (r && r.data) || [];
    },
    // Trilha de auditoria de uma pessoa (mais recentes primeiro). Só o Administrador lê.
    auditoria: async function (alvoId) {
      var r = await db().from('acesso_auditoria').select('id,alterado_em,autor_id,alvo_id,antes,depois')
        .eq('alvo_id', alvoId).order('alterado_em', { ascending: false }).limit(50);
      if (r && r.error) throw erroAcesso(r.error);
      return (r && r.data) || [];
    }
  };

  // Vincula o colaborador (perfil) a um termo legado cujo colaborador_id estava nulo. O banco só aceita este
  // update em termo assinado quando a coluna estava nula (nada do conteúdo assinado muda).
  VP.termoVincularColaborador = async function (termoId, colaboradorId) {
    var cfg = PROMOTED.termos;
    if (!VP.ready || !VP.authed || !client || !cfg || cfg.ausente) return false;
    if (!uuidOuNull(colaboradorId)) return false;
    var r = await db().from(cfg.table).update({ colaborador_id: colaboradorId }).eq('id', String(termoId));
    if (r && r.error) throw r.error;
    return true;
  };

  // ---- Histórico: materializa registros automáticos ignorando duplicados (spec 006, FR11) ----
  // Duas pessoas materializando ao mesmo tempo não derrubam o lote: o que já existe é ignorado.
  VP.historicoMaterializar = async function (registros) {
    var cfg = PROMOTED.assetHistory;
    if (!VP.ready || !VP.authed || !client || !cfg || cfg.ausente || !registros || !registros.length) return false;
    var r = await db().from(cfg.table).upsert(registros.map(cfg.toDb), { onConflict: 'id', ignoreDuplicates: true });
    if (r && r.error) throw r.error;
    return true;
  };

  VP.termoAssinatura = {
    criar: async function (row) {
      var r = await db().from('termo_assinaturas').insert({
        termo_id: row.termo_id, token_hash: row.token_hash, canal: row.canal,
        expira_em: row.expira_em, conteudo: row.conteudo,
        criado_por: (VP.user && VP.user.id) || null
      });
      if (r.error) throw r.error;
    },
    // Invalida links ainda pendentes do termo (reenvio/cancelamento).
    cancelarPendentes: async function (termoId) {
      var r = await db().from('termo_assinaturas').update({ status: 'cancelado' }).eq('termo_id', termoId).eq('status', 'enviado');
      if (r.error) throw r.error;
    },
    buscar: async function (termoIds, comEvidencias) {
      var cols = 'termo_id,status,expira_em,criado_em,assinado_em,assinante_nome' + (comEvidencias ? ',assinatura_img,ip,user_agent,documento_hash' : '');
      var r = await db().from('termo_assinaturas').select(cols).in('termo_id', termoIds);
      if (r.error) throw r.error;
      return r.data || [];
    }
  };

  // Número do chamado vindo do banco (sequência única). null = banco sem a função ainda (modo local);
  // qualquer outro erro é lançado: não se inventa número que possa colidir com o de outro navegador.
  VP.proximoIdChamado = async function () {
    if (!VP.authed || !client || PROMOTED.tickets.ausente) return null;
    var r = await db().rpc('next_ticket_id');
    if (r && r.error) {
      if (ehTabelaAusente(r.error) || r.error.code === 'PGRST202' || r.error.code === '42883') return null;
      throw r.error;
    }
    return (r && r.data) || null;
  };

  VP.loadPortalEmployees = async function () {
    if (!VP.authed || !client) return false;
    try {
      var profiles = await selectAllPortalProfiles();
      var employees = profiles.map(profileToEmployee);
      localStorage.setItem(SK.employees, JSON.stringify(employees));
      VP._baseline.employees = employees;
      await syncPortalEmployeeMirror(employees);
      if (VP.session && VP.user) {
        var current = employees.find(function(e) { return e.id === VP.user.id; });
        VP.session.employee_id = current ? current.id : null;
        try { localStorage.setItem(SK.sessao, JSON.stringify(VP.session)); } catch (e) {}
      }
      return true;
    } catch (e) {
      console.warn('[VP] loadPortalEmployees falhou:', e && e.message);
      return false;
    }
  };

  async function selectAllPortalProfiles() {
    var PAGE = 1000, from = 0, out = [];
    while (true) {
      var r = await client
        .from('profiles')
        .select('id,email,name,department,level,is_active,is_department_lead,is_placeholder')
        .order('name')
        .range(from, from + PAGE - 1);
      if (r.error) throw r.error;
      var rows = r.data || [];
      out = out.concat(rows);
      if (rows.length < PAGE) break;
      from += PAGE;
    }
    return out;
  }
  function allocationToDb(a) {
    return {
      app_id: String(a.id),
      asset_id: (maps.assetUid && maps.assetUid[a.asset_uid]) || null,
      employee_id: (maps.empApp && maps.empApp[String(a.employee_id)]) || null,
      allocated_at: a.date || null, is_current: a.status === 'active', details: a
    };
  }

  // ---- Chamados, comentários e artigos (Lote 6): tabelas por registro com RLS por perfil ----
  var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  function uuidOuNull(v) { return (typeof v === 'string' && UUID_RE.test(v)) ? v : null; }
  function ticketToDb(t) { return { id: String(t.id), requester_id: uuidOuNull(t.requester_id), status: t.status || null, details: t }; }
  function ticketTrashToDb(t) { return { id: String(t.id), requester_id: uuidOuNull(t.requester_id), details: t }; }
  function commentToDb(c) {
    return { id: String(c.id), ticket_id: String(c.ticket_id), is_internal: !!c.is_internal, details: c,
             author_uid: uuidOuNull(c.author_uid) || uuidOuNull(VP.user && VP.user.id) };
  }
  function articleToDb(a) { return { id: String(a.id), details: a }; }
  function idDe(r) { return r && r.id != null ? String(r.id) : null; }

  // ---- Termos, histórico e notificações por registro (spec 006) ----
  // Chaves com prefixo "_" são metadados que vêm do servidor (selo "Editado", exclusão…) e nunca entram no details.
  function semMeta(o) {
    var c = {}; Object.keys(o || {}).forEach(function (k) { if (k.charAt(0) !== '_') c[k] = o[k]; });
    return c;
  }
  function termoToDb(t) {
    var row = { id: String(t.id), colaborador_id: uuidOuNull(t.colaborador_id), status: t.status || null, details: semMeta(t) };
    if (t.deleted_at) { row.deleted_at = t.deleted_at; row.delete_reason = t.delete_reason || null; }
    return row;
  }
  // O vínculo do colaborador pode ser corrigido na coluna (tela do Administrador): a coluna manda sobre o details.
  function termoFromDb(row) {
    var o = row && row.details; if (!o) return null;
    if (row.colaborador_id) o.colaborador_id = row.colaborador_id;
    return o;
  }
  function historicoToDb(h) {
    var row = { id: String(h.id), asset_uid: h.asset_uid || '', origem: h.origem || null, termo_id: h.termo_id || null, details: semMeta(h) };
    if (h._deleted_at) { row.deleted_at = h._deleted_at; row.delete_reason = h._delete_reason || null; }
    return row;
  }
  function historicoFromDb(row) {
    var o = row && row.details; if (!o) return null;
    if (row.edited_at) { o._edited_at = row.edited_at; o._edited_by = row.edited_by || null; }
    if (row.versions && row.versions.length) o._versions = row.versions;
    if (row.deleted_at) { o._deleted_at = row.deleted_at; o._delete_reason = row.delete_reason || ''; }
    return o;
  }
  function audienciaDeNotif(tipo) {
    if (window.NotificacoesDomain && window.NotificacoesDomain.audienciaDe) return window.NotificacoesDomain.audienciaDe(tipo);
    return tipo === 'estoque' ? 'equipe' : 'todos';
  }
  function notifToDb(n) { return { id: String(n.id), tipo: n.type || null, audience: audienciaDeNotif(n.type), details: n }; }

  // Coleções promovidas: tipado = fonte de verdade, gravação por registro.
  // `autoritativa`: o servidor manda (inclusive quando está vazio); `semPlanoB`: NUNCA cai no app_state
  // (lá qualquer autenticado leria o dado); `novosComInsert`: registro novo vai por INSERT (o colaborador
  // não tem permissão de UPDATE, então o upsert dele só funciona se não houver conflito).
  var PROMOTED = {
    assets:      { table: 'assets',      key: 'uid',    keyOf: function (r) { return r && r.uid; },        toDb: assetToDb,      prep: loadTypeMap },
    employees:   { table: 'employees',   key: 'app_id', keyOf: function (r) { return r && String(r.id); }, toDb: employeeToDb,   prep: loadRefMaps },
    allocations: { table: 'allocations', key: 'app_id', keyOf: function (r) { return r && String(r.id); }, toDb: allocationToDb, prep: loadFkMaps },
    tickets:     { table: 'support_tickets',         key: 'id', keyOf: idDe, toDb: ticketToDb,      autoritativa: true, semPlanoB: true, novosComInsert: true },
    ticketsTrash:{ table: 'support_tickets_trash',   key: 'id', keyOf: idDe, toDb: ticketTrashToDb, autoritativa: true, semPlanoB: true },
    comments:    { table: 'support_ticket_comments', key: 'id', keyOf: idDe, toDb: commentToDb,     autoritativa: true, semPlanoB: true, novosComInsert: true },
    articles:    { table: 'support_articles',        key: 'id', keyOf: idDe, toDb: articleToDb,     autoritativa: true, semPlanoB: true },
    // Spec 006. `comFallbackAppState`: enquanto a tabela não existe (ou ainda não recebeu a cópia), a coleção segue no
    // app_state como antes — o código pode ir ao ar antes das migrations. `nuncaRemove`: exclusão é lógica (update).
    termos:      { table: 'termos', key: 'id', keyOf: idDe, toDb: termoToDb, cols: 'details,colaborador_id', fromDb: termoFromDb,
                   autoritativa: true, semPlanoB: true, novosComInsert: true, comFallbackAppState: true, nuncaRemove: true },
    assetHistory:{ table: 'asset_history_entries', key: 'id', keyOf: idDe, toDb: historicoToDb,
                   cols: 'details,edited_at,edited_by,versions,deleted_at,delete_reason', fromDb: historicoFromDb,
                   autoritativa: true, semPlanoB: true, novosComInsert: true, comFallbackAppState: true, nuncaRemove: true },
    notifications:{ table: 'notificacoes', key: 'id', keyOf: idDe, toDb: notifToDb,
                   autoritativa: true, semPlanoB: true, novosComInsert: true, comFallbackAppState: true, removeSoStaff: true }
  };
  var PROMOTED_KEYS = Object.keys(PROMOTED);

  // Diff por chave: o que mudou/entrou (changed) e o que saiu (removed) entre
  // o baseline (visão anterior deste cliente) e o valor atual.
  function diffByKey(baseline, value, keyOf) {
    var B = {}; (Array.isArray(baseline) ? baseline : []).forEach(function (r) { var k = keyOf(r); if (k != null) B[k] = r; });
    var changed = [], curKeys = [];
    value.forEach(function (r) {
      var k = keyOf(r); if (k == null) return; curKeys.push(k);
      if (!(k in B) || JSON.stringify(r) !== JSON.stringify(B[k])) changed.push(r);
    });
    var removed = Object.keys(B).filter(function (k) { return curKeys.indexOf(k) < 0; });
    return { changed: changed, removed: removed };
  }

  // Grava a coleção promovida POR REGISTRO. Fail-safe: se algo falhar, cai no
  // app_state (a coleção inteira) — o dado nunca se perde; só aí reamplifica.
  async function savePromoted(col, value) {
    if (!Array.isArray(value)) return true;
    var cfg = PROMOTED[col];
    if (cfg.ausente) return true; // tabela ainda não existe no banco: só local
    try {
      if (cfg.prep) await cfg.prep();
      var d = diffByKey(VP._baseline[col], value, cfg.keyOf);
      if (d.changed.length) {
        var novos = d.changed, existentes = [];
        if (cfg.novosComInsert) {
          var jaSabidos = {}; (Array.isArray(VP._baseline[col]) ? VP._baseline[col] : []).forEach(function (r) { var k = cfg.keyOf(r); if (k != null) jaSabidos[k] = 1; });
          novos = d.changed.filter(function (r) { return !jaSabidos[cfg.keyOf(r)]; });
          existentes = d.changed.filter(function (r) { return jaSabidos[cfg.keyOf(r)]; });
        }
        if (cfg.novosComInsert && novos.length) {
          var ins = await db().from(cfg.table).insert(novos.map(cfg.toDb));
          if (ins && ins.error) throw ins.error;
        } else if (!cfg.novosComInsert) { existentes = d.changed; }
        if (existentes.length) {
          var up = await db().from(cfg.table).upsert(existentes.map(cfg.toDb), { onConflict: cfg.key });
          if (up && up.error) throw up.error;
        }
      }
      if (d.removed.length && cfg.nuncaRemove) {
        console.warn('[VP] ' + col + ': remoção local ignorada (a exclusão é lógica, via update):', d.removed.length);
      } else if (d.removed.length && cfg.removeSoStaff && VP.session && VP.session.role === 'user') {
        // sem permissão de DELETE: a limpeza do colaborador vale só localmente (e por usuário, nas leituras)
      } else if (d.removed.length) {
        var del = await db().from(cfg.table).delete().in(cfg.key, d.removed);
        if (del && del.error) throw del.error;
      }
      VP._baseline[col] = value;
      VP._saveErr = false; VP.updateSync();
      return true;
    } catch (e) {
      VP._saveErr = true; VP.updateSync();
      if (ehErroDePermissao(e)) {
        // Sem permissão (RLS): não grava a coleção inteira no app_state como plano B.
        console.warn('[VP] savePromoted ' + col + ' recusado pelo banco (permissão):', e && e.message);
        return false;
      }
      if (cfg.semPlanoB) { console.warn('[VP] savePromoted ' + col + ' falhou (sem plano B no app_state):', e && e.message); return false; }
      console.warn('[VP] savePromoted ' + col + ' falhou; fallback app_state:', e && e.message);
      try {
        var fb = await db().from('app_state').upsert({ collection: col, data: value, updated_at: new Date().toISOString(), updated_by: (VP.user && VP.user.id) || null }, { onConflict: 'collection' });
        if (fb && fb.error) throw fb.error;
        VP._baseline[col] = value;
      } catch (e2) { console.warn('[VP] plano B (app_state) de ' + col + ' também falhou:', e2 && e2.message); }
      return false;
    }
  }

  // ---- Checklists: lista com id + merge por campo (SYNC-Q10 / ISSUE-022) ----
  // No app, os checklists continuam como objeto { ano: { semestre: [ ... ] } } (é o que a tela usa).
  // Para sincronizar, viram uma LISTA com id; assim duas pessoas dando ciência em navegadores
  // diferentes não apagam a ciência uma da outra. O formato guardado no servidor é respeitado:
  // se ainda for o objeto antigo, a gravação continua nele (nenhum dado é convertido à força).
  function clAchatar(valor) {
    if (Array.isArray(valor)) return valor;
    if (valor == null) return [];
    if (typeof valor !== 'object') return null;
    var out = [];
    var ok = Object.keys(valor).every(function (ano) {
      var porSem = valor[ano];
      if (!porSem || typeof porSem !== 'object' || Array.isArray(porSem)) return false;
      return Object.keys(porSem).every(function (sem) {
        if (!Array.isArray(porSem[sem])) return false;
        porSem[sem].forEach(function (item) {
          var c = {}; Object.keys(item || {}).forEach(function (k) { c[k] = item[k]; });
          c.ano = String(ano); c.semestre = c.semestre != null ? c.semestre : String(sem);
          out.push(c);
        });
        return true;
      });
    });
    return ok ? out : null;
  }
  function clAgrupar(lista) {
    var o = {};
    lista.forEach(function (item) {
      var c = {}; Object.keys(item).forEach(function (k) { if (k !== 'ano') c[k] = item[k]; });
      var ano = String(item.ano != null ? item.ano : (item.data ? String(item.data).slice(0, 4) : ''));
      var sem = String(item.semestre != null ? item.semestre : '1');
      if (!o[ano]) o[ano] = { '1': [], '2': [] };
      if (!o[ano][sem]) o[ano][sem] = [];
      o[ano][sem].push(c);
    });
    return o;
  }
  function clMesclarCampos(base, local, servidor) {
    var out = {}; Object.keys(servidor).forEach(function (k) { out[k] = servidor[k]; });
    Object.keys(local).forEach(function (k) { if (!base || JSON.stringify(local[k]) !== JSON.stringify(base[k])) out[k] = local[k]; });
    if (base) Object.keys(base).forEach(function (k) { if (!(k in local)) delete out[k]; });
    return out;
  }
  // 3 vias por checklist (id) e, dentro do mesmo checklist, por CAMPO (ciência de um não apaga a de outro).
  function clMesclar(base, local, servidor) {
    function mapa(arr) { var m = {}; for (var i = 0; i < arr.length; i++) { var id = arr[i] && arr[i].id; if (id == null || id === '') return null; m[id] = arr[i]; } return m; }
    var L = mapa(local), B = mapa(base), S = mapa(servidor);
    if (!L || !B || !S) return null; // registro sem id: não dá para mesclar com segurança
    var out = {}; Object.keys(S).forEach(function (k) { out[k] = S[k]; });
    Object.keys(L).forEach(function (k) {
      if (!(k in B)) out[k] = (k in S) ? clMesclarCampos(null, L[k], S[k]) : L[k];
      else if (JSON.stringify(L[k]) !== JSON.stringify(B[k])) out[k] = (k in S) ? clMesclarCampos(B[k], L[k], S[k]) : L[k];
    });
    Object.keys(B).forEach(function (k) { if (!(k in L)) delete out[k]; });
    return Object.keys(out).map(function (k) { return out[k]; });
  }
  VP._clMesclar = clMesclar; VP._clAchatar = clAchatar; VP._clAgrupar = clAgrupar; // exposto p/ teste

  async function salvarChecklists(value) {
    var local = clAchatar(value);
    if (local === null) { console.warn('[VP] checklists locais em formato inesperado; nada foi gravado'); VP._saveErr = true; VP.updateSync(); return false; }
    var cur = null;
    try {
      var r = await db().from('app_state').select('data').eq('collection', 'checklists').maybeSingle();
      if (r && r.error) throw r.error;
      cur = r && r.data ? r.data.data : null;
    } catch (e) { console.warn('[VP] leitura de checklists antes de gravar falhou:', e && e.message); VP._saveErr = true; VP.updateSync(); return false; }
    var servidor = clAchatar(cur);
    if (servidor === null) { console.warn('[VP] checklists no servidor em formato inesperado; nada foi gravado'); VP._saveErr = true; VP.updateSync(); return false; }
    var formatoLista = cur == null || Array.isArray(cur);
    var base = Array.isArray(VP._baseline.checklists) ? VP._baseline.checklists : [];
    var mesclado = clMesclar(base, local, servidor);
    if (mesclado === null) mesclado = local; // sem id em algum registro: comportamento antigo
    var dados = formatoLista ? mesclado : clAgrupar(mesclado);
    try {
      var w = await db().from('app_state').upsert({ collection: 'checklists', data: dados, updated_at: new Date().toISOString(), updated_by: (VP.user && VP.user.id) || null }, { onConflict: 'collection' });
      if (w && w.error) throw w.error;
      VP._baseline.checklists = local;
      VP._saveErr = false; VP.updateSync();
      return true;
    } catch (e) { console.warn('[VP] save checklists falhou:', e && e.message); VP._saveErr = true; VP.updateSync(); return false; }
  }

  // Espelha a política de escrita do app_state no banco (migration 20261130000200).
  var SOMENTE_STAFF = { assets:1, allocations:1, employees:1, departamentos:1, cargos:1, tiposAtivo:1, termoTemplates:1,
                        termos:1, uidsLiberados:1, sequenciaAtivos:1, supplies:1, articles:1, assetHistory:1, ticketsTrash:1 };

  async function salvarAgora(storageKey, value) {
    if (!VP.enabled || !VP.ready) return;
    var col = KEY_TO_COL[storageKey];
    if (!col) return; // sessao/tema/desconhecida → só local
    if (col === 'employees') return; // colaboradores vêm do public.profiles (portal vpsistema.com)
    // Colaborador (não-staff) não grava estas coleções: a RLS do banco (Lote 8) recusaria e o selo
    // de sincronização acusaria erro sem motivo. Elas são mantidas por admin/técnico.
    if (SOMENTE_STAFF[col] && VP.session && VP.session.role === 'user') return true;

    // Promovidas (issue #4): gravação por registro nas tabelas tipadas.
    if (PROMOTED[col] && !(PROMOTED[col].comFallbackAppState && PROMOTED[col].ausente)) { return await savePromoted(col, value); }
    if (col === 'checklists') { return await salvarChecklists(value); }

    // Não-promovidas — merge por registro (issue #2): relê a cópia do servidor
    // e aplica só as mudanças deste cliente. Fail-safe: cai na gravação direta.
    var toWrite = value;
    try {
      var idOf = idResolver(col);
      if (idOf && Array.isArray(value)) {
        var cur = null, leituraOk = true;
        try {
          var r = await db().from('app_state').select('data').eq('collection', col).maybeSingle();
          if (r && r.error) throw r.error;
          cur = r && r.data ? r.data.data : null;
        } catch (e) { leituraOk = false; console.warn('[VP] leitura de app_state antes de gravar falhou:', col, e && e.message); }
        // Sem a cópia do servidor não dá para mesclar: gravar a cópia local por cima apagaria o que outros salvaram.
        if (!leituraOk) { VP._saveErr = true; VP.updateSync(); return false; }
        toWrite = vpMerge(VP._baseline[col], value, cur, idOf);
      }
    } catch (e) { toWrite = value; }

    try {
      var w = await db().from('app_state').upsert({
        collection: col,
        data: toWrite,
        updated_at: new Date().toISOString(),
        updated_by: (VP.user && VP.user.id) || null
      }, { onConflict: 'collection' });
      if (w && w.error) throw w.error;
      VP._baseline[col] = value; // baseline = visão deste cliente (não o merge)
      VP._saveErr = false; VP.updateSync();
      return true;
    } catch (e) { console.warn('[VP] save app_state falhou:', col, e && e.message); VP._saveErr = true; VP.updateSync(); return false; }
  }

  // Fila por coleção (SYNC-Q8, ISSUE-004): duas gravações da MESMA coleção nunca correm ao
  // mesmo tempo (cada uma relê o servidor e mescla; em paralelo, uma sobrescrevia a outra).
  // Coleções diferentes continuam em paralelo. Cada gravação leva a coleção INTEIRA, então,
  // se várias chegarem enquanto uma está em andamento, só a mais recente precisa ser gravada;
  // quem pediu as anteriores recebe o resultado dessa última.
  var _fila = {}; // coleção -> { rodando: bool, proximo: { storageKey, value, esperando: [] } | null }
  async function drenarFila(f) {
    if (f.rodando) return;
    f.rodando = true;
    try {
      while (f.proximo) {
        var job = f.proximo; f.proximo = null;
        var r = false;
        try { r = await salvarAgora(job.storageKey, job.value); } catch (e) { r = false; }
        job.esperando.forEach(function (resolver) { resolver(r); });
      }
    } finally { f.rodando = false; }
  }
  VP.save = function (storageKey, value) {
    var col = KEY_TO_COL[storageKey];
    if (!col) return salvarAgora(storageKey, value); // só local: não precisa de fila
    var f = _fila[col] || (_fila[col] = { rodando: false, proximo: null });
    return new Promise(function (resolver) {
      if (f.proximo) { f.proximo.storageKey = storageKey; f.proximo.value = value; f.proximo.esperando.push(resolver); }
      else f.proximo = { storageKey: storageKey, value: value, esperando: [resolver] };
      drenarFila(f);
    });
  };

  // Envolve getData/saveData do app (definidos no script inline) para
  // escrever também no Supabase. Chamado pelo glue depois que o app carrega.
  // Gravações remotas em andamento; whenSaved() resolve quando todas terminam
  // (falhas ficam em VP._saveErr — VP.save não lança).
  VP._pending = [];
  // Resolve com um array: false = aquela gravação foi recusada ou falhou.
  VP.whenSaved = function () {
    var lote = VP._pending.splice(0);
    return Promise.all(lote);
  };

  VP.wrapDataLayer = function () {
    if (typeof window.saveData === 'function' && !window.saveData.__vpWrapped) {
      var _save = window.saveData;
      window.saveData = function (key, data) {
        _save(key, data);            // mantém o localStorage (cache síncrono)
        try { VP._pending.push(Promise.resolve(VP.save(key, data)).catch(function () {})); } catch (e) {} // write-through async
      };
      window.saveData.__vpWrapped = true;
    }
  };
})();
