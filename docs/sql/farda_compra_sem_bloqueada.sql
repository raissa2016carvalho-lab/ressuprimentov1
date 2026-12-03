-- Fardamento (aba 👕 do index): o "A chegar" deixa de contar SC BLOQUEADA (aguardando aprovação) sem PC  (03/12/2026)
-- Rejeitadas ("Solicitação Rejeitada", "Rejeitada pelo Compras", PC "Rejeitado pelo aprovador") já não contavam.
-- Continua contando: PC Pendente / Em aprovação, e SC Pendente / em Cotação ainda sem PC.
-- Rodar no SQL Editor do Supabase. DESFAZER: rodar o mesmo comando de novo com a linha marcada com ◄ voltando a ter
--   ,'Solicitação Bloqueada'   dentro do in (...).

CREATE OR REPLACE FUNCTION public.farda_compra(p_ano integer)
 RETURNS json
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select json_build_object(
    'compra',  (select coalesce(json_agg(json_build_array(fil, c, mes, sc_st, pc_st, q)), '[]'::json)
                from mv_farda_compra where mes between p_ano::text||'01' and p_ano::text||'12'),
    -- a chegar (qualquer ano): PC Pendente / Em aprovação, ou SC pendente/em cotação ainda sem PC (bloqueada e rejeitada não contam)
    'pend',    (select coalesce(json_agg(json_build_array(fil, c, q)), '[]'::json) from (
                  select fil, c, sum(q) q from mv_farda_compra
                  where pc_st in ('Pendente','Em aprovação')
                     or (pc_st = '(vazio)' and sc_st in ('Solicitação Pendente','Solicitação em Processo de Cotação'))   -- ◄
                  group by 1,2) x),
    'consumo', (select coalesce(json_agg(json_build_array(fil, c, mes, q)), '[]'::json)
                from mv_farda_cons where mes between p_ano::text||'01' and p_ano::text||'12'),
    -- estoque: SB2, mas o armazém com contagem manual (farda_estoque_manual) vale pela contagem
    'estoque', (select coalesce(json_agg(json_build_array(filial, codigo, q)), '[]'::json) from (
                  select filial, codigo, sum(q) q from (
                    select trim(s.filial) filial, trim(s.codigo) codigo, s.qtd_atual q
                      from estoque_sb2 s
                     where s.grupo ilike 'FARDAMENTO%'
                       and not exists (select 1 from farda_estoque_manual m
                                        where m.filial = trim(s.filial) and m.codigo = trim(s.codigo)
                                          and (m.armazem = '*' or ltrim(m.armazem,'0') = ltrim(trim(s.armazem),'0')))
                    union all
                    select filial, codigo, qtd from farda_estoque_manual) u
                  group by 1,2 having sum(q) <> 0) e),
    'estoque_manual', (select coalesce(json_agg(json_build_array(filial, codigo, armazem, qtd, contado_em)), '[]'::json) from farda_estoque_manual),
    -- nome do item: cadastro (SB2) > pedido/SC > consumo (a descrição digitada na requisição pode estar errada)
    'nomes',   (select json_object_agg(k.c, coalesce(s.n, p.n, q.n)) from
                  (select c from mv_farda_compra union select c from mv_farda_cons) k
                  left join (select trim(codigo) c, max(nullif(trim(descricao), '')) n from estoque_sb2 group by 1) s on s.c = k.c
                  left join (select c, max(nullif(trim(n), '')) n from mv_farda_compra group by 1) p on p.c = k.c
                  left join (select c, max(nullif(trim(n), '')) n from mv_farda_cons group by 1) q on q.c = k.c
                 where coalesce(s.n, p.n, q.n) is not null),
    'filiais', (select json_object_agg(trim(filial), nome_filial) from filiais),
    'estoque_em', (select max(atualizado_em) from estoque_sb2),
    'consumo_ate', (select max(emissao) from consumo_scp where mes = (select max(mes) from mv_farda_cons)))
$function$;
