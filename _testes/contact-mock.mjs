import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
const source=readFileSync(new URL('../assets/contact.js',import.meta.url),'utf8');
function scenario({enabled=true,responses=[]}={}) {
  const calls=[],scripts=[],events={},inputs={};
  let tokenIndex=0,options;
  const element=()=>({dataset:{},textContent:'',disabled:false,readOnly:false,hidden:false,focus(){this.focused=true;}});
  const status=element(),security=element(),fields={...element(),disabled:true},submit={...element(),disabled:true};
  ['nome','empresa','contato','processo','website'].forEach(name=>{
    inputs[name]={...element(),value:'',validity:'',setCustomValidity(v){this.validity=v;},addEventListener(){}};
  });
  const form={...element(),dataset:{enabled:String(enabled),sitekey:enabled?'mock':' '},elements:inputs,
    getAttribute(name){assert.equal(name,'action');return 'https://contato.wrgestao.com/api/contato';},addEventListener(name,cb){events[name]=cb;},
    reportValidity(){return Object.values(inputs).every(i=>!i.validity);},reset(){Object.values(inputs).forEach(i=>{i.value='';i.validity='';});}};
  const nodes={'wr-contact-form':form,'wr-contact-fields':fields,'wr-contact-submit':submit,'wr-contact-status':status,'wr-contact-security':security};
  const turnstile={render(el,opts){assert.equal(el,security);options=opts;opts.callback('mock-'+(++tokenIndex));return 1;},reset(id){assert.equal(id,1);options.callback('mock-'+(++tokenIndex));}};
  const context={window:{isSecureContext:true,crypto:{randomUUID},location:{origin:'https://wrgestao.com'},innerWidth:320,turnstile,setTimeout,clearTimeout},
    document:{getElementById:id=>nodes[id],createElement(){return {};},head:{appendChild(script){scripts.push(script.src);script.onload();}}},
    AbortController,fetch:async(url,opts)=>{
      assert.equal(url,'https://contato.wrgestao.com/api/contato');assert.equal(opts.method,'POST');assert.equal(opts.credentials,'omit');assert.equal(opts.redirect,'error');
      calls.push(JSON.parse(opts.body));const result=responses.shift();if(result==='network')throw Error('OFFLINE');const [code,payload]=result;return {status:code,json:async()=>payload};
    },console};
  vm.runInNewContext(source,context);
  const fireSubmit=async()=>{let prevented=false;await events.submit({preventDefault(){prevented=true;}});assert(prevented);};
  return {calls,scripts,events,inputs,status,fields,submit,form,fireSubmit,options:()=>options};
}
const inactive=scenario({enabled:false});await inactive.fireSubmit();
assert(inactive.fields.disabled && inactive.submit.disabled);assert.equal(inactive.calls.length,0);assert.equal(inactive.scripts.length,0);
const s=scenario({responses:[[503,{ok:false,code:'retry'}],[200,{ok:true,status:'recebido'}]]});
assert(!s.fields.disabled && s.submit.disabled);assert.equal(s.scripts.length,0);s.events.focusin();
assert.equal(s.options().action,'wr_contact');assert.equal(s.options().size,'compact');assert(!s.submit.disabled);
s.inputs.nome.value='Teste Interno';s.inputs.empresa.value='Fictícia';s.inputs.contato.value='invalido';s.inputs.processo.value='Teste';
await s.fireSubmit();assert.equal(s.calls.length,0);
s.inputs.contato.value='(19) 99999-0000';await s.fireSubmit();assert.equal(s.calls.length,1);
assert(s.inputs.nome.readOnly);assert.match(s.status.textContent,/sem recarregar/);
await s.fireSubmit();assert.equal(s.calls.length,2);assert.equal(s.calls[0].idempotency_key,s.calls[1].idempotency_key);
assert.notEqual(s.calls[0].turnstile_token,s.calls[1].turnstile_token);assert.deepEqual(Object.keys(s.calls[0]).sort(),['contato','empresa','idempotency_key','nome','processo','turnstile_token','website']);
assert.equal(s.inputs.nome.value,'');assert(!s.inputs.nome.readOnly);assert.match(s.status.textContent,/Mensagem recebida/);
const invalid=scenario({responses:[[400,{ok:false,code:'validation'}],[200,{ok:true,status:'recebido'}]]});
invalid.events.focusin();invalid.inputs.nome.value='Teste';invalid.inputs.contato.value='teste@example.com';invalid.inputs.processo.value='Fictício';
await invalid.fireSubmit();assert(!invalid.inputs.nome.readOnly);assert.match(invalid.status.textContent,/Revise/);invalid.inputs.nome.value='Teste corrigido';
await invalid.fireSubmit();assert.notEqual(invalid.calls[0].idempotency_key,invalid.calls[1].idempotency_key);
const conflict=scenario({responses:[[409,{ok:false,code:'conflict'}]]});
conflict.events.focusin();conflict.inputs.nome.value='Teste';conflict.inputs.contato.value='teste@example.com';conflict.inputs.processo.value='Fictício';
await conflict.fireSubmit();assert(conflict.submit.disabled);assert(conflict.inputs.nome.readOnly);await conflict.fireSubmit();assert.equal(conflict.calls.length,1);
const network=scenario({responses:['network',[200,{ok:true,status:'recebido'}]]});
network.events.focusin();network.inputs.nome.value='Teste';network.inputs.contato.value='teste@example.com';network.inputs.processo.value='Fictício';
await network.fireSubmit();assert(network.inputs.nome.readOnly);await network.fireSubmit();assert.equal(network.calls[0].idempotency_key,network.calls[1].idempotency_key);
console.log('PASS Node mock: inactive, captcha lazy/compact, phone/email, exact payload, 503/network retry stable, 400 resets id, 409 blocks, success clears PII; no real network');
