-- Compras: SLA de atendimento (SC aprovada até o PC aprovado), conforme a tabela 6.2
-- Mudança só de acréscimo (coluna nova, tabelas novas e view nova): não afeta as telas atuais.

-- 1) data de aprovação da SC pela alçada (preenchida pelo upload_compras.py, a partir da LWHSOLCOMPRAS)
alter table public.scs add column if not exists "APROV_ALCADA" text;

-- 2) calendário de dias úteis (seg a sex, sem feriados nacionais). n_util = nº do dia útil acumulado:
--    dias úteis entre A e B = n_util(B) - n_util(A)
create table if not exists public.feriados (dia date primary key, nome text not null);
alter table public.feriados enable row level security;
drop policy if exists feriados_leitura on public.feriados;
create policy feriados_leitura on public.feriados for select to anon, authenticated using (true);
insert into public.feriados (dia, nome) values
  ('2023-01-01','Confraternização Universal'),
  ('2023-04-07','Sexta-feira Santa'),
  ('2023-04-21','Tiradentes'),
  ('2023-05-01','Dia do Trabalho'),
  ('2023-09-07','Independência'),
  ('2023-10-12','Nossa Senhora Aparecida'),
  ('2023-11-02','Finados'),
  ('2023-11-15','Proclamação da República'),
  ('2023-12-25','Natal'),
  ('2024-01-01','Confraternização Universal'),
  ('2024-03-29','Sexta-feira Santa'),
  ('2024-04-21','Tiradentes'),
  ('2024-05-01','Dia do Trabalho'),
  ('2024-09-07','Independência'),
  ('2024-10-12','Nossa Senhora Aparecida'),
  ('2024-11-02','Finados'),
  ('2024-11-15','Proclamação da República'),
  ('2024-11-20','Consciência Negra'),
  ('2024-12-25','Natal'),
  ('2025-01-01','Confraternização Universal'),
  ('2025-04-18','Sexta-feira Santa'),
  ('2025-04-21','Tiradentes'),
  ('2025-05-01','Dia do Trabalho'),
  ('2025-09-07','Independência'),
  ('2025-10-12','Nossa Senhora Aparecida'),
  ('2025-11-02','Finados'),
  ('2025-11-15','Proclamação da República'),
  ('2025-11-20','Consciência Negra'),
  ('2025-12-25','Natal'),
  ('2026-01-01','Confraternização Universal'),
  ('2026-04-03','Sexta-feira Santa'),
  ('2026-04-21','Tiradentes'),
  ('2026-05-01','Dia do Trabalho'),
  ('2026-09-07','Independência'),
  ('2026-10-12','Nossa Senhora Aparecida'),
  ('2026-11-02','Finados'),
  ('2026-11-15','Proclamação da República'),
  ('2026-11-20','Consciência Negra'),
  ('2026-12-25','Natal'),
  ('2027-01-01','Confraternização Universal'),
  ('2027-03-26','Sexta-feira Santa'),
  ('2027-04-21','Tiradentes'),
  ('2027-05-01','Dia do Trabalho'),
  ('2027-09-07','Independência'),
  ('2027-10-12','Nossa Senhora Aparecida'),
  ('2027-11-02','Finados'),
  ('2027-11-15','Proclamação da República'),
  ('2027-11-20','Consciência Negra'),
  ('2027-12-25','Natal'),
  ('2028-01-01','Confraternização Universal'),
  ('2028-04-14','Sexta-feira Santa'),
  ('2028-04-21','Tiradentes'),
  ('2028-05-01','Dia do Trabalho'),
  ('2028-09-07','Independência'),
  ('2028-10-12','Nossa Senhora Aparecida'),
  ('2028-11-02','Finados'),
  ('2028-11-15','Proclamação da República'),
  ('2028-11-20','Consciência Negra'),
  ('2028-12-25','Natal'),
  ('2029-01-01','Confraternização Universal'),
  ('2029-03-30','Sexta-feira Santa'),
  ('2029-04-21','Tiradentes'),
  ('2029-05-01','Dia do Trabalho'),
  ('2029-09-07','Independência'),
  ('2029-10-12','Nossa Senhora Aparecida'),
  ('2029-11-02','Finados'),
  ('2029-11-15','Proclamação da República'),
  ('2029-11-20','Consciência Negra'),
  ('2029-12-25','Natal'),
  ('2030-01-01','Confraternização Universal'),
  ('2030-04-19','Sexta-feira Santa'),
  ('2030-04-21','Tiradentes'),
  ('2030-05-01','Dia do Trabalho'),
  ('2030-09-07','Independência'),
  ('2030-10-12','Nossa Senhora Aparecida'),
  ('2030-11-02','Finados'),
  ('2030-11-15','Proclamação da República'),
  ('2030-11-20','Consciência Negra'),
  ('2030-12-25','Natal')
on conflict (dia) do nothing;

drop materialized view if exists public.mv_calendario_util;
create materialized view public.mv_calendario_util as
select d::date as dia,
       (extract(isodow from d) < 6 and not exists (select 1 from public.feriados f where f.dia = d::date)) as util,
       sum(case when extract(isodow from d) < 6 and not exists (select 1 from public.feriados f where f.dia = d::date) then 1 else 0 end)
         over (order by d) as n_util
from generate_series(date '2020-01-01', date '2031-12-31', interval '1 day') d;
create unique index if not exists mv_calendario_util_dia on public.mv_calendario_util (dia);
grant select on public.mv_calendario_util to anon, authenticated;

-- 3) regras da tabela 6.2 (tabela × faixa de valor → prazo normal, prazo urgente, cotações mínimas)
create table if not exists public.compras_sla_regra (
  tabela text not null, faixa int not null, ate numeric,          -- ate = limite superior da faixa (null = acima)
  faixa_txt text not null, prazo int not null, prazo_urgente int not null, cotacoes int not null,
  primary key (tabela, faixa));
alter table public.compras_sla_regra enable row level security;
drop policy if exists compras_sla_regra_leitura on public.compras_sla_regra;
create policy compras_sla_regra_leitura on public.compras_sla_regra for select to anon, authenticated using (true);
insert into public.compras_sla_regra values
  ('SERVIÇOS',1,5000,'Até R$ 5.000',8,4,1),
  ('SERVIÇOS',2,20000,'R$ 5.001 a R$ 20.000',10,5,2),
  ('SERVIÇOS',3,100000,'R$ 20.001 a R$ 100.000',15,7,3),
  ('SERVIÇOS',4,500000,'R$ 100.001 a R$ 500.000',20,10,3),
  ('SERVIÇOS',5,null,'Acima de R$ 500.000',25,12,3),
  ('MATERIAL OPERACIONAL',1,2000,'Até R$ 2.000',5,2,1),
  ('MATERIAL OPERACIONAL',2,5000,'R$ 2.001 a R$ 5.000',8,4,2),
  ('MATERIAL OPERACIONAL',3,10000,'R$ 5.001 a R$ 10.000',10,5,3),
  ('MATERIAL OPERACIONAL',4,50000,'R$ 10.001 a R$ 50.000',12,6,3),
  ('MATERIAL OPERACIONAL',5,null,'Acima de R$ 50.000',15,7,3),
  ('SEGURANÇA E PROTEÇÃO',1,2000,'Até R$ 2.000',5,2,1),
  ('SEGURANÇA E PROTEÇÃO',2,5000,'R$ 2.001 a R$ 5.000',8,4,2),
  ('SEGURANÇA E PROTEÇÃO',3,10000,'R$ 5.001 a R$ 10.000',10,5,3),
  ('SEGURANÇA E PROTEÇÃO',4,50000,'R$ 10.001 a R$ 50.000',12,6,3),
  ('SEGURANÇA E PROTEÇÃO',5,null,'Acima de R$ 50.000',15,7,3)
on conflict (tabela, faixa) do update set ate = excluded.ate, faixa_txt = excluded.faixa_txt, prazo = excluded.prazo,
  prazo_urgente = excluded.prazo_urgente, cotacoes = excluded.cotacoes;

-- 4) grupo de produto → tabela do SLA (grupo que não está aqui = MATERIAL OPERACIONAL)
create table if not exists public.compras_sla_grupo (grupo text primary key, tabela text not null);
alter table public.compras_sla_grupo enable row level security;
drop policy if exists compras_sla_grupo_leitura on public.compras_sla_grupo;
create policy compras_sla_grupo_leitura on public.compras_sla_grupo for select to anon, authenticated using (true);
insert into public.compras_sla_grupo values
  ('2010','SEGURANÇA E PROTEÇÃO'),('2040','SEGURANÇA E PROTEÇÃO'),('2041','SEGURANÇA E PROTEÇÃO'),
  ('3010','SERVIÇOS'),('3020','SERVIÇOS'),('3030','SERVIÇOS'),('3080','SERVIÇOS'),('3090','SERVIÇOS')
on conflict (grupo) do update set tabela = excluded.tabela;

-- 5) SLA por pedido: início = aprovação da SC pela alçada; fim = aprovação do pedido (sem aprovação: emissão).
--    Tabela pelo grupo de maior valor do pedido (pedidos_grupo); faixa pelo valor do pedido; urgente = SC tipo URGÊNCIA.
create or replace view public.vw_compras_sla with (security_invoker = true) as
with sc as (
  select trim("C1_FILIAL") fil, trim("C1_NUM") num, max(nullif(trim("APROV_ALCADA"),'')) aprov
  from public.scs group by 1, 2
), g as (
  select distinct on (trim(c7_num), trim(c7_filial)) trim(c7_num) num, trim(c7_filial) fil, trim(c7_grpprod) grp
  from public.pedidos_grupo where coalesce(trim(c7_grpprod),'') <> ''
  order by trim(c7_num), trim(c7_filial), valor_total desc nulls last
), b as (
  select trim(p."C7_NUM") num, trim(p."C7_FILIAL") fil, p."DESC_FILIAL" filial_nome, p."Comp" comprador,
         coalesce(g.grp, nullif(trim(p."C7_GRPPROD"),'')) grp, coalesce(p."C7_TOTAL",0) valor,
         p."TIPO_PEDIDO" tipo, upper(coalesce(p."TIPO_SC",'')) like 'URG%' urgente, nullif(trim(p."C7_NUMSC"),'') num_sc,
         p."FORNECEDOR" fornecedor, p."STATUS_PEDIDO" status_pedido,
         sc.aprov::date inicio, p."EMISSAO_PEDIDO"::date emissao,
         coalesce(nullif(trim(p."APROVACAO_PEDIDO"),''), p."EMISSAO_PEDIDO")::date fim,
         nullif(trim(p."APROVACAO_PEDIDO"),'') is null fim_pela_emissao
  from public.pedidos p
  left join g on g.num = trim(p."C7_NUM") and g.fil = trim(p."C7_FILIAL")
  left join sc on sc.fil = trim(p."C7_FILIAL") and sc.num = trim(p."C7_NUMSC")
  where nullif(trim(p."EMISSAO_PEDIDO"),'') is not null
), t as (
  select b.*, coalesce(sg.tabela, 'MATERIAL OPERACIONAL') tabela from b left join public.compras_sla_grupo sg on sg.grupo = b.grp
)
select t.*, r.faixa, r.faixa_txt, r.cotacoes cotacoes_min,
       case when t.urgente then r.prazo_urgente else r.prazo end prazo,
       case when t.inicio is null or t.fim is null then null else cf.n_util - ci.n_util end dias_uteis,
       case when t.inicio is null or t.fim is null then null
            else (cf.n_util - ci.n_util) <= case when t.urgente then r.prazo_urgente else r.prazo end end no_prazo
from t
join lateral (select * from public.compras_sla_regra r where r.tabela = t.tabela and (r.ate is null or t.valor <= r.ate)
              order by r.faixa limit 1) r on true
left join public.mv_calendario_util ci on ci.dia = t.inicio
left join public.mv_calendario_util cf on cf.dia = t.fim;

grant select on public.vw_compras_sla to anon, authenticated;

-- 6) dados do SLA para a tela (uma chamada só, em vez de paginar a view)
create or replace function public.compras_sla_dados(p_ini date default null)
returns json language sql stable set search_path to 'public' as $$
  select coalesce(json_agg(json_build_array(num, fil, filial_nome, comprador, grp, valor, tipo, urgente, num_sc, fornecedor,
           inicio, fim, fim_pela_emissao, tabela, faixa, prazo, dias_uteis, no_prazo, emissao) order by emissao), '[]'::json)
  from vw_compras_sla where p_ini is null or emissao >= p_ini
$$;
grant execute on function public.compras_sla_dados(date) to anon, authenticated;

-- 7) lead time (M02C21 e telas de Compras) com a regra do SLA: o upload_compras.py grava em pedidos a aprovação
--    da SC na alçada e calcula leadtime_dias em dias úteis até a aprovação do pedido (sem aprovação: emissão)
alter table public.pedidos add column if not exists "APROV_ALCADA_SC" text;

-- 8) "não medido" com motivo (sem SC / SC sem aprovação na alçada / SC aprovada depois do pedido): ver a versão
--    aplicada da vw_compras_sla e da compras_sla_dados na migration compras_sla_nao_medido (dias negativos = não medido)

-- 9) só pedidos de compra: fora os de medição de contrato (C7_CONTRA, medicoes_nota ou status "Pedido de Contrato").
--    Versão final aplicada da vw_compras_sla: migration compras_sla_sem_contratos. Coluna nova:
alter table public.pedidos add column if not exists "C7_CONTRA" text;

-- 10) SLA pronto (materializado) para a tela abrir rápido; atualizado junto com as outras tabelas de Compras
create materialized view if not exists public.mv_compras_sla as select * from public.vw_compras_sla;
create unique index if not exists mv_compras_sla_pk on public.mv_compras_sla (fil, num);
create index if not exists mv_compras_sla_emissao on public.mv_compras_sla (emissao);

create or replace function public.compras_sla_dados(p_ini date default null)
returns json language sql stable security definer set search_path to 'public' as $$
  select coalesce(json_agg(json_build_array(num, fil, filial_nome, comprador, grp, valor, tipo, urgente, num_sc, fornecedor,
           inicio, fim, fim_pela_emissao, tabela, faixa, prazo, dias_uteis, no_prazo, emissao, nao_medido) order by emissao), '[]'::json)
  from mv_compras_sla where p_ini is null or emissao >= p_ini
$$;
grant execute on function public.compras_sla_dados(date) to anon, authenticated;

create or replace function public.atualizar_compras()
 returns void language sql security definer set search_path to 'public' as $function$
  refresh materialized view concurrently public.mv_compras_sc;
  refresh materialized view concurrently public.mv_compras_ped;
  refresh materialized view concurrently public.mv_compras_cmp;
  refresh materialized view concurrently public.mv_compras_det;
  refresh materialized view concurrently public.mv_compras_precos;
  refresh materialized view concurrently public.mv_farda_compra;
  refresh materialized view concurrently public.mv_farda_cons;
  refresh materialized view concurrently public.mv_farda_cons_cc;
  refresh materialized view concurrently public.mv_compras_sla;
$function$;

-- 11) atualização das tabelas prontas uma por chamada (o upload_compras.py chama uma vez por tabela; todas juntas
--     passavam do limite de 60 s por chamada). Só o service_role (chave do script) pode chamar.
create or replace function public.atualizar_compras_mv(p_nome text)
returns text language plpgsql security definer set search_path to 'public' as $$
begin
  if p_nome not in ('mv_compras_sc','mv_compras_ped','mv_compras_cmp','mv_compras_det','mv_compras_precos',
                    'mv_farda_compra','mv_farda_cons','mv_farda_cons_cc','mv_compras_sla') then
    raise exception 'tabela não permitida: %', p_nome;
  end if;
  execute format('refresh materialized view concurrently public.%I', p_nome);
  return p_nome;
end $$;
revoke execute on function public.atualizar_compras_mv(text) from public, anon, authenticated;
grant execute on function public.atualizar_compras_mv(text) to service_role;

-- 12) fim do SLA = EMISSÃO do pedido (não a aprovação). Versão aplicada da vw_compras_sla: migration
--     compras_sla_fim_emissao (fim = EMISSAO_PEDIDO; fim_pela_emissao passa a indicar só "pedido sem aprovação").

-- 13) status do pedido no SLA (filtro "Status do pedido"): compras_sla_dados devolve status_pedido como 21º elemento.
create or replace function public.compras_sla_dados(p_ini date default null)
returns json language sql stable security definer set search_path to 'public' as $$
  select coalesce(json_agg(json_build_array(num, fil, filial_nome, comprador, grp, valor, tipo, urgente, num_sc, fornecedor,
           inicio, fim, fim_pela_emissao, tabela, faixa, prazo, dias_uteis, no_prazo, emissao, nao_medido, status_pedido) order by emissao), '[]'::json)
  from mv_compras_sla where p_ini is null or emissao >= p_ini
$$;
grant execute on function public.compras_sla_dados(date) to anon, authenticated;

-- 14) pedido com mais de uma SC (17/12/2026): início do SLA e do lead time = aprovação MAIS ANTIGA entre as SCs do pedido.
--     O upload_compras.py grava essa data em pedidos.APROV_ALCADA_SC; a vw_compras_sla passou a ler o início de lá
--     (antes: SC principal, MAX(C7_NUMSC)). Migration compras_sla_inicio_pela_aprov_do_pedido:
--       inicio = NULLIF(TRIM(p."APROV_ALCADA_SC"), '')::date   (no lugar de sc.aprov::date)
--     No dia da troca era idêntico ao cálculo antigo (24.356 de 24.356); muda depois que o script novo rodar.
