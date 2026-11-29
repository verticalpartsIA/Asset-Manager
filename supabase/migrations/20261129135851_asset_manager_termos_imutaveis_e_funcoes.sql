-- Lote 8 / migration 1 de 3 — ISSUE-014 (itens técnicos) e ISSUE-016.
-- 1) Termo já assinado não pode mais ser alterado nem apagado (nem por staff).
-- 2) authenticated perde o DELETE em termo_assinaturas (o app só insere, cancela e lê).
-- 3) Funções internas do schema deixam de ser executáveis por PUBLIC (as RPCs públicas são
--    SECURITY DEFINER e seguem chamando-as como dono). Funções novas também nascem sem EXECUTE para PUBLIC.
-- 4) Limpeza diária de termo_tentativas_invalidas (> 1 dia) e limpeza imediata.
-- Reversão: ver runbook-lote-8.md (drop trigger/função; grant delete; grant execute to public; cron.unschedule).

create or replace function asset_manager.termo_assinatura_imutavel()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.status = 'assinado' then
    raise exception 'Termo assinado não pode ser alterado nem apagado.' using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists termo_assinatura_imutavel on asset_manager.termo_assinaturas;
create trigger termo_assinatura_imutavel
  before update or delete on asset_manager.termo_assinaturas
  for each row execute function asset_manager.termo_assinatura_imutavel();

revoke delete on asset_manager.termo_assinaturas from authenticated;

revoke execute on function asset_manager._termo_ip() from public;
revoke execute on function asset_manager._termo_hash(text) from public;
revoke execute on function asset_manager._termo_bloqueado(text) from public;
revoke execute on function asset_manager.set_updated_at() from public;
revoke execute on function asset_manager.termo_assinatura_imutavel() from public;

alter default privileges for role postgres in schema asset_manager revoke execute on functions from public;

create or replace function asset_manager.limpar_termo_tentativas()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from asset_manager.termo_tentativas_invalidas where criado_em < now() - interval '1 day';
$$;
revoke execute on function asset_manager.limpar_termo_tentativas() from public;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('am_limpar_termo_tentativas', '17 3 * * *', 'select asset_manager.limpar_termo_tentativas()');
  end if;
end;
$$;

select asset_manager.limpar_termo_tentativas();
