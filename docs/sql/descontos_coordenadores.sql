-- Descontos de EPI: lista de COORDENADORES   (04/12/2026)
-- O coordenador continua ligado aos CCs na aba Gerentes (gerentes_cc_desconto) e pode abonar/descontar,
-- mas fica marcado aqui e NÃO entra como gerente nas análises (Abonos por gerente, Análise e gráficos, análise da tela do gerente).
-- Rodar tudo no SQL Editor do Supabase.

create table if not exists public.coordenadores_desconto (
  email      text primary key,
  criado_em  timestamptz not null default now(),
  criado_por text
);
alter table public.coordenadores_desconto enable row level security;
create policy "coord_ler"   on public.coordenadores_desconto for select to authenticated using (true);
create policy "coord_admin" on public.coordenadores_desconto for all    to authenticated using (public.is_admin()) with check (public.is_admin());

-- quem não conta como gerente nas análises: administradores, "somente visualizar" e, agora, coordenadores
create or replace function public.descontos_nao_gerentes()
returns setof text
language sql stable security definer set search_path to 'public' as $$
  select lower(trim(email)) from public.perfis_usuario where role = 'admin'
  union
  select lower(trim(email)) from public.acesso_painel where painel = 'gerente' and somente_ver
  union
  select lower(trim(email)) from public.coordenadores_desconto
$$;

-- DESFAZER:
-- create or replace function public.descontos_nao_gerentes() returns setof text language sql stable security definer set search_path to 'public' as $$
--   select lower(trim(email)) from public.perfis_usuario where role = 'admin'
--   union select lower(trim(email)) from public.acesso_painel where painel = 'gerente' and somente_ver $$;
-- drop table if exists public.coordenadores_desconto;
