# Ressuprimento B&Q — Visão geral (leia primeiro)

Atualizado em 10/11/2026. Este arquivo resume o sistema, as regras de trabalho e tudo o que já foi
mudado no banco. Os detalhes de cada tela estão nos outros arquivos desta pasta:
`index.md`, `gerente.md`, `mobilizacao.md`, `outras-telas.md` (formulário, estoque, compras,
fechamento, menu), `syncs.md` e `nfe-master.md` (Notas Fiscais / Recebimento).

## Como falar comigo (Raissa)
- Sou especialista em suprimentos, **não sou programadora**. Explique em português simples.
- Economize créditos: respostas diretas, sem rodeios.
- **Nunca** altere ou apague dados sem me mostrar antes e eu dizer "pode".
- Sempre que mudar algo no banco, me dê também o SQL de **desfazer**.
- **Sempre me pergunte antes de publicar** (merge no `main`), mesmo que eu já tenha dito "pode" para outra coisa.

## O sistema
Páginas HTML + JavaScript puro, hospedadas no **Vercel**, com banco **Supabase**
(projeto `eugefrjckrxisfpizkjb`). Dados do Protheus chegam por scripts **Python** que rodam no
meu computador (`C:\painel-protheus`) usando a chave `service_role`.

| Página | Para quê | Login |
|---|---|---|
| `index.html` | Painel master: solicitações, acompanhamento, mobilização, consolidados, Visão Gerentes, configurações | Sim (admin / somente visualização pela tabela `perfis_usuario`) |
| `fardamento.html` | Fardamento — compra × consumo (abre na aba 👕 Fardamento do `index.html`): pedidos por mês com status SC/PC, consumo, a chegar, compra trimestral/semestral líquida, estoque, pop-up do rateio por CC e Excel de SC (tipo 006). Estoque aceita contagem manual (`farda_estoque_manual`, ✎ na célula; 18/11: inventário Matriz armazém 01, 15 itens ENEL — `docs/sql/farda_estoque_manual.sql`) | Não (chave pública; dentro do painel, que tem login) |
| `gerente.html` | Link dos gerentes: avaliar solicitações dos seus CCs (admin em `perfis_usuario` vê todos os CCs, desde 13/11) | Sim |
| `formulario.html` | Almoxarife pede material | Não |
| `abrir-sc.html` | Abrir SC (18/11): filial, matrícula (nome e CC automáticos pela tabela `funcionarios`, sync `sync_funcionarios.py` da LWHSRA001; sem ela, usa `descontos_epi`), itens com busca na descrição (`sc_buscar_itens`), código automático, qtd e observação. Cada envio gera um nº (`sc_abertura` + `sc_abertura_itens`, só por função). Aba "Formulários enviados" e Excel de importação (tipo 004). Mostra item bloqueado/ativo (`itens_bloqueio`, sync `sync_itens_bloqueio.py` da SB1/B1_MSBLQL), observação do 1º item com link "Replicar para os demais itens", confirmação antes de enviar e campos sempre em branco (não lembra o último solicitante). SQL: `docs/sql/abrir_sc.sql` | Não (link separado, fora do menu) |
| `estoque.html`, `compras.html` | Painéis de consulta | Não |
| `fechamento.html` (+ `login_fechamento.html`) | Fechamento de consumo | Sim |
| `ruptura.html` | Risco de ruptura (EPI/fardamento por filial) | Sim (desde 29/10, mesmo login do Painel principal) |
| `notas.html` / `recebimento.html` | Notas Fiscais do NFe Master (setor, entrega prevista, cruzamento SD1 pela `mv_nfe_sd1`) e Recebimento do almoxarifado | Sim (publicado; `mv_nfe_sd1` desde 04/11) |
| `notas.html?aba=sla` | SLA de lançamento (emissão → pré-nota → lançamento) | Sim (publicado) |
| `notas.html` (Matriz → top 30) | Pop-up do fornecedor: coluna "Baixa do título" (data da última baixa quando todas as parcelas estão pagas; em branco sem baixa; "parcial em" se falta parcela; fatura FINA290 vale a baixa da fatura). View `nfe_baixa` ← `titulos_nf` (`scripts/sync_titulos_nf.py`, SE2 E2_ORIGEM=MATA100 desde 2025, maestro 07:50 e 13:50; `docs/sql/titulos_nf.sql`) | Precisa rodar o sync |
| `separacao.html` | Separação de mobilização: equipe confere Tem/Não tem, qtd e patrimônios; grava em `mobilizacao_estoque` (coluna Estoque do card) | Sim — **no Preview, esperando "pode"** |
| `cavas.html` | Sistema de cavas: envia a planilha de produção e a de faturamento e cruza pela OT (ver `outras-telas.md`) | Sim (painel `cavas` em Acessos) |
| `los.html` | Menu de sistemas (portal) — inclui link externo "Consulta de bens" (não é nosso, não mexer) | Não |

Visual padrão (29/10): `padrao.css` + logo `logo-bq.png` / `logo-bq-branco.png` em todas as telas.

## Como trabalhamos (fluxo seguro)
1. Mudança de código vai no branch de trabalho do chat (ex.: `claude/inspiring-brahmagupta-d8c2yf`) → abre PR no GitHub.
   Para publicar **só uma parte**, cria-se um branch temporário a partir do `main` com `cherry-pick` do commit (ex.: `claude/totalizador`).
2. O Vercel gera um **Preview** do PR. Eu testo lá.
3. Só com meu **"pode"** faz o Merge no `main` (site oficial).
4. **Depois do Merge, confira no GitHub se os commits realmente entraram no `main`.**
   (Já aconteceu de um PR ter sido publicado antes de receber as últimas mudanças.)
5. Teste no navegador headless (Playwright/Chromium) antes de enviar, com dados de exemplo.

**Atenção:** o Preview usa o **mesmo banco** do site oficial — só o código é separado.

**Atenção 2:** comandos que criam tabela / ligam RLS **travam pelo conector Supabase** (timeout de
60s). Para esses, me passe o SQL para eu rodar no **SQL Editor**.

## Mudanças já feitas no banco
| O quê | Detalhe | Desfazer |
|---|---|---|
| Funções `truncate_*`, `trocar_consumo_mensal`, `congelar_mes_anterior` | Só `service_role` pode executar (antes qualquer um) | `grant execute ... to anon, authenticated` |
| Limpeza de texto (anti-XSS) | Gatilhos `limpar_texto` em `solicitacoes` e `solicitacao_itens` trocam `< > "` por `‹ › ”` (descrição: só `< >`) | `drop trigger limpar_texto on ...` |
| `pedidos_redefinicao` | Constraint `email_valido` | `drop constraint email_valido` |
| `gerentes_cc` | Unique `(email, cc)` | `drop constraint gerentes_cc_email_cc_key` |
| `solicitacao_itens` | Colunas `qtd_gerente`, `master_alterado_por`, `master_alterado_em` | — |
| `solicitacoes` | Coluna `grupo_envio` (junta cards: ALAGOINHAS / RIBEIRA-DO-POMBAL / PAULO-AFONSO-2026-10) | `update ... set grupo_envio=null` |
| `rascunhos_gerente` | Rascunho do gerente no servidor, com RLS (cada um vê o seu) | `drop table` |
| `criar_solicitacao` | O **banco** grava a posição de estoque da filial e a data no envio (não confia no formulário) | versão antiga no histórico do chat |
| `ultimo_preco_compra(text[])` | Último preço de compra (pedido mais recente, ignora rejeitados) | `drop function` |
| Índices | `idx_sol_itens_solicitacao`, `idx_consumo_mensal_cc` | `drop index` |
| Índices da compras | `idx_scs_emissao`, `idx_pedidos_emissao` foram **removidos** (pesavam nos syncs) | — |
| RLS fase A | 19 tabelas do Protheus: leitura pública, escrita só `service_role` (estoque_sb2, consumo_*, mov_*, movimentos_entrada, pedidos_compra, sc_pedidos, sc_pedidos_v2, scs, pedidos, filiais, sync_log, aprovadores_pcs) | `alter table ... disable row level security` |
| `solicitacoes.atualizado_por` | E-mail de quem atualizou por último (gerente ou master); aparece no card "↻ atualizado dd/mm hh:mm · nome" (26/10) | `alter table public.solicitacoes drop column atualizado_por` |
| `justificativas_consumo` | RLS ligado (26/10): só `authenticated` lê/insere/altera; coluna `atualizado_por` | `alter table ... disable row level security` + `drop policy` + `drop column atualizado_por` |
| `pedidos_grupo` | Valor por pedido × grupo pelo status de cada item (Comparativo Mensal). RLS: leitura pública, escrita só `service_role`. Alimentada por `sync_pedidos_grupo` no `upload_compras.py` (23/10) | `drop table public.pedidos_grupo` |
| Solicitação nº 655 | Lançada a pedido da Raissa a partir da planilha de Baturité (Kauan, CC 141080101, 107 itens) | `delete` em `solicitacao_itens` e `solicitacoes` id 655 |
| Vida útil e trocas (26/10) | Função `familia_item(texto)` (junta tamanhos: tira "Nº 42", "TAM M", "- G"); visões materializadas `mv_vida_util` (vida útil por item = mediana entre trocas da mesma pessoa, motivos 3/4/9) e `mv_trocas_pessoa` (última entrega e próxima troca por matrícula × item pessoal); visão `vw_trocas_pessoa` (só pessoas ativas e sem atraso maior que 1 vida útil); função `trocas_previstas(dias_epi, dias_fard)` (usada no painel de ruptura); `atualizar_vida_util()` (recalcula; só `service_role`) | `drop function trocas_previstas(int,int), atualizar_vida_util(); drop view vw_trocas_pessoa; drop materialized view mv_trocas_pessoa, mv_vida_util; drop function familia_item(text);` |
| `consumo_por_motivo(mes_ini, motivos[])` (27/10) | Soma do `consumo_scp` por filial × produto × mês × motivo (o ruptura usa para tirar MOBILIZAÇÃO/ADMISSIONAL do consumo). Só leitura | `drop function consumo_por_motivo(text,text[]);` |
| `estoque_seguranca` (27/10, **Raissa roda no SQL Editor**) | Itens marcados no `ruptura.html` (🛡️): filial, código, descrição, qtd de segurança, observação. RLS: leitura e gravação pela página (sem login) | `drop table public.estoque_seguranca;` |
| `incluir_item_ruptura(solicitacao_id, codigo, qtd)` (27/10) | Botão "➕ Incluir/Ajustar no formulário" do ruptura. Só formulário sem SC e status pendente/aguardando_master; inclui (almoxarife **vazio** — com 0 o card do Painel principal esconde o item —, sugestão 0) ou ajusta a final; item fica **aprovado**, `master_alterado_por = 'painel ruptura'`. Testada com transação desfeita | `drop function incluir_item_ruptura(bigint,text,numeric);` |
| `mobilizacoes.criado_em` | **Ainda sem default** — rodar `alter table public.mobilizacoes alter column criado_em set default now();` | — |

| Mobilização: `mobilizacoes.grupo` (28/10) | Agrupa os cards na tela inicial (ENEL SP, BRUMADO…). Grupo que começa com "OCULTO" fica escondido | `alter table mobilizacoes drop column grupo` |
| `mobilizacao_scs` RLS (28/10) | Tinha RLS ligado sem regra (SCs "sumiram"). Criadas policies ler/incluir/alterar/remover p/ anon e authenticated | `drop policy mob_scs_*` |
| Mobilização: ids (28/10) | `mobilizacao_scs/itens/estoque` tinham perdido o default do `id` (linhas novas sem id). Recriadas sequências, ids preenchidos, PKs e unique `(mobilizacao_id, codigo)` no estoque | ver SQL de desfazer no histórico (drop pkey/default) |
| Mobilização ENEL SP (28/10) | Card #45 "1ª ONDA FARDAMENTOS E BOTAS" (SC 000115); estoque da Construção #39 zerado e passado à LV #41 (backup `bkp_mob_estoque_20261027`); #27/#28 no grupo OCULTO | — |
| NFe Master (29/10) | Tabelas `nfe_master`, `nfe_master_itens`, `fornecedor_setor`, `nfe_setor`, view `vw_nfe_sd1` + índice `movimentos_entrada_nota`. **Falta criar `nfe_fluxo`**. SQL de tudo em `nfe-master.md` | ver `nfe-master.md` |
| Estoque: armazém 02 fora (04/11) | `criar_solicitacao` não soma o armazém 02 nas filiais 13/14/15. Telas (formulário, popup de estoque, ruptura) usam `ARM_FORA_CALC`. Solicitações #620/#622/#623 recalculadas (backup `backup_estoque_ribeira_2026_11_04`) | recriar a função sem a linha `and not (...)`; `update ... from backup_estoque_ribeira_2026_11_04` |
| Estoque Livramento/Brumado/Garanhuns (04/11) | #641/#642/#646/#648 estavam sem posição de estoque; preenchidas com o estoque de 04/11 | `update solicitacao_itens set estoque_filial=null, estoque_filial_data=null where solicitacao_id in (641,642,646,648)` |
| Master × almoxarife (04/11) | Correção: o master guarda a qtd do almoxarife em `qtd_almoxarife` antes de alterar. Antes disso, 15 solicitações pendentes perderam o original (609/610/612, 627–634, 644, 648, 655, 656) | — |

| Separação de mobilização (04/11, **Raissa rodou**) | `mobilizacao_estoque` + `disponivel`, `patrimonios`, `observacao`, `separado_por`, `separado_em`; `mobilizacoes` + `sep_status` (pendente/em_separacao/concluida), `sep_operador`, `sep_concluida_em` | `alter table ... drop column ...` (ver chat de 04/11) |
| `mv_nfe_sd1` (29/10, refresh 04/11) | Visão materializada do cruzamento NFe × SD1 + função `atualizar_nfe_sd1()` (só service_role), chamada pelo `sync_nfe_master.py` novo | `drop function atualizar_nfe_sd1(); drop materialized view mv_nfe_sd1;` |

| SLA das Notas (05–06/11) | `movimentos_entrada` + `loja`, `dtdigit`, `chave_nfe`, `fornecedor_cnpj`; `vw_nfe_sd1`/`mv_nfe_sd1` refeitas para todas as notas (amarração chave → filial+nota+série+emissão+CNPJ → filial+nota+série+emissão; coluna `amarracao`); `nfe_master.prenota` | ver `nfe-master.md` |
| Mobilização: excluir sem apagar (05/11) | `mobilizacao_itens` + `excluido`, `excluido_por`, `excluido_em`, `motivo_exclusao`; 6 itens da #42 riscados (SC 124 eliminados) | `alter table ... drop column ...` |
| Compras rápido (06/11) | `mv_compras_sc`, `mv_compras_ped`, funções `compras_resumo`, `compras_lista_sc`, `compras_lista_ped`, `compras_opcoes`, `atualizar_compras` (só service_role) | fim de `docs/sql/compras_resumo.sql` |

| Estoque central (09/11) | `solicitacao_itens.qtd_estoque_central` | ver Estado em 10/11 |
| Gerente que avaliou (09/11) | `solicitacoes.gerente_por`, `gerente_em` | `alter table solicitacoes drop column gerente_por, drop column gerente_em;` |
| Faturamento (09/11) | `faturamento_sf2`, função `faturamento_mensal` | fim de `docs/sql/faturamento.sql` |
| Descontos — segurança (13/11, aplicado) | `descontos_decisao_hist` (histórico de toda mudança, com lote), `descontos_exportacao`, coluna `descontos_decisao.lote`, gatilhos `descontos_decisao_guarda` (só admin muda a decisão final; gerente só responde nos CCs dele; quem gravou = login) e `descontos_decisao_log`; `gerentes_cc` só admin altera | fim de `docs/sql/descontos_seguranca.sql` |
| Pedido recebido à mão (16/11, aplicado) | `pedidos_recebido_manual` (filial + pedido) + gatilho em `sc_pedidos_v2` que mantém "Recebido" mesmo quando o sync regrava Pendente/Em aprovação. Marcados: filial 39 — 000269, 000235, 000270 | `docs/sql/pedidos_recebido_manual.sql` |
| Fardamento — `fardamento.html` (16/11, aplicado; saiu do Compras e foi para o Ressuprimento) | SC com rateio: `mv_farda_cons_cc` + `farda_rateio(ano)`; `mv_farda_compra` (filial × SKU × mês × status SC/PC), `mv_farda_cons` (consumo filial × SKU × mês), função `farda_compra(ano)`; `atualizar_compras()` atualiza | `docs/sql/farda_compra.sql` |
| Sistema de cavas (29/12) | Tabelas novas `cavas_envios`, `cavas_linhas` e `cavas_notas` (RLS por `acesso_nivel('cavas')`) + função `cavas_enviar` | fim de `docs/sql/cavas.sql` |
| Comparativo rápido (09/11) | `mv_compras_cmp`, `compras_cmp_base`, `compras_cmp_opcoes`; `atualizar_compras` atualiza as 3 | fim de `docs/sql/compras_comparativo.sql` |

### Backups guardados
`backup_mobilizacoes_2026_10_22`, `backup_mobilizacao_itens_2026_10_22`, `backup_mobilizacao_scs_2026_10_22`
(mobilizações #31–35), `backup_estoque_ribeira_2026_11_04` (estoque no envio das solicitações #620/#622/#623, RLS ligado), `backup_mob_36_37_*` (mobilizações de teste #36 e #37) e `backup_mob_40_43_2026_10_27_*`
(SKY #40 e #43 antes de antecipar 1 equipe, 27/10).

## Syncs alterados no computador da Raissa (26/10)
- `upload_compras.py`: grava `pedidos_grupo` (valor por pedido × grupo pelo status de cada item) e corrige
  `scs.pedido_preco/pedido_total` (antes ×10). Backup: `upload_compras_BACKUP.py`.
- `sync_movmult.py` (devoluções `mov_sd3_001`): só regrava mês atual/anterior não congelado — meses em
  `meses_congelados` ficam fixos (igual ao `sync_consumo_scp.py`). Backup: `sync_movmult_BACKUP.py`.
- Congelamento: `sync_consumo_scp.py` chama `congelar_mes_anterior` no 1º sync dos dias 1–5 do mês.
- **29/10** `upload_compras.py`: pedido sem grupo (C7_GRPPROD vazio no Protheus) pega o grupo da SC ligada, em `pedidos`
  e `pedidos_grupo`. Cópia em `scripts/upload_compras.py` (sem senhas). Resultado: 0 pedidos "sem grupo".
- **29/10** novo `sync_nfe_master.py` (NFe Master → `nfe_master` e `nfe_master_itens`), cópia em `scripts/`.
  1ª carga desde 01/01/2025; depois revisa 3 dias. `--loop` = a cada 30 min. Senha do usuário `nfe_leitura`
  trocada pela Raissa em 29/10.

- **01/12/2026** `sync_consumo_scp.py`: o mês anterior fica **aberto do dia 1 ao 5** (recarregado em toda rodada) e só congela
  a partir do dia 6. Antes congelava no dia 1 **antes** de carregar — nov/2026 congelou sem 132 linhas (R$ 43,9 mil, quase tudo de
  30/11). Novembro foi descongelado (`delete from meses_congelados where mes='202611'`) e recarregado: 7.926 linhas, bate com o
  DBeaver. Backup: `backup_consumo_scp_2026_11`, `backup_consumo_scp_resumo_2026_11`. Cópia sem senhas em `scripts/`.
  Conferência: `CP_YCUSTD` é o **valor total da linha** (confirmado), o painel usa ele direto.

## Bibliotecas
- Supabase JS servido pelo próprio site: `vendor/supabase-2.118.0.js` (o jsdelivr falhou em 26/10).
  Não voltar a usar `cdn.jsdelivr.net`.

## Pendências (em ordem sugerida)
00. **Estado em 10/11** — publicado em 09–10/11 (PRs #63–#67):
    **Estoque central** (`estoque-central.html`, fora do menu): cola a lista do estoque, simula e grava em
    `solicitacao_itens.qtd_estoque_central`, descontando da quantidade do Almoxarifado Matriz. Ordem: CE (Metrô Baturité,
    Maracanaú, Caucaia, Cascavel, Horizonte + Obras Atlântico/Norte) → RN (TEC Oeste/Alto Oeste) → Bahia → demais CE/RN.
    1ª carga 09/11: 912 un., 197 itens. Desfazer: `update solicitacao_itens set quantidade = quantidade + qtd_estoque_central,
    qtd_estoque_central = null where qtd_estoque_central is not null;`
    **Painel – Solicitações**: coluna Estoque central; cards do topo em cascata (pedido → gerentes → Almoxarifado Matriz →
    estoque central → a comprar); "master" virou "Almoxarifado Matriz" nas telas; custo sem custo na filial = preço do cadastro
    (`itens.preco`); itens antigos sem `qtd_almoxarife` usam quantidade + estoque central (`_qAlm`). Tela do gerente grava
    `solicitacoes.gerente_por/gerente_em`.
    **Compras rápido** publicado (resumo, listas e Comparativo no banco: `mv_compras_sc/ped/cmp`, `docs/sql/compras_*.sql`) +
    **faturamento** SF2 (`LWHSF2001`, colunas Filial/Documento/Emissao/VlrBruto; 1 linha por nota, exceto filial 37 que repete o total da nota em cada item — o sync conta 1 vez, corrigido 13/11) em `faturamento_sf2`
    via `sync_faturamento.py`; barra verde atrás de cada mês. Pedidos voltaram a atualizar (09/11).
    **Menu**: um só card de Notas fiscais (recebimento e SLA dentro); Separação de mobilização publicada.
    `iniciar_syncs.bat` com 30 s entre os syncs + NFe Master `--loop` + faturamento. Usuário `nfe_leitura` tem limite de
    conexões: desconectar o DBeaver do nfemaster quando não usar.
00a. **Estado em 08/11** — publicado de 05 a 07/11 (PRs #50–#62): Notas com `mv_nfe_sd1`; alerta "Paradas há 5+ dias";
    Recebimento por filial pelo link (`/recebimento.html?filial=42`); filtros de seleção múltipla nas Notas; aba **SLA de lançamento**
    (emissão → **pré-nota** → lançamento SD1; meta do fiscal 2 dias úteis; linha piscando; card no menu `/notas.html?aba=sla`);
    Mobilização: data de entrega salva de verdade + legenda em dia/atrasada/reprogramada, lixinho risca o item (fora do %), PC
    eliminado por resíduo aparece riscado na lista; Painel: sessão inválida volta ao login e trocar senha pede a senha atual.
    **No Preview, esperando "pode"**: Compras rápido (1ª entrega: Solicitações/Pedidos/Indicadores calculados no banco —
    `docs/sql/compras_resumo.sql`, **já rodado**); tela `separacao.html`; marcar as 20 mobilizações atuais como concluídas.
    **Urgente — pedidos parados desde 29/10/2026**: a tabela `BEQ_LWH.dbo.LWHSC7010` voltou a ter só até 29/10/2024 (113.750
    linhas); a visão `PEDIDOS_SCS` (filtra C7_EMISSAO >= 20250101) e `scs_x_pedidos` vêm vazias → `upload_compras.py` não traz
    pedidos novos e `pedidos_grupo` fica vazia. O `sync_sc_pedidos_v2.py` continua com pedidos até 05/11 (outra fonte): **pedir à
    Raissa o FROM dele** e passar o `upload_compras.py` para a mesma fonte; mensagem para a TI já foi passada. Cadastro de
    fornecedor é `LWHSA2001` (com A2_CGC) — dá para trazer o CNPJ no sync de entradas.
    **Segurança (06/11)**: o usuário da Raissa foi apagado e recriado (novo id `18ba11f9…`); sessões derrubadas. Falta no Supabase:
    Authentication → URL Configuration → **Site URL** ainda é `http://localhost:3000` (links de e-mail não abrem). Não compartilhar
    magic link / endereço com `#access_token`. Senha forte.
00b. **Estado em 05/11** — publicado de 03 a 05/11: Comparativo do Compras com filtro de CC e várias filiais (PR #44); totais
    almoxarife/gerente/master no card e no topo das Solicitações (PRs #45, #48); master não apaga mais a qtd do almoxarife (PR #46);
    armazém 02 fora do cálculo nas filiais 13/14/15 (PR #47); Excel das Solicitações (PR #49); Notas com `mv_nfe_sd1` (PR #50).
    **Esperando "pode"**: publicar `separacao.html` (+ card no menu) e marcar as 20 mobilizações atuais como concluídas
    (`sep_operador = 'lançado antes da tela de separação'`). **Esperando a Raissa**: (a) trocar o `sync_nfe_master.py` no PC;
    (b) rodar `upload_compras.py` — a `pedidos_grupo` estava **vazia** em 04/11 e o Comparativo caiu no cálculo por pedido inteiro;
    (c) respostas sobre **ressuprimento na tela de Separação** (quais solicitações, de que estoque sai, se desconta da compra);
    (d) números originais do almoxarife das solicitações alteradas pelo master antes da correção (609/610/612 Gustavo; 627–634 Daniel Ramos;
    656, 655, 607, 644, 648) — ela vai pedir aos almoxarifes; montar SQL para gravar em `qtd_almoxarife`.
    **Ideias oferecidas**: Fechamento separar "equipe nova" (admissional + mobilização) de "rotina" no Top estouros; botão "ver saídas"
    por CC com Excel; alertas na Auditoria (saída fora da filial do funcionário; admissional > R$ 15 mil por matrícula) — precisa
    trazer `CP_YFILMAT`/`CP_YMAT` no sync do consumo. Comparar browser do Protheus × painel por filial (Matriz, Sobral, Ribeira e
    Itapipoca diferem; Livramento e Brumado batem) — falta a Raissa dizer os filtros do browser.
00a. **Estado em 29/10** — publicado hoje: popup de estoque por armazém no Painel principal (PR #41); Compras sem travar
    (paginação keyset + contagem estimada), clique no mês, filtro de mobilização e tabela por filial no Comparativo Mensal
    (PR #42, números validados no DBeaver). **No Preview, esperando "pode"**: Notas Fiscais + Recebimento (PR #40, branch
    `claude/inspiring-brahmagupta-d8c2yf`) — antes, rodar o SQL da `nfe_fluxo`. **Próximos combinados**: tabela por centro
    de custo ao lado da por filial (Comparativo; `pedidos` tem `C7_CC`, falta pôr na carga, e `centros_custo` p/ nome);
    decidir se "SERVIÇO DE MOBILIZAÇÃO DE GERADOR" conta como mobilização; tabelas de resumo no Supabase p/ o Compras abrir
    rápido; Notas: coluna "Etapa" com tempo em cada setor (Compras → Almoxarifado → Fiscal → Lançada), restringir almoxarife
    à filial, trazer F1_CHVNFE e D1_DTDIGIT na SD1 (cruzamento exato e data do lançamento).
0. **Painel Risco de Ruptura v2 — publicado em 27/10 (PR #28, que inclui o #27)**. Falta: rodar o SQL da `estoque_seguranca` (ver `outras-telas.md`). **Vida útil e trocas — FEITO em 26/10**: aba "Vida útil e trocas" no `ruptura.html` e trocas previstas
   entrando na meta do ruptura. **Falta**: (a) o recálculo — a vida útil e as próximas trocas ficam paradas na foto de 26/10 até rodar
   `atualizar_vida_util()`. Opção 1: no fim do `sync_entregas.py` acrescentar `supabase.rpc('atualizar_vida_util').execute()`.
   Opção 2: ligar o agendador do banco (SQL Editor): `create extension if not exists pg_cron;` e
   `select cron.schedule('vida_util','30 9 * * *','select public.atualizar_vida_util()');` (06:30 de Brasília; desfazer: `select cron.unschedule('vida_util');`).
   (b) vida útil padrão cadastrável (tabela para a Raissa corrigir a vida útil de um item à mão). (c) lista de itens pessoais é por palavra
   (fardamento inteiro + LUVA, BOTA, TENIS, CALCA, CAMISA, OCULOS, BALACLAVA, PERNEIRA, CARNEIRA, CAPUZ, CAPACETE, CAPA DE CHUVA, MASCARA,
   PROTETOR SOLAR/LABIAL/AURICULAR/FACIAL, MANGA DE BORRACHA, KIT EPI cinto/talabarte/trava-quedas) — revisar com a Raissa.
   Anotações antigas desta pendência (combinado em 26/10): a tabela `entregas_almoxarife`
   tem entregas por matrícula (só desde 03/08/2026). Pedir à Raissa o `sync_entregas.py` para trazer desde 2025;
   calcular vida útil por item (mediana entre trocas da mesma pessoa, motivos 3/4/9) + vida útil padrão cadastrável;
   próxima troca por pessoa; trocas previstas 90 dias por filial×item alimentando o painel de ruptura; trocas vencidas.
   **Histórico carregado em 26/10** (`sync_entregas.py --desde 20250101`): 219.577 entregas, jan/2025–out/2026, 5.521 pessoas.
   Vida útil (mediana, motivos 3/4/9): luva vaqueta 23 d; luva cobertura 74 d; óculos fumê 118 d; balaclava 148 d;
   calça/camisa retardante ENEL ~95 d; bota NR10 ~180 d; perneira 204 d. 209 itens EPI/fardamento com ≥20 trocas.
   Pessoas ativas (entrega nos últimos 60 d): 2.007 → 3.537 trocas previstas em 30 d, 10.156 em 90 d; 10.560 "vencidas"
   (precisa filtrar só itens pessoais — tinta, lâmina etc. não são por pessoa; e agrupar tamanhos do fardamento). Outros pontos combinados p/ ruptura: mínimo por equipe
   p/ itens críticos (NR-10/altura), reserva de mobilização, grade de fardamento semestral, alerta de formulário não enviado.
0b. **Ruptura — "a caminho" sem olhar status da SC (achado em 27/10, fazer depois)**: o "a caminho" vem do `estoque_sb2.saldo_pedido`
   (Protheus), que não sabe se a SC foi rejeitada ou o PC está em aprovação. Dos 1.747 filial×item de EPI/fard com saldo a caminho:
   541 têm PC válido em `sc_pedidos_v2`, 102 só "Em aprovação", **1.205 sem nenhum PC aberto** na base. Proposta: "a caminho" = só PCs
   válidos (Pendente / Recebido parcialmente / Em recebimento, SC não rejeitada nem eliminada); "Em aprovação" mostrado à parte e sem
   cobrir a falta; aviso quando o SB2 tem saldo sem PC válido.
1. **Segurança RLS fase B**: configurações (centros_custo, gerentes_cc, cc_grupos, itens, cc_pessoas, bases_status…) — todos leem, só admin altera (função `is_admin()` usando `perfis_usuario`).
2. **Segurança RLS fase C**: `solicitacoes` e `solicitacao_itens` (⚠ o `ruptura.html` lê essas tabelas para a auditoria do último formulário — manter leitura ou fazer função) (formulário cria via RPC; gerente altera os CCs dele; admin tudo). Também `perfis_usuario` e `pedidos_redefinicao`.
3. **Syncs** (ver `docs/syncs.md`): rodar em fila, não todos juntos; parar syncs que não alimentam o site.
4. **Tela compras**: reaplicar carga por período (commits `f849d5d` e `8137792`) quando os syncs estiverem leves, recriando os índices.
5. **Tela estoque**: otimizar (baixa estoque inteiro e 38 mil itens no comparativo).
6. **Recuperação de senha** do gerente não funciona (a senha temporária fica na tabela e nada a aplica).
7. Investigar: gerente **max@** dizendo ver coisas da Amanda (banco está certo — provável login de outra pessoa no navegador).
8. E-mail suspeito em `gerentes_cc`: `moslaynunes@bq.com.br` (falta o "e" de beq?).
9. Custo médio do Protheus distorcido em ~3% dos itens (avisar quem cuida do Protheus).
