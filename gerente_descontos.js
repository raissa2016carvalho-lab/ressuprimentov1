// Tela do gerente — aba "Descontos de EPI": o gerente responde Abonar/Descontar nos descontos dos seus CCs.
// Grava em descontos_decisao (gerente_decisao / gerente_por / gerente_em / gerente_obs). Usa db, $, meusCC e userEmail da tela.
(function(){
  const MES=['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
  const MOT={'1':'Perda','2':'Roubo','3':'Desgaste','4':'Defeito','5':'Admissional','6':'Mal uso','7':'Manutenção','8':'Transferência','9':'Consumo','A':'Mobilização','C':'Complementação'};
  const R=v=>'R$ '+(Number(v)||0).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2});
  // quem respondeu por último pelo gerente (e quando): "avaliado por Fulano Silva em 08/12/2026 14:32"
  const quemAvaliou=x=>{
    if(!x||!x.gerente_decisao||!x.gerente_por)return'';
    let nome=String(x.gerente_por).split('@')[0].replace(/[._-]+/g,' ').replace(/\d+/g,'').trim().replace(/\b\w/g,c=>c.toUpperCase())||x.gerente_por;
    let q=x.gerente_em?new Date(x.gerente_em):null,quando=q&&!isNaN(q)?' em '+q.toLocaleDateString('pt-BR')+' '+q.toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'}):'';
    return `<div class="cz" title="${E(x.gerente_por)}">avaliado por ${E(nome)}${quando}</div>`;
  };
  const D=d=>d?new Date(String(d).slice(0,10)+'T12:00').toLocaleDateString('pt-BR'):'–';
  const E=v=>String(v==null?'':v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let DG=[],DGD={},FECH=false,ULT=null,ini=false,carregou=false;
  // visual no padrão das outras telas (mesmo do painel de Descontos), só dentro desta aba
  (function(){let st=document.createElement('style');st.textContent=`
#tab-descontos{font-family:var(--bq-fonte,system-ui,-apple-system,sans-serif)}
.corpo:has(#tab-descontos[style*="block"]){max-width:1500px}
#tab-descontos .dg-intro{font-size:13px;color:#64748b;margin-bottom:10px}
#tab-descontos .dg-filtros{background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:12px 14px;display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end;margin-bottom:12px}
#tab-descontos .dg-f{display:flex;flex-direction:column;gap:4px}
#tab-descontos .dg-f label,#tab-descontos label.dg-lbl{font-size:11px;font-weight:600;color:#64748b;margin:0;display:block}
#tab-descontos .dg-inp{border:1px solid #e2e8f0;border-radius:8px;padding:7px 10px;font-size:13px;font-family:inherit;outline:none;background:#fff;width:auto;margin:0}
#tab-descontos .dg-inp:focus{border-color:#1e40af}
#tab-descontos .dg-btn{background:#fff;color:#475569;border:1px solid #e2e8f0;border-radius:8px;padding:7px 12px;font-size:12.5px;font-weight:600;cursor:pointer;font-family:inherit;white-space:nowrap;width:auto}
#tab-descontos .dg-btn:hover{border-color:#1e40af;color:#1e40af}
#tab-descontos .dg-btn.on{border-color:#1e40af;color:#1e40af;background:#eff6ff}
#tab-descontos .dg-kpis{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px}
#tab-descontos .dg-kpis>div{flex:1;min-width:140px;background:#fff;border:1px solid #e2e8f0;border-radius:10px;padding:10px 14px;font-size:11.5px;color:#64748b}
#tab-descontos .dg-kpis b{display:block;font-size:19px;color:#0f172a;margin-top:2px}
#tab-descontos .dg-aviso{border-radius:8px;padding:8px 12px;font-size:12.5px;margin-bottom:12px;background:#fef3c7;color:#92400e}
#tab-descontos .dg-aviso.azul{background:#eff6ff;color:#1e3a8a}#tab-descontos .dg-aviso.cinza{background:#f1f5f9;color:#475569}
#tab-descontos .dg-tab{background:#fff;border:1px solid #e2e8f0;border-radius:12px;overflow:auto;margin-bottom:12px}
#tab-descontos table{border-collapse:collapse;width:100%;font-size:12.5px;border-radius:0}
#tab-descontos th{position:sticky;top:0;background:#f8fafc;text-align:left;color:#64748b;border-bottom:1px solid #e2e8f0;padding:8px;font-size:11px;font-weight:600;white-space:nowrap;z-index:1}
#tab-descontos td{border-bottom:1px solid #f1f5f9;padding:7px 8px;vertical-align:middle}
#tab-descontos .n{text-align:right;font-family:ui-monospace,monospace;white-space:nowrap}
#tab-descontos .cz{color:#94a3b8;font-size:11px}
#tab-descontos tr.abonar td{background:#f0fdf4}#tab-descontos tr.descontar td{background:#fff7ed}#tab-descontos tr.eu td{background:#eff6ff;font-weight:700}
#tab-descontos .dg-dec{display:flex;gap:4px}
#tab-descontos .dg-dec button{border:1px solid #e2e8f0;background:#fff;border-radius:7px;padding:5px 9px;font-size:11.5px;font-weight:700;cursor:pointer;font-family:inherit;color:#64748b;white-space:nowrap;width:auto}
#tab-descontos .dg-dec button.on-ab{background:#16a34a;border-color:#16a34a;color:#fff}
#tab-descontos .dg-dec button.on-de{background:#ea580c;border-color:#ea580c;color:#fff}
#tab-descontos .dg-obs{margin-top:4px;width:190px;border:1px solid #e2e8f0;border-radius:6px;padding:4px 6px;font-size:11.5px;font-family:inherit;margin-bottom:0}
#tab-descontos .dg-vazio{text-align:center;color:#64748b;padding:30px;font-size:13px;background:#fff;border:1px solid #e2e8f0;border-radius:12px}
#tab-descontos .dg-gcard{background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:12px 14px;margin-bottom:12px}
#tab-descontos .dg-gcard h3{font-size:13px;font-weight:700;color:#0f172a;margin:0 0 2px}#tab-descontos .dg-gcard p{font-size:11.5px;color:#64748b;margin:0 0 8px}
#tab-descontos .dg-gleg{display:flex;gap:14px;flex-wrap:wrap;font-size:11.5px;color:#475569;margin-bottom:6px}
#tab-descontos .dg-gleg i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:5px;vertical-align:-1px}
#tab-descontos .dg-h{font-size:14px;font-weight:700;margin:4px 0 8px;color:#0f172a}
#tab-descontos input[type=checkbox]{width:auto;margin:0}
#tab-descontos a.dg-hist{color:inherit;text-decoration:underline dotted;cursor:pointer}`;document.head.appendChild(st)})();

  // períodos da folha: até 20/10/2026 do dia 21 ao 20; transição 21/10 a 14/12/2026; depois do dia 15 ao dia 14
  function pers(){let h=new Date(),y=h.getFullYear(),m=h.getMonth();if(h.getDate()>14){m++;if(m>11){m=0;y++}}let f=[];
    for(let k=0;f.length<15&&k<40;k++){let fy=y,fm=m-k;while(fm<0){fm+=12;fy--}let mm=String(fm+1).padStart(2,'0'),d14=`${fy}-${mm}-14`,d20=`${fy}-${mm}-20`;
      if(d14>='2026-12-14')f.push(d14);else if(d20<='2026-10-20')f.push(d20)}
    let rot=d=>`${Number(d.slice(8))} ${MES[Number(d.slice(5,7))-1]}/${d.slice(2,4)}`,o=[];
    for(let k=0;k<f.length-1;k++){let a=new Date(f[k+1]+'T12:00');a.setDate(a.getDate()+1);let ini=a.toISOString().slice(0,10);o.push({ini,fim:f[k],rot:`${rot(ini)} a ${rot(f[k])}`})}
    return o}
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
  // pop-up do histórico do item (mesmo do painel de Descontos, arquivo descontos_hist.js); o "real R$" só para administrador
  let ADM=null;
  window.dgHist=async function(chave){
    let d=DG.find(x=>x.chave===chave);if(!d||!window.descHistAbrir)return;
    if(ADM===null){ADM=false;try{let{data}=await db.from('perfis_usuario').select('role').eq('email',String(userEmail||'').toLowerCase().trim()).maybeSingle();ADM=!!(data&&data.role==='admin')}catch(e){}}
    await descHistAbrir(d,{db,admin:ADM,dec:DGD,ultFechado:ULT,dados:DG});
  };
  const SOVER=()=>!!(window.BQ_ACESSO&&window.BQ_ACESSO.nivel==='ver');
  const resp=d=>FECH?(d.integrado==='S'?'descontar':'abonar'):((DGD[d.chave]||{}).gerente_decisao||'');
  window.dgDesenhar=function(){
    let fl=$('dg-filtro').value,q=$('dg-busca').value.toLowerCase().trim();
    let L=DG.filter(d=>{let r=resp(d);if(fl==='pend'&&r)return false;if(fl&&fl!=='pend'&&r!==fl)return false;
      if(q&&![d.nome,d.matricula,d.produto,d.descricao,d.sa].some(x=>String(x||'').toLowerCase().includes(q)))return false;return true});
    let soma=a=>a.reduce((s,d)=>s+(Number(d.valor_desconto)||0),0),pe=DG.filter(d=>!resp(d)),ab=DG.filter(d=>resp(d)==='abonar'),de=DG.filter(d=>resp(d)==='descontar');
    let box=(t,v,c,sub)=>`<div>${t}<b style="color:${c}">${v}</b>${sub||''}</div>`;
    $('dg-avisos').innerHTML=(SOVER()?'<div class="dg-aviso azul">👁 <b>Somente visualização</b>: você acompanha os descontos dos seus centros de custo; quem responde é o gerente.</div>':'')+(FECH?'<div class="dg-aviso cinza">🔒 Período fechado: já foi para a folha. Só consulta.</div>':'');
    $('dg-resumo').innerHTML=box('Descontos',DG.length.toLocaleString('pt-BR'),'#0f172a',R(soma(DG)))+box('Sem resposta',pe.length,'#b45309',R(soma(pe)))+
      box(FECH?'Abonados':(SOVER()?'Gerente abonou':'Você abonou'),ab.length,'#16a34a',R(soma(ab)))+box(FECH?'Descontados':(SOVER()?'Gerente descontou':'Você descontou'),de.length,'#ea580c',R(soma(de)));
    const bt=(k,dec,r,txt)=>`<button class="${r===dec?(dec==='abonar'?'on-ab':'on-de'):''}" onclick="dgResp('${k}','${dec}')">${txt}</button>`;
    $('dg-lista').innerHTML=L.length?`<div class="dg-tab" style="max-height:calc(100vh - 330px)"><table><thead><tr>
      <th>Emissão / SA</th><th title="Centro de custo e quem fez a SA no Protheus (solicitante)">CC / Solicitante</th><th>Funcionário</th><th>Produto</th><th class="n" title="Vida útil do material e quanto faltava quando trocou">Vida útil / faltava</th><th class="n">Custo</th><th class="n">Desconto</th><th>Motivo / observação</th><th>${SOVER()?'Resposta do gerente':'Sua resposta'}</th></tr></thead><tbody>`+
      L.map(d=>{let r=resp(d),x=DGD[d.chave]||{},p=Number(d.valor)>0?Math.min(1,(Number(d.valor_desconto)||0)/Number(d.valor)):null,fal=p!=null&&d.vida_util!=null?Math.round(p*Number(d.vida_util)):null,k=E(d.chave);
        return `<tr class="${r}">
          <td style="white-space:nowrap">${D(d.emissao)}<div class="cz">SA ${E(d.sa)}</div></td>
          <td style="max-width:150px">${E(d.cc||'')}<div class="cz">${E(d.desc_cc||'')}</div>${d.solicitante?`<div style="font-size:11.5px;color:#475569;margin-top:2px">👤 ${E(d.solicitante)}</div>`:''}</td>
          <td><div style="font-weight:600">${E(d.nome||'(sem nome)')}</div><div class="cz">${E(d.matricula)}${d.funcao?' · '+E(d.funcao):''}</div></td>
          <td><a class="dg-hist" onclick="dgHist('${k}')" title="Ver todas as retiradas deste item por esta pessoa">${E(d.descricao||'')} 🕘</a><div class="cz">${E(d.produto)}${Number(d.quantidade)>1?' · qtd '+Number(d.quantidade):''}</div></td>
          <td class="n">${d.vida_util!=null?Number(d.vida_util)+' d':'–'}<div class="cz">${fal!=null?'faltava '+fal+' d ('+Math.round(p*100)+'%)':''}</div></td>
          <td class="n">${R(d.valor)}</td><td class="n" style="font-weight:700">${R(d.valor_desconto)}</td>
          <td style="max-width:220px;font-size:11.5px">${E(MOT[d.motivo]||d.motivo||'')}<div style="color:#475569">${E(d.observacao||'')}</div></td>
          <td>${!FECH&&SOVER()?(r?`<b style="color:${r==='abonar'?'#16a34a':'#ea580c'}">${r==='abonar'?'Abonar':'Descontar'}</b>${x.gerente_obs?`<div style="color:#475569;font-size:11.5px">“${E(x.gerente_obs)}”</div>`:''}${quemAvaliou(x)}`:'<span class="cz">aguardando gerente</span>'):FECH?`<b style="color:${r==='abonar'?'#16a34a':'#ea580c'}">${r==='abonar'?'Abonado':'Descontado'}</b>`:
            `<div class="dg-dec">${bt(k,'abonar',r,'Abonar')}${bt(k,'descontar',r,'Descontar')}</div>
             <input class="dg-obs" placeholder="${r==='abonar'?'Justificativa (obrigatória)':'Justificativa (opcional)'}" value="${E(x.gerente_obs||'')}" data-obs="${E(d.chave)}" onchange="dgObs('${k}',this.value)">${quemAvaliou(x)}`}${fotoHtml(d,x)}</td></tr>`}).join('')+'</tbody></table></div>'
      :'<div class="dg-vazio">Nenhum desconto com esse filtro.</div>';
  };;

  // ── Foto do EPI (opcional, 1 por desconto): o gerente envia; quem vê o desconto vê a foto ──
  // Fica na pasta privada "descontos-fotos" do Supabase, em <CC>/<chave>.jpg; a foto é reduzida antes de enviar (~200–300 KB).
  const BUCKET='descontos-fotos';
  const fotoPath=d=>`${String(d.cc||'sem-cc').trim()}/${String(d.chave).replace(/[^\w.-]+/g,'_')}.jpg`;
  function fotoHtml(d,x){
    let k=E(d.chave),pode=!FECH&&!SOVER();
    let ver=x.foto_path?`<a href="#" onclick="dgVerFoto('${k}');return false" title="Enviada por ${E(String(x.foto_por||'').split('@')[0])}${x.foto_em?' em '+D(x.foto_em):''}">🖼 Ver foto</a>`:'';
    let env=pode?`<a href="#" onclick="dgFoto('${k}');return false">${x.foto_path?'trocar':'📷 Foto (opcional)'}</a>`:'';
    let lix=pode&&x.foto_path?`<a href="#" onclick="dgApagarFoto('${k}');return false" title="Apagar a foto" style="text-decoration:none">🗑️</a>`:'';
    return ver||env?`<div style="margin-top:5px;font-size:11.5px">${[ver,env,lix].filter(Boolean).join(' · ')}</div>`:'';
  }
  async function reduzir(f){
    let url=URL.createObjectURL(f);
    try{
      let img=await new Promise((ok,er)=>{let i=new Image();i.onload=()=>ok(i);i.onerror=()=>er(new Error('arquivo não é uma imagem'));i.src=url});
      let w=img.naturalWidth,h=img.naturalHeight,esc=Math.min(1,1280/Math.max(w,h)),c=document.createElement('canvas');
      c.width=Math.round(w*esc);c.height=Math.round(h*esc);c.getContext('2d').drawImage(img,0,0,c.width,c.height);
      return await new Promise(ok=>c.toBlob(ok,'image/jpeg',0.75));
    }finally{URL.revokeObjectURL(url)}
  }
  window.dgFoto=function(chave){
    if(SOVER()){alert('Você tem acesso somente de visualização.');return}
    let d=DG.find(z=>z.chave===chave);if(!d)return;
    let inp=document.createElement('input');inp.type='file';inp.accept='image/*';inp.setAttribute('capture','environment');
    inp.onchange=async()=>{
      let f=inp.files&&inp.files[0];if(!f)return;
      try{
        let blob=await reduzir(f),path=fotoPath(d);
        let{error}=await db.storage.from(BUCKET).upload(path,blob,{upsert:true,contentType:'image/jpeg'});
        if(error)throw error;
        if(await salvar(chave,{foto_path:path,foto_por:userEmail||null,foto_em:new Date().toISOString()}))dgDesenhar();
      }catch(e){alert('Não consegui enviar a foto: '+(e.message||e))}
    };
    inp.click();
  };
  window.dgApagarFoto=async function(chave){
    if(SOVER()){alert('Você tem acesso somente de visualização.');return}
    let x=DGD[chave]||{};if(!x.foto_path||!confirm('Apagar a foto deste desconto?'))return;
    let{error}=await db.storage.from(BUCKET).remove([x.foto_path]);
    if(error){alert('Não consegui apagar a foto: '+error.message);return}
    if(await salvar(chave,{foto_path:null,foto_por:null,foto_em:null}))dgDesenhar();
  };
  window.dgVerFoto=async function(chave){
    let x=DGD[chave]||{};if(!x.foto_path)return;
    let w=window.open('','_blank');
    let{data,error}=await db.storage.from(BUCKET).createSignedUrl(x.foto_path,600);
    if(error||!data){if(w)w.close();alert('Não consegui abrir a foto: '+((error&&error.message)||''));return}
    if(w)w.location=data.signedUrl;else location.href=data.signedUrl;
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
  let AN=false,AN_PERS=[],AN_SEQ=0;   // AN_PERS vazio = só o período do filtro
  const anSel=()=>AN_PERS.length?AN_PERS.slice():[$('dg-per').value];
  window.dgAnPerAplicar=function(){AN_PERS=[...document.querySelectorAll('#an-per-lista input:checked')].map(i=>i.value);anCarregar()};
  window.dgAnPerMarcar=function(v){document.querySelectorAll('#an-per-lista input').forEach(i=>i.checked=v===true?true:i.value===$('dg-per').value)};
  const ccN=c=>{c=String(c||'').trim();return /^\d{1,5}$/.test(c)?c.padStart(6,'0'):c};
  window.dgAnalise=function(){AN=!AN;$('dg-analise').style.display=AN?'block':'none';['dg-lista','dg-resumo','dg-avisos','dg-f-filtro','dg-f-busca'].forEach(id=>{let x=$(id);if(x)x.style.display=AN?'none':''});
    let b=$('dg-bt-anal');b.classList.toggle('on',AN);b.textContent=AN?'📋 Voltar para a lista':'📊 Análise dos abonos';
    if(AN)anCarregar()};
  async function todasQ(q){let o=[];for(let k=0;;k+=1000){let{data,error}=await q().range(k,k+999);if(error)throw error;o=o.concat(data||[]);if(!data||data.length<1000)break}return o}
  async function anCarregar(){
    await iniciar();let seq=++AN_SEQ,el=$('dg-analise'),rs=anSel().map(v=>v.split('|')),i=rs.map(r=>r[0]).sort()[0],f=rs.map(r=>r[1]).sort().pop();
    el.innerHTML='<div style="padding:20px;color:#64748b;font-size:13px">Carregando a análise...</div>';
    let L,dec={},ger={},ver=new Set();
    try{
      L=await todasQ(()=>{let q=db.from('descontos_epi').select('chave,cc,desc_cc,datinc,emissao,matricula,nome,funcao,produto,descricao,motivo,valor_desconto,integrado').order('chave');q=q.gte('datinc',i).lte('datinc',f);return q});
      L=L.filter(d=>rs.some(([a,b])=>d.datinc>=a&&d.datinc<=b));
      (await todasQ(()=>db.from('descontos_decisao').select('chave,decisao,gerente_decisao,gerente_por,gerente_obs,obs').order('chave'))).forEach(x=>dec[x.chave]=x);
      (await todasQ(()=>db.from('gerentes_cc_desconto').select('cc,email').order('id'))).forEach(g=>{let c=ccN(g.cc),e=String(g.email||'').trim().toLowerCase();if(!e)return;(ger[c]=ger[c]||[]);if(!ger[c].includes(e))ger[c].push(e)});
      // administradores e "somente visualizar" acompanham, mas não são gerentes: ficam fora da análise
      try{let{data,error}=await db.rpc('descontos_nao_gerentes');if(!error)(data||[]).forEach(x=>ver.add(String(typeof x==='string'?x:(x.descontos_nao_gerentes||x.email||'')).trim().toLowerCase()))}catch(e){}
    }catch(e){if(seq===AN_SEQ)el.innerHTML='<div style="padding:20px;color:#b91c1c">Não consegui carregar: '+E(e.message||e)+'</div>';return}
    if(seq!==AN_SEQ)return;
    let fech=d=>!!(ULT&&String(d.datinc||'')<=ULT),fin=d=>fech(d)?(d.integrado==='S'?'descontar':'abonar'):((dec[d.chave]||{}).decisao||(dec[d.chave]||{}).gerente_decisao||'');
    let soma=a=>a.reduce((s,d)=>s+(Number(d.valor_desconto)||0),0),pct=(a,b)=>b?Math.round(a/b*100)+'%':'–',eu=String(userEmail||'').trim().toLowerCase();
    let G={};L.forEach(d=>{let gs=(ger[ccN(d.cc)]||[]).filter(e=>!ver.has(e));if(!gs.length)return;gs.forEach(e=>(G[e]=G[e]||[]).push(d))});
    let rows=Object.keys(G).map(e=>{let a=G[e],ab=a.filter(d=>fin(d)==='abonar'),de=a.filter(d=>fin(d)==='descontar'),pe=a.filter(d=>!fin(d)),fun={};ab.forEach(d=>fun[d.matricula]=(fun[d.matricula]||0)+1);
      return{e,a,ab,de,pe,fun,resp:a.filter(d=>(dec[d.chave]||{}).gerente_decisao).length,rep:Object.values(fun).filter(n=>n>1).length}}).sort((x,y)=>soma(y.ab)-soma(x.ab));
    let max=Math.max(1,...rows.map(r=>soma(r.a)));
    let tab=`<div class="dg-tab"><table><thead><tr><th>Gerente</th><th class="n">Descontos</th><th class="n">Valor</th><th class="n">Abonado</th><th class="n">Descontado</th><th class="n">Sem decisão</th><th class="n" title="Valor abonado ÷ (abonado + descontado)">% abono em R$</th><th class="n">Respondeu no sistema</th><th class="n">Funcionários com 2+ abonos</th></tr></thead><tbody>${
      rows.map(r=>`<tr class="${r.e===eu?'eu':''}"><td style="font-weight:600">${E(r.e.split('@')[0])}${r.e===eu?' <span style="color:#1e40af;font-size:11px">(você)</span>':''}</td>
        <td class="n">${r.a.length}</td><td class="n">${R(soma(r.a))}</td><td class="n" style="color:#16a34a">${r.ab.length} · ${R(soma(r.ab))}</td><td class="n" style="color:#ea580c">${r.de.length} · ${R(soma(r.de))}</td>
        <td class="n">${r.pe.length} · ${R(soma(r.pe))}</td><td class="n"><b>${pct(soma(r.ab),soma(r.ab)+soma(r.de))}</b></td><td class="n">${r.resp}</td><td class="n" style="${r.rep?'color:#b45309;font-weight:700':''}">${r.rep}</td></tr>`).join('')}</tbody></table></div>`;
    let bar=(v,c,t,tot)=>v?`<div title="${t}: ${R(v)}" style="width:${v/tot*100}%;background:${c};height:100%;display:flex;align-items:center;justify-content:center;overflow:hidden;color:#0f172a;font-size:10.5px;font-weight:600;white-space:nowrap">${v/max>.14?R(v):''}</div>`:'';
    let graf=`<div class="dg-gcard"><h3>Abonado e descontado por gerente</h3><p>R$ de desconto dos centros de custo de cada gerente, pela decisão final</p>
      <div class="dg-gleg"><span><i style="background:#1baf7a"></i>Abonado</span><span><i style="background:#eb6834"></i>Descontado</span><span><i style="background:#cbd5e1"></i>Sem decisão</span></div>${
      rows.map(r=>`<div style="display:flex;align-items:center;gap:8px;margin:4px 0"><div style="width:130px;font-size:11.5px;text-align:right;color:${r.e===eu?'#1e40af;font-weight:700':'#64748b'}">${E(r.e.split('@')[0])}</div>
        <div style="flex:1;display:flex;align-items:center;gap:6px"><div style="display:flex;height:22px;width:${soma(r.a)/max*85}%;min-width:2px;border-radius:4px;overflow:hidden">${bar(soma(r.ab),'#1baf7a','Abonado',soma(r.a))}${bar(soma(r.de),'#eb6834','Descontado',soma(r.a))}${bar(soma(r.pe),'#cbd5e1','Sem decisão',soma(r.a))}</div>
        <span style="font-size:10.5px;font-weight:600;white-space:nowrap;color:#0f172a">${R(soma(r.a))}</span></div></div>`).join('')}</div>`;
    let meu=rows.find(r=>r.e===eu),det='';
    if(meu&&meu.ab.length){det=`<div class="dg-h">Seus abonos <span class="cz">${meu.ab.length} · ${R(soma(meu.ab))}</span></div><div class="dg-tab" style="max-height:520px"><table><thead><tr><th>Emissão</th><th>Funcionário</th><th>Produto</th><th>Motivo</th><th class="n">Desconto</th><th>Justificativa</th></tr></thead><tbody>${
      meu.ab.slice().sort((a,b)=>String(b.emissao||'').localeCompare(String(a.emissao||''))).map(d=>{let x=dec[d.chave]||{},j=String(x.gerente_obs||x.obs||'').trim(),n=meu.fun[d.matricula];
        return `<tr><td style="white-space:nowrap">${D(d.emissao)}</td><td><div style="font-weight:600">${E(d.nome||'')}${n>1?` <span style="color:#b45309;font-size:11px">· ${n} abonos</span>`:''}</div><div class="cz">${E(d.matricula)}</div></td>
          <td>${E(d.descricao||'')}<div class="cz">${E(d.produto)}</div></td><td>${E(MOT[d.motivo]||d.motivo||'')}</td><td class="n" style="font-weight:700">${R(d.valor_desconto)}</td>
          <td style="font-size:11.5px;color:#475569">${j?'“'+E(j)+'”':fech(d)?'<span class="cz">abonado na folha</span>':'–'}</td></tr>`}).join('')}</tbody></table></div>`}
    let T=rows.length?L.filter(d=>(ger[ccN(d.cc)]||[]).some(e=>!ver.has(e))):[];
    let tAb=T.filter(d=>fin(d)==='abonar'),tDe=T.filter(d=>fin(d)==='descontar'),tPe=T.filter(d=>!fin(d));
    let box=(t,v,c,sub)=>`<div>${t}<b style="color:${c}">${v}</b>${sub}</div>`;
    let ps=pers(),sel=anSel(),rot=v=>(ps.find(p=>p.ini+'|'+p.fim===v)||{rot:v}).rot;
    let txt=sel.length===1?rot(sel[0]):sel.length===ps.length?'Todos os períodos ('+sel.length+')':sel.length+' períodos';
    el.innerHTML=`<div class="dg-filtros" style="padding:10px 14px;align-items:center"><span class="dg-lbl" style="font-size:12px">Períodos da análise</span>
      <details style="position:relative"><summary class="dg-inp" style="cursor:pointer;list-style:none;min-width:230px;display:flex;justify-content:space-between;gap:8px"><span>${E(txt)}</span><span>▾</span></summary>
        <div style="position:absolute;z-index:30;top:38px;left:0;background:#fff;border:1px solid #e2e8f0;border-radius:10px;padding:10px;box-shadow:0 10px 30px #0f172a22;min-width:290px">
          <div style="display:flex;gap:6px;margin-bottom:8px"><button class="dg-btn" onclick="dgAnPerMarcar(true)">Marcar todos</button><button class="dg-btn" onclick="dgAnPerMarcar(false)">Só o do filtro</button></div>
          <div id="an-per-lista" style="max-height:280px;overflow:auto">${ps.map(p=>{let v=p.ini+'|'+p.fim,fe=ULT&&p.fim<=ULT;
            return `<label class="dg-lbl" style="display:flex;gap:8px;align-items:center;font-size:12.5px;color:#0f172a;padding:4px 2px;cursor:pointer;font-weight:500"><input type="checkbox" value="${v}" ${sel.includes(v)?'checked':''}> ${E(p.rot)} <span class="cz">${fe?'fechado':'em aberto'}</span></label>`}).join('')}</div>
          <button class="dg-btn" style="width:100%;margin-top:8px;background:#1e40af;color:#fff;border-color:#1e40af" onclick="dgAnPerAplicar()">Aplicar</button>
        </div></details>
      <span class="cz">Marque um ou mais períodos e clique em Aplicar. Período fechado = o que foi para a folha; em aberto = decisão atual.</span></div>
      <div class="dg-kpis">${box('Descontos',T.length.toLocaleString('pt-BR'),'#0f172a',R(soma(T)))+box('Abonado',R(soma(tAb)),'#16a34a',tAb.length+' item(ns) · '+pct(soma(tAb),soma(tAb)+soma(tDe))+' do decidido')+box('Descontado',R(soma(tDe)),'#ea580c',tDe.length+' item(ns)')+box('Sem decisão',tPe.length,'#0f172a',R(soma(tPe)))}</div>`+
      (rows.length?tab+graf+det:'<div class="dg-vazio">Nenhum desconto neste período.</div>');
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
