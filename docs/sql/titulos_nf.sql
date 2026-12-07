-- Títulos (contas a pagar, LWHSE2010) das notas de entrada, 1 linha por nota (todas as parcelas somadas).
-- Sobe pelo scripts/sync_titulos_nf.py. Usado pela tela de Notas (Matriz → top 30 → pop-up do fornecedor: data de baixa).
create table if not exists public.titulos_nf (
  id            text primary key,          -- filial|prefixo|doc|fornecedor|loja
  filial        text not null,             -- filial da nota (E2_FILORIG, ou E2_FILIAL)
  prefixo       text,
  doc           text not null,             -- número da nota sem zeros à esquerda (E2_NUM)
  fornecedor    text not null,             -- E2_FORNECE (mesmo código do D1_FORNECE)
  loja          text,
  emissao       date,
  parcelas      int,
  valor         numeric,
  saldo         numeric,                   -- 0 = tudo baixado
  vencto        date,                      -- vencimento da próxima parcela em aberto (ou da última)
  baixa         date,                      -- data da última baixa, só quando todas as parcelas estão baixadas
  baixa_parcial date,                      -- última baixa quando ainda falta parcela
  fatura        text,                      -- fatura (FINA290) que agrupou o título, quando houver
  atualizado_em timestamptz default now()
);
create index if not exists titulos_nf_chave on public.titulos_nf (filial, doc, fornecedor);
alter table public.titulos_nf enable row level security;
grant select on public.titulos_nf to authenticated;
drop policy if exists titulos_nf_ler on public.titulos_nf;
create policy titulos_nf_ler on public.titulos_nf for select to authenticated using (true);

-- baixa do título de cada nota do NFe Master já lançada (nfe_sd1_painel dá o fornecedor da SD1)
create or replace view public.nfe_baixa with (security_invoker = true) as
select distinct on (n.id) n.id as nfe_id, t.baixa, t.baixa_parcial, t.saldo, t.valor, t.vencto, t.parcelas, t.fatura
from public.nfe_master n
join public.nfe_sd1_painel m on m.nfe_id = n.id
join public.titulos_nf t on t.filial = n.filial and t.doc = n.numero::text and t.fornecedor = m.sd1_fornecedor
order by n.id, (t.emissao = to_date(m.sd1_emissao, 'YYYYMMDD')) desc nulls last, t.saldo nulls last;
grant select on public.nfe_baixa to authenticated;
