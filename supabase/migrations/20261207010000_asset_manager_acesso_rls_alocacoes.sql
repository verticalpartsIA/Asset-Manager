-- Spec 007 / Entrega D (T032) — impõe no servidor o controle de acesso do módulo ALOCAÇÕES (tabela allocations).
-- Políticas RESTRITIVAS: somam-se (AND) às permissivas atuais; nenhuma política existente é removida ou alterada.
-- Usa acao_retirada() (migração 20261206040000): só é true quando o perfil TEM a ação por padrão e ela foi retirada por
-- exceção. Assim o Usuário continua lendo a própria alocação vigente sem ter alocacoes.visualizar no padrão (FR12), e
-- sem exceção gravada o comportamento é idêntico ao de hoje.
-- O cliente grava só o que mudou: alocação nova = INSERT; encerrar/devolver = UPDATE (is_current/returned_at).
--   Leitura  : bloqueada se alocacoes.visualizar foi retirado.
--   Inserção : bloqueada se alocacoes.criar foi retirado.
--   Alteração: bloqueada se alocacoes.encerrar foi retirado.
--   Exclusão : bloqueada se criar OU encerrar foi retirado (excluir é mais forte que qualquer um dos dois).
-- Reversão: drop policy acesso_alocacoes_{read,insert,update,delete} on asset_manager.allocations;

create policy acesso_alocacoes_read on asset_manager.allocations as restrictive for select to authenticated
  using (not (select asset_manager.acao_retirada('alocacoes.visualizar')));

create policy acesso_alocacoes_insert on asset_manager.allocations as restrictive for insert to authenticated
  with check (not (select asset_manager.acao_retirada('alocacoes.criar')));

create policy acesso_alocacoes_update on asset_manager.allocations as restrictive for update to authenticated
  using (not (select asset_manager.acao_retirada('alocacoes.encerrar')))
  with check (not (select asset_manager.acao_retirada('alocacoes.encerrar')));

create policy acesso_alocacoes_delete on asset_manager.allocations as restrictive for delete to authenticated
  using (not (select asset_manager.acao_retirada('alocacoes.criar')) and not (select asset_manager.acao_retirada('alocacoes.encerrar')));
