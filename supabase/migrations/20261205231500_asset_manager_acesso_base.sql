-- Spec 007 / Entrega A (tarefas T002 a T005) — base do controle de acesso por módulo e usuário.
-- Cria: catálogo de ações (acesso_acoes), exceções por pessoa (acesso_excecoes), trilha de auditoria imutável
-- (acesso_auditoria) e as funções perfil_de_nivel, perfil_base, pode, minhas_permissoes, acesso_listar_pessoas e
-- acesso_definir. NÃO altera nenhuma política existente: sem exceções gravadas, todos mantêm o acesso de hoje (FR12).
-- Perfil-base: vem do nível do perfil do portal (mesma regra de is_staff()/is_admin()). Na v1 as exceções só RETIRAM
-- ações abaixo do padrão do perfil (concedida sempre false, imposto por check). Padrões: specs/007-.../inventario-leituras.md.
-- Reversão (nada depende destas tabelas até a Fase 6):
--   drop function asset_manager.acesso_definir(uuid, text[]); drop function asset_manager.acesso_listar_pessoas();
--   drop function asset_manager.minhas_permissoes(); drop function asset_manager.pode(text);
--   drop function asset_manager.perfil_base(); drop function asset_manager.perfil_de_nivel(text);
--   drop table asset_manager.acesso_auditoria; drop table asset_manager.acesso_excecoes; drop table asset_manager.acesso_acoes;

-- ===== Catálogo =====
create table asset_manager.acesso_acoes (
  chave           text primary key,
  modulo          text not null,
  acao            text not null,
  rotulo          text not null,
  ordem           int  not null,
  padrao_tecnico  boolean not null default false,
  padrao_usuario  boolean not null default false,
  unique (modulo, acao),
  check (chave = modulo || '.' || acao)
);
alter table asset_manager.acesso_acoes enable row level security;
create policy "acesso_acoes_read" on asset_manager.acesso_acoes as permissive for select to authenticated using (true);
revoke all on asset_manager.acesso_acoes from public, anon, authenticated;
grant select on asset_manager.acesso_acoes to authenticated;

insert into asset_manager.acesso_acoes (chave, modulo, acao, rotulo, ordem, padrao_tecnico, padrao_usuario) values
  ('dashboard.visualizar',       'dashboard',     'visualizar',     'Visualizar',            10, true,  false),
  ('relatorios.visualizar',      'relatorios',    'visualizar',     'Visualizar',            20, true,  false),
  ('relatorios.exportar',        'relatorios',    'exportar',       'Exportar',              21, true,  false),
  ('ativos.visualizar',          'ativos',        'visualizar',     'Visualizar',            30, true,  true),
  ('ativos.cadastrar',           'ativos',        'cadastrar',      'Cadastrar',             31, true,  false),
  ('ativos.editar',              'ativos',        'editar',         'Editar',                32, true,  false),
  ('ativos.alterar_status',      'ativos',        'alterar_status', 'Alterar status',        33, true,  false),
  ('ativos.descartar',           'ativos',        'descartar',      'Descartar',             34, true,  false),
  ('ativos.etiqueta',            'ativos',        'etiqueta',       'Gerar etiqueta/QR',     35, true,  false),
  ('estoque.visualizar',         'estoque',       'visualizar',     'Visualizar',            40, true,  false),
  ('estoque.editar',             'estoque',       'editar',         'Editar',                41, true,  false),
  ('colaboradores.visualizar',   'colaboradores', 'visualizar',     'Visualizar',            50, true,  false),
  ('alocacoes.visualizar',       'alocacoes',     'visualizar',     'Visualizar',            60, true,  false),
  ('alocacoes.criar',            'alocacoes',     'criar',          'Criar',                 61, true,  false),
  ('alocacoes.encerrar',         'alocacoes',     'encerrar',       'Encerrar',              62, true,  false),
  ('termos.visualizar',          'termos',        'visualizar',     'Visualizar',            70, true,  true),
  ('termos.gerar',               'termos',        'gerar',          'Gerar',                 71, false, false),
  ('termos.assinar_baixar',      'termos',        'assinar_baixar', 'Assinar/Baixar',        72, true,  true),
  ('suporte.visualizar',         'suporte',       'visualizar',     'Visualizar',            80, true,  true),
  ('suporte.atender',            'suporte',       'atender',        'Atender/Responder',     81, true,  false),
  ('historico.visualizar',       'historico',     'visualizar',     'Visualizar',            90, true,  false),
  ('checklists.visualizar',      'checklists',    'visualizar',     'Visualizar',           100, true,  true),
  ('checklists.criar',           'checklists',    'criar',          'Criar',                101, true,  false),
  ('checklists.executar',        'checklists',    'executar',       'Executar',             102, true,  true),
  ('log.visualizar',             'log',           'visualizar',     'Visualizar',           110, false, false);

-- ===== Exceções por pessoa (v1: só retiram ações) =====
create table asset_manager.acesso_excecoes (
  user_id      uuid not null,
  acao         text not null references asset_manager.acesso_acoes (chave),
  concedida    boolean not null default false check (concedida = false),
  alterado_por uuid not null,
  alterado_em  timestamptz not null default now(),
  primary key (user_id, acao)
);
alter table asset_manager.acesso_excecoes enable row level security;
create policy "acesso_excecoes_read" on asset_manager.acesso_excecoes as permissive for select to authenticated
  using (user_id = (select auth.uid()) or asset_manager.is_admin());
revoke all on asset_manager.acesso_excecoes from public, anon, authenticated;
grant select on asset_manager.acesso_excecoes to authenticated;

-- ===== Auditoria imutável =====
create table asset_manager.acesso_auditoria (
  id          bigint generated always as identity primary key,
  alterado_em timestamptz not null default now(),
  autor_id    uuid not null,
  alvo_id     uuid not null,
  antes       jsonb not null,
  depois      jsonb not null
);
alter table asset_manager.acesso_auditoria enable row level security;
create policy "acesso_auditoria_read" on asset_manager.acesso_auditoria as permissive for select to authenticated
  using (asset_manager.is_admin());
revoke all on asset_manager.acesso_auditoria from public, anon, authenticated;
grant select on asset_manager.acesso_auditoria to authenticated;

create or replace function asset_manager.acesso_auditoria_imutavel()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'a trilha de auditoria de acessos é imutável' using errcode = '42501';
end $$;
create trigger acesso_auditoria_imutavel before update or delete on asset_manager.acesso_auditoria
  for each row execute function asset_manager.acesso_auditoria_imutavel();
revoke all on function asset_manager.acesso_auditoria_imutavel() from public, anon, authenticated;

-- ===== Funções =====
-- Mesma regra de is_admin()/is_staff(): nível com "admin" é administrador; "técnico"/"suporte" é técnico; o resto é usuário.
create or replace function asset_manager.perfil_de_nivel(p_level text)
returns text language sql immutable set search_path = '' as $$
  select case
    when coalesce(p_level, '') ~* 'admin'              then 'admin'
    when coalesce(p_level, '') ~* '(t[eé]cnic|suporte)' then 'tecnico'
    else 'usuario' end;
$$;

create or replace function asset_manager.perfil_base()
returns text language sql stable security definer set search_path = '' as $$
  select asset_manager.perfil_de_nivel(
    (select p.level from public.profiles p where p.id = (select auth.uid())));
$$;

create or replace function asset_manager.pode(p_acao text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case asset_manager.perfil_base()
      when 'admin'   then true
      when 'tecnico' then a.padrao_tecnico
      else a.padrao_usuario
    end and (
      asset_manager.perfil_base() = 'admin'
      or not exists (select 1 from asset_manager.acesso_excecoes e
                     where e.user_id = (select auth.uid()) and e.acao = a.chave and not e.concedida)
    )
    from asset_manager.acesso_acoes a where a.chave = p_acao
  ), false);
$$;

create or replace function asset_manager.minhas_permissoes()
returns text[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(a.chave order by a.ordem) filter (where asset_manager.pode(a.chave)), '{}'::text[])
  from asset_manager.acesso_acoes a;
$$;

create or replace function asset_manager.acesso_listar_pessoas()
returns table (user_id uuid, nome text, email text, departamento text, nivel text, perfil_base text, ativo boolean, retiradas text[])
language plpgsql stable security definer set search_path = '' as $$
begin
  if not asset_manager.is_admin() then
    raise exception 'sem permissão' using errcode = '42501';
  end if;
  return query
    select p.id, p.name, p.email, p.department, p.level,
           asset_manager.perfil_de_nivel(p.level), coalesce(p.is_active, true),
           coalesce((select array_agg(e.acao order by e.acao collate "C") from asset_manager.acesso_excecoes e
                     where e.user_id = p.id and not e.concedida), '{}'::text[])
    from public.profiles p
    where coalesce(p.is_placeholder, false) = false
    order by p.name;
end $$;

create or replace function asset_manager.acesso_definir(p_alvo uuid, p_retiradas text[])
returns void language plpgsql security definer set search_path = '' as $$
declare
  autor    uuid := (select auth.uid());
  v_level  text;
  v_perfil text;
  v_ret    text[];
  v_antes  text[];
  v_invalida text;
begin
  if not asset_manager.is_admin() then
    raise exception 'sem permissão' using errcode = '42501';
  end if;
  if p_alvo is null or p_alvo = autor then
    raise exception 'não é permitido alterar o próprio acesso' using errcode = '42501';
  end if;
  select p.level into v_level from public.profiles p where p.id = p_alvo;
  if not found then
    raise exception 'pessoa não encontrada' using errcode = '22023';
  end if;
  v_perfil := asset_manager.perfil_de_nivel(v_level);
  if v_perfil = 'admin' then
    raise exception 'administrador tem acesso total e não é editável' using errcode = '42501';
  end if;

  -- só pode retirar ação que o perfil do alvo tem por padrão (v1: sem concessão acima do padrão)
  select string_agg(x, ', ') into v_invalida
  from unnest(coalesce(p_retiradas, '{}'::text[])) x
  where not exists (select 1 from asset_manager.acesso_acoes a
                    where a.chave = x and case v_perfil when 'tecnico' then a.padrao_tecnico else a.padrao_usuario end);
  if v_invalida is not null then
    raise exception 'ação inexistente ou fora do perfil: %', v_invalida using errcode = '22023';
  end if;

  -- Visualizar retirado retira todas as ações do módulo que o perfil tem
  select coalesce(array_agg(a.chave order by a.chave collate "C"), '{}'::text[]) into v_ret
  from asset_manager.acesso_acoes a
  where case v_perfil when 'tecnico' then a.padrao_tecnico else a.padrao_usuario end
    and (a.chave = any (coalesce(p_retiradas, '{}'::text[]))
         or (a.modulo || '.visualizar') = any (coalesce(p_retiradas, '{}'::text[])));

  select coalesce(array_agg(e.acao order by e.acao collate "C"), '{}'::text[]) into v_antes
  from asset_manager.acesso_excecoes e where e.user_id = p_alvo;
  if v_antes = v_ret then return; end if;

  delete from asset_manager.acesso_excecoes where user_id = p_alvo;
  insert into asset_manager.acesso_excecoes (user_id, acao, concedida, alterado_por)
    select p_alvo, x, false, autor from unnest(v_ret) x;
  insert into asset_manager.acesso_auditoria (autor_id, alvo_id, antes, depois)
    values (autor, p_alvo, to_jsonb(v_antes), to_jsonb(v_ret));
end $$;

-- Execução: só usuários autenticados (as funções internas validam o papel).
revoke all on function asset_manager.perfil_de_nivel(text)           from public, anon;
revoke all on function asset_manager.perfil_base()                   from public, anon;
revoke all on function asset_manager.pode(text)                      from public, anon;
revoke all on function asset_manager.minhas_permissoes()             from public, anon;
revoke all on function asset_manager.acesso_listar_pessoas()         from public, anon;
revoke all on function asset_manager.acesso_definir(uuid, text[])    from public, anon;
grant execute on function asset_manager.perfil_de_nivel(text)        to authenticated;
grant execute on function asset_manager.perfil_base()                to authenticated;
grant execute on function asset_manager.pode(text)                   to authenticated;
grant execute on function asset_manager.minhas_permissoes()          to authenticated;
grant execute on function asset_manager.acesso_listar_pessoas()      to authenticated;
grant execute on function asset_manager.acesso_definir(uuid, text[]) to authenticated;
