# Gera o bloco SQL do teste de comportamento da spec 006 para rodar num banco REAL, com rollback garantido.
# O bloco e UM unico comando (DO) que termina com um erro proposital: o banco desfaz tudo e o resultado (uma linha por
# verificacao, "ok" ou "FALHA") volta na mensagem do erro. Usa perfis REAIS ja existentes (nao cria perfis, porque a tabela
# de perfis dispara sincronizacao com outros sistemas). Precisa de: 1 Administrador, 1 Colaborador que seja dono de um
# termo assinado e 1 Colaborador sem termo. Atencao: com o papel do Administrador a escrita em termo assinado e recusada
# pelo gatilho (esperado). Nao ha perfil Tecnico a testar sem criar perfil: o Tecnico e coberto por spec-006-rls.test.sql.
# Resultado em producao em 2026-11-30/12-02: falhas=0 total=45 (ver supabase/README.md).
import sys
if len(sys.argv) != 4:
    sys.exit('uso: python3 gen-spec-006-prod-rollback.py <id_administrador> <id_colaborador_dono_de_termo_assinado> <id_colaborador_sem_termo>')
ADM, DONO, SEM = sys.argv[1:4]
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
add(f"declare\n  adm uuid := {q(ADM)};\n  dono uuid := {q(DONO)};\n  sem uuid := {q(SEM)};\n  termo_real text;\n  esperado int;\n  reais_antes int;\n  historico_antes int;\n  notif_antes int;\n  res jsonb := '[]'::jsonb;\n  n int;\n  r record;\n  resumo text;\nbegin")
add("  select id into termo_real from asset_manager.termos where colaborador_id = dono and status = 'assinado' order by id limit 1;")
add("  select count(*) into esperado from asset_manager.termos where colaborador_id = dono and deleted_at is null;")
add("  select count(*) into reais_antes from asset_manager.termos; select count(*) into historico_antes from asset_manager.asset_history_entries; select count(*) into notif_antes from asset_manager.notificacoes;")
add("  perform set_config('asset_manager.migracao', 'on', true);")
add("  insert into asset_manager.termos(id, colaborador_id, status, details) values ('TESTE-A', sem, 'rascunho', '{\"colaborador_documento\":\"529.982.247-25\",\"observacao\":\"a\"}'), ('TESTE-B', sem, 'enviado', '{\"colaborador_documento\":\"529.982.247-25\"}');")
add("  insert into asset_manager.termos(id, colaborador_id, status, details, deleted_at, retain_until) values ('TESTE-VENC', sem, 'rascunho', '{}', now() - interval '6 years', now() - interval '1 day');")
add("  perform set_config('asset_manager.migracao', 'off', true);")
add("  insert into asset_manager.termo_assinaturas(termo_id, token_hash, canal, status, expira_em, conteudo, assinante_nome, assinado_em) values ('TESTE-B', 'teste-hash-b-rollback', 'EMAIL', 'assinado', now() + interval '1 day', '{}'::jsonb, 'x', now());")
add("  insert into asset_manager.asset_history_entries(id, asset_uid, origem, termo_id, details) values ('H-TESTE-1', 'ZZ-TESTE', 'sistema', null, '{\"tipo_movimentacao\":\"DEVOLUCAO\",\"parecer\":\"p1\"}'), ('H-TESTE-2', 'ZZ-TESTE', 'sistema', termo_real, '{\"tipo_movimentacao\":\"DEVOLUCAO\",\"parecer\":\"p2\"}');")
add("  insert into asset_manager.asset_history_entries(id, asset_uid, details, deleted_at, retain_until) values ('H-TESTE-VENC', 'ZZ-TESTE', '{}'::jsonb, now() - interval '6 years', now() - interval '1 day');")
add("  insert into asset_manager.notificacoes(id, tipo, audience, details) values ('TESTE-EST', 'estoque', 'equipe', '{}'::jsonb), ('TESTE-CHK', 'checklist', 'todos', '{}'::jsonb);")

# purga (como dono)
add("  n := asset_manager.purgar_excluidos();")
chk("purga apaga exatamente o termo e o historico vencidos (2)", "n = 2", "'apagou ' || n")
chk("purga nao apagou termo real", "(select count(*) from asset_manager.termos where id = termo_real) = 1")

# anonimo
anon()
err("anonimo NAO le termos", "perform count(*) from asset_manager.termos", ["42501"])
err("anonimo NAO le notificacoes", "perform count(*) from asset_manager.notificacoes", ["42501"])
owner()

# colaborador dono de termo real
user(DONO)
chk("dono: is_admin() falso", "not asset_manager.is_admin()")
chk("dono: is_staff() falso", "not asset_manager.is_staff()")
chk("dono ve so os proprios termos (quantidade esperada)", "(select count(*) from asset_manager.termos) = esperado", "(select count(*) from asset_manager.termos) || ' de ' || esperado")
chk("dono NAO ve termo de teste de outra pessoa", "(select count(*) from asset_manager.termos where id like 'TESTE-%') = 0")
rows("dono NAO edita o proprio termo assinado (RLS)", "update asset_manager.termos set details = details || '{\"x\":1}'::jsonb where id = termo_real", 0)
err("dono NAO cria termo", "insert into asset_manager.termos(id, status, details) values ('TESTE-X', 'rascunho', '{}'::jsonb)", ["42501"])
chk("dono NAO ve alerta de estoque (equipe)", "(select count(*) from asset_manager.notificacoes where id = 'TESTE-EST') = 0")
chk("dono ve notificacao para todos (checklist)", "(select count(*) from asset_manager.notificacoes where id = 'TESTE-CHK') = 1")
err("dono gera notificacao de checklist (permitido)", "insert into asset_manager.notificacoes(id, tipo, audience, details) values ('TESTE-C1', 'checklist', 'todos', '{}'::jsonb); raise exception 'ok-permitido' using errcode = 'P0001'", ["P0001"])
err("dono NAO gera alerta de equipe", "insert into asset_manager.notificacoes(id, tipo, audience, details) values ('TESTE-C2', 'estoque', 'equipe', '{}'::jsonb)", ["42501"])
err("dono marca a propria leitura (permitido)", "insert into asset_manager.notificacao_leituras(notificacao_id, user_id, lida_em) values ('TESTE-CHK', dono, now()); raise exception 'ok-permitido' using errcode = 'P0001'", ["P0001"])
err("dono NAO marca leitura de outro usuario", "insert into asset_manager.notificacao_leituras(notificacao_id, user_id, lida_em) values ('TESTE-CHK', adm, now())", ["42501"])
chk("dono NAO ve historico de dispositivo que nao detem", "(select count(*) from asset_manager.asset_history_entries where asset_uid = 'ZZ-TESTE') = 0")
err("dono NAO edita historico", "update asset_manager.asset_history_entries set details = details || '{\"parecer\":\"x\"}'::jsonb where id = 'H-TESTE-1'; get diagnostics n = row_count; if n = 0 then raise exception 'zero-linhas' using errcode = '42501'; end if", ["42501"])
owner()

# colaborador sem termo previo (dono dos termos de teste)
user(SEM)
chk("colaborador dono dos termos de teste ve os 2 dele (TESTE-A e TESTE-B)", "(select count(*) from asset_manager.termos where id in ('TESTE-A','TESTE-B')) = 2")
chk("ele NAO ve termo real de outra pessoa", "(select count(*) from asset_manager.termos where id = termo_real) = 0")
rows("ele NAO edita o proprio termo em rascunho (so Administrador edita)", "update asset_manager.termos set details = details || '{\"x\":1}'::jsonb where id = 'TESTE-A'", 0)
owner()

# administrador
user(ADM)
chk("admin: is_admin() verdadeiro", "asset_manager.is_admin()")
chk("admin ve os termos reais e os de teste", "(select count(*) from asset_manager.termos) = reais_antes + 2", "(select count(*) from asset_manager.termos) || ' esperado ' || (reais_antes + 2)")
rows("admin edita termo em rascunho", "update asset_manager.termos set details = details || '{\"observacao\":\"b\"}'::jsonb where id = 'TESTE-A'", 1)
err("admin NAO grava CPF invalido", "update asset_manager.termos set details = details || '{\"colaborador_documento\":\"111.111.111-11\"}'::jsonb where id = 'TESTE-A'", ["23514"])
err("admin NAO grava telefone invalido", "update asset_manager.termos set details = details || '{\"colaborador_telefone\":\"(00) 91234-5678\"}'::jsonb where id = 'TESTE-A'", ["23514"])
err("admin NAO apaga fisicamente termo", "delete from asset_manager.termos where id = 'TESTE-A'; get diagnostics n = row_count; if n = 0 then raise exception 'zero-linhas' using errcode = '42501'; end if", ["42501"])
err("admin NAO edita termo REAL assinado", "update asset_manager.termos set details = details || '{\"x\":1}'::jsonb where id = termo_real", ["42501"])
err("admin NAO exclui termo REAL assinado (nem logicamente)", "update asset_manager.termos set deleted_at = now(), delete_reason = 'teste' where id = termo_real", ["42501"])
err("admin NAO edita termo cuja assinatura ja chegou (so sincroniza)", "update asset_manager.termos set details = details || '{\"x\":1}'::jsonb where id = 'TESTE-B'", ["42501"])
rows("admin sincroniza enviado -> assinado quando a assinatura chegou", "update asset_manager.termos set status = 'assinado', details = details || '{\"status\":\"assinado\"}'::jsonb where id = 'TESTE-B'", 1)
err("depois de assinado o termo e imutavel", "update asset_manager.termos set details = details || '{\"x\":2}'::jsonb where id = 'TESTE-B'", ["42501"])
err("exclusao logica exige motivo", "update asset_manager.termos set deleted_at = now() where id = 'TESTE-A'", ["23514"])
rows("admin exclui logicamente com motivo", "update asset_manager.termos set deleted_at = now(), delete_reason = 'teste de rollback' where id = 'TESTE-A'", 1)
chk("exclusao grava autor e retencao de 5 anos", "(select deleted_by = adm and retain_until > now() + interval '4 years 364 days' from asset_manager.termos where id = 'TESTE-A')")
err("termo excluido nao e restaurado", "update asset_manager.termos set deleted_at = null where id = 'TESTE-A'", ["42501"])
# historico
rows("admin edita parecer do historico", "update asset_manager.asset_history_entries set details = details || '{\"parecer\":\"novo\"}'::jsonb where id = 'H-TESTE-1'", 1)
chk("edicao empilha versao e marca Editado", "(select jsonb_array_length(versions) = 1 and edited_at is not null and versions -> 0 ->> 'parecer' = 'p1' from asset_manager.asset_history_entries where id = 'H-TESTE-1')")
err("admin NAO muda campo estrutural (asset_uid)", "update asset_manager.asset_history_entries set asset_uid = 'OUTRO' where id = 'H-TESTE-1'", ["42501"])
err("admin NAO muda campo estrutural (details.tipo)", "update asset_manager.asset_history_entries set details = details || '{\"tipo\":\"X\"}'::jsonb where id = 'H-TESTE-1'", ["42501"])
err("exclusao de historico exige motivo", "update asset_manager.asset_history_entries set deleted_at = now() where id = 'H-TESTE-1'", ["23514"])
err("NAO exclui historico ligado a termo REAL assinado", "update asset_manager.asset_history_entries set deleted_at = now(), delete_reason = 'x' where id = 'H-TESTE-2'", ["42501"])
rows("admin exclui logicamente historico comum com motivo", "update asset_manager.asset_history_entries set deleted_at = now(), delete_reason = 'teste' where id = 'H-TESTE-1'", 1)
err("admin NAO apaga fisicamente historico", "delete from asset_manager.asset_history_entries where id = 'H-TESTE-1'; get diagnostics n = row_count; if n = 0 then raise exception 'zero-linhas' using errcode = '42501'; end if", ["42501"])
# notificacoes
rows("admin remove alerta de estoque resolvido", "delete from asset_manager.notificacoes where id = 'TESTE-EST'", 1)
owner()

add("  select string_agg(case when (e->>'ok')::boolean then 'ok     ' else 'FALHA  ' end || (e->>'t') || ' [' || coalesce(e->>'d','') || ']', E'\\n' order by ord), count(*) filter (where not (e->>'ok')::boolean) into resumo, n from jsonb_array_elements(res) with ordinality as x(e, ord);")
add("  raise exception E'RESULTADO_DO_TESTE falhas=% total=%\\n%', n, jsonb_array_length(res), resumo;")
add("end;")
add("$teste$;")
print("\n".join(L))
