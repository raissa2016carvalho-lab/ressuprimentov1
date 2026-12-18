// Pop-up "histórico do item" dos descontos de EPI: todas as retiradas do mesmo produto pela mesma matrícula
// (entregas_almoxarife), com os dias de uso e o desconto/decisão de cada SA. Usado no painel de Descontos (descontos.html)
// e na aba "Descontos de EPI" do Painel do Gerente (gerente_descontos.js), para as duas telas fazerem a mesma conta.
// Chamada: descHistAbrir(linhaDoDesconto, {db, admin, dec, ultFechado, grupo, dados}). O "real R$" só aparece com admin:true.
(function(){
  const MULTI={'100000134':2,'100000135':2,'100000140':6,'100000143':2,'100000144':2,'100000530':2,'200000002':2,'200000004':3,'200000061':3,'200000065':2,'200000067':4,'200000068':2,'200000078':2,'200000080':3,'200000103':2,'200000104':2,'200000105':2,'200000106':2,'200000107':12,'200000109':2,'200000119':6,'200000120':2,'200000125':2,'200000167':10,'200000200':3,'200000213':3,'200000216':2,'200000217':2,'200000220':2,'200000221':3,'200000222':2,'200000224':3,'200000225':3,'200000231':2,'200000233':3,'200000250':6,'200000257':2,'200000262':2,'200000273':2,'200000302':2,'200000310':3,'200000311':2,'200002065':2,'200002109':2,'300000001':2,'300000003':2,'300000022':2,'300000029':2,'300000030':2,'300000032':2,'300000034':2,'300000052':8,'300000111':2,'300000112':2,'300000138':2,'300000139':2,'300000142':2,'300000315':2,'300000383':4,'300000623':2,'300000915':2,'400000148':2,'400000271':2,'400000274':2,'400000278':2,'400001377':4,'400005332':2,'400005333':2};
  window.DESC_MULTI=MULTI;

  const $=id=>document.getElementById(id);
  const esc=v=>String(v==null?'':v).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const fmtR=v=>'R$ '+(Number(v)||0).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2});
  const fmtD=d=>d?new Date(String(d).slice(0,10)+'T12:00').toLocaleDateString('pt-BR'):'–';
  const descValido=d=>String(d.sa||'').replace(/[\s.\-]/g,'')!==''&&String(d.matricula||'').trim().replace(/^0+/,'')!=='';
  const usoPct=d=>d.qtd_dias!=null&&Number(d.vida_util)>0?Number(d.qtd_dias)/Number(d.vida_util):null;
  // grupo do produto (cadastro de itens): a tela passa o mapa que já tem; se não tiver, busca só este produto
  const GRUPO={};
  async function grupoDo(d,o){let p=String(d.produto||'').trim();if(o.grupo&&o.grupo[p]!==undefined){GRUPO[p]=o.grupo[p];return}if(GRUPO[p]!==undefined)return;
    GRUPO[p]='';try{let{data}=await o.db.from('itens').select('grupo').eq('codigo',p).limit(1);if(data&&data[0])GRUPO[p]=String(data[0].grupo||'').trim()}catch(e){}}
  const ehFarda=d=>/FARDAMENTO|UNIFORME/i.test(GRUPO[String(d.produto||'').trim()]||'')||/\b(CAMISA|CAMISETA|CALCA|CALÇA|FARDA|FARDAMENTO|JAQUETA|MACAC[AÃ]O|BLUSA|JALECO|BERMUDA|CONJUNTO)\b/i.test(d.descricao||'');
  const unidN=d=>ehFarda(d)?2:(MULTI[String(d.produto||'').trim()]||0);
  function multiRot(n,N){let s=(n-1)%N+1,r=Math.floor((n-1)/N);return r?`troca da ${s}ª unidade${r>1?' ('+r+'ª troca)':''}`:`${s}ª unidade (inicial)`}
  function fardaRot(n){let s=(n-1)%2+1,r=Math.floor((n-1)/2);return r?`troca do ${s}º${r>1?' ('+r+'ª troca)':''}`:`${s}º fardamento`}
  const abFech=d=>!!(ULT_FECHADO_G&&String(d.datinc||'')<=ULT_FECHADO_G);let ULT_FECHADO_G=null;
  // caixa do pop-up: a tela pode já ter (#hist-fundo/#hist-caixa); se não tiver, cria com o mesmo visual
  function garantirCaixa(){if($('hist-fundo'))return;
    let st=document.createElement('style');st.textContent=`#hist-fundo{position:fixed;inset:0;background:rgba(15,23,42,.45);display:none;align-items:flex-start;justify-content:center;z-index:9000;padding:40px 12px;overflow:auto}
#hist-caixa{background:#fff;border-radius:12px;max-width:860px;width:100%;padding:18px 20px;box-shadow:0 20px 50px rgba(0,0,0,.25);font-family:system-ui,-apple-system,sans-serif;color:#0f172a;text-align:left}
#hist-caixa table{width:100%;border-collapse:collapse;font-size:12.5px;margin-top:10px}
#hist-caixa th,#hist-caixa td{padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:left;vertical-align:top}
#hist-caixa th{background:#f8fafc;color:#64748b;font-size:11px;font-weight:600}
#hist-caixa tr.atual td{background:#eff6ff;font-weight:600}
#hist-caixa .n{text-align:right;font-family:ui-monospace,monospace;white-space:nowrap}
#hist-caixa .cz{color:#94a3b8;font-size:11px}
#hist-caixa .dreal{color:#cbd5e1;font-size:10.5px;margin-top:1px}
#hist-caixa .btn{background:#fff;color:#475569;border:1px solid #e2e8f0;border-radius:8px;padding:7px 12px;font-size:12.5px;font-weight:600;cursor:pointer;font-family:inherit;width:auto}`;
    document.head.appendChild(st);
    let f=document.createElement('div');f.id='hist-fundo';f.onclick=e=>{if(e.target===f)f.style.display='none'};f.innerHTML='<div id="hist-caixa"></div>';document.body.appendChild(f)}

  window.descHistAbrir=async function(d,o){
    o=o||{};const db=o.db,DEC=o.dec||{},isAdmin=!!o.admin;ULT_FECHADO_G=o.ultFechado||null;garantirCaixa();await grupoDo(d,o);
    let cx=$('hist-caixa'),fd=$('hist-fundo');
    let cab=`<div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start"><div><div style="font-size:16px;font-weight:800">${esc(d.descricao||d.produto)}</div>
      <div class="cz">${esc(d.produto)} · ${esc(d.nome||'(sem nome)')} · matr. ${esc(d.matricula)}${d.funcao?' · '+esc(d.funcao):''}${d.vida_util!=null?' · vida útil '+Number(d.vida_util).toLocaleString('pt-BR')+' dias':''}${usoPct(d)!=null?` · <b style="color:${usoPct(d)<.5?'#b91c1c':usoPct(d)<1?'#c2410c':'#15803d'}">esta troca: usou ${Math.round(usoPct(d)*100)}% (${Math.round(Number(d.qtd_dias))} d de ${Number(d.vida_util).toLocaleString('pt-BR')} d)</b>`:''}</div></div>
      <button class="btn" onclick="$('hist-fundo').style.display='none'">Fechar</button></div>`;
    cx.innerHTML=cab+'<div class="cz" style="margin-top:12px">Buscando as retiradas…</div>';fd.style.display='flex';
    let{data,error}=await db.from('entregas_almoxarife').select('emissao,filial,num_req,item,quantidade,cc,solicitante,motivo')
      .eq('matricula',d.matricula).eq('produto',d.produto).order('emissao').limit(500);
    if(error){cx.innerHTML=cab+'<div style="color:#b91c1c;margin-top:12px">Não consegui buscar o histórico: '+esc(error.message)+'</div>';return}
    let iso=v=>{let s=String(v||'').replace(/\D/g,'');return s.length>=8?s.slice(0,4)+'-'+s.slice(4,6)+'-'+s.slice(6,8):''};
    // o histórico vai só até a SA que está sendo tratada: retiradas depois dela não aparecem
    data=(data||[]).slice();
    if(!data.some(r=>String(r.num_req)===String(d.sa)&&String(r.filial)===String(d.filial))){
      data.push({emissao:String(d.emissao||d.datinc||'').replace(/\D/g,''),filial:d.filial,num_req:d.sa,item:d.item||'',quantidade:d.quantidade,cc:d.cc,solicitante:d.solicitante,_daSA:true});
      data.sort((a,b)=>String(a.emissao||'').localeCompare(String(b.emissao||'')))}
    let iAt=-1,depois=0;(data||[]).forEach((r,i)=>{if(String(r.num_req)===String(d.sa)&&String(r.filial)===String(d.filial))iAt=i});
    if(iAt>=0){depois=data.length-iAt-1;data=data.slice(0,iAt+1)}
    // descontos desta pessoa neste item em TODOS os períodos (não só o período escolhido na tela), com a decisão de cada um
    let desc={},todosD=[],decH={};
    try{let r1=await db.from('descontos_epi').select('chave,filial,sa,datinc,matricula,valor_desconto,integrado').eq('matricula',d.matricula).eq('produto',d.produto).limit(500);
      todosD=(r1.data||[]).filter(descValido);
      let ch=todosD.map(x=>x.chave);
      for(let k=0;k<ch.length;k+=200){let r2=await db.from('descontos_decisao').select('chave,decisao,gerente_decisao').in('chave',ch.slice(k,k+200));(r2.data||[]).forEach(x=>decH[x.chave]=x)}
    }catch(e){}
    if(!todosD.length)todosD=(o.dados||[d]).filter(x=>x.matricula===d.matricula&&x.produto===d.produto);
    try{let r3=await db.from('descontos_epi_hist').select('chave,filial,sa,emissao,valor_desconto,integrado').eq('matricula',d.matricula).eq('produto',d.produto).limit(500);
      let ja=new Set(todosD.map(x=>String(x.filial)+'|'+String(x.sa)));
      (r3.data||[]).forEach(x=>{if(!ja.has(String(x.filial)+'|'+String(x.sa)))todosD.push({...x,_semData:true})});
    }catch(e){}
    todosD.forEach(x=>(desc[String(x.filial)+'|'+String(x.sa)]=desc[String(x.filial)+'|'+String(x.sa)]||[]).push(x));
    // período fechado (já foi para a folha): S = descontado, N = abonado; aberto: decisão final ou resposta do gerente
    let decH1=x=>abFech(x)?(x.integrado==='S'?'descontar':'abonar'):((decH[x.chave]||DEC[x.chave]||{}).decisao||(decH[x.chave]||DEC[x.chave]||{}).gerente_decisao||'');
    const INI_PAINEL='2025-12-21';   // os descontos começam a vir do Protheus nesta data (sync_descontos_epi.py)
    let ant=null,vu=Number(d.vida_util)||0;
    // fardamento é entregue de 2 em 2: 1ª peça = 1º fardamento, 2ª = 2º fardamento, 3ª = troca do 1º, 4ª = troca do 2º, 5ª = 2ª troca do 1º...
    // a troca é comparada com a data da peça que ela substitui (a de 2 peças antes), não com a retirada anterior
    let farda=ehFarda(d),pecas=[],NU=unidN(d),grp=NU>0;   // grp: fardamento (2 em 2) ou item que sai de N em N (⚠)
    const DESC_TETO=0.9;   // o Protheus desconta no máximo 90% do valor: valor × (0,9 − dias de uso ÷ vida útil), nunca menos que 0
    let pu=Number(d.valor)>0?Number(d.valor)/(Number(d.quantidade)||1):null;   // preço unitário do material (da SA deste desconto)
    let rotPeca=farda?fardaRot:n=>multiRot(n,NU);
    let linhas=(data||[]).map(r=>{let dt=iso(r.emissao),dias=ant&&dt?Math.round((new Date(dt)-new Date(ant))/864e5):null;ant=dt||ant;
      let ds=desc[String(r.filial)+'|'+String(r.num_req)]||[],atual=String(r.num_req)===String(d.sa)&&String(r.filial)===String(d.filial);
      // decisão final (ou folha fechada) → abonado/descontado; só o gerente respondeu → mostra a resposta dele + "sem decisão"; nada → "gerado · sem decisão"
      // desconto de cada retirada, de todos os períodos (a linha azul é a que está sendo tratada)
      let dtxt=ds.length?ds.map(x=>{if(x._semData)return fmtR(x.valor_desconto)+` · <span class="cz" title="Desconto antigo da LWHZZA010, sem data de inclusão no Protheus (ZZA_DATINC em branco). Integrado: ${esc(x.integrado||'—')} (S = foi para a folha, N = não foi)">sem data no Protheus · integ. ${esc(x.integrado||'—')}</span>`;
          let fe=abFech(x),dd=decH[x.chave]||DEC[x.chave]||{},de=fe?decH1(x):dd.decisao,cor=v=>v==='abonar'?'#15803d':'#b91c1c';
          let sd='<b style="color:#b45309" title="O desconto foi gerado, mas ainda não tem decisão final (Abonar/Descontar)">sem decisão</b>';
          return fmtR(x.valor_desconto)+(de?` · <b style="color:${cor(de)}">${de==='abonar'?'abonado':'descontado'}</b>${fe?' <span class="cz">(folha)</span>':''}`
            :dd.gerente_decisao?` · ${sd}<div class="cz">gerente: <b style="color:${cor(dd.gerente_decisao)}">${dd.gerente_decisao==='abonar'?'abonar':'descontar'}</b></div>`
            :` · gerado · ${sd}`)}).join('<br>')
        :(dt&&dt<INI_PAINEL?'<span class="cz" title="Os descontos só vêm para o painel a partir de 21/12/2025">antes do painel</span>':'<span class="cz" title="O Protheus não gerou desconto para esta retirada">sem desconto</span>');
      let cor=dias!=null&&vu?(dias<vu?'#b91c1c':'#15803d'):'',col,pctU=x=>vu&&x!=null?` (${Math.round(x/vu*100)}%)`:'';
      let real=null;   // desconto real (só para conferência): fórmula do Protheus, preço × (90% − dias de uso ÷ vida útil), com o uso real da peça
      if(grp){
        let q=Math.min(300,Math.max(1,Math.round(Number(r.quantidade)||1))),ps=[];
        for(let k=0;k<q;k++){let n=pecas.length+1,sub=n>NU?pecas[n-NU-1]:null,uso=sub&&sub.dt&&dt?Math.round((new Date(dt)-new Date(sub.dt))/864e5):null;
          let pc={n,dt,rot:rotPeca(n),uso};pecas.push(pc);ps.push(pc)}
        // kit inicial (1º/2º) = 0; troca = preço × (vida útil − dias de uso desde a peça trocada) ÷ vida útil
        if(pu!=null&&vu)real=ps.reduce((t,pc)=>t==null?null:pc.n<=NU?t:pc.uso==null?null:t+pu*Math.max(0,DESC_TETO-pc.uso/vu),0);
        col=ps.map(pc=>{let c=pc.uso!=null&&vu?(pc.uso<vu?'#b91c1c':'#15803d'):'';
          return `<div><b>${pc.rot}</b>${pc.uso!=null?` · <span style="${c?'color:'+c+';font-weight:700':''}" title="Dias desde a entrega da peça que esta substitui${vu?' (vida útil '+vu+' dias)':''}">${pc.uso} d de uso${pctU(pc.uso)}</span>`:''}</div>`}).join('');
      }else{if(pu!=null&&vu&&dias!=null)real=pu*(Number(r.quantidade)||1)*Math.max(0,DESC_TETO-dias/vu);
        col=`<span style="${cor?'color:'+cor+';font-weight:700':''}" title="${vu?'Vida útil: '+vu+' dias':''}">${dias!=null?dias+' d'+pctU(dias):'<span class="cz">1ª</span>'}</span>`;}
      return `<tr class="${atual?'atual':''}"><td style="white-space:nowrap">${fmtD(dt)}</td><td>SA ${esc(r.num_req)}<div class="cz">fil. ${esc(r.filial)} · item ${esc(r.item||'')}${r._daSA?' · <span title="Esta SA ainda não está nas entregas do almoxarifado: dados da própria SA do desconto">ainda não está nas entregas</span>':''}</div></td>
        <td class="n">${Number(r.quantidade||0).toLocaleString('pt-BR')}</td>
        <td style="white-space:nowrap">${col}</td>
        <td>${esc(r.cc||'')}</td><td>${esc(r.solicitante||'')}</td><td>${dtxt}${real!=null&&isAdmin?`<div class="dreal" title="Desconto real (só para conferência, não muda nada): fórmula do Protheus, preço unitário ${fmtR(pu)} × (90% − dias de uso ÷ vida útil), com os dias pelo uso real${grp?(farda?' da peça trocada (kit inicial = 0)':' da unidade trocada, de '+NU+' em '+NU+' (unidades iniciais = 0)'):' desde a retirada anterior'}">real ${fmtR(real)}</div>`:''}</td></tr>`});
    let n=(data||[]).length,tot=(data||[]).reduce((a,r)=>a+(Number(r.quantidade)||0),0);
    let trocas=pecas.filter(pc=>pc.n>NU),cedo=trocas.filter(pc=>pc.uso!=null&&vu&&pc.uso<vu).length;
    let resumo=grp?` · ${farda?'kit inicial':'unidades iniciais'}: ${Math.min(NU,pecas.length)} de ${NU} ${farda?'peças':'(sai de '+NU+' em '+NU+') ⚠'} · <b>${trocas.length}</b> troca${trocas.length===1?'':'s'}${vu&&trocas.length?` (<b style="color:${cedo?'#b91c1c':'#15803d'}">${cedo}</b> antes da vida útil)`:''}`
      :(vu?' · em vermelho: trocou antes da vida útil':'');
    cx.innerHTML=cab+`<div style="margin-top:10px;font-size:13px"><b>${n}</b> retirada${n===1?'':'s'} desde jan/2025${iAt>=0?' até esta SA':''} · <b>${tot.toLocaleString('pt-BR')}</b> peça${tot===1?'':'s'}${resumo}</div>`+
      (n?`<table><thead><tr><th>Data</th><th>SA</th><th class="n">Qtd</th><th>${farda?'Qual fardamento <span class="cz" title="Fardamento é entregue de 2 em 2: a 3ª peça é a troca do 1º, a 4ª a troca do 2º... Os dias de uso contam da entrega da peça trocada.">(de 2 em 2) ⓘ</span>':grp?'Qual unidade <span class="cz" title="Item que sai de '+NU+' em '+NU+': a unidade '+(NU+1)+' é a troca da 1ª, a '+(NU+2)+' a troca da 2ª... Os dias de uso contam da entrega da unidade trocada.">(de '+NU+' em '+NU+') ⓘ</span>':'Dias desde a anterior'}</th><th>CC</th><th>Solicitante</th><th>Desconto</th></tr></thead><tbody>${linhas.join('')}</tbody></table>
        ${depois?`<div class="cz" style="margin-top:8px">${depois} retirada${depois===1?'':'s'} depois desta SA não aparece${depois===1?'':'m'} (o histórico vai só até a linha que você está tratando).</div>`:''}
        <div class="cz" style="margin-top:8px">Linha azul: a SA deste desconto. Retiradas do almoxarifado (todas as SAs deste item para esta matrícula). Desconto: o de cada retirada, de todos os períodos; "(folha)" = período já fechado (S descontado, N abonado); "antes do painel" = retirada anterior a 21/12/2025, quando os descontos começaram a vir para o painel; "sem decisão" = desconto gerado que ainda não tem decisão final (se o gerente já respondeu, aparece embaixo); "sem desconto" = o Protheus não gerou desconto para essa retirada; "sem data no Protheus" = desconto antigo que está no Protheus sem data de inclusão (integ. S = foi para a folha, N = não foi).${farda?' Fardamento: 1ª e 2ª peças = kit inicial; 3ª = troca do 1º, 4ª = troca do 2º, e assim por diante; os dias de uso contam da entrega da peça trocada'+(vu?' (vermelho = antes dos '+vu+' dias de vida útil)':'')+'.':''}</div>`
        :'<div class="cz" style="margin-top:12px">Nenhuma retirada deste item para esta matrícula nas entregas do almoxarifado.</div>');
  };
})();
