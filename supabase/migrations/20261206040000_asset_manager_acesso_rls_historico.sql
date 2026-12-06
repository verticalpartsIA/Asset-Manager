-- Spec 007 / Entrega D (T030) — impõe no servidor o controle de acesso do módulo HISTÓRICO (asset_history_entries).
-- Políticas RESTRITIVAS: somam-se (AND) às permissivas atuais; nenhuma política existente é removida ou alterada, e a
-- spec 006 não é afrouxada (restritiva só estreita: editar/excluir segue só do Administrador, via política e gatilho atuais).
-- Por que acao_retirada() e não pode(): o Usuário (Colaborador/Líder) NÃO tem historico.visualizar no padrão (a tela
-- Histórico é escondida dele), mas o servidor hoje o deixa ler o histórico do ativo que tem alocado (inventário §2).
-- Exigir pode() quebraria esse acesso (FR12). acao_retirada() só é true quando o perfil TEM a ação por padrão e ela foi
-- retirada por exceção; sem exceção gravada o comportamento é idêntico ao de hoje.
--   Leitura  : bloqueada se historico.visualizar foi retirado.
--   Inserção : bloqueada se historico.visualizar foi retirado (Visualizar retirado tira o módulo inteiro).
-- Reversão: drop policy acesso_historico_read on asset_manager.asset_history_entries;
--           drop policy acesso_historico_insert on asset_manager.asset_history_entries;
--           drop function asset_manager.acao_retirada(text);

create or replace function asset_manager.acao_retirada(p_acao text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case asset_manager.perfil_base()
             when 'admin'   then false
             when 'tecnico' then a.padrao_tecnico
             else a.padrao_usuario
           end
           and exists (select 1 from asset_manager.acesso_excecoes e
                       where e.user_id = (select auth.uid()) and e.acao = a.chave and not e.concedida)
    from asset_manager.acesso_acoes a where a.chave = p_acao
  ), false);
$$;
revoke all on function asset_manager.acao_retirada(text) from public, anon;
grant execute on function asset_manager.acao_retirada(text) to authenticated;

create policy acesso_historico_read on asset_manager.asset_history_entries as restrictive for select to authenticated
  using (not (select asset_manager.acao_retirada('historico.visualizar')));

create policy acesso_historico_insert on asset_manager.asset_history_entries as restrictive for insert to authenticated
  with check (not (select asset_manager.acao_retirada('historico.visualizar')));
