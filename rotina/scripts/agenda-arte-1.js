/* WR Rotina+ — artes de disponibilidade. Canvas local; sem envio ou publicação automática. */
(function () {
  'use strict';
  const MAX_SLOTS = 12, LOGO_LIMIT = 5 * 1024 * 1024;
  function dateISO(d) {
    return [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-');
  }
  function validDate(s) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    const d = new Date(s+'T12:00:00');
    return Number.isFinite(d.getTime()) && dateISO(d) === s;
  }
  function addDays(s, count) {
    const d = new Date(s+'T12:00:00'); d.setDate(d.getDate()+count); return dateISO(d);
  }
  function mins(s) {
    if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(s)) return NaN;
    return Number(s.slice(0,2))*60+Number(s.slice(3,5));
  }
  function hhmm(n) {
    return String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
  }
  function availability({state, date, duration, buffer=0, now=new Date()}) {
    if (!state || !validDate(date) || date < dateISO(now)) return [];
    const start=mins(state.perfil.hora_inicio), end=mins(state.perfil.hora_fim);
    if (!Number.isInteger(duration) || duration<15 || duration>720 || !Number.isInteger(buffer) || buffer<0 || buffer>240 || !Number.isFinite(start) || !Number.isFinite(end) || end<=start) return [];
    const base=Date.parse(date+'T00:00:00Z')/60000;
    const occupied=[];
    for (const ap of state.agendamentos) {
      if (ap.cancelado || ap.status==='cancelado') continue;
      const day=Date.parse(ap.data+'T00:00:00Z')/60000;
      const [a,b]=String(ap.hora||'').split('-').map(x=>mins(x.trim()));
      const gap=Number(ap.intervalo||0);
      // Dados incompletos do dia ou do dia anterior: não anunciar horários incertos.
      if (!Number.isFinite(day) || !Number.isFinite(a) || !Number.isFinite(b) || b<=a || !Number.isFinite(gap) || gap<0) {
        if (!Number.isFinite(day) || Math.abs(day-base)<=1440) return [];
        continue;
      }
      occupied.push([day+a,day+b+gap]);
    }
    const earliest=date===dateISO(now)?now.getHours()*60+now.getMinutes()+1:0;
    const out=[];
    for(let s=start; s+duration+buffer<=end; s+=30) {
      if(s<earliest || occupied.some(([a,b])=>base+s<b && base+s+duration+buffer>a)) continue;
      out.push({date,time:hhmm(s),end:hhmm(s+duration)});
    }
    return out;
  }
  function groups(slots) {
    const grouped=new Map();
    slots.slice().sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time)).forEach(s=>{
      if(!grouped.has(s.date)) grouped.set(s.date,[]);
      grouped.get(s.date).push(s.time);
    });
    return [...grouped.entries()];
  }
  function publicLink(p) {
    return p && p.ativa && /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/.test(p.slug||'')
      ? 'https://wrgestao.com/rotina/agendar/?p='+encodeURIComponent(p.slug):'';
  }
  function validColor(c) {return /^#[a-fA-F0-9]{6}$/.test(c)?c:'#16A34A';}
  const api={availability,groups,dateISO,addDays,validDate,publicLink,validColor};
  if(typeof module!=='undefined' && module.exports) module.exports=api;
  if(typeof document==='undefined') return;

  const root = document.querySelector('#view-agenda .section-head');
  if(!root) return;
  function el(tag, attrs={}, ...children) {
    const e=document.createElement(tag);
    for(const [k,v] of Object.entries(attrs)) {
      if(k==='class') e.className=v;
      else if(k==='text') e.textContent=v;
      else if(k==='on') Object.entries(v).forEach(([evt,fn])=>e.addEventListener(evt,fn));
      else if(k==='checked') e.checked=v;
      else e.setAttribute(k,v);
    }
    e.append(...children); return e;
  }
  const $ = id=>document.getElementById(id);
  const btn = (text,fn,extra='btn-outline')=>el('button',{type:'button',class:'btn btn-block '+extra,text,on:{click:fn}});
  const entry=btn('🎨 Divulgar horários disponíveis',open,'btn-outline');
  entry.id='wrArteEntry'; entry.style.marginBottom='10px';
  root.after(entry);
  const panel=el('div',{id:'wrArteModal',class:'modal-backdrop'});
  const body=el('div',{class:'modal-sheet',role:'dialog','aria-modal':'true','aria-labelledby':'wrArteTitle'});
  panel.append(body); document.body.append(panel);
  let owner=null, logo=null, logoData='', slots=[], selected=new Set(), busy=false, epoch=0, captionBox=null;
  const label=(t,input)=>el('div',{class:'form-group'},el('label',{for:input.id,text:t}),input);
  const notice=el('p',{id:'wrArteInfo',role:'status',style:'font-size:13px;line-height:1.5;margin:8px 0;color:#334155;'});
  const brand=el('input',{id:'wrArteBrand',type:'text',maxlength:'60',placeholder:'Nome do seu negócio',autocomplete:'off'});
  const color=el('input',{id:'wrArteColor',type:'color',value:'#16A34A',style:'height:42px;max-width:100%;'});
  const file=el('input',{id:'wrArteLogo',type:'file',accept:'image/png,image/jpeg,image/webp'});
  const logoPreview=el('img',{alt:'Prévia do seu logo',style:'display:none;width:92px;height:92px;object-fit:contain;border:1px solid #E2E8F0;border-radius:12px;'});
  const date=el('input',{id:'wrArteDate',type:'date'});
  const period=el('select',{id:'wrArtePeriod'},el('option',{value:'1',text:'Um dia'}),el('option',{value:'7',text:'Próximos 7 dias'}));
  const service=el('select',{id:'wrArteService'});
  const buffer=el('select',{id:'wrArteBuffer'}, ...[0,15,30,60].map(v=>el('option',{value:String(v),text:v+' min'})));
  const format=el('select',{id:'wrArteFormat'},el('option',{value:'story',text:'Stories · 1080 × 1920'}),el('option',{value:'feed',text:'Feed · 1080 × 1350'}));
  const days=el('div',{id:'wrArteDays',style:'display:grid;gap:6px;margin-bottom:8px;'});
  const found=el('div',{id:'wrArteSlots',style:'max-height:300px;overflow:auto;'});
  const counter=el('p',{id:'wrArteCount',style:'font-size:13px;margin:10px 0;'});
  const canvas=el('canvas',{id:'wrArteCanvas','aria-label':'Prévia da imagem para divulgação',style:'width:100%;max-width:330px;height:auto;display:none;margin:12px auto;border-radius:12px;'});
  const previewBtn=btn('Gerar prévia',preview,'btn-primary');
  const downloadBtn=btn('Baixar imagem PNG',download,'btn-green');
  const shareBtn=btn('Como compartilhar',share);
  const copyBtn=btn('Copiar legenda e link',copyText);
  const searchBtn=btn('Buscar horários livres',refresh,'btn-primary');
  const saveBtn=btn('Salvar identidade neste aparelho',saveBrand);
  const controls=[previewBtn,downloadBtn,shareBtn,copyBtn,searchBtn,saveBtn];
  controls.forEach(b=>b.style.marginTop='8px');
  body.append(el('div',{class:'modal-header'},el('h3',{id:'wrArteTitle',text:'Divulgue sua agenda'}),el('button',{type:'button',class:'close-btn','aria-label':'Fechar',text:'✕',on:{click:close}})),
    el('p',{text:'Crie uma arte com sua marca e seus horários livres. Você escolhe os dias e compartilha manualmente, sem publicar dados de clientes.',style:'font-size:13px;line-height:1.5;margin-bottom:12px;'}),
    label('Nome da marca',brand),label('Cor de destaque',color),label('Logo (PNG, JPG ou WebP, até 5 MB)',file),logoPreview,
    btn('Remover logo',()=>{logo=null;logoData='';logoPreview.removeAttribute('src');logoPreview.style.display='none';file.value='';invalidatePreview();}),
    saveBtn,el('hr',{style:'margin:18px 0;border:0;border-top:1px solid #E2E8F0;'}),
    label('A partir de',date),label('Período',period),label('Serviço ou duração',service),label('Intervalo após atendimento',buffer),
    el('p',{text:'Confirme os dias em que você atende (incluindo feriados, folgas ou bloqueios fora da agenda).',style:'font-size:13px;line-height:1.5;margin-bottom:8px;'}),
    days,searchBtn,notice,found,counter,label('Formato da arte',format),previewBtn,canvas,downloadBtn,shareBtn,copyBtn,
    el('p',{text:'Os horários continuam sujeitos à confirmação. Revise a disponibilidade antes de compartilhar.',style:'font-size:12px;color:#64748B;line-height:1.5;margin-top:12px;'}));
  function status(txt) {notice.textContent=txt;}
  function setBusy(v) {busy=v;controls.forEach(c=>c.disabled=v);}
  function guard() {
    return !!owner && user?.id===owner && !recoveryMode && licencaOk();
  }
  function availableSource() {
    return guard() && !loading && !syncing && !dirty && wrArteLoadedOwner===owner;
  }
  function invalidatePreview() {
    canvas.style.display='none';canvas.width=1;canvas.height=1;
  }
  function clearSlots() {
    slots=[];selected.clear();found.replaceChildren();counter.textContent='';if(captionBox){captionBox.remove();captionBox=null;}invalidatePreview();
  }
  function clear() {
    epoch++;owner=null;logo=null;logoData='';file.value='';brand.value='';days.replaceChildren();service.replaceChildren();logoPreview.removeAttribute('src');logoPreview.style.display='none';clearSlots();setBusy(false);
  }
  function close(){panel.classList.remove('open');clear();}
  function storeKey(){return 'wr_rotina_arte_marca_v1_'+owner;}
  function imageFrom(data) {return new Promise((resolve,reject)=>{const i=new Image();i.onload=()=>resolve(i);i.onerror=reject;i.src=data;});}
  async function open() {
    if(!user||!licencaOk())return showToast('É necessária uma licença ativa para divulgar horários.');
    if(loading||syncing||dirty||wrArteLoadedOwner!==user.id)return showToast('Aguarde a sincronização da agenda e tente novamente.');
    clear();owner=user.id;const token=epoch;
    brand.value=state.perfil.studio||''; color.value='#16A34A';
    date.min=dateISO(new Date());date.max=addDays(date.min,90);
    date.value=validDate(selectedDate)&&selectedDate>=date.min&&selectedDate<=date.max?selectedDate:date.min;
    period.value='1';buffer.value='0';format.value='story';
    service.replaceChildren(...[30,60,90,120].map(n=>el('option',{value:String(n),text:n+' minutos (sem serviço)'})));
    for(const s of state.catalogo.filter(s=>s.tipo==='servico'&&Number.isInteger(Number(s.duracao))&&Number(s.duracao)>=15&&Number(s.duracao)<=720)) {
      service.append(el('option',{value:String(s.duracao),text:String(s.nome)+' · '+s.duracao+' min'}));
    }
    service.value='60';
    renderDays();status('Escolha os dias e toque em Buscar horários livres.');panel.classList.add('open');
    try {
      const saved=JSON.parse(localStorage.getItem(storeKey())||'null');
      if(saved) {
        brand.value=String(saved.brand||brand.value).slice(0,60);color.value=validColor(saved.color);
        if(/^data:image\/png;base64,/.test(saved.logoData||'')){
          const img=await imageFrom(saved.logoData);
          if(epoch===token&&guard()){logo=img;logoData=saved.logoData;logoPreview.src=logoData;logoPreview.style.display='block';}
        }
      }
    }catch(_){}
  }
  async function readLogo() {
    const f=file.files[0],token=epoch;
    if(!f)return;
    if(!guard()||f.size>LOGO_LIMIT){file.value='';return status('Use um arquivo PNG, JPG ou WebP de até 5 MB.');}
    let stage='leitura';
    try {
      const content=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(reader.error||Error('Leitura falhou'));reader.readAsArrayBuffer(f);});
      const all=new Uint8Array(content),sig=all.slice(0,12);
      const png=sig.length>=8&&[137,80,78,71,13,10,26,10].every((v,i)=>sig[i]===v);
      const jpeg=sig.length>=3&&sig[0]===255&&sig[1]===216&&sig[2]===255;
      const webp=sig.length>=12&&String.fromCharCode(...sig.slice(0,4))==='RIFF'&&String.fromCharCode(...sig.slice(8,12))==='WEBP';
      const mime=png?'image/png':jpeg?'image/jpeg':webp?'image/webp':'';
      if(!mime){file.value='';return status('Use um arquivo PNG, JPG ou WebP válido.');}
      stage='decodificação';
      let binary='';for(let i=0;i<all.length;i+=32768)binary+=String.fromCharCode(...all.subarray(i,i+32768));
      const img=await imageFrom('data:'+mime+';base64,'+btoa(binary));
      if(!guard()||token!==epoch)return;
      if(!img.naturalWidth||!img.naturalHeight)throw Error('Imagem inválida');
      stage='redimensionamento';
      const c=document.createElement('canvas'),ratio=Math.min(1,480/Math.max(img.naturalWidth,img.naturalHeight));
      c.width=Math.max(1,Math.round(img.naturalWidth*ratio));c.height=Math.max(1,Math.round(img.naturalHeight*ratio));
      c.getContext('2d').drawImage(img,0,0,c.width,c.height);
      const data=c.toDataURL('image/png');stage='prévia';const decoded=await imageFrom(data);
      if(!guard()||token!==epoch)return;
      logo=decoded;logoData=data;logoPreview.src=data;logoPreview.style.display='block';invalidatePreview();status('Logo pronto. Salve a identidade para reutilizá-lo.');
    }catch(_){status('Não foi possível abrir esse logo ('+stage+'). Tente outro arquivo.');}
  }
  function saveBrand() {
    if(!guard())return;
    if(!brand.value.trim())return status('Preencha o nome da marca.');
    try{localStorage.setItem(storeKey(),JSON.stringify({brand:brand.value.trim(),color:validColor(color.value),logoData}));status('Identidade salva neste aparelho e nesta conta.');}
    catch(_){status('Não foi possível salvar no navegador. Você ainda pode gerar a arte nesta sessão.');}
  }
  function renderDays(){
    days.replaceChildren();clearSlots();
    if(!validDate(date.value)||date.value<date.min||date.value>date.max)return;
    for(let i=0;i<Number(period.value);i++){
      const d=addDays(date.value,i),c=el('input',{type:'checkbox',value:d,checked:false,style:'width:auto;'});
      c.addEventListener('change',clearSlots);
      const title=new Date(d+'T12:00:00').toLocaleDateString('pt-BR',{weekday:'short',day:'2-digit',month:'2-digit'});
      days.append(el('label',{style:'display:flex;align-items:center;gap:8px;font-size:14px;'},c,title));
    }
  }
  function currentDays(){return [...days.querySelectorAll('input:checked')].map(c=>c.value);}
  function compute() {
    return currentDays().flatMap(d=>availability({state,date:d,duration:Number(service.value),buffer:Number(buffer.value)}));
  }
  const slotKey=s=>s.date+' '+s.time;
  async function fresh() {
    if(!availableSource())throw Error('Aguarde a sincronização da agenda e tente novamente.');
    const token=epoch;
    const oldDate=selectedDate;
    await loadAll();
    if(token===epoch&&guard()){selectedDate=oldDate;renderCalendar();renderExplodedDay();}
    if(token!==epoch||!availableSource())throw Error('Não foi possível confirmar os horários no servidor. Tente de novo.');
    return compute();
  }
  async function refresh(){
    if(busy||!guard())return;
    if(!currentDays().length)return status('Marque pelo menos um dia em que você atende.');
    setBusy(true);clearSlots();status('Conferindo a agenda...');
    try{
      slots=await fresh();
      buildSlots();
      status(slots.length?'Selecione até 12 opções para aparecer na arte.':'Nenhum horário disponível para esse serviço e período.');
    }catch(e){status(e.message);}
    finally{setBusy(false);}
  }
  function buildSlots(){
    found.replaceChildren();
    for(const [d,times] of groups(slots)){
      const h=el('h4',{text:new Date(d+'T12:00:00').toLocaleDateString('pt-BR',{weekday:'long',day:'2-digit',month:'2-digit'}),style:'margin:10px 0 6px;font-size:13px;'});
      const grid=el('div',{style:'display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;'});
      for(const t of times){
        const k=slotKey({date:d,time:t});
        const c=el('input',{type:'checkbox',value:k,checked:selected.has(k),style:'width:auto;'});
        c.addEventListener('change',()=>{if(c.checked&&selected.size>=MAX_SLOTS){c.checked=false;status('A arte comporta até 12 opções legíveis.');return;} if(c.checked)selected.add(k);else selected.delete(k);updateCount();invalidatePreview();});
        grid.append(el('label',{style:'display:flex;align-items:center;gap:4px;font-size:13px;border:1px solid #E2E8F0;padding:6px 4px;border-radius:8px;'},c,t));
      }
      found.append(h,grid);
    }
    updateCount();
  }
  function updateCount(){counter.textContent=selected.size+' de '+MAX_SLOTS+' opções selecionadas';}
  function fitted(ctx,txt,y,size,maxWidth,weight='700',x=540) {
    let s=size;ctx.font=weight+' '+s+'px system-ui,sans-serif';
    while(s>22&&ctx.measureText(txt).width>maxWidth){s-=2;ctx.font=weight+' '+s+'px system-ui,sans-serif';}
    // Nome pode conter caracteres largos. Nunca extrapolar a margem.
    ctx.fillText(txt,x,y,maxWidth);
  }
  function draw(chosen){
    const story=format.value==='story';canvas.width=1080;canvas.height=story?1920:1350;
    const h=canvas.height,ctx=canvas.getContext('2d');ctx.clearRect(0,0,1080,h);
    const accent=validColor(color.value), rows=groups(chosen);
    ctx.fillStyle='#F8FAFC';ctx.fillRect(0,0,1080,h);
    ctx.fillStyle=accent;ctx.fillRect(0,0,1080,story?24:18);ctx.fillRect(0,h-(story?24:18),1080,story?24:18);
    ctx.textAlign='center';ctx.textBaseline='middle';
    const top=story?180:55;
    if(logo){const ratio=Math.min(160/logo.width,110/logo.height),w=logo.width*ratio,he=logo.height*ratio;ctx.drawImage(logo,540-w/2,top,w,he);}
    ctx.fillStyle='#0F172A';fitted(ctx,brand.value.trim(),top+(logo?158:70),54,900);
    ctx.fillStyle='#0F172A';fitted(ctx,'HORÁRIOS DISPONÍVEIS',top+238,69,950,'900');
    ctx.fillStyle='#475569';fitted(ctx,'Reserve seu atendimento',top+307,37,920,'500');
    const start=top+355, gap=story?140:105;
    const maxCols=story?6:6;
    // Cada dia pode ocupar duas linhas. Até 12 horários globais.
    let y=start, totalLines=rows.reduce((sum,[,times])=>sum+Math.ceil(times.length/maxCols),0);
    const lineH=Math.min(gap,Math.floor((h-(story?380:190)-start)/(totalLines||1)));
    for(const [d,times] of rows) {
      const dt=new Date(d+'T12:00:00').toLocaleDateString('pt-BR',{weekday:'short',day:'2-digit',month:'2-digit'}).toUpperCase();
      for(let i=0;i<times.length;i+=maxCols) {
        const group=times.slice(i,i+maxCols);
        ctx.fillStyle='#E2E8F0';ctx.fillRect(80,y+7,920,Math.max(37,lineH-12));
        ctx.fillStyle='#0F172A';ctx.textAlign='left';fitted(ctx,i===0?dt:'',y+lineH/2,34,245,'800',104);
        ctx.textAlign='left';fitted(ctx,group.join('  •  '),y+lineH/2,33,638,'700',350);
        ctx.textAlign='center';y+=lineH;
      }
    }
    ctx.fillStyle='#0F172A';ctx.fillRect(80,h-(story?300:155),920,90);
    ctx.fillStyle='#FFFFFF';fitted(ctx,publicLink(state.perfil._pub)?'ACESSE MEU LINK DE AGENDAMENTO':'ENVIE UMA MENSAGEM PARA RESERVAR',h-(story?255:110),39,880,'800');
    ctx.fillStyle='#475569';fitted(ctx,'Horários sujeitos à confirmação',h-(story?183:40),30,900,'500');
    canvas.style.display='block';
  }
  async function validated() {
    if(!brand.value.trim())throw Error('Preencha o nome da sua marca.');
    if(!selected.size)throw Error('Selecione ao menos um horário.');
    invalidatePreview();
    const current=await fresh();
    const chosen=current.filter(s=>selected.has(slotKey(s)));
    if(chosen.length!==selected.size){
      slots=current;selected=new Set(chosen.map(slotKey));buildSlots();invalidatePreview();
      throw Error('A agenda mudou. Revise os horários selecionados e tente novamente.');
    }
    draw(chosen);return chosen;
  }
  async function preview(){
    if(busy||!guard())return;setBusy(true);
    try{await validated();status('Prévia pronta! Confira antes de compartilhar.');}catch(e){status(e.message);}
    finally{setBusy(false);}
  }
  function pngBlob(){return new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('Não foi possível gerar o PNG.')),'image/png'));}
  async function download() {
    if(busy||!guard())return;setBusy(true);
    try{
      await validated();const token=epoch,blob=await pngBlob();if(token!==epoch||!guard())return;
      const url=URL.createObjectURL(blob),a=el('a',{href:url,download:'horarios-'+date.value+'-'+format.value+'.png'});document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);status('PNG pronto para baixar.');
    }catch(e){status(e.message);}finally{setBusy(false);}
  }
  async function share(){
    // A atualização da agenda pode consumir a ativação de toque exigida pelo sistema.
    // Disponibilize o PNG no aparelho; o compartilhamento é sempre manual.
    status('Baixe a imagem PNG e compartilhe pelo aplicativo de sua preferência.');
  }
  async function copyText(){
    if(busy||!guard())return;setBusy(true);
    try{
      const chosen=await validated(),link=publicLink(state.perfil._pub);
      const caption='Horários disponíveis! ✨\n'+groups(chosen).map(([d,t])=>d.split('-').reverse().join('/')+': '+t.join(', ')).join('\n')+'\n'+(link?'Agende pelo link: '+link:'Envie uma mensagem para reservar.')+'\nHorários sujeitos à confirmação.';
      try{await navigator.clipboard.writeText(caption);status('Legenda copiada. No Story, adicione o link como figurinha se quiser.');}
      catch(_){if(captionBox)captionBox.remove();const box=captionBox=el('textarea',{rows:'6',readonly:'',style:'width:100%;font-size:16px;margin-top:8px;'});box.value=caption;found.after(box);box.select();status('Selecione e copie a legenda.');}
    }catch(e){status(e.message);}finally{setBusy(false);}
  }
  file.addEventListener('change',readLogo);
  [date,period].forEach(e=>e.addEventListener('change',renderDays));
  [service,buffer].forEach(e=>e.addEventListener('change',clearSlots));
  [brand,color,format].forEach(e=>e.addEventListener('change',invalidatePreview));
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&panel.classList.contains('open'))close();});
  // Fecha e limpa a sessão de arte ao sair da conta, inclusive em troca de conta.
  window.wrArteReset=close;
})();
