-- Spec 007 / Entrega D (T028) — impõe no servidor o controle de acesso do módulo CHECKLISTS.
-- Os checklists vivem na coleção 'checklists' do app_state (as tabelas checklists/checklist_items/checklist_signatures
-- estão vazias e fora de uso — inventario-leituras.md §1 e regra 1), então a imposição é por coleção.
-- Políticas RESTRITIVAS: somam-se (AND) às permissivas atuais; nenhuma política existente é removida ou alterada.
-- Sem exceção gravada, pode() devolve o padrão do perfil e o comportamento é idêntico ao de hoje (FR12).
--   Leitura  : exige checklists.visualizar.
--   Escrita  : exige checklists.criar OU checklists.executar. Criar e executar gravam na MESMA linha (a coleção inteira
--              é um JSONB), então o banco não consegue separá-las; a separação fica na tela (limitação documentada).
--   Exclusão : exige checklists.criar (e a política atual já limita a equipe).
-- Reversão: drop policy acesso_checklists_{read,insert,update,delete} on asset_manager.app_state;

create policy acesso_checklists_read on asset_manager.app_state as restrictive for select to authenticated
  using (collection <> 'checklists' or (select asset_manager.pode('checklists.visualizar')));

create policy acesso_checklists_insert on asset_manager.app_state as restrictive for insert to authenticated
  with check (collection <> 'checklists'
    or (select asset_manager.pode('checklists.criar')) or (select asset_manager.pode('checklists.executar')));

create policy acesso_checklists_update on asset_manager.app_state as restrictive for update to authenticated
  using (collection <> 'checklists'
    or (select asset_manager.pode('checklists.criar')) or (select asset_manager.pode('checklists.executar')))
  with check (collection <> 'checklists'
    or (select asset_manager.pode('checklists.criar')) or (select asset_manager.pode('checklists.executar')));

create policy acesso_checklists_delete on asset_manager.app_state as restrictive for delete to authenticated
  using (collection <> 'checklists' or (select asset_manager.pode('checklists.criar')));
