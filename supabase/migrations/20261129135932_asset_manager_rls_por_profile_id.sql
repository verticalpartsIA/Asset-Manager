-- Lote 8 / migration 3 de 3 — SYNC-Q9: ativos e alocações visíveis a não-staff só quando são dele, usando o ID do
-- profile (auth.uid()) que o app já grava em allocations.details->>'employee_id'. Não depende da tabela employees,
-- nem de trigger em public.profiles (compartilhada com o portal). Staff continua vendo tudo.
-- SUBSTITUI a migration antiga 20260825181000_asset_manager_owned_assets_rls.sql, que NUNCA foi aplicada e NÃO deve
-- ser: ela usa employees.app_id e bloqueia assets/allocations no app_state de forma incompatível com o app atual.
-- Reversão: recriar "am_read_all_authenticated" (using (true)) nas duas tabelas e dropar as duas políticas abaixo.

create index if not exists allocations_holder_profile_idx
  on asset_manager.allocations ((details ->> 'employee_id'))
  where is_current;

drop policy if exists "am_read_all_authenticated" on asset_manager.allocations;
drop policy if exists "am_read_all_authenticated" on asset_manager.assets;

create policy "am_allocations_read_staff_or_holder" on asset_manager.allocations
  as permissive for select to authenticated
  using (
    asset_manager.is_staff()
    or (is_current and details ->> 'employee_id' = (select auth.uid())::text)
  );

create policy "am_assets_read_staff_or_holder" on asset_manager.assets
  as permissive for select to authenticated
  using (
    asset_manager.is_staff()
    or exists (
      select 1
      from asset_manager.allocations al
      where al.asset_id = assets.id
        and al.is_current
        and al.details ->> 'employee_id' = (select auth.uid())::text
    )
  );
