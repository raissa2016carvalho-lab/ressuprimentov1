-- Reaprovação na alçada DEPOIS do pedido: quantos pedidos de 2026 isso afeta (só SELECT)
-- Rode as duas consultas no DBeaver e me devolva o resultado.

-- 1) RESUMO
WITH ped AS (
    SELECT DISTINCT LTRIM(RTRIM(C7_FILIAL)) AS fil, LTRIM(RTRIM(C7_NUM)) AS num,
           LTRIM(RTRIM(C7_NUMSC)) AS sc, LTRIM(RTRIM(C7_EMISSAO)) AS emis
    FROM BEQ_LWH.dbo.LWHSC7010
    WHERE ISNULL(LTRIM(RTRIM(C7_NUMSC)),'') <> ''
      AND ISNULL(LTRIM(RTRIM(C7_CONTRA)),'') = ''
      AND C7_EMISSAO >= '20260101'
),
alc AS (
    SELECT LTRIM(RTRIM(C1_FILIAL)) AS fil, LTRIM(RTRIM(C1_NUM)) AS sc, LTRIM(RTRIM(CR_NIVEL)) AS nivel,
           LTRIM(RTRIM(CR_STATUS)) AS st, NULLIF(LTRIM(RTRIM(CR_DATALIB)),'') AS dt
    FROM BEQ_LWH.dbo.LWHSOLCOMPRAS
    WHERE ISNULL(D_E_L_E_T_,'') <> '*'
      AND LTRIM(RTRIM(CR_STATUS)) IN ('01','02','03','05')
),
niv AS (   -- cada nível de cada SC do pedido
    SELECT p.fil, p.num, p.sc, a.nivel,
           MAX(CASE WHEN a.st IN ('03','05') AND a.dt <= p.emis THEN a.dt END) AS aprov_antes,
           MAX(CASE WHEN a.st IN ('03','05') AND a.dt >  p.emis THEN a.dt END) AS aprov_depois
    FROM ped p
    JOIN alc a ON a.fil = p.fil AND a.sc = p.sc
    GROUP BY p.fil, p.num, p.sc, a.nivel
),
sc_st AS (
    SELECT fil, num, sc,
           MAX(CASE WHEN aprov_antes IS NULL THEN 1 ELSE 0 END) AS incompleta,
           MAX(CASE WHEN aprov_antes IS NOT NULL AND aprov_depois IS NOT NULL THEN 1 ELSE 0 END) AS reaprov
    FROM niv GROUP BY fil, num, sc
),
ped_st AS (
    SELECT fil, num,
           MAX(reaprov) AS tem_reaprov,
           MAX(CASE WHEN incompleta = 0 THEN 1 ELSE 0 END) AS tem_sc_ok
    FROM sc_st GROUP BY fil, num
)
SELECT COUNT(*)                                                  AS pedidos_com_sc_na_alcada,
       SUM(tem_reaprov)                                          AS com_reaprovacao_depois,
       SUM(CASE WHEN tem_reaprov = 1 AND tem_sc_ok = 1 THEN 1 ELSE 0 END) AS reaprov_ganham_lead,
       SUM(CASE WHEN tem_reaprov = 1 AND tem_sc_ok = 0 THEN 1 ELSE 0 END) AS reaprov_seguem_branco,
       SUM(CASE WHEN tem_sc_ok = 0 THEN 1 ELSE 0 END)            AS total_seguem_branco
FROM ped_st;

-- 2) DETALHE: cada nível reaprovado depois do pedido
WITH ped AS (
    SELECT DISTINCT LTRIM(RTRIM(C7_FILIAL)) AS fil, LTRIM(RTRIM(C7_NUM)) AS num,
           LTRIM(RTRIM(C7_NUMSC)) AS sc, LTRIM(RTRIM(C7_EMISSAO)) AS emis
    FROM BEQ_LWH.dbo.LWHSC7010
    WHERE ISNULL(LTRIM(RTRIM(C7_NUMSC)),'') <> ''
      AND ISNULL(LTRIM(RTRIM(C7_CONTRA)),'') = ''
      AND C7_EMISSAO >= '20260101'
),
alc AS (
    SELECT LTRIM(RTRIM(C1_FILIAL)) AS fil, LTRIM(RTRIM(C1_NUM)) AS sc, LTRIM(RTRIM(CR_NIVEL)) AS nivel,
           LTRIM(RTRIM(CR_STATUS)) AS st, NULLIF(LTRIM(RTRIM(CR_DATALIB)),'') AS dt, USR_NOME
    FROM BEQ_LWH.dbo.LWHSOLCOMPRAS
    WHERE ISNULL(D_E_L_E_T_,'') <> '*'
      AND LTRIM(RTRIM(CR_STATUS)) IN ('03','05')
)
SELECT p.fil, p.num AS pedido, p.emis AS emissao_pedido, p.sc, a.nivel,
       MAX(CASE WHEN a.dt <= p.emis THEN a.dt END) AS aprovado_antes,
       MAX(CASE WHEN a.dt >  p.emis THEN a.dt END) AS reaprovado_depois,
       MAX(CASE WHEN a.dt >  p.emis THEN a.USR_NOME END) AS quem_reaprovou
FROM ped p
JOIN alc a ON a.fil = p.fil AND a.sc = p.sc
GROUP BY p.fil, p.num, p.emis, p.sc, a.nivel
HAVING MAX(CASE WHEN a.dt <= p.emis THEN a.dt END) IS NOT NULL
   AND MAX(CASE WHEN a.dt >  p.emis THEN a.dt END) IS NOT NULL
ORDER BY p.fil, p.num, p.sc, a.nivel;
