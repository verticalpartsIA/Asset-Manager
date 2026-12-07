-- Teste da Spec 007 / Entrega A (migração 20261205231500: catálogo de ações, exceções, auditoria e funções de acesso).
-- NÃO deixa nada: tudo roda numa transação que termina em ROLLBACK, depois de imprimir uma linha por verificação.
-- Rode num banco/branch com a migração aplicada (psql -f). Cria perfis de mentira (ids fixos) dentro da transação.
-- Esperado: falhas = 0.
begin;
create temp table t_res(ordem serial, teste text, ok boolean, detalhe text);
grant all on t_res to public; grant usage on sequence t_res_ordem_seq to public;

insert into public.profiles(id, name, email, level) values
  ('00000000-0000-0000-0000-0000000000a1', 'Admin A',  'a1@t.test', 'Administrador'),
  ('00000000-0000-0000-0000-0000000000a3', 'Admin B',  'a3@t.test', 'Administrador'),
  ('00000000-0000-0000-0000-0000000000a2', 'Tecnico T','a2@t.test', 'Técnico'),
  ('00000000-0000-0000-0000-0000000000c1', 'Colab 1',  'c1@t.test', 'Colaborador'),
  ('00000000-0000-0000-0000-0000000000c2', 'Lider 2',  'c2@t.test', 'Lider')
on conflict (id) do nothing;

-- ===== Catálogo e padrões (como dono) =====
do $t$ declare n int; begin
  select count(*) into n from asset_manager.acesso_acoes;
  insert into t_res(teste, ok, detalhe) values ('catalogo tem 25 acoes', n = 25, n::text);
  select count(*) into n from asset_manager.acesso_acoes where padrao_tecnico;
  insert into t_res(teste, ok, detalhe) values ('padrao do tecnico: 23 acoes', n = 23, n::text);
  select count(*) into n from asset_manager.acesso_acoes where padrao_usuario;
  insert into t_res(teste, ok, detalhe) values ('padrao do usuario: 6 acoes', n = 6, n::text);
  insert into t_res(teste, ok, detalhe) values ('perfil_de_nivel',
    asset_manager.perfil_de_nivel('Administrador') = 'admin' and asset_manager.perfil_de_nivel('Técnico') = 'tecnico'
    and asset_manager.perfil_de_nivel('Tecnico') = 'tecnico' and asset_manager.perfil_de_nivel('Suporte') = 'tecnico'
    and asset_manager.perfil_de_nivel('Lider') = 'usuario' and asset_manager.perfil_de_nivel('Colaborador') = 'usuario'
    and asset_manager.perfil_de_nivel(null) = 'usuario', 'ok');
  begin
    insert into asset_manager.acesso_excecoes(user_id, acao, concedida, alterado_por)
      values ('00000000-0000-0000-0000-0000000000a2', 'ativos.editar', true, '00000000-0000-0000-0000-0000000000a1');
    insert into t_res(teste, ok, detalhe) values ('excecao com concedida=true e recusada (v1 so retira)', false, 'gravou');
  exception when others then insert into t_res(teste, ok, detalhe) values ('excecao com concedida=true e recusada (v1 so retira)', sqlstate = '23514', sqlstate); end;
end $t$;

-- ===== Administrador A1 =====
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
do $t$ declare n int; r text[]; begin
  insert into t_res(teste, ok, detalhe) values ('admin: perfil_base', asset_manager.perfil_base() = 'admin', asset_manager.perfil_base());
  insert into t_res(teste, ok, detalhe) values ('admin: pode tudo, inclusive termos.gerar e log.visualizar',
    asset_manager.pode('termos.gerar') and asset_manager.pode('log.visualizar') and asset_manager.pode('ativos.descartar'), 'ok');
  insert into t_res(teste, ok, detalhe) values ('acao inexistente: false', asset_manager.pode('nao.existe') = false, 'ok');
  insert into t_res(teste, ok, detalhe) values ('admin: minhas_permissoes tem 25', cardinality(asset_manager.minhas_permissoes()) = 25, 'ok');
  select count(*) into n from asset_manager.acesso_listar_pessoas();
  insert into t_res(teste, ok, detalhe) values ('admin lista pessoas', n >= 5, 'viu '||n);
  insert into t_res(teste, ok, detalhe)
    select 'lista traz perfil_base do tecnico', perfil_base = 'tecnico', perfil_base from asset_manager.acesso_listar_pessoas() where user_id = '00000000-0000-0000-0000-0000000000a2';
  begin perform asset_manager.acesso_definir('00000000-0000-0000-0000-0000000000a1', '{}');
    insert into t_res(teste, ok, detalhe) values ('admin NAO edita o proprio acesso', false, 'passou');
  exception when others then insert into t_res(teste, ok, detalhe) values ('admin NAO edita o proprio acesso', sqlstate = '42501', sqlstate); end;
  begin perform asset_manager.acesso_definir('00000000-0000-0000-0000-0000000000a3', '{}');
    insert into t_res(teste, ok, detalhe) values ('admin NAO edita outro administrador', false, 'passou');
  exception when others then insert into t_res(teste, ok, detalhe) values ('admin NAO edita outro administrador', sqlstate = '42501', sqlstate); end;
  begin perform asset_manager.acesso_definir('00000000-0000-0000-0000-0000000000ff', '{}');
    insert into t_res(teste, ok, detalhe) values ('alvo inexistente e recusado', false, 'passou');
  exception when others then insert into t_res(teste, ok, detalhe) values ('alvo inexistente e recusado', sqlstate = '22023', sqlstate); end;
  begin perform asset_manager.acesso_definir('00000000-0000-0000-0000-0000000000a2', array['nao.existe']);
    insert into t_res(teste, ok, detalhe) values ('chave inexistente e recusada', false, 'passou');
  exception when others then insert into t_res(teste, ok, detalhe) values ('chave inexistente e recusada', sqlstate = '22023', sqlstate); end;
  begin perform asset_manager.acesso_definir('00000000-0000-0000-0000-0000000000a2', array['termos.gerar']);
    insert into t_res(teste, ok, detalhe) values ('retirar acao que o perfil nao tem e recusado', false, 'passou');
  exception when others then insert into t_res(teste, ok, detalhe) values ('retirar acao que o perfil nao tem e recusado', sqlstate = '22023', sqlstate); end;
  begin perform asset_manager.acesso_definir('00000000-0000-0000-0000-0000000000c1', array['estoque.editar']);
    insert into t_res(teste, ok, detalhe) values ('usuario: retirar acao que ele nao tem e recusado', false, 'passou');
  exception when others then insert into t_res(teste, ok, detalhe) values ('usuario: retirar acao que ele nao tem e recusado', sqlstate = '22023', sqlstate); end;

  -- retirada simples
  perform asset_manager.acesso_definir('00000000-0000-0000-0000-0000000000a2', array['ativos.editar']);
  select array_agg(acao order by acao) into r from asset_manager.acesso_excecoes where user_id = '00000000-0000-0000-0000-0000000000a2';
  insert into t_res(teste, ok, detalhe) values ('retirada grava a excecao', r = array['ativos.editar'], coalesce(r::text, 'nada'));
  select count(*) into n from asset_manager.acesso_auditoria;
  insert into t_res(teste, ok, detalhe) values ('retirada grava 1 linha de auditoria', n = 1, 'linhas '||n);
  insert into t_res(teste, ok, detalhe)
    select 'auditoria guarda autor, alvo, antes e depois',
      autor_id = '00000000-0000-0000-0000-0000000000a1' and alvo_id = '00000000-0000-0000-0000-0000000000a2'
      and antes = '[]'::jsonb and depois = '["ativos.editar"]'::jsonb, depois::text from asset_manager.acesso_auditoria;
  -- mesma retirada de novo: nao grava auditoria
  perform asset_manager.acesso_definir('00000000-0000-0000-0000-0000000000a2', array['ativos.editar']);
  select count(*) into n from asset_manager.acesso_auditoria;
  insert into t_res(teste, ok, detalhe) values ('repetir a mesma retirada nao grava auditoria', n = 1, 'linhas '||n);
  -- Visualizar retirado leva o modulo inteiro
  perform asset_manager.acesso_definir('00000000-0000-0000-0000-0000000000a2', array['estoque.visualizar']);
  select array_agg(acao order by acao) into r from asset_manager.acesso_excecoes where user_id = '00000000-0000-0000-0000-0000000000a2';
  insert into t_res(teste, ok, detalhe) values ('retirar Visualizar retira estoque.editar junto, e substitui a retirada anterior',
    r = array['estoque.editar', 'estoque.visualizar'], coalesce(r::text, 'nada'));
  -- exceção do usuário
  perform asset_manager.acesso_definir('00000000-0000-0000-0000-0000000000c1', array['checklists.executar']);
  -- DML direto negado
  begin insert into asset_manager.acesso_excecoes(user_id, acao, alterado_por) values ('00000000-0000-0000-0000-0000000000c2', 'ativos.visualizar', '00000000-0000-0000-0000-0000000000a1');
    insert into t_res(teste, ok, detalhe) values ('admin NAO grava excecao direto', false, 'gravou');
  exception when others then insert into t_res(teste, ok, detalhe) values ('admin NAO grava excecao direto', sqlstate = '42501', sqlstate); end;
  begin insert into asset_manager.acesso_auditoria(autor_id, alvo_id, antes, depois) values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', '[]', '[]');
    insert into t_res(teste, ok, detalhe) values ('admin NAO grava auditoria direto', false, 'gravou');
  exception when others then insert into t_res(teste, ok, detalhe) values ('admin NAO grava auditoria direto', sqlstate = '42501', sqlstate); end;
  begin update asset_manager.acesso_auditoria set depois = '[]'; get diagnostics n = row_count;
    insert into t_res(teste, ok, detalhe) values ('admin NAO altera auditoria', n = 0, 'linhas '||n);
  exception when others then insert into t_res(teste, ok, detalhe) values ('admin NAO altera auditoria', sqlstate = '42501', sqlstate); end;
  begin delete from asset_manager.acesso_auditoria; get diagnostics n = row_count;
    insert into t_res(teste, ok, detalhe) values ('admin NAO apaga auditoria', n = 0, 'linhas '||n);
  exception when others then insert into t_res(teste, ok, detalhe) values ('admin NAO apaga auditoria', sqlstate = '42501', sqlstate); end;
  select count(*) into n from asset_manager.acesso_auditoria;
  insert into t_res(teste, ok, detalhe) values ('admin le a auditoria (3 linhas)', n = 3, 'viu '||n);
  select count(*) into n from asset_manager.acesso_excecoes;
  insert into t_res(teste, ok, detalhe) values ('admin le todas as excecoes (3)', n = 3, 'viu '||n);
end $t$;
reset role;

-- auditoria é imutável até para o dono (gatilho)
do $t$ begin
  begin update asset_manager.acesso_auditoria set depois = '[]';
    insert into t_res(teste, ok, detalhe) values ('dono NAO altera auditoria (gatilho)', false, 'alterou');
  exception when others then insert into t_res(teste, ok, detalhe) values ('dono NAO altera auditoria (gatilho)', sqlstate = '42501', sqlstate); end;
  begin delete from asset_manager.acesso_auditoria;
    insert into t_res(teste, ok, detalhe) values ('dono NAO apaga auditoria (gatilho)', false, 'apagou');
  exception when others then insert into t_res(teste, ok, detalhe) values ('dono NAO apaga auditoria (gatilho)', sqlstate = '42501', sqlstate); end;
end $t$;

-- ===== Técnico =====
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a2', true);
do $t$ declare n int; begin
  insert into t_res(teste, ok, detalhe) values ('tecnico: perfil_base', asset_manager.perfil_base() = 'tecnico', asset_manager.perfil_base());
  insert into t_res(teste, ok, detalhe) values ('tecnico: definir SUBSTITUI o conjunto (ativos.editar voltou a true)', asset_manager.pode('ativos.editar') = true, 'ok');
  insert into t_res(teste, ok, detalhe) values ('tecnico: estoque.visualizar e estoque.editar retirados', not asset_manager.pode('estoque.visualizar') and not asset_manager.pode('estoque.editar'), 'ok');
  insert into t_res(teste, ok, detalhe) values ('tecnico: ativos.cadastrar continua true', asset_manager.pode('ativos.cadastrar'), 'ok');
  insert into t_res(teste, ok, detalhe) values ('tecnico: termos.gerar e log.visualizar false (spec 006)', not asset_manager.pode('termos.gerar') and not asset_manager.pode('log.visualizar'), 'ok');
  insert into t_res(teste, ok, detalhe) values ('tecnico: minhas_permissoes = 23 - 2 = 21', cardinality(asset_manager.minhas_permissoes()) = 21, cardinality(asset_manager.minhas_permissoes())::text);
  begin perform * from asset_manager.acesso_listar_pessoas();
    insert into t_res(teste, ok, detalhe) values ('tecnico NAO lista pessoas', false, 'listou');
  exception when others then insert into t_res(teste, ok, detalhe) values ('tecnico NAO lista pessoas', sqlstate = '42501', sqlstate); end;
  begin perform asset_manager.acesso_definir('00000000-0000-0000-0000-0000000000c1', '{}');
    insert into t_res(teste, ok, detalhe) values ('tecnico NAO altera acessos', false, 'passou');
  exception when others then insert into t_res(teste, ok, detalhe) values ('tecnico NAO altera acessos', sqlstate = '42501', sqlstate); end;
  select count(*) into n from asset_manager.acesso_excecoes;
  insert into t_res(teste, ok, detalhe) values ('tecnico ve so as proprias excecoes (2)', n = 2, 'viu '||n);
  select count(*) into n from asset_manager.acesso_auditoria;
  insert into t_res(teste, ok, detalhe) values ('tecnico NAO le a auditoria', n = 0, 'viu '||n);
  select count(*) into n from asset_manager.acesso_acoes;
  insert into t_res(teste, ok, detalhe) values ('tecnico le o catalogo', n = 25, 'viu '||n);
end $t$;
reset role;

-- ===== Colaborador C1 (com checklists.executar retirado) e Líder C2 (sem exceção) =====
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c1', true);
do $t$ declare n int; begin
  insert into t_res(teste, ok, detalhe) values ('usuario: perfil_base', asset_manager.perfil_base() = 'usuario', asset_manager.perfil_base());
  insert into t_res(teste, ok, detalhe) values ('usuario: ativos.visualizar true, ativos.editar false', asset_manager.pode('ativos.visualizar') and not asset_manager.pode('ativos.editar'), 'ok');
  insert into t_res(teste, ok, detalhe) values ('usuario: checklists.executar retirado = false', asset_manager.pode('checklists.executar') = false, 'ok');
  insert into t_res(teste, ok, detalhe) values ('usuario: minhas_permissoes = 6 - 1 = 5', cardinality(asset_manager.minhas_permissoes()) = 5, cardinality(asset_manager.minhas_permissoes())::text);
  begin perform asset_manager.acesso_definir('00000000-0000-0000-0000-0000000000c2', '{}');
    insert into t_res(teste, ok, detalhe) values ('usuario NAO altera acessos', false, 'passou');
  exception when others then insert into t_res(teste, ok, detalhe) values ('usuario NAO altera acessos', sqlstate = '42501', sqlstate); end;
  select count(*) into n from asset_manager.acesso_excecoes;
  insert into t_res(teste, ok, detalhe) values ('usuario ve so a propria excecao (1)', n = 1, 'viu '||n);
  select count(*) into n from asset_manager.acesso_auditoria;
  insert into t_res(teste, ok, detalhe) values ('usuario NAO le a auditoria', n = 0, 'viu '||n);
end $t$;
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c2', true);
do $t$ begin
  insert into t_res(teste, ok, detalhe) values ('lider: tratado como usuario, 6 acoes (sem excecao)', asset_manager.perfil_base() = 'usuario' and cardinality(asset_manager.minhas_permissoes()) = 6, 'ok');
end $t$;
reset role;

-- ===== Anônimo =====
set local role anon;
select set_config('request.jwt.claim.sub', '', true);
do $t$ begin
  begin perform asset_manager.pode('ativos.visualizar');
    insert into t_res(teste, ok, detalhe) values ('anon NAO executa pode()', false, 'executou');
  exception when others then insert into t_res(teste, ok, detalhe) values ('anon NAO executa pode()', sqlstate = '42501', sqlstate); end;
  begin perform asset_manager.minhas_permissoes();
    insert into t_res(teste, ok, detalhe) values ('anon NAO executa minhas_permissoes()', false, 'executou');
  exception when others then insert into t_res(teste, ok, detalhe) values ('anon NAO executa minhas_permissoes()', sqlstate = '42501', sqlstate); end;
  begin perform asset_manager.acesso_definir('00000000-0000-0000-0000-0000000000c1', '{}');
    insert into t_res(teste, ok, detalhe) values ('anon NAO executa acesso_definir()', false, 'executou');
  exception when others then insert into t_res(teste, ok, detalhe) values ('anon NAO executa acesso_definir()', sqlstate = '42501', sqlstate); end;
end $t$;
reset role;

-- ===== Paridade com o módulo de domínio (mesma tabela de casos de tests/fixtures/permissoes-casos.json) =====
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
do $t$ declare c record; alvo uuid; r text[]; falhou boolean; idx int := 0; begin
  for c in select * from (values
    ('tecnico', '{}'::text[], '{}'::text[]),
    ('tecnico', array['ativos.editar']::text[], array['ativos.editar']::text[]),
    ('tecnico', array['ativos.editar','ativos.editar']::text[], array['ativos.editar']::text[]),
    ('tecnico', array['estoque.editar']::text[], array['estoque.editar']::text[]),
    ('tecnico', array['estoque.visualizar']::text[], array['estoque.editar','estoque.visualizar']::text[]),
    ('tecnico', array['ativos.visualizar']::text[], array['ativos.alterar_status','ativos.cadastrar','ativos.descartar','ativos.editar','ativos.etiqueta','ativos.visualizar']::text[]),
    ('tecnico', array['termos.visualizar']::text[], array['termos.assinar_baixar','termos.visualizar']::text[]),
    ('tecnico', array['termos.gerar']::text[], null::text[]),
    ('tecnico', array['log.visualizar']::text[], null::text[]),
    ('tecnico', array['nao.existe']::text[], null::text[]),
    ('usuario', '{}'::text[], '{}'::text[]),
    ('usuario', array['ativos.visualizar']::text[], array['ativos.visualizar']::text[]),
    ('usuario', array['checklists.visualizar']::text[], array['checklists.executar','checklists.visualizar']::text[]),
    ('usuario', array['checklists.executar']::text[], array['checklists.executar']::text[]),
    ('usuario', array['estoque.editar']::text[], null::text[]),
    ('usuario', array['checklists.criar']::text[], null::text[]),
    ('admin', '{}'::text[], null::text[]),
    ('admin', array['ativos.editar']::text[], null::text[])
  ) v(perfil, entrada, saida) loop
    idx := idx + 1;
    alvo := case c.perfil when 'tecnico' then '00000000-0000-0000-0000-0000000000a2'::uuid
                          when 'usuario' then '00000000-0000-0000-0000-0000000000c1'::uuid
                          else '00000000-0000-0000-0000-0000000000a3'::uuid end;
    falhou := false;
    begin perform asset_manager.acesso_definir(alvo, c.entrada);
    exception when others then falhou := true; end;
    if c.saida is null then
      insert into t_res(teste, ok, detalhe) values ('paridade caso '||idx||' ('||c.perfil||') recusado', falhou, c.entrada::text);
    else
      select coalesce(array_agg(acao order by acao collate "C"), '{}'::text[]) into r from asset_manager.acesso_excecoes where user_id = alvo;
      insert into t_res(teste, ok, detalhe) values ('paridade caso '||idx||' ('||c.perfil||') aceito e igual ao dominio', not falhou and r = c.saida, coalesce(r::text, 'nada'));
    end if;
  end loop;
end $t$;
reset role;

-- ===== Remover a retirada devolve o padrão =====
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
do $t$ declare n int; begin
  perform asset_manager.acesso_definir('00000000-0000-0000-0000-0000000000a2', '{}');
  select count(*) into n from asset_manager.acesso_excecoes where user_id = '00000000-0000-0000-0000-0000000000a2';
  insert into t_res(teste, ok, detalhe) values ('limpar retiradas remove as excecoes', n = 0, 'restaram '||n);
end $t$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a2', true);
do $t$ begin
  insert into t_res(teste, ok, detalhe) values ('tecnico volta a ter as 23 acoes do padrao', cardinality(asset_manager.minhas_permissoes()) = 23, cardinality(asset_manager.minhas_permissoes())::text);
end $t$;
reset role;

-- ===== A migração só criou as 3 políticas novas (não mexeu nas existentes) =====
do $t$ declare n int; begin
  select count(*) into n from pg_policies where schemaname = 'asset_manager' and tablename like 'acesso\_%' and policyname like 'acesso\_%';
  insert into t_res(teste, ok, detalhe) values ('so as 3 politicas novas de acesso foram criadas', n = 3, n::text);
end $t$;

-- ===== Entrega D — módulo CHECKLISTS no app_state (T028) =====
-- Ids: a1 admin, a2 técnico, c1 usuário. Linhas de fixture criadas como dono (revertidas no ROLLBACK final).
insert into asset_manager.app_state(collection, data) values ('checklists', '[{"id":1}]'), ('supplies', '[{"id":9}]')
  on conflict (collection) do update set data = excluded.data;
create or replace function pg_temp.tentar(p_sql text) returns text language plpgsql as $f$
declare n int; begin execute p_sql; get diagnostics n = row_count; return n::text;
exception when others then return sqlstate; end $f$;
grant execute on function pg_temp.tentar(text) to public;
-- (função temporária é do dono; os blocos abaixo a chamam por nome qualificado após o set role)

-- Parte sem nenhuma exceção gravada (limpa o que os testes anteriores deixaram).
delete from asset_manager.acesso_excecoes;
-- Sem exceção: tudo como hoje.
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c1', true);
do $t$ declare n int; r text; begin
  select count(*) into n from asset_manager.app_state where collection = 'checklists';
  insert into t_res(teste, ok, detalhe) values ('checklists/sem excecao: usuario le', n = 1, n::text);
  select count(*) into n from asset_manager.app_state where collection = 'supplies';
  insert into t_res(teste, ok, detalhe) values ('checklists/sem excecao: usuario ainda le estoque', n = 1, n::text);
  update asset_manager.app_state set data = '[{"id":1,"ciente":true}]' where collection = 'checklists'; get diagnostics n = row_count;
  insert into t_res(teste, ok, detalhe) values ('checklists/sem excecao: usuario grava (ciencia)', n = 1, n::text);
end $t$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a2', true);
do $t$ declare n int; begin
  select count(*) into n from asset_manager.app_state where collection = 'checklists';
  insert into t_res(teste, ok, detalhe) values ('checklists/sem excecao: tecnico le', n = 1, n::text);
  update asset_manager.app_state set data = '[{"id":1,"x":1}]' where collection = 'checklists'; get diagnostics n = row_count;
  insert into t_res(teste, ok, detalhe) values ('checklists/sem excecao: tecnico grava', n = 1, n::text);
end $t$;
reset role;

-- Retira checklists.executar do usuário c1 (como admin a1): continua lendo, não grava mais.
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
select asset_manager.acesso_definir('00000000-0000-0000-0000-0000000000c1', array['checklists.executar']);
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c1', true);
do $t$ declare n int; begin
  select count(*) into n from asset_manager.app_state where collection = 'checklists';
  insert into t_res(teste, ok, detalhe) values ('checklists/executar retirado: usuario ainda le', n = 1, n::text);
  update asset_manager.app_state set data = '[{"id":1,"hack":true}]' where collection = 'checklists'; get diagnostics n = row_count;
  insert into t_res(teste, ok, detalhe) values ('checklists/executar retirado: gravacao recusada (0 linhas)', n = 0, n::text);
  begin
    insert into asset_manager.app_state(collection, data) values ('checklists', '[]');
    insert into t_res(teste, ok, detalhe) values ('checklists/executar retirado: insert recusado', false, 'gravou');
  exception when others then insert into t_res(teste, ok, detalhe) values ('checklists/executar retirado: insert recusado', sqlstate in ('42501','23505'), sqlstate); end;
  select count(*) into n from asset_manager.app_state where collection = 'supplies';
  insert into t_res(teste, ok, detalhe) values ('checklists/executar retirado: outras colecoes intactas', n = 1, n::text);
end $t$;
reset role;

-- Retira checklists.visualizar do usuário c1: nem lê.
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
select asset_manager.acesso_definir('00000000-0000-0000-0000-0000000000c1', array['checklists.visualizar']);
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c1', true);
do $t$ declare n int; begin
  select count(*) into n from asset_manager.app_state where collection = 'checklists';
  insert into t_res(teste, ok, detalhe) values ('checklists/visualizar retirado: usuario nao le', n = 0, n::text);
  select count(*) into n from asset_manager.app_state where collection = 'supplies';
  insert into t_res(teste, ok, detalhe) values ('checklists/visualizar retirado: estoque segue legivel', n = 1, n::text);
end $t$;
reset role;

-- Técnico: retirar só "criar" não impede de executar; retirar criar+executar impede de gravar e de excluir.
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
select asset_manager.acesso_definir('00000000-0000-0000-0000-0000000000a2', array['checklists.criar']);
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a2', true);
do $t$ declare n int; begin
  update asset_manager.app_state set data = '[{"id":1,"y":2}]' where collection = 'checklists'; get diagnostics n = row_count;
  insert into t_res(teste, ok, detalhe) values ('checklists/tecnico sem criar: ainda grava (executar)', n = 1, n::text);
  delete from asset_manager.app_state where collection = 'checklists'; get diagnostics n = row_count;
  insert into t_res(teste, ok, detalhe) values ('checklists/tecnico sem criar: nao exclui', n = 0, n::text);
end $t$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
select asset_manager.acesso_definir('00000000-0000-0000-0000-0000000000a2', array['checklists.criar','checklists.executar']);
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a2', true);
do $t$ declare n int; begin
  select count(*) into n from asset_manager.app_state where collection = 'checklists';
  insert into t_res(teste, ok, detalhe) values ('checklists/tecnico sem criar e executar: ainda le', n = 1, n::text);
  update asset_manager.app_state set data = '[{"id":1,"z":3}]' where collection = 'checklists'; get diagnostics n = row_count;
  insert into t_res(teste, ok, detalhe) values ('checklists/tecnico sem criar e executar: nao grava', n = 0, n::text);
  update asset_manager.app_state set data = '[{"id":9,"ok":1}]' where collection = 'supplies'; get diagnostics n = row_count;
  insert into t_res(teste, ok, detalhe) values ('checklists/tecnico: estoque segue gravavel', n = 1, n::text);
end $t$;
reset role;

-- Administrador nunca é afetado.
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
do $t$ declare n int; begin
  select count(*) into n from asset_manager.app_state where collection = 'checklists';
  insert into t_res(teste, ok, detalhe) values ('checklists/administrador le', n = 1, n::text);
  update asset_manager.app_state set data = '[{"id":1,"adm":1}]' where collection = 'checklists'; get diagnostics n = row_count;
  insert into t_res(teste, ok, detalhe) values ('checklists/administrador grava', n = 1, n::text);
end $t$;
reset role;

-- Restrições novas existem e não removeram as antigas.
do $t$ declare n int; begin
  select count(*) into n from pg_policies where schemaname='asset_manager' and tablename='app_state' and policyname like 'acesso\_checklists\_%' and permissive = 'RESTRICTIVE';
  insert into t_res(teste, ok, detalhe) values ('checklists/4 politicas restritivas criadas', n = 4, n::text);
  select count(*) into n from pg_policies where schemaname='asset_manager' and tablename='app_state' and policyname in ('am_state_read','am_state_insert','am_state_update','am_state_delete_staff');
  insert into t_res(teste, ok, detalhe) values ('checklists/politicas atuais do app_state preservadas', n = 4, n::text);
end $t$;

-- ===== Entrega D — módulo HISTÓRICO em asset_history_entries (T030) =====
delete from asset_manager.acesso_excecoes;
insert into asset_manager.assets(uid, status) values ('VP-H-1', 'Alocado'), ('VP-H-2', 'Disponível');
insert into asset_manager.allocations(asset_id, app_id, is_current, details)
  select id, 'ALH1', true, '{"employee_id":"00000000-0000-0000-0000-0000000000c1"}'::jsonb from asset_manager.assets where uid = 'VP-H-1';
insert into asset_manager.asset_history_entries(id, asset_uid, origem, details) values
  ('HH1', 'VP-H-1', 'sistema', '{"parecer":"a"}'), ('HH2', 'VP-H-2', 'sistema', '{"parecer":"b"}');

-- Sem exceção: tudo como hoje (usuário lê o histórico do ativo que tem alocado, mesmo sem historico.visualizar no padrão).
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c1', true);
do $t$ declare n int; begin
  select count(*) into n from asset_manager.asset_history_entries where id in ('HH1','HH2');
  insert into t_res(teste, ok, detalhe) values ('historico/sem excecao: usuario le so o do ativo alocado (1)', n = 1, n::text);
end $t$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a2', true);
do $t$ declare n int; begin
  select count(*) into n from asset_manager.asset_history_entries where id in ('HH1','HH2');
  insert into t_res(teste, ok, detalhe) values ('historico/sem excecao: tecnico le tudo (2)', n = 2, n::text);
  insert into asset_manager.asset_history_entries(id, asset_uid, details) values ('HH3', 'VP-H-2', '{"parecer":"c"}');
  insert into t_res(teste, ok, detalhe) values ('historico/sem excecao: tecnico insere', true, 'ok');
end $t$;
reset role;

-- Técnico com historico.visualizar retirado: não lê nem insere.
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
select asset_manager.acesso_definir('00000000-0000-0000-0000-0000000000a2', array['historico.visualizar']);
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a2', true);
do $t$ declare n int; begin
  select count(*) into n from asset_manager.asset_history_entries where id in ('HH1','HH2','HH3');
  insert into t_res(teste, ok, detalhe) values ('historico/visualizar retirado: tecnico nao le', n = 0, n::text);
  begin
    insert into asset_manager.asset_history_entries(id, asset_uid, details) values ('HH4', 'VP-H-2', '{"parecer":"d"}');
    insert into t_res(teste, ok, detalhe) values ('historico/visualizar retirado: tecnico nao insere', false, 'gravou');
  exception when others then insert into t_res(teste, ok, detalhe) values ('historico/visualizar retirado: tecnico nao insere', sqlstate = '42501', sqlstate); end;
  -- spec 006 não afrouxada: com ou sem exceção o técnico não edita nem exclui
  update asset_manager.asset_history_entries set details = '{"x":1}' where id = 'HH1'; get diagnostics n = row_count;
  insert into t_res(teste, ok, detalhe) values ('historico/tecnico continua sem editar (spec 006)', n = 0, n::text);
  begin
    delete from asset_manager.asset_history_entries where id = 'HH1'; get diagnostics n = row_count;
    insert into t_res(teste, ok, detalhe) values ('historico/tecnico continua sem excluir (spec 006)', n = 0, n::text);
  exception when others then
    insert into t_res(teste, ok, detalhe) values ('historico/tecnico continua sem excluir (spec 006)', sqlstate = '42501', sqlstate);
  end;
end $t$;
reset role;

-- Usuário não tem a ação por padrão: a retirada não existe para ele e nada muda; Administrador nunca é afetado.
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c1', true);
do $t$ declare n int; begin
  insert into t_res(teste, ok, detalhe) values ('historico/acao_retirada falsa para quem nao tem a acao por padrao', not asset_manager.acao_retirada('historico.visualizar'), 'ok');
  select count(*) into n from asset_manager.asset_history_entries where id = 'HH1';
  insert into t_res(teste, ok, detalhe) values ('historico/usuario continua lendo o do ativo alocado', n = 1, n::text);
end $t$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
do $t$ declare n int; begin
  select count(*) into n from asset_manager.asset_history_entries where id in ('HH1','HH2','HH3');
  insert into t_res(teste, ok, detalhe) values ('historico/administrador le tudo', n = 3, n::text);
  update asset_manager.asset_history_entries set details = details || '{"parecer":"novo"}' where id = 'HH2'; get diagnostics n = row_count;
  insert into t_res(teste, ok, detalhe) values ('historico/administrador edita', n = 1, n::text);
end $t$;
reset role;
do $t$ declare n int; begin
  select count(*) into n from pg_policies where schemaname='asset_manager' and tablename='asset_history_entries' and policyname like 'acesso\_historico\_%' and permissive = 'RESTRICTIVE';
  insert into t_res(teste, ok, detalhe) values ('historico/2 politicas restritivas criadas', n = 2, n::text);
  select count(*) into n from pg_policies where schemaname='asset_manager' and tablename='asset_history_entries' and policyname in ('asset_history_entries_read','asset_history_entries_insert','asset_history_entries_update');
  insert into t_res(teste, ok, detalhe) values ('historico/politicas atuais preservadas', n = 3, n::text);
end $t$;

-- ===== Entrega D — módulo ALOCAÇÕES em allocations (T032) =====
delete from asset_manager.acesso_excecoes;
insert into asset_manager.assets(uid, status) values ('VP-A-1', 'Alocado'), ('VP-A-2', 'Disponível');
insert into asset_manager.allocations(asset_id, app_id, is_current, details)
  select id, 'ALA1', true, '{"employee_id":"00000000-0000-0000-0000-0000000000c1"}'::jsonb from asset_manager.assets where uid = 'VP-A-1';
insert into asset_manager.allocations(asset_id, app_id, is_current, details)
  select id, 'ALA2', true, '{"employee_id":"00000000-0000-0000-0000-0000000000c2"}'::jsonb from asset_manager.assets where uid = 'VP-A-2';

-- Sem exceção: tudo como hoje.
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c1', true);
do $t$ declare n int; begin
  select count(*) into n from asset_manager.allocations where app_id in ('ALA1','ALA2');
  insert into t_res(teste, ok, detalhe) values ('alocacoes/sem excecao: usuario le so a propria vigente (1)', n = 1, n::text);
end $t$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a2', true);
do $t$ declare n int; begin
  select count(*) into n from asset_manager.allocations where app_id in ('ALA1','ALA2');
  insert into t_res(teste, ok, detalhe) values ('alocacoes/sem excecao: tecnico le as duas', n = 2, n::text);
  insert into asset_manager.allocations(asset_id, app_id, is_current, details)
    select id, 'ALA3', true, '{}'::jsonb from asset_manager.assets where uid = 'VP-A-2';
  insert into t_res(teste, ok, detalhe) values ('alocacoes/sem excecao: tecnico cria', true, 'ok');
  update asset_manager.allocations set is_current = false where app_id = 'ALA3'; get diagnostics n = row_count;
  insert into t_res(teste, ok, detalhe) values ('alocacoes/sem excecao: tecnico encerra', n = 1, n::text);
end $t$;
reset role;

-- Técnico sem "criar": não cria, mas ainda encerra.
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
select asset_manager.acesso_definir('00000000-0000-0000-0000-0000000000a2', array['alocacoes.criar']);
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a2', true);
do $t$ declare n int; begin
  begin
    insert into asset_manager.allocations(asset_id, app_id, is_current, details)
      select id, 'ALA4', true, '{}'::jsonb from asset_manager.assets where uid = 'VP-A-2';
    insert into t_res(teste, ok, detalhe) values ('alocacoes/criar retirado: tecnico nao cria', false, 'gravou');
  exception when others then insert into t_res(teste, ok, detalhe) values ('alocacoes/criar retirado: tecnico nao cria', sqlstate = '42501', sqlstate); end;
  update asset_manager.allocations set is_current = false where app_id = 'ALA2'; get diagnostics n = row_count;
  insert into t_res(teste, ok, detalhe) values ('alocacoes/criar retirado: tecnico ainda encerra', n = 1, n::text);
  select count(*) into n from asset_manager.allocations where app_id in ('ALA1','ALA2');
  insert into t_res(teste, ok, detalhe) values ('alocacoes/criar retirado: tecnico ainda le', n = 2, n::text);
end $t$;
reset role;

-- Técnico sem "encerrar" (e com "criar" de volta): cria, mas não altera.
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
select asset_manager.acesso_definir('00000000-0000-0000-0000-0000000000a2', array['alocacoes.encerrar']);
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a2', true);
do $t$ declare n int; begin
  insert into asset_manager.allocations(asset_id, app_id, is_current, details)
    select id, 'ALA5', true, '{}'::jsonb from asset_manager.assets where uid = 'VP-A-2';
  insert into t_res(teste, ok, detalhe) values ('alocacoes/encerrar retirado: tecnico ainda cria', true, 'ok');
  update asset_manager.allocations set is_current = false where app_id = 'ALA1'; get diagnostics n = row_count;
  insert into t_res(teste, ok, detalhe) values ('alocacoes/encerrar retirado: alteracao recusada (0 linhas)', n = 0, n::text);
  delete from asset_manager.allocations where app_id = 'ALA5'; get diagnostics n = row_count;
  insert into t_res(teste, ok, detalhe) values ('alocacoes/encerrar retirado: exclusao recusada (0 linhas)', n = 0, n::text);
end $t$;
reset role;

-- Técnico sem "visualizar": nem lê nem cria nem encerra (a retirada de Visualizar leva o módulo inteiro).
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
select asset_manager.acesso_definir('00000000-0000-0000-0000-0000000000a2', array['alocacoes.visualizar']);
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a2', true);
do $t$ declare n int; begin
  select count(*) into n from asset_manager.allocations where app_id like 'ALA%';
  insert into t_res(teste, ok, detalhe) values ('alocacoes/visualizar retirado: tecnico nao le', n = 0, n::text);
  begin
    insert into asset_manager.allocations(asset_id, app_id, is_current, details)
      select id, 'ALA6', true, '{}'::jsonb from asset_manager.assets where uid = 'VP-A-2';
    insert into t_res(teste, ok, detalhe) values ('alocacoes/visualizar retirado: tecnico nao cria', false, 'gravou');
  exception when others then insert into t_res(teste, ok, detalhe) values ('alocacoes/visualizar retirado: tecnico nao cria', sqlstate = '42501', sqlstate); end;
end $t$;
reset role;

-- Usuário e Administrador: nada muda.
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c1', true);
do $t$ declare n int; begin
  select count(*) into n from asset_manager.allocations where app_id in ('ALA1','ALA2');
  insert into t_res(teste, ok, detalhe) values ('alocacoes/usuario continua lendo a propria vigente', n = 1, n::text);
end $t$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
do $t$ declare n int; begin
  select count(*) into n from asset_manager.allocations where app_id like 'ALA%';
  insert into t_res(teste, ok, detalhe) values ('alocacoes/administrador le tudo', n = 4, n::text);
  update asset_manager.allocations set notes = 'adm' where app_id = 'ALA1'; get diagnostics n = row_count;
  insert into t_res(teste, ok, detalhe) values ('alocacoes/administrador altera', n = 1, n::text);
end $t$;
reset role;
do $t$ declare n int; begin
  select count(*) into n from pg_policies where schemaname='asset_manager' and tablename='allocations' and policyname like 'acesso\_alocacoes\_%' and permissive = 'RESTRICTIVE';
  insert into t_res(teste, ok, detalhe) values ('alocacoes/4 politicas restritivas criadas', n = 4, n::text);
  select count(*) into n from pg_policies where schemaname='asset_manager' and tablename='allocations' and policyname in ('am_allocations_delete_staff','am_allocations_insert_staff','am_allocations_update_staff','am_allocations_read_staff_or_holder');
  insert into t_res(teste, ok, detalhe) values ('alocacoes/politicas atuais preservadas', n = 4, n::text);
end $t$;

-- ===== Resultado =====
select ordem, teste, ok, detalhe from t_res order by ordem;
select count(*) filter (where not ok) as falhas, count(*) as total from t_res;
rollback;
