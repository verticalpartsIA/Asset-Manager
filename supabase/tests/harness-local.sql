-- Preparação de um Postgres LOCAL descartável para rodar os testes de supabase/tests/*.sql sem tocar em produção.
-- Cria papéis, auth.uid(), public.profiles (mínimo), storage e cron de mentira; depois aplique supabase/migrations/*.sql em ordem.
-- Uso: createdb am; psql -d am -f supabase/tests/harness-local.sql; for f in supabase/migrations/*.sql; do psql -d am -f $f; done;
--      psql -d am -f supabase/tests/spec-007-rls.test.sql   (esperado: falhas = 0)
-- Se os papéis anon/authenticated/service_role já existirem no cluster, ignore os erros de CREATE ROLE.
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema extensions; create schema auth; create extension if not exists pgcrypto schema extensions;
create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create or replace function auth.role() returns text language sql stable as $$ select 'authenticated' $$;
create table public.profiles(id uuid primary key, name text, email text, role text default 'Colaborador', is_active boolean default true, department text, level text, is_department_lead boolean default false, is_placeholder boolean default false, manager_id uuid, created_at timestamptz default now(), updated_at timestamptz default now(), job_title text, unit text, celular text, power_level text, values_access text);
grant usage on schema public to anon, authenticated, service_role; grant select on public.profiles to authenticated, anon, service_role;
create schema storage; create table storage.buckets(id text primary key, name text, public boolean default false, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects(id uuid default gen_random_uuid(), bucket_id text, name text, owner uuid, metadata jsonb); alter table storage.objects enable row level security;
create function storage.foldername(n text) returns text[] language sql as $$ select string_to_array(n,'/') $$;
grant usage on schema storage to authenticated, anon;
create schema cron; create function cron.schedule(a text,b text,c text) returns bigint language sql as $$ select 1::bigint $$; create function cron.unschedule(a text) returns boolean language sql as $$ select true $$;
