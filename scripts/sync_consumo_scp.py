# -*- coding: utf-8 -*-
"""
sync_consumo_scp.py — Sincroniza consumo SCP001 do Protheus para Supabase.
Grava duas tabelas:
  - consumo_scp        : dados brutos (para drilldown de itens)
  - consumo_scp_resumo : dados agregados (para frontend - gráficos e tabelas)

Salvar em: C:\\painel-protheus\\sync_consumo_scp.py
Rodar com: py C:\\painel-protheus\\sync_consumo_scp.py

01/12/2026: o mês anterior fica ABERTO do dia 1 ao 5 (recebe as baixas atrasadas)
e só é congelado a partir do dia 6. Antes congelava no dia 1, antes de carregar,
e as baixas do último dia ficavam de fora.
"""

import pyodbc
import pandas as pd
import schedule
import time
import math
from datetime import datetime
from supabase import create_client

# ═══ CONFIGURAÇÃO ═══════════════════════════════════════════════════════════════
# Cole aqui as linhas de configuração do seu arquivo atual (servidor, senha e chave).
# São as linhas SERVIDOR, PORTA, BANCO, USUARIO, SENHA, RESSUP_URL e RESSUP_KEY.
# Sem elas o script para com erro logo no início (não apaga nada).

# ════════════════════════════════════════════════════════════════════════════════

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
    if val is None: return None
    try:
        if isinstance(val, float) and math.isnan(val): return None
    except: pass
    s = str(val).strip()
    return s if s not in ('', 'nan', 'None', 'NaT') else None


def limpar_num(val):
    try:
        if val is None: return None
        f = float(val)
        return None if math.isnan(f) or math.isinf(f) else round(f, 4)
    except: return None


def sincronizar():
    print(f"\n🔄 Sincronizando consumo_scp... {datetime.now().strftime('%d/%m/%Y %H:%M:%S')}")
    try:
        conn = conectar()
        print("✅ Conectado ao Protheus.")

        sql = """
            SELECT
                RTRIM(scp.CP_FILIAL)        AS filial,
                RTRIM(scp.CP_NUM)           AS num,
                RTRIM(scp.CP_ITEM)          AS item,
                RTRIM(scp.CP_PRODUTO)       AS produto,
                RTRIM(scp.CP_DESCRI)        AS descricao,
                RTRIM(sb1.B1_DESCGP)        AS grupo,
                RTRIM(scp.CP_CC)            AS cc,
                LEFT(scp.CP_EMISSAO, 6)     AS mes,
                scp.CP_EMISSAO              AS emissao,
                scp.CP_QUANT                AS quantidade,
                -- Valores originais para auditoria de variação
                ISNULL(scp.CP_YCUSTD / NULLIF(scp.CP_QUANT, 0), 0) AS custo_ycustd_unit,
                ISNULL(sb2.B2_CM1, 0)       AS custo_b2cm1,
                -- Custo: CP_YCUSTD (real da baixa) → B2_CM1 (custo médio) → SD1 (último preço) → 0
                CASE
                    WHEN ISNULL(scp.CP_YCUSTD, 0) > 0 THEN scp.CP_YCUSTD / NULLIF(scp.CP_QUANT, 0)
                    WHEN ISNULL(sb2.B2_CM1,    0) > 0 THEN sb2.B2_CM1
                    WHEN ISNULL(sd1.D1_VUNIT,  0) > 0 THEN sd1.D1_VUNIT
                    ELSE 0
                END                         AS custo_unit,
                CASE
                    WHEN ISNULL(scp.CP_YCUSTD, 0) > 0 THEN scp.CP_YCUSTD
                    WHEN ISNULL(sb2.B2_CM1,    0) > 0 THEN scp.CP_QUANT * sb2.B2_CM1
                    WHEN ISNULL(sd1.D1_VUNIT,  0) > 0 THEN scp.CP_QUANT * sd1.D1_VUNIT
                    ELSE 0
                END                         AS valor_total,
                -- Fonte do custo (para auditoria)
                CASE
                    WHEN ISNULL(scp.CP_YCUSTD, 0) > 0 THEN 'CP_YCUSTD'
                    WHEN ISNULL(sb2.B2_CM1,    0) > 0 THEN 'B2_CM1'
                    WHEN ISNULL(sd1.D1_VUNIT,  0) > 0 THEN 'SD1_ULTIMO_PRECO'
                    ELSE 'ZERO'
                END                         AS custo_fonte,
                CASE RTRIM(scp.CP_YMOTIVO)
                    WHEN '1' THEN 'PERDA'
                    WHEN '2' THEN 'ROUBO'
                    WHEN '3' THEN 'DESGASTE'
                    WHEN '4' THEN 'DEFEITO'
                    WHEN '5' THEN 'ADMISSIONAL'
                    WHEN '6' THEN 'MAL USO'
                    WHEN '7' THEN 'MANUTENÇÃO'
                    WHEN '8' THEN 'TRANSFERÊNCIA'
                    WHEN '9' THEN 'CONSUMO'
                    WHEN 'A' THEN 'MOBILIZAÇÃO'
                    WHEN 'C' THEN 'COMPLEMENTAÇÃO'
                    ELSE 'NÃO CLASSIFICADO'
                END                         AS motivo
            FROM BEQ_LWH.dbo.LWHSCP001 scp
            LEFT JOIN BEQ_LWH.dbo.LWHSB1010 sb1
                ON RTRIM(sb1.B1_COD) = RTRIM(scp.CP_PRODUTO)
            LEFT JOIN (
                SELECT B2_FILIAL, B2_COD, B2_CM1
                FROM (
                    SELECT B2_FILIAL, B2_COD, B2_CM1,
                           ROW_NUMBER() OVER (
                               PARTITION BY B2_FILIAL, B2_COD
                               ORDER BY CASE WHEN B2_CM1 > 0 THEN B2_QATU ELSE -1 END DESC, B2_CM1 ASC
                           ) AS rn
                    FROM BEQ_LWH.dbo.LWHSB2010
                    WHERE B2_CM1 > 0
                ) x WHERE rn = 1
            ) sb2
                ON RTRIM(sb2.B2_FILIAL) = RTRIM(scp.CP_FILIAL)
                AND RTRIM(sb2.B2_COD)   = RTRIM(scp.CP_PRODUTO)
            -- Último preço de compra da SD1 (fallback quando B2_CM1 = 0)
            LEFT JOIN (
                SELECT RTRIM(D1_COD) AS D1_COD, D1_VUNIT
                FROM (
                    SELECT D1_COD, D1_VUNIT,
                           ROW_NUMBER() OVER (
                               PARTITION BY D1_COD
                               ORDER BY D1_EMISSAO DESC
                           ) AS rn
                    FROM BEQ_LWH.dbo.LWHSD1010
                    WHERE D1_VUNIT > 0
                ) x WHERE rn = 1
            ) sd1
                ON RTRIM(sd1.D1_COD) = RTRIM(scp.CP_PRODUTO)
            WHERE scp.CP_EMISSAO >= '20250101'
              AND scp.CP_QUANT > 0
              AND scp.D_E_L_E_T_ = ''
              AND RTRIM(scp.CP_STATUS) = 'E'
        """

        print("  📥 Buscando consumo SCP001 do Protheus...")
        df = pd.read_sql(sql, conn)
        conn.close()
        print(f"  {len(df)} registros lidos.")

        # ── PROCESSAR REGISTROS BRUTOS ────────────────────────────────────
        registros = []
        for _, row in df.iterrows():
            filial   = limpar(row['filial']) or ''
            num      = limpar(row['num']) or ''
            item     = limpar(row['item']) or ''
            produto  = limpar(row['produto']) or ''
            cc       = limpar(row['cc']) or ''
            mes      = limpar(row['mes']) or ''

            quantidade  = limpar_num(row['quantidade']) or 0
            custo_unit  = limpar_num(row['custo_unit']) or 0
            valor_total = limpar_num(row['valor_total']) or 0

            chave = f"{filial}|{num}|{item}"
            registros.append({
                'chave':       chave,
                'filial':      filial,
                'num':         num,
                'item':        item,
                'produto':     produto,
                'descricao':   limpar(row['descricao']),
                'grupo':       limpar(row['grupo']) or 'SEM GRUPO',
                'cc':          cc,
                'mes':         mes,
                'emissao':     limpar(row['emissao']),
                'quantidade':  round(quantidade, 4),
                'custo_unit':  round(custo_unit, 4),
                'valor_total': round(valor_total, 4),
                'custo_zero':  custo_unit == 0,
                'motivo':      limpar(row['motivo']) or 'NÃO CLASSIFICADO',
                'custo_fonte': limpar(row['custo_fonte']) or 'ZERO',
                'custo_ycustd': round(limpar_num(row['custo_ycustd_unit']) or 0, 4),
                'custo_b2cm1':  round(limpar_num(row['custo_b2cm1']) or 0, 4),
            })

        print(f"  {len(registros)} registros válidos.")

        # ── GRAVAR consumo_scp (bruto) ─────────────────────────────────────
        print(f"  📤 Atualizando consumo_scp (bruto)...")
        # So atualiza mes atual e anterior (meses fechados ficam congelados)
        from datetime import date as _date
        try:
            from dateutil.relativedelta import relativedelta as _rd
        except ImportError:
            import subprocess, sys
            subprocess.check_call([sys.executable, "-m", "pip", "install", "python-dateutil"])
            from dateutil.relativedelta import relativedelta as _rd
        _hoje = _date.today()
        _mes_atual = _hoje.strftime('%Y%m')
        _mes_ant   = (_hoje - _rd(months=1)).strftime('%Y%m')

        # Verificar meses congelados no banco
        try:
            _congelados = sb.table('meses_congelados').select('mes').execute()
            _meses_congelados = [r['mes'] for r in (_congelados.data or [])]
        except:
            _meses_congelados = []

        _meses_abertos = [m for m in [_mes_atual, _mes_ant] if m not in _meses_congelados]
        if _meses_congelados:
            print(f"  🔒 Meses congelados: {[m for m in [_mes_atual, _mes_ant] if m in _meses_congelados]}")
        print(f"  Meses abertos: {_meses_abertos}")

        # Congelar automaticamente o mês anterior a partir do dia 6.
        # Do dia 1 ao 5 o mês anterior continua aberto e é recarregado em toda rodada,
        # para receber as baixas lançadas com atraso no Protheus.
        if _hoje.day >= 6 and _mes_ant not in _meses_congelados:
            try:
                sb.rpc('congelar_mes_anterior', {}).execute()
                print(f"  🔒 Mês {_mes_ant} congelado automaticamente.")
                _meses_abertos = [m for m in _meses_abertos if m != _mes_ant]
            except Exception as e:
                print(f"  ⚠️ Erro ao congelar: {e}")
        print(f"  Meses abertos: {_meses_abertos}")
        registros = [r for r in registros if r.get('mes') in _meses_abertos]
        print(f"  {len(registros)} registros para meses abertos.")
        for _mes in _meses_abertos:
            try:
                sb.table('consumo_scp').delete().eq('mes', _mes).execute()
            except Exception as e:
                print(f"  Erro deletar {_mes}: {e}")

        LOTE = 500
        for i in range(0, len(registros), LOTE):
            sb.table('consumo_scp').insert(registros[i:i+LOTE]).execute()
            if i % 10000 == 0 and i > 0:
                print(f"  {i}/{len(registros)} gravados...")

        # ── GERAR E GRAVAR consumo_scp_resumo (agregado) ──────────────────
        print(f"  📊 Gerando resumo agregado...")
        if not registros:
            print("  ⚠️  Nenhum registro para os meses abertos. Resumo não gerado.")
            resumo = pd.DataFrame()
        else:
            df_proc = pd.DataFrame(registros)
            resumo = df_proc.groupby(['filial','cc','mes','grupo','motivo']).agg(
                valor_total=('valor_total','sum'),
                quantidade=('quantidade','sum'),
                custo_zero_count=('custo_zero','sum'),
                ycustd_zero_count=('custo_fonte', lambda x: (x != 'CP_YCUSTD').sum())
            ).reset_index()
            resumo['custo_zero_count'] = resumo['custo_zero_count'].astype(int)
            resumo['valor_total'] = resumo['valor_total'].round(4)
            resumo['quantidade'] = resumo['quantidade'].round(4)

        print(f"  {len(resumo)} linhas no resumo.")

        # Filtrar resumo para meses abertos e deletar/reinserir
        resumo = resumo[resumo['mes'].isin(_meses_abertos)]
        for _mes in _meses_abertos:
            try:
                sb.table('consumo_scp_resumo').delete().eq('mes', _mes).execute()
            except Exception as e:
                print(f"  Erro deletar resumo {_mes}: {e}")
        registros_resumo = resumo.to_dict('records')
        for i in range(0, len(registros_resumo), LOTE):
            sb.table('consumo_scp_resumo').insert(registros_resumo[i:i+LOTE]).execute()

        # ── SYNC LOG ──────────────────────────────────────────────────────
        agora = datetime.now().isoformat()
        sb.table('sync_log').upsert({
            'chave': 'consumo_scp',
            'atualizado_em': agora,
            'total': len(registros)
        }, on_conflict='chave').execute()

        print(f"✅ {len(registros)} registros brutos | {len(resumo)} linhas resumo | Sync: {agora}\n")

    except Exception as e:
        print(f"❌ Erro: {e}")
        import traceback
        traceback.print_exc()


# ── AGENDAMENTO ───────────────────────────────────────────────────────────────
if __name__ == '__main__':
    sincronizar()
    schedule.every().day.at("06:30").do(sincronizar)
    schedule.every().day.at("12:00").do(sincronizar)
    schedule.every().day.at("17:30").do(sincronizar)
    print("⏰ Agendado para 06:30, 12:00 e 17:30. Aguardando...")
    while True:
        schedule.run_pending()
        time.sleep(60)
