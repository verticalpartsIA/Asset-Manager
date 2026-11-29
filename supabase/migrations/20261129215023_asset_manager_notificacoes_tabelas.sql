-- Spec 006 / M4 de 7 — notificacoes em tabela por registro + leituras POR USUARIO (FR06, FR07, FR09).
--   audience 'equipe'  : so Administrador e Tecnico (alertas de estoque).
--   audience 'todos'   : qualquer autenticado, como hoje (checklist, SLA...).
--   audience 'usuario' : um usuario especifico (user_id) — base para notificacoes pessoais futuras.
--   Lida/Limpar valem por usuario (notificacao_leituras): um usuario nao altera o que o outro ve.
--   O colaborador pode GERAR a notificacao de ciencia de checklist (audience 'todos', tipo 'checklist'), como hoje.
-- Copia de app_state['notifications'] SEM apagar a origem; 'estoque' -> equipe, demais -> todos; todas como nao lidas
-- (o 'read' antigo era global e nao da para atribuir a cada usuario). Idempotente.
-- Ordem: depois de M1. Reversao: drop table asset_manager.notificacao_leituras; drop table asset_manager.notificacoes;

create table if not exists asset_manager.notificacoes (
  id          text primary key,
  tipo        text,
  audience    text not null default 'todos' check (audience in ('equipe', 'todos', 'usuario')),
  user_id     uuid,
  details     jsonb not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  check ((audience = 'usuario') = (user_id is not null))
);
create index if not exists notificacoes_audience_idx on asset_manager.notificacoes (audience, created_at desc);
create index if not exists notificacoes_user_idx on asset_manager.notificacoes (user_id) where user_id is not null;

create table if not exists asset_manager.notificacao_leituras (
  notificacao_id  text not null references asset_manager.notificacoes(id) on delete cascade,
  user_id         uuid not null,
  lida_em         timestamptz,
  limpa_em        timestamptz,
  primary key (notificacao_id, user_id)
);

drop trigger if exists notificacoes_updated_at on asset_manager.notificacoes;
create trigger notificacoes_updated_at before update on asset_manager.notificacoes
  for each row execute function asset_manager.set_updated_at();

alter table asset_manager.notificacoes enable row level security;
alter table asset_manager.notificacao_leituras enable row level security;
revoke all on asset_manager.notificacoes from public, anon;
revoke all on asset_manager.notificacao_leituras from public, anon;
grant select, insert, update, delete on asset_manager.notificacoes to authenticated;
grant select, insert, update, delete on asset_manager.notificacao_leituras to authenticated;
grant all on asset_manager.notificacoes to service_role;
grant all on asset_manager.notificacao_leituras to service_role;

drop policy if exists notificacoes_read on asset_manager.notificacoes;
create policy notificacoes_read on asset_manager.notificacoes for select to authenticated
  using (
    audience = 'todos'
    or (audience = 'equipe' and asset_manager.is_staff())
    or (audience = 'usuario' and user_id = (select auth.uid()))
  );
drop policy if exists notificacoes_insert on asset_manager.notificacoes;
create policy notificacoes_insert on asset_manager.notificacoes for insert to authenticated
  with check (
    asset_manager.is_staff()
    or (audience = 'todos' and tipo = 'checklist')
    or (audience = 'usuario' and user_id = (select auth.uid()))
  );
drop policy if exists notificacoes_update on asset_manager.notificacoes;
create policy notificacoes_update on asset_manager.notificacoes for update to authenticated
  using (asset_manager.is_staff()) with check (asset_manager.is_staff());
drop policy if exists notificacoes_delete on asset_manager.notificacoes;
create policy notificacoes_delete on asset_manager.notificacoes for delete to authenticated
  using (asset_manager.is_staff() and audience in ('equipe', 'todos'));

drop policy if exists notificacao_leituras_own on asset_manager.notificacao_leituras;
create policy notificacao_leituras_own on asset_manager.notificacao_leituras for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

insert into asset_manager.notificacoes (id, tipo, audience, user_id, details, created_at)
select
  e ->> 'id',
  e ->> 'type',
  case when e ->> 'type' = 'estoque' then 'equipe' else 'todos' end,
  null,
  e,
  case when (e ->> 'created_at') ~ '^\d{4}-\d{2}-\d{2}' then (e ->> 'created_at')::timestamptz else now() end
from asset_manager.app_state s
cross join lateral jsonb_array_elements(s.data) e
where s.collection = 'notifications' and jsonb_typeof(s.data) = 'array' and e ? 'id'
on conflict (id) do nothing;
