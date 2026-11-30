-- Spec 006 / M5 de 7 — bucket PRIVADO para fotos e PDFs (FR10), com leitura/escrita por perfil.
--   Caminhos: termos/<id_termo>/<arquivo>  e  ativos/<uid>/<arquivo>.
--   Leitura : equipe (Admin/Tecnico), ou o colaborador dono do termo (colaborador_id = auth.uid(), nao excluido).
--   Escrita : equipe. Alterar/apagar: so Administrador, e nunca sob termos/<id> de termo assinado.
-- Limite por arquivo: 10 MB (valor da issue #57). AJUSTAR file_size_limit conforme a cota do plano do projeto.
-- Nesta fase so se cria o bucket e as politicas; migrar as fotos hoje em base64 dentro do JSON e trabalho das issues #57/#61.
-- Ordem: depois de M2 (as politicas leem asset_manager.termos).
-- Reversao: drop policy "am_anexos_*" on storage.objects; delete from storage.buckets where id = 'am-anexos' (bucket vazio).

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('am-anexos', 'am-anexos', false, 10485760,
        array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists am_anexos_read on storage.objects;
create policy am_anexos_read on storage.objects for select to authenticated
  using (
    bucket_id = 'am-anexos'
    and (
      asset_manager.is_staff()
      or (
        (storage.foldername(name))[1] = 'termos'
        and exists (
          select 1 from asset_manager.termos t
          where t.id = (storage.foldername(name))[2]
            and t.colaborador_id = (select auth.uid())
            and t.deleted_at is null
        )
      )
    )
  );

drop policy if exists am_anexos_insert on storage.objects;
create policy am_anexos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'am-anexos' and asset_manager.is_staff());

drop policy if exists am_anexos_update on storage.objects;
create policy am_anexos_update on storage.objects for update to authenticated
  using (
    bucket_id = 'am-anexos' and asset_manager.is_admin()
    and ((storage.foldername(name))[1] <> 'termos'
         or not exists (select 1 from asset_manager.termos t
                        where t.id = (storage.foldername(name))[2] and t.status = 'assinado'))
  )
  with check (bucket_id = 'am-anexos' and asset_manager.is_admin());

drop policy if exists am_anexos_delete on storage.objects;
create policy am_anexos_delete on storage.objects for delete to authenticated
  using (
    bucket_id = 'am-anexos' and asset_manager.is_admin()
    and ((storage.foldername(name))[1] <> 'termos'
         or not exists (select 1 from asset_manager.termos t
                        where t.id = (storage.foldername(name))[2] and t.status = 'assinado'))
  );
