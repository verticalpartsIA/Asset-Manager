# Gera o bloco SQL do teste de comportamento da spec 007 (Entrega A) para rodar num banco REAL, com rollback garantido.
# O bloco e UM unico comando (DO) que termina com um erro proposital: o banco desfaz tudo e o resultado (uma linha por
# verificacao, "ok" ou "FALHA") volta na mensagem do erro. Usa perfis REAIS ja existentes (nao cria perfis, porque a tabela
# de perfis dispara sincronizacao com outros sistemas). Precisa de: 1 Administrador e 2 pessoas sem nivel Administrador nem
# Tecnico (Colaborador ou Lider). Nao ha perfil Tecnico a testar sem criar perfil: o Tecnico e coberto por spec-007-rls.test.sql.
import sys
if len(sys.argv) != 4:
    sys.exit('uso: python3 gen-spec-007-prod-rollback.py <id_administrador> <id_colaborador_1> <id_colaborador_2>')
ADM, C1, C2 = sys.argv[1:4]
L=[]
def add(s): L.append(s)
def q(s): return "'" + s.replace("'", "''") + "'"
def chk(name, cond, det="''"):
    add(f"  res := res || jsonb_build_object('t', {q(name)}, 'ok', coalesce(({cond}), false), 'd', ({det})::text);")
def err(name, stmt, codes):
    arr=",".join(q(c) for c in codes)
    add(f"""  begin
    {stmt};
    res := res || jsonb_build_object('t', {q(name)}, 'ok', false, 'd', 'nao deu erro');
  exception when others then
    res := res || jsonb_build_object('t', {q(name)}, 'ok', sqlstate = any(array[{arr}]), 'd', sqlstate);
  end;""")
def rows(name, stmt, n):
    add(f"  {stmt};\n  get diagnostics n = row_count;\n  res := res || jsonb_build_object('t', {q(name)}, 'ok', n = {n}, 'd', 'linhas ' || n);")
def user(uid):
    add(f"  execute 'set local role authenticated'; perform set_config('request.jwt.claim.sub', {q(uid)}, true);")
def owner():
    add("  execute 'reset role'; perform set_config('request.jwt.claim.sub', '', true);")
def anon():
    add("  execute 'set local role anon'; perform set_config('request.jwt.claim.sub', '', true);")

add("do $teste$")
add(f"declare\n  adm uuid := {q(ADM)};\n  c1 uuid := {q(C1)};\n  c2 uuid := {q(C2)};\n  aud_antes int;\n  exc_antes int;\n  n int;\n  resumo text;\n  res jsonb := '[]'::jsonb;")
add("begin")
add("  select count(*) into aud_antes from asset_manager.acesso_auditoria; select count(*) into exc_antes from asset_manager.acesso_excecoes;")
# catalogo (como dono)
chk("catalogo tem 25 acoes", "(select count(*) from asset_manager.acesso_acoes) = 25")
chk("padrao do tecnico: 23 acoes", "(select count(*) from asset_manager.acesso_acoes where padrao_tecnico) = 23")
chk("padrao do usuario: 6 acoes", "(select count(*) from asset_manager.acesso_acoes where padrao_usuario) = 6")
chk("os dois alvos NAO sao administradores", "asset_manager.perfil_de_nivel((select level from public.profiles where id = c1)) = 'usuario' and asset_manager.perfil_de_nivel((select level from public.profiles where id = c2)) = 'usuario'")
# administrador
user(ADM)
chk("admin: perfil_base = admin e pode tudo", "asset_manager.perfil_base() = 'admin' and asset_manager.pode('termos.gerar') and asset_manager.pode('log.visualizar') and asset_manager.pode('ativos.descartar')")
chk("admin: minhas_permissoes tem 25", "cardinality(asset_manager.minhas_permissoes()) = 25")
chk("admin lista as pessoas do portal", "(select count(*) from asset_manager.acesso_listar_pessoas()) >= 3")
err("admin NAO edita o proprio acesso", "perform asset_manager.acesso_definir(adm, '{}')", ["42501"])
err("alvo inexistente e recusado", "perform asset_manager.acesso_definir('00000000-0000-0000-0000-0000000000ff', '{}')", ["22023"])
err("chave inexistente e recusada", "perform asset_manager.acesso_definir(c1, array['nao.existe'])", ["22023"])
err("retirar acao que o usuario nao tem e recusado", "perform asset_manager.acesso_definir(c1, array['estoque.editar'])", ["22023"])
add("  perform asset_manager.acesso_definir(c1, array['checklists.executar']);")
chk("retirada grava a excecao do alvo", "(select array_agg(acao) from asset_manager.acesso_excecoes where user_id = c1) = array['checklists.executar']")
chk("retirada grava 1 linha de auditoria com autor, alvo, antes e depois", "(select count(*) from asset_manager.acesso_auditoria) = aud_antes + 1 and exists (select 1 from asset_manager.acesso_auditoria where autor_id = adm and alvo_id = c1 and antes = '[]'::jsonb and depois = '[\"checklists.executar\"]'::jsonb)")
add("  perform asset_manager.acesso_definir(c1, array['checklists.executar']);")
chk("repetir a mesma retirada nao grava auditoria", "(select count(*) from asset_manager.acesso_auditoria) = aud_antes + 1")
err("admin NAO grava excecao direto", "insert into asset_manager.acesso_excecoes(user_id, acao, alterado_por) values (c2, 'ativos.visualizar', adm)", ["42501"])
err("admin NAO grava auditoria direto", "insert into asset_manager.acesso_auditoria(autor_id, alvo_id, antes, depois) values (adm, c1, '[]', '[]')", ["42501"])
err("admin NAO apaga auditoria", "delete from asset_manager.acesso_auditoria; get diagnostics n = row_count; if n = 0 then raise exception 'zero-linhas' using errcode = '42501'; end if", ["42501"])
chk("admin le a auditoria", "(select count(*) from asset_manager.acesso_auditoria) >= aud_antes + 1")
owner()
err("dono NAO altera auditoria (gatilho)", "update asset_manager.acesso_auditoria set depois = '[]'", ["42501"])
# colaborador 1 (com retirada)
user(C1)
chk("c1: perfil_base = usuario", "asset_manager.perfil_base() = 'usuario'")
chk("c1: checklists.executar retirado = false; ativos.visualizar = true", "not asset_manager.pode('checklists.executar') and asset_manager.pode('ativos.visualizar')")
chk("c1: minhas_permissoes = 5", "cardinality(asset_manager.minhas_permissoes()) = 5", "cardinality(asset_manager.minhas_permissoes())")
err("c1 NAO lista pessoas", "perform * from asset_manager.acesso_listar_pessoas()", ["42501"])
err("c1 NAO altera acessos", "perform asset_manager.acesso_definir(c2, '{}')", ["42501"])
chk("c1 ve so a propria excecao", "(select count(*) from asset_manager.acesso_excecoes) = 1")
chk("c1 NAO le a auditoria", "(select count(*) from asset_manager.acesso_auditoria) = 0")
owner()
# colaborador 2 (sem retirada)
user(C2)
chk("c2: sem excecao, tem as 6 acoes do padrao", "cardinality(asset_manager.minhas_permissoes()) = 6", "cardinality(asset_manager.minhas_permissoes())")
chk("c2 NAO ve a excecao do c1", "(select count(*) from asset_manager.acesso_excecoes) = 0")
owner()
anon()
err("anon NAO executa pode()", "perform asset_manager.pode('ativos.visualizar')", ["42501"])
err("anon NAO executa acesso_definir()", "perform asset_manager.acesso_definir(c1, '{}')", ["42501"])
owner()
user(ADM)
add("  perform asset_manager.acesso_definir(c1, '{}');")
chk("limpar retiradas devolve o padrao (sem excecoes novas)", "(select count(*) from asset_manager.acesso_excecoes) = exc_antes")
owner()

add("  select string_agg(case when (e->>'ok')::boolean then 'ok     ' else 'FALHA  ' end || (e->>'t') || ' [' || coalesce(e->>'d','') || ']', E'\\n' order by ord), count(*) filter (where not (e->>'ok')::boolean) into resumo, n from jsonb_array_elements(res) with ordinality as x(e, ord);")
add("  raise exception E'RESULTADO_DO_TESTE falhas=% total=%\\n%', n, jsonb_array_length(res), resumo;")
add("end;")
add("$teste$;")
print("\n".join(L))
