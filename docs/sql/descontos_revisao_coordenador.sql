-- Descontos de EPI: REVISÃO DO COORDENADOR sobre as decisões do almoxarifado   (15/12/2026)
-- Só acrescenta (tabela + função nova); não muda nada do que já existe.
-- O coordenador (login administrador) abre o histórico do item na tela "O que o almoxarifado fez" e diz se concorda.
-- Se NÃO concordar, a decisão do almoxarifado é revertida (abonar <-> descontar). O gatilho que já existe em
-- descontos_decisao grava quem mudou no histórico (descontos_decisao_hist). Cada revisão fica guardada aqui.
-- Rodar tudo no SQL Editor do Supabase.

create table if not exists public.descontos_revisao (
  id             bigserial primary key,
  chave          text not null,
  concorda       boolean not null,
  obs            text,
  decisao_antes  text,            -- decisão do almoxarifado que foi revisada
  decisao_depois text,            -- igual à de antes (concordou) ou a invertida (reverteu)
  por            text default lower(auth.jwt()->>'email'),
  em             timestamptz not null default now()
);
create index if not exists descontos_revisao_chave on public.descontos_revisao (chave, em desc);
alter table public.descontos_revisao enable row level security;
drop policy if exists rev_le on public.descontos_revisao;
create policy rev_le on public.descontos_revisao for select to authenticated using (true);   -- gravação só pela função abaixo

create or replace function public.descontos_revisar(p_chave text, p_concorda boolean, p_obs text default null)
returns text language plpgsql security definer set search_path = public as $$
declare
  eu text := lower(coalesce(auth.jwt()->>'email',''));
  v_dec text; v_nova text; v_dt date; v_fech date;
begin
  if not public.is_admin() then raise exception 'Só administrador pode revisar as decisões do almoxarifado.'; end if;
  select decisao into v_dec from descontos_decisao where chave = p_chave;
  if v_dec is null then raise exception 'Este desconto ainda não tem decisão do almoxarifado.'; end if;
  select datinc into v_dt from descontos_epi where chave = p_chave;
  select max(datinc) into v_fech from descontos_epi where integrado = 'S';
  if v_dt is not null and v_fech is not null and v_dt <= v_fech then
    raise exception 'Este desconto é de um período que já foi para a folha: não dá para revisar.';
  end if;
  if not p_concorda then
    if coalesce(trim(p_obs),'') = '' then raise exception 'Escreva por que não concorda.'; end if;
    v_nova := case when v_dec = 'abonar' then 'descontar' else 'abonar' end;
    update descontos_decisao set decisao = v_nova where chave = p_chave;   -- o gatilho carimba quem/quando e grava o histórico
  end if;
  insert into descontos_revisao (chave, concorda, obs, decisao_antes, decisao_depois, por)
  values (p_chave, p_concorda, nullif(trim(p_obs),''), v_dec, coalesce(v_nova, v_dec), eu);
  return coalesce(v_nova, v_dec);
end $$;
revoke all on function public.descontos_revisar(text, boolean, text) from public;
grant execute on function public.descontos_revisar(text, boolean, text) to authenticated;

-- DESFAZER:
-- drop function if exists public.descontos_revisar(text, boolean, text);
-- drop table if exists public.descontos_revisao;
