-- Conferência no Protheus (DBeaver) — SCs e pedidos em aberto dos itens da lista (só SELECT)
-- Filiais: 04 Itapipoca, 44 Brumado, 07 Sobral, 15 Paulo Afonso, 32 Caraúbas (+ CCs OBRAS CARAUBAS 145030101/145010101)
SELECT
    LTRIM(RTRIM(sc.C1_FILIAL))  AS filial,
    LTRIM(RTRIM(sc.C1_PRODUTO)) AS produto,
    sc.C1_DESCRI                AS descricao,
    sc.C1_NUM                   AS sc,
    sc.C1_ITEM                  AS sc_item,
    sc.C1_EMISSAO               AS emissao_sc,
    sc.C1_QUANT                 AS qtd_sc,
    sc.C1_CC                    AS cc,
    sc.STATUS_DESC              AS status_sc,
    p.C7_NUM                    AS pedido,
    p.C7_QUANT                  AS qtd_pedido,
    p.C7_QUJE                   AS qtd_entregue,
    p.STATUS_DESC               AS status_pedido
FROM BEQ_LWH.dbo.LWHSC1010 sc
LEFT JOIN BEQ_LWH.dbo.LWHSC7010 p
       ON LTRIM(RTRIM(p.C7_NUMSC))  = LTRIM(RTRIM(sc.C1_NUM))
      AND LTRIM(RTRIM(p.C7_ITEMSC)) = LTRIM(RTRIM(sc.C1_ITEM))
      AND LTRIM(RTRIM(p.C7_FILIAL)) = LTRIM(RTRIM(sc.C1_FILIAL))
WHERE (LTRIM(RTRIM(sc.C1_FILIAL)) IN ('04','44','07','15','32')
       OR LTRIM(RTRIM(sc.C1_CC)) IN ('145030101','145010101'))
  AND LTRIM(RTRIM(sc.C1_PRODUTO)) IN (
      '100000007','100000008','100000009','100000086','100000087','100000093','100000126','100000133','100000137',
      '100000146','100000152','100000173','100000201','100000207','100000208','100000257','100000372','100000373',
      '100000377','100000379','100000385','100000387','100000392','100000533','100000593','200000061','200000107',
      '200000109','200000200','200002151','300000003','300000039','300000117','300000162','300004022','400000041',
      '400000042','400000055','400000171','400000272','400000275','400001246','400002200','400002699','400002700',
      '400004099','400004251','400005331','400007994','400997401','500022464','500197989')
  AND (
        (p.C7_NUM IS NULL AND sc.STATUS_DESC IN ('Solicitação Pendente','Solicitação Bloqueada',
            'Solicitação em Processo de Cotação','Solicitação Parcialmente Atendida',
            'Solicitação Parcialmente Atendida Utilizada em Cotação'))
     OR p.STATUS_DESC IN ('Pendente','Em aprovação','Recebido parcialmente','Em recebimento (Pré-nota)')
  )
ORDER BY 1, 2, sc.C1_EMISSAO;
