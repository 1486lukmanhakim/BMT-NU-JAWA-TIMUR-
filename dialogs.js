const styles = `
.dialog-overlay{position:fixed;inset:0;z-index:12000;display:grid;place-items:center;padding:18px;background:rgba(10,25,17,.62);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);opacity:0;transition:opacity .18s ease}
.dialog-card{width:min(440px,100%);max-height:min(88dvh,700px);overflow:auto;background:#fff;border:1px solid #e1ebe4;border-radius:21px;box-shadow:0 25px 80px rgba(0,0,0,.3);color:#20372b;transform:translateY(12px) scale(.985);transition:transform .2s ease;font-family:Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif}
.dialog-head{display:flex;align-items:center;gap:12px;padding:20px 21px 16px;background:linear-gradient(125deg,#104b34,#20865b);color:#fff}
.dialog-icon{width:42px;height:42px;display:grid;place-items:center;flex:none;border-radius:13px;background:rgba(255,255,255,.15);font-size:21px;font-weight:800}
.dialog-title{font-size:17px;font-weight:800;line-height:1.25;margin:0;color:#fff}
.dialog-body{padding:19px 21px 8px;font-size:13px;line-height:1.65;color:#52645a;white-space:pre-wrap;overflow-wrap:anywhere}
.dialog-input{display:block;box-sizing:border-box;width:100%;margin-top:13px;padding:12px 13px;border:1px solid #d7e5da;border-radius:11px;background:#fbfdfb;color:#20372b;font:14px inherit;outline:none}
.dialog-input:focus{border-color:#299667;box-shadow:0 0 0 3px #29966720}
.dialog-actions{display:flex;gap:10px;padding:15px 21px 20px}
.dialog-btn{flex:1;min-height:45px;border:1px solid #dce7df;border-radius:12px;background:#f5f8f5;color:#52665a;font-size:13px;font-weight:800;cursor:pointer}
.dialog-btn.primary{border:0;background:linear-gradient(110deg,#176b48,#20885b);color:#fff;box-shadow:0 5px 13px rgba(23,107,72,.2)}
.dialog-btn:focus-visible{outline:3px solid #63b78a;outline-offset:2px}
@media(max-width:480px){.dialog-card{border-radius:18px}.dialog-head{padding:18px}.dialog-body{padding:17px 18px 7px}.dialog-actions{padding:13px 18px 18px}}
`;
let styleNode,dialogQueue=Promise.resolve();
function ensureStyles(){if(styleNode?.isConnected)return;styleNode=document.createElement('style');styleNode.textContent=styles;document.head.appendChild(styleNode)}
function renderDialog({title='Pemberitahuan',message='',kind='info',input=null,confirm=false,okText='Mengerti',cancelText='Batal'}={}){
 ensureStyles();
 return new Promise(resolve=>{
  const overlay=document.createElement('div');overlay.className='dialog-overlay';
  const card=document.createElement('section');card.className='dialog-card';card.setAttribute('role','dialog');card.setAttribute('aria-modal','true');card.setAttribute('aria-labelledby','appDialogTitle');
  const head=document.createElement('header');head.className='dialog-head';
  const icon=document.createElement('div');icon.className='dialog-icon';icon.textContent=kind==='error'?'!':kind==='success'?'✓':kind==='warning'?'⚠':'i';
  const heading=document.createElement('h2');heading.className='dialog-title';heading.id='appDialogTitle';heading.textContent=title;head.append(icon,heading);
  const body=document.createElement('div');body.className='dialog-body';body.textContent=String(message??'');
  let field=null;if(input){field=document.createElement('input');field.className='dialog-input';field.type=input.type||'text';field.value=input.value??'';field.placeholder=input.placeholder||'';field.setAttribute('aria-label',input.label||title);body.append(field)}
  const actions=document.createElement('footer');actions.className='dialog-actions';
  let cancel=null;if(confirm||input){cancel=document.createElement('button');cancel.type='button';cancel.className='dialog-btn';cancel.textContent=cancelText;actions.append(cancel)}
  const accept=document.createElement('button');accept.type='button';accept.className='dialog-btn primary';accept.textContent=okText;actions.append(accept);
  card.append(head,body,actions);overlay.append(card);document.body.append(overlay);
  requestAnimationFrame(()=>{overlay.style.opacity='1';card.style.transform='translateY(0) scale(1)'});
  let settled=false;const finish=value=>{if(settled)return;settled=true;overlay.style.opacity='0';card.style.transform='translateY(8px) scale(.99)';setTimeout(()=>{overlay.remove();document.removeEventListener('keydown',onKey);resolve(value)},160)};
  const onKey=e=>{if(e.key==='Escape'){e.preventDefault();finish(input?null:false)}else if(e.key==='Enter'&&input&&document.activeElement===field){e.preventDefault();finish(field.value)}};
  accept.onclick=()=>finish(input?field.value:true);if(cancel)cancel.onclick=()=>finish(input?null:false);
  overlay.onclick=e=>{if(e.target===overlay)finish(input?null:false)};
  document.addEventListener('keydown',onKey);(field||accept).focus();
 });
}
function dialog(options={}){const next=dialogQueue.then(()=>renderDialog(options));dialogQueue=next.then(()=>undefined,()=>undefined);return next}
export function showAlert(message,options={}){return dialog({title:options.title||'Pemberitahuan',message,kind:options.kind||'info',okText:options.okText||'Mengerti'})}
export function showConfirm(message,options={}){return dialog({title:options.title||'Konfirmasi',message,kind:options.kind||'warning',confirm:true,okText:options.okText||'Ya, Lanjutkan',cancelText:options.cancelText||'Batal'})}
export function showPrompt(message,value='',options={}){return dialog({title:options.title||'Masukkan Data',message,kind:'info',input:{value,placeholder:options.placeholder||'',label:options.label||'Nilai',type:options.type||'text'},okText:options.okText||'Simpan',cancelText:'Batal'})}

function whatsappMarkup(value){
 const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 return escape(value).replace(/\*([^*\n]+)\*/g,'<strong>$1</strong>').replace(/_([^_\n]+)_/g,'<em>$1</em>').replace(/~([^~\n]+)~/g,'<del>$1</del>').replace(/\x60([^\x60\n]+)\x60/g,'<code>$1</code>').replace(/\n/g,'<br>');
}
export function showWhatsAppPreview({name='Anggota',phone='',message='',sendable=false,status='preview',title='Pratinjau WhatsApp',loadMessage=null}={}){
 return new Promise(resolve=>{
  const overlay=document.createElement('div');overlay.style.cssText='position:fixed;inset:0;z-index:13000;display:grid;place-items:center;padding:12px;background:rgba(0,0,0,.58);opacity:0;transition:opacity .12s ease;box-sizing:border-box';
  const card=document.createElement('section');card.setAttribute('role','dialog');card.setAttribute('aria-modal','true');card.setAttribute('aria-label',title);card.style.cssText='width:min(430px,100%);height:min(760px,calc(100dvh - 24px));max-height:calc(100dvh - 24px);display:flex;flex-direction:column;overflow:hidden;border-radius:18px;background:#efeae2;box-shadow:0 24px 80px rgba(0,0,0,.35);font-family:Arial,Helvetica,sans-serif;color:#111b21;transform:translateY(5px);transition:transform .12s ease';
  const header=document.createElement('header');header.style.cssText='height:62px;flex:none;display:flex;align-items:center;gap:11px;padding:0 14px;background:#075e54;color:#fff';
  const avatar=document.createElement('div');avatar.textContent=String(name||'A').trim().split(/\s+/).slice(0,2).map(s=>s[0]||'').join('').toUpperCase()||'A';avatar.style.cssText='width:40px;height:40px;flex:none;border-radius:50%;display:grid;place-items:center;background:#d7eee8;color:#075e54;font-size:14px;font-weight:700';
  const identity=document.createElement('div');identity.style.cssText='min-width:0;flex:1';const recipient=document.createElement('div');recipient.textContent=name||'Anggota';recipient.style.cssText='font-size:15px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#fff';const sub=document.createElement('div');sub.textContent=phone||'Pratinjau pesan';sub.style.cssText='font-size:12px;color:#d1e8e4;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis';identity.append(recipient,sub);
  const close=document.createElement('button');close.type='button';close.textContent='×';close.setAttribute('aria-label','Tutup');close.style.cssText='width:38px;height:38px;border:0;background:transparent;color:#fff;font-size:29px;line-height:1;cursor:pointer';header.append(avatar,identity,close);
  const chat=document.createElement('div');chat.style.cssText='flex:1 1 auto;min-height:0;max-height:100%;overflow-y:auto;overflow-x:hidden;padding:22px 13px 18px;background:#efeae2;overscroll-behavior:contain;touch-action:pan-y; -webkit-overflow-scrolling:touch;scrollbar-gutter:stable;contain:layout paint;';const date=document.createElement('div');date.textContent='PESAN';date.style.cssText='width:max-content;margin:0 auto 14px;padding:6px 10px;border-radius:7px;background:#fff;color:#54656d;font-size:10px;font-weight:700;letter-spacing:.5px;box-shadow:0 1px 1px #0001';
  const bubble=document.createElement('div');bubble.style.cssText='position:relative;width:fit-content;max-width:94%;margin:0 auto 0 0;padding:9px 10px 7px;border-radius:0 9px 9px 9px;background:#fff;color:#111b21;box-shadow:0 1px 1px rgba(0,0,0,.12);font-size:14px;line-height:1.48;overflow-wrap:anywhere';const content=document.createElement('div');content.textContent=loadMessage?'Memuat pratinjau pesan…': '';if(!loadMessage)content.innerHTML=whatsappMarkup(message);content.style.cssText='white-space:normal;overflow-wrap:anywhere';const meta=document.createElement('div');
  const statusKey=String(status||'pending').toLowerCase();
  const statusMap={
   preview:{label:'Pratinjau',ticks:'',color:'#86969d'},
   dibaca:{label:'Dibaca',ticks:'✓✓',color:'#53bdeb'},
   sampai:{label:'Diterima',ticks:'✓✓',color:'#86969d'},
   terkirim:{label:'Terkirim',ticks:'✓',color:'#86969d'},
   pending:{label:'Menunggu',ticks:'',color:'#86969d'},
   queued:{label:'Menunggu',ticks:'',color:'#86969d'},
   gagal:{label:'Gagal',ticks:'',color:'#c43d3d'}
  };
  const delivery=statusMap[statusKey]||{label:'Pratinjau',ticks:'',color:'#86969d'};
  meta.textContent=(delivery.ticks?delivery.ticks+'  ':'')+delivery.label;
  meta.style.cssText='text-align:right;margin-top:4px;color:'+delivery.color+';font-size:10px;line-height:1';
  bubble.append(content,meta);chat.append(date,bubble);
  const footer=document.createElement('footer');footer.style.cssText='flex:none;display:flex;gap:9px;padding:12px;background:#f0f2f5;border-top:1px solid rgba(0,0,0,.05)';const closeBtn=document.createElement('button');closeBtn.type='button';closeBtn.textContent=sendable?'Batal':'Tutup';closeBtn.style.cssText='flex:1;min-height:44px;border:1px solid #d4dadd;border-radius:9px;background:#fff;color:#35434a;font-size:14px;font-weight:600;cursor:pointer';footer.append(closeBtn);
  let sendBtn=null;if(sendable){sendBtn=document.createElement('button');sendBtn.type='button';sendBtn.textContent='Kirimkan';sendBtn.style.cssText='flex:1;min-height:44px;border:0;border-radius:9px;background:#00a884;color:#fff;font-size:14px;font-weight:700;cursor:pointer';sendBtn.disabled=!!loadMessage;sendBtn.style.opacity=loadMessage?'.55':'1';footer.append(sendBtn)}
  card.append(header,chat,footer);overlay.append(card);document.body.append(overlay);requestAnimationFrame(()=>{overlay.style.opacity='1';card.style.transform='translateY(0) scale(1)'});
  let settled=false;const finish=value=>{if(settled)return;settled=true;overlay.style.opacity='0';card.style.transform='translateY(8px) scale(.99)';setTimeout(()=>{overlay.remove();document.removeEventListener('keydown',onKey);resolve(value)},160)};const onKey=e=>{if(e.key==='Escape'){e.preventDefault();finish(false)}};close.onclick=closeBtn.onclick=()=>finish(false);if(sendBtn)sendBtn.onclick=()=>finish(true);overlay.onclick=e=>{if(e.target===overlay)finish(false)};document.addEventListener('keydown',onKey);(sendBtn||closeBtn).focus();
  if(loadMessage){Promise.resolve().then(()=>loadMessage()).then(result=>{if(settled)return;const loaded=result||{};content.innerHTML=whatsappMarkup(loaded.message||'');recipient.textContent=loaded.name||name||'Anggota';sub.textContent=loaded.phone||phone||'Pratinjau pesan';if(sendBtn){sendBtn.disabled=false;sendBtn.style.opacity='1'}meta.textContent='Pratinjau';meta.style.color='#86969d'}).catch(error=>{if(settled)return;content.textContent='Pratinjau gagal dimuat: '+(error?.message||String(error));meta.textContent='Gagal memuat';meta.style.color='#c43d3d';if(sendBtn){sendBtn.disabled=true;sendBtn.style.opacity='.55'}})}
 });
}
