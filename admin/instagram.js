/* Aba "Instagram & Insights" do Portal ADM. Usa a API exposta por window.WRAdm (admin/index.html).
   Nenhum token no front: tudo passa pela Edge Function instagram-insights (Secrets no Supabase). */
(function(){
'use strict';
var A=window.WRAdm;if(!A)return;
var el=A.el,add=A.add,btn=A.btn,tag=A.tag,card=A.card,estado=A.estado,say=A.say,sel=A.sel,lab=A.lab,sb=A.sb;
var NOME='Instagram & Insights',URL_FN='https://bkgvjuiadxgzjalfjvez.supabase.co/functions/v1/instagram-insights';
var ord='eng';

function chamar(force){
  return A.exec(async function(){
    var s=await sb.auth.getSession(),tk=s.data&&s.data.session&&s.data.session.access_token;
    if(!tk)return{data:null,error:{message:'Sessão expirada',status:401},status:401};
    var r=await fetch(URL_FN,{method:'POST',headers:{'Authorization':'Bearer '+tk,'apikey':A.key,'Content-Type':'application/json'},body:JSON.stringify({force:!!force})});
    var j=await r.json().catch(function(){return null});
    if(!r.ok)return{data:null,error:{message:'HTTP '+r.status,status:r.status},status:r.status};
    return{data:j,error:null,status:200};
  }).then(function(r){return r.data});
}
function n(v){return v==null?'—':Number(v).toLocaleString('pt-BR')}
function eng(p){return(p.curtidas||0)+(p.comentarios||0)+(p.salvos||0)+(p.compartilhamentos||0)}
function dm(v){var d=new Date(v);return isNaN(d)?'—':d.toLocaleDateString('pt-BR',{day:'2-digit',month:'2-digit'})}

function aviso(d){
  var b=el('div',null,'diff');b.setAttribute('role','status');
  if(d.error==='token_expirado'||d.token_status==='expirado'){
    b.textContent='Token do Instagram expirado ou inválido. Para renovar: Meta for Developers > seu app > Instagram > Gerar token de acesso (@wrgestaotech) e atualize o Secret INSTAGRAM_ACCESS_TOKEN em Supabase > Edge Functions > Secrets. Os dados abaixo (se houver) são do último cache.';
    b.style.cssText='background:#FEE2E2;color:#991B1B';return b;
  }
  if(d.error==='secrets_ausentes'){b.textContent='Secrets INSTAGRAM_ACCESS_TOKEN e INSTAGRAM_USER_ID ainda não foram configurados no Supabase (Edge Functions > Secrets).';return b}
  if(d.error==='instagram_api'){b.textContent='A API do Instagram não respondeu corretamente'+(d.detalhe?' ('+d.detalhe+')':'')+'. Mostrando o último cache.';return b}
  return null;
}

A.views[NOME]=async function(v,re){
  var d,L=el('div'),c=card('Instagram @wrgestaotech');
  var bt=btn('Atualizar agora',null,'b s');
  var info=el('small','','note');
  add(c,add(el('div',null,'row'),bt,info),L);v.appendChild(c);
  async function carregar(force){
    bt.disabled=true;bt.setAttribute('aria-busy','true');
    try{
      d=await chamar(force);
      if(force&&d.throttled)say('Atualizado há menos de 5 minutos; exibindo os dados em cache.');
      else if(force&&d.ok)say('Dados atualizados.');
      desenhar();
    }catch(e){
      if(e.tipo==='obsoleto')return;
      estado(L,e.tipo==='autorizacao'?'Sem permissão para consultar o Instagram.':(e.message||'Falha ao carregar.'),1,function(){carregar(false)});
    }finally{bt.disabled=false;bt.removeAttribute('aria-busy')}
  }
  bt.onclick=function(){carregar(true)};
  function desenhar(){
    L.textContent='';
    var av=aviso(d);if(av)L.appendChild(av);
    var tem=d.metricas||d.posts;
    info.textContent=d.fetched_at?' Última coleta: '+A.dt(d.fetched_at)+(d.cache?' (cache de até 24h)':''):'';
    if(!tem){if(!av)estado(L,'Sem dados ainda.');return}
    var m=d.metricas||{},g=el('div',null,'kpis');g.style.marginTop='12px';
    [['Visualizações (30d)',m.views,''],['Visitas ao Perfil',m.profile_views,'blue'],['Contas Engajadas',m.accounts_engaged,''],['Seguiram / deixaram de seguir (API)',m.follows_and_unfollows,'blue'],['Visualizadores (30d)',m.viewers,''],['Alcance (30d)',m.reach,'']].forEach(function(k){
      var x=el('div',null,'kpi'+(k[2]?' '+k[2]:''));x.appendChild(el('b',n(k[1])));x.appendChild(document.createTextNode(k[0]));g.appendChild(x);
    });
    L.appendChild(g);
    if(d.perfil&&d.perfil.followers!=null)L.appendChild(el('p','Seguidores totais: '+n(d.perfil.followers)+' · Mídias: '+n(d.perfil.midias),'note'));
    if(d.renovacao)L.appendChild(el('p',d.renovacao,'note'));
    if(d.avisos&&d.avisos.length)L.appendChild(el('p','Métricas indisponíveis: '+d.avisos.join('; '),'note'));

    var ins=card('Insights da Semana'),is=d.insights||[];
    if(is.length){var ul=el('ul');ul.style.cssText='margin:0;padding-left:20px;display:grid;gap:8px';is.forEach(function(t){ul.appendChild(el('li',t))});ins.appendChild(ul)}
    else ins.appendChild(el('p','Sem insights gerados. Configure o Secret GEMINI_API_KEY (opcional) e use "Atualizar agora".','note'));
    ins.style.marginTop='14px';L.appendChild(ins);

    var pc=card('Últimos posts e Reels'),ps=(d.posts||[]).slice();
    var o=sel([['eng','Engajamento'],['salvos','Salvamentos'],['views','Visualizações'],['data','Mais recentes']],ord);
    o.onchange=function(){ord=o.value;tabela()};
    pc.appendChild(lab('Ordenar por',o));pc.lastChild.style.maxWidth='240px';
    var w=el('div');w.style.cssText='overflow-x:auto;margin-top:8px';pc.appendChild(w);
    function tabela(){
      var x=ps.slice().sort(function(a,b){
        if(ord==='data')return Date.parse(b.data)-Date.parse(a.data);
        var f=ord==='eng'?eng:function(p){return p[ord]||0};return f(b)-f(a)});
      w.textContent='';
      if(!x.length)return estado(w,'Nenhum post encontrado.');
      var t=el('table');t.style.cssText='width:100%;border-collapse:collapse;font-size:13px';
      var h=el('tr');['Data','Tipo','Post','Curt.','Coment.','Salv.','Compart.','Views','Eng.'].forEach(function(s,i){var th=el('th',s);th.style.cssText='text-align:'+(i>2?'right':'left')+';padding:6px 8px;border-bottom:2px solid #CBD5E1;white-space:nowrap';h.appendChild(th)});
      t.appendChild(h);
      x.forEach(function(p){
        var r=el('tr'),ok=/^https:\/\//.test(p.permalink||'');
        var post=ok?el('a',p.legenda||'(sem legenda)'):el('span',p.legenda||'(sem legenda)');
        if(ok){post.href=p.permalink;post.target='_blank';post.rel='noopener noreferrer'}
        post.style.cssText='display:inline-block;max-width:260px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;vertical-align:bottom';
        [[dm(p.data)],[p.tipo==='REEL'?'Reel':p.tipo==='CAROUSEL_ALBUM'?'Carrossel':'Imagem'],[post],[n(p.curtidas)],[n(p.comentarios)],[n(p.salvos)],[n(p.compartilhamentos)],[n(p.views)],[n(eng(p))]].forEach(function(cel,i){
          var td=el('td');td.style.cssText='padding:6px 8px;border-bottom:1px solid #E2E8F0;'+(i>2?'text-align:right;':'');
          if(typeof cel[0]==='string')td.textContent=cel[0];else td.appendChild(cel[0]);
          if(i===8)td.style.fontWeight='700';r.appendChild(td)});
        t.appendChild(r)});
      w.appendChild(t);
    }
    tabela();pc.style.marginTop='14px';L.appendChild(pc);
    L.appendChild(el('p','Engajamento = curtidas + comentários + salvamentos + compartilhamentos. "Seguiram / deixaram de seguir" é a métrica follows_and_unfollows; não equivale necessariamente a novos seguidores. Ausência de valor é exibida como —.','note'));
  }
  estado(L,'Carregando…');
  await carregar(false);
};
var b=btn(NOME,function(){A.show(NOME)});
document.getElementById('nav').appendChild(b);
})();
