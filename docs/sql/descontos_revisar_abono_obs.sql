-- Revisão do coordenador: ao reverter "descontar" → "abonar", o comentário do coordenador
-- vira a justificativa do abono (descontos_decisao.obs). Sem isso o gatilho
-- descontos_abono_exige_obs barrava com "Para abonar é obrigatório escrever a justificativa da decisão final."
-- Mesma assinatura: funciona com a tela atual e com a nova.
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
    if v_nova = 'abonar' then
      update descontos_decisao set decisao = v_nova, obs = trim(p_obs) where chave = p_chave;
    else
      update descontos_decisao set decisao = v_nova where chave = p_chave;
    end if;
  end if;
  insert into descontos_revisao (chave, concorda, obs, decisao_antes, decisao_depois, por)
  values (p_chave, p_concorda, nullif(trim(p_obs),''), v_dec, coalesce(v_nova, v_dec), eu);
  return coalesce(v_nova, v_dec);
end $$;
revoke all on function public.descontos_revisar(text, boolean, text) from public;
grant execute on function public.descontos_revisar(text, boolean, text) to authenticated;
