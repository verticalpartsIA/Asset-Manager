import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';

// Carrega public/vp-integration.js num contexto isolado, com um cliente Supabase
// falso. `respostas(tabela, operacao)` decide o que cada chamada devolve:
// { data, error } como o supabase-js v2 (que NÃO lança exceção em erro do banco).
const CODIGO = fs.readFileSync(new URL('../../public/vp-integration.js', import.meta.url), 'utf8');

function criarAmbiente(respostas) {
  const chamadas = [];
  function cadeia(tabela) {
    const estado = { tabela: tabela, op: 'select', args: null };
    const c = {};
    ['select', 'eq', 'in', 'range', 'maybeSingle', 'single', 'order', 'limit'].forEach(function (m) {
      c[m] = function () { if (m === 'select' && estado.op === 'select') estado.args = arguments; return c; };
    });
    c.upsert = function (payload) { estado.op = 'upsert'; estado.args = payload; return c; };
    c.insert = function (payload) { estado.op = 'insert'; estado.args = payload; return c; };
    c.update = function (payload) { estado.op = 'update'; estado.args = payload; return c; };
    c.delete = function () { estado.op = 'delete'; return c; };
    c.then = function (ok, ko) {
      chamadas.push({ tabela: estado.tabela, op: estado.op, args: estado.args });
      let r;
      try { r = respostas(estado.tabela, estado.op, estado.args) || { data: null, error: null }; } catch (e) { return Promise.reject(e).then(ok, ko); }
      return Promise.resolve(r).then(ok, ko);
    };
    return c;
  }
  const cliente = {
    auth: {
      getSession: async function () { return { data: { session: { access_token: 't' } } }; },
      getUser: async function () { return { data: { user: { id: 'u1', email: 'a@b.c' } } }; },
      setSession: async function () { return {}; },
      signOut: async function () { chamadas.push({ tabela: 'auth', op: 'signOut' }); return {}; },
      stopAutoRefresh: async function () { chamadas.push({ tabela: 'auth', op: 'stopAutoRefresh' }); }
    },
    from: function (t) { return cadeia(t); },
    schema: function () { return { from: function (t) { return cadeia(t); } }; }
  };
  const elementos = [];
  const documento = {
    getElementById: function () { return null; },
    createElement: function () { const e = { style: {}, setAttribute: function () {}, innerHTML: '' }; elementos.push(e); return e; },
    body: { appendChild: function () {} },
    documentElement: { appendChild: function () {} },
    title: ''
  };
  const armazenamento = {};
  const sandbox = {
    window: { supabase: { createClient: function () { return cliente; } } },
    document: documento,
    location: { search: '', hash: '', hostname: 'localhost', href: 'http://localhost/', pathname: '/' },
    history: { replaceState: function () {} },
    localStorage: {
      get length() { return Object.keys(armazenamento).length; },
      key: function (i) { return Object.keys(armazenamento)[i] || null; },
      getItem: function (k) { return Object.prototype.hasOwnProperty.call(armazenamento, k) ? armazenamento[k] : null; },
      setItem: function (k, v) { armazenamento[k] = String(v); },
      removeItem: function (k) { delete armazenamento[k]; }
    },
    console: { warn: function () {}, log: function () {}, error: function () {} },
    URL: URL, URLSearchParams: URLSearchParams, setTimeout: setTimeout, clearTimeout: clearTimeout
  };
  vm.createContext(sandbox);
  vm.runInContext(CODIGO, sandbox);
  return { VP: sandbox.window.VP, chamadas: chamadas, armazenamento: armazenamento };
}

async function iniciar(respostas) {
  const base = function (t, op, args) {
    if (t === 'profiles') {
      // select('*') = perfil do usuário logado (.single()); select('id,...') = lista paginada do portal
      if (args && args[0] === '*') return { data: { id: 'u1', level: 'Administrador', name: 'Admin', department: 'TI', is_active: true }, error: null };
      return { data: [], error: null };
    }
    return respostas(t, op, args);
  };
  const amb = criarAmbiente(base);
  const ok = await amb.VP.bootExistingSession();
  assert.equal(ok, true);
  amb.VP.ready = true;
  amb.chamadas.length = 0;
  return amb;
}

const TICKETS = [{ id: 'TK-001', subject: 'x' }];

test('save (app_state): erro ao ler a cópia do servidor aborta e NÃO sobrescreve', async () => {
  const amb = await iniciar(function (t, op) {
    if (t === 'app_state' && op === 'select') return { data: null, error: { message: 'timeout', code: '57014' } };
    return { data: null, error: null };
  });
  const r = await amb.VP.save('am_tickets', TICKETS);
  assert.equal(r, false);
  assert.equal(amb.VP._saveErr, true);
  assert.equal(amb.chamadas.some(function (c) { return c.op === 'upsert'; }), false);
});

test('save (app_state): erro no upsert vira falha (antes aparecia "Sincronizado")', async () => {
  const amb = await iniciar(function (t, op) {
    if (t === 'app_state' && op === 'select') return { data: { data: [] }, error: null };
    if (t === 'app_state' && op === 'upsert') return { data: null, error: { message: 'new row violates row-level security policy', code: '42501' } };
    return { data: null, error: null };
  });
  const r = await amb.VP.save('am_tickets', TICKETS);
  assert.equal(r, false);
  assert.equal(amb.VP._saveErr, true);
});

test('save (app_state): sucesso devolve true e limpa o erro', async () => {
  const amb = await iniciar(function (t, op) {
    if (t === 'app_state' && op === 'select') return { data: { data: [] }, error: null };
    return { data: null, error: null };
  });
  amb.VP._saveErr = true;
  const r = await amb.VP.save('am_tickets', TICKETS);
  assert.equal(r, true);
  assert.equal(amb.VP._saveErr, false);
});

test('savePromoted: recusa por permissão NÃO grava a coleção inteira no app_state', async () => {
  const amb = await iniciar(function (t, op) {
    if (t === 'assets' && op === 'upsert') return { data: null, error: { message: 'permission denied for table assets', code: '42501' } };
    return { data: [], error: null };
  });
  const r = await amb.VP.save('am_assets', [{ uid: 'VP-NB-2026-001', type: 'NB', status: 'available' }]);
  assert.equal(r, false);
  assert.equal(amb.VP._saveErr, true);
  assert.equal(amb.chamadas.some(function (c) { return c.tabela === 'app_state' && c.op === 'upsert'; }), false);
});

test('savePromoted: outro erro do banco usa o plano B (app_state) e continua marcando falha', async () => {
  const amb = await iniciar(function (t, op) {
    if (t === 'assets' && op === 'upsert') return { data: null, error: { message: 'connection reset', code: '08006' } };
    return { data: [], error: null };
  });
  const r = await amb.VP.save('am_assets', [{ uid: 'VP-NB-2026-001', type: 'NB', status: 'available' }]);
  assert.equal(r, false);
  assert.equal(amb.VP._saveErr, true);
  assert.equal(amb.chamadas.some(function (c) { return c.tabela === 'app_state' && c.op === 'upsert'; }), true);
});

test('whenSaved devolve o resultado de cada gravação', async () => {
  const amb = await iniciar(function (t, op) {
    if (t === 'app_state' && op === 'select') return { data: { data: [] }, error: null };
    if (t === 'app_state' && op === 'upsert') return { data: null, error: null };
    return { data: [], error: null };
  });
  amb.VP._pending.push(amb.VP.save('am_tickets', TICKETS));
  amb.VP._pending.push(Promise.resolve(false));
  const res = await amb.VP.whenSaved();
  assert.deepEqual(Array.from(res), [true, false]);
});

test('loadAll: erro ao ler app_state marca falha de carga e o selo deixa de ser "sincronizado"', async () => {
  const amb = await iniciar(function (t, op) {
    if (t === 'app_state') return { data: null, error: { message: 'boom', code: 'XX000' } };
    return { data: [], error: null };
  });
  await amb.VP.loadAll();
  assert.equal(amb.VP._loadErr, true);
});

test('loadAll: leitura normal não marca falha', async () => {
  const amb = await iniciar(function (t) {
    if (t === 'app_state') return { data: [{ collection: 'supplies', data: [] }], error: null };
    return { data: [], error: null };
  });
  await amb.VP.loadAll();
  assert.equal(amb.VP._loadErr, false);
});

test('loadAll: erro ao ler a tabela tipada marca falha de carga', async () => {
  const amb = await iniciar(function (t) {
    if (t === 'app_state') return { data: [], error: null };
    if (t === 'assets') return { data: null, error: { message: 'boom', code: 'XX000' } };
    return { data: [], error: null };
  });
  await amb.VP.loadAll();
  assert.equal(amb.VP._loadErr, true);
});

test('signOut (AUTH-Q8): NÃO chama auth.signOut em nenhum escopo e apaga só a sessão local', async () => {
  const amb = await iniciar(function () { return { data: [], error: null }; });
  amb.armazenamento['sb-ubdkoqxfwcraftesgmbw-auth-token'] = '{"access_token":"x"}';
  amb.armazenamento['sb-ubdkoqxfwcraftesgmbw-auth-token-code-verifier'] = 'y';
  amb.armazenamento['am_assets'] = '[]';
  await amb.VP.signOut();
  assert.equal(amb.chamadas.some(function (c) { return c.tabela === 'auth' && c.op === 'signOut'; }), false);
  assert.equal(amb.armazenamento['sb-ubdkoqxfwcraftesgmbw-auth-token'], undefined);
  assert.equal(amb.armazenamento['sb-ubdkoqxfwcraftesgmbw-auth-token-code-verifier'], undefined);
  assert.equal(amb.armazenamento['am_assets'], '[]');
  assert.equal(amb.VP.authed, false);
  assert.equal(amb.VP.session, null);
});

test('contas locais (am_usuarios) não são mais sincronizadas', async () => {
  const amb = await iniciar(function () { return { data: [], error: null }; });
  const r = await amb.VP.save('am_usuarios', [{ username: 'x', password: 'y' }]);
  assert.equal(r, undefined);
  assert.equal(amb.chamadas.length, 0);
});

// ---- Fila por coleção (SYNC-Q8 / ISSUE-004) ----
function comporta() {
  // controla quando cada upsert do app_state termina
  const portas = [];
  let servidor = [];
  let emAndamento = 0, maxSimultaneas = 0;
  const respostas = function (t, op, args) {
    if (t === 'app_state' && op === 'select') return { data: { data: servidor }, error: null };
    if (t === 'app_state' && op === 'upsert') {
      emAndamento++; maxSimultaneas = Math.max(maxSimultaneas, emAndamento);
      return new Promise(function (ok) { portas.push(function () { emAndamento--; servidor = args.data; ok({ data: null, error: null }); }); });
    }
    return { data: null, error: null };
  };
  return { portas, respostas, max: function () { return maxSimultaneas; } };
}
const tick = function () { return new Promise(function (r) { setTimeout(r, 5); }); };

test('fila: duas gravações da mesma coleção nunca correm em paralelo', async () => {
  const c = comporta();
  const amb = await iniciar(c.respostas);
  const p1 = amb.VP.save('am_tickets', [{ id: 'TK-001' }]);
  await tick();
  const p2 = amb.VP.save('am_tickets', [{ id: 'TK-001' }, { id: 'TK-002' }]);
  await tick();
  assert.equal(c.portas.length, 1, 'a segunda só começa depois da primeira');
  c.portas[0]();
  await tick();
  assert.equal(c.portas.length, 2);
  c.portas[1]();
  assert.deepEqual(await Promise.all([p1, p2]), [true, true]);
  assert.equal(c.max(), 1);
});

test('fila: gravações que chegam durante uma em andamento são unificadas na mais recente', async () => {
  const c = comporta();
  const amb = await iniciar(c.respostas);
  const p1 = amb.VP.save('am_tickets', [{ id: 'A' }]);
  await tick();
  const p2 = amb.VP.save('am_tickets', [{ id: 'A' }, { id: 'B' }]);
  const p3 = amb.VP.save('am_tickets', [{ id: 'A' }, { id: 'B' }, { id: 'C' }]);
  await tick();
  c.portas[0]();
  await tick();
  assert.equal(c.portas.length, 2, 'só duas idas ao banco, não três');
  const ultimo = amb.chamadas.filter(function (x) { return x.op === 'upsert'; }).pop();
  assert.equal(ultimo.args.data.length, 3, 'a última grava a versão mais recente');
  c.portas[1]();
  assert.deepEqual(await Promise.all([p1, p2, p3]), [true, true, true]);
});

test('fila: coleções diferentes continuam em paralelo', async () => {
  const c = comporta();
  const amb = await iniciar(c.respostas);
  const pa = amb.VP.save('am_tickets', [{ id: 'TK-1' }]);
  const pb = amb.VP.save('am_asset_history', [{ id: 'H1' }]);
  await tick();
  assert.equal(c.portas.length, 2);
  assert.equal(c.max(), 2);
  c.portas.forEach(function (f) { f(); });
  await Promise.all([pa, pb]);
});

test('fila: uma gravação que falha não trava as seguintes', async () => {
  let n = 0;
  const amb = await iniciar(function (t, op) {
    if (t === 'app_state' && op === 'select') return { data: { data: [] }, error: null };
    if (t === 'app_state' && op === 'upsert') { n++; return n === 1 ? { data: null, error: { message: 'x', code: '500' } } : { data: null, error: null }; }
    return { data: null, error: null };
  });
  const r1 = await amb.VP.save('am_tickets', [{ id: 'A' }]);
  const r2 = await amb.VP.save('am_tickets', [{ id: 'A' }]);
  assert.equal(r1, false);
  assert.equal(r2, true);
});

// ---- Checklists: lista com id + merge por campo (SYNC-Q10 / ISSUE-022) ----
const chk = (extra) => Object.assign({ id: 'CHK-1', colaborador: 'Ana', setor: 'TI', data: '2026-06-10', semestre: '1', cienteColab: false, cienteQualidade: false, cienteTI: false, cienteColabEm: null, cienteQualidadeEm: null, cienteTIEm: null }, extra || {});
const comoObjeto = (lista) => ({ '2026': { '1': lista, '2': [] } });

function servidorChecklists(dadoInicial) {
  let dado = dadoInicial;
  const escritas = [];
  return {
    escritas,
    respostas: function (t, op, args) {
      if (t === 'app_state' && op === 'select') return { data: dado == null ? null : { data: dado }, error: null };
      if (t === 'app_state' && op === 'upsert') { dado = args.data; escritas.push(args.data); return { data: null, error: null }; }
      return { data: null, error: null };
    },
    atual: function () { return dado; }
  };
}

test('checklists: a ciência de outra pessoa não é apagada (cenário da ISSUE-022), formato antigo do servidor', async () => {
  // base de todos: C1 sem ciências. Servidor: Fernanda já deu ciência. Giovanna (cópia antiga) dá a dela.
  const srv = servidorChecklists(comoObjeto([chk({ cienteQualidade: true, cienteQualidadeEm: '2026-11-29T10:00:00Z' })]));
  const amb = await iniciar(srv.respostas);
  amb.VP._baseline.checklists = [Object.assign(chk(), { ano: '2026' })];
  const r = await amb.VP.save('am_checklists', comoObjeto([chk({ cienteTI: true, cienteTIEm: '2026-11-29T11:00:00Z' })]));
  assert.equal(r, true);
  const gravado = srv.atual();
  assert.ok(!Array.isArray(gravado), 'o servidor continua no formato antigo (nenhum dado é convertido à força)');
  const item = gravado['2026']['1'][0];
  assert.equal(item.cienteQualidade, true, 'ciência da Fernanda preservada');
  assert.equal(item.cienteTI, true, 'ciência da Giovanna gravada');
  assert.equal(item.ano, undefined, 'o campo auxiliar ano não vaza para o formato antigo');
});

test('checklists: checklist novo criado por outra pessoa não some quando alguém grava com cópia antiga', async () => {
  const srv = servidorChecklists(comoObjeto([chk(), chk({ id: 'CHK-2', colaborador: 'Bruno' })]));
  const amb = await iniciar(srv.respostas);
  amb.VP._baseline.checklists = [Object.assign(chk(), { ano: '2026' })];
  await amb.VP.save('am_checklists', comoObjeto([chk({ cienteColab: true })]));
  const ids = Array.from(srv.atual()['2026']['1'].map((c) => c.id).sort());
  assert.deepEqual(ids, ['CHK-1', 'CHK-2']);
});

test('checklists: exclusão feita aqui é aplicada, e o que outros criaram permanece', async () => {
  const srv = servidorChecklists(comoObjeto([chk(), chk({ id: 'CHK-2' }), chk({ id: 'CHK-3' })]));
  const amb = await iniciar(srv.respostas);
  amb.VP._baseline.checklists = [chk(), chk({ id: 'CHK-2' })].map((c) => Object.assign(c, { ano: '2026' }));
  await amb.VP.save('am_checklists', comoObjeto([chk()])); // este cliente apagou o CHK-2
  const ids = Array.from(srv.atual()['2026']['1'].map((c) => c.id).sort());
  assert.deepEqual(ids, ['CHK-1', 'CHK-3']);
});

test('checklists: servidor já em lista continua em lista (com ano em cada item)', async () => {
  const srv = servidorChecklists([Object.assign(chk(), { ano: '2026' })]);
  const amb = await iniciar(srv.respostas);
  amb.VP._baseline.checklists = [Object.assign(chk(), { ano: '2026' })];
  await amb.VP.save('am_checklists', comoObjeto([chk({ cienteColab: true })]));
  assert.ok(Array.isArray(srv.atual()));
  assert.equal(srv.atual()[0].cienteColab, true);
  assert.equal(srv.atual()[0].ano, '2026');
});

test('checklists: servidor sem a coleção recebe uma lista', async () => {
  const srv = servidorChecklists(null);
  const amb = await iniciar(srv.respostas);
  await amb.VP.save('am_checklists', comoObjeto([chk()]));
  assert.ok(Array.isArray(srv.atual()));
  assert.equal(srv.atual().length, 1);
});

test('checklists: erro ao ler o servidor aborta e não sobrescreve', async () => {
  const amb = await iniciar(function (t, op) {
    if (t === 'app_state' && op === 'select') return { data: null, error: { message: 'timeout', code: '57014' } };
    return { data: null, error: null };
  });
  const r = await amb.VP.save('am_checklists', comoObjeto([chk()]));
  assert.equal(r, false);
  assert.equal(amb.chamadas.some((c) => c.op === 'upsert'), false);
});

test('checklists: formato inesperado no servidor não é sobrescrito', async () => {
  const srv = servidorChecklists('lixo');
  const amb = await iniciar(srv.respostas);
  const r = await amb.VP.save('am_checklists', comoObjeto([chk()]));
  assert.equal(r, false);
  assert.equal(srv.escritas.length, 0);
});

test('checklists: loadAll converte lista do servidor para o objeto que a tela usa; objeto antigo passa direto', async () => {
  const lista = [Object.assign(chk(), { ano: '2026' }), Object.assign(chk({ id: 'CHK-9', semestre: '2', data: '2026-11-02' }), { ano: '2026' })];
  let amb = await iniciar(function (t, op) { return (t === 'app_state' && op === 'select') ? { data: [{ collection: 'checklists', data: lista }], error: null } : { data: null, error: null }; });
  await amb.VP.loadAll();
  let local = JSON.parse(amb.armazenamento['am_checklists']);
  assert.equal(local['2026']['1'][0].id, 'CHK-1');
  assert.equal(local['2026']['2'][0].id, 'CHK-9');
  assert.equal(local['2026']['1'][0].ano, undefined);
  assert.equal(amb.VP._baseline.checklists.length, 2);

  const antigo = comoObjeto([chk()]);
  amb = await iniciar(function (t, op) { return (t === 'app_state' && op === 'select') ? { data: [{ collection: 'checklists', data: antigo }], error: null } : { data: null, error: null }; });
  await amb.VP.loadAll();
  assert.deepEqual(JSON.parse(amb.armazenamento['am_checklists']), antigo);
  assert.equal(amb.VP._baseline.checklists[0].ano, '2026');
});

// ---- Lote 8: Colaborador não tenta gravar coleções só-staff ----
test('colaborador (user) não grava coleção só-staff nem acusa erro; checklists continuam gravando', async () => {
  const srv = servidorChecklists(null);
  const amb = await iniciar(srv.respostas);
  amb.VP.session = Object.assign({}, amb.VP.session, { role: 'user' });
  const r1 = await amb.VP.save('am_departamentos', ['TI']);
  assert.equal(r1, true);
  assert.notEqual(amb.VP._saveErr, true);
  assert.equal(amb.chamadas.some((c) => c.op === 'upsert' || c.op === 'insert'), false, 'nada foi enviado ao banco');
  const r2 = await amb.VP.save('am_checklists', { '2026': { '1': [{ id: 'CHK-1', semestre: '1', data: '2026-01-02' }], '2': [] } });
  assert.equal(r2, true);
  assert.equal(srv.escritas.length, 1);
});

test('admin continua gravando coleções só-staff', async () => {
  const srv = servidorChecklists(null);
  const amb = await iniciar(srv.respostas);
  const r = await amb.VP.save('am_departamentos', ['TI']);
  assert.equal(r, true);
  assert.equal(srv.escritas.length, 1);
});
