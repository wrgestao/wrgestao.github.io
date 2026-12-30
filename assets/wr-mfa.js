/* WR MFA (TOTP). Browser-only, opt-in build flag. No network except Supabase Auth. */
(function(root) {
  'use strict';
  const fail = () => { throw Error('Não foi possível verificar a autenticação em duas etapas. Tente novamente ou saia.'); };
  const get = async p => { const r = await p; if (!r || r.error || !r.data) fail(); return r.data; };
  const bindings = new WeakMap();
  async function owner(auth, expected) {
    const session = (await get(auth.getSession())).session;
    if (!session || !session.user || !session.user.id || (expected && session.user.id !== expected)) fail();
    return session.user.id;
  }
  async function status(auth, expected) {
    const userId = await owner(auth, expected);
    if (!auth.mfa) fail();
    const aal = await get(auth.mfa.getAuthenticatorAssuranceLevel());
    const factors = await get(auth.mfa.listFactors());
    await owner(auth, userId);
    const verified = Array.isArray(factors.all) ? factors.all.filter(f => f.status === 'verified') :
      [...(factors.totp || []), ...(factors.phone || [])].filter(f => f.status === 'verified');
    const totp = verified.filter(f => f.factor_type === 'totp' && typeof f.id === 'string');
    const needs = aal.currentLevel !== 'aal2' && (verified.length > 0 || aal.nextLevel === 'aal2');
    return {userId, needs, aal: aal.currentLevel, totp, verified};
  }
  async function verify(auth, expected, factorId, code) {
    if (typeof code !== 'string' || !/^\d{6}$/.test(code) || typeof factorId !== 'string' || !factorId) fail();
    await owner(auth, expected);
    const challenge = await get(auth.mfa.challenge({factorId}));
    if (typeof challenge.id !== 'string' || !challenge.id) fail();
    await owner(auth, expected);
    await get(auth.mfa.verify({factorId, challengeId: challenge.id, code}));
    const s = await status(auth, expected);
    if (s.aal !== 'aal2') fail();
    return s;
  }
  function node(tag, text) {
    const e = document.createElement(tag);
    if (text !== undefined) e.textContent = text;
    return e;
  }
  function button(text, type = 'button') { const b = node('button', text); b.type = type; return b; }
  function modal(title, prompt) {
    const dlg = node('dialog');
    dlg.setAttribute('aria-label', title);
    Object.assign(dlg.style, {maxWidth:'min(420px,92vw)', width:'100%', maxHeight:'85vh', overflow:'auto', padding:'1.25rem', border:'1px solid currentColor', borderRadius:'14px', background:'Canvas', color:'CanvasText', zIndex:'99999'});
    const h = node('h2', title), note = node('p', prompt), msg = node('p');
    msg.setAttribute('role', 'status'); msg.setAttribute('aria-live', 'polite');
    const form = node('form'); form.style.display='grid'; form.style.gap='.65rem';
    dlg.append(h,note,form,msg); document.body.append(dlg);
    return {dlg,form,msg};
  }
  function invalidate(ctx) { // Never leave OTP, QR or secret in a detached DOM node.
    ctx.form.querySelectorAll('input').forEach(x => x.value = '');
    ctx.form.querySelectorAll('img').forEach(x => x.removeAttribute('src'));
    ctx.form.replaceChildren();
    ctx.msg.textContent = '';
    ctx.dlg.close(); ctx.dlg.remove();
  }
  function challengePrompt(auth, s) {
    if (!s.totp.length) fail();
    return new Promise((resolve,reject) => {
      const ctx=modal('Verificação em duas etapas','Digite o código de seis dígitos do autenticador vinculado à sua conta.');
      const label=node('label','Autenticador'), choose=node('select');
      s.totp.forEach((f,i)=>{const o=node('option',f.friendly_name || ('Autenticador '+(i+1)));o.value=f.id;choose.append(o)});
      label.append(choose);
      const codeLabel=node('label','Código do autenticador'),code=node('input');
      code.type='text';code.inputMode='numeric';code.autocomplete='one-time-code';code.maxLength=6;code.required=true;code.pattern='[0-9]{6}';
      codeLabel.append(code);
      const submit=button('Verificar','submit'),cancel=button('Sair');
      ctx.form.append(label,codeLabel,submit,cancel);
      let busy=false, done=false;
      const finish=(v)=>{if(done)return;done=true;invalidate(ctx);resolve(v)};
      ctx.dlg.addEventListener('cancel',e=>{e.preventDefault();if(!busy)finish(false)});
      cancel.onclick=()=>{if(!busy)finish(false)};
      ctx.form.onsubmit=async e=>{
        e.preventDefault();if(busy||done)return;
        busy=true;submit.disabled=cancel.disabled=true;const v=code.value.trim();code.value='';
        ctx.msg.textContent='Verificando…';
        try { await verify(auth,s.userId,choose.value,v);finish(true); }
        catch { ctx.msg.textContent='Não foi possível validar o código. Confira o autenticador, aguarde o próximo código e tente novamente.';code.focus(); }
        finally {busy=false;if(!done)submit.disabled=cancel.disabled=false;}
      };
      try {ctx.dlg.showModal();code.focus();} catch {invalidate(ctx);reject(Error('Não foi possível abrir a verificação.'));}
    });
  }
  // Single-flight for repeated Auth events. A normal login must wait for this before reading app data.
  async function gate(auth, expected, prompt=challengePrompt) {
    const old = bindings.get(auth);
    if (old && old.expected === expected) return old.promise;
    const promise=(async()=>{
      const s=await status(auth,expected);
      if(!s.needs) return true;
      if(!s.totp.length) fail();
      if(!(await prompt(auth,s)))return false;
      const after=await status(auth,s.userId);
      if(after.aal!=='aal2')fail();
      return true;
    })();
    const token={expected,promise};bindings.set(auth,token);
    try{return await promise;}finally{if(bindings.get(auth)===token)bindings.delete(auth);}
  }
  function enrollmentPrompt(auth,s,verifiedCallback=()=>{}) {
    return new Promise((resolve,reject)=>{
      const ctx=modal('Adicionar autenticador','A verificação de um novo autenticador pode desconectar suas outras sessões. Tenha acesso ao seu e-mail e a um autenticador de reserva. Não compartilhe o QR code, a chave ou o código.');
      const nameLabel=node('label','Nome do autenticador (ex.: Celular ou Reserva)'),name=node('input');name.maxLength=64;name.required=true;name.autocomplete='off';nameLabel.append(name);
      const start=button('Entendi. Gerar QR code','submit'),cancel=button('Cancelar');
      ctx.form.append(nameLabel,start,cancel);
      let busy=false,done=false,factorId=null,phase='ready',code=null,submit=start;
      const finish=v=>{if(done)return;done=true;factorId=null;invalidate(ctx);resolve(v)};
      const abandon=async()=>{
        if(busy||done)return;
        busy=true;submit.disabled=cancel.disabled=true;
        if(factorId)try{
          await owner(auth,s.userId);
          const all=await get(auth.mfa.listFactors());
          // Clean up only a still-unverified factor created in this dialog.
          if(Array.isArray(all.all)&&all.all.some(f=>f.id===factorId&&f.status==='unverified')){
            await owner(auth,s.userId);await get(auth.mfa.unenroll({factorId}));
          }
        }catch { /* uncertain or verified: do not delete; support can audit */ }
        finish(false);
      };
      ctx.dlg.addEventListener('cancel',e=>{e.preventDefault();abandon()});
      cancel.onclick=abandon;
      ctx.form.onsubmit=async e=>{
        e.preventDefault();if(busy||done)return;
        busy=true;submit.disabled=cancel.disabled=true;
        try{
          await owner(auth,s.userId);
          if(phase==='ready'){
            let label=name.value.trim();if(!label){ctx.msg.textContent='Informe o nome do autenticador.';return;}
            const d=await get(auth.mfa.enroll({factorType:'totp',friendlyName:label}));
            if(!d.id||!d.totp||typeof d.totp.secret!=='string')fail();
            factorId=d.id;phase='verify';
            const instructions=node('p','Escaneie com seu aplicativo autenticador. Se estiver no mesmo celular, use a chave para cadastrar manualmente.');
            const qr=node('img');qr.alt='QR code para configurar o autenticador';qr.style.maxWidth='180px';qr.style.width='100%';
            const img=String(d.totp.qr_code||'');if(/^data:image\/(svg\+xml|png);/i.test(img))qr.src=img;else qr.hidden=true;
            const keyLabel=node('label','Chave de configuração (privada)'),key=node('input');key.value=d.totp.secret;key.readOnly=true;key.autocomplete='off';keyLabel.append(key);
            const otpLabel=node('label','Código de seis dígitos'),otp=node('input');
            otp.type='text';otp.inputMode='numeric';otp.autocomplete='one-time-code';otp.required=true;otp.pattern='[0-9]{6}';otp.maxLength=6;otpLabel.append(otp);code=otp;
            submit=button('Confirmar ativação','submit');ctx.form.replaceChildren(instructions,qr,keyLabel,otpLabel,submit,cancel);ctx.msg.textContent='';code.focus();
          }else{
            const v=code.value.trim();code.value='';
            await verify(auth,s.userId,factorId,v);
            finish(true);verifiedCallback();
          }
        }catch{
          ctx.msg.textContent=phase==='ready'?'Falha ao criar autenticador. Tente novamente.':'Não foi possível confirmar a ativação. Tente um código novo ou cancele e entre novamente para conferir o fator.';
        }finally{busy=false;if(!done)submit.disabled=cancel.disabled=false;}
      };
      // Cancellation checks the server and never intentionally removes a verified factor.
      try {ctx.dlg.showModal();name.focus();} catch {invalidate(ctx);reject(Error('Não foi possível abrir a configuração.'));}
    });
  }
  async function enroll(auth, expected, prompt=enrollmentPrompt) {
    const s=await status(auth,expected);
    if(s.needs && !(await gate(auth,expected)))return false;
    const fresh=await status(auth,expected);
    if(fresh.needs)fail();
    return prompt(auth,fresh);
  }
  root.WRMFA={status,verify,gate,enroll};
})(typeof window!=='undefined'?window:globalThis);
