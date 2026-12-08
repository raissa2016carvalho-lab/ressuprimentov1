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
