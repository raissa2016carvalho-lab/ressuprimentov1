-- Descontos antigos da LWHZZA010 que estão SEM data de inclusão (ZZA_DATINC em branco).
-- O sync_descontos_epi.py lê a ZZA por ZZA_DATINC >= data, então esses nunca entravam no painel.
-- Ficam numa tabela à parte, só para o histórico do item (pop-up), sem entrar nos períodos da tela principal.
create table if not exists public.descontos_epi_hist (
  chave          text primary key,          -- filial|SA|produto|matrícula|SEMDATA|item
  filial         text,
  sa             text,
  item           text,
  emissao        date,                      -- data da SA (LWHSCP001.CP_EMISSAO)
  matricula      text,
  produto        text,
  quantidade     numeric,
  valor          numeric,                   -- ZZA_VALOR
  valor_desconto numeric,                   -- ZZA_VALDES
  motivo         text,
  status         text,
  integrado      text,                      -- ZZA_INTEG
  atualizado_em  timestamptz default now()
);
create index if not exists descontos_epi_hist_mat_prod on public.descontos_epi_hist (matricula, produto);
alter table public.descontos_epi_hist enable row level security;
drop policy if exists logado_le on public.descontos_epi_hist;
create policy logado_le on public.descontos_epi_hist for select to authenticated using (true);
