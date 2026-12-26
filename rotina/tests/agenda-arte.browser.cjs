'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {chromium,webkit}=require('playwright');
const root=path.resolve(__dirname,'../..');
const day=new Date();day.setUTCDate(day.getUTCDate()+2);
const iso=day.toISOString().slice(0,10);
const fixture={
  user:{id:'11111111-1111-4111-8111-111111111111',email:'qa@example.invalid'},
  profiles:[{nome:'Pessoa QA',studio:'Studio QA',hora_inicio:'08:00',hora_fim:'12:00',slug:'studio-teste',agenda_publica_ativa:true}],
  services:[{id:'s1',tipo:'servico',nome:'Serviço QA',preco:100,duracao_min:60}],
  clients:[{id:'c1',nome:'CLIENTE-SIGILOSO-QA',whatsapp:'11111111111'}],
  appointments:[{id:'a1',client_id:'c1',data:iso,hora_inicio:'09:00:00',hora_fim:'10:00:00',servico:'Serviço QA',valor:100,status:'solicitado',recebido:0,intervalo_min:30,cancelado:false}],
  trial_access:[{status:'ativo',data_inicio:'2000-01-01T00:00:00Z',data_vencimento:'2099-01-01T00:00:00Z',plano:'trial'}],
  partners:[],expenses:[]
};
const stub='window.__fixture='+JSON.stringify(fixture)+';('+function(){
  let callback=null; window.__fixtureErrors={};
  function query(table){
    let filters=[],after=null, single=false, limit=1000;
    const q={
      select:()=>q,eq:(k,v)=>{filters.push([k,v]);return q;},order:()=>q,limit:n=>{limit=n;return q;},gt:(_,v)=>{after=v;return q;},maybeSingle:()=>{single=true;return q;},
      then(resolve,reject){
        if(window.__fixtureErrors[table])return Promise.resolve({data:null,error:{message:'Falha QA simulada'}}).then(resolve,reject);
        let rows=(window.__fixture[table]||[]).filter(r=>filters.every(([k,v])=>k==='user_id'||(table==='profiles'&&k==='id')||r[k]===v)).filter(r=>!after||String(r.id)>after).slice(0,limit);
        return Promise.resolve({data:single?(rows[0]||null):rows,error:null}).then(resolve,reject);
      }
    };return q;
  }
  window.supabase={createClient:()=>({from:query,rpc:async()=>({data:false,error:null}),
    auth:{onAuthStateChange(fn){callback=fn;setTimeout(()=>fn('INITIAL_SESSION',{user:window.__fixture.user}),0);return {data:{subscription:{unsubscribe(){}}}}},getUser:async()=>({data:{user:window.__fixture.user}}),getSession:async()=>({data:{session:{user:window.__fixture.user}}}),signOut:async()=>{callback?.('SIGNED_OUT',null);return {error:null}}}})};
}+')();';
const mime={'.html':'text/html','.js':'application/javascript','.css':'text/css','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2','.webmanifest':'application/manifest+json'};
(async()=>{
for(const [engine,browserType] of [['Chromium',chromium],['WebKit',webkit]]){
 const browser=await browserType.launch({headless:true}); 
 try{
  for(const width of [320,390]){
    const page=await browser.newPage({viewport:{width,height:844},acceptDownloads:true});
    const errs=[],external=[];
    page.on('pageerror',err=>errs.push(err.message));
    await page.route('**/*',async route=>{
      const url=new URL(route.request().url());
      if(url.protocol==='data:'||url.protocol==='blob:')return route.continue();
      if(url.hostname==='cdn.jsdelivr.net'&&url.pathname.endsWith('/supabase.js'))return route.fulfill({body:stub,contentType:'application/javascript'});
      if(url.hostname!=='wr.invalid'){external.push(url.hostname);return route.abort();}
      const f=path.resolve(root,'.'+decodeURIComponent(url.pathname));
      if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile())return route.fulfill({status:404,body:''});
      let b=fs.readFileSync(f);
      if(url.pathname==='/rotina/app/index.html')b=b.toString().replace(/(<script src="https:\/\/cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js[^"]+")[^>]*>/,'$1></script>'.replace('</script>',''));
      return route.fulfill({body:b,contentType:mime[path.extname(f)]||'application/octet-stream'});
    });
    await page.addInitScript(()=>{
      window.__painted=[];
      const fn=CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText=function(text,...args){window.__painted.push(String(text));return fn.call(this,text,...args)};
    });
    await page.goto('https://wr.invalid/rotina/app/index.html');
    await page.waitForFunction(()=>typeof wrArteLoadedOwner!=='undefined'&&wrArteLoadedOwner===window.__fixture.user.id);
    await page.locator('#wrArteEntry').click();
    await page.locator('#wrArteDate').fill(iso);
    await page.locator('#wrArteDays input').first().check();
    await page.getByRole('button',{name:'Buscar horários livres'}).click();
    await page.locator('#wrArteSlots input').first().waitFor();
    assert.equal(await page.locator('#wrArteSlots input[value="'+iso+' 09:00"]').count(),0);
    assert.equal(await page.locator('#wrArteSlots input[value="'+iso+' 10:00"]').count(),0);
    await page.locator('#wrArteSlots input[value="'+iso+' 08:00"]').check();
    await page.locator('#wrArteSlots input[value="'+iso+' 10:30"]').check();
    await page.locator('#wrArteBrand').fill('Studio Aurora QA');
    await page.locator('#wrArteLogo').setInputFiles({name:'logo.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAICAYAAADwdn+XAAAAGElEQVR4nGMUW+z1n4ECwESJ5lEDBosBACBeAhJiN2GkAAAAAElFTkSuQmCC','base64')});
    try { await page.locator('img[alt="Prévia do seu logo"]').waitFor({state:'visible',timeout:10000}); } catch(e){console.error('Logo:',await page.locator('#wrArteInfo').textContent(),await page.locator('#wrArteLogo').evaluate(e=>[...e.files].map(f=>({name:f.name,type:f.type,size:f.size}))));throw e;}
    await page.getByRole('button',{name:'Salvar identidade neste aparelho'}).click();
    await page.getByRole('button',{name:'Gerar prévia'}).click();
    await page.locator('#wrArteCanvas').waitFor({state:'visible'});
    assert.deepEqual(await page.locator('#wrArteCanvas').evaluate(c=>[c.width,c.height]),[1080,1920]);
    const painted=await page.evaluate(()=>window.__painted.join('|'));
    assert(painted.includes('Studio Aurora QA'));assert(!painted.includes('CLIENTE-SIGILOSO-QA'));assert(!painted.includes('11111111111'));
    const dl=page.waitForEvent('download');
    await page.getByRole('button',{name:'Baixar imagem PNG'}).click();
    const downloaded=await dl;assert(downloaded.suggestedFilename().endsWith('-story.png'));
    await page.locator('#wrArteFormat').selectOption('feed');
    await page.getByRole('button',{name:'Gerar prévia'}).click();
    await page.locator('#wrArteCanvas').waitFor({state:'visible'});
    assert.deepEqual(await page.locator('#wrArteCanvas').evaluate(c=>[c.width,c.height]),[1080,1350]);
    await page.evaluate(d=>window.__fixture.appointments.push({id:'a2',client_id:'c1',data:d,hora_inicio:'10:30:00',hora_fim:'11:30:00',servico:'Serviço QA',valor:100,status:'pendente',recebido:0,intervalo_min:0,cancelado:false}),iso);
    await page.getByRole('button',{name:'Gerar prévia'}).click();
    await page.getByText('A agenda mudou. Revise os horários selecionados e tente novamente.').waitFor();
    assert.equal(await page.locator('#wrArteSlots input[value="'+iso+' 10:30"]').count(),0);
    await page.evaluate(()=>window.__fixtureErrors.appointments=true);
    await page.getByRole('button',{name:'Gerar prévia'}).click();
    await page.getByText('Não foi possível confirmar os horários no servidor. Tente de novo.').waitFor();
    await page.getByRole('button',{name:'Fechar',exact:true}).last().click();
    await page.evaluate(async()=>{window.__fixtureErrors.appointments=false;await loadAll();});
    await page.locator('#wrArteEntry').click();
    assert.equal(await page.locator('#wrArteBrand').inputValue(),'Studio Aurora QA');
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    await page.evaluate(()=>onSignedOut());
    assert.equal(await page.locator('#wrArteBrand').inputValue(),'');
    assert.equal(await page.locator('#wrArteModal.open').count(),0);
    assert.deepEqual(errs,[]);
    console.log('PASS',engine,width,'entrada real, disponibilidade, logo, prévia Story/feed, PNG, conflito concorrente, falha de carga, marca local, privacidade, logout e largura'); 
    await page.close();
  }
 }finally{await browser.close();}
}
})().catch(e=>{console.error(e);process.exit(1);});
