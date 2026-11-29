-- Teste do Lote 8 (3 migrations 20261129135851/200/300). NÃO grava nada: tudo roda numa transação que termina
-- com um erro proposital cujo texto traz o resultado de cada verificação (RESULTADO_DO_TESTE ...).
-- Rodar num branch do Supabase ou no projeto (a transação é desfeita). Os ids abaixo são de perfis reais
-- (colaborador A e B com alocação ativa, e um administrador); troque se mudarem.
-- Esperado: todos os testes com "ok": true (o de trigger pode vir null se não houver termo assinado).
begin;
create temp table t_res(ordem serial, teste text, ok boolean, detalhe text);
grant all on t_res to public; grant usage on sequence t_res_ordem_seq to public;
create temp table t_exp as select
  (select count(distinct asset_id) from asset_manager.allocations where is_current and details->>'employee_id'='3992e7bf-dec4-4c70-8cd7-ab800a2da66a') as ativos_a,
  (select count(*) from asset_manager.allocations where is_current and details->>'employee_id'='3992e7bf-dec4-4c70-8cd7-ab800a2da66a') as aloc_a,
  (select count(*) from asset_manager.assets) as assets_total,
  (select count(*) from asset_manager.allocations) as aloc_total,
  (select count(*) from asset_manager.termo_tentativas_invalidas) as tentativas_antes;
grant select on t_exp to public;

-- ===== migration 1 =====
create or replace function asset_manager.termo_assinatura_imutavel() returns trigger language plpgsql set search_path = '' as $f$
begin
  if old.status = 'assinado' then raise exception 'Termo assinado não pode ser alterado nem apagado.' using errcode = '42501'; end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end; $f$;
drop trigger if exists termo_assinatura_imutavel on asset_manager.termo_assinaturas;
create trigger termo_assinatura_imutavel before update or delete on asset_manager.termo_assinaturas for each row execute function asset_manager.termo_assinatura_imutavel();
revoke delete on asset_manager.termo_assinaturas from authenticated;
revoke execute on function asset_manager._termo_ip() from public;
revoke execute on function asset_manager._termo_hash(text) from public;
revoke execute on function asset_manager._termo_bloqueado(text) from public;
revoke execute on function asset_manager.set_updated_at() from public;
revoke execute on function asset_manager.termo_assinatura_imutavel() from public;
alter default privileges for role postgres in schema asset_manager revoke execute on functions from public;
create or replace function asset_manager.limpar_termo_tentativas() returns void language sql security definer set search_path = '' as $f$
  delete from asset_manager.termo_tentativas_invalidas where criado_em < now() - interval '1 day'; $f$;
revoke execute on function asset_manager.limpar_termo_tentativas() from public;
do $f$ begin if exists (select 1 from pg_extension where extname = 'pg_cron') then perform cron.schedule('am_limpar_termo_tentativas', '17 3 * * *', 'select asset_manager.limpar_termo_tentativas()'); end if; end; $f$;
select asset_manager.limpar_termo_tentativas();

-- ===== migration 2 =====
drop policy if exists "am_state_insert" on asset_manager.app_state;
drop policy if exists "am_state_update" on asset_manager.app_state;
create policy "am_state_insert" on asset_manager.app_state as permissive for insert to authenticated with check (asset_manager.is_staff() or collection = any (array['tickets','ticketsTrash','comments','notifications','notifDedup','checklists','systemLog','emailQueue','dashboardOrder']));
create policy "am_state_update" on asset_manager.app_state as permissive for update to authenticated using (asset_manager.is_staff() or collection = any (array['tickets','ticketsTrash','comments','notifications','notifDedup','checklists','systemLog','emailQueue','dashboardOrder'])) with check (asset_manager.is_staff() or collection = any (array['tickets','ticketsTrash','comments','notifications','notifDedup','checklists','systemLog','emailQueue','dashboardOrder']));

-- ===== migration 3 =====
create index if not exists allocations_holder_profile_idx on asset_manager.allocations ((details ->> 'employee_id')) where is_current;
drop policy if exists "am_read_all_authenticated" on asset_manager.allocations;
drop policy if exists "am_read_all_authenticated" on asset_manager.assets;
create policy "am_allocations_read_staff_or_holder" on asset_manager.allocations as permissive for select to authenticated using (asset_manager.is_staff() or (is_current and details ->> 'employee_id' = (select auth.uid())::text));
create policy "am_assets_read_staff_or_holder" on asset_manager.assets as permissive for select to authenticated using (asset_manager.is_staff() or exists (select 1 from asset_manager.allocations al where al.asset_id = assets.id and al.is_current and al.details ->> 'employee_id' = (select auth.uid())::text));

-- ===== testes como Colaborador A =====
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"3992e7bf-dec4-4c70-8cd7-ab800a2da66a","role":"authenticated"}', true), set_config('request.jwt.claim.sub', '3992e7bf-dec4-4c70-8cd7-ab800a2da66a', true);
do $t$ declare n int; e t_exp; begin
  select * into e from t_exp;
  select count(*) into n from asset_manager.assets;
  insert into t_res(teste, ok, detalhe) values ('colab A vê só os ativos dele', n = e.ativos_a and n > 0, 'viu '||n||' esperado '||e.ativos_a);
  select count(*) into n from asset_manager.allocations;
  insert into t_res(teste, ok, detalhe) values ('colab A vê só as alocações ativas dele', n = e.aloc_a and n > 0, 'viu '||n||' esperado '||e.aloc_a);
  select count(*) into n from asset_manager.allocations where details->>'employee_id' <> '3992e7bf-dec4-4c70-8cd7-ab800a2da66a';
  insert into t_res(teste, ok, detalhe) values ('colab A não vê alocação de outra pessoa', n = 0, 'viu '||n);
  begin
    insert into asset_manager.app_state(collection, data) values ('departamentos', '[]'::jsonb);
    insert into t_res(teste, ok, detalhe) values ('colab A NÃO grava departamentos', false, 'gravou');
  exception when others then
    insert into t_res(teste, ok, detalhe) values ('colab A NÃO grava departamentos', sqlstate = '42501', sqlstate||' '||sqlerrm);
  end;
  update asset_manager.app_state set updated_at = updated_at where collection = 'checklists'; get diagnostics n = row_count;
  insert into t_res(teste, ok, detalhe) values ('colab A grava checklists (ciência)', n = 1, 'linhas '||n);
  update asset_manager.app_state set updated_at = updated_at where collection = 'tickets'; get diagnostics n = row_count;
  insert into t_res(teste, ok, detalhe) values ('colab A grava tickets', n = 1, 'linhas '||n);
  update asset_manager.app_state set updated_at = updated_at where collection = 'assetHistory'; get diagnostics n = row_count;
  insert into t_res(teste, ok, detalhe) values ('colab A NÃO altera assetHistory', n = 0, 'linhas '||n);
  update asset_manager.app_state set updated_at = updated_at where collection = 'termos'; get diagnostics n = row_count;
  insert into t_res(teste, ok, detalhe) values ('colab A NÃO altera termos', n = 0, 'linhas '||n);
  select count(*) into n from asset_manager.app_state where collection = 'termos';
  insert into t_res(teste, ok, detalhe) values ('colab A NÃO lê termos', n = 0, 'viu '||n);
end $t$;
reset role;

-- ===== testes como Colaborador B =====
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"76dc959a-3e33-4324-a29c-199fd9cfe3cc","role":"authenticated"}', true), set_config('request.jwt.claim.sub', '76dc959a-3e33-4324-a29c-199fd9cfe3cc', true);
do $t$ declare n int; begin
  select count(*) into n from asset_manager.allocations where details->>'employee_id' = '3992e7bf-dec4-4c70-8cd7-ab800a2da66a';
  insert into t_res(teste, ok, detalhe) values ('colab B não vê alocação do A', n = 0, 'viu '||n);
end $t$;
reset role;

-- ===== testes como Administrador =====
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"0ba04c27-9f25-426e-a6fc-9d92736f6f67","role":"authenticated"}', true), set_config('request.jwt.claim.sub', '0ba04c27-9f25-426e-a6fc-9d92736f6f67', true);
do $t$ declare n int; e t_exp; begin
  select * into e from t_exp;
  select count(*) into n from asset_manager.assets;
  insert into t_res(teste, ok, detalhe) values ('admin vê todos os ativos', n = e.assets_total, 'viu '||n||' de '||e.assets_total);
  select count(*) into n from asset_manager.allocations;
  insert into t_res(teste, ok, detalhe) values ('admin vê todas as alocações', n = e.aloc_total, 'viu '||n||' de '||e.aloc_total);
  update asset_manager.app_state set updated_at = updated_at where collection = 'assetHistory'; get diagnostics n = row_count;
  insert into t_res(teste, ok, detalhe) values ('admin altera assetHistory', n = 1, 'linhas '||n);
  select count(*) into n from asset_manager.app_state where collection = 'termos';
  insert into t_res(teste, ok, detalhe) values ('admin lê termos', n = 1, 'viu '||n);
  begin
    delete from asset_manager.termo_assinaturas;
    insert into t_res(teste, ok, detalhe) values ('admin NÃO apaga termo_assinaturas', false, 'apagou');
  exception when others then
    insert into t_res(teste, ok, detalhe) values ('admin NÃO apaga termo_assinaturas', sqlstate = '42501', sqlstate||' '||sqlerrm);
  end;
end $t$;
reset role;

-- ===== testes como dono (trigger, funções, limpeza) =====
do $t$ declare n int; e t_exp; id_assinado uuid; begin
  select * into e from t_exp;
  select id into id_assinado from asset_manager.termo_assinaturas where status = 'assinado' limit 1;
  if id_assinado is null then
    insert into t_res(teste, ok, detalhe) values ('trigger bloqueia alterar termo assinado', null, 'sem termo assinado em produção para testar');
  else
    begin
      update asset_manager.termo_assinaturas set assinante_nome = 'x' where id = id_assinado;
      insert into t_res(teste, ok, detalhe) values ('trigger bloqueia alterar termo assinado', false, 'alterou');
    exception when others then
      insert into t_res(teste, ok, detalhe) values ('trigger bloqueia alterar termo assinado', sqlstate = '42501', sqlstate||' '||sqlerrm);
    end;
    begin
      delete from asset_manager.termo_assinaturas where id = id_assinado;
      insert into t_res(teste, ok, detalhe) values ('trigger bloqueia apagar termo assinado', false, 'apagou');
    exception when others then
      insert into t_res(teste, ok, detalhe) values ('trigger bloqueia apagar termo assinado', sqlstate = '42501', sqlstate||' '||sqlerrm);
    end;
  end if;
  begin
    update asset_manager.termo_assinaturas set status = status where status = 'enviado'; get diagnostics n = row_count;
    insert into t_res(teste, ok, detalhe) values ('termo ainda não assinado continua editável', true, 'linhas '||n);
  exception when others then
    insert into t_res(teste, ok, detalhe) values ('termo ainda não assinado continua editável', false, sqlstate||' '||sqlerrm);
  end;
  insert into t_res(teste, ok, detalhe) values ('anon NÃO executa _termo_ip', not has_function_privilege('anon', 'asset_manager._termo_ip()', 'execute'), '');
  insert into t_res(teste, ok, detalhe) values ('anon NÃO executa _termo_hash', not has_function_privilege('anon', 'asset_manager._termo_hash(text)', 'execute'), '');
  insert into t_res(teste, ok, detalhe) values ('anon executa termo_publico_obter (RPC pública)', has_function_privilege('anon', 'asset_manager.termo_publico_obter(text)', 'execute'), '');
  insert into t_res(teste, ok, detalhe) values ('anon executa termo_publico_assinar (RPC pública)', has_function_privilege('anon', 'asset_manager.termo_publico_assinar(text,text,text,text)', 'execute'), '');
  insert into t_res(teste, ok, detalhe) values ('authenticated executa is_staff', has_function_privilege('authenticated', 'asset_manager.is_staff()', 'execute'), '');
  select count(*) into n from asset_manager.termo_tentativas_invalidas;
  insert into t_res(teste, ok, detalhe) values ('limpeza de tentativas antigas', n <= e.tentativas_antes, 'antes '||e.tentativas_antes||' depois '||n);
  select count(*) into n from cron.job where jobname = 'am_limpar_termo_tentativas';
  insert into t_res(teste, ok, detalhe) values ('cron de limpeza agendado', n = 1, 'jobs '||n);
end $t$;

do $t$ begin
  raise exception 'RESULTADO_DO_TESTE (nada foi gravado): %', (select jsonb_pretty(jsonb_agg(jsonb_build_object('n', ordem, 'teste', teste, 'ok', ok, 'detalhe', detalhe) order by ordem)) from t_res);
end $t$;
rollback;
