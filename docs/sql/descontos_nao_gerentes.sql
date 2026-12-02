-- Descontos de EPI: quem só OBSERVA não conta como gerente nas análises (02/12/2026)
-- Administradores (perfis_usuario.role = 'admin') e quem tem "somente visualizar" no painel do gerente
-- acompanham os CCs, mas os descontos não são atribuídos a eles.
-- A função só devolve a lista de e-mails (nada é alterado). Os gerentes podem chamar; não lê outras colunas.

create or replace function public.descontos_nao_gerentes()
returns setof text
language sql stable security definer set search_path to 'public' as $$
  select lower(trim(email)) from public.perfis_usuario where role = 'admin'
  union
  select lower(trim(email)) from public.acesso_painel where painel = 'gerente' and somente_ver
$$;
revoke all on function public.descontos_nao_gerentes() from public, anon;
grant execute on function public.descontos_nao_gerentes() to authenticated;

-- DESFAZER:
-- drop function public.descontos_nao_gerentes();
