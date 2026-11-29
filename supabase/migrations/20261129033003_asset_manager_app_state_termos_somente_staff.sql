-- app_state: a coleção "termos" (documento, telefone e e-mail dos colaboradores) passa a ser lida e gravada só por staff.
-- As demais coleções continuam como estão. Reversão: recriar as 3 políticas com "using (true)" / "with check (true)".
drop policy if exists "am_state_read"   on asset_manager.app_state;
drop policy if exists "am_state_insert" on asset_manager.app_state;
drop policy if exists "am_state_update" on asset_manager.app_state;

create policy "am_state_read" on asset_manager.app_state
  as permissive for select to authenticated
  using (collection <> 'termos' or asset_manager.is_staff());

create policy "am_state_insert" on asset_manager.app_state
  as permissive for insert to authenticated
  with check (collection <> 'termos' or asset_manager.is_staff());

create policy "am_state_update" on asset_manager.app_state
  as permissive for update to authenticated
  using (collection <> 'termos' or asset_manager.is_staff())
  with check (collection <> 'termos' or asset_manager.is_staff());
