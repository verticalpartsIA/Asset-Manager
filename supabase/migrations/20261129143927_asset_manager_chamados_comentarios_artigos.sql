-- ATENCAO: o schema ja tinha tickets/ticket_messages/ticket_attachments/knowledge_articles (legado, vazios, nao usados);
-- por isso as tabelas novas levam o prefixo support_ e o legado nao e tocado.
-- Lote 6 (ISSUE-003 / SYNC-Q2 / R2-Q8): chamados, comentarios e artigos em tabelas POR REGISTRO,
-- com a visibilidade garantida no banco (nao so na tela).
--   tickets          : staff ve todos; o solicitante ve os dele; o gestor direto (profiles.manager_id) ve os da equipe.
--   ticket_comments  : staff ve todos; solicitante e gestor so os NAO internos, e so de chamados que ja enxergam.
--   tickets_trash    : lixeira, so staff.
--   articles         : leitura para qualquer autenticado; escrita so staff.
--   next_ticket_id() : numero do chamado vindo de uma sequencia (resolve ISSUE-018 entre navegadores).
-- Tambem tira tickets/ticketsTrash/comments da escrita aberta do app_state e restringe a leitura deles a staff
-- (o cliente novo nao usa mais o app_state para estas colecoes).
--
-- REVERSAO (exige CONFIRMO_DESTRUTIVO; so se ainda nao houver dado real nas tabelas, ou depois de exporta-lo):
--   drop table asset_manager.support_ticket_comments, asset_manager.support_tickets, asset_manager.support_tickets_trash, asset_manager.support_articles;
--   drop function asset_manager.next_ticket_id(); drop function asset_manager.sees_requester(uuid);
--   drop sequence asset_manager.ticket_seq;
--   -- recriar am_state_read/insert/update como em 20261129135922 (lista com 'tickets','ticketsTrash','comments').

create sequence if not exists asset_manager.ticket_seq;

create or replace function asset_manager.next_ticket_id() returns text
language sql security definer set search_path = '' as $f$
  select 'TK-' || lpad(nextval('asset_manager.ticket_seq')::text, 3, '0');
$f$;

-- O solicitante e o proprio usuario ou alguem da equipe dele (gestor direto, public.profiles.manager_id).
create or replace function asset_manager.sees_requester(p_requester uuid) returns boolean
language sql stable security definer set search_path = '' as $f$
  select p_requester is not null and (
    p_requester = (select auth.uid())
    or exists (select 1 from public.profiles p where p.id = p_requester and p.manager_id = (select auth.uid()))
  );
$f$;

create table if not exists asset_manager.support_tickets (
  id text primary key check (id ~ '^TK-[0-9]{3,}$'),
  requester_id uuid,
  status text,
  details jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists support_tickets_requester_idx on asset_manager.support_tickets (requester_id);

create table if not exists asset_manager.support_tickets_trash (
  id text primary key,
  requester_id uuid,
  details jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists asset_manager.support_ticket_comments (
  id text primary key,
  ticket_id text not null,          -- sem FK de proposito: o chamado vai e volta da lixeira e o comentario acompanha
  author_uid uuid,
  is_internal boolean not null default false,
  details jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists support_ticket_comments_ticket_idx on asset_manager.support_ticket_comments (ticket_id);

create table if not exists asset_manager.support_articles (
  id text primary key,
  details jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

do $f$ declare t text; begin
  foreach t in array array['support_tickets','support_tickets_trash','support_ticket_comments','support_articles'] loop
    execute format('drop trigger if exists %I on asset_manager.%I', t || '_updated_at', t);
    execute format('create trigger %I before update on asset_manager.%I for each row execute function asset_manager.set_updated_at()', t || '_updated_at', t);
    execute format('alter table asset_manager.%I enable row level security', t);
    execute format('revoke all on asset_manager.%I from public, anon', t);
    execute format('grant select, insert, update, delete on asset_manager.%I to authenticated', t);
    execute format('grant all on asset_manager.%I to service_role', t);
  end loop;
end $f$;

drop policy if exists tickets_read on asset_manager.support_tickets;
create policy tickets_read on asset_manager.support_tickets for select to authenticated
  using (asset_manager.is_staff() or asset_manager.sees_requester(requester_id));
drop policy if exists tickets_insert on asset_manager.support_tickets;
create policy tickets_insert on asset_manager.support_tickets for insert to authenticated
  with check (asset_manager.is_staff() or requester_id = (select auth.uid()));
drop policy if exists tickets_update on asset_manager.support_tickets;
create policy tickets_update on asset_manager.support_tickets for update to authenticated
  using (asset_manager.is_staff()) with check (asset_manager.is_staff());
drop policy if exists tickets_delete on asset_manager.support_tickets;
create policy tickets_delete on asset_manager.support_tickets for delete to authenticated using (asset_manager.is_staff());

drop policy if exists tickets_trash_staff on asset_manager.support_tickets_trash;
create policy tickets_trash_staff on asset_manager.support_tickets_trash for all to authenticated
  using (asset_manager.is_staff()) with check (asset_manager.is_staff());

drop policy if exists ticket_comments_read on asset_manager.support_ticket_comments;
create policy ticket_comments_read on asset_manager.support_ticket_comments for select to authenticated
  using (asset_manager.is_staff()
         or (not is_internal and exists (select 1 from asset_manager.support_tickets t where t.id = support_ticket_comments.ticket_id)));
drop policy if exists ticket_comments_insert on asset_manager.support_ticket_comments;
create policy ticket_comments_insert on asset_manager.support_ticket_comments for insert to authenticated
  with check (asset_manager.is_staff()
              or (not is_internal and author_uid = (select auth.uid())
                  and exists (select 1 from asset_manager.support_tickets t where t.id = support_ticket_comments.ticket_id)));
drop policy if exists ticket_comments_update on asset_manager.support_ticket_comments;
create policy ticket_comments_update on asset_manager.support_ticket_comments for update to authenticated
  using (asset_manager.is_staff()) with check (asset_manager.is_staff());
drop policy if exists ticket_comments_delete on asset_manager.support_ticket_comments;
create policy ticket_comments_delete on asset_manager.support_ticket_comments for delete to authenticated using (asset_manager.is_staff());

drop policy if exists articles_read on asset_manager.support_articles;
create policy articles_read on asset_manager.support_articles for select to authenticated using (true);
drop policy if exists articles_write on asset_manager.support_articles;
create policy articles_write on asset_manager.support_articles for all to authenticated
  using (asset_manager.is_staff()) with check (asset_manager.is_staff());

revoke execute on function asset_manager.next_ticket_id() from public, anon;
grant execute on function asset_manager.next_ticket_id() to authenticated;
revoke execute on function asset_manager.sees_requester(uuid) from public, anon;
grant execute on function asset_manager.sees_requester(uuid) to authenticated;

-- app_state: estas colecoes saem da escrita aberta e a leitura delas passa a ser so de staff.
drop policy if exists am_state_read on asset_manager.app_state;
create policy am_state_read on asset_manager.app_state as permissive for select to authenticated
  using (collection <> all (array['termos','tickets','ticketsTrash','comments','articles']) or asset_manager.is_staff());
drop policy if exists am_state_insert on asset_manager.app_state;
create policy am_state_insert on asset_manager.app_state as permissive for insert to authenticated
  with check (asset_manager.is_staff() or collection = any (array['notifications','notifDedup','checklists','systemLog','emailQueue','dashboardOrder']));
drop policy if exists am_state_update on asset_manager.app_state;
create policy am_state_update on asset_manager.app_state as permissive for update to authenticated
  using (asset_manager.is_staff() or collection = any (array['notifications','notifDedup','checklists','systemLog','emailQueue','dashboardOrder']))
  with check (asset_manager.is_staff() or collection = any (array['notifications','notifDedup','checklists','systemLog','emailQueue','dashboardOrder']));
