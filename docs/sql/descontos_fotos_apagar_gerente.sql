-- Descontos de EPI: o GERENTE também pode apagar a foto (🗑️) dos descontos dos CCs dele   (03/12/2026)
-- (antes só o administrador apagava). Visualizador continua só vendo.
create policy "desc_fotos_apagar_gerente" on storage.objects for delete to authenticated
  using (bucket_id = 'descontos-fotos' and public.descontos_cc_meu((storage.foldername(name))[1]) and public.acesso_nivel('gerente') = 'editar');

-- DESFAZER:
-- drop policy if exists "desc_fotos_apagar_gerente" on storage.objects;
