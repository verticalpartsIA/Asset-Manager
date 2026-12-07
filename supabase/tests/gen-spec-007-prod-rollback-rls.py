#!/usr/bin/env python3
"""Gera o teste de comportamento (com ROLLBACK) das migrações de RLS por módulo da spec 007 (Entrega D).
Uso: python3 gen-spec-007-prod-rollback-rls.py <modulo> <id_admin> <id_usuario>
Módulos suportados: checklists, historico, alocacoes. O bloco termina em `raise exception` (nada fica gravado) e devolve falhas=N total=M."""
import re
import sys

UUID = re.compile(r'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')


def historico(adm, usr):
    return f"""do $teste$
declare
  adm uuid := '{adm}';
  usr uuid := '{usr}';
  n int; resumo text; res jsonb := '[]'::jsonb;
begin
  -- fixture dentro da transacao (revertida no fim): ativo alocado ao usuario e outro ativo sem alocacao
  insert into asset_manager.assets(uid, status) values ('VP-ZZ-ACESSO-1', 'Alocado'), ('VP-ZZ-ACESSO-2', 'Disponível');
  insert into asset_manager.allocations(asset_id, app_id, is_current, details)
    select id, 'ZZ-ACESSO-AL1', true, jsonb_build_object('employee_id', usr::text) from asset_manager.assets where uid = 'VP-ZZ-ACESSO-1';
  insert into asset_manager.asset_history_entries(id, asset_uid, origem, details) values
    ('ZZ-ACESSO-H1', 'VP-ZZ-ACESSO-1', 'sistema', '{{"parecer":"a"}}'), ('ZZ-ACESSO-H2', 'VP-ZZ-ACESSO-2', 'sistema', '{{"parecer":"b"}}');
  delete from asset_manager.acesso_excecoes where user_id = usr;

  execute 'set local role authenticated'; perform set_config('request.jwt.claim.sub', usr::text, true);
  select count(*) into n from asset_manager.asset_history_entries where id like 'ZZ-ACESSO-%';
  res := res || jsonb_build_object('t', 'usuario le so o historico do ativo alocado a ele (1)', 'ok', n = 1);
  res := res || jsonb_build_object('t', 'acao_retirada(historico.visualizar) falsa para o usuario', 'ok', not asset_manager.acao_retirada('historico.visualizar'));
  begin
    insert into asset_manager.asset_history_entries(id, asset_uid, details) values ('ZZ-ACESSO-H3', 'VP-ZZ-ACESSO-2', '{{}}');
    res := res || jsonb_build_object('t', 'usuario nao insere historico (continua como antes)', 'ok', false);
  exception when others then
    res := res || jsonb_build_object('t', 'usuario nao insere historico (continua como antes)', 'ok', sqlstate = '42501');
  end;
  execute 'reset role'; perform set_config('request.jwt.claim.sub', '', true);

  execute 'set local role authenticated'; perform set_config('request.jwt.claim.sub', adm::text, true);
  select count(*) into n from asset_manager.asset_history_entries where id like 'ZZ-ACESSO-%';
  res := res || jsonb_build_object('t', 'administrador le os dois', 'ok', n = 2);
  res := res || jsonb_build_object('t', 'acao_retirada falsa para o administrador', 'ok', not asset_manager.acao_retirada('historico.visualizar'));
  insert into asset_manager.asset_history_entries(id, asset_uid, details) values ('ZZ-ACESSO-H4', 'VP-ZZ-ACESSO-2', '{{}}');
  res := res || jsonb_build_object('t', 'administrador insere historico', 'ok', true);
  execute 'reset role'; perform set_config('request.jwt.claim.sub', '', true);

  select string_agg(case when (e->>'ok')::boolean then 'ok     ' else 'FALHA  ' end || (e->>'t'), E'\\n' order by ord),
         count(*) filter (where not (e->>'ok')::boolean) into resumo, n
  from jsonb_array_elements(res) with ordinality as x(e, ord);
  raise exception E'RESULTADO_DO_TESTE falhas=% total=%\\n%', n, jsonb_array_length(res), resumo;
end;
$teste$;
"""


def alocacoes(adm, usr):
    return f"""do $teste$
declare
  adm uuid := '{adm}';
  usr uuid := '{usr}';
  n int; ativo2 uuid; resumo text; res jsonb := '[]'::jsonb;
begin
  -- fixture dentro da transacao (revertida no fim)
  insert into asset_manager.assets(uid, status) values ('VP-ZZ-ACESSO-1', 'Alocado'), ('VP-ZZ-ACESSO-2', 'Disponível');
  select id into ativo2 from asset_manager.assets where uid = 'VP-ZZ-ACESSO-2';
  insert into asset_manager.allocations(asset_id, app_id, is_current, details)
    select id, 'ZZ-ACESSO-AL1', true, jsonb_build_object('employee_id', usr::text) from asset_manager.assets where uid = 'VP-ZZ-ACESSO-1';
  insert into asset_manager.allocations(asset_id, app_id, is_current, details)
    select id, 'ZZ-ACESSO-AL2', true, '{{}}'::jsonb from asset_manager.assets where uid = 'VP-ZZ-ACESSO-2';
  delete from asset_manager.acesso_excecoes where user_id = usr;

  execute 'set local role authenticated'; perform set_config('request.jwt.claim.sub', usr::text, true);
  select count(*) into n from asset_manager.allocations where app_id like 'ZZ-ACESSO-%';
  res := res || jsonb_build_object('t', 'usuario le so a propria alocacao vigente (1)', 'ok', n = 1);
  res := res || jsonb_build_object('t', 'acao_retirada(alocacoes.visualizar) falsa para o usuario', 'ok', not asset_manager.acao_retirada('alocacoes.visualizar'));
  begin
    insert into asset_manager.allocations(asset_id, app_id, is_current, details)
      values (ativo2, 'ZZ-ACESSO-AL3', true, '{{}}'::jsonb);
    res := res || jsonb_build_object('t', 'usuario nao cria alocacao (continua como antes)', 'ok', false);
  exception when others then
    res := res || jsonb_build_object('t', 'usuario nao cria alocacao (continua como antes)', 'ok', sqlstate = '42501');
  end;
  update asset_manager.allocations set is_current = false where app_id = 'ZZ-ACESSO-AL1'; get diagnostics n = row_count;
  res := res || jsonb_build_object('t', 'usuario nao altera alocacao (0 linhas, como antes)', 'ok', n = 0);
  execute 'reset role'; perform set_config('request.jwt.claim.sub', '', true);

  execute 'set local role authenticated'; perform set_config('request.jwt.claim.sub', adm::text, true);
  select count(*) into n from asset_manager.allocations where app_id like 'ZZ-ACESSO-%';
  res := res || jsonb_build_object('t', 'administrador le as duas', 'ok', n = 2);
  insert into asset_manager.allocations(asset_id, app_id, is_current, details)
    values (ativo2, 'ZZ-ACESSO-AL4', true, '{{}}'::jsonb);
  res := res || jsonb_build_object('t', 'administrador cria alocacao', 'ok', true);
  update asset_manager.allocations set is_current = false where app_id = 'ZZ-ACESSO-AL4'; get diagnostics n = row_count;
  res := res || jsonb_build_object('t', 'administrador encerra alocacao', 'ok', n = 1);
  execute 'reset role'; perform set_config('request.jwt.claim.sub', '', true);

  select string_agg(case when (e->>'ok')::boolean then 'ok     ' else 'FALHA  ' end || (e->>'t'), E'\\n' order by ord),
         count(*) filter (where not (e->>'ok')::boolean) into resumo, n
  from jsonb_array_elements(res) with ordinality as x(e, ord);
  raise exception E'RESULTADO_DO_TESTE falhas=% total=%\\n%', n, jsonb_array_length(res), resumo;
end;
$teste$;
"""


def gerar(modulo, adm, usr):
    if modulo == 'alocacoes':
        return alocacoes(adm, usr)
    if modulo == 'historico':
        return historico(adm, usr)
    if modulo != 'checklists':
        raise SystemExit('modulo nao suportado: ' + modulo)
    return f"""do $teste$
declare
  adm uuid := '{adm}';
  usr uuid := '{usr}';
  n int; n_dono int; resumo text; res jsonb := '[]'::jsonb;
begin
  -- garante a linha da colecao dentro da transacao (revertida no fim)
  insert into asset_manager.app_state(collection, data) values ('checklists', '[]') on conflict (collection) do nothing;
  select count(*) into n_dono from asset_manager.app_state where collection = 'supplies';
  -- limpa exceções do usuário de teste dentro da transação
  delete from asset_manager.acesso_excecoes where user_id = usr;

  execute 'set local role authenticated'; perform set_config('request.jwt.claim.sub', usr::text, true);
  select count(*) into n from asset_manager.app_state where collection = 'checklists';
  res := res || jsonb_build_object('t', 'sem excecao: usuario le checklists', 'ok', n = 1);
  update asset_manager.app_state set data = data where collection = 'checklists'; get diagnostics n = row_count;
  res := res || jsonb_build_object('t', 'sem excecao: usuario grava (ciencia)', 'ok', n = 1);
  select count(*) into n from asset_manager.app_state where collection = 'supplies';
  res := res || jsonb_build_object('t', 'sem excecao: usuario le estoque como antes', 'ok', n = n_dono);
  execute 'reset role'; perform set_config('request.jwt.claim.sub', '', true);

  execute 'set local role authenticated'; perform set_config('request.jwt.claim.sub', adm::text, true);
  perform asset_manager.acesso_definir(usr, array['checklists.executar']);
  execute 'reset role'; perform set_config('request.jwt.claim.sub', '', true);

  execute 'set local role authenticated'; perform set_config('request.jwt.claim.sub', usr::text, true);
  select count(*) into n from asset_manager.app_state where collection = 'checklists';
  res := res || jsonb_build_object('t', 'executar retirado: usuario ainda le', 'ok', n = 1);
  update asset_manager.app_state set data = data where collection = 'checklists'; get diagnostics n = row_count;
  res := res || jsonb_build_object('t', 'executar retirado: gravacao recusada (0 linhas)', 'ok', n = 0);
  select count(*) into n from asset_manager.app_state where collection = 'supplies';
  res := res || jsonb_build_object('t', 'executar retirado: estoque intacto', 'ok', n = n_dono);
  execute 'reset role'; perform set_config('request.jwt.claim.sub', '', true);

  execute 'set local role authenticated'; perform set_config('request.jwt.claim.sub', adm::text, true);
  perform asset_manager.acesso_definir(usr, array['checklists.visualizar']);
  execute 'reset role'; perform set_config('request.jwt.claim.sub', '', true);

  execute 'set local role authenticated'; perform set_config('request.jwt.claim.sub', usr::text, true);
  select count(*) into n from asset_manager.app_state where collection = 'checklists';
  res := res || jsonb_build_object('t', 'visualizar retirado: usuario nao le', 'ok', n = 0);
  select count(*) into n from asset_manager.app_state where collection = 'supplies';
  res := res || jsonb_build_object('t', 'visualizar retirado: estoque intacto', 'ok', n = n_dono);
  execute 'reset role'; perform set_config('request.jwt.claim.sub', '', true);

  execute 'set local role authenticated'; perform set_config('request.jwt.claim.sub', adm::text, true);
  select count(*) into n from asset_manager.app_state where collection = 'checklists';
  res := res || jsonb_build_object('t', 'administrador le', 'ok', n = 1);
  update asset_manager.app_state set data = data where collection = 'checklists'; get diagnostics n = row_count;
  res := res || jsonb_build_object('t', 'administrador grava', 'ok', n = 1);
  perform asset_manager.acesso_definir(usr, '{{}}');
  execute 'reset role'; perform set_config('request.jwt.claim.sub', '', true);

  select string_agg(case when (e->>'ok')::boolean then 'ok     ' else 'FALHA  ' end || (e->>'t'), E'\\n' order by ord),
         count(*) filter (where not (e->>'ok')::boolean) into resumo, n
  from jsonb_array_elements(res) with ordinality as x(e, ord);
  raise exception E'RESULTADO_DO_TESTE falhas=% total=%\\n%', n, jsonb_array_length(res), resumo;
end;
$teste$;
"""


if __name__ == '__main__':
    if len(sys.argv) != 4 or not all(UUID.match(a) for a in sys.argv[2:]):
        raise SystemExit(__doc__)
    sys.stdout.write(gerar(sys.argv[1], sys.argv[2], sys.argv[3]))
