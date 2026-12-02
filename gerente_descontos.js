// Tela do gerente — aba "Descontos de EPI": o gerente responde Abonar/Descontar nos descontos dos seus CCs.
// Grava em descontos_decisao (gerente_decisao / gerente_por / gerente_em / gerente_obs). Usa db, $, meusCC e userEmail da tela.
(function(){
  const MES=['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
  const MOT={'1':'Perda','2':'Roubo','3':'Desgaste','4':'Defeito','5':'Admissional','6':'Mal uso','7':'Manutenção','8':'Transferência','9':'Consumo','A':'Mobilização','C':'Complementação'};
  const R=v=>'R$ '+(Number(v)||0).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2});
  const D=d=>d?new Date(String(d).slice(0,10)+'T12:00').toLocaleDateString('pt-BR'):'–';
  const E=v=>String(v==null?'':v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let DG=[],DGD={},FECH=false,ULT=null,ini=false,carregou=false;
  // períodos da folha: dia 21 de um mês ao dia 20 do seguinte
  function pers(){let h=new Date(),y=h.getFullYear(),m=h.getMonth();if(h.getDate()>20){m++;if(m>11){m=0;y++}}let o=[];
    for(let k=0;k<14;k++){let fy=y,fm=m-k;while(fm<0){fm+=12;fy--}let iy=fy,im=fm-1;if(im<0){im=11;iy--}
      o.push({ini:`${iy}-${String(im+1).padStart(2,'0')}-21`,fim:`${fy}-${String(fm+1).padStart(2,'0')}-20`,rot:`21 ${MES[im]}/${String(iy).slice(2)} a 20 ${MES[fm]}/${String(fy).slice(2)}`})}return o}
  // período fechado = já integrado na folha (ZZA_INTEG = S em algum desconto); abre no período em aberto
  async function iniciar(){
    if(ini)return;ini=true;
    try{let{data}=await db.from('descontos_epi').select('datinc').eq('integrado','S').order('datinc',{ascending:false}).limit(1);ULT=data&&data[0]?data[0].datinc:null}catch(e){}
    let ps=pers();if(ULT){let f=ps.find(p=>p.ini<=ULT&&ULT<=p.fim);if(f)ULT=f.fim}
    let ab=ps.slice().reverse().find(p=>!ULT||p.fim>ULT);
    $('dg-per').innerHTML=ps.map(p=>`<option value="${p.ini}|${p.fim}"${ab&&p.ini===ab.ini?' selected':''}>${p.rot}${ULT&&p.fim<=ULT?' · fechado':ab&&p.ini===ab.ini?' · EM ABERTO':''}</option>`).join('');
  }
  window.dgCarregar=async function(){
    await iniciar();carregou=true;
    let [i,f]=$('dg-per').value.split('|');FECH=!!(ULT&&f<=ULT);
    $('dg-lista').innerHTML='<div style="padding:20px;color:#64748b;font-size:13px">Carregando...</div>';
    // centros de custo do gerente pela lista do painel de Descontos (gerentes_cc_desconto)
    let ccs=[];
    try{let{data}=await db.from('gerentes_cc_desconto').select('cc').ilike('email',String(userEmail||'').trim());ccs=[...new Set((data||[]).map(x=>{let c=String(x.cc).trim();return /^\d{1,5}$/.test(c)?c.padStart(6,'0'):c}))]}catch(e){}
    if(!ccs.length){$('dg-resumo').innerHTML='';$('dg-lista').innerHTML='<div style="padding:20px;color:#64748b">Nenhum centro de custo ligado ao seu usuário.</div>';return}
    DG=[];
    for(let o=0;;o+=1000){let{data,error}=await db.from('descontos_epi').select('*').in('cc',ccs).gte('datinc',i).lte('datinc',f).order('nome').range(o,o+999);
      if(error){$('dg-lista').innerHTML='<div style="padding:20px;color:#b91c1c">Não consegui carregar: '+E(error.message)+'</div>';return}
      DG=DG.concat(data||[]);if(!data||data.length<1000)break}
    DGD={};let ch=DG.map(d=>d.chave);
    for(let k=0;k<ch.length;k+=200){let{data}=await db.from('descontos_decisao').select('*').in('chave',ch.slice(k,k+200));(data||[]).forEach(x=>DGD[x.chave]=x)}
    dgDesenhar();
  };
  const SOVER=()=>!!(window.BQ_ACESSO&&window.BQ_ACESSO.nivel==='ver');
  const resp=d=>FECH?(d.integrado==='S'?'descontar':'abonar'):((DGD[d.chave]||{}).gerente_decisao||'');
  window.dgDesenhar=function(){
    let fl=$('dg-filtro').value,q=$('dg-busca').value.toLowerCase().trim();
    let L=DG.filter(d=>{let r=resp(d);if(fl==='pend'&&r)return false;if(fl&&fl!=='pend'&&r!==fl)return false;
      if(q&&![d.nome,d.matricula,d.produto,d.descricao,d.sa].some(x=>String(x||'').toLowerCase().includes(q)))return false;return true});
    let soma=a=>a.reduce((s,d)=>s+(Number(d.valor_desconto)||0),0),pe=DG.filter(d=>!resp(d)),ab=DG.filter(d=>resp(d)==='abonar'),de=DG.filter(d=>resp(d)==='descontar');
    let box=(t,v,c,sub)=>`<div style="background:#fff;border:1px solid #e2e8f0;border-radius:10px;padding:8px 14px;font-size:12px;color:#64748b;min-width:150px">${t}<div style="font-size:18px;font-weight:800;color:${c}">${v}</div>${sub||''}</div>`;
    $('dg-resumo').innerHTML=(SOVER()?'<div style="width:100%;background:#eff6ff;color:#1e3a8a;border-radius:8px;padding:8px 12px;font-size:12.5px;margin-bottom:6px">👁 <b>Somente visualização</b>: você acompanha os descontos dos seus centros de custo; quem responde é o gerente.</div>':'')+(FECH?'<div style="width:100%;background:#f1f5f9;color:#475569;border-radius:8px;padding:8px 12px;font-size:12.5px">🔒 Período fechado: já foi para a folha. Só consulta.</div>':'')+
      box('Descontos',DG.length,'#0f172a',R(soma(DG)))+box('Sem resposta',pe.length,'#b45309',R(soma(pe)))+
      box(FECH?'Abonados':(SOVER()?'Gerente abonou':'Você abonou'),ab.length,'#16a34a',R(soma(ab)))+box(FECH?'Descontados':(SOVER()?'Gerente descontou':'Você descontou'),de.length,'#ea580c',R(soma(de)));
    const bt=(k,dec,r,txt,cor)=>`<button onclick="dgResp('${k}','${dec}')" style="border:1px solid ${r===dec?cor:'#e2e8f0'};background:${r===dec?cor:'#fff'};color:${r===dec?'#fff':'#64748b'};border-radius:7px;padding:5px 9px;font-size:11.5px;font-weight:700;cursor:pointer">${txt}</button>`;
    $('dg-lista').innerHTML=L.length?`<div style="background:#fff;border:1px solid #e2e8f0;border-radius:12px;overflow:auto"><table style="width:100%;border-collapse:collapse;font-size:12.5px"><thead><tr style="background:#f8fafc;color:#64748b;font-size:11px;text-align:left">
      <th style="padding:8px">Emissão / SA</th><th>Funcionário</th><th>Produto</th><th style="text-align:right">Vida útil</th><th style="text-align:right">Faltava</th><th style="text-align:right">Custo</th><th style="text-align:right">Desconto</th><th style="padding-left:8px">Motivo / observação</th><th>Sua resposta</th></tr></thead><tbody>`+
      L.map(d=>{let r=resp(d),x=DGD[d.chave]||{},p=Number(d.valor)>0?Math.min(1,(Number(d.valor_desconto)||0)/Number(d.valor)):null,fal=p!=null&&d.vida_util!=null?Math.round(p*Number(d.vida_util)):null,k=E(d.chave);
        return `<tr style="border-top:1px solid #f1f5f9;background:${r==='abonar'?'#f0fdf4':r==='descontar'?'#fff7ed':'#fff'}">
          <td style="padding:7px 8px;white-space:nowrap">${D(d.emissao)}<div style="color:#94a3b8;font-size:11px">SA ${E(d.sa)}</div></td>
          <td><b>${E(d.nome||'(sem nome)')}</b><div style="color:#94a3b8;font-size:11px">${E(d.matricula)}${d.funcao?' · '+E(d.funcao):''}</div></td>
          <td>${E(d.descricao||'')}<div style="color:#94a3b8;font-size:11px">${E(d.produto)}${Number(d.quantidade)>1?' · qtd '+Number(d.quantidade):''}</div></td>
          <td style="text-align:right;white-space:nowrap">${d.vida_util!=null?Number(d.vida_util)+' d':'–'}</td>
          <td style="text-align:right;white-space:nowrap">${fal!=null?fal+' d ('+Math.round(p*100)+'%)':'–'}</td>
          <td style="text-align:right;white-space:nowrap">${R(d.valor)}</td><td style="text-align:right;font-weight:700;white-space:nowrap">${R(d.valor_desconto)}</td>
          <td style="max-width:200px;font-size:11.5px;padding-left:8px">${E(MOT[d.motivo]||d.motivo||'')}<div style="color:#475569">${E(d.observacao||'')}</div></td>
          <td style="padding:6px 8px">${!FECH&&SOVER()?(r?`<b style="color:${r==='abonar'?'#16a34a':'#ea580c'}">${r==='abonar'?'Abonar':'Descontar'}</b>${x.gerente_obs?`<div style="color:#475569;font-size:11.5px">“${E(x.gerente_obs)}”</div>`:''}<div style="color:#94a3b8;font-size:11px">${E(String(x.gerente_por||'').split('@')[0])}</div>`:'<span style="color:#94a3b8">aguardando gerente</span>'):FECH?`<b style="color:${r==='abonar'?'#16a34a':'#ea580c'}">${r==='abonar'?'Abonado':'Descontado'}</b>`:
            `<div style="display:flex;gap:4px">${bt(k,'abonar',r,'Abonar','#16a34a')}${bt(k,'descontar',r,'Descontar','#ea580c')}</div>
             <input placeholder="${r==='abonar'?'Justificativa (obrigatória)':'Justificativa (opcional)'}" value="${E(x.gerente_obs||'')}" data-obs="${E(d.chave)}" onchange="dgObs('${k}',this.value)" style="margin-top:4px;width:180px;border:1px solid #e2e8f0;border-radius:6px;padding:4px 6px;font-size:11.5px">`}</td></tr>`}).join('')+'</tbody></table></div>'
      :'<div style="padding:20px;color:#64748b;font-size:13px;background:#fff;border:1px dashed #e2e8f0;border-radius:12px;text-align:center">Nenhum desconto com esse filtro.</div>';
  };
  async function salvar(chave,campos){
    if(SOVER()){alert('Você tem acesso somente de visualização.');return false}
    let reg=Object.assign({chave},campos);
    let{error}=await db.from('descontos_decisao').upsert(reg,{onConflict:'chave'});
    if(error){alert('Não consegui salvar: '+error.message);return false}
    DGD[chave]=Object.assign({},DGD[chave]||{},reg);return true;
  }
  // clicar de novo na mesma resposta desfaz
  window.dgResp=async function(chave,dec){
    let atual=(DGD[chave]||{}).gerente_decisao;
    if(atual===dec){if(await salvar(chave,{gerente_decisao:null,gerente_por:null,gerente_em:null}))dgDesenhar();return}
    let reg={gerente_decisao:dec,gerente_por:userEmail||null,gerente_em:new Date().toISOString()};
    if(dec==='abonar'){
      // abono exige justificativa: usa a que já está escrita ou pede agora
      // pega o que está digitado no campo da linha (mesmo que ainda não tenha sido salvo) ou o que já está gravado
      let inp=document.querySelector('input[data-obs="'+CSS.escape(chave)+'"]');
      let obs=String((inp&&inp.value)||(DGD[chave]||{}).gerente_obs||'').trim();
      if(!obs){obs=(prompt('Justificativa do ABONO (obrigatória):','')||'').trim();if(!obs){alert('Para abonar é obrigatório escrever a justificativa.');return}}
      reg.gerente_obs=obs;
    }
    if(await salvar(chave,reg))dgDesenhar();
  };
  window.dgObs=async function(chave,v){
    v=v.trim();
    if(!v&&(DGD[chave]||{}).gerente_decisao==='abonar'){alert('Este desconto está como ABONAR: a justificativa é obrigatória.');dgDesenhar();return}
    await salvar(chave,{gerente_obs:v||null});
  };

  // ── Análise dos abonos: todos os gerentes (cada desconto conta para o gerente do CC; decisão final) ──
  let AN=false,AN_TODOS=false,AN_SEQ=0;
  const ccN=c=>{c=String(c||'').trim();return /^\d{1,5}$/.test(c)?c.padStart(6,'0'):c};
  window.dgAnalise=function(){AN=!AN;$('dg-analise').style.display=AN?'block':'none';$('dg-lista').style.display=AN?'none':'block';$('dg-resumo').style.display=AN?'none':'flex';
    let b=$('dg-bt-anal');b.style.background=AN?'#1e40af':'#fff';b.style.color=AN?'#fff':'#1e40af';b.textContent=AN?'📋 Voltar para a lista':'📊 Análise dos abonos';
    if(AN)anCarregar()};
  window.dgAnTodos=function(v){AN_TODOS=v;anCarregar()};
  async function todasQ(q){let o=[];for(let k=0;;k+=1000){let{data,error}=await q().range(k,k+999);if(error)throw error;o=o.concat(data||[]);if(!data||data.length<1000)break}return o}
  async function anCarregar(){
    await iniciar();let seq=++AN_SEQ,el=$('dg-analise'),[i,f]=$('dg-per').value.split('|');
    el.innerHTML='<div style="padding:20px;color:#64748b;font-size:13px">Carregando a análise...</div>';
    let L,dec={},ger={},ver=new Set();
    try{
      L=await todasQ(()=>{let q=db.from('descontos_epi').select('chave,cc,desc_cc,datinc,emissao,matricula,nome,funcao,produto,descricao,motivo,valor_desconto,integrado').order('chave');if(!AN_TODOS)q=q.gte('datinc',i).lte('datinc',f);return q});
      (await todasQ(()=>db.from('descontos_decisao').select('chave,decisao,gerente_decisao,gerente_por,gerente_obs,obs').order('chave'))).forEach(x=>dec[x.chave]=x);
      (await todasQ(()=>db.from('gerentes_cc_desconto').select('cc,email').order('id'))).forEach(g=>{let c=ccN(g.cc),e=String(g.email||'').trim().toLowerCase();if(!e)return;(ger[c]=ger[c]||[]);if(!ger[c].includes(e))ger[c].push(e)});
      try{let{data}=await db.from('acesso_painel').select('email').eq('painel','gerente').eq('somente_ver',true);(data||[]).forEach(x=>ver.add(String(x.email||'').toLowerCase()))}catch(e){}
    }catch(e){if(seq===AN_SEQ)el.innerHTML='<div style="padding:20px;color:#b91c1c">Não consegui carregar: '+E(e.message||e)+'</div>';return}
    if(seq!==AN_SEQ)return;
    let fech=d=>!!(ULT&&String(d.datinc||'')<=ULT),fin=d=>fech(d)?(d.integrado==='S'?'descontar':'abonar'):((dec[d.chave]||{}).decisao||(dec[d.chave]||{}).gerente_decisao||'');
    let soma=a=>a.reduce((s,d)=>s+(Number(d.valor_desconto)||0),0),pct=(a,b)=>b?Math.round(a/b*100)+'%':'–',eu=String(userEmail||'').trim().toLowerCase();
    let G={};L.forEach(d=>{let gs=(ger[ccN(d.cc)]||[]).filter(e=>!ver.has(e));if(!gs.length)return;gs.forEach(e=>(G[e]=G[e]||[]).push(d))});
    let rows=Object.keys(G).map(e=>{let a=G[e],ab=a.filter(d=>fin(d)==='abonar'),de=a.filter(d=>fin(d)==='descontar'),pe=a.filter(d=>!fin(d)),fun={};ab.forEach(d=>fun[d.matricula]=(fun[d.matricula]||0)+1);
      return{e,a,ab,de,pe,fun,resp:a.filter(d=>(dec[d.chave]||{}).gerente_decisao).length,rep:Object.values(fun).filter(n=>n>1).length}}).sort((x,y)=>soma(y.ab)-soma(x.ab));
    let max=Math.max(1,...rows.map(r=>soma(r.a)));
    let th='padding:8px;text-align:right;font-size:11px;color:#64748b;font-weight:600;white-space:nowrap',td='padding:7px 8px;text-align:right;white-space:nowrap';
    let tab=`<div style="background:#fff;border:1px solid #e2e8f0;border-radius:12px;overflow:auto;margin-bottom:12px"><table style="width:100%;border-collapse:collapse;font-size:12.5px"><thead><tr style="background:#f8fafc">
      <th style="${th};text-align:left">Gerente</th><th style="${th}">Descontos</th><th style="${th}">Valor</th><th style="${th}">Abonado</th><th style="${th}">Descontado</th><th style="${th}">Sem decisão</th><th style="${th}">% abono em R$</th><th style="${th}">Respondeu no sistema</th><th style="${th}">Funcionários com 2+ abonos</th></tr></thead><tbody>${
      rows.map(r=>`<tr style="border-top:1px solid #f1f5f9;${r.e===eu?'background:#eff6ff;font-weight:700':''}"><td style="padding:7px 8px">${E(r.e.split('@')[0])}${r.e===eu?' <span style="color:#1e40af;font-size:11px">(você)</span>':''}</td>
        <td style="${td}">${r.a.length}</td><td style="${td}">${R(soma(r.a))}</td><td style="${td};color:#16a34a">${r.ab.length} · ${R(soma(r.ab))}</td><td style="${td};color:#ea580c">${r.de.length} · ${R(soma(r.de))}</td>
        <td style="${td}">${r.pe.length} · ${R(soma(r.pe))}</td><td style="${td}"><b>${pct(soma(r.ab),soma(r.ab)+soma(r.de))}</b></td><td style="${td}">${r.resp}</td><td style="${td};${r.rep?'color:#b45309':''}">${r.rep}</td></tr>`).join('')}</tbody></table></div>`;
    let bar=(v,c,t,tot)=>v?`<div title="${t}: ${R(v)}" style="width:${v/tot*100}%;background:${c};height:100%;display:flex;align-items:center;justify-content:center;overflow:hidden;color:#0f172a;font-size:10.5px;font-weight:600;white-space:nowrap">${v/max>.14?R(v):''}</div>`:'';
    let graf=`<div style="background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:12px 14px;margin-bottom:12px"><div style="font-weight:700;font-size:14px">Abonado e descontado por gerente (R$)</div>
      <div style="font-size:11.5px;color:#64748b;margin:2px 0 8px"><span style="display:inline-block;width:10px;height:10px;background:#1baf7a;border-radius:2px"></span> Abonado &nbsp; <span style="display:inline-block;width:10px;height:10px;background:#eb6834;border-radius:2px"></span> Descontado &nbsp; <span style="display:inline-block;width:10px;height:10px;background:#cbd5e1;border-radius:2px"></span> Sem decisão</div>${
      rows.map(r=>`<div style="display:flex;align-items:center;gap:8px;margin:4px 0"><div style="width:130px;font-size:12px;text-align:right;color:#475569;${r.e===eu?'font-weight:700;color:#1e40af':''}">${E(r.e.split('@')[0])}</div>
        <div style="flex:1;display:flex;align-items:center;gap:6px"><div style="display:flex;height:22px;width:${soma(r.a)/max*85}%;min-width:2px;border-radius:4px;overflow:hidden">${bar(soma(r.ab),'#1baf7a','Abonado',soma(r.a))}${bar(soma(r.de),'#eb6834','Descontado',soma(r.a))}${bar(soma(r.pe),'#cbd5e1','Sem decisão',soma(r.a))}</div>
        <span style="font-size:11.5px;font-weight:700;white-space:nowrap">${R(soma(r.a))}</span></div></div>`).join('')}</div>`;
    let meu=rows.find(r=>r.e===eu),det='';
    if(meu&&meu.ab.length){det=`<div style="font-weight:700;font-size:14px;margin:4px 0 8px">Seus abonos (${meu.ab.length} · ${R(soma(meu.ab))})</div><div style="background:#fff;border:1px solid #e2e8f0;border-radius:12px;overflow:auto"><table style="width:100%;border-collapse:collapse;font-size:12.5px"><thead><tr style="background:#f8fafc">
      <th style="${th};text-align:left">Emissão</th><th style="${th};text-align:left">Funcionário</th><th style="${th};text-align:left">Produto</th><th style="${th};text-align:left">Motivo</th><th style="${th}">Desconto</th><th style="${th};text-align:left">Justificativa</th></tr></thead><tbody>${
      meu.ab.slice().sort((a,b)=>String(b.emissao||'').localeCompare(String(a.emissao||''))).map(d=>{let x=dec[d.chave]||{},j=String(x.gerente_obs||x.obs||'').trim(),n=meu.fun[d.matricula];
        return `<tr style="border-top:1px solid #f1f5f9"><td style="padding:7px 8px;white-space:nowrap">${D(d.emissao)}</td><td><b>${E(d.nome||'')}</b>${n>1?` <span style="color:#b45309;font-size:11px">· ${n} abonos</span>`:''}<div style="color:#94a3b8;font-size:11px">${E(d.matricula)}</div></td>
          <td>${E(d.descricao||'')}<div style="color:#94a3b8;font-size:11px">${E(d.produto)}</div></td><td>${E(MOT[d.motivo]||d.motivo||'')}</td><td style="${td};font-weight:700">${R(d.valor_desconto)}</td>
          <td style="font-size:11.5px;color:#475569;padding:0 8px">${j?'“'+E(j)+'”':fech(d)?'abonado na folha':'–'}</td></tr>`}).join('')}</tbody></table></div>`}
    let T=rows.length?L.filter(d=>(ger[ccN(d.cc)]||[]).some(e=>!ver.has(e))):[];
    let tAb=T.filter(d=>fin(d)==='abonar'),tDe=T.filter(d=>fin(d)==='descontar');
    let box=(t,v,c,sub)=>`<div style="background:#fff;border:1px solid #e2e8f0;border-radius:10px;padding:8px 14px;font-size:12px;color:#64748b;min-width:160px">${t}<div style="font-size:18px;font-weight:800;color:${c}">${v}</div>${sub}</div>`;
    el.innerHTML=`<div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin:10px 0"><label style="font-size:13px;font-weight:600;display:inline-flex;align-items:center;gap:6px;margin:0;color:#0f172a"><input type="checkbox" style="width:auto;margin:0" ${AN_TODOS?'checked':''} onchange="dgAnTodos(this.checked)"> Todos os períodos</label>
      <span style="font-size:12px;color:#94a3b8">${AN_TODOS?'Todos os períodos do painel.':'Período escolhido no filtro ao lado.'} Período fechado = o que foi para a folha; em aberto = decisão atual.</span></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px">${box('Descontos',T.length,'#0f172a',R(soma(T)))+box('Abonado',R(soma(tAb)),'#16a34a',tAb.length+' item(ns) · '+pct(soma(tAb),soma(tAb)+soma(tDe))+' do decidido')+box('Descontado',R(soma(tDe)),'#ea580c',tDe.length+' item(ns)')}</div>`+
      (rows.length?tab+graf+det:'<div style="padding:20px;color:#64748b">Nenhum desconto neste período.</div>');
  }
  const _dgc=window.dgCarregar;window.dgCarregar=async function(){let r=await _dgc();if(AN)anCarregar();return r};
  // troca de aba: a função original cuida de Avaliar/Acompanhar; esta cuida de Descontos
  const _ir=window.irParaTab;
  window.irParaTab=function(tab){
    let b=$('tab-btn-descontos'),on=tab==='descontos';
    $('tab-descontos').style.display=on?'block':'none';
    b.style.background=on?'#fff':'transparent';b.style.color=on?'#0f172a':'#64748b';b.style.fontWeight=on?'600':'500';b.style.boxShadow=on?'0 1px 3px rgba(0,0,0,.08)':'none';
    if(on){$('tab-avaliar').style.display='none';$('tab-acompanhar').style.display='none';
      ['tab-btn-avaliar','tab-btn-acompanhar'].forEach(id=>{let x=$(id);if(x){x.style.background='transparent';x.style.color='#64748b';x.style.fontWeight='500';x.style.boxShadow='none'}});
      if(!carregou)dgCarregar();return}
    if(_ir)_ir(tab);
  };
})();
