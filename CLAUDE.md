# Regras do projeto

## Sistema de descontos (`descontos.html`, tabelas `descontos_*`, `scripts/sync_descontos_epi.py`)
Toda modificação é testada antes em **preview**, nunca direto em produção:
1. A mudança vai num branch próprio com pull request (nunca direto no `main`).
2. A Vercel gera o preview do PR. Pegue o link (deployment "Preview" do commit, campo `environment_url`:
   `gh api repos/raissa2016carvalho-lab/ressuprimentov1/deployments?environment=Preview&per_page=5` e depois
   `.../deployments/{id}/statuses`) e mande para a Raissa com o caminho `/descontos.html`.
3. Só depois que ela testar no preview e aprovar, ela dá o merge (produção = `main` → https://ressuprimentov1.vercel.app).
4. Mudança de banco (SQL/migration) que afeta os descontos também espera essa aprovação: o preview usa o mesmo
   Supabase da produção, então SQL não é aplicado antes do "pode subir". Quando der, faça a mudança de banco
   compatível com a tela atual e a nova (só acrescentar coluna/view, sem apagar nem renomear) até o merge.

## Consultas no banco (NFe Master, Protheus etc. × Supabase)
Sempre que precisar consultar dados, a conferência é nos dois lados antes de concluir ou corrigir:
1. Primeiro no banco de origem: mande para a Raissa um script SQL (só SELECT) para ela rodar no **DBeaver**
   e devolver o resultado.
2. Depois confira o mesmo no **Supabase** e mostre se os dois batem (e por que não, se não baterem).
3. Só altere dado (no Supabase ou em qualquer lugar) depois dessa conferência e do ok dela.

## Arquivos .py (scripts que rodam no computador da Raissa)
Quando precisar mudar um `.py`, mande o **arquivo completo**, pronto para uso, com só os usuários, senhas e chaves
como `XXXX` para ela preencher (diga as linhas). Nunca mande "troque este trecho" e nunca peça senha no chat.
