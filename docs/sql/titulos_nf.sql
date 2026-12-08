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

alter table public.titulos_nf add column if not exists cnpj text;   -- CNPJ do fornecedor (SA2), só dígitos
create index if not exists titulos_nf_cnpj on public.titulos_nf (filial, cnpj);

-- baixa do título de cada nota do NFe Master: mesma filial + número, com o mesmo CNPJ ou o mesmo fornecedor da SD1;
-- NFS-e com número longo (2026000000957 × título 957): mesma filial, CNPJ e emissão. Não depende da nota estar na SD1.
create or replace view public.nfe_baixa with (security_invoker = true) as
select n.id as nfe_id, t.baixa, t.baixa_parcial, t.saldo, t.valor, t.vencto, t.parcelas, t.fatura
from public.nfe_master n
cross join lateral (
  select x.* from (
    select t.*, 1 as pri from public.titulos_nf t
     where t.filial = n.filial and t.doc = n.numero::text
       and (t.cnpj = regexp_replace(coalesce(n.fornecedor_cnpj,''),'\D','','g')
            or t.fornecedor = (select m.sd1_fornecedor from public.nfe_sd1_painel m where m.nfe_id = n.id))
    union all
    select t.*, 2 from public.titulos_nf t
     where n.modelo = 'NFSE' and t.filial = n.filial
       and t.cnpj = regexp_replace(coalesce(n.fornecedor_cnpj,''),'\D','','g')
       and t.emissao = n.emissao::date and length(t.doc) >= 3 and n.numero::text like '%' || t.doc
  ) x
  order by x.pri, (x.emissao = n.emissao::date) desc nulls last, x.saldo nulls last
  limit 1
) t;
grant select on public.nfe_baixa to authenticated;
