// compras_sla.js — aba "SLA" do painel de compras (compras.html)
// SLA de atendimento (tabela 6.2): da aprovação da SC (liberação do último nível da alçada, LWHSOLCOMPRAS)
// até a emissão do pedido, em dias úteis (seg a sex, sem feriados nacionais).
// Tabela pelo grupo de maior valor do pedido (compras_sla_grupo; grupo fora dela = MATERIAL OPERACIONAL),
// faixa pelo valor do pedido, prazo "Urgentes" quando a SC é do tipo URGÊNCIA. Cálculo no banco: vw_compras_sla.
// Não medido: pedido sem SC, SC sem aprovação na alçada, ou SC aprovada depois do pedido (reaprovada).
(function(){
  const S={dados:null,desde:null,erro:null,carregando:false,
    f:{tab:'',faixa:'',fil:'',setor:'',comp:'',urg:'',st:[],de:'',ate:''}};
  window.SLA=S;
  const $=id=>document.getElementById(id);
  const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const iso=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
  const tD=s=>s?String(s).slice(8,10)+'/'+String(s).slice(5,7)+'/'+String(s).slice(0,4):'—';
  const N=(v,c)=>v==null||isNaN(v)?'—':Number(v).toLocaleString('pt-BR',{maximumFractionDigits:c==null?1:c});
  const R0=v=>'R$ '+Number(v||0).toLocaleString('pt-BR',{maximumFractionDigits:0});
  const P=v=>v==null?'—':N(v,1)+'%';
  const MESN=['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'];
  const mesTxt=m=>MESN[+m.slice(5,7)-1]+'/'+m.slice(2,4);
  const TABS=['SERVIÇOS','MATERIAL OPERACIONAL','SEGURANÇA E PROTEÇÃO'];
  const setor=c=>window.setorDe?window.setorDe(c):'OUTROS';
  const corPct=v=>v==null?'#94a3b8':v>=90?'#0a7d1c':v>=70?'#ca8a04':'#b91c1c';

  // regras (prazos por tabela × faixa) para mostrar na matriz
  let REGRAS=null;
  async function carregarRegras(){
    if(REGRAS)return;
    try{REGRAS=await sbGet('compras_sla_regra','tabela,faixa,faixa_txt,prazo,prazo_urgente,cotacoes',null,'','tabela,faixa')}catch(e){REGRAS=[]}
  }
  function inicioPadrao(){let h=new Date();return iso(new Date(h.getFullYear()-1,h.getMonth(),1))}
  async function carregar(forcar){
    let desde=inicioPadrao();
    if(!forcar&&S.dados&&S.desde&&S.desde<=desde)return;
    S.carregando=true;S.erro=null;
    try{
      await carregarRegras();
      let rows=await rpc('compras_sla_dados',{p_ini:desde});
      S.dados=(rows||[]).map(r=>({num:r[0],fil:r[1],filNome:String(r[2]||'').replace(/^FILIAL\s+/i,'').trim()||r[1],comp:String(r[3]||'').trim()||'NAO IDENTIFICADO',
        grp:r[4]||'',valor:Number(r[5])||0,tipo:r[6]||'',urg:!!r[7],sc:r[8]||'',forn:r[9]||'',ini:r[10]||'',fim:r[11]||'',fimEmi:!!r[12],
        tab:r[13],faixa:r[14],prazo:r[15],dias:r[16]==null?null:Number(r[16]),ok:r[17],emi:r[18]||'',nm:r[19]||'',st:String(r[20]||'').trim()||'Sem status'}));
      S.desde=desde;
    }catch(e){S.erro=e.message||String(e)}
    S.carregando=false;
  }
  const faixaTxt=(t,f)=>{let r=(REGRAS||[]).find(x=>x.tabela===t&&x.faixa===f);return r?r.faixa_txt:'Faixa '+f};
  const regra=(t,f)=>(REGRAS||[]).find(x=>x.tabela===t&&x.faixa===f)||{};
  // métricas da matriz por mês: [código, rótulo, valor a partir do resumo]
  const METRICAS=[['pct','% no prazo',r=>r.pct],['media','Tempo médio (d.u.)',r=>r.media],['n','Pedidos emitidos',r=>r.n],['aprov','Pedidos aprovados',r=>r.aprov],
    ['med','Avaliados no SLA',r=>r.med],['ok','No prazo',r=>r.ok],['fora','Fora do prazo',r=>r.fora],['nm','Fora da avaliação',r=>r.nm]];
  S.met='pct';

  function resumo(ps){
    let med=ps.filter(p=>p.dias!=null),ok=med.filter(p=>p.ok).length;
    let semSC=ps.filter(p=>p.nm==='SEM SC').length,semIni=ps.filter(p=>p.nm==='SC SEM APROVAÇÃO NA ALÇADA').length,depois=ps.filter(p=>p.nm==='SC APROVADA DEPOIS DO PEDIDO').length;
    let ds=med.map(p=>Math.max(0,p.dias)).sort((a,b)=>a-b);
    return {n:ps.length,aprov:ps.filter(p=>!p.fimEmi).length,med:med.length,ok,fora:med.length-ok,pct:med.length?ok/med.length*100:null,
      media:ds.length?ds.reduce((a,b)=>a+b,0)/ds.length:null,mediana:ds.length?ds[Math.floor(ds.length/2)]:null,semSC,semIni,depois,nm:semSC+semIni+depois,
      valor:ps.reduce((t,p)=>t+p.valor,0)};
  }
  function passa(p,F,ignora){
    return (ignora==='tab'||!F.tab||p.tab===F.tab)&&(ignora==='tab'||!F.faixa||String(p.faixa)===String(F.faixa))&&(!F.fil||p.fil===F.fil)
      &&(!F.setor||setor(p.comp)===F.setor)&&(!F.comp||p.comp===F.comp)
      &&(!F.urg||(F.urg==='U'?p.urg:!p.urg))&&(!F.st.length||F.st.includes(p.st))&&(!F.de||p.emi>=F.de)&&(!F.ate||p.emi<=F.ate);
  }

  async function render(forcar){
    let box=$('sla-corpo');if(!box)return;
    if(!S.dados||forcar){
      if(S.carregando)return;
      box.innerHTML='<div style="padding:40px;text-align:center;color:#64748b">Carregando os pedidos e calculando o SLA…</div>';
      await carregar(forcar);
    }
    if(S.erro){box.innerHTML='<div style="padding:40px;text-align:center;color:#b91c1c">Não consegui carregar o SLA: '+esc(S.erro)+' <button class="tit-bt" style="width:auto" onclick="slaRecarregar()">Tentar de novo</button></div>';return}
    let F=S.f,todos=S.dados;
    if(!F.de)F.de=iso(new Date(new Date().getFullYear(),0,1));
    let fils=[...new Map(todos.map(p=>[p.fil,p.filNome])).entries()].sort((a,b)=>a[0]<b[0]?-1:1);
    let setores=[...new Set([...Object.values(window.COMP_SETOR||{}),'OUTROS'])].sort((a,b)=>a==='OUTROS'?1:b==='OUTROS'?-1:a<b?-1:1);
    let comps=[...new Set(todos.filter(p=>!F.setor||setor(p.comp)===F.setor).map(p=>p.comp))].sort();
    if(F.comp&&!comps.includes(F.comp))F.comp='';
    let base=todos.filter(p=>passa(p,F));
    let stats=[...new Set(todos.map(p=>p.st))].sort();
    let side=filtrosHtml(fils,setores,comps,stats);
    if(!base.length){box.innerHTML='<div class="tit-lay">'+side+'<div class="tit-main ind"><div style="padding:30px;color:#64748b">Nenhum pedido com esses filtros.</div></div></div>';return}
    let tot=resumo(base);

    // cards: total + uma por tabela (sem o filtro de tabela, para comparar as três)
    let baseT=todos.filter(p=>passa(p,F,'tab'));
    let card=(tit,r,sel,tab)=>'<div class="ind-hero" style="cursor:'+(tab?'pointer':'default')+';'+(sel?'outline:2px solid #1e40af':'')+'"'+(tab?' onclick="slaSet(\'tab\',\''+(S.f.tab===tab?'':tab)+'\')"':'')+'>'+
      '<div class="ind-cod">'+esc(tit)+'</div>'+
      '<div class="ind-big" style="color:'+corPct(r.pct)+'">'+P(r.pct)+' <small>no prazo</small></div>'+
      '<div class="ind-sub">Pedidos emitidos <b>'+N(r.n,0)+'</b> · pedidos aprovados <b>'+N(r.aprov,0)+'</b></div>'+
      '<div class="ind-sub">Pedidos avaliados no SLA <b>'+N(r.med,0)+'</b>: <b style="color:#0a7d1c">'+N(r.ok,0)+'</b> no prazo · <b style="color:#b91c1c">'+N(r.fora,0)+'</b> fora do prazo</div>'+
      '<div class="ind-sub">Tempo médio SC aprovada → pedido emitido: <b>'+N(r.media)+'</b> dias úteis · mediana <b>'+N(r.mediana,0)+'</b></div>'+
      '<div class="ind-sub herdado">Fora da avaliação: '+N(r.semSC,0)+' pedidos sem SC · '+N(r.semIni,0)+' com SC sem aprovação na alçada · '+N(r.depois,0)+' com SC aprovada depois do pedido</div></div>';
    let heros='<div class="ind-heros" style="grid-template-columns:repeat(4,1fr)">'+card(F.tab?'TOTAL · '+F.tab:'TOTAL',tot,false,'')+
      TABS.map(t=>card(t,resumo(baseT.filter(p=>p.tab===t)),F.tab===t,t)).join('')+'</div>';

    // matriz tabela × faixa
    let linhas='';
    (F.tab?[F.tab]:TABS).forEach(t=>{
      for(let f=1;f<=5;f++){
        let ps=base.filter(p=>p.tab===t&&p.faixa===f);if(!ps.length&&F.faixa)continue;
        let r=resumo(ps),rn=resumo(ps.filter(p=>!p.urg)),ru=resumo(ps.filter(p=>p.urg)),rg=regra(t,f);
        linhas+='<tr'+(String(F.faixa)===String(f)&&F.tab===t?' class="sel"':'')+' style="cursor:pointer" onclick="slaFaixa(\''+t+'\','+f+')">'+
          '<td>'+(f===1?'<b>'+esc(t)+'</b><br>':'')+esc(faixaTxt(t,f))+'</td>'+
          '<td class="n">D+'+(rg.prazo??'—')+' / D+'+(rg.prazo_urgente??'—')+'</td><td class="n">'+(rg.cotacoes??'—')+'</td>'+
          '<td class="n">'+N(r.n,0)+'</td><td class="n">'+N(r.aprov,0)+'</td><td class="n">'+N(r.med,0)+'</td><td class="n">'+N(r.ok,0)+'</td><td class="n"><b style="color:'+corPct(r.pct)+'">'+P(r.pct)+'</b></td>'+
          '<td class="n">'+P(rn.pct)+' <span class="herdado">('+N(rn.med,0)+')</span></td><td class="n">'+P(ru.pct)+' <span class="herdado">('+N(ru.med,0)+')</span></td>'+
          '<td class="n">'+N(r.media)+'</td><td class="n">'+N(r.nm,0)+'</td></tr>';
      }
    });
    let matriz='<div style="overflow-x:auto"><table class="ind-tab"><thead><tr><th>Tabela · faixa</th><th class="n">Prazo / urgente</th><th class="n">Cotações</th><th class="n">Pedidos emitidos</th><th class="n">Pedidos aprovados</th><th class="n">Avaliados no SLA</th><th class="n">No prazo</th><th class="n">% no prazo</th><th class="n">Normais</th><th class="n">Urgentes</th><th class="n">Tempo médio (d.u.)</th><th class="n">Fora da avaliação</th></tr></thead><tbody>'+linhas+
      '<tr class="tot"><td>Total</td><td></td><td></td><td class="n">'+N(tot.n,0)+'</td><td class="n">'+N(tot.aprov,0)+'</td><td class="n">'+N(tot.med,0)+'</td><td class="n">'+N(tot.ok,0)+'</td><td class="n">'+P(tot.pct)+'</td><td></td><td></td><td class="n">'+N(tot.media)+'</td><td class="n">'+N(tot.nm,0)+'</td></tr></tbody></table></div>';

    // matriz por mês (mês da emissão do pedido): linhas tabela · faixa, colunas meses, métrica escolhida
    let meses=[...new Set(base.map(p=>p.emi.slice(0,7)))].sort();
    let MET=METRICAS.find(m=>m[0]===S.met)||METRICAS[0];
    let cel=(ps,forte)=>{let r=resumo(ps),v=MET[2](r),st=forte?'font-weight:700;':'';
      if(!r.n||v==null||(MET[0]!=='n'&&MET[0]!=='aprov'&&!r.med&&MET[0]!=='nm'))return '<td class="vz">—</td>';
      let tip=N(r.n,0)+' emitidos · '+N(r.med,0)+' avaliados · '+N(r.ok,0)+' no prazo · '+N(r.fora,0)+' fora · média '+N(r.media)+' d.u.';
      if(MET[0]==='pct')return '<td style="'+st+'background:'+corPct(r.pct)+'22;color:'+corPct(r.pct)+'" title="'+tip+'">'+N(r.pct,0)+'%</td>';
      if(MET[0]==='media'){let c=r.media<=3?'#0a7d1c':r.media<=6?'#ca8a04':'#b91c1c';return '<td style="'+st+'background:'+c+'22;color:'+c+'" title="'+tip+'">'+N(r.media)+'</td>'}
      return '<td style="'+st+'color:#334155" title="'+tip+'">'+N(v,0)+'</td>'};
    let linhaM=(rot,ps,cls,clique)=>'<tr'+(cls?' class="'+cls+'"':'')+(clique?' style="cursor:pointer" onclick="'+clique+'"':'')+'><th class="rot">'+rot+'</th>'+
      meses.map(m=>cel(ps.filter(p=>p.emi.slice(0,7)===m),cls==='tot')).join('')+cel(ps,true)+'</tr>';
    let corpoM='';
    (F.tab?[F.tab]:TABS).forEach(t=>{
      let pt=base.filter(p=>p.tab===t);if(!pt.length)return;
      corpoM+=linhaM('<b>'+esc(t)+'</b>',pt,'sub','slaSet(\'tab\',\''+(F.tab===t?'':t)+'\')');
      for(let f=1;f<=5;f++){let ps=pt.filter(p=>p.faixa===f);if(!ps.length)continue;
        corpoM+=linhaM('<span style="padding-left:10px">'+esc(faixaTxt(t,f))+' <span class="herdado">D+'+(regra(t,f).prazo??'—')+'</span></span>',ps,'','slaFaixa(\''+t+'\','+f+')')}
    });
    corpoM+=linhaM('<b>TOTAL</b>',base,'tot','');
    let mensal='<div class="sla-mes-met">'+METRICAS.map(m=>'<button class="tit-bt'+(m[0]===MET[0]?' on':'')+'" onclick="slaMet(\''+m[0]+'\')">'+m[1]+'</button>').join('')+'</div>'+
      '<div style="overflow-x:auto"><table class="ind-calor sla-mes"><thead><tr><th class="rot">Tabela · faixa</th>'+meses.map(m=>'<th>'+mesTxt(m)+'</th>').join('')+'<th>Total</th></tr></thead><tbody>'+corpoM+'</tbody></table></div>';

    // por comprador
    let porComp=[...new Set(base.map(p=>p.comp))].map(c=>({c,r:resumo(base.filter(p=>p.comp===c))})).filter(x=>x.r.med).sort((a,b)=>b.r.med-a.r.med);
    let compHtml='<table class="ind-tab"><thead><tr><th>Comprador</th><th>Setor</th><th class="n">Pedidos emitidos</th><th class="n">Avaliados no SLA</th><th class="n">% no prazo</th><th class="n">Fora do prazo</th><th class="n">Tempo médio (d.u.)</th></tr></thead><tbody>'+
      porComp.map(x=>'<tr style="cursor:pointer" onclick="slaSet(\'comp\',\''+esc(x.c).replace(/'/g,"\\'")+'\')"><td>'+esc(x.c)+'</td><td>'+esc(setor(x.c))+'</td><td class="n">'+N(x.r.n,0)+'</td><td class="n">'+N(x.r.med,0)+'</td><td class="n"><b style="color:'+corPct(x.r.pct)+'">'+P(x.r.pct)+'</b></td><td class="n">'+N(x.r.fora,0)+'</td><td class="n">'+N(x.r.media)+'</td></tr>').join('')+'</tbody></table>';

    // maiores atrasos
    let fora=base.filter(p=>p.dias!=null&&!p.ok).sort((a,b)=>(b.dias-b.prazo)-(a.dias-a.prazo)).slice(0,40);
    let foraHtml=fora.length?'<table class="ind-tab"><thead><tr><th>Pedido</th><th>Comprador</th><th>Tabela · faixa</th><th class="n">Valor</th><th class="n">SC aprovada</th><th class="n">Pedido emitido</th><th class="n">Dias úteis</th><th class="n">Prazo</th><th class="n">Atraso</th></tr></thead><tbody>'+
      fora.map(p=>'<tr><td>'+esc(p.fil+'/'+p.num)+(p.urg?' <span class="ind-st ruim" style="margin:0;padding:1px 6px;font-size:10px">URG</span>':'')+'</td><td>'+esc(p.comp)+'</td><td>'+esc(p.tab)+'<br><span class="herdado">'+esc(faixaTxt(p.tab,p.faixa))+'</span></td>'+
        '<td class="n">'+R0(p.valor)+'</td><td class="n">'+tD(p.ini)+'</td><td class="n">'+tD(p.fim)+'</td>'+
        '<td class="n"><b>'+p.dias+'</b></td><td class="n">D+'+p.prazo+'</td><td class="n" style="color:#b91c1c;font-weight:700">+'+(p.dias-p.prazo)+'</td></tr>').join('')+'</tbody></table>':'<div class="herdado">Nenhum pedido fora do prazo.</div>';

    let nota='<div class="ind-card ind-ins herdado" style="margin-bottom:12px">'+
      '<div><b>Só pedidos de compra</b> (pedidos de medição de contrato ficam fora). <b>Como é medido:</b> da aprovação da SC na alçada (último nível liberado) até a emissão do pedido, em <b>dias úteis</b> (seg a sex, sem feriados nacionais). '+
      'Tabela pelo grupo de maior valor do pedido; faixa pelo valor do pedido; prazo de urgente quando a SC é do tipo URGÊNCIA. Período pela emissão do pedido.</div>'+
      '<div>Fica <b>fora da avaliação</b>: pedido sem SC, SC sem aprovação na alçada e SC aprovada depois do pedido (SC aprovada de novo, ex.: itens incluídos depois). Cotações mínimas: ainda não medidas (falta a tabela de cotações do Protheus).</div></div>';

    box.innerHTML='<div class="tit-lay">'+side+'<div class="tit-main ind">'+heros+nota+
      '<div class="ind-grid">'+
      '<div class="ind-card ind-w2"><div class="ind-h">📋 Por tabela e faixa de valor <span class="herdado">· clique numa linha para filtrar</span></div>'+matriz+'</div>'+
      '<div class="ind-card ind-w2"><div class="ind-h">📅 Matriz por mês <span class="herdado">· mês da emissão do pedido · clique numa linha para filtrar · passe o mouse para ver os números</span></div>'+mensal+'</div>'+
      '<div class="ind-card"><div class="ind-h">👤 Por comprador</div>'+compHtml+'</div>'+
      '<div class="ind-card"><div class="ind-h">🐢 Maiores atrasos (dias úteis além do prazo)</div>'+foraHtml+'</div>'+
      '</div></div></div>';
  }

  function filtrosHtml(fils,setores,comps,stats){
    let F=S.f,o=(v,t,c)=>'<option value="'+esc(v)+'"'+(String(c)===String(v)?' selected':'')+'>'+esc(t)+'</option>';
    let sel=(k,lista,todos)=>'<select onchange="slaSet(\''+k+'\',this.value)">'+o('',todos,F[k])+lista.map(x=>Array.isArray(x)?o(x[0],x[0]+' — '+x[1],F[k]):o(x,x,F[k])).join('')+'</select>';
    let faixas=F.tab?[1,2,3,4,5].map(f=>[f,faixaTxt(F.tab,f)]):[1,2,3,4,5].map(f=>[f,'Faixa '+f]);
    return '<aside class="tit-side ind-side">'+
      '<label>Tabela'+sel('tab',TABS,'Todas')+'</label>'+
      '<label>Faixa de valor<select onchange="slaSet(\'faixa\',this.value)">'+o('','Todas',F.faixa)+faixas.map(x=>o(x[0],x[1],F.faixa)).join('')+'</select></label>'+
      '<label>Urgência<select onchange="slaSet(\'urg\',this.value)">'+o('','Todas',F.urg)+o('N','Normais',F.urg)+o('U','Urgentes',F.urg)+'</select></label>'+
      '<label>Status do pedido'+ckHtml(stats)+'</label>'+
      '<label>Filial'+sel('fil',fils,'Todas')+'</label>'+
      '<label title="Setor de quem emitiu o pedido; quem não está na tabela de setores = OUTROS">Setor'+sel('setor',setores,'Todos')+'</label>'+
      '<label>Comprador'+sel('comp',comps,'Todos')+'</label>'+
      '<label title="Emissão do pedido">De<input type="date" value="'+esc(F.de)+'" onchange="slaSet(\'de\',this.value)"></label>'+
      '<label>Até<input type="date" value="'+esc(F.ate)+'" onchange="slaSet(\'ate\',this.value)"></label>'+
      '<div class="ind-atalhos">'+[['mes','Este mês'],['ant','Mês passado'],['ano','Este ano'],['12m','12 meses']].map(([v,t])=>'<button class="tit-bt" onclick="slaAtalho(\''+v+'\')">'+t+'</button>').join('')+'</div>'+
      '<button class="tit-bt" style="margin-top:12px" onclick="slaLimpar()">Limpar filtros</button>'+
      '<button class="tit-bt az" onclick="slaExcel()">⬇ Excel</button><button class="tit-bt" onclick="slaRecarregar()">↻ Recarregar</button></aside>';
  }

  // filtro com caixinhas: nenhum marcado = todos os status
  let ckAberto=false;
  function ckHtml(lista){
    let F=S.f,txt=!F.st.length?'Todos':F.st.length===1?F.st[0]:F.st.length+' status';
    return '<details class="set-ck"'+(ckAberto?' open':'')+' ontoggle="slaCkAberto(this.open)"><summary class="'+(F.st.length?'on':'')+'">'+esc(txt)+'</summary><div>'+
      lista.map(x=>'<label><input type="checkbox"'+(F.st.includes(x)?' checked':'')+' onchange="slaSt(\''+esc(x).replace(/'/g,"\\'")+'\',this.checked)">'+esc(x)+'</label>').join('')+
      '<label style="color:#1e40af!important;font-weight:700!important" onclick="slaStSo(event)">Só pedidos válidos (sem rejeitados e eliminados)</label>'+
      (F.st.length?'<label style="color:#1e40af!important;font-weight:700!important" onclick="slaStLimpa(event)">Limpar (todos)</label>':'')+'</div></details>';
  }
  window.slaCkAberto=v=>{ckAberto=v};
  window.slaSt=(x,on)=>{let a=S.f.st.filter(y=>y!==x);if(on)a.push(x);S.f.st=a;render()};
  window.slaStLimpa=e=>{e.preventDefault();S.f.st=[];render()};
  window.slaStSo=e=>{e.preventDefault();S.f.st=[...new Set((S.dados||[]).map(p=>p.st))].filter(x=>!/rejeit|elimin/i.test(x)).sort();render()};
  window.slaMet=m=>{S.met=m;render()};
  window.slaSet=(k,v)=>{S.f[k]=v;if(k==='tab')S.f.faixa='';render()};
  window.slaFaixa=(t,f)=>{if(S.f.tab===t&&String(S.f.faixa)===String(f)){S.f.faixa=''}else{S.f.tab=t;S.f.faixa=String(f)}render()};
  window.slaLimpar=()=>{S.f={tab:'',faixa:'',fil:'',setor:'',comp:'',urg:'',st:[],de:'',ate:''};render()};
  window.slaAtalho=t=>{let h=new Date(),y=h.getFullYear(),mo=h.getMonth();
    if(t==='mes'){S.f.de=iso(new Date(y,mo,1));S.f.ate=''}
    else if(t==='ant'){S.f.de=iso(new Date(y,mo-1,1));S.f.ate=iso(new Date(y,mo,0))}
    else if(t==='ano'){S.f.de=iso(new Date(y,0,1));S.f.ate=''}
    else {S.f.de=iso(new Date(y,mo-11,1));S.f.ate=''}
    render()};
  window.slaRecarregar=()=>{S.dados=null;REGRAS=null;render(true)};
  window.slaExcel=function(){
    if(!window.XLSX||!XLSX.utils)return alert('Não consegui carregar o gerador de Excel. Atualize a página e tente de novo.');
    let base=(S.dados||[]).filter(p=>passa(p,S.f));
    let aoa=[['Filial','Nome filial','Pedido','Pedido emitido em','SC','SC aprovada (alçada)','Pedido aprovado?','Dias úteis','Tabela','Faixa','Urgente','Prazo (d.u.)','Situação no SLA','Status do pedido','Valor','Comprador','Setor','Grupo','Fornecedor']];
    base.forEach(p=>aoa.push([p.fil,p.filNome,p.num,p.emi,p.sc,p.ini||null,p.fimEmi?'não':'sim',p.dias,p.tab,faixaTxt(p.tab,p.faixa),p.urg?'sim':'',p.prazo,
      p.nm?'fora da avaliação ('+p.nm.toLowerCase()+')':(p.ok?'no prazo':'fora do prazo'),p.st,p.valor,p.comp,setor(p.comp),p.grp,p.forn]));
    let ws=XLSX.utils.aoa_to_sheet(aoa),wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,'SLA');
    XLSX.writeFile(wb,'sla_compras_'+iso(new Date())+'.xlsx');
  };
  window.renderSLA=()=>render();
})();
