# Outras telas

## ruptura.html — Risco de Ruptura (out/2026, sem login)
- **Visual igual ao `estoque.html` (Posição)** desde 26/10: topo escuro, filtros, botões-pílula, cartões, tabela ordenável
  (clique no título) com 100 linhas por página, Excel da lista filtrada. Uma linha por **filial × item** de EPI/EPC/Ferramentas e Fardamento.
- **Tela inicial = cartões por filial** (27/10): nome, SKUs (filial × item), quantos A/B/C (curva da própria filial), itens a romper
  (= "Pedir agora", com valor e quantos são curva A), barra Pedir/Já solicitado/Depende/Normal, PCs atrasados. Ordenados por itens a romper.
  Clique abre a lista da filial ("← Filiais" volta; "Ver lista de todas as filiais" abre tudo). Na lista, SC aberta e Pedido mostram também o status
  (Bloqueada/Pendente/Em cotação; Pendente/Em aprovação/...).
- **Botão "Top itens"** (27/10): cartão por código somando todas as filiais (top 30 + "ver mais 30"), com curva ABC da empresa,
  filiais a romper (de quantas têm o item), saída/mês (consumo ou trocas, o maior, somado), estoque, cobertura, SC aberta, a caminho,
  PCs atrasados e onde vai romper. Ordem: mais saem (padrão) / mais filiais a romper / maior valor a comprar. Clique abre o item filial por filial.
- Lê `itens`, `estoque_sb2` (qtd_atual, `saldo_pedido` = a caminho; negativo vira 0), `consumo_mensal` (6 meses ÷ 6),
  `sc_pedidos_v2`, `filiais` e a função `trocas_previstas`.
  - **SC aberta**: `pc_numero` vazio e status Pendente / Bloqueada / Em Processo de Cotação, emitida no último ano; qtd = `sc_quant - sc_quje`.
  - **Pedido em aberto**: status Pendente / Em aprovação / Recebido parcialmente / Em recebimento (Pré-nota) / Sem status, entrega a partir de 180 dias atrás;
    atrasado = entrega vencida. Passar o mouse mostra todos os PCs/SCs (fornecedor, comprador, solicitante).
- **Curva ABC** (filtro + coluna, 26/10): calculada na hora dentro da filial e do grupo escolhidos (busca e tipo de saída não mudam a classe).
  Peso = saída por mês (o maior entre consumo médio e trocas previstas ÷ prazo) × custo médio, ou só a quantidade ("ABC por").
  A = linhas que somam 80% do peso, B = próximos 15%, C = últimos 5%; sem saída = sem classe. Com "Todas as filiais" classifica cada filial × item.
- **Auditoria do último formulário** (27/10) — metodologia para apresentar à gerência (piloto: Cascavel, estoque 100%):
  - Último formulário = rodada mais recente da filial em `solicitacoes` (status ≠ recusada; junta formulários até 15 dias antes do último, todos os CCs).
    Itens em `solicitacao_itens`: `qtd_sugerida` (sistema) → `qtd_almoxarife` → `qtd_gerente` → `quantidade` (final do master; roxo = mudou), `situacao` recusado.
  - A final de formulário **sem SC** conta como já pedida (situação "No formulário"); depois que vira SC passa a contar pela SC aberta / pedido.
  - Veredito por item: ✅ coberto · ✂️ cortado e pode faltar · 🚫 recusado e pode faltar · ⚠ pedido não cobre · ❗ ficou de fora
    e pode faltar · ➖ fora do formulário, mas estoque / pedido / SC cobre · ➕ pediu a mais (final > 2× o que faltava e ≥ 3 un a mais).
  - **➕ Incluir/Ajustar no formulário** (27/10): botão no veredito dos itens que ficaram de fora, foram cortados/recusados ou
    não cobrem, quando a filial tem formulário sem SC (pendente/aguardando master). Pergunta o formulário (se houver mais de um CC) e a
    quantidade FINAL (sugestão = final atual + Comprar) e chama `incluir_item_ruptura` → o item fica aprovado para virar SC no Painel principal.
  - Colunas separadas (fundo lilás, ordenáveis): Almoxarife (sugestão do formulário no mouse) | Gerente | Master (final) | Veredito (27/10).
    A coluna e a pílula "Transferir de" foram tiradas a pedido da Raissa (o cálculo de sobra continua no código).
  - Na lista da filial: cartão roxo com nº/CC/status/solicitante, quantos itens cada um mexeu, recusados e os vereditos com valor.
    Cartão da filial mostra a data/status do formulário. Excel traz as colunas do formulário.
  - ⚠ Lê `solicitacoes`/`solicitacao_itens` com a chave pública: quando fizer a **RLS fase C**, liberar leitura dessas colunas para esta tela
    (ou criar uma função só de leitura), senão a auditoria some (o resto do painel continua).
- **Tirar do consumo** (27/10): caixinhas Mobilização e Admissional, **as duas desmarcadas por padrão** (a Raissa ainda não confia
  no consumo e está em período de ressuprimento — preferiu não deixar de comprar). Itens com 30% ou mais da saída de 6 meses por
  mobilização ganham a marca roxa "% mobilização" (pílula "🟣 Mobilização pesa"; também nos cartões do Top itens). Desconta do `consumo_mensal` as saídas desses motivos
  (`consumo_por_motivo` sobre o `consumo_scp`, que bate com o `consumo_mensal` em 99,6% dos filial × item × mês). Motivo nas entregas:
  1 perda, 2 roubo, 3 desgaste, 4 defeito, 5 admissional, 6 mal uso, 7 manutenção, 8 transferência, 9 consumo, **A mobilização**, C complementação.
  Motivo: itens caros como detector de tensão saem em kits de equipe nova — compra direcionada, não ressuprimento (pedido da gerente).
  O `*` roxo no consumo mostra quanto foi tirado. Se a função falhar, segue com todo o consumo e mostra aviso.
- **Banco ocupado** (27/10): com syncs de compras rodando (`scs`, `sc_pedidos`) + limpeza automática, até `itens` levou 8,5 s e tudo deu
  500 (statement timeout, limite de 3 s do anon). A página agora faz no máximo 3 consultas ao mesmo tempo, tenta de novo após 3 s e 6 s e
  mostra "banco ocupado" com botão Tentar de novo.
- **Popup do consumo** (27/10): clique no número abre o mês a mês dos 6 meses — saiu (total), mobilização e demais motivos; média, trocas, meta e cobertura.
- Filtro Grupo com **👢 Botas e calçados** separado (descrição começa com BOTA/BOTINA/TENIS/SAPATO; sai de "EPI sem botas") — 27/10.
- Estoque: mouse mostra o saldo **por armazém** e o horário da foto do `estoque_sb2` (o painel soma todos os armazéns; em Cascavel o EPI
  está todo no 01 — o 04 é frota). Outras filiais têm EPI nos armazéns 02, 05, 52, 58, 09, 11, 12, 10: confirmar quais são reserva/descarte.
- **🛡️ Estoque de segurança** (27/10): coluna com escudo — clique pede a quantidade de segurança (sugestão: pico, ou consumo/mês) e grava
  em `estoque_seguranca` **por filial** (filial + código; 0 tira). (Em 27/10 chegou a valer para todas as filiais; a Raissa voltou atrás.) Pílula "🛡️ Estoque de segurança" lista os itens; "+N" = comprar a mais
  (meta + segurança − estoque − pedido − SC − formulário − o que já está em "Pedir"). Cartão da filial mostra quantos e quanto comprar.
  Sem a tabela, o escudo fica cinza. Vereditos dizem **"pode faltar"** (antes "vai faltar"); o aviso de pico é "⚠ Abaixo do pico".
  SQL (SQL Editor):
  ```sql
  create table public.estoque_seguranca(
    id bigint generated always as identity primary key,
    filial text not null, codigo text not null, descricao text,
    qtd numeric not null default 0, observacao text,
    criado_em timestamptz not null default now(), atualizado_em timestamptz not null default now(),
    unique (filial, codigo));
  alter table public.estoque_seguranca enable row level security;
  create policy seg_ler on public.estoque_seguranca for select to anon, authenticated using (true);
  create policy seg_incluir on public.estoque_seguranca for insert to anon, authenticated with check (true);
  create policy seg_alterar on public.estoque_seguranca for update to anon, authenticated using (true) with check (true);
  create policy seg_apagar on public.estoque_seguranca for delete to anon, authenticated using (true);
  grant select, insert, update, delete on public.estoque_seguranca to anon, authenticated;
  ```
- Layout (27/10): filtros numa linha só; situações da lista num **menu suspenso "Mostrar"** (antes pílulas); caixinhas de
  mobilização/admissional viraram o menu **Consumo** (todas / sem mobilização / sem admissional / sem os dois); texto "Como funciona"
  escondido no botão **ℹ️** do topo.
- Consumo/mês sem decimais; cobertura em **dias** (estoque ÷ saída por mês × 30) — 27/10, a pedido da Raissa.
- Prazo do grupo fixo no código (p80 SC→chegada em 2026): EPI 71 dias, fardamento 99 dias (`PRAZO`).
- Meta: média × prazo para **todos** (inclusive pontual, desde 27/10), ou as trocas previstas se forem maiores.
  Pontual: o maior pico do mês **sem mobilização** vira só o aviso amarelo "⚠ abaixo do pico" (pílula própria) quando
  estoque + pedido + SC + formulário < pico — não entra na compra (ex.: colete air bag Cascavel, pico 3 em jul/26, estoque 2).
  Veredito novo: "🚫 Recusado · estoque cobre".
- Situação: **Pedir agora** (estoque + a caminho + SC aberta + formulário < meta); **Já solicitado** (o estoque sozinho não chega,
  mas pedido a caminho, SC aberta ou formulário cobre — "Depende da entrega" foi juntado aqui em 27/10); Normal; Sem saída. Pílulas extras: zerados com saída, pedido atrasado,
  SC aberta, pode transferir (filial com estoque > 6 meses de consumo).
- **Trocas previstas** (26/10): `trocas_previstas(71, 99)` devolve, por filial × código, as trocas de itens pessoais que caem dentro do
  prazo do grupo (vencidas contam como hoje; item de vida curta conta mais de uma troca; no máximo 4 unidades por pessoa). Usa o
  **código/tamanho que a pessoa recebeu por último** e a filial da entrega mais recente dela. Número azul = a meta veio das trocas.
- **Botão "Vida útil e trocas"** no topo: pílulas Vencidas / Próximos 30 / 90 dias / Todas (lê `vw_trocas_pessoa` com `dias <= 90`,
  carrega depois do resto) e "Vida útil por item" (`mv_vida_util`, tamanhos juntos, faixa p25–p75). Busca aceita matrícula.
  Pessoa ativa = recebeu algo nos últimos 60 dias; troca atrasada mais que 1 vida útil sai da lista.
  Entregas não têm o nome do funcionário (o `solicitante` é o almoxarife) — só matrícula e CC.
- Próximas etapas combinadas: mínimos de itens críticos (NR-10/altura) por equipe, reserva de mobilização,
  grade de fardamento semestral, alerta de formulário não enviado, contratos com fornecedor (compras).

## los.html — Menu inicial
Página com os links para todas as telas. Sem banco de dados. Repaginada em 27/10 (mesmo visual do ruptura/estoque):
seções Ressuprimento (formulário, gerente, painel principal), Estoque (risco de ruptura, posição) e Compras e consumo (compras, fechamento).
**Manutenção de veículos foi apagada em 24/11/2026** (tela, sync_bens.py, tabela `bens` e a gravação do sync.py no projeto antigo).

## formulario.html — Solicitação de ressuprimento (almoxarife, sem login)
- Escolhe filial e CCs, mostra itens dos grupos permitidos (`cc_grupos`) com quantidade sugerida pelo
  consumo médio (`consumo_mensal`); cache de 4h no navegador (sessionStorage).
- Rascunho automático no navegador (localStorage).
- Envia pela função do banco `criar_solicitacao` (uma solicitação por CC). O **banco** grava a posição
  de estoque da filial (`estoque_sb2`) e a data no momento do envio.
- Textos digitados passam pelo gatilho `limpar_texto` (anti-XSS).
- Itens "MANUAL" (sem código) são permitidos.
- Pendência: não foi otimizado nem revisado a fundo.

## gerente.html → ver `docs/gerente.md`

## estoque.html — Posição de estoque (sem login)
- Aba **Posição**: baixa o `estoque_sb2` inteiro + `consumo_anual` inteiro a cada abertura.
- Aba **Comparativo** (por filial): baixa `itens` inteiro (38 mil linhas), `movimentos_entrada`,
  `mov_transf_env`, `mov_sd3_entrada` (TM 005/503/999), `mov_sd3_saida` (TM 501/499/001).
- Lê também `bases_status`, `sc_pedidos`, `pedidos_compra`, `consumo_anual`.
- Paginação sem `.order()` → pode pular/repetir linhas (mesmo problema já corrigido no index).
- Em 22/10 deu "statement timeout" quando vários syncs rodavam juntos (não era o RLS).
- **Pendência**: otimizar (ordem fixa na paginação, não baixar `itens` inteiro, cache).

## compras.html — Painel de compras (sem login)

**Aba "📈 Indicadores de meta" (16/12/2026)** — `compras_indicadores.js`, mesmo modelo da aba Indicadores de contratos (notas.html).
Lê a tabela `pedidos` (só as colunas usadas, desde o início do Histórico) ao abrir a aba. Mês = emissão do pedido; todos os status.
- **M02C21 Lead Time Médio de Compras** = média de `leadtime_dias` (aprovação da SC → emissão do pedido, do `upload_compras.py`);
  pedido sem SC fica fora. Conferido: out/2026 = 20,0 dias (igual ao sistema de indicadores). Meta padrão 18 dias (máximo).
- **M02C86 Elasticidade do Prazo de Pagamento** = prazo médio de pagamento em dias, ponderado pelo valor (`C7_TOTAL`), com os dias
  tirados do texto de `COND_PAG` (média das parcelas; à vista/antecipado = 0; % antecipado entra com 0; cartão N× = parcelas de 30 d;
  "N PARCELAS" fica fora). Sem meta ainda (mínimo). Metas ficam no navegador (localStorage `compras_ind_meta`).

**Compras rápido (06/11, no Preview)**: abertura não baixa mais 106 mil SCs + 27 mil pedidos. Solicitações/Pedidos/Indicadores vêm
do banco (`compras_resumo` com os filtros; listas `compras_lista_sc/ped` 20 por página; `compras_opcoes`), sobre as tabelas prontas
`mv_compras_sc`/`mv_compras_ped` (atualizadas no fim do `upload_compras.py` por `atualizar_compras()`). Detalhamento e Comparativo
ainda baixam a base inteira, só ao abrir a aba (2ª entrega: `vw_compras_detalhe` paginada + `mv_compras_mensal`). Detalhamento
agora amarra SC × pedido por **nº SC + filial**. "Top descrições" (campo inexistente) virou "Por Grupo de Produto".
- Baixa as tabelas `scs` (~105 mil linhas) e `pedidos` (~27 mil) **inteiras** a cada abertura, via REST
  (`sbGet`), e monta gráficos (Chart.js).
- Filtro de data padrão = últimos 12 meses, mas tudo é baixado.
- **Pendência**: reaplicar a versão "carrega só 12 meses e busca o resto sob demanda"
  (commits `f849d5d` e `8137792` no histórico do branch `claude/kind-volta-7vg1nq`), recriando antes os
  índices `idx_scs_emissao ("C1_EMISSAO","C1_NUM","C1_ITEM","C1_FILIAL")` e
  `idx_pedidos_emissao ("EMISSAO_PEDIDO","C7_NUM","C7_FILIAL")` — só depois que os syncs estiverem leves.

- **Aba Comparativo Mensal** (out/2026): ano × ano anterior, mês a mês, filtro de grupo/filial/tipo/status
  (padrão "só recebidos"). Lê a tabela `pedidos_grupo` (valores por pedido × grupo, separados pelo
  status de **cada item**, gerada pelo `upload_compras.py` a partir da `BEQ_LWH.dbo.LWHSC7010`).
  Sem essa tabela, usa `pedidos` e mostra aviso vermelho.
- Por que não usar só `pedidos`: o sync agrupa por pedido com `MAX(STATUS_PEDIDO)` e `MAX(C7_GRPPROD)` —
  pedido com itens eliminados por resíduo + 1 recebido vira "Recebido" com valor cheio
  (ex.: pedido 274748 filial 14: R$ 326 mil no site, R$ 5.950 recebidos de verdade).
- `scs.pedido_preco/pedido_total` vêm ×10 (o sync tira o ponto decimal de "5950.0") → aba Detalhamento.
- Paginação com `order` pela chave primária + aviso no topo se a carga vier incompleta.
- Validação no DBeaver: `BEQ_LWH.dbo.LWHSC7010` (C7_TOTAL é texto; usar `TRY_CAST(REPLACE(C7_TOTAL,',','.') AS DECIMAL(18,4))`,
  status do item em `STATUS_DESC`, grupo em `C7_GRPPROD`). Usuário raissa.carvalho não acessa `BEQ_DWH`.

## fechamento.html — Fechamento de consumo (com login Supabase Auth)
- Tabelas: `consumo_scp_resumo` (carga principal), `consumo_scp`, `mov_sd3_001` (devoluções), `centros_custo`,
  `filiais`, `sync_log`, `justificativas_consumo` (grava justificativas + `atualizado_por`).
- Cache no navegador (localStorage) renovado automaticamente quando o `sync_log` (consumo_scp) muda; botão
  **↻ Atualizar dados** descarta o cache.
- Devoluções e Comparativo buscam o `mov_sd3_001` página por página (antes cortava em 1000 linhas; há meses com 1.394).
- Filtro de filial montado a partir dos dados + nomes da tabela `filiais`.
- `login_fechamento.html` removido (era um segundo login que só redirecionava).
- Pendente (SQL no SQL Editor): RLS em `justificativas_consumo` — só usuários logados leem/gravam.
- **Fonte do consumo = SCP** (`LWHSCP001`, solicitação ao armazém). Conferido em 05/11 no DBeaver: status E, entregue = pedido.
  Campos úteis: `CP_YCUSTD` = **valor total da linha** (não é unitário — `qtd × CP_YCUSTD` dá errado), `CP_YMAT` matrícula de quem
  recebeu, `CP_YFILMAT` filial do funcionário, `CP_YMOTIVO` (1 perda, 2 roubo, 3 desgaste, 4 defeito, 5 admissional, 6 mal uso,
  7 manutenção, 8 transferência, 9 consumo, A mobilização, C complementação), `CP_SOLICIT` quem lançou. O **CC vem da matrícula**.
- No DBeaver use o nome completo `BEQ_LWH.dbo.LWHSCP001` (o script abre no banco `master`). Cadastro de CC: `BEQ_LWH.dbo.LWHCTT001`,
  colunas `[Centro de Custo]` (com espaços no fim → `RTRIM`) e `[Descrição]`.
- **Caso Brumado Out/26** (CC 142070101 = R$ 852 mil, igual ao Protheus): R$ 659 mil saíram do estoque de **Livramento (filial 42)**
  para funcionários da **filial 44**, quase tudo admissional; 7 matrículas somam R$ 439 mil de **kits coletivos de equipe** (ex.: SCP
  001205 de 22/10, R$ 129,6 mil de material de linha viva na matrícula 023546). Falhas de processo: retirada em outra filial sem
  transferência; kit de equipe lançado como admissional numa pessoa. Justificativas curtas do Top 8 de Out/26 foram passadas no chat.

## manutencao.html — apagada em 24/11/2026
- Usava outro projeto Supabase (`vvwtqbehfwrgcmbjdniu`, fora da conta do ressuprimento). Apagar esse projeto é feito
  direto na conta dele (Settings → General → Delete project).

## hospedagem.html — Hospedagem e Passagem (dez/2026, com login, painel "hospedagem")
Substitui a "PLANILHA DE ACOMPANHAMENTO DE HOSPEDAGEM E PASSAGEM – SETOR DE CONTRATO" (aposentada em 07/12/2026).
**A planilha do GLPI é a mãe**: uma tabela só, sem abas; cada linha é um chamado do GLPI aberto desde 01/01/2025 × pedido/SP ligado
(chamado com 2 pedidos = 2 linhas; sem pedido = 1 linha com "digite o pedido"). Ao lado vêm as colunas da planilha antiga, do Protheus.
Ligação chamado → pedido: número do chamado em `hosp_ajuste.chamado` do pedido (carga da planilha antiga), na observação do pedido
(C7_OBS) ou no histórico do título (E2_HIST); ou o pedido digitado na linha do chamado (`hosp_ajuste.pedido`, chave `G|id`;
aceita "274685", "13/274685", vários separados por espaço). Forma de pagamento, e-mail e observação são editáveis. Período (De/Até,
calendário) pela data de abertura do chamado; abre do dia 1 do mês do chamado mais recente até hoje. Exporta para Excel.
Nota: a do Protheus (SD1 por D1_PEDIDO; todas as notas do pedido). Coluna "NFe Master": a nota do pedido no `nfe_master` (qualquer
modelo, menos canceladas): 1) com nota lançada, pelo CNPJ + número da nota (de preferência na mesma filial); 2) sem achar pelo número,
ou sem nota lançada: mesmo CNPJ, mesma filial, mesmo valor do pedido ou da nota (±0,02), emitida de 45 dias antes a 90 depois do pedido
(há pedido feito depois da estadia); nota já lançada em outro pedido não conta; cada nota vai para um pedido só (data mais próxima).
Sem nota lançada e achada pelo valor → "NFS-e nº chegou · falta lançar". Solicitações de pagamento (SP) não entram.
- Banco: `docs/sql/hospedagem.sql` (hosp_pedidos, hosp_titulos, glpi_chamados, hosp_cc_contrato, hosp_ajuste; RLS por `tem_acesso('hospedagem')`).
- `scripts/sync_hospedagem.py` (maestro: 08:40, 12:40, 17:40): SC7 dos produtos 700000010 hotelaria, 700000140 passagem rodoviária,
  700000139 passagem aérea + PEDIDOS_SCS + SD1 (D1_PEDIDO) + SA2; SE2 ligado por "PC: nº" no E2_HIST, pela nota do pedido, ou como
  solicitação de pagamento (E2_ORIGEM ≠ MATA100 de fornecedor de hospedagem / palavra-chave no histórico / natureza em NATUREZAS /
  número já marcado no painel). Impostos (TX, ISS, INS, IR-...) ficam de fora.
- `scripts/upload_glpi.py` (maestro: 08:30, 12:30, 17:30): planilha mais nova da pasta `PASTA_GLPI` (configurar no começo do arquivo);
  grava por ID ("64 186" → 64186), hóspede e data tirados do título, prazo e % de "Tempo para solução + Progresso".
- Regras da tela: pagamento PAGO (saldo 0) / PARCIAL / VENCIDO / A VENCER / SEM TÍTULO; ANTECIPADO quando a condição tem
  ANTECIP/VISTA/CARTÃO, há título PA ou a baixa foi antes da nota; status do Protheus LANÇADA (tem nota) / PENDENTE LANÇAMENTO /
  CANCELADO; chamado = o digitado ou números de 5–6 dígitos da observação do pedido / histórico do título que existem no GLPI.
- Carga inicial (07/12/2026): CC/contratos e os campos manuais da planilha de 30/11/2026 (175 linhas; chave `P|filial|pedido`
  ou `T|filial|número do título`, sem zeros à esquerda).

## cavas.html — Sistema de cavas (dez/2026, com login, painel "cavas")
Duas planilhas são enviadas pela própria tela (Excel ou CSV), com prévia das colunas antes de gravar:
- **Produção**: OT, período, quantidade e empresa (região e valor são opcionais).
- **Faturamento**: obra (= OT), janela de faturamento, quantidade, valor líquido e serviço (coluna "texto"). Vem com todos os serviços;
  entram só os marcados na prévia. Padrão: "ESCAV ROCHA" (103). "ESCAVAÇÃO COM EQUIPE/EQPTO ESPECIAL" (708) vem desmarcado.
- Os cabeçalhos dos exemplos vieram sem a letra R (EMPESA, PEIODO, OBA); a leitura aceita com e sem.
- Cruzamento pela OT em qualquer mês, porque o faturamento sai depois da produção (há opção "no mesmo mês"). OT com duas empresas
  aparece junta ("A + B"), já que o faturamento não traz a empresa.
- Reenvio do mesmo período: "trocar" (o envio novo vale no lugar dos anteriores nesses meses, sem apagar) ou "somar". Remover o envio
  novo faz o anterior voltar a valer.
- **Tela de análise** (parte de cima): filtros de período (mês, ano ou entre dois meses), região e fornecedor valem para a tela toda, inclusive o tabelão.
  Mostra os indicadores, a produção por mês, por região e por fornecedor (faturado × falta faturar), há quanto tempo falta faturar e as OTs
  com mais cavas a faturar (a lista completa sai em Excel). Clicar em um mês, região ou fornecedor filtra. Tudo sai das linhas do tabelão.
- **Tabelão** (abaixo da análise; rola dentro da própria caixa, com cabeçalho e total fixos): uma linha por mês de produção × região × fornecedor (= empresa da produção). Faturadas = o que o
  faturamento quita das OTs daquela linha, do mês mais antigo para o mais novo, sem passar do produzido; pendentes = produzidas − faturadas.
  Nota Fornecedor, N° NF e a cor verde são preenchidos à mão na tela (`cavas_notas`).
- Banco: `docs/sql/cavas.sql` (`cavas_envios`, `cavas_linhas`, `cavas_notas`, função `cavas_enviar`).
