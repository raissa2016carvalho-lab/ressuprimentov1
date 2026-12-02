-- Descontos de EPI: quem tem acesso SOMENTE VISUALIZAR ao painel do gerente não grava resposta (02/12/2026)
-- Regra: não-admin só grava em descontos_decisao se acesso_nivel('gerente') = 'editar'.
-- Recria a função de guarda com essa checagem logo no início (o resto é igual ao que já está no banco).

create or replace function public.descontos_decisao_guarda()
 returns trigger language plpgsql security definer set search_path to 'public' as $function$
declare
  eu text := lower(coalesce(auth.jwt()->>'email',''));
  sistema boolean := coalesce(auth.role(),'') = 'service_role' or eu = '';
  adm boolean := public.is_admin();
  meu_cc boolean;
begin
  if sistema then return coalesce(new, old); end if;
  if not adm and public.acesso_nivel('gerente') <> 'editar' then
    raise exception 'Você tem acesso somente de visualização: não pode abonar nem descontar.';
  end if;
  if tg_op = 'DELETE' then
    if not adm then raise exception 'Só administrador pode apagar decisões de desconto.'; end if;
    return old;
  end if;
  if not adm then
    select exists (select 1 from descontos_epi d join gerentes_cc_desconto g on trim(g.cc) = trim(d.cc)
                   where d.chave = new.chave and lower(trim(g.email)) = eu) into meu_cc;
    if not meu_cc then raise exception 'Este desconto não é de um centro de custo seu.'; end if;
    if new.decisao is distinct from (case when tg_op = 'UPDATE' then old.decisao end) then
      raise exception 'Só administrador pode mudar a decisão final. Responda em "Resposta do gerente".';
    end if;
    if tg_op = 'UPDATE' then new.decidido_por := old.decidido_por; new.decidido_em := old.decidido_em; end if;
  end if;
  if new.decisao is distinct from (case when tg_op = 'UPDATE' then old.decisao end) then
    new.decidido_por := case when new.decisao is null then null else eu end;
    new.decidido_em  := case when new.decisao is null then null else now() end;
  end if;
  if new.gerente_decisao is distinct from (case when tg_op = 'UPDATE' then old.gerente_decisao end) then
    new.gerente_por := case when new.gerente_decisao is null then null else eu end;
    new.gerente_em  := case when new.gerente_decisao is null then null else now() end;
  end if;
  return new;
end $function$;

-- DESFAZER: rodar de novo a mesma função SEM as 3 linhas do "if not adm and public.acesso_nivel('gerente') <> 'editar'".
