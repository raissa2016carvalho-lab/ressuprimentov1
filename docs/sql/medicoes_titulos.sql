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
