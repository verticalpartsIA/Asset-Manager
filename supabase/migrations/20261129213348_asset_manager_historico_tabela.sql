-- Spec 006 / M3 de 7 — Historico de Ativos em tabela POR REGISTRO, com RLS por perfil (FR05, FR09, FR11, FR12).
--   Sem FK para o ativo: o historico sobrevive a exclusao definitiva do ativo (a asset_history antiga, nunca usada,
--   tem FK com cascade e fica intocada).
--   Staff (Admin/Tecnico) : insere e le; o Administrador le tambem os excluidos.
--   Usuario               : le (nao excluidos) o historico dos dispositivos que detem.
--   Edicao/exclusao       : so Administrador. Sao editaveis apenas o parecer e as fotos (details.parecer/fotos/foto);
--                           qualquer outro campo estrutural e recusado. Cada edicao empilha o estado anterior em `versions`.
--   Exclusao logica       : motivo obrigatorio; recusada para o registro de uma alocacao ainda vigente e para registro
--                           ligado a termo assinado. Delete fisico: so a purga (M6).
-- Copia assetHistory de app_state SEM apagar a origem (backup). Idempotente.
-- Ordem: depois de M1 (e M2, pela leitura de termos). Reversao: drop table asset_manager.asset_history_entries;
--        drop function asset_manager.historico_protege();

create table if not exists asset_manager.asset_history_entries (
  id             text primary key,
  asset_uid      text not null default '',
  origem         text,
  termo_id       text,
  details        jsonb not null,
  edited_at      timestamptz,
  edited_by      uuid,
  versions       jsonb not null default '[]'::jsonb,
  deleted_at     timestamptz,
  deleted_by     uuid,
  delete_reason  text,
  retain_until   timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists asset_history_entries_asset_idx on asset_manager.asset_history_entries (asset_uid);
create index if not exists asset_history_entries_termo_idx on asset_manager.asset_history_entries (termo_id);
create index if not exists asset_history_entries_retencao_idx on asset_manager.asset_history_entries (retain_until) where deleted_at is not null;

create or replace function asset_manager.historico_protege()
returns trigger
language plpgsql
security definer
set search_path = ''
as $f$
declare
  v_vigente boolean;
  v_assinado boolean;
begin
  if tg_op = 'DELETE' then
    if coalesce(current_setting('asset_manager.purga', true), '') = 'on'
       and old.deleted_at is not null and old.retain_until is not null and old.retain_until < now() then
      return old;
    end if;
    raise exception 'Registro de histórico não pode ser apagado.' using errcode = '42501';
  end if;

  -- UPDATE: so Administrador
  if not asset_manager.is_admin() then
    raise exception 'Somente o Administrador altera registros do histórico.' using errcode = '42501';
  end if;

  -- campos estruturais nao mudam; no details so parecer/fotos/foto podem mudar
  if new.id is distinct from old.id
     or new.asset_uid is distinct from old.asset_uid
     or new.origem is distinct from old.origem
     or new.termo_id is distinct from old.termo_id
     or (new.details - 'parecer' - 'fotos' - 'foto') is distinct from (old.details - 'parecer' - 'fotos' - 'foto')
  then
    raise exception 'Campos estruturais do histórico não podem ser alterados.' using errcode = '42501';
  end if;

  -- exclusao logica
  if new.deleted_at is not null and old.deleted_at is null then
    if coalesce(btrim(new.delete_reason), '') = '' then
      raise exception 'Informe o motivo da exclusão.' using errcode = '23514';
    end if;
    v_vigente := (old.details ->> 'tipo_movimentacao') = 'ALOCACAO'
      and exists (
        select 1 from asset_manager.allocations al
        where al.app_id = old.details ->> 'alocacao_id' and al.is_current
      );
    if v_vigente then
      raise exception 'O registro da alocação vigente não pode ser excluído.' using errcode = '42501';
    end if;
    v_assinado := old.termo_id is not null and (
      exists (select 1 from asset_manager.termos t where t.id = old.termo_id and t.status = 'assinado')
      or exists (select 1 from asset_manager.termo_assinaturas a where a.termo_id = old.termo_id and a.status = 'assinado')
    );
    if v_assinado then
      raise exception 'Registro ligado a termo assinado não pode ser excluído.' using errcode = '42501';
    end if;
    new.deleted_at := now();
    new.deleted_by := (select auth.uid());
    new.retain_until := new.deleted_at + interval '5 years';
  elsif old.deleted_at is not null and new.deleted_at is null then
    raise exception 'Registro excluído não pode ser restaurado.' using errcode = '42501';
  elsif old.deleted_at is not null then
    new.deleted_at := old.deleted_at; new.deleted_by := old.deleted_by;
    new.delete_reason := old.delete_reason; new.retain_until := old.retain_until;
  end if;

  -- edicao de parecer/fotos: empilha a versao anterior e marca "Editado"
  if (new.details -> 'parecer') is distinct from (old.details -> 'parecer')
     or (new.details -> 'fotos') is distinct from (old.details -> 'fotos')
     or (new.details -> 'foto') is distinct from (old.details -> 'foto') then
    new.versions := coalesce(old.versions, '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
      'em', now(),
      'por', (select auth.uid()),
      'parecer', old.details -> 'parecer',
      'fotos', old.details -> 'fotos',
      'foto', old.details -> 'foto'
    ));
    new.edited_at := now();
    new.edited_by := (select auth.uid());
  else
    new.versions := old.versions; new.edited_at := old.edited_at; new.edited_by := old.edited_by;
  end if;

  return new;
end;
$f$;

drop trigger if exists historico_protege on asset_manager.asset_history_entries;
create trigger historico_protege
  before update or delete on asset_manager.asset_history_entries
  for each row execute function asset_manager.historico_protege();
drop trigger if exists asset_history_entries_updated_at on asset_manager.asset_history_entries;
create trigger asset_history_entries_updated_at before update on asset_manager.asset_history_entries
  for each row execute function asset_manager.set_updated_at();

alter table asset_manager.asset_history_entries enable row level security;
revoke all on asset_manager.asset_history_entries from public, anon;
grant select, insert, update on asset_manager.asset_history_entries to authenticated;
grant all on asset_manager.asset_history_entries to service_role;
revoke delete on asset_manager.asset_history_entries from authenticated; -- defesa em profundidade (os privilegios padrao do schema concedem DELETE)
revoke execute on function asset_manager.historico_protege() from public, anon, authenticated; -- gatilho: ninguem precisa executar direto

drop policy if exists asset_history_entries_read on asset_manager.asset_history_entries;
create policy asset_history_entries_read on asset_manager.asset_history_entries for select to authenticated
  using (
    asset_manager.is_admin()
    or (deleted_at is null and asset_manager.is_staff())
    or (deleted_at is null and exists (
          select 1
          from asset_manager.allocations al
          join asset_manager.assets a on a.id = al.asset_id
          where a.uid = asset_history_entries.asset_uid
            and al.is_current
            and al.details ->> 'employee_id' = (select auth.uid())::text
       ))
  );
drop policy if exists asset_history_entries_insert on asset_manager.asset_history_entries;
create policy asset_history_entries_insert on asset_manager.asset_history_entries for insert to authenticated
  with check (asset_manager.is_staff());
drop policy if exists asset_history_entries_update on asset_manager.asset_history_entries;
create policy asset_history_entries_update on asset_manager.asset_history_entries for update to authenticated
  using (asset_manager.is_admin()) with check (asset_manager.is_admin());

-- Copia de app_state['assetHistory'] (a linha original continua la, como backup).
insert into asset_manager.asset_history_entries (id, asset_uid, origem, termo_id, details, created_at)
select
  e ->> 'id',
  coalesce(e ->> 'asset_uid', ''),
  e ->> 'origem',
  nullif(e ->> 'termo_id', ''),
  e,
  case when (e ->> 'created_at') ~ '^\d{4}-\d{2}-\d{2}' then (e ->> 'created_at')::timestamptz else now() end
from asset_manager.app_state s
cross join lateral jsonb_array_elements(s.data) e
where s.collection = 'assetHistory' and jsonb_typeof(s.data) = 'array' and e ? 'id'
on conflict (id) do nothing;
