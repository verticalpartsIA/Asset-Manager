-- Spec 006 / M6 de 7 — retencao de 5 anos e purga (FR12).
-- Registros excluidos logicamente guardam retain_until = deleted_at + 5 anos. purgar_excluidos() apaga fisicamente os
-- VENCIDOS de termos (nunca assinados) e do historico. Liga a variavel local asset_manager.purga, unico caminho em que os
-- gatilhos de M2 e M3 deixam o DELETE passar. Agendada por pg_cron SOMENTE se a extensao existir (padrao de 20261129135851).
-- Ordem: depois de M2 e M3. Reversao: select cron.unschedule('am_purgar_excluidos'); drop function asset_manager.purgar_excluidos();

create or replace function asset_manager.purgar_excluidos()
returns integer
language plpgsql
security definer
set search_path = ''
as $f$
declare
  n_termos integer;
  n_hist integer;
begin
  perform set_config('asset_manager.purga', 'on', true);

  delete from asset_manager.termos t
  where t.deleted_at is not null and t.retain_until < now()
    and coalesce(t.status, '') <> 'assinado'
    and not exists (select 1 from asset_manager.termo_assinaturas a where a.termo_id = t.id and a.status = 'assinado');
  get diagnostics n_termos = row_count;

  delete from asset_manager.asset_history_entries h
  where h.deleted_at is not null and h.retain_until < now();
  get diagnostics n_hist = row_count;

  perform set_config('asset_manager.purga', 'off', true);
  return n_termos + n_hist;
end;
$f$;

revoke execute on function asset_manager.purgar_excluidos() from public, anon, authenticated;
grant execute on function asset_manager.purgar_excluidos() to service_role;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('am_purgar_excluidos', '41 3 * * *', 'select asset_manager.purgar_excluidos()');
  end if;
end;
$$;
