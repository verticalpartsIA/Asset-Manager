-- Teste do Lote 6 (migration 20261129143927: chamados, comentarios e artigos por registro, com RLS por perfil).
-- NAO deixa nada: tudo roda numa transacao que termina com um erro proposital cujo texto traz o resultado
-- de cada verificacao (RESULTADO_DO_TESTE ...). Pode rodar num branch ja com a migration aplicada, ou no projeto
-- depois de aplicada (a transacao e desfeita). Cria perfis de mentira (ids fixos abaixo) dentro da transacao.
-- Esperado: todos com "ok": true.
begin;
create temp table t_res(ordem serial, teste text, ok boolean, detalhe text);
grant all on t_res to public; grant usage on sequence t_res_ordem_seq to public;

-- Fixtures (como dono): 1 admin, 1 tecnico, 2 gestores (L1, L2), colab C1 (gestor L1), colab C2 (gestor L2).
insert into public.profiles(id, name, level, manager_id) values
  ('00000000-0000-0000-0000-0000000000a1', 'Admin T',   'Administrador', null),
  ('00000000-0000-0000-0000-0000000000a2', 'Tecnico T', 'Tecnico',       null),
  ('00000000-0000-0000-0000-0000000000b1', 'Lider 1',   'Lider',         null),
  ('00000000-0000-0000-0000-0000000000b2', 'Lider 2',   'Lider',         null),
  ('00000000-0000-0000-0000-0000000000c1', 'Colab 1',   'Colaborador',   '00000000-0000-0000-0000-0000000000b1'),
  ('00000000-0000-0000-0000-0000000000c2', 'Colab 2',   'Colaborador',   '00000000-0000-0000-0000-0000000000b2')
on conflict (id) do nothing;
insert into asset_manager.support_tickets(id, requester_id, status, details) values
  ('TK-901', '00000000-0000-0000-0000-0000000000c1', 'novo', '{"id":"TK-901"}'),
  ('TK-902', '00000000-0000-0000-0000-0000000000c2', 'novo', '{"id":"TK-902"}');
insert into asset_manager.support_ticket_comments(id, ticket_id, author_uid, is_internal, details) values
  ('CMT-901', 'TK-901', '00000000-0000-0000-0000-0000000000a1', false, '{}'),
  ('CMT-902', 'TK-901', '00000000-0000-0000-0000-0000000000a1', true,  '{}'),
  ('CMT-903', 'TK-902', '00000000-0000-0000-0000-0000000000a1', false, '{}');
insert into asset_manager.support_articles(id, details) values ('kb901', '{}');
insert into asset_manager.support_tickets_trash(id, requester_id, details) values ('TK-800', '00000000-0000-0000-0000-0000000000c1', '{}');
insert into asset_manager.app_state(collection, data) values ('tickets', '[{"id":"X"}]'::jsonb), ('departamentos', '[]'::jsonb);

-- ===== Colaborador C1 (gestor: L1) =====
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c1","role":"authenticated"}', true),
       set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c1', true);
do $t$ declare n int; begin
  select count(*) into n from asset_manager.support_tickets;
  insert into t_res(teste, ok, detalhe) values ('C1 ve so o proprio chamado', n = 1, 'viu '||n);
  select count(*) into n from asset_manager.support_tickets where id = 'TK-902';
  insert into t_res(teste, ok, detalhe) values ('C1 nao ve chamado de C2', n = 0, 'viu '||n);
  begin
    insert into asset_manager.support_tickets(id, requester_id, status, details) values ('TK-903', '00000000-0000-0000-0000-0000000000c1', 'novo', '{}');
    insert into t_res(teste, ok, detalhe) values ('C1 abre chamado em nome proprio', true, 'ok');
  exception when others then insert into t_res(teste, ok, detalhe) values ('C1 abre chamado em nome proprio', false, sqlstate||' '||sqlerrm); end;
  begin
    insert into asset_manager.support_tickets(id, requester_id, status, details) values ('TK-904', '00000000-0000-0000-0000-0000000000c2', 'novo', '{}');
    insert into t_res(teste, ok, detalhe) values ('C1 NAO abre chamado em nome de C2', false, 'gravou');
  exception when others then insert into t_res(teste, ok, detalhe) values ('C1 NAO abre chamado em nome de C2', sqlstate = '42501', sqlstate||' '||sqlerrm); end;
  begin -- o supabase-js faz upsert (INSERT ... ON CONFLICT DO UPDATE); sem conflito deve passar
    insert into asset_manager.support_tickets(id, requester_id, status, details) values ('TK-905', '00000000-0000-0000-0000-0000000000c1', 'novo', '{}')
      on conflict (id) do update set details = excluded.details;
    insert into t_res(teste, ok, detalhe) values ('C1 upsert de chamado novo (sem conflito) passa', true, 'ok');
  exception when others then insert into t_res(teste, ok, detalhe) values ('C1 upsert de chamado novo (sem conflito) passa', false, sqlstate||' '||sqlerrm); end;
  begin -- conflito com chamado alheio: nao pode sobrescrever
    insert into asset_manager.support_tickets(id, requester_id, status, details) values ('TK-902', '00000000-0000-0000-0000-0000000000c1', 'novo', '{"x":1}')
      on conflict (id) do update set details = excluded.details, requester_id = excluded.requester_id;
    insert into t_res(teste, ok, detalhe) values ('C1 NAO sobrescreve chamado alheio por upsert', false, 'sobrescreveu');
  exception when others then insert into t_res(teste, ok, detalhe) values ('C1 NAO sobrescreve chamado alheio por upsert', sqlstate = '42501', sqlstate||' '||sqlerrm); end;
  update asset_manager.support_tickets set status = 'fechado' where id = 'TK-901'; get diagnostics n = row_count;
  insert into t_res(teste, ok, detalhe) values ('C1 NAO altera status do chamado', n = 0, 'linhas '||n);
  delete from asset_manager.support_tickets where id = 'TK-901'; get diagnostics n = row_count;
  insert into t_res(teste, ok, detalhe) values ('C1 NAO apaga chamado', n = 0, 'linhas '||n);

  select count(*) into n from asset_manager.support_ticket_comments;
  insert into t_res(teste, ok, detalhe) values ('C1 ve so comentario nao interno do chamado dele', n = 1, 'viu '||n);
  select count(*) into n from asset_manager.support_ticket_comments where is_internal;
  insert into t_res(teste, ok, detalhe) values ('C1 NAO ve comentario interno', n = 0, 'viu '||n);
  begin
    insert into asset_manager.support_ticket_comments(id, ticket_id, author_uid, is_internal, details) values ('CMT-910', 'TK-901', '00000000-0000-0000-0000-0000000000c1', false, '{}');
    insert into t_res(teste, ok, detalhe) values ('C1 comenta no proprio chamado', true, 'ok');
  exception when others then insert into t_res(teste, ok, detalhe) values ('C1 comenta no proprio chamado', false, sqlstate||' '||sqlerrm); end;
  begin
    insert into asset_manager.support_ticket_comments(id, ticket_id, author_uid, is_internal, details) values ('CMT-911', 'TK-901', '00000000-0000-0000-0000-0000000000c1', true, '{}');
    insert into t_res(teste, ok, detalhe) values ('C1 NAO cria comentario interno', false, 'gravou');
  exception when others then insert into t_res(teste, ok, detalhe) values ('C1 NAO cria comentario interno', sqlstate = '42501', sqlstate||' '||sqlerrm); end;
  begin
    insert into asset_manager.support_ticket_comments(id, ticket_id, author_uid, is_internal, details) values ('CMT-912', 'TK-902', '00000000-0000-0000-0000-0000000000c1', false, '{}');
    insert into t_res(teste, ok, detalhe) values ('C1 NAO comenta em chamado alheio', false, 'gravou');
  exception when others then insert into t_res(teste, ok, detalhe) values ('C1 NAO comenta em chamado alheio', sqlstate = '42501', sqlstate||' '||sqlerrm); end;
  begin
    insert into asset_manager.support_ticket_comments(id, ticket_id, author_uid, is_internal, details) values ('CMT-913', 'TK-901', '00000000-0000-0000-0000-0000000000a1', false, '{}');
    insert into t_res(teste, ok, detalhe) values ('C1 NAO comenta em nome de outro', false, 'gravou');
  exception when others then insert into t_res(teste, ok, detalhe) values ('C1 NAO comenta em nome de outro', sqlstate = '42501', sqlstate||' '||sqlerrm); end;

  select count(*) into n from asset_manager.support_articles;
  insert into t_res(teste, ok, detalhe) values ('C1 le artigos', n = 1, 'viu '||n);
  begin
    insert into asset_manager.support_articles(id, details) values ('kb902', '{}');
    insert into t_res(teste, ok, detalhe) values ('C1 NAO grava artigo', false, 'gravou');
  exception when others then insert into t_res(teste, ok, detalhe) values ('C1 NAO grava artigo', sqlstate = '42501', sqlstate||' '||sqlerrm); end;
  select count(*) into n from asset_manager.support_tickets_trash;
  insert into t_res(teste, ok, detalhe) values ('C1 NAO ve a lixeira', n = 0, 'viu '||n);
  begin
    insert into asset_manager.support_tickets_trash(id, requester_id, details) values ('TK-801', '00000000-0000-0000-0000-0000000000c1', '{}');
    insert into t_res(teste, ok, detalhe) values ('C1 NAO grava na lixeira', false, 'gravou');
  exception when others then insert into t_res(teste, ok, detalhe) values ('C1 NAO grava na lixeira', sqlstate = '42501', sqlstate||' '||sqlerrm); end;

  select count(*) into n from asset_manager.app_state where collection = 'tickets';
  insert into t_res(teste, ok, detalhe) values ('C1 NAO le tickets no app_state', n = 0, 'viu '||n);
  select count(*) into n from asset_manager.app_state where collection = 'departamentos';
  insert into t_res(teste, ok, detalhe) values ('C1 ainda le outras colecoes do app_state', n = 1, 'viu '||n);
  begin
    insert into asset_manager.app_state(collection, data) values ('comments', '[]'::jsonb);
    insert into t_res(teste, ok, detalhe) values ('C1 NAO grava comments no app_state', false, 'gravou');
  exception when others then insert into t_res(teste, ok, detalhe) values ('C1 NAO grava comments no app_state', sqlstate = '42501', sqlstate||' '||sqlerrm); end;
  begin
    insert into asset_manager.app_state(collection, data) values ('checklists', '[]'::jsonb);
    insert into t_res(teste, ok, detalhe) values ('C1 ainda grava checklists', true, 'ok');
  exception when others then insert into t_res(teste, ok, detalhe) values ('C1 ainda grava checklists', false, sqlstate||' '||sqlerrm); end;
  insert into t_res(teste, ok, detalhe) values ('C1 recebe numero de chamado da sequencia', asset_manager.next_ticket_id() ~ '^TK-[0-9]{3,}$', 'ok');
end $t$;
reset role;

-- ===== Gestor L1 (equipe: C1) =====
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true),
       set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', true);
do $t$ declare n int; begin
  select count(*) into n from asset_manager.support_tickets where requester_id = '00000000-0000-0000-0000-0000000000c1';
  insert into t_res(teste, ok, detalhe) values ('L1 ve os chamados da equipe (C1)', n >= 1, 'viu '||n);
  select count(*) into n from asset_manager.support_tickets where requester_id = '00000000-0000-0000-0000-0000000000c2';
  insert into t_res(teste, ok, detalhe) values ('L1 NAO ve chamado de quem nao e da equipe (C2)', n = 0, 'viu '||n);
  select count(*) into n from asset_manager.support_ticket_comments where is_internal;
  insert into t_res(teste, ok, detalhe) values ('L1 NAO ve comentario interno', n = 0, 'viu '||n);
  select count(*) into n from asset_manager.support_ticket_comments where ticket_id = 'TK-901';
  insert into t_res(teste, ok, detalhe) values ('L1 ve comentarios nao internos do chamado da equipe', n >= 1, 'viu '||n);
  update asset_manager.support_tickets set status = 'fechado' where id = 'TK-901'; get diagnostics n = row_count;
  insert into t_res(teste, ok, detalhe) values ('L1 NAO altera chamado da equipe', n = 0, 'linhas '||n);
end $t$;
reset role;

-- ===== Colaborador C2 =====
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c2","role":"authenticated"}', true),
       set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c2', true);
do $t$ declare n int; begin
  select count(*) into n from asset_manager.support_tickets where requester_id = '00000000-0000-0000-0000-0000000000c1';
  insert into t_res(teste, ok, detalhe) values ('C2 NAO ve chamado de C1 (mesmo sendo do mesmo perfil)', n = 0, 'viu '||n);
  select count(*) into n from asset_manager.support_tickets;
  insert into t_res(teste, ok, detalhe) values ('C2 ve so o proprio', n = 1, 'viu '||n);
end $t$;
reset role;

-- ===== Tecnico e Admin (staff) =====
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a2","role":"authenticated"}', true),
       set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a2', true);
do $t$ declare n int; begin
  select count(*) into n from asset_manager.support_tickets;
  insert into t_res(teste, ok, detalhe) values ('Tecnico ve todos os chamados', n >= 4, 'viu '||n);
  select count(*) into n from asset_manager.support_ticket_comments where is_internal;
  insert into t_res(teste, ok, detalhe) values ('Tecnico ve comentario interno', n >= 1, 'viu '||n);
  update asset_manager.support_tickets set status = 'andamento' where id = 'TK-901'; get diagnostics n = row_count;
  insert into t_res(teste, ok, detalhe) values ('Tecnico altera chamado', n = 1, 'linhas '||n);
  begin
    insert into asset_manager.support_ticket_comments(id, ticket_id, author_uid, is_internal, details) values ('CMT-920', 'TK-901', '00000000-0000-0000-0000-0000000000a2', true, '{}');
    insert into asset_manager.support_articles(id, details) values ('kb903', '{}');
    insert into asset_manager.support_tickets_trash(id, requester_id, details) values ('TK-802', null, '{}');
    insert into t_res(teste, ok, detalhe) values ('Tecnico grava comentario interno, artigo e lixeira', true, 'ok');
  exception when others then insert into t_res(teste, ok, detalhe) values ('Tecnico grava comentario interno, artigo e lixeira', false, sqlstate||' '||sqlerrm); end;
  select count(*) into n from asset_manager.app_state where collection = 'tickets';
  insert into t_res(teste, ok, detalhe) values ('Tecnico le o app_state completo', n = 1, 'viu '||n);
end $t$;
reset role;

-- ===== anon =====
set local role anon;
do $t$ declare n int; begin
  begin perform count(*) from asset_manager.support_tickets; insert into t_res(teste, ok, detalhe) values ('anon NAO le chamados', false, 'leu');
  exception when others then insert into t_res(teste, ok, detalhe) values ('anon NAO le chamados', sqlstate = '42501', sqlstate||' '||sqlerrm); end;
  begin perform asset_manager.next_ticket_id(); insert into t_res(teste, ok, detalhe) values ('anon NAO executa next_ticket_id', false, 'executou');
  exception when others then insert into t_res(teste, ok, detalhe) values ('anon NAO executa next_ticket_id', sqlstate = '42501', sqlstate||' '||sqlerrm); end;
end $t$;
reset role;

do $t$ declare r text; begin
  select string_agg(json_build_object('n', ordem, 'teste', teste, 'ok', ok, 'detalhe', detalhe)::text, E'\n' order by ordem) into r from t_res;
  raise exception 'RESULTADO_DO_TESTE %', r;
end $t$;
rollback;
