# -*- coding: utf-8 -*-
"""
sync_movimentos_entrada.py — Sincroniza entradas SD1 do Protheus para movimentos_entrada no Supabase.
Inclui: nota fiscal, fornecedor (código, loja e CNPJ), descrição do item, data de digitação e chave da NF-e.

Salvar em: C:\\painel-protheus\\sync_movimentos_entrada.py
Rodar com: py C:\\painel-protheus\\sync_movimentos_entrada.py

05/11/2026: + D1_LOJA, D1_DTDIGIT (SLA de lançamento), F1_CHVNFE (amarração exata com o NFe Master),
            A2_CGC (CNPJ do fornecedor) e filtro D_E_L_E_T_ quando a tabela tiver essa coluna.
24/11/2026: acha sozinha a tabela de fornecedores (LWHSA2001) e a do cabeçalho da nota (SF1) — antes procurava
            LWHSA2010, que não existe, e o CNPJ vinha vazio. Grava a hora da rodada no sync_log.
23/11/2026: + D1_PEDIDO (pedido de compra), mostrado na coluna Pedido do painel de Notas.
            O script confere quais colunas existem em LWHSD1010 / LWHSF1010 / LWHSA2010 antes de montar a consulta.
            No fim chama atualizar_nfe_sd1() para o painel de Notas ficar em dia.
"""

import pyodbc
import pandas as pd
import schedule
import time
from datetime import datetime
from supabase import create_client

# ── CONFIGURAÇÃO (cole aqui as suas linhas, como no script antigo) ────────────
SERVIDOR = "XXXX"
PORTA = "1433"
BANCO = "BEQ_LWH"
USUARIO = "XXXX"
SENHA = "XXXX"
RESSUP_URL = "XXXX"
RESSUP_KEY = "XXXX"
# ─────────────────────────────────────────────────────────────────────────────

sb = create_client(RESSUP_URL, RESSUP_KEY)


def conectar():
    conn_str = (
        f"DRIVER={{SQL Server}};"
        f"SERVER={SERVIDOR},{PORTA};"
        f"DATABASE={BANCO};"
        f"UID={USUARIO};"
        f"PWD={SENHA}"
    )
    return pyodbc.connect(conn_str)


def limpar(val):
    if val is None:
        return None
    import math
    try:
        if isinstance(val, float) and math.isnan(val):
            return None
    except:
        pass
    s = str(val).strip()
    return s if s not in ('', 'nan', 'None', 'NaT') else None


def limpar_num(val):
    try:
        if val is None:
            return None
        f = float(val)
        import math
        return None if math.isnan(f) or math.isinf(f) else round(f, 4)
    except:
        return None


# As tabelas LWH* do BEQ_LWH são cópias do Protheus e nem todas têm as mesmas colunas
# (ex.: sem D_E_L_E_T_, sem F1_CHVNFE). Por isso o script olha quais colunas existem e monta a consulta.
def colunas(conn, tabela):
    try:
        df = pd.read_sql(
            "SELECT COLUMN_NAME FROM BEQ_LWH.INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME = ?", conn, params=[tabela])
        return set(c.strip().upper() for c in df["COLUMN_NAME"])
    except Exception as e:
        print(f"  ⚠ Não consegui ler as colunas de {tabela}: {e}")
        return set()


# O nome das tabelas muda no BEQ_LWH (ex.: fornecedores = LWHSA2001, não LWHSA2010).
# Acha a tabela pelo nome parecido + a coluna que interessa.
def achar_tabela(conn, parecido, coluna, padrao):
    try:
        df = pd.read_sql("SELECT TABLE_NAME FROM BEQ_LWH.INFORMATION_SCHEMA.COLUMNS "
                         "WHERE COLUMN_NAME = ? AND TABLE_NAME LIKE ? ORDER BY TABLE_NAME", conn,
                         params=[coluna, "LWH" + parecido + "%"])
        nomes = [str(n).strip() for n in df["TABLE_NAME"]]
        if nomes:
            return padrao if padrao in nomes else nomes[0]
    except Exception as e:
        print(f"  ⚠ Não consegui procurar a tabela {parecido}: {e}")
    return padrao


def montar_sql(conn):
    t_sf1 = achar_tabela(conn, "SF1", "F1_CHVNFE", "LWHSF1010")
    t_sa2 = achar_tabela(conn, "SA2", "A2_CGC", "LWHSA2001")
    print(f"  Tabelas: cabeçalho da nota = {t_sf1} · fornecedores = {t_sa2}")
    sd1 = colunas(conn, "LWHSD1010")
    sf1 = colunas(conn, t_sf1)
    sa2 = colunas(conn, t_sa2)
    tem = lambda cols, c: c in cols
    sel = [
        "RTRIM(D.D1_FILIAL) AS filial", "RTRIM(D.D1_COD) AS produto", "RTRIM(D.D1_NOME) AS descricao",
        "LEFT(D.D1_EMISSAO,6) AS mes", "D.D1_EMISSAO AS emissao",
        ("D.D1_DTDIGIT" if tem(sd1, "D1_DTDIGIT") else "NULL") + " AS dtdigit",
        "RTRIM(D.D1_DOC) AS nota_fiscal", "RTRIM(D.D1_SERIE) AS serie", "RTRIM(D.D1_FORNECE) AS fornecedor",
        ("RTRIM(D.D1_LOJA)" if tem(sd1, "D1_LOJA") else "NULL") + " AS loja",
        ("RTRIM(D.D1_PEDIDO)" if tem(sd1, "D1_PEDIDO") else "NULL") + " AS pedido",
        "RTRIM(D.D1_TES) AS tes", "D.D1_QUANT AS qtd_entrada", "D.D1_VUNIT AS preco_unit", "D.D1_TOTAL AS valor_entrada",
    ]
    joins = ""
    usa_loja = tem(sd1, "D1_LOJA")
    # chave da NF-e: na SD1 (se tiver) ou no cabeçalho SF1
    if tem(sd1, "D1_CHVNFE"):
        sel.append("RTRIM(D.D1_CHVNFE) AS chave_nfe")
    elif tem(sf1, "F1_CHVNFE"):
        # OUTER APPLY TOP 1: pega um cabeçalho só por nota (um JOIN comum duplicaria as linhas se a cópia repetir)
        joins += ("\n OUTER APPLY (SELECT TOP 1 F1_CHVNFE FROM BEQ_LWH.dbo." + t_sf1 + " F WHERE F.F1_FILIAL = D.D1_FILIAL"
                  " AND F.F1_DOC = D.D1_DOC AND F.F1_SERIE = D.D1_SERIE AND F.F1_FORNECE = D.D1_FORNECE"
                  + (" AND F.F1_LOJA = D.D1_LOJA" if usa_loja and tem(sf1, "F1_LOJA") else "")
                  + (" AND F.D_E_L_E_T_ = ' '" if tem(sf1, "D_E_L_E_T_") else "")
                  + " AND ISNULL(F.F1_CHVNFE,'') <> '') F")
        sel.append("RTRIM(F.F1_CHVNFE) AS chave_nfe")
    else:
        sel.append("NULL AS chave_nfe")
    # CNPJ do fornecedor
    if tem(sa2, "A2_CGC") and tem(sa2, "A2_COD"):
        # OUTER APPLY TOP 1: o mesmo código de fornecedor pode aparecer em mais de uma filial do cadastro
        joins += ("\n OUTER APPLY (SELECT TOP 1 A2_CGC FROM BEQ_LWH.dbo." + t_sa2 + " A WHERE A.A2_COD = D.D1_FORNECE"
                  + (" AND A.A2_LOJA = D.D1_LOJA" if usa_loja and tem(sa2, "A2_LOJA") else "")
                  + (" AND A.D_E_L_E_T_ = ' '" if tem(sa2, "D_E_L_E_T_") else "")
                  + " AND ISNULL(A.A2_CGC,'') <> '') A")
        sel.append("RTRIM(A.A2_CGC) AS fornecedor_cnpj")
    else:
        sel.append("NULL AS fornecedor_cnpj")
    where = "WHERE D.D1_EMISSAO >= '20250101' AND D.D1_QUANT > 0"
    if tem(sd1, "D_E_L_E_T_"):
        where += " AND D.D_E_L_E_T_ = ' '"
    print("  Colunas usadas: data de digitação " + ("✔" if tem(sd1, "D1_DTDIGIT") else "✘")
          + " · chave NF-e " + ("✔" if "chave_nfe" in sel[-2] and "NULL" not in sel[-2] else "✘")
          + " · CNPJ " + ("✔" if "NULL" not in sel[-1] else "✘"))
    if not sd1:
        print("  ⚠ Não li as colunas da SD1; usando a consulta básica.")
    return "SELECT " + ",\n ".join(sel) + "\n FROM BEQ_LWH.dbo.LWHSD1010 D" + joins + "\n " + where


def sincronizar():
    print(f"\n🔄 Sincronizando movimentos_entrada... {datetime.now().strftime('%d/%m/%Y %H:%M:%S')}")
    try:
        conn = conectar()
        print("✅ Conectado ao Protheus.")

        sql = montar_sql(conn)
        print("📥 Buscando SD1 do Protheus...")
        try:
            df = pd.read_sql(sql, conn)
        except Exception as e:
            print(f"❌ A consulta deu erro: {e}\n{sql}\n")
            conn.close()
            return
        conn.close()
        print(f"  {len(df)} registros lidos.")

        registros = []
        for _, row in df.iterrows():
            filial   = limpar(row["filial"])   or ""
            produto  = limpar(row["produto"])  or ""
            mes      = limpar(row["mes"])      or ""
            emissao  = limpar(row["emissao"])  or ""
            nf       = limpar(row["nota_fiscal"]) or ""
            serie    = limpar(row["serie"])    or ""
            if not filial or not produto or not mes:
                continue
            registros.append({
                "filial":          filial,
                "produto":         produto,
                "descricao":       limpar(row["descricao"]),
                "mes":             mes,
                "emissao":         emissao,
                "dtdigit":         limpar(row["dtdigit"]),
                "nota_fiscal":     nf,
                "serie":           serie,
                "fornecedor":      limpar(row["fornecedor"]),
                "loja":            limpar(row["loja"]),
                "fornecedor_cnpj": limpar(row["fornecedor_cnpj"]),
                "chave_nfe":       limpar(row["chave_nfe"]),
                "tes":             limpar(row["tes"]),
                "pedido":          limpar(row["pedido"]),
                "qtd_entrada":     limpar_num(row["qtd_entrada"]) or 0,
                "preco_unit":      limpar_num(row["preco_unit"]),
                "valor_entrada":   limpar_num(row["valor_entrada"]) or 0,
            })

        print(f"  {len(registros)} registros válidos.")

        # Trava: em 29/12/2026 a LWHSD1010 veio vazia (cópia em recarga) e a limpeza abaixo zerou a tabela do painel.
        if not registros:
            print("⚠ A SD1 veio VAZIA do Protheus. Não apaguei nada: ficam os dados da última rodada boa.\n")
            return

        # Limpar e reinserir
        print("  🗑️  Limpando movimentos_entrada...")
        sb.rpc("truncate_movimentos_entrada", {}).execute()

        print(f"  📤 Inserindo {len(registros)} registros...")
        LOTE = 500
        for i in range(0, len(registros), LOTE):
            lote = registros[i:i+LOTE]
            sb.table("movimentos_entrada").insert(lote).execute()
            print(f"  {min(i+LOTE, len(registros))}/{len(registros)} enviados...")

        print(f"✅ {len(registros)} registros sincronizados!")
        com_cnpj = sum(1 for r in registros if r["fornecedor_cnpj"])
        com_chave = sum(1 for r in registros if r["chave_nfe"])
        print(f"  CNPJ preenchido em {com_cnpj} linhas · chave da NF-e em {com_chave} linhas.")
        try:
            sb.table("sync_log").upsert({"chave": "movimentos_entrada", "atualizado_em": datetime.now().isoformat(),
                                         "total": len(registros)}, on_conflict="chave").execute()
        except Exception as e:
            print(f"  ⚠ Não registrei a hora no sync_log: {e}")

        # Recalcula o cruzamento NF-e × SD1 do painel de Notas (SLA e "Lançada manual")
        try:
            sb.rpc("atualizar_nfe_sd1").execute()
            print("✅ Cruzamento com as Notas atualizado.\n")
        except Exception as e:
            print(f"  ⚠ Não atualizei o cruzamento com as Notas: {e}\n")

    except Exception as e:
        print(f"❌ Erro: {e}\n")
        import traceback
        traceback.print_exc()


# ── AGENDAMENTO ───────────────────────────────────────────────────────────────
sincronizar()

schedule.every().day.at("06:00").do(sincronizar)
schedule.every().day.at("12:00").do(sincronizar)
schedule.every().day.at("17:00").do(sincronizar)

print("⏰ Agendado para 06:00, 12:00 e 17:00. Aguardando...\n")

while True:
    schedule.run_pending()
    time.sleep(60)
