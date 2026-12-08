-- Checkbox "Já avaliei" da tela de Descontos (só admin). Aplicado em 08/12/2026 (só acrescenta colunas + trigger).
alter table public.descontos_decisao add column if not exists conferido_por text, add column if not exists conferido_em timestamptz;

create or replace function public.descontos_conferido_guarda() returns trigger language plpgsql security definer set search_path=public as $$
declare eu text := lower(coalesce(auth.jwt()->>'email',''));
begin
  if coalesce(auth.role(),'') = 'service_role' or eu = '' then return new; end if;
  if not public.is_admin() then
    -- só administrador marca "já avaliei"; gerente não mexe
    if tg_op = 'UPDATE' then new.conferido_por := old.conferido_por; new.conferido_em := old.conferido_em;
    else new.conferido_por := null; new.conferido_em := null; end if;
    return new;
  end if;
  if new.conferido_em is distinct from (case when tg_op = 'UPDATE' then old.conferido_em end) then
    new.conferido_por := case when new.conferido_em is null then null else eu end;
    new.conferido_em  := case when new.conferido_em is null then null else now() end;
  end if;
  return new;
end $$;

drop trigger if exists descontos_conferido_guarda on public.descontos_decisao;
create trigger descontos_conferido_guarda before insert or update on public.descontos_decisao
  for each row execute function public.descontos_conferido_guarda();
