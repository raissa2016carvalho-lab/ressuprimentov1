# -*- coding: utf-8 -*-
"""
diag_obs_descontos.py — SÓ LEITURA. Mostra onde fica a observação das SAs dos descontos de EPI, para conferir se o
sync_descontos_epi.py está puxando tudo (hoje ele lê só o CP_YCOMREQ do item da SA).

Salvar em: C:\\painel-protheus\\diag_obs_descontos.py   (na mesma pasta do sync.py: lê dele o acesso ao Protheus)
Rodar:     py diag_obs_descontos.py
Não grava nada em lugar nenhum: só imprime na tela.
"""
import os, re, ast, warnings
import pandas as pd
warnings.filterwarnings("ignore")

SAS = ["038574", "038709", "088917", "MASZP9"]     # SAs com observação cortada em 100 letras ou só no item 01


def cfg():
    arq = os.path.join(os.path.dirname(os.path.abspath(__file__)), "sync.py")
    try:
        txt = open(arq, encoding="utf-8-sig").read()
    except UnicodeDecodeError:
        txt = open(arq, encoding="latin-1").read()
    c = {}
    for nome in ("SERVIDOR", "PORTA", "USUARIO", "SENHA", "BANCO"):
        m = re.search(r"^[ \t]*" + nome + r"[ \t]*=[ \t]*([rRuU]?(?:\"[^\"\n]*\"|'[^'\n]*'|\d+))", txt, re.M)
        if not m:
            raise SystemExit("Não achei " + nome + " no sync.py.")
        c[nome] = str(ast.literal_eval(m.group(1)))
    return c


def main():
    print("Diagnóstico das observações dos descontos (só leitura)", flush=True)
    import pyodbc
    c = cfg()
    print("1/4 Conectando no Protheus...", flush=True)
    con = pyodbc.connect(f"DRIVER={{SQL Server}};SERVER={c['SERVIDOR']},{c['PORTA']};DATABASE={c['BANCO']};"
                         f"UID={c['USUARIO']};PWD={c['SENHA']}")
    print("2/4 Lendo os campos das tabelas...", flush=True)
    for tab in ("LWHSCP001", "LWHZZA010"):
        print(f"\n=== {tab}: colunas de texto que podem ter observação ===")
        cols = pd.read_sql("SELECT COLUMN_NAME c, DATA_TYPE t, CHARACTER_MAXIMUM_LENGTH n FROM INFORMATION_SCHEMA.COLUMNS "
                           "WHERE TABLE_NAME = ?", con, params=[tab])
        sel = cols[cols["c"].str.contains(r"OBS|COM|MEMO|HIST|JUST|MOTIV|YCOM|TXT|DESC", case=False, regex=True)
                   | cols["t"].isin(["text", "ntext", "image", "varbinary", "varchar(max)"])]
        for r in sel.itertuples():
            print(f"   {r.c:<14} {r.t:<10} {r.n}")

    print("\n3/4 Lendo as SAs de exemplo...", flush=True)
    print("\n=== SAs de exemplo: todo campo de texto preenchido com mais de 15 letras ===")
    cols = pd.read_sql("SELECT COLUMN_NAME c, DATA_TYPE t FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME = 'LWHSCP001'", con)
    txtcols = [r.c for r in cols.itertuples() if r.t in ("char", "varchar", "nchar", "nvarchar")]
    lista = ",".join("'" + s + "'" for s in SAS)
    df = pd.read_sql(f"SELECT {', '.join(txtcols)} FROM BEQ_LWH.dbo.LWHSCP001 WHERE CP_NUM IN ({lista}) "
                     f"AND D_E_L_E_T_ = ' ' ORDER BY CP_NUM, CP_ITEM", con)
    for _, r in df.iterrows():
        print(f"\n-- SA {str(r['CP_NUM']).strip()} item {str(r['CP_ITEM']).strip()}")
        for c_ in txtcols:
            v = str(r[c_] or "").strip()
            if len(v) > 15:
                print(f"   {c_:<14} ({len(v)}) {v}")

    # campos memo do Protheus: o texto longo fica na SYP (YP_CHAVE = código guardado num campo da SCP)
    print("\n4/4 Conferindo a tabela de textos longos (SYP)...", flush=True)
    try:
        n = len(pd.read_sql("SELECT TOP 1 YP_CHAVE FROM BEQ_LWH.dbo.LWHSYP010", con))
        print(f"\n(SYP — textos memo — existe{'' if n else ', mas está vazia'})")
    except Exception:
        print("\n(sem tabela LWHSYP010)")
    con.close()
    print("\nPronto. Copie tudo daqui e cole na conversa.")


if __name__ == "__main__":
    main()
    input("Pressione Enter para fechar...")
