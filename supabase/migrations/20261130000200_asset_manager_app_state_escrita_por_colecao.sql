-- Lote 8 / migration 2 de 3 — A3: escrita no app_state só nas coleções que um Colaborador (não-staff) realmente usa.
-- Staff (admin/técnico/suporte) continua gravando qualquer coleção. Coleções novas nascem protegidas (só staff).
-- Permitidas a qualquer autenticado: chamados, comentários, notificações, ciência de checklist, log, fila de e-mail, ordem do painel.
-- Ficam só para staff: assets, allocations, employees, departamentos, cargos, tiposAtivo, termoTemplates, termos,
--   uidsLiberados, sequenciaAtivos, supplies, articles, assetHistory (e qualquer coleção futura).
-- A leitura não muda (já existe a regra de "termos" só para staff). O app (vp-integration.js) deixa de tentar gravar
-- as coleções só-staff quando o perfil é Colaborador, para não aparecer aviso de sincronização.
-- Reversão: recriar as duas políticas com "collection <> 'termos' or asset_manager.is_staff()".

drop policy if exists "am_state_insert" on asset_manager.app_state;
drop policy if exists "am_state_update" on asset_manager.app_state;

create policy "am_state_insert" on asset_manager.app_state
  as permissive for insert to authenticated
  with check (
    asset_manager.is_staff()
    or collection = any (array['tickets','ticketsTrash','comments','notifications','notifDedup','checklists','systemLog','emailQueue','dashboardOrder'])
  );

create policy "am_state_update" on asset_manager.app_state
  as permissive for update to authenticated
  using (
    asset_manager.is_staff()
    or collection = any (array['tickets','ticketsTrash','comments','notifications','notifDedup','checklists','systemLog','emailQueue','dashboardOrder'])
  )
  with check (
    asset_manager.is_staff()
    or collection = any (array['tickets','ticketsTrash','comments','notifications','notifDedup','checklists','systemLog','emailQueue','dashboardOrder'])
  );
