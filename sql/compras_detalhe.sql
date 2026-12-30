-- Compras > Detalhamento: data de entrega (SD1, D1_DTDIGIT), SLA da emissão da SC até a entrega, campos que faltavam
-- e filtros com mais de uma opção. Só objetos NOVOS: a tela que está em produção continua usando os antigos.
-- Nos filtros, várias opções vêm separadas por "|" (mesmo formato que o comprador já usava).

-- 1) base da tela: mv_compras_det + campos que faltavam + entrega + SLA
--    entrega = última digitação da nota na SD1 para o mesmo pedido + produto (o SD1 vem do sync_movimentos_entrada.py);
--    se a SD1 não tem o item, e ele já consta como recebido, vale a última entrada de nota do PEDIDO (entrega_origem = 'pedido').
--    sla_uteis = dias úteis (seg a sex, sem feriado nacional) da emissão da SC até a entrega.
create materialized view if not exists public.mv_compras_det2 as
with sd1 as (
  select fil, ped, prod, min(dig) pri, max(dig) ult,
         string_agg(distinct nullif(ltrim(nf,'0'),''), ', ') nfs
  from (select trim(filial) fil, trim(pedido) ped, trim(produto) prod, trim(nota_fiscal) nf,
               to_date(left(regexp_replace(dtdigit,'\D','','g'),8),'YYYYMMDD') dig
        from movimentos_entrada
        where coalesce(trim(pedido),'') <> '' and left(regexp_replace(dtdigit,'\D','','g'),8) ~ '^20\d{6}$') x
  group by 1, 2, 3
), forn as (   -- a tabela pedidos só tem o código do fornecedor; o nome vem das notas e dos títulos
  select distinct on (cod) cod, nome from (
    select trim(fornecedor_cod) cod, trim(fornecedor_nome) nome, count(*) n from nfe_master group by 1, 2
    union all select trim(fornecedor_cod), trim(fornecedor_nome), count(*) from hosp_pedidos group by 1, 2
    union all select trim(fornecedor), trim(nome_fornecedor), count(*) from medicoes_titulos group by 1, 2) x
  where coalesce(cod,'') <> '' and coalesce(nome,'') <> ''
  order by cod, n desc, nome
), b as (
  select d.*, trim(s."C1_PRODUTO") produto, trim(s."C1_UM") um, trim(s."C1_DESCGRP") grupo_nome,
         trim(s."C1_SOLICIT") solicitante, trim(s."C1_CC") cc,
         nullif(trim(s."APROV_ALCADA"),'') aprov_alcada,
         nullif(trim(p."APROVACAO_PEDIDO"),'') aprov_ped, nullif(trim(p."ENTREGA_PEDIDO"),'') prev_entrega,
         coalesce(f.nome, nullif(trim(p."FORNECEDOR"),'')) fornecedor,
         e.pri entrega_primeira, e.nfs,
         coalesce(e.ult, case when d.status_ped ilike 'recebido%' and p."ENTRADA_NOTA" ~ '^\d{4}-\d{2}-\d{2}'
                              then left(p."ENTRADA_NOTA",10)::date end) entrega,
         case when e.ult is not null then 'item'
              when d.status_ped ilike 'recebido%' and p."ENTRADA_NOTA" ~ '^\d{4}-\d{2}-\d{2}' then 'pedido' end entrega_origem
  from mv_compras_det d
  join scs s on s."C1_NUM" = d.num_sc and s."C1_ITEM" = d.item and trim(s."C1_FILIAL") = d.fil
  left join pedidos p on p."C7_NUM" = d.num_ped and p."C7_FILIAL" = d.fil
  left join sd1 e on e.fil = d.fil and e.ped = d.num_ped and e.prod = trim(s."C1_PRODUTO")
  left join forn f on f.cod = trim(p."FORNECEDOR")
)
select b.*,
       case when b.entrega >= b.dt then b.entrega - b.dt end sla_corridos,
       case when b.entrega >= b.dt then (cf.n_util - ci.n_util)::int end sla_uteis
from b
left join mv_calendario_util ci on ci.dia = b.dt
left join mv_calendario_util cf on cf.dia = b.entrega;

create unique index if not exists mv_compras_det2_pk on public.mv_compras_det2 (num_sc, item, fil);
-- índice com as colunas da conta: a função lê só o índice (com o banco frio, ler a tabela passava dos 3 s)
create index if not exists mv_compras_det2_dt on public.mv_compras_det2 (dt) include (num_sc, item, fil, status_sc, num_ped,
  status_ped, status_pedido_total, valor, sla_uteis, sla_corridos, comprador, grupo, tipo);
create index if not exists mv_compras_det2_busca on public.mv_compras_det2 using gin (busca gin_trgm_ops);
revoke all on public.mv_compras_det2 from anon, authenticated;   -- a tela lê pela função abaixo

-- 2) página + indicadores da tela
create or replace function public.compras_det2(p_ini date default null, p_fim date default null, p_comp text default null,
  p_grp text default null, p_tipo text default null, p_fil text default null, p_ssc text default null, p_sped text default null,
  p_qsc text default null, p_qped text default null, p_q text default null, p_off integer default 0, p_lim integer default 20)
returns json language sql stable security definer set search_path to 'public' as $$
with b as materialized (
  select num_sc, item, fil, dt, status_sc, num_ped, status_ped, status_pedido_total, valor, sla_uteis, sla_corridos
  from mv_compras_det2
  where (p_ini is null or dt is null or dt >= p_ini) and (p_fim is null or dt is null or dt <= p_fim)
    and (p_comp is null or comprador = any(string_to_array(p_comp,'|')))
    and (p_grp  is null or grupo      = any(string_to_array(p_grp,'|')))
    and (p_tipo is null or tipo       = any(string_to_array(p_tipo,'|')))
    and (p_fil  is null or fil        = any(string_to_array(p_fil,'|')))
    and (p_ssc  is null or status_sc  = any(string_to_array(p_ssc,'|')))
    and (p_sped is null or status_ped = any(string_to_array(p_sped,'|')))
    and (p_qsc  is null or lower(num_sc)  like '%'||lower(trim(p_qsc))||'%')
    and (p_qped is null or lower(num_ped) like '%'||lower(trim(p_qped))||'%')
    and (p_q    is null or (num_sc, item, fil) in (select q.num_sc, q.item, q.fil from mv_compras_det2 q where q.busca like '%'||lower(trim(p_q))||'%'))
), pg as materialized (   -- só as linhas da página; os textos vêm depois, pela chave (senão passa do limite de 3 s)
  select num_sc, item, fil from b order by dt desc nulls last, num_sc desc, item, fil
  offset greatest(p_off,0) limit least(greatest(p_lim,1),3000)
)
select json_build_object(
  'total', (select count(*) from b),
  'valor', (select coalesce(sum(valor),0) from b),
  'k', (select json_build_object(
          'atend',   count(*) filter (where status_sc like '%Totalmente Atendida%'),
          'parcial', count(*) filter (where status_sc like '%Parcialmente%'),
          'pend',    count(*) filter (where status_sc like '%Pendente%'),
          'bloq',    count(*) filter (where status_sc like '%Bloqueada%'),
          'rej',     count(*) filter (where lower(status_sc) like '%rejeitada%'),
          'elim',    count(*) filter (where status_sc like '%Resíduo%'),
          'semped',  count(*) filter (where status_ped = 'SEM PEDIDO'),
          'recebido',count(*) filter (where status_ped like '%Recebido%'),
          'sla_med', round(avg(sla_uteis),1), 'sla_corr', round(avg(sla_corridos),1), 'sla_n', count(sla_uteis),
          'pedidos', (select count(*) from (select distinct fil, num_ped from b where num_ped <> '–') p),
          'pedidos_receb', (select count(*) from (select distinct fil, num_ped from b where num_ped <> '–' and status_pedido_total = 'Recebido') p)) from b),
  'rows', (select coalesce(json_agg(x), '[]'::json) from (
             select m.filial, m.fil filial_cod, m.grupo, m.grupo_nome, m.num_sc, m.item, m.emissao_sc, m.aprov_sc, m.aprov_alcada,
                    m.solicitante, m.cc, m.produto, m.descricao, m.um, m.obs, m.quant, m.status_sc, m.num_ped, m.emissao_ped,
                    m.aprov_ped, m.prev_entrega, m.fornecedor, m.status_ped, m.entrega, m.entrega_primeira, m.entrega_origem,
                    m.nfs, m.sla_uteis, m.sla_corridos, m.valor, m.comprador, m.tipo
             from pg join mv_compras_det2 m using (num_sc, item, fil)
             order by m.dt desc nulls last, m.num_sc desc, m.item, m.fil) x)
)
$$;
grant execute on function public.compras_det2(date,date,text,text,text,text,text,text,text,text,text,integer,integer) to anon, authenticated;

-- 3) as outras abas usam os mesmos filtros do topo: cópias "_m" (multi) das funções atuais, só com = trocado por = any(...)
do $do$
declare r record; d text; o text;
begin
  for r in select p.oid, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname in ('compras_resumo','compras_lista_sc','compras_lista_ped','compras_precos')
  loop
    o := pg_get_functiondef(r.oid);
    d := replace(o, 'FUNCTION public.'||r.proname||'(', 'FUNCTION public.'||r.proname||'_m(');
    d := replace(d, 'grp = p_grp', 'grp = any(string_to_array(p_grp,''|''))');
    d := replace(d, 'tipo_sc = p_tipo', 'tipo_sc = any(string_to_array(p_tipo,''|''))');
    d := replace(d, 'fil = trim(p_fil)', 'fil = any(string_to_array(p_fil,''|''))');
    if d ~ '= p_grp|= p_tipo|= trim\(p_fil\)' then raise exception 'filtro não trocado em %', r.proname; end if;
    execute d;
    execute format('grant execute on function public.%I to anon, authenticated', r.proname||'_m');
  end loop;
end $do$;

-- 4) atualização própria, de meia em meia hora (não mexe no agendamento que já existe)
select cron.schedule('atualizar_compras_det2', '10,40 * * * *',
  'set statement_timeout=''10min''; refresh materialized view concurrently public.mv_compras_det2');
