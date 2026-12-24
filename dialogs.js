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
