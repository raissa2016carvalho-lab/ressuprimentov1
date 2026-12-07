# -*- coding: utf-8 -*-
"""
sync_hospedagem.py — dados do Protheus para o painel de Hospedagem e Passagem (hospedagem.html).

Salvar em: C:\\painel-protheus\\sync_hospedagem.py   (na mesma pasta do sync.py: lê dele o acesso ao Protheus e ao banco)
Rodar:     py sync_hospedagem.py
           py sync_hospedagem.py --desde 20250101    → recarrega a partir dessa data

O que sobe:
  hosp_pedidos  ← pedidos de compra (LWHSC7010) dos produtos de hospedagem/passagem (lista PRODUTOS abaixo),
                  com CC / condição / aprovação / status (PEDIDOS_SCS), nota lançada (LWHSD1010, pelo D1_PEDIDO)
                  e nome/CNPJ do fornecedor (LWHSA2001).
  hosp_titulos  ← títulos do contas a pagar (LWHSE2010):
                    PC          → histórico "PC: 274685" de um pedido acima (também fatura do cartão em outra filial)
                    PA          → pagamento antecipado (título PA com o número do pedido)
                    NF          → título da nota lançada para um pedido acima (mesma filial, fornecedor e número)
                    SOLICITACAO → solicitação de pagamento: título que não veio de nota (E2_ORIGEM ≠ MATA100) nem é
                                  fatura que agrupa outros títulos (FINA290: contaria em dobro), de um
                                  fornecedor de hospedagem/passagem, ou com HOTEL/HOSPED/POUSADA/PASSAG/GLPI no
                                  histórico, ou com natureza da lista NATUREZAS, ou já marcado no painel.
Nada é apagado fora do período lido; dentro dele, o que sumiu do Protheus sai do painel.
Precisa: pip install pyodbc pandas supabase
"""
import re, sys, datetime, warnings
import pandas as pd
warnings.filterwarnings("ignore", message=".*SQLAlchemy.*")

PRODUTOS = {
    "700000010": "HOSPEDAGEM",
    "700000140": "PASSAGEM RODOVIÁRIA",
    "700000139": "PASSAGEM AÉREA",
}
DESDE = "20260101"                       # pedidos/títulos emitidos a partir desta data (AAAAMMDD)
NATUREZAS = []                           # naturezas (E2_NATUREZ) que são sempre hospedagem/passagem, ex.: ["10300038"]
PALAVRAS = r"HOSPED|HOTEL|POUSADA|PASSAG|GLPI|ESTADIA|\bDI[AÁ]RIAS?\b"     # \b: "SUBSIDIÁRIA" não conta
TIPOS_IMPOSTO = {"TX", "TXA", "ISS", "INS", "IR-", "PI-", "CF-", "CS-", "AB-", "FU-", "IN-", "IS-"}
LOTE = 500


def _config_do_sync_py():
    import os, ast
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


CFG = _config_do_sync_py()


def conectar():
    import pyodbc
    return pyodbc.connect(f"DRIVER={{SQL Server}};SERVER={CFG['SERVIDOR']},{CFG['PORTA']};DATABASE={CFG['BANCO']};"
                          f"UID={CFG['USUARIO']};PWD={CFG['SENHA']}")


# ── ajudantes ────────────────────────────────────────────────────────────────────────────────────────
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
    """960 / '960' / '1.234,56' / '1234.56' → float"""
    t = s(v)
    if not t:
        return None
    if isinstance(v, (int, float)):
        return float(v)
    if "," in t:
        t = t.replace(".", "").replace(",", ".")
    try:
        return float(t)
    except ValueError:
        return None


def data(v):
    """'20260924' / '2026-09-24' / datetime → '2026-09-24'"""
    if v is None or s(v) == "":
        return None
    if isinstance(v, (datetime.date, datetime.datetime, pd.Timestamp)):
        return v.strftime("%Y-%m-%d")
    t = re.sub(r"\D", "", s(v))[:8]
    if len(t) == 8 and t[:2] in ("19", "20"):
        return f"{t[:4]}-{t[4:6]}-{t[6:]}"
    m = re.match(r"(\d{2})/(\d{2})/(\d{4})", s(v))
    return f"{m.group(3)}-{m.group(2)}-{m.group(1)}" if m else None


def nz(v):
    """tira zeros à esquerda (para comparar números de pedido/nota)"""
    return s(v).lstrip("0") or ("0" if s(v) else "")


def colunas(conn, tabela):
    df = pd.read_sql("SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME = ?", conn, params=[tabela])
    return {str(c).strip().upper() for c in df["COLUMN_NAME"]}


def em_lotes(lista, n=400):
    lista = list(lista)
    for i in range(0, len(lista), n):
        yield lista[i:i + n]


def sql_in(vals):
    return ",".join("'" + str(v).replace("'", "''") + "'" for v in vals)


# ── pedidos ──────────────────────────────────────────────────────────────────────────────────────────
def ler_pedidos(conn, desde):
    cols = colunas(conn, "LWHSC7010")
    quero = ["C7_FILIAL", "C7_NUM", "C7_ITEM", "C7_EMISSAO", "C7_PRODUTO", "C7_DESCRI", "C7_QUANT", "C7_TOTAL",
             "C7_FORNECE", "C7_LOJA", "C7_CC", "C7_COND", "C7_OBS", "C7_CONAPRO", "C7_ENCER", "C7_QUJE",
             "C7_RESIDUO", "STATUS_DESC"]
    sel = [c for c in quero if c in cols]
    filtro_del = " AND ISNULL(D_E_L_E_T_,'') <> '*'" if "D_E_L_E_T_" in cols else ""
    sql = (f"SELECT {', '.join(sel)} FROM BEQ_LWH.dbo.LWHSC7010 "
           f"WHERE LTRIM(RTRIM(C7_PRODUTO)) IN ({sql_in(PRODUTOS)}) AND C7_EMISSAO >= '{desde}'{filtro_del}")
    df = pd.read_sql(sql, conn)
    print(f"   SC7: {len(df)} itens de hospedagem/passagem desde {desde}")
    return df


def ler_pedidos_scs(conn, nums):
    """CC, condição, aprovação e status do pedido (view do Power BI)."""
    out = {}
    for lote in em_lotes(nums):
        df = pd.read_sql(
            "SELECT LTRIM(RTRIM(C7_FILIAL)) AS fil, LTRIM(RTRIM(NUM_PEDIDO)) AS num, MAX(C7_CC) AS cc, "
            "MAX(COND_PAG) AS cond, MAX(APROVACAO_PEDIDO) AS aprov, MAX(STATUS_PEDIDO) AS status, "
            "MAX(NOME_FORNECEDOR) AS fornecedor "
            f"FROM BEQ_LWH.dbo.PEDIDOS_SCS WHERE LTRIM(RTRIM(NUM_PEDIDO)) IN ({sql_in(lote)}) "
            "GROUP BY LTRIM(RTRIM(C7_FILIAL)), LTRIM(RTRIM(NUM_PEDIDO))", conn)
        for r in df.itertuples():
            out[(s(r.fil), nz(r.num))] = r
    return out


def ler_notas(conn, nums):
    """nota lançada para o pedido (LWHSD1010, pelo D1_PEDIDO)."""
    cols = colunas(conn, "LWHSD1010")
    filtro_del = " AND ISNULL(D_E_L_E_T_,'') <> '*'" if "D_E_L_E_T_" in cols else ""
    col_cc = "MAX(LTRIM(RTRIM(D1_CC)))" if "D1_CC" in cols else "MAX('')"
    out = {}
    for lote in em_lotes(nums):
        df = pd.read_sql(
            f"SELECT {col_cc} AS cc, "
            "LTRIM(RTRIM(D1_FILIAL)) AS fil, LTRIM(RTRIM(D1_PEDIDO)) AS ped, LTRIM(RTRIM(D1_DOC)) AS doc, "
            "LTRIM(RTRIM(D1_SERIE)) AS serie, LTRIM(RTRIM(D1_FORNECE)) AS forn, MAX(D1_DTDIGIT) AS dtdigit, "
            "SUM(TRY_CAST(REPLACE(CAST(D1_TOTAL AS VARCHAR(40)),',','.') AS DECIMAL(18,2))) AS total "
            f"FROM BEQ_LWH.dbo.LWHSD1010 WHERE LTRIM(RTRIM(D1_PEDIDO)) IN ({sql_in(lote)}){filtro_del} "
            "GROUP BY LTRIM(RTRIM(D1_FILIAL)), LTRIM(RTRIM(D1_PEDIDO)), LTRIM(RTRIM(D1_DOC)), "
            "LTRIM(RTRIM(D1_SERIE)), LTRIM(RTRIM(D1_FORNECE))", conn)
        for r in df.itertuples():
            k = (s(r.fil), nz(r.ped))
            o = out.setdefault(k, dict(notas={}, cc=""))
            o["notas"][(s(r.doc), s(r.serie))] = dict(doc=s(r.doc), serie=s(r.serie), forn=s(r.forn),
                                                      dtdigit=r.dtdigit, total=num(r.total) or 0)
            o["cc"] = o["cc"] or s(r.cc)
    for k, o in out.items():          # todas as notas do pedido: a mais recente primeiro, valores somados
        ns = sorted(o["notas"].values(), key=lambda n: s(n["dtdigit"]), reverse=True)
        o.update(doc=" / ".join(nz(n["doc"]) for n in ns), serie=" / ".join(sorted({n["serie"] for n in ns if n["serie"]})),
                 forn=ns[0]["forn"], dtdigit=ns[0]["dtdigit"], total=round(sum(n["total"] for n in ns), 2),
                 docs={nz(n["doc"]) for n in ns})
    return out


def ler_fornecedores(conn):
    for tab in ("LWHSA2001", "LWHSA2010"):
        try:
            a = pd.read_sql("SELECT LTRIM(RTRIM(A2_COD)) AS cod, LTRIM(RTRIM(A2_LOJA)) AS loja, "
                            "LTRIM(RTRIM(A2_NOME)) AS nome, LTRIM(RTRIM(A2_CGC)) AS cgc FROM BEQ_LWH.dbo." + tab, conn)
            print(f"   fornecedores: {len(a)} ({tab})")
            por_loja = {(r.cod, r.loja): (r.nome, r.cgc) for r in a.itertuples()}
            por_cod = {}
            for r in a.itertuples():
                por_cod.setdefault(r.cod, (r.nome, r.cgc))
            return por_loja, por_cod
        except Exception as e:
            print(f"   (sem {tab}: {str(e).splitlines()[0][:120]})")
    return {}, {}


def cnpj_fmt(c):
    d = re.sub(r"\D", "", s(c))
    if len(d) == 14:
        return f"{d[:2]}.{d[2:5]}.{d[5:8]}/{d[8:12]}-{d[12:]}"
    if len(d) == 11:
        return f"{d[:3]}.{d[3:6]}.{d[6:9]}-{d[9:]}"
    return s(c) or None


# ── contas a pagar ───────────────────────────────────────────────────────────────────────────────────
def ler_titulos(conn, desde):
    cols = colunas(conn, "LWHSE2010")
    quero = ["E2_FILIAL", "E2_PREFIXO", "E2_NUM", "E2_PARCELA", "E2_TIPO", "E2_FORNECE", "E2_LOJA", "E2_NOMFOR",
             "E2_EMISSAO", "E2_VENCTO", "E2_VENCREA", "E2_BAIXA", "E2_VALOR", "E2_SALDO", "E2_VALLIQ",
             "E2_DESCONT", "E2_JUROS", "E2_MULTA", "E2_HIST", "E2_NATUREZ", "E2_ORIGEM", "E2_CCUSTO", "E2_CCD",
             "E2_FORMPAG", "E2_PORTADO", "E2_NUMBOR", "E2_FILORIG"]
    sel = [c for c in quero if c in cols]
    filtro_del = " AND ISNULL(D_E_L_E_T_,'') <> '*'" if "D_E_L_E_T_" in cols else ""
    # um pouco antes do DESDE: a nota pode ter sido emitida antes do pedido entrar no período
    antes = (datetime.datetime.strptime(desde, "%Y%m%d") - datetime.timedelta(days=60)).strftime("%Y%m%d")
    df = pd.read_sql(f"SELECT {', '.join(sel)} FROM BEQ_LWH.dbo.LWHSE2010 WHERE E2_EMISSAO >= '{antes}'{filtro_del}", conn)
    for c in quero:
        if c not in df.columns:
            df[c] = None
    print(f"   SE2: {len(df)} títulos desde {antes}")
    return df


RE_PC = re.compile(r"\bP\.?\s*C\.?\s*[:\-nº°#]*\s*0*(\d{2,9})", re.I)


def main():
    desde = DESDE
    if "--desde" in sys.argv:
        desde = re.sub(r"\D", "", sys.argv[sys.argv.index("--desde") + 1])[:8]
    inicio = datetime.datetime.now().astimezone().isoformat()
    print(f"\n🔄 Hospedagem e passagem — {datetime.datetime.now():%d/%m/%Y %H:%M}")
    from supabase import create_client
    sb = create_client(CFG["RESSUP_URL"], CFG["RESSUP_KEY"])
    conn = conectar()

    ped = ler_pedidos(conn, desde)
    nums = sorted({s(n) for n in ped["C7_NUM"]})
    scs = ler_pedidos_scs(conn, nums)
    notas = ler_notas(conn, nums)
    forn_loja, forn_cod = ler_fornecedores(conn)

    def fornecedor(cod, loja):
        return forn_loja.get((cod, loja)) or forn_cod.get(cod) or (None, None)

    pedidos, chaves_ped, fornecedores_hosp = [], {}, set()
    for r in ped.to_dict(orient="records"):
        fil, n, item = s(r.get("C7_FILIAL")), s(r.get("C7_NUM")), s(r.get("C7_ITEM"))
        k = (fil, nz(n))
        p = scs.get(k)
        nf = notas.get(k) or {}
        cod, loja = s(r.get("C7_FORNECE")), s(r.get("C7_LOJA"))
        nome, cgc = fornecedor(cod, loja)
        fornecedores_hosp.add(cod)
        chaves_ped[k] = dict(forn=cod, docs=nf.get("docs") or set())
        pedidos.append(dict(
            filial=fil, num=n, item=item, emissao=data(r.get("C7_EMISSAO")),
            produto=s(r.get("C7_PRODUTO")), tipo=PRODUTOS.get(s(r.get("C7_PRODUTO")), "OUTRO"),
            descricao=s(r.get("C7_DESCRI")) or None, quant=num(r.get("C7_QUANT")), total=num(r.get("C7_TOTAL")),
            fornecedor_cod=cod or None, fornecedor_loja=loja or None,
            fornecedor_nome=nome or (s(p.fornecedor) if p is not None else None) or None,
            fornecedor_cnpj=cnpj_fmt(cgc),
            cc=(s(r.get("C7_CC")) or (s(p.cc) if p is not None else "") or nf.get("cc") or "") or None,
            cond_pag=(s(p.cond) if p is not None else s(r.get("C7_COND"))) or None,
            conapro=s(r.get("C7_CONAPRO")) or None, status_desc=s(r.get("STATUS_DESC")) or None,
            status_pedido=(s(p.status) if p is not None else "") or None,
            encer=s(r.get("C7_ENCER")) or (("R" if s(r.get("C7_RESIDUO")) else "") or None),
            quje=num(r.get("C7_QUJE")), obs=s(r.get("C7_OBS")) or None,
            aprovacao=data(p.aprov) if p is not None else None,
            nf_doc=nf.get("doc") or None, nf_serie=nf.get("serie") or None,
            nf_dtdigit=data(nf.get("dtdigit")), nf_valor=nf.get("total"),
            atualizado_em=inicio))
    print(f"   {len(pedidos)} itens de pedido / {len(chaves_ped)} pedidos / {len(fornecedores_hosp)} fornecedores")

    # solicitações já marcadas no painel (T|filial|número) entram mesmo sem palavra-chave
    marcados = set()
    try:
        for a in sb.table("hosp_ajuste").select("chave").like("chave", "T|%").execute().data or []:
            _, f, n = (a["chave"].split("|") + ["", ""])[:3]
            marcados.add((f, n.lstrip("0") or "0"))
    except Exception as e:
        print(f"   (não li hosp_ajuste: {e})")

    tit = ler_titulos(conn, desde)
    conn.close()
    re_pal = re.compile(PALAVRAS, re.I)
    por_num = {}                                    # número do pedido → filiais que têm esse número
    for (pf, pn) in chaves_ped:
        por_num.setdefault(pn, []).append(pf)
    por_nota = {}                                   # (filial, fornecedor, nota) → pedido
    for (pf, pn), info in chaves_ped.items():
        for doc in info["docs"]:
            por_nota.setdefault((pf, info["forn"], doc), (pf, pn))
    titulos, naturezas = {}, {}
    for r in tit.to_dict(orient="records"):
        tipo = s(r["E2_TIPO"]).upper()
        if tipo in TIPOS_IMPOSTO:
            continue
        fil, numt, cod = s(r["E2_FILIAL"]), s(r["E2_NUM"]), s(r["E2_FORNECE"])
        filorig = s(r["E2_FILORIG"]) or fil
        hist = s(r["E2_HIST"])
        vinc, pc_fil, pc_num = None, None, None
        m = RE_PC.search(hist)
        if m:
            n_pc = m.group(1).lstrip("0")
            # o número do pedido se repete entre filiais: só liga se o fornecedor é o do pedido, ou se é
            # fatura de cartão / reembolso (prefixo FAT), que vem em nome de quem pagou
            cartao = s(r["E2_PREFIXO"]).upper() == "FAT"
            ok = lambda f: (f, n_pc) in chaves_ped and (cartao or chaves_ped[(f, n_pc)]["forn"] == cod)
            for f in (filorig, fil):
                if ok(f):
                    vinc, pc_fil, pc_num = "PC", f, n_pc
                    break
            if not vinc:                                          # fatura do cartão na matriz, pedido de outra filial
                outras = [f for f in por_num.get(n_pc, []) if ok(f)]
                if len(outras) == 1:
                    vinc, pc_fil, pc_num = "PC", outras[0], n_pc
        if not vinc and tipo == "PA":                              # pagamento antecipado: número do título = número do pedido
            for f in (filorig, fil):
                info = chaves_ped.get((f, nz(numt)))
                if info and info["forn"] == cod:
                    vinc, pc_fil, pc_num = "PA", f, nz(numt)
                    break
        if not vinc:
            for f in (filorig, fil):
                achou = por_nota.get((f, cod, nz(numt)))
                if achou:
                    vinc, pc_fil, pc_num = "NF", achou[0], achou[1]
                    break
        if not vinc and data(r["E2_EMISSAO"]) and data(r["E2_EMISSAO"]) >= data(desde):
            origem = s(r["E2_ORIGEM"]).upper()
            if (fil, nz(numt)) in marcados or (filorig, nz(numt)) in marcados:
                vinc = "SOLICITACAO"
            elif origem != "MATA100" and not origem.startswith("FINA290") and (cod in fornecedores_hosp or re_pal.search(hist)
                                          or s(r["E2_NATUREZ"]) in NATUREZAS):
                vinc = "SOLICITACAO"
        if not vinc:
            continue
        if vinc == "SOLICITACAO":
            naturezas[s(r["E2_NATUREZ"])] = naturezas.get(s(r["E2_NATUREZ"]), 0) + 1
        nome, cgc = fornecedor(cod, s(r["E2_LOJA"]))
        reg = dict(filial=fil, prefixo=s(r["E2_PREFIXO"]), num=numt, parcela=s(r["E2_PARCELA"]), tipo=tipo,
                   fornecedor_cod=cod, loja=s(r["E2_LOJA"]),
                   fornecedor_nome=s(r["E2_NOMFOR"]) or nome or None, fornecedor_cnpj=cnpj_fmt(cgc),
                   emissao=data(r["E2_EMISSAO"]), vencto=data(r["E2_VENCTO"]), vencrea=data(r["E2_VENCREA"]),
                   baixa=data(r["E2_BAIXA"]), valor=num(r["E2_VALOR"]), saldo=num(r["E2_SALDO"]),
                   valliq=num(r["E2_VALLIQ"]), descont=num(r["E2_DESCONT"]), juros=num(r["E2_JUROS"]),
                   multa=num(r["E2_MULTA"]), hist=hist or None, natureza=s(r["E2_NATUREZ"]) or None,
                   origem=s(r["E2_ORIGEM"]) or None, cc=s(r["E2_CCUSTO"]) or s(r["E2_CCD"]) or None,
                   formpag=s(r["E2_FORMPAG"]) or None, portado=s(r["E2_PORTADO"]) or None,
                   numbor=s(r["E2_NUMBOR"]) or None, filorig=filorig or None,
                   pc_num=pc_num, pc_filial=pc_fil, vinculo=vinc, atualizado_em=inicio)
        titulos[(reg["filial"], reg["prefixo"], reg["num"], reg["parcela"], reg["tipo"], reg["fornecedor_cod"],
                 reg["loja"])] = reg
    titulos = list(titulos.values())
    cont = {}
    for t in titulos:
        cont[t["vinculo"]] = cont.get(t["vinculo"], 0) + 1
    print(f"   {len(titulos)} títulos: " + ", ".join(f"{k} {v}" for k, v in sorted(cont.items())))
    if naturezas:
        print("   naturezas das solicitações: " + ", ".join(f"{k or '(vazia)'}: {v}" for k, v in
                                                       sorted(naturezas.items(), key=lambda x: -x[1])[:15]))

    for i in range(0, len(pedidos), LOTE):
        sb.table("hosp_pedidos").upsert(pedidos[i:i + LOTE], on_conflict="filial,num,item").execute()
    for i in range(0, len(titulos), LOTE):
        sb.table("hosp_titulos").upsert(titulos[i:i + LOTE],
                                        on_conflict="filial,prefixo,num,parcela,tipo,fornecedor_cod,loja").execute()
    # o que estava no período e não veio mais (pedido excluído, título estornado) sai do painel
    d = data(desde)
    sb.table("hosp_pedidos").delete().lt("atualizado_em", inicio).gte("emissao", d).execute()
    lido = (datetime.datetime.strptime(desde, "%Y%m%d") - datetime.timedelta(days=60)).strftime("%Y-%m-%d")
    sb.table("hosp_titulos").delete().lt("atualizado_em", inicio).gte("emissao", lido).execute()
    try:
        sb.table("sync_log").upsert({"chave": "hospedagem", "atualizado_em": inicio}, on_conflict="chave").execute()
    except Exception:
        pass
    print(f"✅ hospedagem: {len(pedidos)} itens de pedido e {len(titulos)} títulos")


if __name__ == "__main__":
    main()
