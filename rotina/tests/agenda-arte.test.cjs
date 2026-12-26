'use strict';
const assert=require('node:assert/strict');
const {availability,groups,dateISO,addDays,validDate,publicLink,validColor}=require('../scripts/agenda-arte-1.js');
const when=new Date(2026,11,26,10,0);
const date='2026-12-27';
const ap=(hora,opts={})=>({data:date,hora,cancelado:false,intervalo:0,...opts});
const get=(appts=[],opts={})=>availability({state:{perfil:{hora_inicio:'08:00',hora_fim:'12:00',...(opts.perfil||{})},agendamentos:appts},date,duration:60,now:when,...opts});
const times=(...args)=>get(...args).map(x=>x.time);
const tests=[
['dia livre',()=>assert.deepEqual(times(),['08:00','08:30','09:00','09:30','10:00','10:30','11:00'])],
['ocupação integral',()=>assert.deepEqual(times([ap('08:00 - 12:00')]),[])],
['ocupação parcial',()=>assert.deepEqual(times([ap('09:00 - 10:00')]),['08:00','10:00','10:30','11:00'])],
['solicitação pendente ocupa',()=>assert.deepEqual(times([ap('09:00 - 10:00',{status:'solicitado'})]),['08:00','10:00','10:30','11:00'])],
['cancelado libera',()=>assert.equal(times([ap('08:00 - 12:00',{cancelado:true})]).length,7)],
['status cancelado libera',()=>assert.equal(times([ap('08:00 - 12:00',{status:'cancelado'})]).length,7)],
['intervalo existente',()=>assert.deepEqual(times([ap('09:00 - 10:00',{intervalo:30})]),['08:00','10:30','11:00'])],
['intervalo futuro',()=>assert.deepEqual(times([ap('09:30 - 10:00')],{buffer:30}),['08:00','10:00','10:30'])],
['buffer do dia anterior',()=>assert.deepEqual(times([ap('23:00 - 23:30',{data:'2026-12-26',intervalo:540})]),['08:30','09:00','09:30','10:00','10:30','11:00'])],
['duração longa',()=>assert.deepEqual(times([],{duration:180}),['08:00','08:30','09:00'])],
['sem divulgar horário vencido',()=>assert.deepEqual(times([],{date:'2026-12-26'}),['10:30','11:00'])],
['dia passado',()=>assert.deepEqual(times([],{date:'2026-12-25'}),[])],
['dia inexistente',()=>assert.deepEqual(times([],{date:'2027-02-30'}),[])],
['duração inválida',()=>assert.deepEqual(times([],{duration:0}),[])],
['intervalo inválido',()=>assert.deepEqual(times([],{buffer:-1}),[])],
['expediente invertido',()=>assert.deepEqual(times([],{state:{perfil:{hora_inicio:'12:00',hora_fim:'08:00'},agendamentos:[]}}),[])],
['ocupação incerta bloqueia divulgação',()=>assert.deepEqual(times([ap('??')]),[])],
['feriado não é inferido',()=>assert.equal(addDays('2026-12-31',1),'2027-01-01')],
['data local robusta',()=>assert.equal(dateISO(when),'2026-12-26')],
['data bissexta',()=>{assert.equal(validDate('2028-02-29'),true);assert.equal(validDate('2027-02-29'),false)}],
['agrupamento retorna somente datas e horas',()=>assert.deepEqual(groups([{date,time:'10:00',client_id:123},{date,time:'08:00',whatsapp:'123'}]),[[date,['08:00','10:00']]])],
['link ativo e válido',()=>assert.equal(publicLink({ativa:true,slug:'studio-teste'}),'https://wrgestao.com/rotina/agendar/?p=studio-teste')],
['link inativo omitido',()=>assert.equal(publicLink({ativa:false,slug:'studio-teste'}),'')],
['slug inválido omitido',()=>assert.equal(publicLink({ativa:true,slug:'https://bad.com'}),'')],
['cor inválida volta ao padrão',()=>assert.equal(validColor('javascript:foo'),'#16A34A')]
];
for(const [name,fn] of tests){fn();console.log('PASS',name)}
console.log(tests.length+'/'+tests.length+' testes aprovados');
