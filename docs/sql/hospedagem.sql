-- Painel de Hospedagem e Passagem (hospedagem.html) — rodar uma vez no SQL Editor do Supabase.
-- Dados:
--   hosp_pedidos     ← sync_hospedagem.py  (Protheus: SC7 dos produtos 700000010 hotelaria, 700000140 passagem rodoviária,
--                                           700000139 passagem aérea + PEDIDOS_SCS (CC, condição, aprovação) + SD1 (nota) + SA2)
--   hosp_titulos     ← sync_hospedagem.py  (Protheus: LWHSE2010 contas a pagar — títulos dos pedidos acima e solicitações de pagamento)
--   glpi_chamados    ← upload_glpi.py      (planilha do GLPI que é salva todo dia na pasta da rede)
--   hosp_cc_contrato ← carga inicial da aba CONTRATO / CENTRO DE CUSTO da planilha de acompanhamento (editável no painel)
--   hosp_ajuste      ← o que hoje é digitado à mão na planilha (forma de pagamento, e-mail, observação, chamado), gravado pelo painel
-- Acesso: só usuários logados com o painel "hospedagem" liberado na tela Acessos (admin vê tudo).

create table if not exists public.hosp_pedidos (
  filial text not null, num text not null, item text not null,
  emissao date, produto text, tipo text, descricao text,
  quant numeric, total numeric,
  fornecedor_cod text, fornecedor_loja text, fornecedor_nome text, fornecedor_cnpj text,
  cc text, cond_pag text, conapro text, status_desc text, status_pedido text, encer text, quje numeric, obs text,
  aprovacao date, nf_doc text, nf_serie text, nf_dtdigit date, nf_valor numeric,
  atualizado_em timestamptz default now(),
  primary key (filial, num, item));
create index if not exists hosp_pedidos_emissao on public.hosp_pedidos (emissao);

create table if not exists public.hosp_titulos (
  filial text not null, prefixo text not null default '', num text not null, parcela text not null default '',
  tipo text not null default '', fornecedor_cod text not null default '', loja text not null default '',
  fornecedor_nome text, fornecedor_cnpj text, emissao date, vencto date, vencrea date, baixa date,
  valor numeric, saldo numeric, valliq numeric, descont numeric, juros numeric, multa numeric,
  hist text, natureza text, origem text, cc text, formpag text, portado text, numbor text, filorig text,
  pc_num text, pc_filial text, vinculo text,           -- vinculo: PC (histórico "PC: n"), NF (nota do pedido) ou SOLICITACAO
  atualizado_em timestamptz default now(),
  primary key (filial, prefixo, num, parcela, tipo, fornecedor_cod, loja));
create index if not exists hosp_titulos_pc on public.hosp_titulos (pc_filial, pc_num);

create table if not exists public.glpi_chamados (
  id integer primary key, titulo text, entidade text, status text, categoria text,
  ultima_atualizacao timestamptz, abertura timestamptz, requerente text, tecnico text, grupo text,
  prazo timestamptz, progresso integer, etiquetas text,
  pessoa text, data_ref date,                          -- tirados do título: "Nova Hospedagem / FULANO - 07-12-2026 (64186)"
  arquivo text, carregado_em timestamptz default now());
create index if not exists glpi_chamados_abertura on public.glpi_chamados (abertura);

create table if not exists public.hosp_cc_contrato (
  cc text primary key, descricao text, contrato text, gestor text, cliente text,
  atualizado_por text, atualizado_em timestamptz default now());

create table if not exists public.hosp_ajuste (
  chave text primary key,                              -- P|filial|pedido  ou  T|filial|número do título
  forma_pag text, email_enviado text, obs text, chamado text, atendimento text,
  atualizado_por text, atualizado_em timestamptz default now());

alter table public.hosp_pedidos     enable row level security;
alter table public.hosp_titulos     enable row level security;
alter table public.glpi_chamados    enable row level security;
alter table public.hosp_cc_contrato enable row level security;
alter table public.hosp_ajuste      enable row level security;
revoke all on public.hosp_pedidos, public.hosp_titulos, public.glpi_chamados, public.hosp_cc_contrato, public.hosp_ajuste from anon;
grant select on public.hosp_pedidos, public.hosp_titulos, public.glpi_chamados to authenticated;
grant select, insert, update on public.hosp_cc_contrato, public.hosp_ajuste to authenticated;

drop policy if exists hosp_ler on public.hosp_pedidos;
create policy hosp_ler on public.hosp_pedidos for select to authenticated using (public.tem_acesso('hospedagem'));
drop policy if exists hosp_ler on public.hosp_titulos;
create policy hosp_ler on public.hosp_titulos for select to authenticated using (public.tem_acesso('hospedagem'));
drop policy if exists hosp_ler on public.glpi_chamados;
create policy hosp_ler on public.glpi_chamados for select to authenticated using (public.tem_acesso('hospedagem'));
drop policy if exists hosp_ler on public.hosp_cc_contrato;
create policy hosp_ler on public.hosp_cc_contrato for select to authenticated using (public.tem_acesso('hospedagem'));
drop policy if exists hosp_gravar on public.hosp_cc_contrato;
create policy hosp_gravar on public.hosp_cc_contrato for all to authenticated
  using (public.acesso_nivel('hospedagem') = 'editar') with check (public.acesso_nivel('hospedagem') = 'editar');
drop policy if exists hosp_ler on public.hosp_ajuste;
create policy hosp_ler on public.hosp_ajuste for select to authenticated using (public.tem_acesso('hospedagem'));
drop policy if exists hosp_gravar on public.hosp_ajuste;
create policy hosp_gravar on public.hosp_ajuste for all to authenticated
  using (public.acesso_nivel('hospedagem') = 'editar') with check (public.acesso_nivel('hospedagem') = 'editar');

-- 07/12/2026: pedido digitado na linha do chamado do GLPI (chave G|id)
alter table public.hosp_ajuste add column if not exists pedido text;

-- ── DESFAZER ────────────────────────────────────────────────────────────────
-- drop table if exists public.hosp_pedidos, public.hosp_titulos, public.glpi_chamados, public.hosp_cc_contrato, public.hosp_ajuste;
