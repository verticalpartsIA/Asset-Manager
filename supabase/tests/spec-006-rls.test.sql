-- Teste da Spec 006 (migrations 20261129200507..100500: termos, historico e notificacoes por registro com RLS por perfil,
-- retencao e purga). NAO deixa nada: tudo roda numa transacao que termina em ROLLBACK, depois de imprimir uma linha por
-- verificacao. Rode num branch/projeto com M1-M6 aplicadas (psql -f). Cria perfis de mentira (ids fixos) dentro da transacao.
-- Esperado: nenhuma linha com ok = false.
begin;
create temp table t_res(ordem serial, teste text, ok boolean, detalhe text);
grant all on t_res to public; grant usage on sequence t_res_ordem_seq to public;

-- ===== Paridade CPF/telefone (mesma tabela de casos de tests/fixtures/documentos-casos.json) =====
insert into t_res(teste, ok, detalhe)
select 'cpf_valido ' || c, asset_manager.cpf_valido(c) = esperado, asset_manager.cpf_valido(c)::text
from (values ('529.982.247-25', true), ('52998224725', true), ('111.111.111-11', false), ('00000000000', false),
             ('123.456.789-00', false), ('1234', false), ('', false)) v(c, esperado);
insert into t_res(teste, ok, detalhe)
select 'telefone_br_valido ' || c, asset_manager.telefone_br_valido(c) = esperado, asset_manager.telefone_br_valido(c)::text
from (values ('(11) 91234-5678', true), ('(11) 1234-5678', true), ('(00) 91234-5678', false), ('(10) 91234-5678', false),
             ('(11) 9123-456', false), ('(11) 81234-5678', false), ('+55 11 91234-5678', true)) v(c, esperado);

-- ===== Fixtures (como dono) =====
insert into public.profiles(id, name, email, level) values
  ('00000000-0000-0000-0000-0000000000a1', 'Admin T',   'admin@t.test', 'Administrador'),
  ('00000000-0000-0000-0000-0000000000a2', 'Tecnico T', 'tec@t.test',   'Tecnico'),
  ('00000000-0000-0000-0000-0000000000c1', 'Colab 1',   'c1@t.test',    'Colaborador'),
  ('00000000-0000-0000-0000-0000000000c2', 'Colab 2',   'c2@t.test',    'Colaborador')
on conflict (id) do nothing;

select set_config('asset_manager.migracao', 'on', true); -- fixtures legadas podem ter CPF ruim
insert into asset_manager.termos(id, colaborador_id, status, details) values
  ('T-1', '00000000-0000-0000-0000-0000000000c1', 'rascunho', '{"colaborador_documento":"529.982.247-25","observacao":"a"}'),
  ('T-2', '00000000-0000-0000-0000-0000000000c2', 'rascunho', '{"colaborador_documento":"529.982.247-25"}'),
  ('T-3', '00000000-0000-0000-0000-0000000000c1', 'assinado', '{"colaborador_documento":"529.982.247-25"}'),
  ('T-4', null,                                   'assinado', '{"colaborador_nome":"Legado","colaborador_documento":"123"}'),
  ('T-5', '00000000-0000-0000-0000-0000000000c1', 'rascunho', '{"colaborador_documento":"123","observacao":"legado invalido"}'),
  ('T-6', '00000000-0000-0000-0000-0000000000c1', 'enviado',  '{"colaborador_documento":"529.982.247-25"}');
insert into asset_manager.termo_assinaturas(termo_id, token_hash, canal, status, expira_em, conteudo, assinante_nome, assinado_em)
  values ('T-6', 'hash-t6', 'EMAIL', 'assinado', now() + interval '1 day', '{}', 'Cida', now());
insert into asset_manager.termos(id, colaborador_id, status, details, deleted_at, retain_until) values
  ('T-VENC',  '00000000-0000-0000-0000-0000000000c1', 'rascunho', '{}', now() - interval '6 years', now() - interval '1 day'),
  ('T-VENCA', '00000000-0000-0000-0000-0000000000c1', 'assinado', '{}', now() - interval '6 years', now() - interval '1 day');
select set_config('asset_manager.migracao', 'off', true);

insert into asset_manager.assets(uid, status) values ('VP-T-1', 'Alocado'), ('VP-T-2', 'Disponível');
insert into asset_manager.allocations(asset_id, app_id, is_current, details)
  select id, 'AL1', true, '{"employee_id":"00000000-0000-0000-0000-0000000000c1"}'::jsonb from asset_manager.assets where uid = 'VP-T-1';
insert into asset_manager.asset_history_entries(id, asset_uid, origem, termo_id, details) values
  ('H1', 'VP-T-1', 'sistema', null,  '{"tipo_movimentacao":"DEVOLUCAO","parecer":"p1","alocacao_id":"AL0"}'),
  ('H2', 'VP-T-1', 'sistema', null,  '{"tipo_movimentacao":"ALOCACAO","parecer":"p2","alocacao_id":"AL1"}'),
  ('H3', 'VP-T-2', 'sistema', 'T-3', '{"tipo_movimentacao":"ALOCACAO","parecer":"p3","alocacao_id":"AL9"}'),
  ('H4', 'VP-T-2', 'sistema', null,  '{"tipo_movimentacao":"DEVOLUCAO","parecer":"p4"}');
insert into asset_manager.asset_history_entries(id, asset_uid, details, deleted_at, retain_until) values
  ('H-VENC', 'VP-T-2', '{}', now() - interval '6 years', now() - interval '1 day');
insert into asset_manager.notificacoes(id, tipo, audience, details) values
  ('N-EST', 'estoque', 'equipe', '{}'), ('N-CHK', 'checklist', 'todos', '{}');

-- ===== Purga (como dono, antes de trocar de perfil) =====
do $t$ declare n int; begin
  n := asset_manager.purgar_excluidos();
  insert into t_res(teste, ok, detalhe) values ('purga apaga termo e historico vencidos', n = 2, 'apagou '||n);
  insert into t_res(teste, ok, detalhe) select 'purga NAO apaga termo assinado', count(*) = 1, 'restou '||count(*) from asset_manager.termos where id = 'T-VENCA';
end $t$;

-- ===== Tecnico =====
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a2', true);
do $t$ declare n int; begin
  select count(*) into n from asset_manager.termos;
  insert into t_res(teste, ok, detalhe) values ('Tecnico le os termos nao excluidos', n >= 5, 'viu '||n);
  update asset_manager.termos set details = details || '{"x":1}' where id = 'T-1';
  get diagnostics n = row_count;
  insert into t_res(teste, ok, detalhe) values ('Tecnico NAO edita termo', n = 0, 'linhas '||n);
  begin delete from asset_manager.termos where id = 'T-1'; get diagnostics n = row_count;
    insert into t_res(teste, ok, detalhe) values ('Tecnico NAO exclui termo (delete)', n = 0, 'linhas '||n);
  exception when others then insert into t_res(teste, ok, detalhe) values ('Tecnico NAO exclui termo (delete)', sqlstate = '42501', sqlstate); end;
  begin insert into asset_manager.termos(id, status, details) values ('T-X', 'rascunho', '{}');
    insert into t_res(teste, ok, detalhe) values ('Tecnico NAO cria termo', false, 'criou');
  exception when others then insert into t_res(teste, ok, detalhe) values ('Tecnico NAO cria termo', sqlstate = '42501', sqlstate); end;
  begin insert into asset_manager.asset_history_entries(id, asset_uid, details) values ('H-T', 'VP-T-2', '{"parecer":"t"}');
    insert into t_res(teste, ok, detalhe) values ('Tecnico insere historico', true, 'ok');
  exception when others then insert into t_res(teste, ok, detalhe) values ('Tecnico insere historico', false, sqlstate||' '||sqlerrm); end;
  update asset_manager.asset_history_entries set details = details || '{"parecer":"novo"}' where id = 'H4';
  get diagnostics n = row_count;
  insert into t_res(teste, ok, detalhe) values ('Tecnico NAO edita historico', n = 0, 'linhas '||n);
  select count(*) into n from asset_manager.notificacoes where audience = 'equipe';
  insert into t_res(teste, ok, detalhe) values ('Tecnico ve alerta de estoque', n = 1, 'viu '||n);
end $t$;
reset role;

-- ===== Colaborador C1 =====
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c1', true);
do $t$ declare n int; begin
  select count(*) into n from asset_manager.termos;
  insert into t_res(teste, ok, detalhe) values ('C1 ve so os proprios termos (T-1, T-3, T-5, T-6)', n = 4, 'viu '||n);
  select count(*) into n from asset_manager.termos where id = 'T-2';
  insert into t_res(teste, ok, detalhe) values ('C1 NAO ve termo de C2', n = 0, 'viu '||n);
  update asset_manager.termos set details = details || '{"x":1}' where id = 'T-1';
  get diagnostics n = row_count;
  insert into t_res(teste, ok, detalhe) values ('C1 NAO edita o proprio termo', n = 0, 'linhas '||n);
  select count(*) into n from asset_manager.notificacoes;
  insert into t_res(teste, ok, detalhe) values ('C1 NAO ve alerta de estoque, ve o de checklist', n = 1, 'viu '||n);
  begin insert into asset_manager.notificacoes(id, tipo, audience, details) values ('N-C1', 'checklist', 'todos', '{}');
    insert into t_res(teste, ok, detalhe) values ('C1 gera notificacao de checklist', true, 'ok');
  exception when others then insert into t_res(teste, ok, detalhe) values ('C1 gera notificacao de checklist', false, sqlstate||' '||sqlerrm); end;
  begin insert into asset_manager.notificacoes(id, tipo, audience, details) values ('N-C1B', 'estoque', 'equipe', '{}');
    insert into t_res(teste, ok, detalhe) values ('C1 NAO gera alerta de equipe', false, 'gravou');
  exception when others then insert into t_res(teste, ok, detalhe) values ('C1 NAO gera alerta de equipe', sqlstate = '42501', sqlstate); end;
  begin insert into asset_manager.notificacao_leituras(notificacao_id, user_id, lida_em) values ('N-CHK', '00000000-0000-0000-0000-0000000000c1', now());
    insert into t_res(teste, ok, detalhe) values ('C1 marca a propria leitura', true, 'ok');
  exception when others then insert into t_res(teste, ok, detalhe) values ('C1 marca a propria leitura', false, sqlstate||' '||sqlerrm); end;
  begin insert into asset_manager.notificacao_leituras(notificacao_id, user_id, lida_em) values ('N-CHK', '00000000-0000-0000-0000-0000000000c2', now());
    insert into t_res(teste, ok, detalhe) values ('C1 NAO marca leitura de outro usuario', false, 'gravou');
  exception when others then insert into t_res(teste, ok, detalhe) values ('C1 NAO marca leitura de outro usuario', sqlstate = '42501', sqlstate); end;
  select count(*) into n from asset_manager.asset_history_entries;
  insert into t_res(teste, ok, detalhe) values ('C1 ve so o historico do dispositivo que detem (H1, H2)', n = 2, 'viu '||n);
end $t$;
reset role;

-- ===== Colaborador C2: nao ve leitura do C1 =====
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c2', true);
do $t$ declare n int; begin
  select count(*) into n from asset_manager.notificacao_leituras;
  insert into t_res(teste, ok, detalhe) values ('C2 NAO ve leituras do C1', n = 0, 'viu '||n);
  select count(*) into n from asset_manager.termos;
  insert into t_res(teste, ok, detalhe) values ('C2 ve so o proprio termo', n = 1, 'viu '||n);
end $t$;
reset role;

-- ===== Administrador =====
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
do $t$ declare n int; r record; begin
  update asset_manager.termos set details = details || '{"observacao":"b"}' where id = 'T-1';
  get diagnostics n = row_count;
  insert into t_res(teste, ok, detalhe) values ('Admin edita termo em rascunho', n = 1, 'linhas '||n);
  begin update asset_manager.termos set details = details || '{"colaborador_documento":"111.111.111-11"}' where id = 'T-1';
    insert into t_res(teste, ok, detalhe) values ('Admin NAO grava CPF invalido', false, 'gravou');
  exception when others then insert into t_res(teste, ok, detalhe) values ('Admin NAO grava CPF invalido', sqlstate = '23514', sqlstate||' '||sqlerrm); end;
  begin update asset_manager.termos set details = details || '{"colaborador_telefone":"(00) 91234-5678"}' where id = 'T-1';
    insert into t_res(teste, ok, detalhe) values ('Admin NAO grava telefone invalido', false, 'gravou');
  exception when others then insert into t_res(teste, ok, detalhe) values ('Admin NAO grava telefone invalido', sqlstate = '23514', sqlstate||' '||sqlerrm); end;
  update asset_manager.termos set details = details || '{"observacao":"outro campo"}' where id = 'T-5';
  get diagnostics n = row_count;
  insert into t_res(teste, ok, detalhe) values ('Admin edita outro campo de termo com CPF legado invalido', n = 1, 'linhas '||n);
  select count(*) into n from asset_manager.termos_dados_invalidos;
  insert into t_res(teste, ok, detalhe) values ('visao lista os termos com CPF invalido (T-4, T-5)', n = 2, 'viu '||n);
  begin update asset_manager.termos set details = details || '{"observacao":"z"}' where id = 'T-6';
    insert into t_res(teste, ok, detalhe) values ('Admin NAO edita termo cuja assinatura ja chegou (so sincroniza o status)', false, 'editou');
  exception when others then insert into t_res(teste, ok, detalhe) values ('Admin NAO edita termo cuja assinatura ja chegou (so sincroniza o status)', sqlstate = '42501', sqlstate); end;
  update asset_manager.termos set status = 'assinado', details = details || '{"status":"assinado","assinado_em":"x"}' where id = 'T-6';
  get diagnostics n = row_count;
  insert into t_res(teste, ok, detalhe) values ('Admin sincroniza enviado -> assinado quando a assinatura chegou', n = 1, 'linhas '||n);
  begin update asset_manager.termos set details = details || '{"observacao":"depois"}' where id = 'T-6';
    insert into t_res(teste, ok, detalhe) values ('depois de assinado o termo e imutavel', false, 'editou');
  exception when others then insert into t_res(teste, ok, detalhe) values ('depois de assinado o termo e imutavel', sqlstate = '42501', sqlstate); end;
  begin update asset_manager.termos set details = details || '{"observacao":"z"}' where id = 'T-3';
    insert into t_res(teste, ok, detalhe) values ('Admin NAO edita termo assinado', false, 'editou');
  exception when others then insert into t_res(teste, ok, detalhe) values ('Admin NAO edita termo assinado', sqlstate = '42501', sqlstate); end;
  begin update asset_manager.termos set deleted_at = now(), delete_reason = 'x' where id = 'T-3';
    insert into t_res(teste, ok, detalhe) values ('Admin NAO exclui termo assinado', false, 'excluiu');
  exception when others then insert into t_res(teste, ok, detalhe) values ('Admin NAO exclui termo assinado', sqlstate = '42501', sqlstate); end;
  update asset_manager.termos set colaborador_id = '00000000-0000-0000-0000-0000000000c2' where id = 'T-4';
  get diagnostics n = row_count;
  insert into t_res(teste, ok, detalhe) values ('Admin vincula colaborador em termo assinado legado (colaborador_id nulo)', n = 1, 'linhas '||n);
  begin update asset_manager.termos set colaborador_id = '00000000-0000-0000-0000-0000000000c1' where id = 'T-4';
    insert into t_res(teste, ok, detalhe) values ('Admin NAO troca vinculo ja existente em termo assinado', false, 'trocou');
  exception when others then insert into t_res(teste, ok, detalhe) values ('Admin NAO troca vinculo ja existente em termo assinado', sqlstate = '42501', sqlstate); end;
  begin update asset_manager.termos set deleted_at = now() where id = 'T-2';
    insert into t_res(teste, ok, detalhe) values ('exclusao logica exige motivo', false, 'excluiu sem motivo');
  exception when others then insert into t_res(teste, ok, detalhe) values ('exclusao logica exige motivo', sqlstate = '23514', sqlstate); end;
  update asset_manager.termos set deleted_at = now(), delete_reason = 'duplicado' where id = 'T-2';
  select * into r from asset_manager.termos where id = 'T-2';
  insert into t_res(teste, ok, detalhe) values ('exclusao logica grava autor, data e retencao de 5 anos',
    r.deleted_by = '00000000-0000-0000-0000-0000000000a1' and r.retain_until > now() + interval '4 years 364 days',
    coalesce(r.retain_until::text, 'sem retain_until'));
  begin delete from asset_manager.termos where id = 'T-1'; get diagnostics n = row_count;
    insert into t_res(teste, ok, detalhe) values ('Admin NAO apaga fisicamente termo', n = 0, 'linhas '||n);
  exception when others then insert into t_res(teste, ok, detalhe) values ('Admin NAO apaga fisicamente termo', sqlstate = '42501', sqlstate); end;
  begin update asset_manager.termos set deleted_at = null where id = 'T-2';
    insert into t_res(teste, ok, detalhe) values ('termo excluido nao e restaurado', false, 'restaurou');
  exception when others then insert into t_res(teste, ok, detalhe) values ('termo excluido nao e restaurado', sqlstate = '42501', sqlstate); end;

  -- historico
  update asset_manager.asset_history_entries set details = details || '{"parecer":"editado"}' where id = 'H4';
  select * into r from asset_manager.asset_history_entries where id = 'H4';
  insert into t_res(teste, ok, detalhe) values ('Admin edita parecer: empilha versao e marca Editado',
    jsonb_array_length(r.versions) = 1 and r.edited_at is not null and r.edited_by is not null and r.versions -> 0 ->> 'parecer' = 'p4',
    r.versions::text);
  begin update asset_manager.asset_history_entries set asset_uid = 'OUTRO' where id = 'H4';
    insert into t_res(teste, ok, detalhe) values ('Admin NAO muda campo estrutural (asset_uid)', false, 'mudou');
  exception when others then insert into t_res(teste, ok, detalhe) values ('Admin NAO muda campo estrutural (asset_uid)', sqlstate = '42501', sqlstate); end;
  begin update asset_manager.asset_history_entries set details = details || '{"tipo":"X"}' where id = 'H4';
    insert into t_res(teste, ok, detalhe) values ('Admin NAO muda campo estrutural (details.tipo)', false, 'mudou');
  exception when others then insert into t_res(teste, ok, detalhe) values ('Admin NAO muda campo estrutural (details.tipo)', sqlstate = '42501', sqlstate); end;
  begin update asset_manager.asset_history_entries set deleted_at = now() where id = 'H4';
    insert into t_res(teste, ok, detalhe) values ('exclusao de historico exige motivo', false, 'excluiu sem motivo');
  exception when others then insert into t_res(teste, ok, detalhe) values ('exclusao de historico exige motivo', sqlstate = '23514', sqlstate); end;
  begin update asset_manager.asset_history_entries set deleted_at = now(), delete_reason = 'x' where id = 'H2';
    insert into t_res(teste, ok, detalhe) values ('NAO exclui registro da alocacao vigente', false, 'excluiu');
  exception when others then insert into t_res(teste, ok, detalhe) values ('NAO exclui registro da alocacao vigente', sqlstate = '42501', sqlstate); end;
  begin update asset_manager.asset_history_entries set deleted_at = now(), delete_reason = 'x' where id = 'H3';
    insert into t_res(teste, ok, detalhe) values ('NAO exclui registro ligado a termo assinado', false, 'excluiu');
  exception when others then insert into t_res(teste, ok, detalhe) values ('NAO exclui registro ligado a termo assinado', sqlstate = '42501', sqlstate); end;
  update asset_manager.asset_history_entries set deleted_at = now(), delete_reason = 'erro de lancamento' where id = 'H1';
  get diagnostics n = row_count;
  insert into t_res(teste, ok, detalhe) values ('Admin exclui logicamente registro comum com motivo', n = 1, 'linhas '||n);
  begin delete from asset_manager.asset_history_entries where id = 'H4'; get diagnostics n = row_count;
    insert into t_res(teste, ok, detalhe) values ('Admin NAO apaga fisicamente historico', n = 0, 'linhas '||n);
  exception when others then insert into t_res(teste, ok, detalhe) values ('Admin NAO apaga fisicamente historico', sqlstate = '42501', sqlstate); end;
end $t$;
reset role;

-- ===== Resultado =====
select ordem, teste, ok, detalhe from t_res order by ordem;
select count(*) filter (where not ok) as falhas, count(*) as total from t_res;
rollback;
