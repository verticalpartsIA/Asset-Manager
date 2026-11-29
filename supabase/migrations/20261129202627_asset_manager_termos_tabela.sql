-- Spec 006 / M2 de 7 — termos em tabela POR REGISTRO, com RLS por perfil (FR01-FR04, FR08, FR09, FR12).
--   Administrador : le tudo (inclusive excluidos), cria, edita e exclui logicamente.
--   Tecnico       : le os termos nao excluidos (como hoje); nao grava.
--   Colaborador   : le so os proprios termos nao excluidos (colaborador_id = auth.uid()).
--   Termo assinado: imutavel (status 'assinado' OU assinatura 'assinado' em termo_assinaturas); nem exclusao logica.
--                   Excecoes: preencher colaborador_id quando estava nulo (vinculo administrativo de termo legado) e a
--                   sincronizacao que leva o termo de 'enviado' a 'assinado' quando a assinatura ja chegou pelo link.
--   Delete fisico : proibido; so a purga (M6) apaga, e so excluido vencido e nao assinado.
--   CPF/telefone  : validados no servidor, somente quando o valor mudou (nao trava dado legado nem outros campos).
-- Copia os termos hoje guardados em app_state['termos'] SEM apagar a origem (backup). Idempotente.
-- Ordem: depois de M1. Pre-requisito: 20261002163713 (termo_assinaturas) aplicada.
-- Reversao (so se ainda nao houver termo novo gravado so na tabela, ou depois de exportar):
--   drop view asset_manager.termos_dados_invalidos; drop table asset_manager.termos;
--   drop function asset_manager.termos_protege();

create table if not exists asset_manager.termos (
  id              text primary key,
  colaborador_id  uuid,                       -- profile do colaborador; base da visibilidade (FR04)
  status          text,
  details         jsonb not null,             -- objeto do termo como o app usa hoje
  deleted_at      timestamptz,
  deleted_by      uuid,
  delete_reason   text,
  retain_until    timestamptz,                -- deleted_at + 5 anos (FR12)
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists termos_colaborador_idx on asset_manager.termos (colaborador_id);
create index if not exists termos_status_idx on asset_manager.termos (status);
create index if not exists termos_retencao_idx on asset_manager.termos (retain_until) where deleted_at is not null;

create or replace function asset_manager.termos_protege()
returns trigger
language plpgsql
security definer
set search_path = ''
as $f$
declare
  v_assinado boolean;
  v_assinatura boolean;
  v_doc text;
  v_tel text;
  v_doc_antigo text;
  v_tel_antigo text;
begin
  if tg_op = 'DELETE' then
    -- so a purga (M6) apaga: excluido, vencido e nunca assinado
    if coalesce(current_setting('asset_manager.purga', true), '') = 'on'
       and old.deleted_at is not null and old.retain_until is not null and old.retain_until < now()
       and coalesce(old.status, '') <> 'assinado'
       and not exists (select 1 from asset_manager.termo_assinaturas a where a.termo_id = old.id and a.status = 'assinado')
    then
      return old;
    end if;
    raise exception 'Termo não pode ser apagado.' using errcode = '42501';
  end if;

  if tg_op = 'UPDATE' then
    v_assinado := coalesce(old.status, '') = 'assinado';
    v_assinatura := exists (select 1 from asset_manager.termo_assinaturas a where a.termo_id = old.id and a.status = 'assinado');
    if v_assinado or v_assinatura then
      if old.colaborador_id is null and new.colaborador_id is not null
         and (to_jsonb(new) - 'colaborador_id' - 'updated_at') = (to_jsonb(old) - 'colaborador_id' - 'updated_at') then
        return new; -- vinculo administrativo: nao toca em nenhum dado assinado
      end if;
      if not v_assinado and v_assinatura and new.status = 'assinado' and new.deleted_at is null and old.deleted_at is null then
        return new; -- sincronizacao: a assinatura chegou pelo link e o termo passa a 'assinado' (unica mudanca permitida)
      end if;
      raise exception 'Termo assinado não pode ser alterado nem excluído.' using errcode = '42501';
    end if;

    if new.deleted_at is not null and old.deleted_at is null then
      if coalesce(btrim(new.delete_reason), '') = '' then
        raise exception 'Informe o motivo da exclusão.' using errcode = '23514';
      end if;
      new.deleted_at := now();
      new.deleted_by := (select auth.uid());
      new.retain_until := new.deleted_at + interval '5 years';
    elsif old.deleted_at is not null and new.deleted_at is null then
      raise exception 'Termo excluído não pode ser restaurado.' using errcode = '42501';
    elsif old.deleted_at is not null then
      new.deleted_at := old.deleted_at; new.deleted_by := old.deleted_by;
      new.delete_reason := old.delete_reason; new.retain_until := old.retain_until;
    end if;
  end if;

  -- validacao de CPF e telefone: so o que mudou (e nunca durante a copia de dados legados)
  if coalesce(current_setting('asset_manager.migracao', true), '') <> 'on' then
    if tg_op = 'UPDATE' then
      v_doc_antigo := nullif(btrim(old.details ->> 'colaborador_documento'), '');
      v_tel_antigo := nullif(btrim(old.details ->> 'colaborador_telefone'), '');
    end if; -- no INSERT os valores antigos ficam nulos: todo valor preenchido e validado
    v_doc := nullif(btrim(new.details ->> 'colaborador_documento'), '');
    if v_doc is not null and v_doc is distinct from v_doc_antigo and not asset_manager.cpf_valido(v_doc) then
      raise exception 'CPF inválido' using errcode = '23514';
    end if;
    v_tel := nullif(btrim(new.details ->> 'colaborador_telefone'), '');
    if v_tel is not null and v_tel is distinct from v_tel_antigo and not asset_manager.telefone_br_valido(v_tel) then
      raise exception 'Telefone inválido' using errcode = '23514';
    end if;
  end if;

  return new;
end;
$f$;

drop trigger if exists termos_protege on asset_manager.termos;
create trigger termos_protege
  before insert or update or delete on asset_manager.termos
  for each row execute function asset_manager.termos_protege();
drop trigger if exists termos_updated_at on asset_manager.termos;
create trigger termos_updated_at before update on asset_manager.termos
  for each row execute function asset_manager.set_updated_at();

alter table asset_manager.termos enable row level security;
revoke all on asset_manager.termos from public, anon;
grant select, insert, update on asset_manager.termos to authenticated;
grant all on asset_manager.termos to service_role;
revoke delete on asset_manager.termos from authenticated; -- defesa em profundidade (os privilegios padrao do schema concedem DELETE)
-- A funcao do gatilho nao precisa ser executavel por ninguem (aplicada em producao como migration complementar
-- 20261129203935_asset_manager_termos_protege_revoke_execute).
revoke execute on function asset_manager.termos_protege() from public, anon, authenticated;

drop policy if exists termos_read on asset_manager.termos;
create policy termos_read on asset_manager.termos for select to authenticated
  using (
    asset_manager.is_admin()
    or (deleted_at is null and asset_manager.is_staff())
    or (deleted_at is null and colaborador_id = (select auth.uid()))
  );
drop policy if exists termos_insert on asset_manager.termos;
create policy termos_insert on asset_manager.termos for insert to authenticated
  with check (asset_manager.is_admin());
drop policy if exists termos_update on asset_manager.termos;
create policy termos_update on asset_manager.termos for update to authenticated
  using (asset_manager.is_admin()) with check (asset_manager.is_admin());

-- Termos com CPF/telefone fora do padrao, para o Administrador corrigir (assinados so sinalizados).
create or replace view asset_manager.termos_dados_invalidos
with (security_invoker = true) as
select
  t.id,
  t.colaborador_id,
  t.status,
  (t.status = 'assinado') as assinado,
  t.details ->> 'colaborador_nome' as colaborador_nome,
  t.details ->> 'colaborador_documento' as documento,
  t.details ->> 'colaborador_telefone' as telefone,
  (nullif(btrim(t.details ->> 'colaborador_documento'), '') is not null
     and not asset_manager.cpf_valido(t.details ->> 'colaborador_documento')) as cpf_invalido,
  (nullif(btrim(t.details ->> 'colaborador_telefone'), '') is not null
     and not asset_manager.telefone_br_valido(t.details ->> 'colaborador_telefone')) as telefone_invalido
from asset_manager.termos t
where t.deleted_at is null
  and (
    (nullif(btrim(t.details ->> 'colaborador_documento'), '') is not null
       and not asset_manager.cpf_valido(t.details ->> 'colaborador_documento'))
    or (nullif(btrim(t.details ->> 'colaborador_telefone'), '') is not null
       and not asset_manager.telefone_br_valido(t.details ->> 'colaborador_telefone'))
  );
revoke all on asset_manager.termos_dados_invalidos from public, anon;
grant select on asset_manager.termos_dados_invalidos to authenticated;

-- Copia dos termos de app_state (a linha original continua la, como backup). Sem validacao de CPF/telefone.
do $copia$
begin
  perform set_config('asset_manager.migracao', 'on', true); -- no mesmo bloco/transacao do INSERT
  insert into asset_manager.termos (id, colaborador_id, status, details, created_at)
  select
    e ->> 'id',
    coalesce(
      case when (e ->> 'colaborador_id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
           then (e ->> 'colaborador_id')::uuid end,
      (select p.id from public.profiles p
        where nullif(btrim(e ->> 'colaborador_email'), '') is not null
          and lower(p.email) = lower(btrim(e ->> 'colaborador_email'))
        limit 1)
    ),
    e ->> 'status',
    e,
    case when (e ->> 'criado_em') ~ '^\d{4}-\d{2}-\d{2}' then (e ->> 'criado_em')::timestamptz else now() end
  from asset_manager.app_state s
  cross join lateral jsonb_array_elements(s.data) e
  where s.collection = 'termos' and jsonb_typeof(s.data) = 'array' and e ? 'id'
  on conflict (id) do nothing;
  perform set_config('asset_manager.migracao', 'off', true);
end;
$copia$;
