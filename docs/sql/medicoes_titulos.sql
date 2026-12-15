-- Medições de contrato × pedido × nota × título do contas a pagar (aba "Títulos" da tela de Notas).
-- Sobe pelo scripts/sync_medicoes_titulos.py. 1 linha por medição × pedido × nota × parcela do título.
create table if not exists public.medicoes_titulos (
  chave text primary key,
  filial text, contrato text, medicao text, pedido text,
  produtos text, qtd_produtos int,
  dt_criacao date, dt_encerramento date, dt_pedido date, origem text,
  fornecedor text, loja text, nome_fornecedor text, nome_fantasia text, cnpj text,
  valor_pedido numeric,
  nota text, serie text, especie text, tipo_nota text,
  dt_emissao_nf date, dt_lancamento date, valor_nf numeric,
  titulo_prefixo text, titulo_numero text, titulo_parcela text, titulo_tipo text,
  dt_emissao_titulo date, dt_vencimento date, dt_vencimento_real date, dt_baixa date,
  valor_titulo numeric, saldo_titulo numeric,
  atualizado_em timestamptz default now()
);
create index if not exists medicoes_titulos_fil_med on public.medicoes_titulos (filial, medicao);
create index if not exists medicoes_titulos_criacao on public.medicoes_titulos (dt_criacao);
alter table public.medicoes_titulos enable row level security;
grant select on public.medicoes_titulos to authenticated;
drop policy if exists medicoes_titulos_ler on public.medicoes_titulos;
create policy medicoes_titulos_ler on public.medicoes_titulos for select to authenticated using (true);

-- tipo da nota pelo NFe Master (a cópia da LWHSF1010 no BEQ_LWH parou em 15/02/2025):
-- filial + CNPJ + 6 últimos dígitos do nº da nota, emissão até 45 dias de diferença. A tela lê esta view.
create or replace view public.medicoes_titulos_v with (security_invoker = true) as
with t as (
  select *, ltrim(right(regexp_replace(coalesce(nota,''),'\D','','g'),6),'0') as n6 from public.medicoes_titulos
),
m as (
  select filial, regexp_replace(coalesce(fornecedor_cnpj,''),'\D','','g') as cnpj,
         ltrim(right(regexp_replace(numero::text,'\D','','g'),6),'0') as n6, modelo, emissao::date as em, integracao, status_nfe
  from public.nfe_master where emissao >= '2025-06-01'
),
x as (
  select distinct on (t.chave) t.chave, m.modelo, m.integracao, m.status_nfe
  from t join m on m.filial = t.filial and m.cnpj = t.cnpj and m.n6 = t.n6 and abs(m.em - t.dt_emissao_nf) <= 45
  where t.nota is not null
  order by t.chave, abs(m.em - t.dt_emissao_nf)
)
select t.chave, t.filial, t.contrato, t.medicao, t.pedido, t.produtos, t.qtd_produtos,
       t.dt_criacao, t.dt_encerramento, t.dt_pedido, t.origem,
       t.fornecedor, t.loja, t.nome_fornecedor, t.nome_fantasia, t.cnpj, t.valor_pedido,
       t.nota, t.serie, t.especie,
       coalesce(t.tipo_nota,
                case x.modelo when '55' then 'NF-e' when 'NFSE' then 'NFS-e' end,
                case when t.nota is not null then 'não está no NFe Master' end) as tipo_nota,
       t.dt_emissao_nf, t.dt_lancamento, t.valor_nf,
       t.titulo_prefixo, t.titulo_numero, t.titulo_parcela, t.titulo_tipo,
       t.dt_emissao_titulo, t.dt_vencimento, t.dt_vencimento_real, t.dt_baixa,
       t.valor_titulo, t.saldo_titulo, t.atualizado_em,
       x.integracao as dt_integracao,  -- data de integração no Protheus (NFe Master)
       case when t.nota is null then 'Sem nota'
            when x.status_nfe = 'C' then 'Cancelada'
            when x.status_nfe = 'D' then 'Denegada'
            when x.status_nfe = 'A' then 'Autorizada'
            else 'Não está no NFe Master' end as status_nota  -- status da nota no NFe Master
from t left join x on x.chave = t.chave;
grant select on public.medicoes_titulos_v to authenticated;
