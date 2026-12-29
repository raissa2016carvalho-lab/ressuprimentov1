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

-- Tabelão (29/12): o que é digitado na tela, por mês × região × fornecedor.
create table public.cavas_notas (
  periodo text not null,
  regiao text not null default '',
  fornecedor text not null default '',
  nf text,
  valor numeric,
  verde boolean not null default false,
  atualizado_por text default (auth.jwt() ->> 'email'),
  atualizado_em timestamptz not null default now(),
  primary key (periodo, regiao, fornecedor)
);
comment on table public.cavas_notas is 'Sistema de cavas, tabelão: N° da NF, valor da nota do fornecedor e linha pintada de verde. regiao e fornecedor em minúsculas e sem acento.';
create function public.cavas_notas_carimbo() returns trigger language plpgsql set search_path to 'public' as $$
begin new.atualizado_por := auth.jwt() ->> 'email'; new.atualizado_em := now(); return new; end $$;
create trigger cavas_notas_carimbo before insert or update on public.cavas_notas for each row execute function public.cavas_notas_carimbo();
alter table public.cavas_notas enable row level security;
revoke all on public.cavas_notas from anon, authenticated;
grant select, insert, update on public.cavas_notas to authenticated;
create policy cavas_not_ler on public.cavas_notas for select to authenticated using ((select acesso_nivel('cavas')) in ('ver','editar'));
create policy cavas_not_incluir on public.cavas_notas for insert to authenticated with check ((select acesso_nivel('cavas')) = 'editar');
create policy cavas_not_alterar on public.cavas_notas for update to authenticated using ((select acesso_nivel('cavas')) = 'editar') with check ((select acesso_nivel('cavas')) = 'editar');

-- Desfazer (apaga também as planilhas enviadas):
-- drop function public.cavas_enviar(text,text,text,text[],jsonb); drop table public.cavas_linhas; drop table public.cavas_envios;
-- Só o tabelão: drop table public.cavas_notas; drop function public.cavas_notas_carimbo();
