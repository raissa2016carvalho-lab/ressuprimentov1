-- Descontos de EPI: FOTO do EPI (opcional, 1 por desconto), enviada pelo gerente   (03/12/2026)
-- Rodar tudo de uma vez no SQL Editor do Supabase.
-- • Pasta privada "descontos-fotos" no Storage (só quem está logado e tem direito vê; limite 3 MB por foto).
-- • Caminho da foto: <CC>/<chave do desconto>.jpg  → a permissão olha o CC da pasta.
-- • Envia/troca: administrador, ou gerente do CC com acesso de EDITAR (visualizador só vê).  Apaga: só administrador.
-- • descontos_decisao ganha foto_path / foto_por / foto_em (quem enviou e quando).
-- • storage_uso(): números do card de espaço na tela do administrador (fotos e banco).

-- 1) pasta privada
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('descontos-fotos', 'descontos-fotos', false, 3145728, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

-- 2) colunas da foto
alter table public.descontos_decisao
  add column if not exists foto_path text,
  add column if not exists foto_por  text,
  add column if not exists foto_em   timestamptz;

-- 3) o CC é de quem está logado? (gerente ou visualizador cadastrado na aba Gerentes)
create or replace function public.descontos_cc_meu(p_cc text)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from gerentes_cc_desconto g
                  where lower(trim(g.email)) = lower(coalesce(auth.jwt()->>'email',''))
                    and (trim(g.cc) = p_cc or lpad(trim(g.cc), 6, '0') = p_cc))
$$;

-- 4) permissões da pasta
create policy "desc_fotos_ver" on storage.objects for select to authenticated
  using (bucket_id = 'descontos-fotos' and (public.is_admin() or public.descontos_cc_meu((storage.foldername(name))[1])));
create policy "desc_fotos_enviar" on storage.objects for insert to authenticated
  with check (bucket_id = 'descontos-fotos' and (public.is_admin() or (public.descontos_cc_meu((storage.foldername(name))[1]) and public.acesso_nivel('gerente') = 'editar')));
create policy "desc_fotos_trocar" on storage.objects for update to authenticated
  using (bucket_id = 'descontos-fotos' and (public.is_admin() or (public.descontos_cc_meu((storage.foldername(name))[1]) and public.acesso_nivel('gerente') = 'editar')))
  with check (bucket_id = 'descontos-fotos' and (public.is_admin() or (public.descontos_cc_meu((storage.foldername(name))[1]) and public.acesso_nivel('gerente') = 'editar')));
create policy "desc_fotos_apagar" on storage.objects for delete to authenticated
  using (bucket_id = 'descontos-fotos' and public.is_admin());

-- 5) números do card de espaço (só administrador)
create or replace function public.storage_uso()
returns json language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not public.is_admin() then raise exception 'Só administrador.'; end if;
  return json_build_object(
    'fotos',       (select count(*) from storage.objects where bucket_id = 'descontos-fotos'),
    'fotos_bytes', (select coalesce(sum((metadata->>'size')::bigint), 0) from storage.objects where bucket_id = 'descontos-fotos'),
    'storage_bytes', (select coalesce(sum((metadata->>'size')::bigint), 0) from storage.objects),
    'banco_bytes', pg_database_size(current_database()));
end $$;
revoke all on function public.storage_uso() from public, anon;
grant execute on function public.storage_uso() to authenticated;
revoke all on function public.descontos_cc_meu(text) from public, anon;
grant execute on function public.descontos_cc_meu(text) to authenticated;

-- ───────────── DESFAZER (rodar só se quiser tirar tudo; apague as fotos antes, pelo Storage) ─────────────
-- drop policy if exists "desc_fotos_ver" on storage.objects;
-- drop policy if exists "desc_fotos_enviar" on storage.objects;
-- drop policy if exists "desc_fotos_trocar" on storage.objects;
-- drop policy if exists "desc_fotos_apagar" on storage.objects;
-- drop function if exists public.storage_uso();
-- drop function if exists public.descontos_cc_meu(text);
-- alter table public.descontos_decisao drop column if exists foto_path, drop column if exists foto_por, drop column if exists foto_em;
-- delete from storage.buckets where id = 'descontos-fotos';   -- só funciona com a pasta vazia
