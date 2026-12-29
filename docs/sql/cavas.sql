-- Sistema de cavas (cavas.html): tabelas no padrão dos painéis (acesso_nivel + RLS). Só cria objetos novos.
-- Acesso: usuários logados com o painel "cavas" liberado na tela Acessos (admin vê tudo).
create table public.cavas_envios (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('prod','fat')),
  nome text not null,
  modo text not null default 'soma' check (modo in ('soma','troca')),
  periodos text[] not null default '{}',
  total integer not null,
  criado_por text default (auth.jwt() ->> 'email'),
  criado_em timestamptz not null default now()
);
comment on table public.cavas_envios is 'Sistema de cavas: cada planilha enviada (prod = produção, fat = faturamento). modo troca substitui, na leitura, os mesmos períodos dos envios anteriores.';
create table public.cavas_linhas (
  envio_id uuid not null references public.cavas_envios(id) on delete cascade,
  n integer not null,
  ot text not null,
  periodo text not null default '',
  qtd numeric not null,
  empresa text,
  regiao text,
  valor numeric,
  primary key (envio_id, n)
);
comment on table public.cavas_linhas is 'Sistema de cavas: linhas das planilhas. periodo em AAAA-MM quando reconhecido.';
create index cavas_linhas_ot on public.cavas_linhas (ot);

alter table public.cavas_envios enable row level security;
alter table public.cavas_linhas enable row level security;
revoke all on public.cavas_envios, public.cavas_linhas from anon, authenticated;
grant select, insert, delete on public.cavas_envios, public.cavas_linhas to authenticated;
create policy cavas_env_ler on public.cavas_envios for select to authenticated using (acesso_nivel('cavas') in ('ver','editar'));
create policy cavas_env_incluir on public.cavas_envios for insert to authenticated with check (acesso_nivel('cavas') = 'editar');
create policy cavas_env_excluir on public.cavas_envios for delete to authenticated using (acesso_nivel('cavas') = 'editar');
create policy cavas_lin_ler on public.cavas_linhas for select to authenticated using ((select acesso_nivel('cavas')) in ('ver','editar'));
create policy cavas_lin_incluir on public.cavas_linhas for insert to authenticated with check ((select acesso_nivel('cavas')) = 'editar');
create policy cavas_lin_excluir on public.cavas_linhas for delete to authenticated using ((select acesso_nivel('cavas')) = 'editar');

-- Grava o envio e as linhas de uma vez: ou entra tudo, ou nada.
create function public.cavas_enviar(p_tipo text, p_nome text, p_modo text, p_periodos text[], p_linhas jsonb)
returns uuid language plpgsql security invoker set search_path to 'public' as $$
declare v uuid;
begin
  insert into cavas_envios (tipo, nome, modo, periodos, total)
    values (p_tipo, p_nome, p_modo, p_periodos, jsonb_array_length(p_linhas)) returning id into v;
  insert into cavas_linhas (envio_id, n, ot, periodo, qtd, empresa, regiao, valor)
    select v, o, l->>'ot', coalesce(l->>'periodo',''), (l->>'qtd')::numeric, l->>'empresa', l->>'regiao', (l->>'valor')::numeric
      from jsonb_array_elements(p_linhas) with ordinality t(l, o);
  return v;
end $$;
revoke execute on function public.cavas_enviar(text,text,text,text[],jsonb) from public, anon;
grant execute on function public.cavas_enviar(text,text,text,text[],jsonb) to authenticated;

-- Desfazer (apaga também as planilhas enviadas):
-- drop function public.cavas_enviar(text,text,text,text[],jsonb); drop table public.cavas_linhas; drop table public.cavas_envios;
