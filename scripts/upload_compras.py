# -*- coding: utf-8 -*-
# upload_compras.py — dados reais direto das tabelas brutas
# Salvar em: C:\painel-protheus\upload_compras.py

import pyodbc
import pandas as pd
import numpy as np
from datetime import datetime, timedelta
from supabase import create_client

# ── CONFIGURAÇÃO ── cole aqui as mesmas linhas do seu arquivo antigo (SERVIDOR, PORTA, USUARIO, SENHA, BANCO,
#                   SUPABASE_URL e SUPABASE_KEY). Não mande essas linhas para ninguém.
#                   Se não colar nada, o script lê esses dados sozinho do sync.py da mesma pasta (C:\painel-protheus),
#                   que acessa o mesmo Protheus e o mesmo Supabase. Assim dá para trocar este arquivo sem perder a senha.


def _config_do_sync_py():
    import os, re, ast
    arq = os.path.join(os.path.dirname(os.path.abspath(__file__)), "sync.py")
    try:
        txt = open(arq, encoding="utf-8-sig").read()
    except UnicodeDecodeError:
        txt = open(arq, encoding="latin-1").read()
    except OSError:
        raise SystemExit("Faltam os dados de conexão: cole SERVIDOR, PORTA, USUARIO, SENHA, BANCO, SUPABASE_URL e "
                         "SUPABASE_KEY no começo do upload_compras.py (ou deixe o sync.py na mesma pasta).")
    cfg = {}
    for nome in ("SERVIDOR", "PORTA", "USUARIO", "SENHA", "BANCO", "RESSUP_URL", "RESSUP_KEY"):
        m = re.search(r"^[ \t]*" + nome + r"[ \t]*=[ \t]*([rRuU]?(?:\"[^\"\n]*\"|'[^'\n]*'))", txt, re.M)
        if not m:
            raise SystemExit("Não achei " + nome + " no sync.py: cole os dados de conexão no começo do upload_compras.py.")
        cfg[nome] = str(ast.literal_eval(m.group(1)))
    cfg["SUPABASE_URL"], cfg["SUPABASE_KEY"] = cfg.pop("RESSUP_URL"), cfg.pop("RESSUP_KEY")
    return cfg

if not all(n in globals() for n in ("SERVIDOR", "PORTA", "USUARIO", "SENHA", "BANCO", "SUPABASE_URL", "SUPABASE_KEY")):
    globals().update({k: v for k, v in _config_do_sync_py().items() if k not in globals()})
    print("Dados de conexão lidos do sync.py")

sb = create_client(SUPABASE_URL, SUPABASE_KEY)
BATCH = 500

TIPO_SC_MAP = {
    "001":"REGULARIZACAO","002":"URGENCIA","003":"FUNDO FIXO",
    "004":"NORMAL","005":"RESSUPRIMENTO","006":"ESTOQUE",
    # com acento (igual Power BI)
    "REGULARIZACAO":"REGULARIZACAO","URGENCIA":"URGENCIA"
}
COND_30_SET = {
    "10 DDL","15 DDL","15,30 DD","20 DDL","21 DDL","28 DDL","30 DDL",
    "50% ANTECIPADO + 50% PARA 30DDL","50% ANTECIPADO E 50% COM 30/60 DDL",
    "50% ANTECIPADO E 50% NA ENTREGA","50% ANTECIPADO E COM 50% COM 15 DDL",
    "PAGAMENTO A VISTA","PAGAMENTO ANTECIPADO 100%"
}

# Comprador = usuário do Protheus que emitiu o pedido (C7_USER; o nome vem no C7_COMPRADOR da PEDIDOS_SCS).
# Antes era pela associação ao grupo de produto; agora vale o usuário, para todo o histórico.
# Compradores atuais (código do usuário):
#   001080 Aucilandia Vieira · 001122 Silva Janaina · 001300 ANDREY SOUSA · 001301 Khayke Barbosa
#   001312 Joao Lima · 001436 Julliana Santana · 001622 Sandyhelly Pereira · 001660 Andrey Nepomuceno
# Quem emite pedido e não está nessa lista aparece com o próprio nome.
def comprador_do_usuario(nome):
    n = " ".join(str(nome or "").split())
    if n in ("", "None", "nan"):
        return "NAO IDENTIFICADO"
    return n

def conectar():
    conn_str = (
        "DRIVER={SQL Server};"
        "SERVER=" + SERVIDOR + "," + PORTA + ";"
        "DATABASE=" + BANCO + ";"
        "UID=" + USUARIO + ";"
        "PWD=" + SENHA
    )
    return pyodbc.connect(conn_str)

def fmt_date(v):
    if v is None: return None
    try:
        if isinstance(v, float) and v != v: return None
        s = str(v).strip()
        if not s or s in ("NaT","None","nan",""): return None
        # formato AAAAMMDD do Protheus
        if len(s) == 8 and s.isdigit():
            return s[:4] + "-" + s[4:6] + "-" + s[6:8]
        if hasattr(v, "isoformat"): return v.isoformat()[:10]
        return s
    except: return None

def to_float(v):
    if v is None: return None
    try:
        if isinstance(v, float): return None if v != v else v
        s = str(v).strip().replace(",",".")
        # remove ponto de milhar se houver mais de um ponto
        parts = s.split(".")
        if len(parts) > 2: s = "".join(parts[:-1]) + "." + parts[-1]
        return float(s) if s else None
    except: return None

def limpar(val):
    if val is None: return None
    if isinstance(val, float) and val != val: return None
    if isinstance(val, float):
        try:
            if val == int(val): return int(val)
        except: pass
    return val

def upsert_em_lotes(tabela, registros, tamanho=500, on_conflict=None):
    enviados = 0
    for i in range(0, len(registros), tamanho):
        lote = registros[i:i+tamanho]
        q = sb.table(tabela).upsert(lote, on_conflict=on_conflict) if on_conflict else sb.table(tabela).upsert(lote)
        q.execute()
        enviados += len(lote)
        print("    " + str(enviados) + "/" + str(len(registros)))
    return enviados

# ── SYNC SCs — direto da LWHSC1010 ───────────────────────────────────────────
def sync_scs(conn):
    print("\nLendo LWHSC1010...")
    SQL_SC = """
        SELECT
            sc.C1_NUM, sc.C1_FILIAL, sc.C1_ITEM, sc.C1_PRODUTO,
            sc.C1_GRPRD, sc.C1_DESCGRP, sc.C1_DESCRI, sc.C1_UM,
            sc.C1_QUANT, sc.C1_CC, sc.C1_EMISSAO, sc.C1_OBS,
            sc.C1_SOLICIT, sc.C1_APROV, sc.C1_NOMAPRO, sc.C1_YDTAPRO,
            sc.C1_XTIPOSC, sc.STATUS_DESC, sc.CX_CC,
            p.C7_NUM   AS pedido_num,
            TRY_CAST(REPLACE(ISNULL(p.C7_PRECO,'0'),',','.') AS FLOAT) AS pedido_preco,
            TRY_CAST(REPLACE(ISNULL(p.C7_TOTAL,'0'),',','.') AS FLOAT) AS pedido_total,
            u.NOME_COMPRADOR,
            al.APROV_ALCADA
        FROM BEQ_LWH.dbo.LWHSC1010 sc
        LEFT JOIN BEQ_LWH.dbo.LWHSC7010 p
            ON LTRIM(RTRIM(p.C7_NUMSC))  = LTRIM(RTRIM(sc.C1_NUM))
            AND LTRIM(RTRIM(p.C7_ITEMSC)) = LTRIM(RTRIM(sc.C1_ITEM))
            AND LTRIM(RTRIM(p.C7_FILIAL)) = LTRIM(RTRIM(sc.C1_FILIAL))
        -- comprador da SC = usuário que emitiu o pedido ligado (nome pela PEDIDOS_SCS)
        LEFT JOIN (
            SELECT LTRIM(RTRIM(NUM_PEDIDO)) AS num, LTRIM(RTRIM(C7_FILIAL)) AS fil,
                   MAX(LTRIM(RTRIM(C7_COMPRADOR))) AS NOME_COMPRADOR
            FROM BEQ_LWH.dbo.PEDIDOS_SCS
            WHERE NUM_PEDIDO IS NOT NULL AND NUM_PEDIDO <> ''
            GROUP BY LTRIM(RTRIM(NUM_PEDIDO)), LTRIM(RTRIM(C7_FILIAL))
        ) u
            ON u.num = LTRIM(RTRIM(p.C7_NUM))
            AND u.fil = LTRIM(RTRIM(p.C7_FILIAL))
        -- aprovação da SC pela alçada (LWHSOLCOMPRAS: SC × níveis de aprovação). A SC só conta como aprovada quando
        -- nenhum nível está pendente e há aprovação; a data é a da última APROVAÇÃO (CR_STATUS 03 = liberado,
        -- 05 = liberado por outro aprovador). Rejeição/bloqueio (06/07) não conta. Início do SLA de compras.
        LEFT JOIN (
            SELECT LTRIM(RTRIM(C1_FILIAL)) AS fil, LTRIM(RTRIM(C1_NUM)) AS num,
                   CASE WHEN SUM(CASE WHEN ISNULL(LTRIM(RTRIM(CR_DATALIB)),'') = '' THEN 1 ELSE 0 END) = 0
                        THEN MAX(CASE WHEN LTRIM(RTRIM(CR_STATUS)) IN ('03','05')
                                      THEN NULLIF(LTRIM(RTRIM(CR_DATALIB)),'') END) END AS APROV_ALCADA
            FROM BEQ_LWH.dbo.LWHSOLCOMPRAS
            WHERE ISNULL(D_E_L_E_T_,'') <> '*'
            GROUP BY LTRIM(RTRIM(C1_FILIAL)), LTRIM(RTRIM(C1_NUM))
        ) al
            ON al.fil = LTRIM(RTRIM(sc.C1_FILIAL))
            AND al.num = LTRIM(RTRIM(sc.C1_NUM))
        WHERE 1=1
    """
    df = pd.read_sql(SQL_SC, conn)
    print("   " + str(len(df)) + " linhas lidas (sem deletados)")

    df["C1_EMISSAO"] = df["C1_EMISSAO"].apply(fmt_date)
    df["C1_YDTAPRO"] = df["C1_YDTAPRO"].apply(fmt_date)
    df["APROV_ALCADA"] = df["APROV_ALCADA"].apply(fmt_date)
    df["tipo_sc"]    = df["C1_XTIPOSC"].map(TIPO_SC_MAP).fillna("")
    # comprador = usuário que emitiu o pedido ligado à SC; SC que ainda não virou pedido = "SEM PEDIDO"
    def comp_sc(r):
        if str(r.get("pedido_num") or "").strip() in ("", "None", "nan"):
            return "SEM PEDIDO"
        return comprador_do_usuario(r.get("NOME_COMPRADOR"))
    df["comprador"]  = df.apply(comp_sc, axis=1)

    def calc_temp(r):
        try:
            if r["C1_YDTAPRO"] and r["C1_EMISSAO"]:
                return int((pd.to_datetime(r["C1_YDTAPRO"]) - pd.to_datetime(r["C1_EMISSAO"])).days)
        except: pass
        return None
    df["temp_atendimento"] = df.apply(calc_temp, axis=1)

    cols = [c for c in df.columns if c in [
        "C1_NUM","C1_ITEM","C1_FILIAL","C1_PRODUTO","C1_GRPRD","C1_DESCGRP",
        "C1_DESCRI","C1_UM","C1_QUANT","C1_CC","C1_EMISSAO","C1_OBS",
        "C1_SOLICIT","C1_APROV","C1_NOMAPRO","C1_YDTAPRO","C1_XTIPOSC",
        "STATUS_DESC","CX_CC","tipo_sc","comprador","temp_atendimento","APROV_ALCADA",
        "pedido_num","pedido_preco","pedido_total"
    ]]
    df = df[cols].where(pd.notnull(df[cols]), None)
    df = df.drop_duplicates(subset=["C1_NUM","C1_ITEM","C1_FILIAL"], keep="last")
    print("   " + str(len(df)) + " itens de SC unicos")

    registros = [{k: limpar(v) for k, v in r.items()} for r in df.to_dict(orient="records")]

    print("Subindo scs...")
    n = upsert_em_lotes("scs", registros, on_conflict="C1_NUM,C1_ITEM,C1_FILIAL")
    print("   OK: " + str(n) + " SCs")

# ── SYNC PEDIDOS — direto da LWHSC7010 com join LWHSC1010 ────────────────────
def sync_pedidos(conn):
    print("\nLendo PEDIDOS_SCS (view do Power BI)...")
    SQL_PED = """
        SELECT
            NUM_PEDIDO                          AS C7_NUM,
            C7_FILIAL,
            MAX(DESC_FILIAL)                    AS DESC_FILIAL,
            MAX(C7_GRPPROD)                     AS C7_GRPPROD,
            MAX(DESC_GRPPROD)                   AS DESC_GRPPROD,
            MAX(C7_COMPRADOR)                   AS C7_COMPRADOR,
            MAX(NOME_FORNECEDOR)                AS FORNECEDOR,
            MAX(C7_FORNECE)                     AS C7_FORNECE,
            MAX(COND_PAG)                       AS COND_PAG,
            MAX(EMISSAO_PEDIDO)                 AS EMISSAO_PEDIDO,
            MAX(APROVACAO_PEDIDO)               AS APROVACAO_PEDIDO,
            MAX(ENTREGA_PEDIDO)                 AS ENTREGA_PEDIDO,
            MAX(EMISSAO_NOTA)                   AS EMISSAO_NOTA,
            MAX(ENTRADA_NOTA)                   AS ENTRADA_NOTA,
            MAX(STATUS_PEDIDO)                  AS STATUS_PEDIDO,
            MAX(C7_NUMSC)                       AS C7_NUMSC,
            MAX(EMISSAO_SC)                     AS EMISSAO_SC,
            MAX(APROVACAO_SC)                   AS APROVACAO_SC,
            MAX(TIPO_SC)                        AS TIPO_SC,
            MAX(STATUS_SC)                      AS STATUS_SC,
            MAX(C7_CC)                          AS C7_CC,
            SUM(CAST(REPLACE(REPLACE(C7_TOTAL,'.',''),',','.') AS FLOAT)) AS C7_TOTAL,
            COUNT(*)                            AS QTD_ITENS
        FROM BEQ_LWH.dbo.PEDIDOS_SCS
        WHERE NUM_PEDIDO IS NOT NULL
          AND NUM_PEDIDO <> ''
        GROUP BY NUM_PEDIDO, C7_FILIAL
    """
    df = pd.read_sql(SQL_PED, conn)
    print("   " + str(len(df)) + " linhas lidas")

    # Pedidos sem grupo: o C7_GRPPROD veio vazio no Protheus. Usa o grupo do item da SC ligada ao pedido.
    SQL_GRP_SC = """
        SELECT LTRIM(RTRIM(p.C7_NUM)) AS num, LTRIM(RTRIM(p.C7_FILIAL)) AS fil,
               MAX(LTRIM(RTRIM(sc.C1_GRPRD))) AS grp, MAX(LTRIM(RTRIM(sc.C1_DESCGRP))) AS dgrp
        FROM BEQ_LWH.dbo.LWHSC7010 p
        JOIN BEQ_LWH.dbo.LWHSC1010 sc
            ON LTRIM(RTRIM(sc.C1_NUM))    = LTRIM(RTRIM(p.C7_NUMSC))
           AND LTRIM(RTRIM(sc.C1_ITEM))   = LTRIM(RTRIM(p.C7_ITEMSC))
           AND LTRIM(RTRIM(sc.C1_FILIAL)) = LTRIM(RTRIM(p.C7_FILIAL))
        WHERE ISNULL(LTRIM(RTRIM(p.C7_GRPPROD)),'') = ''
          AND ISNULL(LTRIM(RTRIM(sc.C1_GRPRD)),'') <> ''
        GROUP BY LTRIM(RTRIM(p.C7_NUM)), LTRIM(RTRIM(p.C7_FILIAL))
    """
    try:
        g = pd.read_sql(SQL_GRP_SC, conn)
        mapa = {(str(r.num).strip(), str(r.fil).strip()): (r.grp, r.dgrp) for r in g.itertuples()}
        vazio = df["C7_GRPPROD"].isna() | (df["C7_GRPPROD"].astype(str).str.strip().isin(["", "None", "nan"]))
        corrigidos = 0
        for i in df.index[vazio]:
            k = (str(df.at[i, "C7_NUM"]).strip(), str(df.at[i, "C7_FILIAL"]).strip())
            if k in mapa:
                df.at[i, "C7_GRPPROD"], df.at[i, "DESC_GRPPROD"] = mapa[k]
                corrigidos += 1
        print("   grupo preenchido pela SC em " + str(corrigidos) + " de " + str(int(vazio.sum())) + " pedidos sem grupo")
    except Exception as e:
        print("   (não consegui buscar o grupo pela SC: " + str(e) + ")")

    # datas
    for c in ["EMISSAO_PEDIDO","APROVACAO_PEDIDO","ENTREGA_PEDIDO",
              "EMISSAO_NOTA","ENTRADA_NOTA","EMISSAO_SC","APROVACAO_SC"]:
        if c in df.columns: df[c] = df[c].apply(fmt_date)

    # C7_TOTAL já vem somado do SQL como float
    if "C7_TOTAL" in df.columns:
        df["C7_TOTAL"] = df["C7_TOTAL"].apply(to_float)

    # SC
    df["C7_NUMSC"] = df["C7_NUMSC"].astype(str).str.strip().replace({"None":"","nan":"","NaT":""})
    df["SEM_SC"]   = df["C7_NUMSC"].apply(lambda v: "SEM SC" if v == "" else "COM SC")

    # tipo pedido (igual Power BI: se TIPO_SC vazio = SEM SC)
    df["TIPO_PEDIDO"] = df["TIPO_SC"].apply(
        lambda v: "SEM SC" if str(v).strip() == "" else str(v)
    )

    # cond pagamento
    df["cond_pag_30"] = df["COND_PAG"].apply(
        lambda v: None if (v is None or (isinstance(v,float) and v!=v))
        else ("<= 30 Dias" if str(v).strip().upper() in COND_30_SET else "> 30 Dias")
    )

    # comprador = usuário que emitiu o pedido (antes era pela associação ao grupo)
    df["Comp"] = df["C7_COMPRADOR"].apply(comprador_do_usuario)

    # fornecedor
    df["FORNECEDOR"] = df["NOME_FORNECEDOR"] if "NOME_FORNECEDOR" in df.columns else df.get("C7_FORNECE","")

    # lead time = regra do SLA (tabela 6.2): da aprovação da SC na alçada (último nível liberado, LWHSOLCOMPRAS)
    # até a EMISSÃO do pedido, em DIAS ÚTEIS (seg a sex, sem os feriados da tabela
    # feriados do Supabase). Conta os dias úteis depois do início até o fim, inclusive (igual à aba SLA).
    # Pedido de contrato, sem SC, SC sem aprovação na alçada ou SC aprovada depois do pedido fica sem lead time.
    # Data da aprovação na alçada = última APROVAÇÃO (CR_STATUS 03/05), sem nível pendente. Rejeição/bloqueio
    # (06/07) não conta: ex. SC REGXFR aprovada em 02/01/2026 e com nível 02 rejeitado em 26/05/2026, depois do pedido.
    SQL_ALC = """
        SELECT LTRIM(RTRIM(C1_FILIAL)) AS fil, LTRIM(RTRIM(C1_NUM)) AS num,
               CASE WHEN SUM(CASE WHEN ISNULL(LTRIM(RTRIM(CR_DATALIB)),'') = '' THEN 1 ELSE 0 END) = 0
                    THEN MAX(CASE WHEN LTRIM(RTRIM(CR_STATUS)) IN ('03','05')
                                  THEN NULLIF(LTRIM(RTRIM(CR_DATALIB)),'') END) END AS aprov
        FROM BEQ_LWH.dbo.LWHSOLCOMPRAS
        WHERE ISNULL(D_E_L_E_T_,'') <> '*'
        GROUP BY LTRIM(RTRIM(C1_FILIAL)), LTRIM(RTRIM(C1_NUM))
    """
    try:
        a = pd.read_sql(SQL_ALC, conn)
        alc = {(str(r.fil).strip(), str(r.num).strip()): fmt_date(r.aprov) for r in a.itertuples() if r.aprov}
    except Exception as e:
        print("   (não consegui ler a aprovação das SCs na alçada: " + str(e) + ")")
        alc = {}
    # pedido gerado por medição de contrato (GCT): C7_CONTRA preenchido. Fica fora do SLA / lead time de compras.
    try:
        ct = pd.read_sql("""
            SELECT LTRIM(RTRIM(C7_NUM)) AS num, LTRIM(RTRIM(C7_FILIAL)) AS fil, MAX(LTRIM(RTRIM(ISNULL(C7_CONTRA,'')))) AS contra
            FROM BEQ_LWH.dbo.LWHSC7010
            WHERE ISNULL(LTRIM(RTRIM(C7_CONTRA)),'') <> ''
            GROUP BY LTRIM(RTRIM(C7_NUM)), LTRIM(RTRIM(C7_FILIAL))
        """, conn)
        contratos = {(str(r.num).strip(), str(r.fil).strip()): str(r.contra).strip() for r in ct.itertuples()}
    except Exception as e:
        print("   (não consegui ler os contratos dos pedidos: " + str(e) + ")")
        contratos = {}
    df["C7_CONTRA"] = df.apply(lambda r: contratos.get((str(r.get("C7_NUM") or "").strip(), str(r.get("C7_FILIAL") or "").strip())), axis=1)
    print("   " + str(int(df["C7_CONTRA"].notna().sum())) + " pedidos de contrato (medição)")
    df["APROV_ALCADA_SC"] = df.apply(lambda r: alc.get((str(r.get("C7_FILIAL") or "").strip(), str(r.get("C7_NUMSC") or "").strip())), axis=1)

    # Início do lead time POR PEDIDO, olhando TODAS as SCs do pedido (a PEDIDOS_SCS só guarda a maior SC):
    #  - de cada SC, os níveis exigidos são os que têm aprovação (03/05) ou pendência (01/02); nível só rejeitado não conta;
    #  - de cada nível, vale a última aprovação ATÉ a data de emissão do pedido (reaprovação depois do pedido fica de fora,
    #    ex.: SC 003377 da filial 14, nível 01 reaprovado em 13/11 depois dos pedidos de outubro);
    #  - a SC só entra se todos os níveis exigidos foram aprovados até o pedido; o início da SC é a maior dessas datas;
    #  - o início do pedido é a maior data entre as SCs que entraram (SC de regularização aberta depois do pedido fica de fora,
    #    ex.: pedido 284808 da filial 01, com SCs aprovadas em 04/11 e a REH631 de 09/11).
    #  Se nenhuma SC entrar, fica a data de antes (e o pedido continua sem lead time se for depois do pedido).
    try:
        itens_sc = pd.read_sql("""
            SELECT DISTINCT LTRIM(RTRIM(C7_FILIAL)) AS fil, LTRIM(RTRIM(C7_NUM)) AS num, LTRIM(RTRIM(C7_NUMSC)) AS sc
            FROM BEQ_LWH.dbo.LWHSC7010
            WHERE ISNULL(LTRIM(RTRIM(C7_NUMSC)),'') <> ''
        """, conn)
        niveis_sc = pd.read_sql("""
            SELECT DISTINCT LTRIM(RTRIM(C1_FILIAL)) AS fil, LTRIM(RTRIM(C1_NUM)) AS num,
                   LTRIM(RTRIM(CR_NIVEL)) AS nivel, LTRIM(RTRIM(CR_STATUS)) AS st,
                   NULLIF(LTRIM(RTRIM(CR_DATALIB)),'') AS dt
            FROM BEQ_LWH.dbo.LWHSOLCOMPRAS
            WHERE ISNULL(D_E_L_E_T_,'') <> '*'
        """, conn)
        scs_do_pedido = {}
        for r in itens_sc.itertuples():
            scs_do_pedido.setdefault((str(r.fil).strip(), str(r.num).strip()), set()).add(str(r.sc).strip())
        exigidos = {}   # (fil, sc) -> níveis exigidos
        aprovs   = {}   # (fil, sc, nivel) -> datas de aprovação (AAAA-MM-DD)
        for r in niveis_sc.itertuples():
            k = (str(r.fil).strip(), str(r.num).strip())
            st = str(r.st or "").strip()
            nv = str(r.nivel or "").strip()
            if st in ("01", "02", "03", "05"):
                exigidos.setdefault(k, set()).add(nv)
            if st in ("03", "05"):
                d = fmt_date(r.dt)
                if d: aprovs.setdefault(k + (nv,), []).append(d)

        def inicio_pedido(fil, num, emissao):
            if not emissao: return None
            ini = None
            for sc in scs_do_pedido.get((fil, num), ()):
                nivs = exigidos.get((fil, sc))
                if not nivs: continue
                data_sc = None
                for nv in nivs:
                    ok = [d for d in aprovs.get((fil, sc, nv), []) if d <= emissao]
                    if not ok:
                        data_sc = None; break
                    m = max(ok)
                    data_sc = m if data_sc is None or m > data_sc else data_sc
                if data_sc and (ini is None or data_sc > ini):
                    ini = data_sc
            return ini

        mudou = 0
        for i in df.index:
            fil = str(df.at[i, "C7_FILIAL"] or "").strip()
            num = str(df.at[i, "C7_NUM"] or "").strip()
            em  = df.at[i, "EMISSAO_PEDIDO"]
            em  = str(em)[:10] if em is not None and not (isinstance(em, float) and em != em) else None
            ini = inicio_pedido(fil, num, em)
            if ini:
                if ini != df.at[i, "APROV_ALCADA_SC"]: mudou += 1
                df.at[i, "APROV_ALCADA_SC"] = ini
        print("   aprovação na alçada por pedido (todas as SCs, até a emissão): " + str(mudou) + " pedidos ajustados")
    except Exception as e:
        print("   (não consegui calcular a aprovação por pedido, fica a regra anterior: " + str(e) + ")")

    try:
        feriados = [str(x["dia"])[:10] for x in sb.table("feriados").select("dia").execute().data]
    except Exception as e:
        print("   (não consegui ler os feriados: " + str(e) + "; contando só seg a sex)")
        feriados = []
    # campo preenchido de verdade (o pandas guarda o vazio como NaN, que o Python trata como "preenchido")
    def _tem(v):
        return v is not None and not (isinstance(v, float) and v != v) and str(v).strip() not in ("", "None", "nan", "NaT")
    def lead(r):
        try:
            if _tem(r.get("C7_CONTRA")): return None      # pedido de contrato: fora do lead time de compras
            ini = r.get("APROV_ALCADA_SC")
            fim = r.get("EMISSAO_PEDIDO")                    # fim = emissão do pedido
            if not _tem(ini) or not _tem(fim): return None
            # SC aprovada depois do pedido (reaprovada, ex.: itens incluídos depois): não dá para medir
            if pd.to_datetime(fim) < pd.to_datetime(ini): return None
            if ini and fim:
                d1 = (pd.to_datetime(ini) + timedelta(days=1)).strftime("%Y-%m-%d")
                d2 = (pd.to_datetime(fim) + timedelta(days=1)).strftime("%Y-%m-%d")
                n = int(np.busday_count(d1, d2, holidays=feriados))
                # SC aprovada depois do pedido (reaprovada, ex.: itens incluídos depois): não dá para medir
                return n if n >= 0 else None
        except: pass
        return None
    df["leadtime_dias"] = df.apply(lead, axis=1)
    print("   lead time (regra do SLA) calculado em " + str(int(df["leadtime_dias"].notna().sum())) + " pedidos")

    # tempo pagamento: emissao nota - emissao pedido
    def tmp_pag(r):
        try:
            ep = r.get("EMISSAO_PEDIDO"); en = r.get("EMISSAO_NOTA")
            if ep and en:
                d = int((pd.to_datetime(en) - pd.to_datetime(ep)).days)
                return d if d >= 0 else None
        except: pass
        return None
    df["tempo_pagamento"] = df.apply(tmp_pag, axis=1)

    cols = [c for c in df.columns if c in [
        "C7_NUM","C7_FILIAL","DESC_FILIAL","C7_GRPPROD","DESC_GRPPROD",
        "C7_COMPRADOR","FORNECEDOR","C7_FORNECE","COND_PAG",
        "EMISSAO_PEDIDO","APROVACAO_PEDIDO","ENTREGA_PEDIDO",
        "EMISSAO_NOTA","ENTRADA_NOTA","STATUS_PEDIDO",
        "C7_NUMSC","EMISSAO_SC","APROVACAO_SC","TIPO_SC","TIPO_PEDIDO",
        "STATUS_SC","C7_CC","C7_TOTAL","QTD_ITENS","SEM_SC",
        "cond_pag_30","Comp","leadtime_dias","tempo_pagamento","APROV_ALCADA_SC","C7_CONTRA"
    ]]
    df = df[cols].where(pd.notnull(df[cols]), None)
    df = df.drop_duplicates(subset=["C7_NUM","C7_FILIAL"], keep="last")
    print("   " + str(len(df)) + " pedidos unicos")

    registros = [{k: limpar(v) for k, v in r.items()} for r in df.to_dict(orient="records")]

    print("Subindo pedidos...")
    n = upsert_em_lotes("pedidos", registros, on_conflict="C7_NUM,C7_FILIAL")
    print("   OK: " + str(n) + " pedidos")
    apagar_pedidos_excluidos(df)

# Pedido excluído no Protheus não vem mais na PEDIDOS_SCS, mas continuava no Supabase (o upsert só inclui/atualiza).
# Aqui apaga do Supabase os pedidos (número × filial) que não vieram nesta leitura.
# Trava: se a leitura veio vazia ou se fosse apagar mais de 2% dos pedidos, não apaga nada (algo deu errado na leitura).
def apagar_pedidos_excluidos(df):
    chave = lambda num, fil: (str(num or "").strip(), str(fil or "").strip())
    lidos = {chave(r["C7_NUM"], r["C7_FILIAL"]) for r in df[["C7_NUM", "C7_FILIAL"]].to_dict(orient="records")}
    if not lidos:
        print("   (leitura vazia: não apaguei nenhum pedido)")
        return
    no_supabase, ini = [], 0
    while True:
        lote = sb.table("pedidos").select("C7_NUM,C7_FILIAL").order("C7_FILIAL").order("C7_NUM").range(ini, ini + 999).execute().data
        no_supabase += lote
        if len(lote) < 1000: break
        ini += 1000
    sobrando = [r for r in no_supabase if chave(r["C7_NUM"], r["C7_FILIAL"]) not in lidos]
    if not sobrando:
        print("   nenhum pedido excluído no Protheus para apagar")
        return
    if len(sobrando) > 0.02 * len(no_supabase):
        print("   ATENÇÃO: " + str(len(sobrando)) + " pedidos do Supabase não vieram do Protheus (mais de 2%). "
              "Não apaguei nada; confira a leitura.")
        return
    print("Apagando " + str(len(sobrando)) + " pedidos que não existem mais no Protheus...")
    for r in sobrando:
        sb.table("pedidos").delete().eq("C7_NUM", r["C7_NUM"]).eq("C7_FILIAL", r["C7_FILIAL"]).execute()
    print("   OK: " + str(len(sobrando)) + " apagados")

# ── SYNC PEDIDOS_GRUPO — valor por pedido × grupo, pelo status de cada ITEM ──
def sync_pedidos_grupo(conn):
    print("\nLendo LWHSC7010 (itens) para pedidos_grupo...")
    SQL = """
        SELECT
            LTRIM(RTRIM(C7_NUM))                    AS c7_num,
            LTRIM(RTRIM(C7_FILIAL))                 AS c7_filial,
            LTRIM(RTRIM(ISNULL(C7_GRPPROD,'')))     AS c7_grpprod,
            MIN(LEFT(REPLACE(C7_EMISSAO,'-',''),8)) AS emissao,
            COUNT(*)                                AS qtd_itens,
            SUM(V)                                  AS valor_total,
            SUM(CASE WHEN ST LIKE 'Rejeitado%' OR ST LIKE 'PC Elimin%' THEN 0 ELSE V END) AS valor_valido,
            SUM(CASE WHEN ST = 'Recebido' THEN V ELSE 0 END)                             AS valor_recebido,
            SUM(CASE WHEN ST = 'Recebido' OR ST LIKE 'Recebido parc%' THEN V ELSE 0 END) AS valor_rec_parc
        FROM (
            SELECT p.C7_NUM, p.C7_FILIAL,
                   -- grupo do item do pedido; se vier vazio, o grupo do item da SC ligada (só p/ os itens vazios)
                   COALESCE(NULLIF(LTRIM(RTRIM(p.C7_GRPPROD)),''), g.grp, '') AS C7_GRPPROD,
                   p.C7_EMISSAO,
                   LTRIM(RTRIM(p.STATUS_DESC)) AS ST,
                   ISNULL(TRY_CAST(REPLACE(p.C7_TOTAL,',','.') AS FLOAT), 0) AS V
            FROM BEQ_LWH.dbo.LWHSC7010 p
            LEFT JOIN (
                SELECT LTRIM(RTRIM(p2.C7_NUM)) AS n, LTRIM(RTRIM(p2.C7_ITEM)) AS it, LTRIM(RTRIM(p2.C7_FILIAL)) AS f,
                       MAX(NULLIF(LTRIM(RTRIM(s.C1_GRPRD)),'')) AS grp
                FROM BEQ_LWH.dbo.LWHSC7010 p2
                JOIN BEQ_LWH.dbo.LWHSC1010 s
                    ON LTRIM(RTRIM(s.C1_NUM))    = LTRIM(RTRIM(p2.C7_NUMSC))
                   AND LTRIM(RTRIM(s.C1_ITEM))   = LTRIM(RTRIM(p2.C7_ITEMSC))
                   AND LTRIM(RTRIM(s.C1_FILIAL)) = LTRIM(RTRIM(p2.C7_FILIAL))
                WHERE ISNULL(LTRIM(RTRIM(p2.C7_GRPPROD)),'') = ''
                GROUP BY LTRIM(RTRIM(p2.C7_NUM)), LTRIM(RTRIM(p2.C7_ITEM)), LTRIM(RTRIM(p2.C7_FILIAL))
            ) g ON g.n = LTRIM(RTRIM(p.C7_NUM)) AND g.it = LTRIM(RTRIM(p.C7_ITEM)) AND g.f = LTRIM(RTRIM(p.C7_FILIAL))
            WHERE p.C7_NUM IS NOT NULL AND LTRIM(RTRIM(p.C7_NUM)) <> ''
              AND LEFT(REPLACE(p.C7_EMISSAO,'-',''),8) >= '20250101'
        ) x
        GROUP BY LTRIM(RTRIM(C7_NUM)), LTRIM(RTRIM(C7_FILIAL)), LTRIM(RTRIM(ISNULL(C7_GRPPROD,'')))
    """
    inicio = datetime.utcnow().isoformat() + "+00:00"
    df = pd.read_sql(SQL, conn)
    print("   " + str(len(df)) + " linhas (pedido x grupo)")
    df["emissao"] = df["emissao"].apply(fmt_date)
    df["atualizado_em"] = inicio
    df = df.where(pd.notnull(df), None)
    registros = [{k: limpar(v) for k, v in r.items()} for r in df.to_dict(orient="records")]
    print("Subindo pedidos_grupo...")
    n = upsert_em_lotes("pedidos_grupo", registros, on_conflict="c7_num,c7_filial,c7_grpprod")
    # apaga combinações que não existem mais (ex.: item que mudou de grupo)
    sb.table("pedidos_grupo").delete().lt("atualizado_em", inicio).execute()
    print("   OK: " + str(n))

# ── SYNC MEDIÇÕES — medição de contrato x pedido gerado x nota lançada no Protheus ──
# Alimenta o número da medição ao lado do pedido na tela de notas (notas.html).
# Ligação: LWHCNE010 (itens da medição, CNE_PEDIDO) -> LWHSD1010 (nota amarrada ao pedido, D1_PEDIDO).
# Conferido no DBeaver: nenhum pedido tem mais de uma medição; NF 303 / filial 13 -> pedido 274480 -> medição 003171.
def sync_medicoes(conn):
    print("\nLendo LWHCNE010 x LWHSD1010 para medicoes_nota...")
    # A ligação pedido -> medição vem de DOIS lugares (13/11):
    #  1) LWHCNE010 (itens da medição, CNE_PEDIDO) + data da medição na LWHCND010 (maior data, a visão repete por revisão/rateio);
    #  2) LWHSC7010 (o próprio pedido, C7_CONTRA + C7_MEDICAO). Necessário porque a cópia da CNE no BEQ_LWH está incompleta:
    #     ex. filial 13, contrato 296: medições 003205/003232/003257/003294/003360 só aparecem no pedido (NFs 306-311 da Adriana).
    # U junta as duas fontes; C agrupa de novo (sem isso a mesma medição vinda das duas fontes somaria a nota em dobro).
    # WHERE: só o que a tela de notas usa = com nota, ou medição/pedido de 2025 em diante (a nota ainda pode chegar).
    # (Sem comentários "--" dentro do SQL: se o arquivo perder uma quebra de linha, o comentário engole o resto.)
    SQL = """
        SELECT C.FIL AS filial, C.CONTRA AS contrato, C.MED AS medicao, C.PED AS pedido,
               LTRIM(RTRIM(D.D1_DOC))     AS nota,
               LTRIM(RTRIM(D.D1_SERIE))   AS serie,
               LTRIM(RTRIM(D.D1_FORNECE)) AS fornecedor,
               LTRIM(RTRIM(D.D1_LOJA))    AS loja,
               MIN(D.D1_EMISSAO)          AS emissao_nf,
               MAX(C.DTMED)               AS data_medicao,
               SUM(D.D1_TOTAL)            AS valor_nf
        FROM (
          SELECT FIL, PED, CONTRA, MED, MAX(DT) AS DT,
                 COALESCE(NULLIF(MAX(CASE WHEN SRC = 1 THEN DI END), ''), NULLIF(MAX(CASE WHEN SRC = 1 THEN DT END), ''), MAX(DT)) AS DTMED
          FROM (
            SELECT LTRIM(RTRIM(E.CNE_FILIAL)) AS FIL, LTRIM(RTRIM(E.CNE_PEDIDO)) AS PED,
                   LTRIM(RTRIM(E.CNE_CONTRA)) AS CONTRA, LTRIM(RTRIM(E.CNE_NUMMED)) AS MED,
                   ISNULL(MAX(M.DTFIM),'') AS DT, 1 AS SRC, ISNULL(MAX(M.DTINIC),'') AS DI
            FROM BEQ_LWH.dbo.LWHCNE010 E
            LEFT JOIN (SELECT CND_FILIAL, CND_CONTRA, CND_NUMMED, MAX(CND_DTFIM) AS DTFIM, MAX(CND_DTINIC) AS DTINIC
                       FROM BEQ_LWH.dbo.LWHCND010
                       GROUP BY CND_FILIAL, CND_CONTRA, CND_NUMMED) M
                   ON M.CND_FILIAL = E.CNE_FILIAL AND M.CND_CONTRA = E.CNE_CONTRA AND M.CND_NUMMED = E.CNE_NUMMED
            WHERE LTRIM(RTRIM(ISNULL(E.CNE_PEDIDO,''))) <> ''
            GROUP BY LTRIM(RTRIM(E.CNE_FILIAL)), LTRIM(RTRIM(E.CNE_PEDIDO)), LTRIM(RTRIM(E.CNE_CONTRA)), LTRIM(RTRIM(E.CNE_NUMMED))
            UNION
            SELECT LTRIM(RTRIM(P.C7_FILIAL)), LTRIM(RTRIM(P.C7_NUM)),
                   LTRIM(RTRIM(P.C7_CONTRA)), LTRIM(RTRIM(P.C7_MEDICAO)),
                   MAX(LEFT(REPLACE(P.C7_EMISSAO,'-',''),8)), 2, ''
            FROM BEQ_LWH.dbo.LWHSC7010 P
            WHERE LTRIM(RTRIM(ISNULL(P.C7_MEDICAO,''))) <> ''
            GROUP BY LTRIM(RTRIM(P.C7_FILIAL)), LTRIM(RTRIM(P.C7_NUM)), LTRIM(RTRIM(P.C7_CONTRA)), LTRIM(RTRIM(P.C7_MEDICAO))
          ) U
          GROUP BY FIL, PED, CONTRA, MED
        ) C
        LEFT JOIN BEQ_LWH.dbo.LWHSD1010 D
               ON D.D1_FILIAL = C.FIL
              AND D.D1_PEDIDO = C.PED
        WHERE D.D1_DOC IS NOT NULL OR C.DT >= '20250101'
        GROUP BY C.FIL, C.CONTRA, C.MED, C.PED,
                 D.D1_DOC, D.D1_SERIE, D.D1_FORNECE, D.D1_LOJA
    """
    inicio = datetime.utcnow().isoformat() + "+00:00"
    df = pd.read_sql(SQL, conn)
    print("   " + str(len(df)) + " linhas (medição x nota)")

    # CNPJ do fornecedor (para ligar as NFS-e, que chegam no NFe Master sem pedido).
    # O cadastro de fornecedores no BEQ_LWH é LWHSA2001 (em alguns lugares aparece LWHSA2010).
    cnpj = {}
    for tab in ("LWHSA2001", "LWHSA2010"):
        try:
            a = pd.read_sql("SELECT LTRIM(RTRIM(A2_COD)) AS cod, LTRIM(RTRIM(A2_LOJA)) AS loja, "
                            "LTRIM(RTRIM(A2_CGC)) AS cgc FROM BEQ_LWH.dbo." + tab, conn)
            cnpj = {(r.cod, r.loja): r.cgc for r in a.itertuples()}
            print("   CNPJ dos fornecedores lido de " + tab + " (" + str(len(cnpj)) + ")")
            break
        except Exception as e:
            print("   (sem " + tab + ": " + str(e).splitlines()[0][:120] + ")")
    df["fornecedor_cnpj"] = [cnpj.get((f, l)) if f else None for f, l in zip(df["fornecedor"], df["loja"])]

    df["emissao_nf"] = df["emissao_nf"].apply(fmt_date)
    # data da medição: o INÍCIO da medição (CND_DTINIC); sem ele, o encerramento (CND_DTFIM, que é o mesmo dia em que
    # o pedido é gerado); só quando a medição vem apenas pelo pedido (SC7) usa a emissão do pedido (C7_EMISSAO).
    df["data_medicao"] = df["data_medicao"].apply(fmt_date)
    df["valor_nf"] = df["valor_nf"].apply(to_float)
    for c in ["nota", "serie", "fornecedor", "loja"]:
        df[c] = df[c].fillna("")
    # chave única da linha (a mesma medição pode ter mais de uma nota no pedido)
    df["chave"] = df["filial"] + "|" + df["pedido"] + "|" + df["nota"] + "|" + df["serie"] + "|" + df["fornecedor"] + "|" + df["loja"]
    dup = df[df.duplicated(subset=["chave"], keep=False)]
    if len(dup):
        print("   aviso: " + str(dup["chave"].nunique()) + " pedido(s)/nota(s) com mais de uma medição (fica a última); ex.: "
              + ", ".join(dup["chave"].unique()[:3]))
    df = df.drop_duplicates(subset=["chave"], keep="last")
    df["atualizado_em"] = inicio
    df = df.where(pd.notnull(df), None)
    registros = [{k: limpar(v) for k, v in r.items()} for r in df.to_dict(orient="records")]
    print("Subindo medicoes_nota...")
    n = upsert_em_lotes("medicoes_nota", registros, on_conflict="chave")
    # apaga o que não existe mais (ex.: nota estornada, pedido trocado)
    sb.table("medicoes_nota").delete().lt("atualizado_em", inicio).execute()
    print("   OK: " + str(n))

def sync_filiais(conn):
    print("\nLendo LWHSYS_COMPANY...")
    df = pd.read_sql(
        "SELECT LTRIM(RTRIM(M0_CODFIL)) AS filial, LTRIM(RTRIM(M0_FILIAL)) AS nome_filial "
        "FROM BEQ_LWH.dbo.LWHSYS_COMPANY WHERE D_E_L_E_T_ <> '*'", conn
    )
    df = df.drop_duplicates(subset=["filial"], keep="last")
    print("   " + str(len(df)) + " filiais")
    registros = df.to_dict(orient="records")
    sb.table("filiais").upsert(registros, on_conflict="filial").execute()
    print("   OK")

def main():
    print("=" * 50)
    print("upload_compras.py  " + datetime.now().strftime("%d/%m/%Y %H:%M:%S"))
    print("=" * 50)
    conn = conectar()
    print("Conectado ao SQL Server!")
    sync_filiais(conn)
    sync_scs(conn)
    sync_pedidos(conn)
    sync_pedidos_grupo(conn)
    # medições: se a tabela ainda não foi criada no Supabase, avisa e segue (não derruba o resto)
    try:
        sync_medicoes(conn)
    except Exception as e:
        print("\n(não consegui atualizar medicoes_nota: " + str(e) + ")")
    conn.close()
    # atualiza as tabelas prontas da tela de Compras, uma por chamada: todas juntas passavam do limite
    # de 60 s por chamada do Supabase e a tela ficava com os dados da rodada anterior
    print("\nAtualizando as tabelas prontas da tela de Compras...")
    falhas = 0
    for mv in ("mv_compras_sc", "mv_compras_ped", "mv_compras_det", "mv_compras_cmp", "mv_compras_precos",
               "mv_compras_sla", "mv_farda_compra", "mv_farda_cons", "mv_farda_cons_cc"):
        t0 = datetime.now()
        try:
            sb.rpc("atualizar_compras_mv", {"p_nome": mv}).execute()
            print("   " + mv + " OK (" + str(round((datetime.now() - t0).total_seconds())) + " s)")
        except Exception as e:
            falhas += 1
            print("   " + mv + " ERRO: " + str(e)[:200])
    if falhas:
        print("(não consegui atualizar " + str(falhas) + " tabela(s) prontas da tela de Compras: veja os erros acima)")
    else:
        print("Tabelas prontas da tela de Compras atualizadas.")
    print("\n" + "=" * 50)
    print("Finalizado!")
    print("=" * 50)

if __name__ == "__main__":
    main()
