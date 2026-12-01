-- Descontos de EPI: todo ABONO exige justificativa (01/12/2026)
-- Gerente: gerente_decisao = 'abonar' exige gerente_obs.  Decisão final: decisao = 'abonar' exige obs.
-- Só confere quando a linha passa a ser abono ou quando a justificativa de um abono é mexida
-- (abonos antigos sem justificativa continuam como estão). Syncs com a chave secreta não são afetados.

create or replace function public.descontos_abono_exige_obs()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if coalesce(auth.role(), '') = 'service_role' then return new; end if;
  if new.gerente_decisao = 'abonar'
     and (tg_op = 'INSERT' or new.gerente_decisao is distinct from old.gerente_decisao or new.gerente_obs is distinct from old.gerente_obs)
     and coalesce(trim(new.gerente_obs), '') = '' then
    raise exception 'Para abonar é obrigatório escrever a justificativa.';
  end if;
  if new.decisao = 'abonar'
     and (tg_op = 'INSERT' or new.decisao is distinct from old.decisao or new.obs is distinct from old.obs)
     and coalesce(trim(new.obs), '') = '' then
    raise exception 'Para abonar é obrigatório escrever a justificativa da decisão final.';
  end if;
  return new;
end $$;

create trigger descontos_abono_exige_obs
  before insert or update on public.descontos_decisao
  for each row execute function public.descontos_abono_exige_obs();

-- DESFAZER:
-- drop trigger descontos_abono_exige_obs on public.descontos_decisao;
-- drop function public.descontos_abono_exige_obs();
