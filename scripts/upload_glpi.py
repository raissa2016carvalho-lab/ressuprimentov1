# -*- coding: utf-8 -*-
"""
upload_glpi.py — sobe para o painel de Hospedagem (tabela glpi_chamados) a planilha de chamados do GLPI
que é salva todo dia numa pasta da rede.

Salvar em: C:\\painel-protheus\\upload_glpi.py   (na mesma pasta do sync.py)
Rodar:     py upload_glpi.py                     → pega a planilha mais nova da PASTA_GLPI
           py upload_glpi.py "C:\\caminho\\arquivo.xlsx"   → sobe esse arquivo

A planilha é a exportação do GLPI com as colunas:
  ID | Título | Entidade | Status | Categoria | Última atualização | Data de abertura | Requerente - Requerente |
  Atribuído - Técnico | Atribuído - Grupo técnico | Tempo para solução + Progresso | Plug-ins - Etiquetas
Cada chamado é gravado pelo ID (atualiza se já existe; nunca apaga). Pode subir a mesma planilha várias vezes.
Precisa: pip install openpyxl supabase
"""
import os, re, sys, glob, datetime

# ── PASTA DA REDE ONDE A PLANILHA DO GLPI É SALVA ──────────────────────────────────────────────────────
# Troque pelo caminho da pasta (pode ser \\servidor\pasta ou uma letra de unidade, ex.: r"G:\CONTRATOS\GLPI"),
# ou pelo caminho do próprio arquivo (se ele é sempre substituído com o mesmo nome).
# Se a pasta não existir, usa a planilha *GLPI*.xlsx mais nova da pasta Downloads do usuário.
PASTA_GLPI = r"\\servidor\pasta\GLPI"
PADRAO = "*.xlsx"           # só arquivos .xlsx; o mais novo (pela data de modificação) é o que sobe
LOTE = 500


def _config_do_sync_py():
    import ast
    arq = os.path.join(os.path.dirname(os.path.abspath(__file__)), "sync.py")
    try:
        txt = open(arq, encoding="utf-8-sig").read()
    except UnicodeDecodeError:
        txt = open(arq, encoding="latin-1").read()
    except OSError:
        raise SystemExit("❌ Não achei o sync.py na mesma pasta: ele tem o endereço e a chave do banco.")
    cfg = {}
    for nome in ("RESSUP_URL", "RESSUP_KEY"):
        m = re.search(r"^[ \t]*" + nome + r"[ \t]*=[ \t]*([rRuU]?(?:\"[^\"\n]*\"|'[^'\n]*'))", txt, re.M)
        if not m:
            raise SystemExit("❌ Não achei " + nome + " no sync.py.")
        cfg[nome] = str(ast.literal_eval(m.group(1)))
    return cfg["RESSUP_URL"], cfg["RESSUP_KEY"]


def _txt(v):
    if v is None:
        return None
    s = re.sub(r"\s+", " ", str(v)).strip()
    return s or None


def _data(v):
    """datetime do Excel ou texto 'dd-mm-aaaa hh:mm' / 'dd/mm/aaaa hh:mm' → ISO (horário de Brasília)."""
    if v is None or v == "":
        return None
    if isinstance(v, datetime.datetime):
        return v.strftime("%Y-%m-%dT%H:%M:%S-03:00")
    if isinstance(v, datetime.date):
        return v.strftime("%Y-%m-%dT00:00:00-03:00")
    m = re.search(r"(\d{2})[-/](\d{2})[-/](\d{4})(?:\s+(\d{1,2}):(\d{2}))?", str(v))
    if not m:
        return None
    d, mo, a, h, mi = m.groups()
    return f"{a}-{mo}-{d}T{int(h or 0):02d}:{mi or '00'}:00-03:00"


def _id(v):
    if v is None:
        return None
    if isinstance(v, (int, float)):
        return int(v)
    s = re.sub(r"\D", "", str(v))          # "64 186" → 64186
    return int(s) if s else None


def _sem_codigo(v):
    """'Richardson Alves de Freitas (1505)' → 'Richardson Alves de Freitas'"""
    s = _txt(v)
    return re.sub(r"\s*\(\d+\)\s*$", "", s) if s else None


def _do_titulo(t):
    """'Nova Hospedagem / FULANO - 07-12-2026 (64186)' → ('FULANO', '2026-12-07')"""
    s = _txt(t) or ""
    s = re.sub(r"\s*\(\d+\)\s*$", "", s)
    if "/" in s:
        s = s.split("/", 1)[1].strip()
    data = None
    m = re.search(r"\s*-\s*(\d{2})[-/](\d{2})[-/](\d{4})\s*$", s)
    if m:
        data = f"{m.group(3)}-{m.group(2)}-{m.group(1)}"
        s = s[:m.start()].strip()
    return (s.upper() or None), data


def _prazo(v):
    """'10-12-2026 05:45 \\n\\n 12%' → (prazo, 12); datetime → (prazo, None)"""
    if v is None:
        return None, None
    if isinstance(v, (datetime.datetime, datetime.date)):
        return _data(v), None
    s = str(v)
    m = re.search(r"(\d{1,3})\s*%", s)
    return _data(s), (int(m.group(1)) if m else None)


def ler(arquivo):
    import openpyxl
    wb = openpyxl.load_workbook(arquivo, read_only=True, data_only=True)
    ws = wb.worksheets[0]
    linhas = ws.iter_rows(values_only=True)
    cab = None
    for r in linhas:                            # acha a linha do cabeçalho (a que tem ID e Título)
        nomes = [_txt(c) or "" for c in r]
        if "ID" in nomes and any(n.lower().startswith("t") and "tulo" in n.lower() for n in nomes):
            cab = nomes
            break
    if not cab:
        raise SystemExit("❌ Não achei o cabeçalho (ID, Título...) na planilha " + arquivo)

    def col(*parecidos):
        for p in parecidos:
            for i, n in enumerate(cab):
                if n.lower().startswith(p.lower()):
                    return i
        return None

    c = dict(id=col("ID"), titulo=col("Título", "Titulo"), entidade=col("Entidade"), status=col("Status"),
             categoria=col("Categoria"), ultima=col("Última atualização", "Ultima atualização", "Última", "Ultima"),
             abertura=col("Data de abertura", "Abertura"), requerente=col("Requerente"),
             tecnico=col("Atribuído - Técnico", "Atribuido - Tecnico", "Técnico"),
             grupo=col("Atribuído - Grupo", "Atribuido - Grupo", "Grupo"),
             prazo=col("Tempo para solução", "Tempo para solucao"), etiquetas=col("Plug-ins", "Etiquetas"))
    pega = lambda r, k: (r[c[k]] if c[k] is not None and c[k] < len(r) else None)
    nome_arq = os.path.basename(arquivo)
    agora = datetime.datetime.now().astimezone().isoformat()
    regs = {}
    for r in linhas:
        i = _id(pega(r, "id"))
        if not i:
            continue
        pessoa, data_ref = _do_titulo(pega(r, "titulo"))
        prazo, prog = _prazo(pega(r, "prazo"))
        regs[i] = dict(id=i, titulo=_txt(pega(r, "titulo")), entidade=_txt(pega(r, "entidade")),
                       status=_txt(pega(r, "status")), categoria=_txt(pega(r, "categoria")),
                       ultima_atualizacao=_data(pega(r, "ultima")), abertura=_data(pega(r, "abertura")),
                       requerente=_sem_codigo(pega(r, "requerente")), tecnico=_sem_codigo(pega(r, "tecnico")),
                       grupo=_txt(pega(r, "grupo")), prazo=prazo, progresso=prog, etiquetas=_txt(pega(r, "etiquetas")),
                       pessoa=pessoa, data_ref=data_ref, arquivo=nome_arq, carregado_em=agora)
    wb.close()
    return list(regs.values())


def main():
    if len(sys.argv) > 1 and sys.argv[1].lower().endswith(".xlsx"):
        arquivo = sys.argv[1]
    else:
        if PASTA_GLPI.lower().endswith(".xlsx") and os.path.isfile(PASTA_GLPI):     # caminho do próprio arquivo
            arqs = [PASTA_GLPI]
        else:
            arqs = [a for a in glob.glob(os.path.join(PASTA_GLPI, PADRAO)) if not os.path.basename(a).startswith("~$")]
        if not arqs:                    # pasta não configurada / sem acesso: procura na pasta Downloads do usuário
            down = os.path.join(os.path.expanduser("~"), "Downloads")
            arqs = [a for a in glob.glob(os.path.join(down, "*GLPI*.xlsx")) if not os.path.basename(a).startswith("~$")]
            if arqs:
                print(f"   (não achei planilha em {PASTA_GLPI}; usando a mais nova de {down})")
        if not arqs:
            raise SystemExit("❌ Nenhuma planilha .xlsx na pasta " + PASTA_GLPI + " nem planilha *GLPI*.xlsx em Downloads"
                             " (confira o caminho em PASTA_GLPI no começo do upload_glpi.py)")
        arquivo = max(arqs, key=os.path.getmtime)
    print(f"📥 Lendo {arquivo}")
    regs = ler(arquivo)
    print(f"   {len(regs)} chamados")
    url, key = _config_do_sync_py()
    from supabase import create_client
    sb = create_client(url, key)
    for i in range(0, len(regs), LOTE):
        sb.table("glpi_chamados").upsert(regs[i:i + LOTE], on_conflict="id").execute()
    try:
        sb.table("sync_log").upsert({"chave": "glpi_chamados",
                                     "atualizado_em": datetime.datetime.now().astimezone().isoformat()},
                                    on_conflict="chave").execute()
    except Exception:
        pass
    print(f"✅ glpi_chamados: {len(regs)} chamados gravados ({os.path.basename(arquivo)})")


if __name__ == "__main__":
    main()
