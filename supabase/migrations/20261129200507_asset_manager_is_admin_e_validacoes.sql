-- Spec 006 / M1 de 7 — funcoes de apoio: is_admin() e validadores de CPF e telefone.
--   is_admin()           : irma de is_staff(); verdadeiro so para o nivel Administrador do portal.
--   cpf_valido(text)     : 11 digitos, nao repetidos, dois digitos verificadores corretos.
--   telefone_br_valido() : 10 ou 11 digitos (aceita +55), DDD existente, celular comeca com 9.
-- Mesma regra de public/js/domain/documentos.js (a tabela de casos e compartilhada: tests/fixtures/documentos-casos.json).
-- Ordem: aplicar ANTES de M2. Nao altera nenhuma tabela.
-- Reversao: drop function asset_manager.telefone_br_valido(text); drop function asset_manager.cpf_valido(text);
--           drop function asset_manager.is_admin();  (so depois de reverter M2 a M7, que dependem delas)

create or replace function asset_manager.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select p.level from public.profiles p where p.id = (select auth.uid())),
    ''
  ) ~* 'admin';
$$;

create or replace function asset_manager.cpf_valido(p text)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  d text;
  s int;
  r int;
  i int;
begin
  d := regexp_replace(coalesce(p, ''), '\D', '', 'g');
  if length(d) <> 11 or d ~ '^(\d)\1{10}$' then
    return false;
  end if;
  s := 0;
  for i in 1..9 loop s := s + substr(d, i, 1)::int * (11 - i); end loop;
  r := (s * 10) % 11;
  if r = 10 then r := 0; end if;
  if r <> substr(d, 10, 1)::int then return false; end if;
  s := 0;
  for i in 1..10 loop s := s + substr(d, i, 1)::int * (12 - i); end loop;
  r := (s * 10) % 11;
  if r = 10 then r := 0; end if;
  return r = substr(d, 11, 1)::int;
end;
$$;

create or replace function asset_manager.telefone_br_valido(p text)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  d text;
  ddd int;
begin
  d := regexp_replace(coalesce(p, ''), '\D', '', 'g');
  if length(d) in (12, 13) and left(d, 2) = '55' then
    d := substr(d, 3);
  end if;
  if length(d) not in (10, 11) then
    return false;
  end if;
  ddd := left(d, 2)::int;
  if ddd not in (11,12,13,14,15,16,17,18,19, 21,22,24,27,28, 31,32,33,34,35,37,38,
                 41,42,43,44,45,46,47,48,49, 51,53,54,55, 61,62,63,64,65,66,67,68,69,
                 71,73,74,75,77,79, 81,82,83,84,85,86,87,88,89, 91,92,93,94,95,96,97,98,99) then
    return false;
  end if;
  if length(d) = 11 and substr(d, 3, 1) <> '9' then
    return false;
  end if;
  return true;
end;
$$;

revoke execute on function asset_manager.is_admin() from public, anon;
revoke execute on function asset_manager.cpf_valido(text) from public, anon;
revoke execute on function asset_manager.telefone_br_valido(text) from public, anon;
grant execute on function asset_manager.is_admin() to authenticated;
grant execute on function asset_manager.cpf_valido(text) to authenticated;
grant execute on function asset_manager.telefone_br_valido(text) to authenticated;
