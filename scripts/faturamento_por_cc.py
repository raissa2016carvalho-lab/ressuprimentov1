# -*- coding: utf-8 -*-
"""
faturamento_por_cc.py — junta as planilhas de faturamento da pasta do Power BI e gera uma matriz
Centro de custo (linhas) x Ano-mês (colunas) com o valor faturado.

Salvar em: C:\\painel-protheus\\faturamento_por_cc.py
Rodar:     cd /d C:\\painel-protheus && py faturamento_por_cc.py
Outra pasta: py faturamento_por_cc.py "U:\\outra\\pasta"

O que faz:
  - Lê todos os .xlsx da pasta (menos os que têm "Copia" no nome e os arquivos temporários "~$").
  - Aceita arquivo que é CSV com extensão .xlsx (ex.: 12 Faturamento_07a112026.xlsx), valores como
    "R$ 1.031,82" ou 21282,58 e datas como 01/07/2026, data do Excel (46225) ou data normal.
  - Acha a linha de cabeçalho sozinho (a que tem "Centro de custo") e as colunas pelo nome.
  - Tira as notas repetidas em mais de um arquivo:
      1) mesma série + nº docto + data + valor + centro de custo em arquivos diferentes → fica a do 1º arquivo;
      2) nota sem nº docto (ex.: planilha de usina) com mesma data + centro de custo + valor de uma nota
         que tem nº docto → fica a que tem nº.
  - Gera Faturamento_por_CC.xlsx (na pasta deste script) com as abas:
      Matriz      centro de custo x ano-mês, com totais
      Base        todas as notas usadas, com o arquivo de origem
      Repetidas   as notas que foram tiradas por estarem repetidas
      Arquivos    resumo por arquivo (linhas, período, soma)
"""

import os
import re
import sys
import glob
import datetime
import unicodedata

try:
    import pandas as pd
    import openpyxl  # noqa: F401  (o pandas usa para ler e gravar .xlsx)
except Exception as e:
    print("Falta biblioteca do Python: " + str(e))
    print("Instale com:  py -m pip install pandas openpyxl")
    input("Pressione Enter para fechar...")
    sys.exit(1)

PASTA_PADRAO = r"U:\03 Power BI\09 Custos 2024\12 Atualizações\09. Faturamento"
SAIDA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "Faturamento_por_CC.xlsx")
BASE_EXCEL = datetime.date(1899, 12, 30)


def norm(s):
    s = unicodedata.normalize("NFKD", str(s or "")).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", " ", s).strip()


# nome da coluna no arquivo (normalizado) -> nome usado aqui
COLUNAS = {
    "serie": "serie", "gerencia": "gerencia", "descricao": "descricao",
    "num docto": "doc", "numero docto": "doc", "num documento": "doc", "documento": "doc",
    "nf eletr": "nf_eletr", "total": "total", "valor": "total", "valor total": "total",
    "dt emissao": "emissao", "data emissao": "emissao", "emissao": "emissao",
    "centro de custo": "cc", "c custo": "cc", "cc": "cc",
}


def valor(v):
    if v is None or (isinstance(v, float) and v != v):
        return None
    if isinstance(v, (int, float)):
        return float(v)
    s = str(v).replace("R$", "").replace("\xa0", "").replace(" ", "").strip()
    if not s:
        return None
    if "," in s:
        s = s.replace(".", "").replace(",", ".")
    try:
        return float(s)
    except ValueError:
        return None


def data(v):
    if v is None or (isinstance(v, float) and v != v) or v == "":
        return None
    if isinstance(v, pd.Timestamp):
        return v.date()
    if isinstance(v, datetime.datetime):
        return v.date()
    if isinstance(v, datetime.date):
        return v
    if isinstance(v, (int, float)):
        return BASE_EXCEL + datetime.timedelta(days=int(v))
    s = str(v).strip()
    m = re.match(r"(\d{1,2})/(\d{1,2})/(\d{4})", s)
    if m:
        return datetime.date(int(m.group(3)), int(m.group(2)), int(m.group(1)))
    m = re.match(r"(\d{4})-(\d{2})-(\d{2})", s)
    if m:
        return datetime.date(int(m.group(1)), int(m.group(2)), int(m.group(3)))
    if re.fullmatch(r"\d{8}", s):
        return datetime.date(int(s[:4]), int(s[4:6]), int(s[6:]))
    if re.fullmatch(r"\d+(\.0+)?", s):
        return BASE_EXCEL + datetime.timedelta(days=int(float(s)))
    return None


def texto(v):
    if v is None or (isinstance(v, float) and v != v):
        return ""
    if isinstance(v, float) and v.is_integer():
        v = int(v)
    return str(v).replace("\xa0", " ").strip()


def tabelas_do_arquivo(caminho):
    """Devolve uma lista de tabelas (listas de linhas) do arquivo: as abas do Excel ou o CSV disfarçado."""
    with open(caminho, "rb") as f:
        inicio = f.read(4)
    if inicio[:2] == b"PK":   # .xlsx de verdade
        xl = pd.read_excel(caminho, sheet_name=None, header=None, dtype=object)
        return [(aba, df.values.tolist()) for aba, df in xl.items()]
    for enc in ("utf-8-sig", "latin-1"):   # CSV com extensão .xlsx
        try:
            with open(caminho, encoding=enc) as f:
                linhas = f.read().splitlines()
            break
        except UnicodeDecodeError:
            continue
    sep = ";" if linhas and linhas[0].count(";") >= linhas[0].count(",") else ","
    return [("csv", [l.split(sep) for l in linhas])]


def ler_arquivo(caminho):
    nome = os.path.basename(caminho)
    regs, avisos = [], []
    for aba, linhas in tabelas_do_arquivo(caminho):
        cab = None
        for i, l in enumerate(linhas[:15]):
            if any(norm(c) == "centro de custo" for c in l):
                cab = i
                break
        if cab is None:
            avisos.append("aba '" + str(aba) + "' sem cabeçalho 'Centro de custo' (ignorada)")
            continue
        mapa = {}
        for j, c in enumerate(linhas[cab]):
            k = COLUNAS.get(norm(c))
            if k and k not in mapa:
                mapa[k] = j
        falta = [k for k in ("total", "emissao", "cc") if k not in mapa]
        if falta:
            avisos.append("aba '" + str(aba) + "' sem a(s) coluna(s) " + ", ".join(falta) + " (ignorada)")
            continue
        g = lambda l, k: l[mapa[k]] if k in mapa and mapa[k] < len(l) else None
        for l in linhas[cab + 1:]:
            if all(texto(c) == "" for c in l):
                continue
            r = {
                "arquivo": nome, "aba": aba,
                "serie": texto(g(l, "serie")), "gerencia": texto(g(l, "gerencia")),
                "descricao": re.sub(r"\s+", " ", texto(g(l, "descricao"))),
                "doc": texto(g(l, "doc")), "total": valor(g(l, "total")),
                "emissao": data(g(l, "emissao")), "cc": texto(g(l, "cc")),
            }
            if r["total"] is None or r["emissao"] is None or not r["cc"]:
                avisos.append("linha sem valor, data ou centro de custo ignorada: " + " | ".join(texto(c) for c in l[:8]))
                continue
            regs.append(r)
    return regs, avisos


def main():
    pasta = sys.argv[1] if len(sys.argv) > 1 else PASTA_PADRAO
    if not os.path.isdir(pasta):
        print("Não achei a pasta: " + pasta)
        input("Pressione Enter para fechar...")
        sys.exit(1)
    arquivos = sorted(f for f in glob.glob(os.path.join(pasta, "*.xlsx"))
                      if not os.path.basename(f).startswith("~$") and "copia" not in norm(os.path.basename(f)))
    print("Pasta: " + pasta)
    print(str(len(arquivos)) + " arquivos .xlsx (sem as cópias)\n")

    todos, resumo = [], []
    for f in arquivos:
        try:
            regs, avisos = ler_arquivo(f)
        except Exception as e:
            regs, avisos = [], ["ERRO ao ler: " + str(e)]
        ds = [r["emissao"] for r in regs]
        resumo.append({"arquivo": os.path.basename(f), "linhas": len(regs),
                       "de": min(ds) if ds else None, "ate": max(ds) if ds else None,
                       "soma": round(sum(r["total"] for r in regs), 2),
                       "avisos": len(avisos)})
        print("  " + os.path.basename(f).ljust(42) + str(len(regs)).rjust(6) + " linhas" +
              (("  " + min(ds).strftime("%m/%Y") + " a " + max(ds).strftime("%m/%Y")) if ds else "") +
              (("  (" + str(len(avisos)) + " aviso(s))") if avisos else ""))
        for a in avisos[:3]:
            print("      - " + a)
        todos.extend(regs)

    if not todos:
        print("\nNenhuma nota lida.")
        input("Pressione Enter para fechar...")
        sys.exit(1)

    # 1) mesma nota em arquivos diferentes: fica a do 1º arquivo
    chave = lambda r: (r["serie"], r["doc"], r["emissao"], round(r["total"], 2), r["cc"])
    dono, usados, repetidas = {}, [], []
    for r in todos:
        if not r["doc"]:
            usados.append(r)
            continue
        k = chave(r)
        if k not in dono:
            dono[k] = r["arquivo"]
        if dono[k] == r["arquivo"]:
            usados.append(r)
        else:
            repetidas.append(dict(r, motivo="mesma nota no arquivo " + dono[k]))
    # 2) nota sem nº docto igual (data + cc + valor) a uma que tem nº: fica a que tem nº
    com_doc = {}
    for r in usados:
        if r["doc"]:
            com_doc.setdefault((r["emissao"], r["cc"], round(r["total"], 2)), r["arquivo"])
    final = []
    for r in usados:
        k = (r["emissao"], r["cc"], round(r["total"], 2))
        if not r["doc"] and k in com_doc:
            repetidas.append(dict(r, motivo="nota sem nº igual a uma com nº no arquivo " + com_doc[k]))
        else:
            final.append(r)

    base = pd.DataFrame(final)
    base["ano_mes"] = base["emissao"].map(lambda d: d.strftime("%Y-%m"))
    # descrição do centro de custo: a da nota mais recente
    desc = (base.sort_values("emissao").groupby("cc")["descricao"].last())
    mat = base.pivot_table(index="cc", columns="ano_mes", values="total", aggfunc="sum", fill_value=0)
    mat = mat.reindex(sorted(mat.columns), axis=1)
    mat.insert(0, "Descrição", desc.reindex(mat.index))
    mat["Total"] = mat.drop(columns="Descrição").sum(axis=1)
    mat = mat.sort_index()
    tot = mat.drop(columns="Descrição").sum()
    mat.loc["TOTAL"] = ["TOTAL GERAL"] + tot.tolist()
    mat.index.name = "Centro de custo"

    base_out = base[["arquivo", "aba", "serie", "gerencia", "descricao", "doc", "emissao", "ano_mes", "cc", "total"]]
    rep_out = pd.DataFrame(repetidas, columns=["arquivo", "aba", "serie", "gerencia", "descricao", "doc", "emissao", "cc", "total", "motivo"])
    res_out = pd.DataFrame(resumo)

    try:
        with pd.ExcelWriter(SAIDA, engine="openpyxl") as w:
            mat.to_excel(w, sheet_name="Matriz")
            base_out.to_excel(w, sheet_name="Base", index=False)
            rep_out.to_excel(w, sheet_name="Repetidas", index=False)
            res_out.to_excel(w, sheet_name="Arquivos", index=False)
            # formato: moeda nas colunas de valor, cabeçalho congelado, largura das colunas
            ws = w.sheets["Matriz"]
            ws.freeze_panes = "C2"
            ws.column_dimensions["A"].width = 16
            ws.column_dimensions["B"].width = 38
            for col in ws.iter_cols(min_col=3, max_col=ws.max_column, min_row=2):
                for c in col:
                    c.number_format = '#,##0.00'
            for c in ws[ws.max_row]:
                c.font = openpyxl.styles.Font(bold=True)
            for col in ws.iter_cols(min_col=3, max_col=ws.max_column, max_row=1):
                ws.column_dimensions[col[0].column_letter].width = 15
            for nome in ("Base", "Repetidas"):
                s = w.sheets[nome]
                s.freeze_panes = "A2"
                for c in s["J"][1:]:
                    c.number_format = '#,##0.00'
                for c in s["G"][1:]:
                    c.number_format = 'DD/MM/YYYY'
    except PermissionError:
        print("\nNão consegui gravar " + SAIDA + ": feche a planilha no Excel e rode de novo.")
        input("Pressione Enter para fechar...")
        sys.exit(1)

    print("\nNotas lidas: " + str(len(todos)) + "  |  repetidas tiradas: " + str(len(repetidas)) +
          "  |  usadas: " + str(len(final)))
    print("Centros de custo: " + str(len(mat) - 1) + "  |  meses: " + str(len(mat.columns) - 2) +
          " (" + mat.columns[1] + " a " + mat.columns[-2] + ")")
    print("Total faturado: R$ " + f"{tot['Total']:,.2f}".replace(",", "X").replace(".", ",").replace("X", "."))
    print("\nPlanilha gerada: " + SAIDA)
    try:
        os.startfile(SAIDA)   # abre no Excel (só no Windows)
    except Exception:
        pass


if __name__ == "__main__":
    main()
