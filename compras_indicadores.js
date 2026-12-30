// compras_indicadores.js — aba Indicadores › Metas do painel de compras (compras.html)
// M02C21 · Lead Time Médio de Compras (regra do SLA, tabela 6.2): média de DIAS ÚTEIS entre a aprovação da SC na alçada
//   (último nível liberado) e a emissão do pedido — pedidos.leadtime_dias, calculado pelo
//   upload_compras.py. Mês = mês da emissão do pedido. Pedido sem SC ou sem aprovação na alçada fica fora. Menor é melhor.
// M02C86 · Elasticidade do Prazo de Pagamento: prazo médio de pagamento dos pedidos, em dias, ponderado pelo valor do pedido.
//   Os dias saem da condição de pagamento (COND_PAG): "30,60,90 DDL" = 60; à vista/antecipado = 0; "50% antecipado + 50% 30 DDL" = 15;
//   Só pedidos emitidos e aprovados (ver pagVale). Cartão em N vezes = parcelas de 30 dias. Condição sem dias (ex.: "20 PARCELAS") fica fora da conta. Maior é melhor.
// Mesmo modelo da aba Indicadores de contratos (notas.html): filtros no menu lateral, cards, gráficos mês a mês, rankings, mapa de calor.
(function(){
  const MI={dados:null,desde:null,erro:null,carregando:false,
    f:{fil:'',setor:'',comp:'',tipo:'',grpFora:[],st:[],meses:12,sde:'',sate:''}};
  // grupos desmarcados no filtro (fica salvo no navegador)
  try{MI.f.grpFora=JSON.parse(localStorage.getItem('compras_ind_grp_fora')||'[]')||[]}catch(e){MI.f.grpFora=[]}
  window.MI=MI;
  const $=id=>document.getElementById(id);
  // setor do comprador (compras.html carrega a tabela compras_setor_usuario; quem não está lá = OUTROS)
  const setor=c=>window.setorDe?window.setorDe(c):'OUTROS';
  const passa=(p,F)=>(!F.fil||p.fil===F.fil)&&(!F.setor||setor(p.comp)===F.setor)&&(!F.comp||p.comp===F.comp)&&(!F.tipo||p.tipo===F.tipo)&&!(F.grpFora||[]).includes(p.grp)&&(!F.st||!F.st.length||F.st.includes(p.status||'Sem status'));
  const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const iso=d=>{let x=new Date(d);return x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0')};
  const dt=s=>new Date(String(s).slice(0,10)+'T12:00');
  const dias=(a,b)=>Math.round((dt(b)-dt(a))/864e5);
  const tD=s=>s?String(s).slice(8,10)+'/'+String(s).slice(5,7)+'/'+String(s).slice(0,4):'—';
  const N=(v,c)=>v==null||isNaN(v)?'—':Number(v).toLocaleString('pt-BR',{maximumFractionDigits:c==null?1:c});
  const R0=v=>'R$ '+Number(v||0).toLocaleString('pt-BR',{maximumFractionDigits:0});
  const Rmi=v=>{v=Number(v)||0;let a=Math.abs(v);return a>=1e6?'R$ '+N(v/1e6,2)+' mi':a>=1e3?'R$ '+N(v/1e3,0)+' mil':R0(v)};
  const MESN=['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'];
  const mesTxt=m=>m?MESN[+m.slice(5,7)-1]+'/'+m.slice(2,4):'';
  const mesLongo=m=>m?['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'][+m.slice(5,7)-1]+' de '+m.slice(0,4):'';
  const fimMes=m=>iso(new Date(+m.slice(0,4),+m.slice(5,7),0));
  const mesMais=m=>{let y=+m.slice(0,4),mm=+m.slice(5,7)+1;if(mm>12){y++;mm=1}return y+'-'+String(mm).padStart(2,'0')};
  const COR={lead:'#257de0',mediana:'#00b894',prazo:'#7c3aed',simples:'#a78bfa',meta:'#666666',txt:'#191919',txt2:'#666666',grade:'#e5e7eb'};

  // ── condição de pagamento → dias (média das parcelas; com % antecipado, média ponderada pelos %) ──
  const _media=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:null;
  function _segDias(t){
    if(/ANTEC|VISTA|ENTRADA|ENTREGA|EMBARQ|FUNDO FIXO/.test(t)&&!/\d+\s*(DD|DDL|DIA)/.test(t))return 0;
    let nums=(t.match(/\d+/g)||[]).map(Number).filter(n=>n>0&&n<=400);
    return nums.length?_media(nums):null;
  }
  function condDias(txt){
    let t=String(txt||'').toUpperCase().replace(/\s+/g,' ').trim();if(!t)return null;
    if(/PARCELAS/.test(t))return null;
    t=t.replace(/\b100\s*%/,'').trim();   // "PAGAMENTO ANTECIPADO 100%" = antecipado
    if(t.includes('%')){
      let partes=[...t.matchAll(/(\d+)\s*%([^%]*?)(?=\d+\s*%|$)/g)],tot=0,soma=0;
      for(const p of partes){let pc=+p[1],d=_segDias(p[2]);if(d==null)return null;tot+=pc;soma+=pc*d}
      return tot?soma/tot:null;
    }
    if(/CART/.test(t)){
      let nums=(t.replace(/\d+\s*X/,'').match(/\d+/g)||[]).map(Number).filter(n=>n>0);
      if(nums.length)return _media(nums);
      let n=+((t.match(/(\d+)\s*X/)||[])[1]||1);return 30*(n+1)/2;
    }
    if(/VISTA|ANTEC|NA ENTREGA|FUNDO FIXO/.test(t))return 0;
    let nums=(t.match(/\d+/g)||[]).map(Number);
    return nums.length?_media(nums):null;
  }
  window.miCondDias=condDias;
  // M02C86 (prazo de pagamento) só conta pedido emitido E aprovado: fora eliminado por resíduo, em aprovação, rejeitado e reprovado.
  // Vale o status, não a data de aprovação (milhares de pedidos já recebidos estão sem essa data). O lead time (M02C21) não muda.
  const pagVale=st=>!/elimin|em aprova|rejeit|reprov/i.test(st||'');

  // ── dados: pedidos (uma linha por pedido × filial) desde o início do histórico ──
  function inicioHist(){let h=new Date(),n=MI.f.meses||36;return iso(new Date(h.getFullYear(),h.getMonth()-n,1))}
  async function carregar(forcar){
    let desde=inicioHist();
    if(!forcar&&MI.dados&&MI.desde&&MI.desde<=desde)return;
    MI.carregando=true;MI.erro=null;
    try{
      let cols='C7_NUM,C7_FILIAL,DESC_FILIAL,EMISSAO_PEDIDO,APROVACAO_PEDIDO,APROV_ALCADA_SC,COND_PAG,C7_TOTAL,leadtime_dias,Comp,TIPO_PEDIDO,FORNECEDOR,STATUS_PEDIDO,DESC_GRPPROD,C7_CONTRA,C7_NUMSC';
      let rows=await sbGet('pedidos',cols,n=>{let el=$('mi-prog');if(el)el.textContent=n.toLocaleString('pt-BR')+' pedidos…'},'EMISSAO_PEDIDO=gte.'+desde,'C7_NUM,C7_FILIAL');
      MI.dados=rows.map(r=>{let cp=String(r.COND_PAG||'').trim();return {num:String(r.C7_NUM||'').trim(),fil:String(r.C7_FILIAL||'').trim(),
        filNome:String(r.DESC_FILIAL||'').replace(/^FILIAL\s+/i,'').trim(),emi:String(r.EMISSAO_PEDIDO||'').slice(0,10),aprSC:r.APROV_ALCADA_SC?String(r.APROV_ALCADA_SC).slice(0,10):'',fimL:String(r.EMISSAO_PEDIDO||'').slice(0,10),
        cond:cp,pgVale:pagVale(r.STATUS_PEDIDO),prazo:pagVale(r.STATUS_PEDIDO)?condDias(cp):null,valor:Number(r.C7_TOTAL)||0,lead:r.leadtime_dias==null?null:Number(r.leadtime_dias),comp:String(r.Comp||'').trim()||'NAO IDENTIFICADO',
        tipo:String(r.TIPO_PEDIDO||'').trim()||'—',forn:String(r.FORNECEDOR||'').trim(),status:String(r.STATUS_PEDIDO||'').trim(),grp:String(r.DESC_GRPPROD||'').trim()||'Sem grupo',contra:String(r.C7_CONTRA||'').trim(),sc:String(r.C7_NUMSC||'').trim()}})
        .filter(p=>p.emi);
      MI.desde=desde;
    }catch(e){MI.erro=e.message||String(e)}
    MI.carregando=false;
  }

  function agrupa(ps){
    let L=ps.map(p=>p.lead).filter(v=>v!=null).sort((a,b)=>a-b);
    let comP=ps.filter(p=>p.prazo!=null),vP=comP.reduce((t,p)=>t+p.valor,0);
    let pmp=vP>0?comP.reduce((t,p)=>t+p.prazo*p.valor,0)/vP:null,pms=comP.length?_media(comP.map(p=>p.prazo)):null;
    let v30=comP.filter(p=>p.prazo>30).reduce((t,p)=>t+p.valor,0);
    return {n:ps.length,nL:L.length,lm:L.length?_media(L):null,med:L.length?L[Math.floor(L.length/2)]:null,p90:L.length?L[Math.floor(L.length*0.9)]:null,
      nP:comP.length,vP,pmp,pms,p30:vP?v30/vP*100:null,v:ps.reduce((t,p)=>t+p.valor,0),semP:ps.filter(p=>p.pgVale&&p.prazo==null).length,naoAp:ps.filter(p=>!p.pgVale).length};
  }
  // metas gravadas no banco (tabela indicadores_metas, painel 'compras'), valendo para todos — bq-metas.js
  const METAS=BQMetas('compras','compras_ind_meta',()=>{if($('mi-corpo')&&MI.dados)render()});
  function meta(){let m=METAS.get();if(m.lead===undefined)m.lead=10;return m}
  window.miMeta=(k,v)=>METAS.set(k,v);
  window.miSet=(k,v)=>{MI.f[k]=v;render()};
  window.miAtalho=t=>{let h=new Date(),y=h.getFullYear(),mo=h.getMonth();
    if(t==='mes'){MI.f.sde=iso(new Date(y,mo,1));MI.f.sate=iso(h)}
    else if(t==='ant'){MI.f.sde=iso(new Date(y,mo-1,1));MI.f.sate=iso(new Date(y,mo,0))}
    else if(t==='30'){MI.f.sde=iso(new Date(+h-29*864e5));MI.f.sate=iso(h)}
    else if(t==='ano'){MI.f.sde=y+'-01-01';MI.f.sate=iso(h)}
    else if(t==='hist'){MI.f.sde='hist';MI.f.sate=''}
    render()};
  window.miCondMet=m=>{MI.condMet=m;render()};
  // ── maiores ofensores do prazo de pagamento: à vista, antecipado e cartão (só pedidos que contam no M02C86) ──
  const OFT=[['','Todos'],['ant','Antecipado'],['vis','À vista'],['car','Cartão']];
  function formaPg(c){c=String(c||'').toUpperCase();return /CART/.test(c)?'car':/ANTEC/.test(c)?'ant':/VISTA|FUNDO FIXO|NA ENTREGA/.test(c)?'vis':''}
  // impacto = quantos dias o prazo médio ponderado subiria (+) ou cairia (−) sem aqueles pedidos
  function ofensores(ps){
    let c=ps.filter(p=>p.prazo!=null),vT=c.reduce((t,p)=>t+p.valor,0),sT=c.reduce((t,p)=>t+p.prazo*p.valor,0);
    let imp=(v,sv)=>vT-v>0.005?(sT-sv)/(vT-v)-sT/vT:null;
    let L=c.map(p=>({p,f:formaPg(p.cond),imp:imp(p.valor,p.prazo*p.valor)})).filter(x=>x.f).sort((a,b)=>b.p.valor-a.p.valor);
    return {L,vT,imp};
  }
  window.miOf=(k,v)=>{MI[k]=v;render()};
  window.miOfComp=el=>{let c=el.dataset.comp;MI.ofComp=MI.ofComp===c?'':c;render()};
  window.miMesClick=m=>{MI.f.sde=m+'-01';MI.f.sate=fimMes(m);render()};
  window.miRecarregar=async()=>{MI.dados=null;await render(true)};

  // ── gráficos SVG (mesmo desenho da aba de contratos) ──
  function eixoY(max){let p=Math.pow(10,Math.floor(Math.log10(max||1))),n=Math.ceil((max||1)/p);let st=n<=2?p/2:n<=5?p:p*2;let top=Math.ceil((max||1)/st)*st;let t=[];for(let v=0;v<=top+1e-9;v+=st)t.push(v);return {top,t}}
  function eixoX(meses,X,H,larg,y0){let ap=larg<38,fs=larg<30?9.5:10.5;
    return meses.map((m,i)=>ap?'<text transform="translate('+(X(i)+4)+','+(y0+12)+') rotate(-40)" text-anchor="end" font-size="'+fs+'" fill="'+COR.txt2+'">'+mesTxt(m)+'</text>'
      :'<text x="'+X(i)+'" y="'+(H-10)+'" text-anchor="middle" font-size="'+fs+'" fill="'+COR.txt2+'">'+mesTxt(m)+'</text>').join('')}
  function svgLinhas(meses,series,fmtY,metaV,metaTxt,minTop){
    let n=meses.length||1,W=1040,L=50,R=70,T=30,pw=W-L-R,B=(pw/Math.max(1,n-1)<38?44:30)+(series.some(x=>x.baixo)?16:0),H=250+B-30,ph=H-T-B;
    let vals=series.flatMap(s=>s.v.filter(v=>v!=null));if(metaV!=null)vals.push(metaV);let y=eixoY(Math.max(minTop||1,...vals)*1.08);
    let Y=v=>T+ph-(v/y.top)*ph,X=i=>n===1?L+pw/2:L+pw*i/(n-1);
    let g=y.t.map(v=>'<line x1="'+L+'" x2="'+(W-R)+'" y1="'+Y(v)+'" y2="'+Y(v)+'" stroke="'+COR.grade+'"/><text x="'+(L-6)+'" y="'+(Y(v)+4)+'" text-anchor="end" font-size="10.5" fill="'+COR.txt2+'">'+fmtY(v)+'</text>').join('');
    let mt=metaV!=null?'<line x1="'+L+'" x2="'+(W-R)+'" y1="'+Y(metaV)+'" y2="'+Y(metaV)+'" stroke="'+COR.meta+'" stroke-width="1.5" stroke-dasharray="5 4"/><text x="'+(W-R+6)+'" y="'+(Y(metaV)+4)+'" font-size="10.5" fill="'+COR.txt2+'">meta '+metaTxt+'</text>':'';
    let ls=series.map(s=>{let pts=s.v.map((v,i)=>v==null?null:[X(i),Y(v)]),d='',seg=false;pts.forEach(p=>{if(!p){seg=false;return}d+=(seg?'L':'M')+p[0].toFixed(1)+','+p[1].toFixed(1);seg=true});
      let last=-1;s.v.forEach((v,i)=>{if(v!=null)last=i});
      let dots=pts.map((p,i)=>p?'<circle cx="'+p[0]+'" cy="'+p[1]+'" r="'+(i===last?4.5:3)+'" fill="'+s.cor+'" stroke="#fff" stroke-width="2"/>':'').join('');
      let fs=pw/Math.max(1,n-1)<34?9:10.5;
      let lab=pts.map((p,i)=>{if(!p)return '';let y1=s.baixo?p[1]+15:p[1]-8;
        return '<text x="'+p[0]+'" y="'+y1+'" text-anchor="middle" font-size="'+fs+'" font-weight="700" fill="'+(s.corTxt||COR.txt)+'" paint-order="stroke" stroke="#fff" stroke-width="3">'+fmtY(s.v[i])+'</text>'}).join('');
      return '<path d="'+d+'" fill="none" stroke="'+s.cor+'" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>'+dots+lab}).join('');
    let hit=meses.map((m,i)=>{let tip=esc(mesLongo(m))+series.map(s=>'|'+s.nome+': '+(s.v[i]==null?'—':fmtY(s.v[i]))).join('')+(series[0].extra?'|'+series[0].extra[i]:'');
      let w=pw/Math.max(1,n-1);return '<rect x="'+(X(i)-w/2)+'" y="'+T+'" width="'+w+'" height="'+ph+'" fill="transparent" data-tip="'+tip+'"/>'}).join('');
    return '<svg viewBox="0 0 '+W+' '+H+'" class="ind-svg" role="img">'+g+mt+ls+hit+eixoX(meses,X,H,pw/Math.max(1,n-1),T+ph+(series.some(x=>x.baixo)?16:0))+'</svg>';
  }
  function hBarras(itens,fmt,cor){let max=Math.max(1,...itens.map(i=>i.v));
    return itens.map(i=>'<div class="ind-hb" data-tip="'+esc(i.tip)+'"><div class="ind-hb-l" title="'+esc(i.nome)+'">'+esc(i.nome)+'</div><div class="ind-hb-t"><div style="width:'+(i.v/max*100).toFixed(1)+'%;background:'+cor+'"></div></div><div class="ind-hb-v">'+fmt(i.v)+'<i>'+esc(i.sub||'')+'</i></div></div>').join('')||'<div class="herdado">Nada no período.</div>'}
  function faixas(lista,defs,peso,unid){
    let tot=lista.reduce((t,p)=>t+peso(p),0)||1;
    return '<div class="ind-faixa">'+defs.map(([n,f,c])=>{let x=lista.filter(f),v=x.reduce((t,p)=>t+peso(p),0);return v?'<div style="flex:'+v+';background:'+c+'" data-tip="'+esc(n)+'|'+N(v/tot*100)+'%|'+x.length+' pedidos · '+Rmi(x.reduce((t,p)=>t+p.valor,0))+'"></div>':''}).join('')+'</div>'+
      '<div class="ind-faixa-leg">'+defs.map(([n,f,c])=>{let x=lista.filter(f),v=x.reduce((t,p)=>t+peso(p),0);return '<div><span class="ind-sw" style="background:'+c+'"></span>'+n+'<b>'+N(v/tot*100,0)+'%</b><i>'+x.length+' ped. · '+Rmi(x.reduce((t,p)=>t+p.valor,0))+'</i></div>'}).join('')+'</div>';
  }

  async function render(forcar){
    let box=$('mi-corpo');if(!box)return;
    if(!MI.dados||forcar||(MI.desde&&MI.desde>inicioHist())){
      if(MI.carregando)return;
      box.innerHTML='<div class="msg-vazio" style="padding:40px;text-align:center;color:#64748b">Carregando os pedidos… <span id="mi-prog"></span></div>';
      await carregar(forcar);
    }
    if(MI.erro){box.innerHTML='<div style="padding:40px;text-align:center;color:#b91c1c">Não consegui carregar os pedidos: '+esc(MI.erro)+' <button class="tit-bt" style="width:auto" onclick="miRecarregar()">Tentar de novo</button></div>';return}
    let F=MI.f,mt=meta(),todos=MI.dados;
    let fils=[...new Map(todos.map(p=>[p.fil,p.filNome])).entries()].sort((a,b)=>a[0]<b[0]?-1:1);
    let setores=[...new Set([...Object.values(window.COMP_SETOR||{}),'OUTROS'])].sort((a,b)=>a==='OUTROS'?1:b==='OUTROS'?-1:a<b?-1:1);
    let stats=[...new Set(todos.map(p=>p.status||'Sem status'))].sort();
    let comps=[...new Set(todos.filter(p=>!F.setor||setor(p.comp)===F.setor).map(p=>p.comp))].sort(),tipos=[...new Set(todos.map(p=>p.tipo))].sort(),grps=[...new Set(todos.map(p=>p.grp))].sort();
    if(F.comp&&!comps.includes(F.comp))F.comp='';
    let base=todos.filter(p=>passa(p,F));
    base.forEach(p=>p.mes=p.emi.slice(0,7));
    let hoje=iso(new Date()).slice(0,7),ms=[...new Set(base.map(p=>p.mes))].filter(m=>m<=hoje).sort();
    if(!ms.length){box.innerHTML='<div class="tit-lay">'+filtrosHtml(fils,setores,comps,tipos,grps,mt,stats)+'<div class="tit-main ind"><div class="msg-vazio">Nenhum pedido com esses filtros.</div></div></div>';return}
    let meses=[];for(let m=ms[0];m<=ms[ms.length-1];m=mesMais(m))meses.push(m);
    if(F.meses)meses=meses.slice(-F.meses);
    let porMes=meses.map(m=>agrupa(base.filter(p=>p.mes===m))),k=meses.length;
    if(F.sde==='hist'){F.sde=meses[0]+'-01';F.sate=fimMes(meses[k-1])}
    if(!F.sde&&!F.sate){let u=meses[k-1];F.sde=u+'-01';F.sate=fimMes(u)}
    let sde=F.sde||'0000-01-01',sate=F.sate||'9999-12-31';if(sde>sate)[sde,sate]=[sate,sde];
    let noPer=base.filter(p=>meses.includes(p.mes)),per=agrupa(noPer);
    let doPer=base.filter(p=>p.emi>=sde&&p.emi<=sate),cur=agrupa(doPer);
    let nd=F.sde&&F.sate?dias(sde,sate)+1:0,ant=null;
    if(nd>0){let a1=iso(new Date(+dt(sde)-nd*864e5)),a2=iso(new Date(+dt(sde)-864e5));ant=agrupa(base.filter(p=>p.emi>=a1&&p.emi<=a2));if(!ant.n)ant=null}
    let side=filtrosHtml(fils,setores,comps,tipos,grps,mt,stats);   // depois do De/Até padrão, para as datas aparecerem no menu
    let selTxt=(F.sde?'de '+tD(sde):'')+(F.sate?' até '+tD(sate):'');
    let tri=(i0,i1)=>agrupa(base.filter(p=>meses.slice(Math.max(0,i0),i1).includes(p.mes)));
    let t3=k>=6?tri(k-3,k):null,t3a=k>=6?tri(k-6,k-3):null;
    let seta=(v,a,menorMelhor,un)=>{if(v==null||a==null)return '';let d=v-a;if(Math.abs(d)<0.05)return '<span class="ind-delta">= igual ao período anterior</span>';let bom=menorMelhor?d<0:d>0;
      return '<span class="ind-delta" style="color:'+(bom?'#0a7d1c':'#c0392b')+'">'+(d>0?'▲':'▼')+' '+N(Math.abs(d))+'</span>'+(un||'')+' <span class="herdado">vs. os '+nd+' dias anteriores</span>'};
    let stMax=(v,m,un)=>m==null||v==null?'':v<=m?'<span class="ind-st bom">✓ dentro da meta ('+N(m)+un+')</span>':'<span class="ind-st ruim">✕ acima da meta ('+N(m)+un+')</span>';
    let stMin=(v,m,un)=>m==null||v==null?'':v>=m?'<span class="ind-st bom">✓ dentro da meta ('+N(m)+un+')</span>':'<span class="ind-st ruim">✕ abaixo da meta ('+N(m)+un+')</span>';

    let hero='<div class="ind-heros">'+
      '<div class="ind-hero"><div class="ind-cod">M02C21</div><div class="ind-tit">Lead Time Médio de Compras</div><div class="ind-big" style="color:#1d4ed8">'+N(cur.lm)+' <small>dias úteis</small></div>'+
        '<div class="ind-sub">SC aprovada na alçada → pedido emitido · só pedidos de compra '+selTxt+' '+seta(cur.lm,ant&&ant.lm,true,' dias')+'</div>'+
        '<div class="ind-sub">mediana <b>'+N(cur.med,0)+'</b> dia(s) · 90% em até <b>'+N(cur.p90,0)+'</b> dias · '+cur.nL+' pedidos com SC</div>'+stMax(cur.lm,mt.lead,' dias')+'</div>'+
      '<div class="ind-hero"><div class="ind-cod">M02C86</div><div class="ind-tit">Elasticidade do Prazo de Pagamento</div><div class="ind-big" style="color:'+COR.prazo+'">'+N(cur.pmp)+' <small>dias</small></div>'+
        '<div class="ind-sub">prazo médio de pagamento, ponderado pelo valor · só pedidos aprovados '+selTxt+' '+seta(cur.pmp,ant&&ant.pmp,false,' dias')+'</div>'+
        '<div class="ind-sub">média simples <b>'+N(cur.pms)+'</b> dias · <b>'+N(cur.p30,0)+'%</b> do valor com prazo acima de 30 dias · '+cur.nP+' pedidos ('+Rmi(cur.vP)+')</div>'+stMin(cur.pmp,mt.prazo,' dias')+'</div>'+
      '<div class="ind-hero ind-hero-per"><div class="ind-cod">No período ('+mesTxt(meses[0])+' a '+mesTxt(meses[k-1])+')</div>'+
        '<div class="ind-mini"><span>Lead time médio</span><b>'+N(per.lm)+' dias</b><i>mediana '+N(per.med,0)+' · '+per.nL.toLocaleString('pt-BR')+' pedidos com SC</i></div>'+
        '<div class="ind-mini"><span>Prazo médio de pagamento</span><b>'+N(per.pmp)+' dias</b><i>média simples '+N(per.pms)+' dias</i></div>'+
        '<div class="ind-mini"><span>Pedidos</span><b>'+per.n.toLocaleString('pt-BR')+'</b><i>'+Rmi(per.v)+' · '+per.semP+' com condição sem dias e '+per.naoAp.toLocaleString('pt-BR')+' não aprovados/eliminados (fora do M02C86)</i></div>'+
        (t3?'<div class="ind-mini"><span>Tendência (3m × 3m antes)</span><b style="color:'+(t3.lm<=t3a.lm?'#0a7d1c':'#c0392b')+'">'+(t3.lm<=t3a.lm?'▼ lead time caindo':'▲ lead time subindo')+'</b><i>'+N(t3a.lm)+' → '+N(t3.lm)+' dias · prazo '+N(t3a.pmp)+' → '+N(t3.pmp)+' dias</i></div>':'')+
      '</div></div>';

    // faixas
    let fxL=[['Até 7 dias',p=>p.lead<=7,'#0a7d1c'],['8 a 15 dias',p=>p.lead>7&&p.lead<=15,'#0aac23'],['16 a 30 dias',p=>p.lead>15&&p.lead<=30,'#fbb315'],['31 a 60 dias',p=>p.lead>30&&p.lead<=60,'#f18a59'],['Mais de 60 dias',p=>p.lead>60,'#dc3c3d']];
    let fxP=[['À vista / antecipado',p=>p.prazo<=0,'#dc3c3d'],['1 a 15 dias',p=>p.prazo>0&&p.prazo<=15,'#f18a59'],['16 a 30 dias',p=>p.prazo>15&&p.prazo<=30,'#fbb315'],['31 a 60 dias',p=>p.prazo>30&&p.prazo<=60,'#0aac23'],['Mais de 60 dias',p=>p.prazo>60,'#0a7d1c']];
    let distL=faixas(doPer.filter(p=>p.lead!=null),fxL,()=>1),distP=faixas(doPer.filter(p=>p.prazo!=null),fxP,p=>p.valor);

    // rankings
    let grupo=campo=>{let G={};doPer.forEach(p=>{let g=G[p[campo]]=G[p[campo]]||{nome:p[campo]||'—',n:0,nL:0,sL:0,vP:0,sP:0,v:0};g.n++;g.v+=p.valor;if(p.lead!=null){g.nL++;g.sL+=p.lead}if(p.prazo!=null){g.vP+=p.valor;g.sP+=p.prazo*p.valor}});
      return Object.values(G).map(g=>Object.assign(g,{lm:g.nL?g.sL/g.nL:null,pmp:g.vP?g.sP/g.vP:null}))};
    let gc=grupo('comp'),gg=grupo('grp');
    let rkL=gc.filter(g=>g.lm!=null).sort((a,b)=>b.lm-a.lm).slice(0,12).map(g=>({nome:g.nome,v:g.lm,sub:g.nL+' pedidos',tip:g.nome+'|Lead time médio: '+N(g.lm)+' dias|'+g.nL+' pedidos com SC'}));
    let rkP=gc.filter(g=>g.pmp!=null).sort((a,b)=>b.pmp-a.pmp).slice(0,12).map(g=>({nome:g.nome,v:g.pmp,sub:Rmi(g.vP),tip:g.nome+'|Prazo médio: '+N(g.pmp)+' dias|'+Rmi(g.vP)+' em pedidos'}));

    // mapa de calor: filial × mês (lead time médio)
    let filsP=[...new Set(noPer.map(p=>p.fil))].sort(),nomeF={};noPer.forEach(p=>nomeF[p.fil]=p.filNome);
    let rampa=['#eef5fd','#cce3fd','#9dc8f7','#6aabf1','#338ced','#2370cd','#1757ac','#0e3d7e'];
    let calor='<table class="ind-calor"><thead><tr><th>Filial</th>'+meses.map(m=>'<th>'+mesTxt(m)+'</th>').join('')+'</tr></thead><tbody>'+filsP.map(f=>'<tr><th title="'+esc(nomeF[f])+'">'+esc(f)+' '+esc((nomeF[f]||'').slice(0,14))+'</th>'+meses.map(m=>{let d=agrupa(noPer.filter(x=>x.fil===f&&x.mes===m));
        if(d.lm==null)return '<td class="vz">·</td>';let ix=Math.min(rampa.length-1,Math.floor(d.lm/60*rampa.length));
        return '<td style="background:'+rampa[ix]+';color:'+(ix>=4?'#fff':'#191919')+'" data-tip="Filial '+esc(f+' '+(nomeF[f]||''))+' · '+esc(mesLongo(m))+'|Lead time médio: '+N(d.lm)+' dias|'+d.nL+' pedidos com SC|Prazo médio de pagamento: '+N(d.pmp)+' dias">'+N(d.lm,0)+'</td>'}).join('')+'</tr>').join('')+'</tbody></table>'+
      '<div class="ind-rampa"><span>0</span>'+rampa.map(c=>'<i style="background:'+c+'"></i>').join('')+'<span>60 dias ou mais</span></div>';

    // pedidos mais demorados
    let lentos=doPer.filter(p=>p.lead!=null).sort((a,b)=>b.lead-a.lead).slice(0,10);
    let lentosHtml=lentos.length?'<table class="ind-tab"><thead><tr><th>Pedido</th><th>Comprador</th><th class="n">SC aprovada</th><th class="n">Pedido emitido</th><th class="n">Dias úteis</th><th class="n">Valor</th></tr></thead><tbody>'+
      lentos.map(p=>'<tr><td>'+esc(p.fil+'/'+p.num)+'</td><td>'+esc(p.comp)+'</td><td class="n">'+tD(p.aprSC)+'</td><td class="n">'+tD(p.fimL)+'</td><td class="n"><b>'+p.lead+'</b></td><td class="n">'+R0(p.valor)+'</td></tr>').join('')+'</tbody></table>':'<div class="herdado">Nada no período.</div>';

    // condições de pagamento do período → dias usados
    let CD={};doPer.filter(p=>p.pgVale).forEach(p=>{let c=CD[p.cond||'(vazia)']=CD[p.cond||'(vazia)']||{c:p.cond||'(vazia)',d:p.prazo,n:0,v:0};c.n++;c.v+=p.valor});
    let conds=Object.values(CD).sort((a,b)=>b.v-a.v);
    let condHtml='<div style="max-height:320px;overflow:auto"><table class="ind-tab"><thead><tr><th>Condição de pagamento</th><th class="n">Dias usados</th><th class="n">Pedidos</th><th class="n">Valor</th></tr></thead><tbody>'+
      conds.map(c=>'<tr><td>'+esc(c.c)+'</td><td class="n">'+(c.d==null?'<span style="color:#b45309">sem dias (fora)</span>':'<b>'+N(c.d)+'</b>')+'</td><td class="n">'+c.n+'</td><td class="n">'+R0(c.v)+'</td></tr>').join('')+'</tbody></table></div>';

    // maiores ofensores (à vista / antecipado / cartão) do período
    let OF=ofensores(doPer),oft=MI.ofTipo||'',ofL=OF.L.filter(x=>!oft||x.f===oft),ofG={};
    let sm=l=>l.reduce((t,x)=>t+x.p.valor,0),im=l=>OF.imp(sm(l),l.reduce((t,x)=>t+x.p.prazo*x.p.valor,0));
    let dd=v=>v==null?'—':Math.abs(v)<0.05?'0,0 d':(v>0?'+':'−')+N(Math.abs(v))+' d',pct=v=>OF.vT?N(v/OF.vT*100)+'%':'—';
    ofL.forEach(x=>(ofG[x.p.comp]=ofG[x.p.comp]||[]).push(x));
    let ofC=Object.entries(ofG).map(([c,l])=>({c,l,v:sm(l),i:im(l)})).sort((a,b)=>b.v-a.v);
    if(MI.ofComp&&!ofG[MI.ofComp])MI.ofComp='';
    let ofP=ofL.filter(x=>!MI.ofComp||x.p.comp===MI.ofComp),ofN=MI.ofTudo?ofP.length:20,nomeOf=f=>OFT.find(x=>x[0]===f)[1];
    let ofHtml='<div class="sla-mes-met">'+OFT.map(([v,t])=>{let l=OF.L.filter(x=>!v||x.f===v);return '<button class="tit-bt'+(v===oft?' on':'')+'" onclick="miOf(\'ofTipo\',\''+v+'\')">'+t+' · '+l.length+' ped. · '+Rmi(sm(l))+'</button>'}).join('')+'</div>'+
      (ofL.length?'<div class="herdado" style="margin-bottom:8px">Juntos: <b>'+Rmi(sm(ofL))+'</b>, '+pct(sm(ofL))+' do valor comprado. Sem eles, o prazo médio de '+N(cur.pmp)+' dias mudaria <b>'+dd(im(ofL))+'</b>.</div>'+
      '<div style="max-height:260px;overflow:auto;margin-bottom:12px"><table class="ind-tab" id="of-comp"><thead><tr><th>Comprador (clique para filtrar os pedidos)</th><th class="n">Pedidos</th><th class="n">Valor</th><th class="n">% do valor</th><th class="n">Impacto no prazo médio</th></tr></thead><tbody>'+
      ofC.map(g=>'<tr'+(g.c===MI.ofComp?' class="sel"':'')+' style="cursor:pointer" data-comp="'+esc(g.c)+'" onclick="miOfComp(this)"><td>'+esc(g.c)+'</td><td class="n">'+g.l.length+'</td><td class="n"><b>'+R0(g.v)+'</b></td><td class="n">'+pct(g.v)+'</td><td class="n">'+dd(g.i)+'</td></tr>').join('')+'</tbody></table></div>'+
      '<div class="ind-h">Pedidos'+(MI.ofComp?' de '+esc(MI.ofComp)+' <button class="tit-bt" style="width:auto;margin:0 0 0 6px;padding:3px 10px" onclick="miOf(\'ofComp\',\'\')">Ver todos os compradores</button>':'')+'</div>'+
      '<div style="max-height:460px;overflow:auto"><table class="ind-tab" id="of-ped"><thead><tr><th class="n">#</th><th>Pedido</th><th>Filial</th><th class="n">Emissão</th><th>Comprador</th><th>Fornecedor</th><th>Grupo</th><th>Condição</th><th>Status</th><th class="n">Valor</th><th class="n">Impacto</th></tr></thead><tbody>'+
      ofP.slice(0,ofN).map((x,i)=>'<tr><td class="n">'+(i+1)+'</td><td><b>'+esc(x.p.num)+'</b></td><td>'+esc(x.p.fil+' '+x.p.filNome)+'</td><td class="n">'+tD(x.p.emi)+'</td><td>'+esc(x.p.comp)+'</td><td>'+esc(x.p.forn)+'</td><td>'+esc(x.p.grp)+'</td><td>'+esc(x.p.cond)+'</td><td>'+esc(x.p.status)+'</td><td class="n"><b>'+R0(x.p.valor)+'</b></td><td class="n">'+dd(x.imp)+'</td></tr>').join('')+'</tbody></table></div>'+
      (ofP.length>20?'<button class="tit-bt" style="width:auto" onclick="miOf(\'ofTudo\','+!MI.ofTudo+')">'+(MI.ofTudo?'Ver só os 20 maiores':'Ver todos os '+ofP.length+' pedidos')+'</button>':'')
      :'<div class="herdado">Nenhum pedido assim no período.</div>');

    // matriz condição de pagamento × mês (meses do gráfico); métrica escolhida nos botões
    let CM=[['v','Valor (R$)'],['n','Pedidos'],['pv','% do valor do mês']],cmet=CM.some(x=>x[0]===MI.condMet)?MI.condMet:'v';
    let noPg=noPer.filter(p=>p.pgVale),CX={},totM={};noPg.forEach(p=>{let k=p.cond||'(vazia)',c=CX[k]=CX[k]||{c:k,d:p.prazo,m:{},n:0,v:0};let x=c.m[p.mes]=c.m[p.mes]||{n:0,v:0};x.n++;x.v+=p.valor;c.n++;c.v+=p.valor;
      let t=totM[p.mes]=totM[p.mes]||{n:0,v:0};t.n++;t.v+=p.valor});
    let condsM=Object.values(CX).sort((a,b)=>b.v-a.v),totV=noPg.reduce((t,p)=>t+p.valor,0);
    let fmtC=(x,tm)=>!x||!x.n?'<td class="vz">·</td>':cmet==='n'?'<td>'+x.n.toLocaleString('pt-BR')+'</td>':cmet==='pv'?'<td>'+(tm&&tm.v?N(x.v/tm.v*100,1)+'%':'—')+'</td>':'<td>'+(x.v>=1e6?N(x.v/1e6,1)+' mi':x.v>=1e3?N(x.v/1e3,0)+' mil':N(x.v,0))+'</td>';
    let tipC=(c,m,x)=>esc(c.c)+' · '+esc(mesLongo(m))+'|'+(x?x.n:0)+' pedidos|'+R0(x?x.v:0);
    let condMat='<div class="sla-mes-met">'+CM.map(x=>'<button class="tit-bt'+(x[0]===cmet?' on':'')+'" onclick="miCondMet(\''+x[0]+'\')">'+x[1]+'</button>').join('')+'</div>'+
      '<div style="max-height:420px;overflow:auto"><table class="ind-calor cond-mat"><thead><tr><th class="rot">Condição de pagamento</th><th>Dias</th>'+meses.map(m=>'<th>'+mesTxt(m)+'</th>').join('')+'<th>Total</th></tr></thead><tbody>'+
      condsM.map(c=>'<tr><th class="rot" title="'+esc(c.c)+'">'+esc(c.c)+'</th><td class="dias">'+(c.d==null?'<span style="color:#b45309">fora</span>':N(c.d))+'</td>'+
        meses.map(m=>fmtC(c.m[m],totM[m]).replace('<td','<td data-tip="'+tipC(c,m,c.m[m])+'"')).join('')+'<td class="tot">'+fmtC(c,{v:totV}).replace(/^<td[^>]*>|<\/td>$/g,'')+'</td></tr>').join('')+
      '<tr class="tot"><th class="rot">Total</th><td></td>'+meses.map(m=>fmtC(totM[m],totM[m])).join('')+'<td class="tot">'+fmtC({n:noPg.length,v:totV},{v:totV}).replace(/^<td[^>]*>|<\/td>$/g,'')+'</td></tr>'+
      '<tr class="pm"><th class="rot">Prazo médio ponderado (M02C86)</th><td class="dias">dias</td>'+porMes.map((d,i)=>'<td data-tip="'+esc(mesLongo(meses[i]))+'|Prazo médio ponderado pelo valor: '+N(d.pmp)+' dias|Média simples: '+N(d.pms)+' dias|'+d.nP+' pedidos com dias ('+Rmi(d.vP)+')">'+(d.pmp==null?'—':N(d.pmp))+'</td>').join('')+'<td class="tot">'+N(per.pmp)+'</td></tr>'+
      '<tr class="pm2"><th class="rot">Prazo médio simples</th><td class="dias">dias</td>'+porMes.map(d=>'<td>'+(d.pms==null?'—':N(d.pms))+'</td>').join('')+'<td class="tot">'+N(per.pms)+'</td></tr>'+
      '</tbody></table></div>';

    let tab='<table class="ind-tab"><thead><tr><th>Mês</th><th class="n">Pedidos</th><th class="n">Valor</th><th class="n">Lead time médio</th><th class="n">Mediana</th><th class="n">Pedidos c/ SC</th><th class="n">Prazo médio (ponderado)</th><th class="n">Prazo médio (simples)</th><th class="n">% valor &gt; 30 dias</th></tr></thead><tbody>'+
      meses.map((m,i)=>{let d=porMes[i],dentro=m+'-01'<=sate&&fimMes(m)>=sde;return '<tr'+(dentro?' class="sel"':'')+' style="cursor:pointer" title="Filtrar por este mês" onclick="miMesClick(\''+m+'\')"><td>'+mesLongo(m)+'</td><td class="n">'+d.n+'</td><td class="n">'+R0(d.v)+'</td><td class="n"><b>'+N(d.lm)+'</b></td><td class="n">'+N(d.med,0)+'</td><td class="n">'+d.nL+'</td><td class="n"><b>'+N(d.pmp)+'</b></td><td class="n">'+N(d.pms)+'</td><td class="n">'+N(d.p30,0)+'%</td></tr>'}).join('')+
      '<tr class="tot"><td>Período</td><td class="n">'+per.n+'</td><td class="n">'+R0(per.v)+'</td><td class="n">'+N(per.lm)+'</td><td class="n">'+N(per.med,0)+'</td><td class="n">'+per.nL+'</td><td class="n">'+N(per.pmp)+'</td><td class="n">'+N(per.pms)+'</td><td class="n">'+N(per.p30,0)+'%</td></tr></tbody></table>';

    let leg=itens=>'<div class="ind-leg">'+itens.map(([c,t,tr])=>'<span><i style="background:'+c+(tr?';height:2px;border-top:2px dashed '+c+';background:none':'')+'"></i>'+t+'</span>').join('')+'</div>';
    box.innerHTML='<div class="tit-lay">'+side+'<div class="tit-main ind" id="mi-ind">'+hero+
      '<div class="ind-grid">'+
        '<div class="ind-card ind-w2"><div class="ind-h">M02C21 · Lead time médio de compras por mês (dias úteis · SC aprovada na alçada → pedido emitido)</div>'+
          leg([[COR.lead,'Média · no período: <b>'+N(per.lm)+' d</b>'],[COR.mediana,'Mediana · no período: <b>'+N(per.med,0)+' d</b>'],...(mt.lead!=null?[[COR.meta,'Meta '+N(mt.lead)+' d (máximo)',1]]:[])])+
          svgLinhas(meses,[{nome:'Média',cor:COR.lead,v:porMes.map(d=>d.lm),extra:porMes.map(d=>d.nL+' pedidos com SC')},{nome:'Mediana',cor:COR.mediana,corTxt:'#0a7d5a',baixo:true,v:porMes.map(d=>d.med)}],v=>N(v)+' d',mt.lead,N(mt.lead)+' d',5)+'</div>'+
        '<div class="ind-card ind-w2"><div class="ind-h">M02C86 · Prazo médio de pagamento por mês</div>'+
          leg([[COR.prazo,'Ponderado pelo valor · no período: <b>'+N(per.pmp)+' d</b>'],[COR.simples,'Média simples · no período: <b>'+N(per.pms)+' d</b>'],...(mt.prazo!=null?[[COR.meta,'Meta '+N(mt.prazo)+' d (mínimo)',1]]:[])])+
          svgLinhas(meses,[{nome:'Ponderado pelo valor',cor:COR.prazo,v:porMes.map(d=>d.pmp),extra:porMes.map(d=>d.nP+' pedidos · '+Rmi(d.vP)+' · '+N(d.p30,0)+'% do valor acima de 30 dias')},{nome:'Média simples',cor:COR.simples,corTxt:'#6d28d9',baixo:true,v:porMes.map(d=>d.pms)}],v=>N(v)+' d',mt.prazo,N(mt.prazo)+' d',10)+'</div>'+
        '<div class="ind-card"><div class="ind-h">Lead time em faixas · '+selTxt+' <span class="herdado">(nº de pedidos)</span></div>'+distL+'</div>'+
        '<div class="ind-card"><div class="ind-h">Prazo de pagamento em faixas · '+selTxt+' <span class="herdado">(peso pelo valor)</span></div>'+distP+'</div>'+
        '<div class="ind-card"><div class="ind-h">🐢 Lead time médio por comprador · '+selTxt+'</div>'+hBarras(rkL,v=>N(v)+' d',COR.lead)+'</div>'+
        '<div class="ind-card"><div class="ind-h">💳 Prazo médio de pagamento por comprador · '+selTxt+'</div>'+hBarras(rkP,v=>N(v)+' d',COR.prazo)+'</div>'+
        '<div class="ind-card ind-w2" id="mi-of"><div class="ind-h">🎯 Maiores ofensores do prazo de pagamento · '+selTxt+' <span class="herdado">(à vista, antecipado e cartão · só pedidos aprovados · impacto = quanto o prazo médio mudaria sem eles)</span></div>'+ofHtml+'</div>'+
        '<div class="ind-card ind-w2"><div class="ind-h">🗺 Mapa de calor · lead time médio (dias) por filial e mês</div><div style="overflow-x:auto">'+calor+'</div></div>'+
        '<div class="ind-card"><div class="ind-h">Por grupo de produto · '+selTxt+'</div><div style="max-height:320px;overflow:auto"><table class="ind-tab"><thead><tr><th>Grupo</th><th class="n">Pedidos</th><th class="n">Lead time</th><th class="n">Prazo médio</th></tr></thead><tbody>'+
          gg.sort((a,b)=>b.v-a.v).map(g=>'<tr><td>'+esc(g.nome)+'</td><td class="n">'+g.n+'</td><td class="n">'+(g.lm==null?'—':N(g.lm)+' d')+'</td><td class="n">'+(g.pmp==null?'—':N(g.pmp)+' d')+'</td></tr>').join('')+'</tbody></table></div></div>'+
        '<div class="ind-card"><div class="ind-h">🐌 Pedidos com maior lead time · '+selTxt+'</div>'+lentosHtml+'</div>'+
        '<div class="ind-card ind-w2"><div class="ind-h">📅 Mês a mês <span class="herdado">(clique num mês para usar ele no De / Até; em azul os meses dentro do De / Até)</span></div><div style="overflow-x:auto">'+tab+'</div></div>'+
        '<div class="ind-card ind-w2"><div class="ind-h">Condições de pagamento · '+selTxt+' <span class="herdado">(quantos dias cada condição vale no M02C86)</span></div>'+condHtml+'</div>'+
        '<div class="ind-card ind-w2"><div class="ind-h">💳 Condições de pagamento por mês · '+mesTxt(meses[0])+' a '+mesTxt(meses[k-1])+' <span class="herdado">(mês da emissão do pedido · passe o mouse para ver pedidos e valor)</span></div>'+condMat+'</div>'+
      '</div>'+
      '<div class="herdado" style="margin:10px 2px">Regras: mês = mês da <b>emissão do pedido</b>; <b>M02C21</b>: todos os pedidos, qualquer status; média de dias úteis (seg a sex, sem feriados nacionais) entre a aprovação da SC na alçada e a emissão do pedido (regra do SLA; pedido sem SC ou sem aprovação na alçada fica fora); meta é o máximo. '+
        '<b>M02C86</b> (e os quadros de condição de pagamento): só pedidos emitidos e aprovados — ficam fora os eliminados por resíduo, em aprovação, rejeitados e reprovados; prazo médio de pagamento em dias, ponderado pelo valor do pedido; dias da condição = média das parcelas ("30,60,90 DDL" = 60), à vista/antecipado = 0, parte antecipada entra com 0 pelo % ("50% antecipado + 50% 30 DDL" = 15), cartão em N vezes = parcelas de 30 dias; condição sem dias (ex.: "20 PARCELAS") fica fora; meta é o mínimo. Metas ficam gravadas no banco e valem para todos (só quem tem acesso de edição ao painel altera).</div>'+
      '</div></div><div id="mi-tip" class="ind-tip"></div>';
    let el=$('mi-ind'),tip=$('mi-tip');
    el.onmousemove=e=>{let t=e.target.closest('[data-tip]');if(!t){tip.style.display='none';return}let p=t.dataset.tip.split('|');
      tip.innerHTML='<b>'+p[0]+'</b>'+p.slice(1).map(x=>'<div>'+x+'</div>').join('');tip.style.display='block';
      let x=e.clientX+14,y=e.clientY+14;if(x+tip.offsetWidth>innerWidth-8)x=e.clientX-tip.offsetWidth-14;if(y+tip.offsetHeight>innerHeight-8)y=e.clientY-tip.offsetHeight-14;tip.style.left=x+'px';tip.style.top=y+'px'};
    el.onmouseleave=()=>tip.style.display='none';
  }
  function filtrosHtml(fils,setores,comps,tipos,grps,mt,stats){
    let F=MI.f,o=(v,t,c)=>'<option value="'+esc(v)+'"'+(String(c)===String(v)?' selected':'')+'>'+esc(t)+'</option>';
    let sel=(k,lista,todos)=>'<select onchange="miSet(\''+k+'\',this.value)">'+o('',todos,F[k])+lista.map(x=>Array.isArray(x)?o(x[0],x[0]+' — '+x[1],F[k]):o(x,x,F[k])).join('')+'</select>';
    return '<aside class="tit-side ind-side">'+
      '<label>Filial'+sel('fil',fils,'Todas')+'</label>'+
      '<label title="Setor de quem emitiu o pedido; quem não está na tabela de setores = OUTROS">Setor'+sel('setor',setores,'Todos')+'</label>'+
      '<label>Comprador'+sel('comp',comps,'Todos')+'</label>'+
      '<label>Status do pedido'+ckHtml(stats)+'</label>'+
      '<label>Tipo SC'+sel('tipo',tipos,'Todos')+'</label>'+
      '<label>Grupo'+grpHtml(grps)+'</label>'+
      '<label title="Quantos meses aparecem nos gráficos de evolução mês a mês">Histórico (gráficos)<select onchange="miSet(\'meses\',+this.value)">'+[[6,'Últimos 6 meses'],[12,'Últimos 12 meses'],[24,'Últimos 24 meses'],[0,'Tudo (desde 3 anos)']].map(([v,t])=>o(v,t,F.meses)).join('')+'</select></label>'+
      '<label title="Filtra os cards, rankings e listas (os gráficos mês a mês seguem o Histórico)">De<input type="date" value="'+esc(F.sde==='hist'?'':F.sde)+'" onchange="miSet(\'sde\',this.value)"></label>'+
      '<label>Até<input type="date" value="'+esc(F.sate)+'" onchange="miSet(\'sate\',this.value)"></label>'+
      '<div class="ind-atalhos">'+[['mes','Este mês'],['ant','Mês passado'],['30','30 dias'],['ano','Este ano'],['hist','Todo o histórico']].map(([v,t])=>'<button class="tit-bt" onclick="miAtalho(\''+v+'\')">'+t+'</button>').join('')+'</div>'+
      '<label>Meta M02C21 (dias úteis, máx.)<input type="number" step="0.1" min="0" value="'+(mt.lead??'')+'"'+(METAS.pode()?'':' disabled title="Somente visualização"')+' placeholder="ex.: 10" onchange="miMeta(\'lead\',this.value)"></label>'+
      '<label>Meta M02C86 (dias, mín.)<input type="number" step="0.1" min="0" value="'+(mt.prazo??'')+'"'+(METAS.pode()?'':' disabled title="Somente visualização"')+' placeholder="sem meta" onchange="miMeta(\'prazo\',this.value)"></label>'+
      '<button class="tit-bt az" style="margin-top:12px" onclick="miExcel()">⬇ Excel</button><button class="tit-bt" onclick="miRecarregar()">↻ Recarregar</button></aside>';
  }
  // filtro com caixinhas: nenhum marcado = todos os status
  let ckAberto=false;
  function ckHtml(lista){
    let F=MI.f,txt=!F.st.length?'Todos':F.st.length===1?F.st[0]:F.st.length+' status';
    return '<details class="set-ck"'+(ckAberto?' open':'')+' ontoggle="miCkAberto(this.open)"><summary class="'+(F.st.length?'on':'')+'">'+esc(txt)+'</summary><div>'+
      lista.map(x=>'<label><input type="checkbox"'+(F.st.includes(x)?' checked':'')+' onchange="miSt(\''+esc(x).replace(/'/g,"\\'")+'\',this.checked)">'+esc(x)+'</label>').join('')+
      '<label style="color:#1e40af!important;font-weight:700!important" onclick="miStSo(event)">Só pedidos válidos (sem rejeitados e eliminados)</label>'+
      (F.st.length?'<label style="color:#1e40af!important;font-weight:700!important" onclick="miStLimpa(event)">Limpar (todos)</label>':'')+'</div></details>';
  }
  window.miCkAberto=v=>{ckAberto=v};
  // grupo com caixinhas: todos marcados = todos os grupos; desmarcar tira o grupo da conta
  let grpAberto=false;
  function grpHtml(lista){
    let fora=MI.f.grpFora.filter(x=>lista.includes(x)),n=lista.length-fora.length;
    let txt=!fora.length?'Todos':n===0?'Nenhum':n===1?lista.find(x=>!fora.includes(x)):n+' de '+lista.length+' grupos';
    return '<details class="set-ck"'+(grpAberto?' open':'')+' ontoggle="miGrpAberto(this.open)"><summary class="'+(fora.length?'on':'')+'" title="'+esc(fora.length?'Fora: '+fora.join(', '):'Todos os grupos')+'">'+esc(txt)+'</summary><div>'+
      '<label style="color:#1e40af!important;font-weight:700!important" onclick="miGrpTodos(event,true)">Marcar todos</label>'+
      '<label style="color:#1e40af!important;font-weight:700!important" onclick="miGrpTodos(event,false)">Desmarcar todos</label>'+
      lista.map(x=>'<label><input type="checkbox"'+(fora.includes(x)?'':' checked')+' onchange="miGrp(\''+esc(x).replace(/'/g,"\\'")+'\',this.checked)">'+esc(x)+'</label>').join('')+'</div></details>';
  }
  const grpSalva=()=>{try{localStorage.setItem('compras_ind_grp_fora',JSON.stringify(MI.f.grpFora))}catch(e){}};
  window.miGrpAberto=v=>{grpAberto=v};
  window.miGrp=(x,on)=>{let a=MI.f.grpFora.filter(y=>y!==x);if(!on)a.push(x);MI.f.grpFora=a;grpSalva();render()};
  window.miGrpTodos=(e,on)=>{e.preventDefault();MI.f.grpFora=on?[]:[...new Set((MI.dados||[]).map(p=>p.grp))];grpSalva();render()};
  window.miSt=(x,on)=>{let a=MI.f.st.filter(y=>y!==x);if(on)a.push(x);MI.f.st=a;render()};
  window.miStLimpa=e=>{e.preventDefault();MI.f.st=[];render()};
  window.miStSo=e=>{e.preventDefault();MI.f.st=[...new Set((MI.dados||[]).map(p=>p.status||'Sem status'))].filter(x=>!/rejeit|elimin/i.test(x)).sort();render()};
  // por que o lead time ficou em branco (mesma regra do upload_compras.py)
  function motivoLead(p){
    if(p.lead!=null)return null;
    if(p.contra)return 'Contrato (medição)';
    if(!p.sc)return 'Sem SC';
    if(!p.aprSC)return 'Alçada da SC pendente / sem aprovação';
    if(p.aprSC>p.emi)return 'Alçada aprovada depois do pedido';
    return 'Sem data';
  }
  window.miExcel=function(){
    if(!window.XLSX)return alert('Não consegui carregar o gerador de Excel. Atualize a página e tente de novo.');
    let F=MI.f,base=(MI.dados||[]).filter(p=>passa(p,F));
    let ms=[...new Set(base.map(p=>p.emi.slice(0,7)))].sort();if(F.meses)ms=ms.slice(-F.meses);
    let aoa=[['Mês (emissão do pedido)','Pedidos','Valor','M02C21 Lead time médio (dias úteis)','Mediana (dias)','Pedidos com SC','M02C86 Prazo médio ponderado (dias)','Prazo médio simples (dias)','% do valor > 30 dias']];
    ms.forEach(m=>{let d=agrupa(base.filter(p=>p.emi.slice(0,7)===m));aoa.push([mesLongo(m),d.n,d.v,d.lm,d.med,d.nL,d.pmp,d.pms,d.p30==null?null:d.p30/100])});
    let ws=XLSX.utils.aoa_to_sheet(aoa);for(let r=1;r<aoa.length;r++){let c=(cc,z)=>{let x=ws[XLSX.utils.encode_cell({r,c:cc})];if(x)x.z=z};c(2,'#,##0.00');c(3,'0.0');c(6,'0.0');c(7,'0.0');c(8,'0.0%')}
    ws['!cols']=aoa[0].map(c=>({wch:Math.max(12,c.length+2)}));
    let det=[['Filial','Nome filial','Pedido','Pedido emitido em','SC aprovada (alçada)','Lead time (dias úteis)','Motivo (lead time em branco)','Condição de pagamento','Prazo (dias)','Valor','Comprador','Tipo SC','Grupo','Fornecedor','Status','SC','Conta no prazo médio (M02C86)?']];
    base.filter(p=>ms.includes(p.emi.slice(0,7))).sort((a,b)=>a.emi<b.emi?-1:1).forEach(p=>det.push([p.fil,p.filNome,p.num,dt(p.emi),p.aprSC?dt(p.aprSC):null,p.lead,motivoLead(p),p.cond,p.prazo,p.valor,p.comp,p.tipo,p.grp,p.forn,p.status,p.sc||null,!p.pgVale?'Não: '+p.status:p.prazo==null?'Não: condição sem dias':'Sim']));
    let wd=XLSX.utils.aoa_to_sheet(det,{cellDates:true});for(let r=1;r<det.length;r++){[3,4].forEach(c=>{let x=wd[XLSX.utils.encode_cell({r,c})];if(x)x.z='dd/mm/yyyy'});let v=wd[XLSX.utils.encode_cell({r,c:9})];if(v)v.z='#,##0.00'}
    wd['!autofilter']={ref:wd['!ref']};wd['!cols']=det[0].map(c=>({wch:Math.max(11,c.length+2)}));
    let wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,'Mês a mês');XLSX.utils.book_append_sheet(wb,wd,'Pedidos');
    // ofensores do De / Até da tela
    let a=F.sde||'0000-01-01',b=F.sate||'9999-12-31';if(a>b)[a,b]=[b,a];
    let of=[['Forma','Pedido','Filial','Nome filial','Emissão','Comprador','Fornecedor','Grupo','Condição de pagamento','Prazo (dias)','Status','SC','Valor','Impacto no prazo médio (dias)']];
    ofensores(base.filter(p=>p.emi>=a&&p.emi<=b)).L.forEach(({p,f,imp})=>of.push([OFT.find(x=>x[0]===f)[1],p.num,p.fil,p.filNome,dt(p.emi),p.comp,p.forn,p.grp,p.cond,p.prazo,p.status,p.sc||null,p.valor,imp]));
    let wo=XLSX.utils.aoa_to_sheet(of,{cellDates:true});for(let r=1;r<of.length;r++)[[4,'dd/mm/yyyy'],[12,'#,##0.00'],[13,'0.00']].forEach(([c,z])=>{let x=wo[XLSX.utils.encode_cell({r,c})];if(x)x.z=z});
    wo['!autofilter']={ref:wo['!ref']};wo['!cols']=of[0].map(c=>({wch:Math.max(11,c.length+2)}));
    XLSX.utils.book_append_sheet(wb,wo,'Ofensores prazo pagto');
    XLSX.writeFile(wb,'indicadores_compras_'+iso(new Date())+'.xlsx');
  };
  window.renderIndMetas=()=>render();
})();
