-- Spec 006 / M7 de 7 — fecha no app_state as colecoes que migraram para tabelas proprias (termos, assetHistory,
-- notifications). *** APLICAR POR ULTIMO *** : so depois de M1-M6 aplicadas, do cliente novo ja publicado (sem essas
-- colecoes em SYNCED) e da validacao por perfil. Aplicar antes quebra abas com o cliente antigo em cache.
-- Pre-requisito: Lote 6 (20261129170000) aplicada — esta migration recria am_state_read/insert/update a partir do
-- conjunto de politicas daquela (confira com list_migrations antes).
-- Efeito: a linha antiga dessas tres colecoes continua no app_state como BACKUP, legivel e gravavel so por Administrador;
-- 'notifications' sai da escrita aberta a qualquer autenticado.
-- Reversao: recriar as tres politicas como em 20261129170000 (leitura/escrita aberta de 'notifications' inclusive).

drop policy if exists am_state_read on asset_manager.app_state;
create policy am_state_read on asset_manager.app_state as permissive for select to authenticated
  using (
    (collection <> all (array['tickets', 'ticketsTrash', 'comments', 'articles']) or asset_manager.is_staff())
    and (collection <> all (array['termos', 'assetHistory', 'notifications']) or asset_manager.is_admin())
  );

drop policy if exists am_state_insert on asset_manager.app_state;
create policy am_state_insert on asset_manager.app_state as permissive for insert to authenticated
  with check (
    asset_manager.is_admin()
    or (asset_manager.is_staff() and collection <> all (array['termos', 'assetHistory', 'notifications']))
    or collection = any (array['notifDedup', 'checklists', 'systemLog', 'emailQueue', 'dashboardOrder'])
  );

drop policy if exists am_state_update on asset_manager.app_state;
create policy am_state_update on asset_manager.app_state as permissive for update to authenticated
  using (
    asset_manager.is_admin()
    or (asset_manager.is_staff() and collection <> all (array['termos', 'assetHistory', 'notifications']))
    or collection = any (array['notifDedup', 'checklists', 'systemLog', 'emailQueue', 'dashboardOrder'])
  )
  with check (
    asset_manager.is_admin()
    or (asset_manager.is_staff() and collection <> all (array['termos', 'assetHistory', 'notifications']))
    or collection = any (array['notifDedup', 'checklists', 'systemLog', 'emailQueue', 'dashboardOrder'])
  );
