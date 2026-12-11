# -*- coding: utf-8 -*-
"""
sync_medicoes_titulos.py — medições de contrato × pedido × nota × título do contas a pagar, para a aba
"Títulos" da tela de Notas (a mesma consulta que a Raissa montou no DBeaver em 10-11/12/2026).

Salvar em: C:\\painel-protheus\\sync_medicoes_titulos.py   (na mesma pasta do sync.py: lê dele o acesso ao Protheus e ao banco)
Rodar:     py sync_medicoes_titulos.py
           py sync_medicoes_titulos.py --desde 20250101    → recarrega a partir dessa data

Uma linha por medição × pedido × nota × parcela do título:
  medição  = LWHCND010 (criação = CND_DTINIC, encerramento = CND_DTFIM) + LWHCNE010 (itens/pedido)
             + as que só aparecem no pedido (LWHSC7010, C7_MEDICAO) — a cópia da CNE no BEQ_LWH é incompleta;
  nota     = LWHSD1010 pelo pedido (emissão D1_EMISSAO, lançamento no Protheus D1_DTDIGIT) + espécie (LWHSF1010);
  título   = LWHSE2010: com nota, pelo nº da nota + fornecedor; sem nota, pelo título da própria medição
             (E2_MDCONTR + E2_MEDNUME); emissão, vencimento, vencimento real, baixa, valor e saldo;
  produtos = códigos dos itens da medição/pedido, separados por vírgula.
  SEM MEDIÇÃO = pedidos de serviço (algum produto começando com 7) feitos sem medição: nenhum item com
             C7_MEDICAO e o pedido não aparece em item de medição (LWHCNE010). Ex.: pedido avulso para lançar a nota.
Entram as medições criadas desde DESDE (ou, se só vieram pelo pedido, com pedido emitido desde DESDE)
e os pedidos sem medição emitidos desde DESDE.
O que não veio nesta rodada sai da tabela.
Precisa: pip install pyodbc pandas supabase
"""
import os, re, sys, ast, datetime, warnings
import pandas as pd
warnings.filterwarnings("ignore", message=".*SQLAlchemy.*")

DESDE = "20260101"            # medições criadas a partir desta data (AAAAMMDD)
FOLGA_DIAS = 31               # notas, pedidos e títulos lidos desde (DESDE - FOLGA_DIAS)
PREFIXO_SERVICO = "7"         # pedido sem medição entra se tiver algum produto com este começo (serviço)
LOTE = 1000

# ── ACESSO (preencha aqui) ──────────────────────────────────────────────────────────────────────────
# Troque cada "XXXX" pelo valor que você usa nos outros syncs. Se deixar "XXXX", o script pega o valor
# do sync.py que está na mesma pasta.
SERVIDOR   = "XXXX"        # servidor do SQL Server do Protheus
PORTA      = "XXXX"        # porta do SQL Server (ex.: 1433)
USUARIO    = "XXXX"        # usuário do banco do Protheus
SENHA      = "XXXX"        # senha do banco do Protheus
BANCO      = "XXXX"        # nome do banco (ex.: BEQ_LWH)
RESSUP_URL = "XXXX"        # endereço do Supabase (https://....supabase.co)
RESSUP_KEY = "XXXX"        # chave do Supabase (a mesma dos outros syncs)


def _config_do_sync_py():
    arq = os.path.join(os.path.dirname(os.path.abspath(__file__)), "sync.py")
    try:
        txt = open(arq, encoding="utf-8-sig").read()
    except UnicodeDecodeError:
        txt = open(arq, encoding="latin-1").read()
    except OSError:
        raise SystemExit("❌ Não achei o sync.py na mesma pasta: ele tem o acesso ao Protheus e ao banco.")
    cfg = {}
    for nome in ("SERVIDOR", "PORTA", "USUARIO", "SENHA", "BANCO", "RESSUP_URL", "RESSUP_KEY"):
        m = re.search(r"^[ \t]*" + nome + r"[ \t]*=[ \t]*([rRuU]?(?:\"[^\"\n]*\"|'[^'\n]*'|\d+))", txt, re.M)
        if not m:
            raise SystemExit("❌ Não achei " + nome + " no sync.py.")
        cfg[nome] = str(ast.literal_eval(m.group(1)))
    return cfg


def _config():
    # campo apagado ou com outro nome conta como "XXXX" (vale o do sync.py)
    aqui = {k: globals().get(k, "XXXX") for k in ("SERVIDOR", "PORTA", "USUARIO", "SENHA", "BANCO", "RESSUP_URL", "RESSUP_KEY")}
    if all(str(v).strip() and v != "XXXX" for v in aqui.values()):
        return {k: str(v) for k, v in aqui.items()}
    cfg = _config_do_sync_py()
    for k, v in aqui.items():
        if str(v).strip() and v != "XXXX":
            cfg[k] = str(v)
    return cfg


CFG = _config()


def conectar():
    import pyodbc
    return pyodbc.connect(f"DRIVER={{SQL Server}};SERVER={CFG['SERVIDOR']},{CFG['PORTA']};DATABASE={CFG['BANCO']};"
                          f"UID={CFG['USUARIO']};PWD={CFG['SENHA']}")


def s(v):
    if v is None:
        return ""
    try:
        if pd.isna(v):
            return ""
    except (TypeError, ValueError):
        pass
    return str(v).strip()


def num(v):
    try:
        return round(float(v), 2) if s(v) != "" else None
    except (TypeError, ValueError):
        return None


def data(v):
    t = re.sub(r"\D", "", s(v))[:8]
    return f"{t[:4]}-{t[4:6]}-{t[6:]}" if len(t) == 8 and t[:2] in ("19", "20") else None


def colunas(conn, tabela):
    df = pd.read_sql("SELECT COLUMN_NAME FROM BEQ_LWH.INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME = ?", conn, params=[tabela])
    return {str(c).strip().upper() for c in df["COLUMN_NAME"]}


def tabela_fornecedores(conn):
    for tab in ("LWHSA2001", "LWHSA2010"):
        if "A2_COD" in colunas(conn, tab):
            return tab
    raise SystemExit("❌ Não achei a tabela de fornecedores (LWHSA2001 / LWHSA2010).")


# datas do Protheus podem vir 'AAAAMMDD', 'AAAA-MM-DD' ou como data: tudo vira 'AAAAMMDD'
def D(c):
    return f"LEFT(REPLACE(CONVERT(VARCHAR(30),{c},112),'-',''),8)"


def V(c):
    return f"TRY_CAST(REPLACE(LTRIM(RTRIM(CAST({c} AS VARCHAR(50)))), ',', '.') AS DECIMAL(18,2))"


def T(c):
    return f"LTRIM(RTRIM({c}))"


# pedidos de serviço sem medição (CTEs CNEP + PSM), usados na consulta principal e na de produtos
def ctes_sem_medicao(desde):
    return f"""
CNEP AS (
    SELECT DISTINCT {T('CNE_FILIAL')} AS FIL, {T('CNE_PEDIDO')} AS PED
    FROM BEQ_LWH.dbo.LWHCNE010
    WHERE CNE_PEDIDO <> ''
),
PSM AS (
    SELECT P.FIL, P.PED, P.DTPED
    FROM (
        SELECT {T('C7_FILIAL')} AS FIL, {T('C7_NUM')} AS PED, MIN({D('C7_EMISSAO')}) AS DTPED
        FROM BEQ_LWH.dbo.LWHSC7010
        WHERE C7_EMISSAO >= '{desde}'
        GROUP BY {T('C7_FILIAL')}, {T('C7_NUM')}
        HAVING MAX({T("ISNULL(C7_MEDICAO,'')")}) = ''
           AND MAX(CASE WHEN {T('C7_PRODUTO')} LIKE '{PREFIXO_SERVICO}%' THEN 1 ELSE 0 END) = 1
    ) P
    WHERE NOT EXISTS (SELECT 1 FROM CNEP WHERE CNEP.FIL = P.FIL AND CNEP.PED = P.PED)
)"""


def montar_sql(conn, desde, pre):
    sf1, se2, sa2 = colunas(conn, "LWHSF1010"), colunas(conn, "LWHSE2010"), tabela_fornecedores(conn)
    tem_sf1 = bool(sf1)
    especie = f"MAX(UPPER({T('F1_ESPECIE')}))" if "F1_ESPECIE" in sf1 else "''"
    e2 = lambda c, alt="''": T(f"ISNULL({c},'')") if c in se2 else alt
    e2d = lambda c: D(c) if c in se2 else "NULL"
    e2v = lambda c: V(c) if c in se2 else "NULL"
    filorig = f"COALESCE(NULLIF({T('E2_FILORIG')},''), {T('E2_FILIAL')})" if "E2_FILORIG" in se2 else T("E2_FILIAL")
    filtro_e2 = f"WHERE E2_EMISSAO >= '{pre}'" if "E2_EMISSAO" in se2 else ""
    f1_cte = f"""
F1 AS (
    SELECT {T('F1_FILIAL')} AS FIL, {T('F1_DOC')} AS DOC, {T('F1_SERIE')} AS SERIE,
           {T('F1_FORNECE')} AS FORNECE, {T('F1_LOJA')} AS LOJA, {especie} AS ESPECIE
    FROM BEQ_LWH.dbo.LWHSF1010
    WHERE F1_EMISSAO >= '{pre}'
    GROUP BY {T('F1_FILIAL')}, {T('F1_DOC')}, {T('F1_SERIE')}, {T('F1_FORNECE')}, {T('F1_LOJA')}
),""" if tem_sf1 and "F1_EMISSAO" in sf1 else """
F1 AS (SELECT CAST('' AS VARCHAR(10)) AS FIL, CAST('' AS VARCHAR(20)) AS DOC, CAST('' AS VARCHAR(10)) AS SERIE,
              CAST('' AS VARCHAR(20)) AS FORNECE, CAST('' AS VARCHAR(10)) AS LOJA, CAST('' AS VARCHAR(10)) AS ESPECIE WHERE 1 = 0),"""
    return f"""
WITH CND AS (
    SELECT {T('CND_FILIAL')} AS FIL, {T('CND_CONTRA')} AS CONTRA, {T('CND_NUMMED')} AS MED,
           MIN(NULLIF({D('CND_DTINIC')},'')) AS DTINIC, MAX(NULLIF({D('CND_DTFIM')},'')) AS DTFIM
    FROM BEQ_LWH.dbo.LWHCND010
    WHERE CND_DTINIC >= '{desde}' OR CND_DTFIM >= '{desde}'
    GROUP BY {T('CND_FILIAL')}, {T('CND_CONTRA')}, {T('CND_NUMMED')}
),
{ctes_sem_medicao(desde).strip()},
U AS (
    SELECT FIL, CONTRA, MED, CAST('' AS VARCHAR(20)) AS PED, CAST(NULL AS VARCHAR(8)) AS DTPED, 0 AS SRC FROM CND
    UNION ALL
    SELECT C.FIL, C.CONTRA, C.MED, {T("ISNULL(E.CNE_PEDIDO,'')")}, NULL, 1
    FROM BEQ_LWH.dbo.LWHCNE010 E
    JOIN CND C ON C.FIL = {T('E.CNE_FILIAL')} AND C.CONTRA = {T('E.CNE_CONTRA')} AND C.MED = {T('E.CNE_NUMMED')}
    UNION ALL
    SELECT {T('C7_FILIAL')}, {T('C7_CONTRA')}, {T('C7_MEDICAO')}, {T('C7_NUM')}, {D('C7_EMISSAO')}, 2
    FROM BEQ_LWH.dbo.LWHSC7010
    WHERE C7_MEDICAO <> '' AND C7_EMISSAO >= '{pre}'
    UNION ALL
    SELECT FIL, '', '', PED, DTPED, 3 FROM PSM
),
G AS (
    SELECT FIL, CONTRA, MED, PED, MIN(DTPED) AS DTPED,
           MAX(CASE WHEN SRC IN (0,1) THEN 1 ELSE 0 END) AS TEM_CN,
           MAX(CASE WHEN SRC = 2 THEN 1 ELSE 0 END) AS TEM_PC,
           MAX(CASE WHEN SRC = 3 THEN 1 ELSE 0 END) AS TEM_SM
    FROM U GROUP BY FIL, CONTRA, MED, PED
),
MM AS (
    SELECT G.*, MAX(CASE WHEN PED <> '' THEN 1 ELSE 0 END) OVER (PARTITION BY FIL, CONTRA, MED) AS MED_TEM_PED
    FROM G
),
NF AS (
    SELECT {T('D1_FILIAL')} AS FIL, {T('D1_PEDIDO')} AS PED, {T('D1_DOC')} AS DOC, {T('D1_SERIE')} AS SERIE,
           {T('D1_FORNECE')} AS FORNECE, {T('D1_LOJA')} AS LOJA,
           MIN({D('D1_EMISSAO')}) AS EMISSAO, MIN({D('D1_DTDIGIT')}) AS DTDIGIT, SUM({V('D1_TOTAL')}) AS VALOR
    FROM BEQ_LWH.dbo.LWHSD1010
    WHERE D1_PEDIDO <> '' AND D1_EMISSAO >= '{pre}'
    GROUP BY {T('D1_FILIAL')}, {T('D1_PEDIDO')}, {T('D1_DOC')}, {T('D1_SERIE')}, {T('D1_FORNECE')}, {T('D1_LOJA')}
),{f1_cte}
PC AS (
    SELECT {T('C7_FILIAL')} AS FIL, {T('C7_NUM')} AS PED,
           MAX({T('C7_FORNECE')}) AS FORNECE, MAX({T('C7_LOJA')}) AS LOJA, SUM({V('C7_TOTAL')}) AS VALOR
    FROM BEQ_LWH.dbo.LWHSC7010
    WHERE C7_EMISSAO >= '{pre}'
    GROUP BY {T('C7_FILIAL')}, {T('C7_NUM')}
),
E2 AS (
    SELECT {filorig} AS FIL, {T('E2_PREFIXO')} AS PREFIXO, {T('E2_NUM')} AS NUM, {T('E2_PARCELA')} AS PARCELA,
           {T('E2_TIPO')} AS TIPO, {T('E2_FORNECE')} AS FORNECE, {T('E2_LOJA')} AS LOJA,
           {e2('E2_MDCONTR')} AS MDCONTR, {e2('E2_MEDNUME')} AS MEDNUME,
           {e2d('E2_EMISSAO')} AS EMISSAO, {e2d('E2_VENCTO')} AS VENCTO, {e2d('E2_VENCREA')} AS VENCREA,
           {e2d('E2_BAIXA')} AS BAIXA, {e2v('E2_VALOR')} AS VALOR, {e2v('E2_SALDO')} AS SALDO
    FROM BEQ_LWH.dbo.LWHSE2010
    {filtro_e2}
),
A2 AS (
    SELECT {T('A2_COD')} AS COD, {T('A2_LOJA')} AS LOJA,
           MAX({T('A2_NOME')}) AS NOME, MAX({T('A2_NREDUZ')}) AS NREDUZ, MAX({T('A2_CGC')}) AS CGC
    FROM BEQ_LWH.dbo.{sa2}
    GROUP BY {T('A2_COD')}, {T('A2_LOJA')}
)
SELECT M.FIL AS filial, M.CONTRA AS contrato, M.MED AS medicao, M.PED AS pedido,
       C.DTINIC AS dt_criacao, C.DTFIM AS dt_encerramento, M.DTPED AS dt_pedido,
       CASE WHEN M.TEM_SM = 1 THEN 'SEM MEDICAO'
            WHEN M.TEM_CN = 1 AND M.TEM_PC = 1 THEN 'CONTRATO + PEDIDO'
            WHEN M.TEM_CN = 1 THEN 'SO CONTRATO' ELSE 'SO PEDIDO' END AS origem,
       COALESCE(N.FORNECE, P.FORNECE, T1.FORNECE, T2.FORNECE) AS fornecedor,
       COALESCE(N.LOJA, P.LOJA, T1.LOJA, T2.LOJA) AS loja,
       A.NOME AS nome_fornecedor, A.NREDUZ AS nome_fantasia, A.CGC AS cnpj,
       P.VALOR AS valor_pedido,
       N.DOC AS nota, N.SERIE AS serie, F.ESPECIE AS especie,
       N.EMISSAO AS dt_emissao_nf, N.DTDIGIT AS dt_lancamento, N.VALOR AS valor_nf,
       COALESCE(T1.PREFIXO, T2.PREFIXO) AS titulo_prefixo, COALESCE(T1.NUM, T2.NUM) AS titulo_numero,
       COALESCE(T1.PARCELA, T2.PARCELA) AS titulo_parcela, COALESCE(T1.TIPO, T2.TIPO) AS titulo_tipo,
       COALESCE(T1.EMISSAO, T2.EMISSAO) AS dt_emissao_titulo,
       COALESCE(T1.VENCTO, T2.VENCTO) AS dt_vencimento, COALESCE(T1.VENCREA, T2.VENCREA) AS dt_vencimento_real,
       COALESCE(T1.BAIXA, T2.BAIXA) AS dt_baixa,
       COALESCE(T1.VALOR, T2.VALOR) AS valor_titulo, COALESCE(T1.SALDO, T2.SALDO) AS saldo_titulo
FROM MM M
LEFT JOIN CND C ON C.FIL = M.FIL AND C.CONTRA = M.CONTRA AND C.MED = M.MED
LEFT JOIN NF  N ON M.PED <> '' AND N.FIL = M.FIL AND N.PED = M.PED
LEFT JOIN F1  F ON F.FIL = N.FIL AND F.DOC = N.DOC AND F.SERIE = N.SERIE AND F.FORNECE = N.FORNECE AND F.LOJA = N.LOJA
LEFT JOIN PC  P ON M.PED <> '' AND P.FIL = M.FIL AND P.PED = M.PED
LEFT JOIN E2  T1 ON N.DOC IS NOT NULL AND T1.FIL = M.FIL AND T1.NUM = N.DOC AND T1.FORNECE = N.FORNECE AND T1.LOJA = N.LOJA
LEFT JOIN E2  T2 ON N.DOC IS NULL AND T2.FIL = M.FIL AND T2.MDCONTR <> '' AND T2.MDCONTR = M.CONTRA AND T2.MEDNUME = M.MED
LEFT JOIN A2  A ON A.COD = COALESCE(N.FORNECE, P.FORNECE, T1.FORNECE, T2.FORNECE)
               AND A.LOJA = COALESCE(N.LOJA, P.LOJA, T1.LOJA, T2.LOJA)
WHERE (M.PED <> '' OR M.MED_TEM_PED = 0)
  AND COALESCE(C.DTINIC, C.DTFIM, M.DTPED) >= '{desde}'
"""


def sql_produtos(desde, pre):
    return f"""
WITH CND AS (
    SELECT DISTINCT {T('CND_FILIAL')} AS FIL, {T('CND_CONTRA')} AS CONTRA, {T('CND_NUMMED')} AS MED
    FROM BEQ_LWH.dbo.LWHCND010
    WHERE CND_DTINIC >= '{desde}' OR CND_DTFIM >= '{desde}'
),{ctes_sem_medicao(desde)}
SELECT C.FIL AS filial, C.CONTRA AS contrato, C.MED AS medicao, {T("ISNULL(E.CNE_PEDIDO,'')")} AS pedido,
       {T('E.CNE_PRODUT')} AS produto
FROM BEQ_LWH.dbo.LWHCNE010 E
JOIN CND C ON C.FIL = {T('E.CNE_FILIAL')} AND C.CONTRA = {T('E.CNE_CONTRA')} AND C.MED = {T('E.CNE_NUMMED')}
UNION
SELECT {T('C7_FILIAL')}, {T('C7_CONTRA')}, {T('C7_MEDICAO')}, {T('C7_NUM')}, {T('C7_PRODUTO')}
FROM BEQ_LWH.dbo.LWHSC7010
WHERE C7_MEDICAO <> '' AND C7_EMISSAO >= '{pre}'
UNION
SELECT P.FIL, '', '', P.PED, {T('S.C7_PRODUTO')}
FROM BEQ_LWH.dbo.LWHSC7010 S
JOIN PSM P ON P.FIL = {T('S.C7_FILIAL')} AND P.PED = {T('S.C7_NUM')}
WHERE S.C7_EMISSAO >= '{desde}'
"""


def tipo_nota(especie, nota):
    if not nota:
        return None
    e = especie.upper()
    if e == "SPED":
        return "NF-e"
    if e in ("CTE", "CTEOS"):
        return "CT-e"
    if e in ("NFS", "NFSE", "NFS-E", "RPS", "NFPS"):
        return "NFS-e"
    if e == "NF":
        return "NF modelo 1"
    return e or None


def main():
    desde = DESDE
    if "--desde" in sys.argv:
        desde = re.sub(r"\D", "", sys.argv[sys.argv.index("--desde") + 1])[:8]
    pre = (datetime.datetime.strptime(desde, "%Y%m%d") - datetime.timedelta(days=FOLGA_DIAS)).strftime("%Y%m%d")
    inicio = datetime.datetime.now().astimezone().isoformat()
    print(f"\n🔄 Medições × títulos — {datetime.datetime.now():%d/%m/%Y %H:%M} (medições desde {desde})", flush=True)

    conn = conectar()
    df = pd.read_sql(montar_sql(conn, desde, pre), conn)
    print(f"   {len(df)} linhas (medição × pedido × nota × parcela)", flush=True)
    pr = pd.read_sql(sql_produtos(desde, pre), conn)
    conn.close()

    prods = {}
    for r in pr.itertuples(index=False):
        p = s(r.produto)
        if p:
            k = (s(r.filial), s(r.contrato), s(r.medicao), s(r.pedido))
            if p not in prods.setdefault(k, []):
                prods[k].append(p)

    regs = {}
    for r in df.itertuples(index=False):
        fil, contra, med, ped = s(r.filial), s(r.contrato), s(r.medicao), s(r.pedido)
        nota = s(r.nota)
        ps = prods.get((fil, contra, med, ped), [])
        cnpj = re.sub(r"\D", "", s(r.cnpj))
        chave = "|".join([fil, contra, med, ped, nota, s(r.serie), s(r.fornecedor),
                          s(r.titulo_prefixo), s(r.titulo_numero), s(r.titulo_parcela), s(r.titulo_tipo)])
        regs[chave] = dict(
            chave=chave, filial=fil, contrato=contra or None, medicao=med or None, pedido=ped or None,
            produtos=", ".join(ps) or None, qtd_produtos=len(ps) or None,
            dt_criacao=data(r.dt_criacao), dt_encerramento=data(r.dt_encerramento), dt_pedido=data(r.dt_pedido),
            origem=("SEM MEDIÇÃO" if s(r.origem) == "SEM MEDICAO" else s(r.origem)) or None, fornecedor=s(r.fornecedor) or None, loja=s(r.loja) or None,
            nome_fornecedor=s(r.nome_fornecedor) or None, nome_fantasia=s(r.nome_fantasia) or None, cnpj=cnpj or None,
            valor_pedido=num(r.valor_pedido), nota=nota or None, serie=s(r.serie) or None,
            especie=s(r.especie) or None, tipo_nota=tipo_nota(s(r.especie), nota),
            dt_emissao_nf=data(r.dt_emissao_nf), dt_lancamento=data(r.dt_lancamento), valor_nf=num(r.valor_nf),
            titulo_prefixo=s(r.titulo_prefixo) or None, titulo_numero=s(r.titulo_numero) or None,
            titulo_parcela=s(r.titulo_parcela) or None, titulo_tipo=s(r.titulo_tipo) or None,
            dt_emissao_titulo=data(r.dt_emissao_titulo), dt_vencimento=data(r.dt_vencimento),
            dt_vencimento_real=data(r.dt_vencimento_real), dt_baixa=data(r.dt_baixa),
            valor_titulo=num(r.valor_titulo), saldo_titulo=num(r.saldo_titulo), atualizado_em=inicio)
    regs = list(regs.values())
    print(f"   {len(regs)} linhas para gravar ({sum(1 for x in regs if x['dt_baixa'])} com título baixado, "
          f"{sum(1 for x in regs if x['origem'] == 'SEM MEDIÇÃO')} de pedidos sem medição)", flush=True)

    from supabase import create_client
    sb = create_client(CFG["RESSUP_URL"], CFG["RESSUP_KEY"])
    for i in range(0, len(regs), LOTE):
        sb.table("medicoes_titulos").upsert(regs[i:i + LOTE], on_conflict="chave").execute()
    # o que não veio nesta rodada (medição/título excluído, pedido trocado...) sai da tabela
    sb.table("medicoes_titulos").delete().lt("atualizado_em", inicio).execute()
    try:
        sb.table("sync_log").upsert({"chave": "medicoes_titulos", "atualizado_em": inicio}, on_conflict="chave").execute()
    except Exception:
        pass
    print(f"✅ medicoes_titulos: {len(regs)} linhas gravadas", flush=True)


if __name__ == "__main__":
    main()
