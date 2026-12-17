-- Compras: setor de cada usuário que emite pedido (filtro "Setor" do painel de Compras)
-- Quem não está nesta tabela aparece como OUTROS. Para trocar o setor de alguém, é só incluir/alterar a linha aqui.
-- Mudança compatível com a tela atual: só cria tabela nova e faz o filtro de comprador aceitar vários nomes
-- separados por "|" (um nome só continua funcionando igual).

create table if not exists public.compras_setor_usuario (
  usuario    text primary key,          -- nome como vem do Protheus (C7_COMPRADOR), ex.: 'Joao Lima'
  codigo     text,                      -- código do usuário no Protheus (C7_USER), ex.: '001312'
  setor      text not null default 'COMPRAS',
  atualizado_em timestamptz not null default now()
);
alter table public.compras_setor_usuario enable row level security;
drop policy if exists compras_setor_usuario_leitura on public.compras_setor_usuario;
create policy compras_setor_usuario_leitura on public.compras_setor_usuario for select to anon, authenticated using (true);

insert into public.compras_setor_usuario (usuario, codigo, setor) values
  ('Aucilandia Vieira',  '001080', 'COMPRAS'),
  ('Silva Janaina',      '001122', 'COMPRAS'),
  ('ANDREY SOUSA',       '001300', 'COMPRAS'),
  ('Khayke Barbosa',     '001301', 'COMPRAS'),
  ('Joao Lima',          '001312', 'COMPRAS'),
  ('Julliana Santana',   '001436', 'COMPRAS'),
  ('Sandyhelly Pereira', '001622', 'COMPRAS'),
  ('Andrey Nepomuceno',  '001660', 'COMPRAS')
on conflict (usuario) do update set codigo = excluded.codigo, setor = excluded.setor, atualizado_em = now();

-- filtro de comprador: aceita 'Nome' ou 'Nome1|Nome2|...'
do $$
declare f text; d text;
begin
  foreach f in array array['compras_resumo','compras_lista_sc','compras_lista_ped','compras_det'] loop
    select pg_get_functiondef(p.oid) into d from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = f;
    d := replace(d, '(p_comp is null or comprador = p_comp)', '(p_comp is null or comprador = any(string_to_array(p_comp, ''|'')))');
    d := replace(d, '(p_comp is null or comp = p_comp)',      '(p_comp is null or comp = any(string_to_array(p_comp, ''|'')))');
    execute d;
  end loop;
end $$;
