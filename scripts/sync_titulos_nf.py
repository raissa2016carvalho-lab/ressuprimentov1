# -*- coding: utf-8 -*-
"""
sync_titulos_nf.py — títulos do contas a pagar (LWHSE2010) das notas de entrada, para a tela de Notas
(Matriz → top 30 → pop-up do fornecedor: coluna "Baixa do título").

Salvar em: C:\\painel-protheus\\sync_titulos_nf.py   (na mesma pasta do sync.py: lê dele o acesso ao Protheus e ao banco)
Rodar:     py sync_titulos_nf.py
           py sync_titulos_nf.py --desde 20250101    → recarrega a partir dessa data

Sobe para a tabela titulos_nf 1 linha por nota (todas as parcelas somadas):
  só títulos que vieram de nota de entrada (E2_ORIGEM = MATA100), sem os de imposto;
  baixa         = data da última baixa, só quando todas as parcelas estão baixadas (saldo 0);
  baixa_parcial = última baixa quando ainda falta parcela;
  se o título foi agrupado numa fatura (E2_FATURA), vale a baixa/saldo da fatura.
Dentro do período lido, nota cujo título sumiu do Protheus sai da tabela.
Precisa: pip install pyodbc pandas supabase
"""
import os, re, sys, ast, datetime, warnings
import pandas as pd
warnings.filterwarnings("ignore", message=".*SQLAlchemy.*")

DESDE = "20250101"            # títulos emitidos a partir desta data (AAAAMMDD)
TIPOS_IMPOSTO = {"TX", "TXA", "ISS", "INS", "IR-", "PI-", "CF-", "CS-", "AB-", "FU-", "IN-", "IS-"}
LOTE = 1000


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


CFG = _config_do_sync_py()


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
        return float(v) if s(v) != "" else 0.0
    except (TypeError, ValueError):
        return 0.0


def data(v):
    t = re.sub(r"\D", "", s(v))[:8]
    return f"{t[:4]}-{t[4:6]}-{t[6:]}" if len(t) == 8 and t[:2] in ("19", "20") else None


def nz(v):
    return s(v).lstrip("0") or ("0" if s(v) else "")


def ler(conn, desde):
    cols = {str(c).strip().upper() for c in pd.read_sql(
        "SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME = 'LWHSE2010'", conn)["COLUMN_NAME"]}
    quero = ["E2_FILIAL", "E2_FILORIG", "E2_PREFIXO", "E2_NUM", "E2_PARCELA", "E2_TIPO", "E2_FORNECE", "E2_LOJA",
             "E2_EMISSAO", "E2_VENCREA", "E2_BAIXA", "E2_VALOR", "E2_SALDO", "E2_ORIGEM", "E2_FATURA", "E2_FATPREF"]
    sel = [c for c in quero if c in cols]
    filtro_del = " AND ISNULL(D_E_L_E_T_,'') <> '*'" if "D_E_L_E_T_" in cols else ""
    df = pd.read_sql(f"SELECT {', '.join(sel)} FROM BEQ_LWH.dbo.LWHSE2010 WHERE E2_EMISSAO >= '{desde}'{filtro_del}", conn)
    for c in quero:
        if c not in df.columns:
            df[c] = None
    print(f"   SE2: {len(df)} títulos desde {desde}", flush=True)
    return df


def ler_cnpjs(conn):
    """(código, loja) → CNPJ só com dígitos, do cadastro de fornecedores (SA2)"""
    for tab in ("LWHSA2001", "LWHSA2010"):
        try:
            a = pd.read_sql("SELECT LTRIM(RTRIM(A2_COD)) AS cod, LTRIM(RTRIM(A2_LOJA)) AS loja, LTRIM(RTRIM(A2_CGC)) AS cgc "
                            "FROM BEQ_LWH.dbo." + tab, conn)
            print(f"   fornecedores: {len(a)} ({tab})", flush=True)
            por_loja, por_cod = {}, {}
            for r in a.itertuples():
                c = re.sub(r"\D", "", s(r.cgc))
                if c:
                    por_loja[(s(r.cod), s(r.loja))] = c
                    por_cod.setdefault(s(r.cod), c)
            return por_loja, por_cod
        except Exception as e:
            print(f"   (sem {tab}: {str(e).splitlines()[0][:120]})", flush=True)
    return {}, {}


def main():
    desde = DESDE
    if "--desde" in sys.argv:
        desde = re.sub(r"\D", "", sys.argv[sys.argv.index("--desde") + 1])[:8]
    inicio = datetime.datetime.now().astimezone().isoformat()
    print(f"\n🔄 Títulos das notas — {datetime.datetime.now():%d/%m/%Y %H:%M}", flush=True)
    conn = conectar()
    df = ler(conn, desde)
    cnpj_loja, cnpj_cod = ler_cnpjs(conn)
    conn.close()

    # faturas (FINA290): baixa e saldo de cada uma, para os títulos que ela agrupou
    faturas = {}
    for r in df.itertuples(index=False):
        if s(r.E2_TIPO).upper() in TIPOS_IMPOSTO:
            continue
        k = (s(r.E2_FILIAL), s(r.E2_PREFIXO), nz(r.E2_NUM), s(r.E2_FORNECE))
        f = faturas.setdefault(k, {"saldo": 0.0, "baixas": []})
        f["saldo"] += num(r.E2_SALDO)
        if data(r.E2_BAIXA):
            f["baixas"].append(data(r.E2_BAIXA))

    notas = {}
    for r in df.itertuples(index=False):
        if s(r.E2_ORIGEM).upper() != "MATA100" or s(r.E2_TIPO).upper() in TIPOS_IMPOSTO:
            continue
        fil = s(r.E2_FILORIG) or s(r.E2_FILIAL)
        doc, forn, loja, pref = nz(r.E2_NUM), s(r.E2_FORNECE), s(r.E2_LOJA), s(r.E2_PREFIXO)
        if not doc or not forn:
            continue
        saldo, baixa, fat = num(r.E2_SALDO), data(r.E2_BAIXA), ""
        if s(r.E2_FATURA):          # agrupado numa fatura: o pagamento de verdade é o da fatura
            fk = (s(r.E2_FILIAL), s(r.E2_FATPREF) or "FAT", nz(r.E2_FATURA), forn)
            f = faturas.get(fk)
            fat = (s(r.E2_FATPREF) + " " + nz(r.E2_FATURA)).strip()
            if f:
                saldo = f["saldo"]
                baixa = max(f["baixas"]) if f["baixas"] and saldo <= 0.009 else None
            else:
                saldo, baixa = 1.0, None   # fatura fora do período lido: não dá para afirmar a baixa
        k = "|".join([fil, pref, doc, forn, loja])
        n = notas.setdefault(k, dict(id=k, filial=fil, prefixo=pref or None, doc=doc, fornecedor=forn, loja=loja or None,
                                     cnpj=cnpj_loja.get((forn, loja)) or cnpj_cod.get(forn),
                                     emissao=data(r.E2_EMISSAO), parcelas=0, valor=0.0, saldo=0.0,
                                     _baixas=[], _venc_aberto=[], _venc=[], fatura=None))
        n["parcelas"] += 1
        n["valor"] += num(r.E2_VALOR)
        n["saldo"] += saldo
        if baixa:
            n["_baixas"].append(baixa)
        v = data(r.E2_VENCREA)
        if v:
            n["_venc"].append(v)
            if saldo > 0.009:
                n["_venc_aberto"].append(v)
        if fat:
            n["fatura"] = fat

    regs = []
    for n in notas.values():
        ult = max(n.pop("_baixas")) if n["_baixas"] else None
        va, vt = n.pop("_venc_aberto"), n.pop("_venc")
        quitada = n["saldo"] <= 0.009
        n.update(baixa=ult if quitada else None, baixa_parcial=None if quitada else ult,
                 vencto=min(va) if va else (max(vt) if vt else None),
                 valor=round(n["valor"], 2), saldo=round(n["saldo"], 2), atualizado_em=inicio)
        regs.append(n)
    print(f"   {len(regs)} notas com título ({sum(1 for n in regs if n['baixa'])} baixadas)", flush=True)

    from supabase import create_client
    sb = create_client(CFG["RESSUP_URL"], CFG["RESSUP_KEY"])
    for i in range(0, len(regs), LOTE):
        sb.table("titulos_nf").upsert(regs[i:i + LOTE], on_conflict="id").execute()
    # dentro do período lido: o que não veio desta vez (título excluído no Protheus) sai da tabela
    sb.table("titulos_nf").delete().lt("atualizado_em", inicio).gte("emissao", data(desde)).execute()
    try:
        sb.table("sync_log").upsert({"chave": "titulos_nf", "atualizado_em": inicio}, on_conflict="chave").execute()
    except Exception:
        pass
    print(f"✅ titulos_nf: {len(regs)} notas gravadas", flush=True)


if __name__ == "__main__":
    main()
