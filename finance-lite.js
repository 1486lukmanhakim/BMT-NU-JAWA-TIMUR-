import { showAlert } from './dialogs.js';
import { renderBranchSettings } from './finance.js';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const dateId = v => v ? new Date(String(v).slice(0,10)+'T00:00:00').toLocaleDateString('id-ID',{day:'2-digit',month:'long',year:'numeric'}) : '—';
const dayNumber=v=>{const s=String(v??'').slice(0,10),m=s.match(/^\d{4}-\d{2}-(\d{2})$/);if(m)return Number(m[1]);const d=new Date(v);return Number.isNaN(d.getTime())?99:d.getDate()};
const sortByDay=(rows,getDate)=>[...(rows||[])].sort((a,b)=>dayNumber(getDate(a))-dayNumber(getDate(b)));
const today = () => { const d=new Date(); return new Date(d-d.getTimezoneOffset()*60000).toISOString().slice(0,10); };

// Cache kuota hanya berlaku selama sesi halaman. Pemeriksaan otomatis cukup sekali
// saat dashboard pertama kali dibuka; pembukaan menu lain tidak memanggil Fonnte.
const fonnteQuotaCache = new Map();
let startupQuotaCheckStarted = false;

async function buildReminderPreview(db,branchId,userId,row){
 const data=row?.data||{},product=data._produk||'lainnya',kategori=row.kategori||'jatuh_tempo';
 let template='';
 const {data:cfg,error}=await db.from('pengingat_excel_konfigurasi').select('konfigurasi').eq('cabang_id',branchId).eq('owner_id',userId).eq('produk',product).eq('jenis',kategori).maybeSingle();
 if(error)throw error;template=cfg?.konfigurasi?.template||'';
 if(!String(template).trim()&&(product==='personal'||product==='lainnya')){
  const {data:legacy,error:legacyError}=await db.from('pengingat_template_pesan').select('template').eq('cabang_id',branchId).eq('owner_id',userId).eq('kategori',kategori).maybeSingle();
  if(legacyError)throw legacyError;template=legacy?.template||'';
 }
 if(!String(template).trim())throw new Error('Format pesan WhatsApp untuk kelompok ini belum diisi.');
 const date=String(data.tanggal_jatuh_tempo||'').slice(0,10);
 const validDate=/^\d{4}-\d{2}-\d{2}$/.test(date)?new Date(date+'T00:00:00Z'):null;
 const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
 const part=k=>Number(parts.find(x=>x.type===k)?.value||0);
 const ty=part('year'),tm=part('month'),td=part('day');
 const [dy,dm,dd]=date.split('-').map(Number);
 const monthsOverdue=validDate?Math.max(0,(ty-dy)*12+(tm-dm)-(td<dd?1:0)):0;
 const monthText=monthsOverdue<=0?'Kurang dari 1 bulan':monthsOverdue+' bulan';
 const dateText=validDate?String(dd).padStart(2,'0')+'/'+String(dm).padStart(2,'0')+'/'+dy:'';
 const replacements={
  '{nama}':data.nama??'','{no_rekening}':data.no_rekening??'','{alamat}':data.alamat??'',
  '{jenis_barang}':data.jenis_barang??'','{tanggal_transaksi}':data.tanggal_transaksi??'',
  '{tanggal_jatuh_tempo}':kategori==='tunggakan'?'':dateText,
  '{sejumlah}':data.sejumlah??data.jumlah_tunggakan??'','{jumlah_tunggakan}':data.jumlah_tunggakan??'',
  '{jumlah_angsuran}':data.jumlah_angsuran??'','{pokok}':data.pokok??'','{jasa}':data.jasa??'',
  '{angsuran_tertunggak}':kategori==='tunggakan'?monthText:(data.angsuran_tertunggak??''),
  '{bulan_tunggakan}':kategori==='tunggakan'?monthText:(data.angsuran_tertunggak??''),
  '{tanggal_janji}':''
 };
 let message=String(template);
 for(const [token,value] of Object.entries(replacements))message=message.split(token).join(String(value??''));
 if(!message.trim())throw new Error('Isi pesan WhatsApp kosong. Lengkapi format pesan sebelum mengirim pengingat.');
 let phone=String(data.nomor_hp||'').replace(/\\D/g,'');
 if(phone.startsWith('00'))phone=phone.slice(2);
 if(phone.startsWith('0'))phone='62'+phone.slice(1);
 else if(!phone.startsWith('62'))phone='62'+phone;
 if(!/^62[0-9]{8,13}$/.test(phone))throw new Error('Nomor WhatsApp anggota kosong atau tidak valid. Periksa nomor anggota sebelum mengirim pengingat.');
 return {message,phone,name:String(data.nama||'Anggota')};
}
function showReminderPreview({name,phone,message}){
 return new Promise(resolve=>{
  const initials=String(name||'A').trim().split(/\s+/).slice(0,2).map(x=>x[0]||'').join('').toUpperCase();
  const overlay=document.createElement('div');
  overlay.className='reminder-preview-overlay';
  overlay.setAttribute('role','presentation');
  overlay.style.cssText='position:fixed;inset:0;z-index:11050;display:grid;place-items:center;padding:18px;background:rgba(9,25,17,.66);backdrop-filter:blur(7px);-webkit-backdrop-filter:blur(7px);box-sizing:border-box;opacity:0;transition:opacity .2s ease';
  const card=document.createElement('section');
  card.className='reminder-preview-card';
  card.setAttribute('role','dialog');card.setAttribute('aria-modal','true');card.setAttribute('aria-labelledby','reminderPreviewTitle');
  card.style.cssText='width:min(490px,100%);max-height:min(88dvh,790px);display:flex;flex-direction:column;overflow:hidden;background:#fff;border:1px solid rgba(222,235,225,.9);border-radius:23px;box-shadow:0 28px 90px rgba(0,0,0,.28);color:#20372b;box-sizing:border-box;transform:translateY(14px) scale(.985);transition:transform .22s ease';
  const header=document.createElement('div');
  header.style.cssText='position:relative;flex:none;padding:22px 22px 20px;background:linear-gradient(125deg,#104b34 0%,#16704b 58%,#239064 100%);color:#fff';
  const top=document.createElement('div');top.style.cssText='display:flex;align-items:center;gap:12px';
  const icon=document.createElement('div');icon.innerHTML='<svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8A8.5 8.5 0 0 1 8.7 3.9a8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8z"/></svg>';icon.style.cssText='width:44px;height:44px;display:grid;place-items:center;border-radius:14px;background:rgba(255,255,255,.15);border:1px solid rgba(255,255,255,.2);flex:none';
  const heading=document.createElement('div');heading.style.cssText='min-width:0;flex:1';
  const eyebrow=document.createElement('div');eyebrow.textContent='PESAN WHATSAPP';eyebrow.style.cssText='font-size:10px;letter-spacing:1.6px;font-weight:800;color:#c5ead5;margin-bottom:4px';
  const title=document.createElement('h3');title.id='reminderPreviewTitle';title.textContent='Pratinjau Pesan';title.style.cssText='font-size:20px;line-height:1.2;font-weight:800;letter-spacing:-.35px;color:#fff;margin:0';
  const close=document.createElement('button');close.type='button';close.setAttribute('aria-label','Tutup pratinjau');close.textContent='×';close.style.cssText='width:36px;height:36px;display:grid;place-items:center;border:1px solid rgba(255,255,255,.22);border-radius:11px;background:rgba(255,255,255,.12);color:#fff;font-size:25px;line-height:1;cursor:pointer;flex:none';
  heading.append(eyebrow,title);top.append(icon,heading,close);
  const sub=document.createElement('p');sub.textContent='Periksa kembali sebelum pesan dikirim ke anggota.';sub.style.cssText='font-size:12px;line-height:1.5;color:rgba(255,255,255,.78);margin:13px 0 0 56px';
  header.append(top,sub);
  const content=document.createElement('div');content.style.cssText='padding:20px 22px 8px;overflow:auto;overscroll-behavior:contain';
  const recipientLabel=document.createElement('div');recipientLabel.textContent='PENERIMA';recipientLabel.style.cssText='font-size:10px;font-weight:800;letter-spacing:1.2px;color:#819087;margin:0 0 9px';
  const recipient=document.createElement('div');recipient.style.cssText='display:flex;align-items:center;gap:12px;padding:12px 13px;background:#f5f9f6;border:1px solid #e7efe9;border-radius:15px;margin-bottom:19px';
  const avatar=document.createElement('div');avatar.textContent=initials||'A';avatar.style.cssText='width:42px;height:42px;display:grid;place-items:center;flex:none;border-radius:14px;background:linear-gradient(145deg,#dff2e5,#c6e8d2);color:#17613f;font-size:14px;font-weight:800';
  const identity=document.createElement('div');identity.style.cssText='min-width:0;flex:1';
  const recipientName=document.createElement('div');recipientName.textContent=name||'Anggota';recipientName.style.cssText='font-size:14px;font-weight:800;color:#234331;overflow-wrap:anywhere';
  const recipientPhone=document.createElement('div');recipientPhone.textContent=phone||'Nomor WhatsApp tidak tersedia';recipientPhone.style.cssText='font-size:12px;color:#7b8b80;margin-top:3px;overflow-wrap:anywhere';
  const wa=document.createElement('span');wa.textContent='WA';wa.style.cssText='font-size:10px;font-weight:900;letter-spacing:.5px;color:#16804e;background:#e4f5e9;border-radius:8px;padding:6px 8px';
  identity.append(recipientName,recipientPhone);recipient.append(avatar,identity,wa);
  const messageHead=document.createElement('div');messageHead.style.cssText='display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:9px';
  const messageLabel=document.createElement('div');messageLabel.textContent='ISI PESAN';messageLabel.style.cssText='font-size:10px;font-weight:800;letter-spacing:1.2px;color:#819087';
  const previewTag=document.createElement('span');previewTag.textContent='Pratinjau';previewTag.style.cssText='font-size:10px;font-weight:700;color:#397452;background:#edf7ef;padding:5px 9px;border-radius:20px';
  messageHead.append(messageLabel,previewTag);
  const bubbleWrap=document.createElement('div');bubbleWrap.style.cssText='padding:13px;background:#eef7f0;border:1px solid #dfede2;border-radius:5px 16px 16px 16px;position:relative';
  const bubble=document.createElement('div');bubble.textContent=message;bubble.style.cssText='white-space:pre-wrap;overflow-wrap:anywhere;font-size:13px;line-height:1.72;color:#2d4937';
  bubbleWrap.append(bubble);
  const hint=document.createElement('div');hint.style.cssText='display:flex;align-items:flex-start;gap:8px;padding:12px 1px 15px;color:#87948b;font-size:11px;line-height:1.5';
  const hintIcon=document.createElement('span');hintIcon.textContent='ⓘ';hintIcon.style.cssText='font-size:14px;color:#399064;line-height:1.2';
  const hintText=document.createElement('span');hintText.textContent='Pesan belum dikirim. Pengiriman hanya dilakukan setelah Anda menekan tombol Kirimkan.';
  hint.append(hintIcon,hintText);
  content.append(recipientLabel,recipient,messageHead,bubbleWrap,hint);
  const footer=document.createElement('div');footer.style.cssText='flex:none;display:flex;gap:10px;padding:15px 22px 20px;border-top:1px solid #edf1ee;background:#fff';
  const cancel=document.createElement('button');cancel.type='button';cancel.textContent='Batal';cancel.style.cssText='flex:1;min-height:48px;border:1px solid #dce7df;border-radius:13px;background:#fff;color:#52665a;font-size:13px;font-weight:800;cursor:pointer;transition:background .15s ease';
  const send=document.createElement('button');send.type='button';send.innerHTML='<span style="display:inline-flex;align-items:center;justify-content:center;gap:9px"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/></svg>Kirimkan</span>';send.style.cssText='flex:1.25;min-height:48px;border:0;border-radius:13px;background:linear-gradient(110deg,#176b48,#20885b);color:#fff;font-size:13px;font-weight:800;cursor:pointer;box-shadow:0 5px 13px rgba(23,107,72,.2);transition:filter .15s ease,transform .15s ease';
  actionsAppend();
  function actionsAppend(){footer.append(cancel,send)}
  card.append(header,content,footer);overlay.append(card);document.body.append(overlay);
  requestAnimationFrame(()=>{overlay.style.opacity='1';card.style.transform='translateY(0) scale(1)'});
  const finish=value=>{overlay.style.opacity='0';card.style.transform='translateY(8px) scale(.99)';setTimeout(()=>{overlay.remove();document.removeEventListener('keydown',onKey);resolve(value)},180)};
  const onKey=e=>{if(e.key==='Escape')finish(false)};
  cancel.onclick=()=>finish(false);close.onclick=()=>finish(false);send.onclick=()=>finish(true);
  overlay.onclick=e=>{if(e.target===overlay)finish(false)};
  document.addEventListener('keydown',onKey);send.focus();
 });
}

const cardStyle = `<style>
.reminder-home{display:grid;gap:16px}.reminder-home-card{background:#fff;border:1px solid #e2ebe4;border-radius:16px;padding:18px;box-shadow:0 8px 24px #173b2810}.reminder-home-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}.reminder-home-stat{background:#f4faf6;border:1px solid #e0ece3;border-radius:12px;padding:14px}.reminder-home-stat small{display:block;color:#718178;font-weight:700}.reminder-home-stat strong{display:block;color:#14573b;font-size:26px;margin-top:5px}.reminder-home-muted{font-size:13px;color:#718178;line-height:1.5}.reminder-home-table{width:100%;border-collapse:collapse;min-width:760px}.reminder-home-table th,.reminder-home-table td{padding:10px;border-bottom:1px solid #e7eee8;text-align:left;font-size:13px}.reminder-home-table th{background:#f3f8f4;color:#496452}.reminder-home-scroll{overflow:auto}.excel-tabs{display:flex;gap:22px;flex-wrap:wrap;margin:14px 0 18px;border-bottom:1px solid #dfe8e1}.excel-tabs button{background:transparent;color:#5d6b62;border-radius:0;padding:12px 5px;border-bottom:3px solid transparent}.excel-tabs button.active{background:transparent;color:#16845a;border-bottom-color:#27a16c}.excel-tabs button:disabled{opacity:.45;cursor:not-allowed}.excel-page-nav{display:flex;flex-direction:column;gap:6px;width:100%;max-width:190px;padding:10px;margin:12px 0;background:#f0f8f2;border:1px solid #dcebe0;border-radius:13px}.excel-page-nav button{background:transparent!important;color:#315b43!important;text-align:left;border-radius:9px;padding:12px 13px}.excel-page-nav button.active{background:#d5efdf!important;color:#104b32!important;box-shadow:inset 3px 0 #229b78}.excel-page-nav .eyebrow{padding:4px 8px}.excel-note{padding:12px;border-radius:10px;background:#eef7f0;color:#24583b;margin:12px 0;line-height:1.5}.excel-config-field{display:block;font-size:12px;font-weight:700;color:#42574a;margin:5px 0 10px}.excel-config-field input{display:block;width:100%;box-sizing:border-box;padding:10px;border:1px solid #dce6de;border-radius:9px;margin-top:5px;background:#fbfdfb;font:14px Arial}.excel-note.error{background:#fff0ed;color:#913d2f}.excel-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}.excel-field{display:block;font-weight:bold;font-size:12px;color:#42574a;margin:12px 0}.excel-field select,.excel-field textarea,.excel-field input{display:block;width:100%;padding:11px;border:1px solid #dce6de;border-radius:9px;margin-top:6px;background:#fbfdfb;font:14px Arial}.excel-table{width:100%;border-collapse:collapse;min-width:850px}.excel-table th,.excel-table td{padding:9px;border-bottom:1px solid #e7eee8;text-align:left;font-size:12px;white-space:nowrap}.excel-table th{background:#f3f8f4;color:#496452}.excel-actions{display:flex;gap:8px;flex-wrap:wrap;margin:12px 0}.excel-actions button{min-height:42px}.excel-delete-tools{display:flex;gap:8px;flex-wrap:wrap;margin:12px 0}.excel-delete-tools button{min-height:40px}.excel-row-check{width:38px;text-align:center!important}.excel-row-check input{width:18px;height:18px;vertical-align:middle}.excel-delete-confirm{padding:12px;border:1px solid #f0d2ce;border-radius:10px;background:#fff7f5;color:#873b32;margin:10px 0}.excel-preview{max-height:360px;overflow:auto}.excel-muted{color:#718178;font-size:13px;line-height:1.5}@media(max-width:650px){.reminder-home-grid,.excel-grid{grid-template-columns:1fr}.reminder-home-card{padding:14px}.excel-actions{flex-direction:column}.excel-actions button{width:100%}}
/* Polesan visual responsif */
.reminder-home{font-family:Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;color:#20372b;gap:14px}
.reminder-home-card{border:1px solid #e2ece5;border-radius:18px;padding:18px;background:linear-gradient(155deg,#fff 0%,#fbfefc 100%);box-shadow:0 7px 24px rgba(26,74,48,.07);min-width:0}
.reminder-home-card h2{font-size:clamp(21px,2vw,27px);letter-spacing:-.65px;color:#174b34;margin:5px 0 7px}
.reminder-home-card h3{font-size:17px;letter-spacing:-.25px;color:#214b36;margin:4px 0 8px}
.reminder-home .eyebrow{display:inline-flex;align-items:center;gap:7px;font-size:10px;letter-spacing:1.35px;font-weight:800;color:#26815a;background:#eaf6ee;border:1px solid #d8ecdf;border-radius:30px;padding:6px 10px}
.reminder-home-muted,.excel-muted{color:#718176;line-height:1.55}
.reminder-home-card:first-child{background:radial-gradient(ellipse at 100% 0%,rgba(184,226,196,.38),transparent 48%),linear-gradient(145deg,#fff 0%,#f6fbf7 100%);border-color:#dcebe0}
#excelBranch{border:1px solid #d7e5da;border-radius:11px;background:#fff;color:#294a36;padding:11px 12px;font-size:14px;outline:none;box-shadow:0 2px 5px rgba(30,75,49,.04)}
.excel-tabs{gap:7px;margin:12px 0 13px;border:0;background:#edf5ef;padding:5px;border-radius:13px}
.excel-tabs button{flex:1;border:0!important;border-radius:9px!important;padding:10px 14px!important;font-weight:750;color:#65786a!important;transition:background .18s,box-shadow .18s}
.excel-tabs button.active{background:#fff!important;color:#17623f!important;box-shadow:0 2px 8px rgba(32,83,52,.12)!important}
.excel-actions{gap:9px;margin:10px 0}
.excel-actions button,.excel-delete-tools button{border-radius:10px!important;font-weight:700;letter-spacing:.05px;transition:transform .15s,box-shadow .15s}
.excel-actions button:not(.secondary),#excelDeleteSelected,#excelConfirmDelete{background:linear-gradient(135deg,#168454,#0f6843)!important;box-shadow:0 4px 10px rgba(20,121,77,.17)}
.excel-actions button.secondary,.excel-delete-tools button.secondary{background:#f3f8f4!important;border:1px solid #dce9df!important;color:#315c42!important}
.excel-actions button:hover,.excel-delete-tools button:hover{transform:translateY(-1px);box-shadow:0 5px 12px rgba(30,75,49,.12)}
#excelUpload{padding:11px 18px!important}#excelHelp{margin:4px 0 0}#excelStatus{border-radius:12px}
.excel-delete-tools{padding:9px;background:#f5f9f6;border:1px solid #e6eee8;border-radius:13px;margin:8px 0 12px}
.excel-delete-tools button{padding:9px 13px!important}
  .excel-data-toolbar{display:flex;align-items:flex-end;gap:12px;flex-wrap:wrap;margin:10px 0}.excel-data-toolbar .excel-delete-tools{margin:0;flex:0 0 auto}.excel-inline-filters{display:grid;grid-template-columns:minmax(0,1.4fr) repeat(2,minmax(0,1fr));align-items:end;gap:10px;flex:1 1 100%;min-width:0}.excel-inline-filters label{display:flex;flex-direction:column;gap:5px;min-width:0;width:100%;font-size:11px;font-weight:700;color:#52665a;line-height:1.3}.excel-filter-input{display:block;box-sizing:border-box;width:100%;min-width:0;max-width:100%;min-height:42px;padding:9px 10px;border:1px solid #dce6de;border-radius:9px;background:#fbfdfb;font:13px Arial;color:#173629}.excel-inline-filters input[type=search]{flex:initial}@media(max-width:650px){.excel-data-toolbar{align-items:stretch}.excel-data-toolbar .excel-delete-tools{width:100%}.excel-inline-filters{grid-template-columns:minmax(0,1fr);gap:9px}.excel-inline-filters label{min-width:0}}
.excel-delete-confirm{border-radius:13px;box-shadow:0 5px 16px rgba(128,56,44,.07)}
.excel-table{border-collapse:separate;border-spacing:0;min-width:780px}
.excel-table th{position:sticky;top:0;z-index:1;background:#edf6ef;color:#315d42;font-size:11px;text-transform:uppercase;letter-spacing:.45px}
.excel-table td{background:#fff;color:#34483a;font-size:12px}
.excel-table tbody tr:nth-child(even) td{background:#f9fcfa}
.excel-table tbody tr:hover td{background:#eff8f1}
.excel-table th,.excel-table td{padding:11px 12px;border-bottom:1px solid #e9f0eb}
.excel-preview,.reminder-home-scroll{border:1px solid #e5eee7;border-radius:12px}
.excel-preview{background:#fff}
.excel-config-field input,.excel-field select,.excel-field textarea,.excel-field input{border-color:#dbe8de;border-radius:10px;background:#fff}
.excel-note{border:1px solid #dceee1;border-radius:12px}.excel-note.error{border-color:#f4d9d3}

/* Konfigurasi dan format pesan tampil sebagai modal, bukan panel di alur halaman */
#excelConfigCard:not([hidden]),#excelTemplateCard:not([hidden]){
 display:block!important;position:fixed!important;z-index:10050!important;
 top:50%!important;left:50%!important;right:auto!important;bottom:auto!important;
 transform:translate(-50%,-50%)!important;
 width:min(820px,calc(100vw - 36px))!important;
 max-width:calc(100vw - 36px)!important;
 max-height:calc(100dvh - 36px)!important;
 overflow:auto!important;overscroll-behavior:contain;
 background:#fff!important;border:1px solid #dce9df!important;
 border-radius:18px!important;padding:22px!important;
 box-shadow:0 0 0 100vmax rgba(13,31,21,.58),0 22px 70px rgba(0,0,0,.28)!important;
}
#excelConfigCard:not([hidden]) h3,#excelTemplateCard:not([hidden]) h3{margin-top:8px}
#excelConfigCard:not([hidden]),#excelTemplateCard:not([hidden]){position:fixed!important}
#excelConfigCard .excel-modal-close,#excelTemplateCard .excel-modal-close{position:sticky;top:0;float:right;z-index:5;display:inline-flex;align-items:center;justify-content:center;width:38px;height:38px;margin:-8px -8px 4px 12px;border:1px solid #dce8df;border-radius:50%;background:#f4f8f5;color:#315b43;font-size:21px;font-weight:800;cursor:pointer;box-shadow:0 2px 8px rgba(20,60,35,.1)}
#excelConfigCard .excel-modal-close:hover,#excelTemplateCard .excel-modal-close:hover{background:#e5f2e9;color:#145c3a}
#excelConfigCard:not([hidden]) .excel-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
@media(max-width:600px){
 #excelConfigCard:not([hidden]),#excelTemplateCard:not([hidden]){
  width:calc(100vw - 24px)!important;max-width:calc(100vw - 24px)!important;
  max-height:calc(100dvh - 24px)!important;padding:16px!important;border-radius:15px!important
 }
 #excelConfigCard:not([hidden]) .excel-grid{grid-template-columns:1fr}
}

/* Tata letak ringkas: hindari panel terpotong dan scrollbar bersarang */
@media(min-width:1000px){
 .reminder-home{height:auto;min-height:0;max-height:none;overflow:visible;grid-template-columns:minmax(250px,.78fr) minmax(0,1.55fr);grid-auto-rows:max-content;align-items:start;gap:14px}
 .reminder-home>section:first-child{grid-column:1;grid-row:1;overflow:visible;max-height:none}
 .reminder-home>section:nth-child(2){grid-column:1;grid-row:2;overflow:visible;max-height:none}
 .reminder-home>section:nth-child(3){grid-column:1 / -1;grid-row:3;overflow:visible;max-height:none}
 .reminder-home>section:nth-child(4){grid-column:1;grid-row:4;overflow:visible;max-height:none}
 .reminder-home>section:last-child{grid-column:2;grid-row:1 / span 2;min-width:0;min-height:0;display:block;overflow:visible}
 .reminder-home>section:last-child .reminder-home-scroll{max-height:none;overflow-x:auto;overflow-y:visible;min-width:0;max-width:100%}
 .reminder-home>section:last-child .excel-table{width:100%;min-width:1200px;table-layout:auto}
 .reminder-home>section:last-child .excel-table th:first-child,.reminder-home>section:last-child .excel-table td:first-child{width:220px;min-width:220px;box-sizing:border-box}
 .reminder-home>section:last-child .excel-table th:nth-child(3),.reminder-home>section:last-child .excel-table td:nth-child(3){min-width:150px}
 .reminder-home>section:last-child .rh-actions{width:100%;min-width:0;max-width:200px;box-sizing:border-box}
 .reminder-home>section:last-child .rh-actions .rh-action{width:100%;min-width:0;white-space:normal;overflow-wrap:anywhere}
 .reminder-home>section:last-child .excel-table th,.reminder-home>section:last-child .excel-table td{padding:8px 7px;font-size:11px;white-space:normal;overflow-wrap:anywhere}
 .reminder-home-card{padding:15px}
 .excel-field{margin:8px 0}
 .excel-actions{gap:7px}
 .excel-actions button{font-size:12px;padding:9px 10px}
}
@media(max-width:999px){
 .reminder-home{height:auto;min-height:0;max-height:none;overflow:visible;grid-template-columns:minmax(0,1fr);grid-template-rows:auto}
 .reminder-home>section:first-child,.reminder-home>section:nth-child(2),.reminder-home>section:nth-child(3),.reminder-home>section:nth-child(4),.reminder-home>section:last-child{grid-column:1;grid-row:auto;max-height:none;overflow:visible}
 .reminder-home-card{padding:16px;border-radius:15px}
 .reminder-home-scroll{max-width:100%;overflow-x:auto;overflow-y:visible}
 .excel-table{min-width:780px}
 .excel-delete-tools{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}
 .excel-delete-tools button{width:100%}
}
@media(max-width:520px){
 .reminder-home{gap:11px}.reminder-home-card{padding:14px}
 .reminder-home-card h2{font-size:22px}.reminder-home-card h3{font-size:16px}
 .reminder-home-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
 .reminder-home-stat{padding:11px}.reminder-home-stat strong{font-size:22px}
 .excel-tabs button{padding:10px 7px!important}
 .excel-delete-tools{grid-template-columns:1fr 1fr}
 .excel-actions{flex-direction:column}.excel-actions button{width:100%}
}
/* Tabel lebar: dukung geser horizontal dengan mouse pada komputer */
.reminder-home-scroll,.excel-preview{max-width:100%;overflow-x:auto;overflow-y:auto;overscroll-behavior-x:contain;scrollbar-width:thin;cursor:grab}
.reminder-home-scroll.is-dragging,.excel-preview.is-dragging{cursor:grabbing;user-select:none}
.reminder-home-scroll table,.excel-preview table{width:max-content;min-width:100%;table-layout:auto}
.reminder-home-scroll th,.reminder-home-scroll td,.excel-preview th,.excel-preview td{white-space:nowrap;vertical-align:middle;word-break:normal;overflow-wrap:normal}
.excel-table{min-width:max-content}
@media(min-width:1000px){.reminder-home-scroll,.excel-preview{overflow-x:auto!important;overflow-y:auto!important;cursor:grab}.reminder-home-scroll th,.reminder-home-scroll td,.excel-preview th,.excel-preview td{white-space:nowrap!important}.reminder-home-scroll .excel-table,.excel-preview .excel-table{width:max-content;min-width:100%;table-layout:auto}}
</style>`;

function enableMouseDragScroll(root){
 root.querySelectorAll('.reminder-home-scroll,.excel-preview').forEach(el=>{
  if(el.dataset.dragScrollReady)return;el.dataset.dragScrollReady='1';
  let down=false,startX=0,startLeft=0,moved=false;
  el.addEventListener('pointerdown',e=>{if(e.pointerType!=='mouse'||e.button!==0||e.target.closest('button,a,input,select,textarea,label'))return;down=true;moved=false;startX=e.clientX;startLeft=el.scrollLeft;el.classList.add('is-dragging');try{el.setPointerCapture(e.pointerId)}catch(_){}});
  el.addEventListener('pointermove',e=>{if(!down)return;const dx=e.clientX-startX;if(Math.abs(dx)>3)moved=true;if(moved){el.scrollLeft=startLeft-dx;e.preventDefault()}});
  const stop=()=>{down=false;el.classList.remove('is-dragging')};
  el.addEventListener('pointerup',stop);el.addEventListener('pointercancel',stop);el.addEventListener('lostpointercapture',stop);
 });
}

export async function renderDashboard(db,root,user,branch){
 const branchId=branch?.id,initialDate=today();
 root.innerHTML=cardStyle+`
 <style>
 .rh-quota{display:flex;align-items:center;justify-content:space-between;gap:14px;background:linear-gradient(130deg,#eaf7ee,#f7fbf8);border:1px solid #d7eadc;border-radius:14px;padding:14px 16px;margin-top:14px}
 .rh-quota strong{display:block;font-size:25px;letter-spacing:-.5px;color:#145b3b;margin-top:3px}
 .rh-quota button,.rh-action{border:1px solid #d9e8dd!important;background:#f6faf7!important;color:#245a3b!important;border-radius:9px!important;padding:8px 10px!important;font-weight:750!important;cursor:pointer}
 .rh-actions{display:flex;flex-direction:column;align-items:stretch;gap:5px;min-width:205px}
 .rh-actions .rh-action{width:100%;min-height:44px;min-width:0;box-sizing:border-box;display:flex;align-items:center;justify-content:center;text-align:center;line-height:1.25;padding:10px 12px!important}
 .rh-actions .rh-send{background:#e9f5ed!important;color:#17613d!important}
 .rh-actions .rh-promise{background:#fff7e8!important;color:#855514!important;border-color:#f0e1c1!important}
 .rh-actions .rh-contact{background:#edf5ff!important;color:#245b9b!important;border-color:#dce9f8!important;text-decoration:none}
 .rh-modal[hidden]{display:none}.rh-modal{position:fixed;z-index:10060;inset:0;background:#10251bb8;display:grid;place-items:center;padding:18px}
 .rh-modal-card{width:min(420px,100%);background:#fff;border-radius:17px;padding:20px;box-shadow:0 20px 70px #0004}
 .rh-modal-card input{display:block;width:100%;box-sizing:border-box;padding:12px;border:1px solid #dce8df;border-radius:10px;margin:8px 0 14px}
 .rh-modal-actions{display:flex;gap:8px}.rh-modal-actions button{flex:1;min-height:42px;border-radius:9px;border:1px solid #dce8df;font-weight:700}
 @media(max-width:650px){.rh-quota{align-items:flex-start}.rh-actions{min-width:0}.rh-actions .rh-action{font-size:11px;padding:7px!important}.reminder-home-table{min-width:0;width:100%}#rhRows tr{display:flex;flex-wrap:wrap;gap:0 8px;padding:11px 10px;border:1px solid #e5eee7;border-radius:12px;margin:8px 0;background:#fff}#rhRows td{border:0!important;padding:3px 0!important;white-space:normal!important}#rhRows td:nth-child(3){order:1;flex:1 0 100%;font-size:15px!important;font-weight:800;color:#20372b}#rhRows td:nth-child(2){order:2;flex:1 0 100%;font-size:11px!important;color:#718178}#rhRows td:first-child{order:3;flex:1 0 100%;margin-top:6px}#rhRows td:nth-child(n+4){display:none!important}#rhRows .rh-actions{display:flex;flex-direction:row;gap:6px;width:100%;max-width:none;min-width:0}#rhRows .rh-actions .rh-action{flex:1;min-width:0;min-height:36px;font-size:11px;white-space:nowrap;padding:6px 3px!important}}
 </style>
 <div class="reminder-home">
  <section class="reminder-home-card">
   <div class="eyebrow">RINGKASAN PENGINGAT</div><h2>Aktivitas Pengingat</h2>
   <p class="reminder-home-muted">Ringkasan khusus cabang <b>${esc(branch?.nama||'aktif')}</b>. Daftar mengikuti hari pengingat (tanggal saja); bulan dan tahun tidak menjadi syarat pencocokan.</p>
   <div class="excel-grid" style="align-items:end"><label class="excel-field">Pilih tanggal<input id="rhDate" type="date" value="${initialDate}"></label><label class="excel-field">Kelompok data<select id="rhProduct"><option value="all">Semua kategori</option><option value="personal">PERSONAL</option><option value="lasisma">LASISMA</option><option value="mgb">MGB</option></select></label></div>
   <div class="reminder-home-grid"><div class="reminder-home-stat" id="rhJatuhCard"><small>JATUH TEMPO PERSONAL</small><strong id="rhJatuh">—</strong></div><div class="reminder-home-stat" id="rhTunggakanCard"><small>TUNGGAKAN PERSONAL</small><strong id="rhTunggakan">—</strong></div><div class="reminder-home-stat" id="rhLasismaJatuhCard"><small>JATUH TEMPO LASISMA</small><strong id="rhLasismaJatuh">—</strong></div><div class="reminder-home-stat" id="rhLasismaTunggakanCard"><small>TUNGGAKAN LASISMA</small><strong id="rhLasismaTunggakan">—</strong></div><div class="reminder-home-stat" id="rhMgbCard"><small>JATUH TEMPO MGB</small><strong id="rhMgb">—</strong></div></div>
   <div class="rh-quota"><div><small style="font-weight:800;color:#557361">SISA KUOTA FONNTE · ${esc(branch?.nama||'CABANG AKTIF')}</small><strong id="rhQuota">Memuat…</strong><span class="reminder-home-muted" id="rhQuotaInfo">Mengambil kuota khusus cabang ini</span></div><button type="button" id="rhRefreshQuota" aria-label="Perbarui kuota">↻ Perbarui</button></div>
   <p class="reminder-home-muted" style="margin-bottom:0">Kuota diambil menggunakan token Fonnte cabang ini. Kuota cabang lain tidak digabungkan.</p>
  </section>
  <section class="reminder-home-card">
   <h3 id="rhListTitle">Daftar yang perlu diperhatikan</h3>
   <div class="reminder-home-scroll"><table class="reminder-home-table"><thead><tr><th>Aksi</th><th>Kelompok</th><th>Nama</th><th>Nomor HP</th><th>Tanggal</th><th>Status Pengingat</th><th>Terakhir Diingatkan</th></tr></thead><tbody id="rhRows"><tr><td colspan="7">Memuat data…</td></tr></tbody></table></div>
   <p class="reminder-home-muted" id="rhFoot">Memuat ringkasan…</p>
  </section>
 </div>
 <div class="rh-modal" id="rhPromiseModal" hidden><div class="rh-modal-card"><h3>Catat Janji Bayar</h3><p id="rhPromiseName" class="reminder-home-muted"></p><label class="excel-field">Tanggal janji bayar<input id="rhPromiseDate" type="date"></label><div class="rh-modal-actions"><button type="button" id="rhPromiseSave">Simpan Janji</button><button type="button" id="rhPromiseCancel">Batal</button></div></div></div>`;
 enableMouseDragScroll(root);
 const $=s=>root.querySelector(s),body=$('#rhRows');
 if(!branchId){body.innerHTML='<tr><td colspan="7">Cabang aktif belum dipilih.</td></tr>';return}
 let promiseTarget=null,quotaBusy=false;
 const formatQuota=v=>{if(v===null||v===undefined||v==='')return 'Belum tersedia';const n=Number(v);return Number.isFinite(n)?n.toLocaleString('id-ID'):String(v)};
 async function refreshQuota(){
  if(quotaBusy)return;quotaBusy=true;
  const button=$('#rhRefreshQuota'),value=$('#rhQuota'),info=$('#rhQuotaInfo');
  button.disabled=true;value.textContent='Memeriksa…';info.textContent='Meminta data kuota dari Fonnte cabang '+(branch?.nama||'aktif')+'…';
  try{
   const {data,error}=await db.rpc('ambil_kuota_fonnte',{p_cabang_id:branchId});
   if(error)throw error;
   fonnteQuotaCache.set(branchId,{data,error:null});
   if(!data?.ok){value.textContent='Tidak tersedia';info.textContent=data?.message||'Fonnte belum aktif pada cabang ini.'}
   else{
    value.textContent=formatQuota(data.sisa_kuota);
    info.textContent=data.refreshing?'Permintaan pembaruan sedang diproses. Kuota ditampilkan dari cache cabang ini.':'Kuota cabang berhasil diperiksa.';
   }
  }catch(error){fonnteQuotaCache.set(branchId,{data:null,error});value.textContent='Gagal diperbarui';info.textContent=error.message||'Tidak dapat menghubungi Fonnte.'}
  finally{button.disabled=false;quotaBusy=false}
 }
 async function readCategory(kategori){
  const all=[];
  for(let offset=0;;offset+=1000){const page=await db.from('pengingat_excel_lainnya').select('id,data,kategori').eq('cabang_id',branchId).eq('kategori',kategori).range(offset,offset+999);if(page.error)throw page.error;all.push(...(page.data||[]));if(!page.data||page.data.length<1000)break}
  return all;
 }
 try{
  const [jatuhRows,tunggakanRows,history]=await Promise.all([readCategory('jatuh_tempo'),readCategory('tunggakan'),db.from('pengingat_excel_riwayat').select('source_row_id,status,created_at,sent_at,failed_reason').eq('cabang_id',branchId).order('created_at',{ascending:false}).limit(3000)]);
  const lastReminder=new Map();(history.data||[]).forEach(x=>{if(x.source_row_id&&!lastReminder.has(x.source_row_id))lastReminder.set(x.source_row_id,x)});
  // Dashboard mencocokkan HARI saja: bulan dan tahun pada tanggal jatuh tempo
  // tidak menjadi syarat karena data diperbarui setiap bulan.
   // Dashboard menampilkan data berdasarkan angka hari jatuh tempo saja.
   // Bulan dan tahun tidak menjadi syarat pencocokan pada Dashboard.
   const dueDay=x=>{
    const raw=String(x?.data?.tanggal_jatuh_tempo||'').slice(0,10),m=raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return m?m[3]:'';
   };
   const isDate=(x,date)=>dueDay(x)===String(date).slice(8,10);
  const productOf=x=>{const p=x?.data?._produk||'lainnya';return p==='lainnya'?'personal':p};
  const productLabel=p=>p==='personal'?'PERSONAL':p==='lasisma'?'LASISMA':'MGB';
  const render=()=>{
   const date=$('#rhDate').value,product=$('#rhProduct').value;
   if(!date){body.innerHTML='<tr><td colspan="7">Silakan pilih tanggal.</td></tr>';return}
   const selected=p=>product==='all'||product===p;
   const jatuh=jatuhRows.filter(x=>selected(productOf(x))&&isDate(x,date));
   const tunggakan=tunggakanRows.filter(x=>selected(productOf(x))&&isDate(x,date));
   const count=(rows,p)=>rows.filter(x=>productOf(x)===p).length;
   $('#rhJatuh').textContent=count(jatuh,'personal').toLocaleString('id-ID');$('#rhTunggakan').textContent=count(tunggakan,'personal').toLocaleString('id-ID');$('#rhLasismaJatuh').textContent=count(jatuh,'lasisma').toLocaleString('id-ID');$('#rhLasismaTunggakan').textContent=count(tunggakan,'lasisma').toLocaleString('id-ID');$('#rhMgb').textContent=count(jatuh,'mgb').toLocaleString('id-ID');
   $('#rhJatuhCard').hidden=!selected('personal');$('#rhTunggakanCard').hidden=!selected('personal');$('#rhLasismaJatuhCard').hidden=!selected('lasisma');$('#rhLasismaTunggakanCard').hidden=!selected('lasisma');$('#rhMgbCard').hidden=!selected('mgb');
   const detail=sortByDay([...jatuh.map(x=>({id:x.id,kind:'Jatuh Tempo '+productLabel(productOf(x)),kategori:'jatuh_tempo',data:x.data})),...tunggakan.map(x=>({id:x.id,kind:'Tunggakan '+productLabel(productOf(x)),kategori:'tunggakan',data:x.data}))],x=>x.data?.tanggal_jatuh_tempo);
   body.innerHTML=detail.map(x=>{
    const h=lastReminder.get(x.id),st=h?.status||'belum',label=st==='dibaca'?'✓✓ Dibaca':st==='sampai'?'✓✓ Diterima':st==='terkirim'?'✓ Terkirim':st==='gagal'?'Gagal':st==='pending'?'Menunggu':'Belum diingatkan';
    const color=st==='dibaca'?'#1677df':st==='sampai'||st==='terkirim'?'#66736c':st==='gagal'?'#b42318':'#68796f';
    const last=h?.sent_at||h?.created_at,phone=String(x.data?.nomor_hp||'').replace(/\D/g,'');
    const wa=phone?(phone.startsWith('0')?'62'+phone.slice(1):phone.startsWith('62')?phone:'62'+phone):'';
    return '<tr><td><div class="rh-actions"><button type="button" class="rh-action rh-send" data-rh-send="'+esc(x.id)+'">Ingatkan</button><button type="button" class="rh-action rh-promise" data-rh-promise="'+esc(x.id)+'">Janji Bayar</button>'+(wa?'<a class="rh-action rh-contact" href="https://wa.me/'+esc(wa)+'" target="_blank" rel="noopener">Hubungi</a>':'<span class="reminder-home-muted">Nomor kosong</span>')+'</div></td><td><b>'+esc(x.kind)+'</b></td><td>'+esc(x.data?.nama||'—')+'</td><td>'+esc(x.data?.nomor_hp||'—')+'</td><td>'+dateId(x.data?.tanggal_jatuh_tempo)+'</td><td><b style="color:'+color+'">'+label+'</b>'+(st==='gagal'&&h?.failed_reason?'<small style="display:block;color:#b42318">'+esc(h.failed_reason)+'</small>':'')+'</td><td>'+esc(last?new Date(last).toLocaleString('id-ID'):'—')+'</td></tr>';
   }).join('')||'<tr><td colspan="7">Tidak ada data untuk tanggal dan kelompok yang dipilih.</td></tr>';
   const groupName=product==='all'?'PERSONAL, LASISMA, dan MGB':product.toUpperCase();
   $('#rhListTitle').textContent='Daftar '+groupName+' · '+dateId(date);
   $('#rhFoot').textContent='Total '+detail.length.toLocaleString('id-ID')+' data · '+groupName+' · '+dateId(date)+'. Semua aksi dan data dibatasi pada cabang '+(branch?.nama||'aktif')+'.';
  };
  $('#rhDate').addEventListener('change',render);$('#rhProduct').addEventListener('change',render);
  body.addEventListener('click',async e=>{
   const send=e.target.closest('[data-rh-send]'),promise=e.target.closest('[data-rh-promise]');
   if(promise){promiseTarget=detailRows().find(x=>x.id===promise.dataset.rhPromise);if(!promiseTarget)return;$('#rhPromiseName').textContent=promiseTarget.data?.nama||'Anggota';$('#rhPromiseDate').min=today();$('#rhPromiseDate').value='';$('#rhPromiseModal').hidden=false;return}
   if(send){const row=detailRows().find(x=>x.id===send.dataset.rhSend);if(!row)return;try{const preview=await buildReminderPreview(db,branchId,user.id,row);const approved=await showReminderPreview(preview);if(!approved)return;send.disabled=true;send.textContent='Mengirim…';const {error}=await db.rpc('kirim_pengingat_excel',{p_cabang_id:branchId,p_source_row_id:row.id});if(error)throw error;send.textContent='Diproses…';setTimeout(()=>refreshDashboardRows(),1800)}catch(error){send.disabled=false;send.textContent='Ingatkan';await showAlert('Pengingat gagal dikirim: '+(error.message||String(error)),{title:'Pengiriman Gagal',kind:'error'});}}
  });
  function detailRows(){const date=$('#rhDate').value,product=$('#rhProduct').value,selected=p=>product==='all'||product===p;return [...jatuhRows.filter(x=>selected(productOf(x))&&isDate(x,date)).map(x=>({...x,kategori:'jatuh_tempo'})),...tunggakanRows.filter(x=>selected(productOf(x))&&isDate(x,date)).map(x=>({...x,kategori:'tunggakan'}))];}
  async function refreshDashboardRows(){const h=await db.from('pengingat_excel_riwayat').select('source_row_id,status,created_at,sent_at,failed_reason').eq('cabang_id',branchId).order('created_at',{ascending:false}).limit(3000);if(!h.error){lastReminder.clear();(h.data||[]).forEach(x=>{if(x.source_row_id&&!lastReminder.has(x.source_row_id))lastReminder.set(x.source_row_id,x)});render()}}
  $('#rhPromiseCancel').onclick=()=>{$('#rhPromiseModal').hidden=true;promiseTarget=null};
  $('#rhPromiseSave').onclick=async()=>{if(!promiseTarget)return;const date=$('#rhPromiseDate').value;if(!date){await showAlert('Pilih tanggal janji bayar terlebih dahulu.',{title:'Tanggal Belum Dipilih',kind:'warning'});return}const btn=$('#rhPromiseSave');btn.disabled=true;const {error}=await db.rpc('buat_janji_bayar_excel',{p_cabang_id:branchId,p_source_row_id:promiseTarget.id,p_tanggal_janji:date});btn.disabled=false;if(error){await showAlert('Janji bayar gagal disimpan: '+error.message,{title:'Gagal Menyimpan Janji',kind:'error'});return}$('#rhPromiseModal').hidden=true;promiseTarget=null;await showAlert('Janji bayar berhasil dicatat. Pengingat otomatis dijadwalkan H-1.',{title:'Berhasil',kind:'success'});};
  render();
 }catch(error){body.innerHTML='<tr><td colspan="7">'+esc(error.message||String(error))+'</td></tr>';$('#rhFoot').textContent='Ringkasan gagal dimuat dari data Pembiayaan.'}
 $('#rhRefreshQuota').onclick=()=>refreshQuota();
 const cachedQuota=fonnteQuotaCache.get(branchId);
 if(cachedQuota){
  if(cachedQuota.error){$('#rhQuota').textContent='Gagal diperbarui';$('#rhQuotaInfo').textContent=cachedQuota.error.message||'Tidak dapat menghubungi Fonnte.'}
  else if(!cachedQuota.data?.ok){$('#rhQuota').textContent='Tidak tersedia';$('#rhQuotaInfo').textContent=cachedQuota.data?.message||'Fonnte belum aktif pada cabang ini.'}
  else{$('#rhQuota').textContent=formatQuota(cachedQuota.data.sisa_kuota);$('#rhQuotaInfo').textContent='Kuota cabang dari pemeriksaan sesi ini.'}
 }else if(!startupQuotaCheckStarted){startupQuotaCheckStarted=true;refreshQuota()}
 else{$('#rhQuota').textContent='Belum diperiksa';$('#rhQuotaInfo').textContent='Pemeriksaan otomatis dilakukan saat dashboard pertama kali dibuka.'}
}

export async function renderFinancing(db,root,user,branch,members,branches=[],page='jatuh_tempo'){
 const fixedBranch=user?.app_metadata?.cabang_id||null;
 const allowed=(branches||[]).filter(b=>!fixedBranch||b.id===fixedBranch);
 let active=allowed.find(b=>b.id===branch?.id)||allowed[0];
 if(!active){root.innerHTML=cardStyle+'<section class="reminder-home-card"><h2>Pembiayaan</h2><p class="excel-note error">Tidak ada cabang yang dapat diakses oleh akun ini.</p></section>';return}
 let category=['mgb','personal','lasisma'].includes(page)?page:'personal',kind='jatuh_tempo',pending=null,records=[],activeConfig=null,latestHistory=new Map(),deleteMode=false,selectedDeleteIds=new Set(),deleteTarget=null,importMode='add';
 const categoryLabel=category==='mgb'?'MGB':category==='lasisma'?'LASISMA':'PERSONAL';
 const isCurrentCategory=x=>{const p=x?.data?._produk||'lainnya';return category==='personal'?(p==='personal'||p==='lainnya'):p===category};
 root.innerHTML=cardStyle+`
 <style>
 .rh-actions{display:flex;flex-direction:column;align-items:stretch;gap:5px;min-width:150px}.excel-mobile-identity{display:none}
 .rh-actions .rh-action{width:100%;min-height:44px;min-width:0;box-sizing:border-box;display:flex;align-items:center;justify-content:center;text-align:center;line-height:1.25;padding:10px 12px!important;border:1px solid #d9e8dd!important;background:#f6faf7!important;color:#245a3b!important;border-radius:9px!important;font-weight:750!important;cursor:pointer;text-decoration:none}
 .rh-actions .rh-send{background:#e9f5ed!important;color:#17613d!important}
 .rh-actions .rh-promise{background:#fff7e8!important;color:#855514!important;border-color:#f0e1c1!important}
 .rh-actions .rh-contact{background:#edf5ff!important;color:#245b9b!important;border-color:#dce9f8!important}
 @media(max-width:650px){.rh-actions{min-width:0}.rh-actions .rh-action{font-size:11px;padding:7px!important}.excel-table{min-width:0!important;width:100%}.excel-table thead{display:none}.excel-table tbody tr{display:flex;flex-direction:column;gap:0;padding:11px 10px;margin:8px 0;border:1px solid #e5eee7;border-radius:12px;background:#fff}.excel-table tbody td{display:none!important;border:0!important;padding:3px 0!important;white-space:normal!important}.excel-table tbody td.excel-mobile-identity{display:block!important;font-size:15px!important;font-weight:800;color:#20372b}.excel-mobile-identity small{display:block;margin-top:3px;font-size:11px;font-weight:500;color:#718178}.excel-table tbody td.excel-mobile-actions{display:block!important;margin-top:7px}.excel-mobile-actions .rh-actions{display:flex;flex-direction:row;gap:6px;width:100%;min-width:0}.excel-mobile-actions .rh-action{flex:1;min-width:0;min-height:36px;font-size:11px;white-space:nowrap;padding:6px 3px!important}}
 </style>
 <div class="reminder-home">
  <section class="reminder-home-card">
   <div class="eyebrow">PENGINGAT PEMBIAYAAN</div><h2>Pembiayaan</h2>
   <p class="reminder-home-muted">${page==='mgb'?'Pengingat jatuh tempo MGB.':page==='lasisma'?'Pengingat LASISMA.':'Pengingat PERSONAL.'} Pilih jenis data melalui tab di bawah.</p>
   <label class="excel-field">Cabang aktif<select id="excelBranch">${allowed.map(b=>'<option value="'+esc(b.id)+'">'+esc(b.nama)+' ('+esc(b.kode)+')</option>').join('')}</select></label>
   <div class="excel-tabs" id="excelKindTabs"><button type="button" id="excelKindJatuh" class="active">Jatuh Tempo</button><button type="button" id="excelKindTunggakan">Tunggakan</button></div>
   <div id="excelStatus" class="excel-note" hidden role="status"></div><div class="excel-note" style="display:flex;justify-content:space-between;align-items:center;gap:10px"><span>Sisa Kuota Pesan</span><b id="excelQuota">Memuat…</b><button type="button" class="secondary" id="excelRefreshQuota">↻</button></div><div id="excelPromiseModal" class="reminder-home-card" hidden style="position:fixed;z-index:10020;inset:12% 4%;max-width:420px;margin:auto;box-shadow:0 20px 70px #0004;height:max-content"><h3>Catat Janji Bayar</h3><p id="excelPromiseName" class="excel-muted"></p><label class="excel-field">Tanggal janji bayar<input id="excelPromiseDate" type="date"></label><div class="excel-actions"><button type="button" id="excelPromiseSave">Simpan Janji</button><button type="button" class="secondary" id="excelPromiseCancel">Batal</button></div></div>
   <div class="excel-actions excel-tools"><button type="button" id="excelToggleConfig" class="secondary" aria-expanded="false">⚙️ Pengaturan Konfigurasi</button><button type="button" id="excelToggleTemplate" class="secondary" aria-expanded="false">💬 Format Pesan WhatsApp</button></div>
   <div class="excel-actions"><button type="button" id="excelAddUpload">＋ Tambah Data</button><button type="button" class="secondary" id="excelReplaceUpload">↻ Ganti Data</button><input type="file" id="excelFile" accept=".xls,.xlsx,.xlsm" hidden></div>
   <p class="excel-muted" id="excelHelp">Format Excel mengikuti konfigurasi baris dan kolom yang Anda simpan.</p>
  </section>
  <section class="reminder-home-card" id="excelConfigCard" hidden>
   <button type="button" class="excel-modal-close" id="excelCloseConfig" aria-label="Tutup konfigurasi" title="Tutup">✕</button><div class="eyebrow">PENGATURAN IMPOR EXCEL</div><h3>Konfigurasi baris dan kolom</h3>
   <p class="excel-muted">Atur posisi judul, awal data, dan huruf kolom. Konfigurasi serta format pesan disimpan terpisah berdasarkan cabang, kategori ${categoryLabel}, dan jenis Jatuh Tempo/Tunggakan.</p>
   <div class="excel-grid">
    <label class="excel-field">Baris judul kolom<input id="cfgHeaderRow" type="number" min="1" value="1"></label>
    <label class="excel-field">Baris awal data<input id="cfgStartRow" type="number" min="1" value="2"></label>
   </div>
   <div class="excel-grid" id="excelConfigFields"></div>
   <div class="excel-actions"><button type="button" id="excelSaveConfig">Simpan konfigurasi</button><button type="button" class="secondary" id="excelResetConfig">Kembalikan default</button></div>
   <p class="excel-muted" id="excelConfigStatus" aria-live="polite"></p>
  </section>
  </section>
  <style>
   #excelPreviewCard:not([hidden]){display:block!important;position:fixed!important;z-index:10070!important;top:50%!important;left:50%!important;right:auto!important;bottom:auto!important;transform:translate(-50%,-50%)!important;width:min(1000px,calc(100vw - 28px))!important;max-width:calc(100vw - 28px)!important;max-height:calc(100dvh - 28px)!important;overflow:auto!important;overscroll-behavior:contain;background:#fff!important;border:1px solid #dce9df!important;border-radius:18px!important;padding:20px!important;box-shadow:0 0 0 100vmax rgba(13,31,21,.62),0 22px 70px rgba(0,0,0,.3)!important}
   #excelPreviewCard .excel-preview{max-height:min(48dvh,420px)!important}
   #excelImportConfirm[hidden]{display:none!important}#excelImportConfirm{position:fixed;z-index:10090;inset:0;background:#10251bb8;display:grid;place-items:center;padding:18px}
   #excelImportConfirm .excel-confirm-card{width:min(430px,100%);background:#fff;border-radius:17px;padding:22px;box-shadow:0 20px 70px #0005}
   #excelImportConfirm .excel-actions{display:flex;flex-direction:row}#excelImportConfirm .excel-actions button{flex:1;min-height:44px}
   @media(max-width:520px){#excelPreviewCard:not([hidden]){width:calc(100vw - 20px)!important;max-width:calc(100vw - 20px)!important;max-height:calc(100dvh - 20px)!important;padding:14px!important;border-radius:15px!important}#excelImportConfirm .excel-actions{flex-direction:column}}
  </style>
  <section class="reminder-home-card" id="excelPreviewCard" hidden>
   <div style="display:flex;align-items:center;justify-content:space-between;gap:10px"><div><div class="eyebrow">PEMERIKSAAN IMPOR</div><h3>Pratinjau Excel</h3></div><button type="button" class="secondary" id="excelPreviewClose" aria-label="Tutup pratinjau">✕</button></div>
   <p id="excelSummary" class="excel-muted"></p>
   <div class="excel-preview"><table class="excel-table"><thead id="excelPreviewHead"></thead><tbody id="excelPreviewBody"></tbody></table></div>
   <div class="excel-actions"><button type="button" id="excelConfirm">Simpan data cabang ini</button><button type="button" class="secondary" id="excelCancel">Batal</button></div>
  </section>
  <div id="excelImportConfirm" hidden role="dialog" aria-modal="true" aria-labelledby="excelImportConfirmTitle"><div class="excel-confirm-card"><div class="eyebrow">KONFIRMASI PENYIMPANAN</div><h3 id="excelImportConfirmTitle">Simpan data Excel?</h3><p id="excelImportConfirmText" class="excel-muted"></p><div class="excel-actions"><button type="button" id="excelImportConfirmYes">Ya, Simpan</button><button type="button" class="secondary" id="excelImportConfirmNo">Periksa Lagi</button></div></div></div>
  <section class="reminder-home-card" id="excelTemplateCard" hidden>
   <button type="button" class="excel-modal-close" id="excelCloseTemplate" aria-label="Tutup format pesan" title="Tutup">✕</button><div class="eyebrow">FORMAT PESAN WHATSAPP CABANG</div><h3 id="excelTemplateTitle">Format Jatuh Tempo Lainnya</h3>
   <p class="excel-muted">Gunakan variabel sesuai data: {nama}, {no_rekening}, {jenis_barang}, {tanggal_transaksi}, {tanggal_jatuh_tempo} (khusus Jatuh Tempo; menampilkan tanggal lengkap), {sejumlah}, {jumlah_tunggakan}, {jumlah_angsuran}, {pokok}, {jasa}, {tanggal_janji} (khusus pengingat Janji Bayar). Untuk Tunggakan, gunakan {bulan_tunggakan} atau {angsuran_tertunggak}; sistem menghitung lama tunggakan dalam bulan dari tanggal jatuh tempo sampai tanggal pesan dikirim. Token tanggal jatuh tempo dikosongkan pada pesan Tunggakan.</p>
   <textarea id="excelTemplate" rows="5" class="excel-field" style="width:100%;padding:12px;border:1px solid #dce6de;border-radius:9px;font:14px Arial" placeholder="Tempel format pesan WhatsApp untuk kategori ini…"></textarea>
   <div class="excel-actions"><button type="button" id="excelSaveTemplate">Simpan Format Pesan</button></div>
  </section>
  <section class="reminder-home-card">
   <div class="eyebrow">DATA IMPOR</div><h3 id="excelRowsTitle">Data Jatuh Tempo Lainnya</h3>
   <p class="excel-muted" id="excelCount">Memuat data…</p>
   <div class="excel-data-toolbar"><div class="excel-delete-tools"><button type="button" id="excelDeleteMode" class="secondary">🗑️ Hapus Anggota</button><button type="button" id="excelSelectAll" class="secondary" hidden>Pilih Semua</button><button type="button" id="excelDeleteSelected" hidden disabled>Hapus Terpilih (0)</button><button type="button" id="excelDeleteAll" class="secondary" hidden>Hapus Semua</button><button type="button" id="excelCancelDelete" class="secondary" hidden>Batal</button></div><div class="excel-inline-filters"><label>Cari nama / rekening<input class="excel-filter-input" id="excelDataSearch" type="search" placeholder="Ketik nama / nomor rekening…"></label><label>Jatuh tempo dari<input class="excel-filter-input" id="excelDataDateFrom" type="date"></label><label>Jatuh tempo sampai<input class="excel-filter-input" id="excelDataDateTo" type="date"></label></div></div>
   <div id="excelDeleteConfirm" class="excel-delete-confirm" hidden role="alert"></div>
   <div class="reminder-home-scroll"><table class="excel-table"><thead id="excelRowsHead"></thead><tbody id="excelRowsBody"><tr><td>Memuat data…</td></tr></tbody></table></div>
  </section>
 </div>`;
 enableMouseDragScroll(root);
 const $=s=>root.querySelector(s), status=(t,err=false)=>{const e=$('#excelStatus');e.hidden=!t;e.textContent=t;e.className='excel-note'+(err?' error':'')};
 const selectedBranch=()=>allowed.find(b=>b.id===$('#excelBranch').value)||active;
 const formatMoney=n=>Number(n||0).toLocaleString('id-ID');
 const formatMonths=v=>{const n=Number(v);if(!Number.isFinite(n)||n<=0)return '0 bulan';const whole=Math.floor(n+1e-9);if(whole===0)return 'Kurang dari 1 bulan';return whole+' bulan'+(n-whole>1e-9?' lebih':'')};
 const asNum=v=>{if(v===null||v===undefined||v==='')return 0;if(typeof v==='number')return Number.isFinite(v)?v:0;let s=String(v).trim().replace(/Rp/gi,'').replace(/\s/g,'');if(s.includes(',')&&s.includes('.'))s=s.lastIndexOf(',')>s.lastIndexOf('.')?s.replace(/\./g,'').replace(',','.'):s.replace(/,/g,'');else if(s.includes(','))s=s.replace(',','.');else if((s.match(/\./g)||[]).length>1)s=s.replace(/\./g,'');const n=Number(s);return Number.isFinite(n)?n:0};
 const phone=v=>{let n=String(v??'').trim().replace(/\D/g,'');if(!n)return '';if(n.startsWith('00'))n=n.slice(2);if(n.startsWith('0'))n='62'+n.slice(1);else if(!n.startsWith('62'))n='62'+n;return /^62\d{8,13}$/.test(n)?n:''};
 const dateVal=(v,XLSX)=>{if(v instanceof Date&&!Number.isNaN(v.getTime()))return [v.getFullYear(),String(v.getMonth()+1).padStart(2,'0'),String(v.getDate()).padStart(2,'0')].join('-');if(typeof v==='number'){const d=XLSX.SSF.parse_date_code(v);if(d)return d.y+'-'+String(d.m).padStart(2,'0')+'-'+String(d.d).padStart(2,'0')}const s=String(v??'').trim();if(/^\d{4}-\d{2}-\d{2}$/.test(s))return s;let m=s.match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})$/);if(m)return m[3]+'-'+m[2].padStart(2,'0')+'-'+m[1].padStart(2,'0');return ''};
 const cell=(row,i)=>row?.[i]??'';
 const letters=s=>s.split('').reduce((n,c)=>n*26+c.charCodeAt(0)-64,0)-1;
 const sheetDate=v=>dateVal(v,window.__excelXLSX);
 async function parseFile(file){
  const mod=await import('https://esm.sh/xlsx@0.18.5?bundle'),XLSX=mod.default||mod;window.__excelXLSX=XLSX;
  const buf=await file.arrayBuffer(),wb=XLSX.read(buf,{type:'array',cellDates:true,raw:true});const ws=wb.Sheets[wb.SheetNames[0]];if(!ws)throw new Error('Lembar kerja Excel tidak ditemukan.');
  const matrix=XLSX.utils.sheet_to_json(ws,{header:1,raw:true,defval:''});
  const cfg=activeConfig||defaultConfig(),start=Math.max(0,Number(cfg.startRow||2)-1),map=cfg.columns||{};
  const data=[],issues=[];
  for(let i=start;i<matrix.length;i++){const row=matrix[i];if(!row||row.every(v=>String(v??'').trim()===''))continue;
   const d={};for(const [k,col] of Object.entries(map))d[k]=cell(row,columnIndex(col));
   const nama=String(d.nama??'').trim(),no=String(d.no_rekening??'').trim();
   // Lembar sumber berisi subtotal, judul kelompok, legenda CT/M, dan tanda tangan.
   // Baris hanya dianggap anggota jika nomor rekening, nama, dan tanggal jatuh tempo lengkap.
   if(!no||!nama)continue;
   d.nama=nama;d.no_rekening=no;d.alamat=String(d.alamat??'').trim();d.nomor_hp=phone(d.nomor_hp);d.tanggal_jatuh_tempo=sheetDate(d.tanggal_jatuh_tempo);if(d.tanggal_transaksi)d.tanggal_transaksi=sheetDate(d.tanggal_transaksi);
   if(!d.tanggal_jatuh_tempo){issues.push('Baris '+(i+1)+': nomor rekening '+no+' memiliki tanggal jatuh tempo kosong/tidak valid');continue;}
   d.jenis_barang=String(d.jenis_barang??'').trim();for(const k of ['plafond','angsuran_tertunggak','pokok','jasa','pokok_terbayarkan','tunggakan_pokok','tunggakan_jasa','jumlah_tunggakan','total_angsuran_excel'])if(d[k]!==undefined)d[k]=asNum(d[k]);if(category==='mgb')d.sejumlah=d.jumlah_tunggakan;
   d.jumlah_angsuran=asNum(d.pokok)+asNum(d.jasa);
   data.push(d);
  }
  if(!data.length)throw new Error('Tidak ditemukan data mulai baris '+(start+1)+'. Periksa apakah file yang dipilih sesuai dengan submenu '+(kind==='tunggakan'?'Tunggakan':'Jatuh Tempo')+'.');
  if(issues.length)throw new Error('Ada '+issues.length+' baris yang perlu diperbaiki. '+issues.slice(0,6).join(' · '));
  return data;
 }
 const cols=()=>category==='mgb'?['nama','no_rekening','alamat','nomor_hp','jenis_barang','tanggal_transaksi','tanggal_jatuh_tempo','jumlah_tunggakan']:kind==='tunggakan'?['nama','no_rekening','alamat','nomor_hp','tanggal_jatuh_tempo','plafond','angsuran_tertunggak','pokok','jasa','pokok_terbayarkan','tunggakan_pokok','tunggakan_jasa','jumlah_tunggakan','jumlah_angsuran']:['nama','no_rekening','alamat','nomor_hp','tanggal_jatuh_tempo','pokok','jasa','jumlah_angsuran','tunggakan_pokok','tunggakan_jasa'];
 const labels={no_rekening:'No. Rekening',nama:'Nama',alamat:'Alamat',nomor_hp:'No. HP',jenis_barang:'Jenis Barang',tanggal_transaksi:'Tanggal Transaksi',tanggal_jatuh_tempo:'Jatuh Tempo',plafond:'Plafond',angsuran_tertunggak:'Angsuran Tertunggak',pokok:'Pokok',jasa:'Jasa',pokok_terbayarkan:'Pokok Terbayarkan',tunggakan_pokok:'Tunggakan Pokok',tunggakan_jasa:'Tunggakan Jasa',jumlah_tunggakan:'Jumlah Tunggakan',jumlah_angsuran:'Jumlah Angsuran'};
 const configFields=['no_rekening','nama','alamat','nomor_hp','jenis_barang','tanggal_transaksi','tanggal_jatuh_tempo','jumlah_tunggakan','plafond','angsuran_tertunggak','pokok','jasa','pokok_terbayarkan','tunggakan_pokok','tunggakan_jasa','total_angsuran_excel'];
 const configLabels={no_rekening:'Nomor rekening',nama:'Nama anggota',alamat:'Alamat',nomor_hp:'Nomor HP/WhatsApp',jenis_barang:'Jenis barang',tanggal_transaksi:'Tanggal transaksi',tanggal_jatuh_tempo:'Tanggal jatuh tempo',jumlah_tunggakan:'Jumlah tunggakan',plafond:'Plafond',angsuran_tertunggak:'Angsuran tertunggak',pokok:'Pokok',jasa:'Jasa',pokok_terbayarkan:'Pokok terbayarkan',tunggakan_pokok:'Tunggakan pokok',tunggakan_jasa:'Tunggakan jasa',total_angsuran_excel:'Total angsuran Excel'};
 const defaultConfig=()=>category==='mgb'?({headerRow:4,startRow:5,columns:{no_rekening:'B',nama:'D',alamat:'G',nomor_hp:'K',jenis_barang:'L',tanggal_transaksi:'P',tanggal_jatuh_tempo:'Q',jumlah_tunggakan:'T'}}):({headerRow:kind==='tunggakan'?5:6,startRow:kind==='tunggakan'?10:8,columns:kind==='tunggakan'?{no_rekening:'B',nama:'C',alamat:'G',tanggal_jatuh_tempo:'I',nomor_hp:'J',plafond:'L',angsuran_tertunggak:'M',pokok:'N',jasa:'O',pokok_terbayarkan:'Q',tunggakan_pokok:'R',tunggakan_jasa:'T',jumlah_tunggakan:'U'}:{no_rekening:'B',nama:'D',alamat:'H',nomor_hp:'K',tanggal_transaksi:'M',tanggal_jatuh_tempo:'N',pokok:'P',jasa:'Q',tunggakan_pokok:'S',tunggakan_jasa:'T',total_angsuran_excel:'V'}});
 const columnIndex=s=>{const v=String(s||'').trim().toUpperCase();if(!/^[A-Z]{1,3}$/.test(v))return -1;return v.split('').reduce((n,x)=>n*26+x.charCodeAt(0)-64,0)-1};
 async function loadConfig(){const branch=selectedBranch();let {data,error}=await db.from('pengingat_excel_konfigurasi').select('konfigurasi').eq('cabang_id',branch.id).eq('produk',category).eq('jenis',kind).maybeSingle();if(!error&&!data?.konfigurasi&&category==='personal'){const legacy=await db.from('pengingat_excel_konfigurasi').select('konfigurasi').eq('cabang_id',branch.id).eq('produk','lainnya').eq('jenis',kind).maybeSingle();if(legacy.error)error=legacy.error;else data=legacy.data}activeConfig=error||!data?.konfigurasi?defaultConfig():data.konfigurasi;$('#cfgHeaderRow').value=activeConfig.headerRow||1;$('#cfgStartRow').value=activeConfig.startRow||2;$('#excelConfigFields').innerHTML=configFields.map(k=>'<label class="excel-config-field">'+esc(configLabels[k])+'<input data-config-field="'+k+'" maxlength="3" placeholder="Contoh: B" value="'+esc(activeConfig.columns?.[k]||'')+'"></label>').join('');$('#excelConfigStatus').textContent=error?'Konfigurasi default digunakan: '+error.message:'Konfigurasi '+categoryLabel+' · '+(kind==='tunggakan'?'Tunggakan':'Jatuh Tempo')+' dimuat.';}
 function readConfig(){const headerRow=Number($('#cfgHeaderRow').value),startRow=Number($('#cfgStartRow').value),columns={};root.querySelectorAll('[data-config-field]').forEach(el=>{const v=el.value.trim().toUpperCase();if(v)columns[el.dataset.configField]=v});if(!Number.isInteger(headerRow)||headerRow<1||!Number.isInteger(startRow)||startRow<1)throw new Error('Baris judul dan awal data harus berupa angka minimal 1.');if(startRow<=headerRow)throw new Error('Baris awal data harus berada setelah baris judul.');for(const [k,v] of Object.entries(columns))if(columnIndex(v)<0)throw new Error('Kolom '+configLabels[k]+' tidak valid. Gunakan huruf Excel seperti A, B, AA.');if(!columns.nama&&!columns.no_rekening)throw new Error('Isi minimal kolom Nama anggota atau Nomor rekening.');return {headerRow,startRow,columns};}
 async function saveConfig(){try{const cfg=readConfig(),b=selectedBranch(),saved={...cfg,...(activeConfig?.template!==undefined?{template:activeConfig.template}:{})};const {error}=await db.from('pengingat_excel_konfigurasi').upsert({cabang_id:b.id,owner_id:user.id,produk:category,jenis:kind,konfigurasi:saved,updated_at:new Date().toISOString()},{onConflict:'cabang_id,produk,jenis'});if(error)throw error;activeConfig=saved;$('#excelConfigStatus').textContent='Konfigurasi berhasil disimpan untuk '+b.nama+' · '+(category==='mgb'?'MGB':'Lain-lainnya')+' · '+(kind==='tunggakan'?'Tunggakan':'Jatuh Tempo')+'.';closeModal('#excelConfigCard','#excelCloseConfig','#excelToggleConfig','⚙️ Pengaturan Konfigurasi')}catch(e){$('#excelConfigStatus').textContent='Gagal menyimpan: '+e.message;}}

 const filteredRecords=()=>{const term=($('#excelDataSearch')?.value||'').trim().toLocaleLowerCase('id'),from=$('#excelDataDateFrom')?.value||'',to=$('#excelDataDateTo')?.value||'';return records.filter(x=>{const d=x.data||{},name=String(d.nama||'').toLocaleLowerCase('id'),account=String(d.no_rekening||'').toLocaleLowerCase('id'),date=String(d.tanggal_jatuh_tempo||'').slice(0,10);return (!term||name.includes(term)||account.includes(term))&&(!from||date>=from)&&(!to||date<=to)})};
  const display=(key,v)=>key==='angsuran_tertunggak'?formatMonths(v):key.includes('tanggal')?dateId(v):['plafond','pokok','jasa','pokok_terbayarkan','tunggakan_pokok','tunggakan_jasa','jumlah_tunggakan','jumlah_angsuran'].includes(key)?'Rp'+formatMoney(v):String(v??'—');
 async function load(){
  active=selectedBranch();const kindName=kind==='jatuh_tempo'?'Jatuh Tempo':'Tunggakan',productName=categoryLabel;$('#excelRowsTitle').textContent='Data '+kindName+' '+productName;$('#excelTemplateTitle').textContent='Format '+kindName+' '+productName;
  const [r,h]=await Promise.all([db.from('pengingat_excel_lainnya').select('id,data,created_at,batch_impor').eq('cabang_id',active.id).eq('kategori',kind).order('created_at',{ascending:false}),db.from('pengingat_excel_riwayat').select('source_row_id,status,created_at,sent_at,delivered_at,read_at,failed_reason,detail').eq('cabang_id',active.id).order('created_at',{ascending:false}).limit(3000)]);
  if(r.error){status('Gagal membaca data: '+r.error.message,true);records=[]}else records=sortByDay((r.data||[]).filter(isCurrentCategory),x=>x.data?.tanggal_jatuh_tempo);
  latestHistory=new Map();(h.data||[]).forEach(x=>{if(x.source_row_id&&!latestHistory.has(x.source_row_id))latestHistory.set(x.source_row_id,x)});
  $('#excelTemplate').value=activeConfig?.template||'';
  drawRows();
 }
 function drawRows(){
  const visibleRecords=filteredRecords();const keys=cols();$('#excelRowsHead').innerHTML='<tr><th>Aksi</th>'+(deleteMode?'<th class="excel-row-check">Pilih</th>':'')+keys.map(k=>'<th>'+esc(labels[k]||k)+'</th>').join('')+'<th>Status Pengingat</th><th>Terakhir Diingatkan</th></tr>';
  $('#excelRowsBody').innerHTML=visibleRecords.map(x=>{const h=latestHistory.get(x.id),st=h?.status||'belum';const statusLabel=st==='dibaca'?'✓✓ Dibaca':st==='sampai'?'✓✓ Diterima':st==='terkirim'?'✓ Terkirim':st==='gagal'?'Gagal':st==='pending'?'Menunggu':'Belum diingatkan';const statusColor=st==='dibaca'?'#1677df':st==='sampai'||st==='terkirim'?'#66736c':st==='gagal'?'#b42318':'#68796f';const last=h?.sent_at||h?.created_at;return '<tr><td class="excel-mobile-identity"><b>'+esc(x.data?.nama||'—')+'</b><small>'+esc(kindName+' '+categoryLabel)+'</small></td><td class="excel-mobile-actions"><div class="rh-actions"><button type="button" class="rh-action rh-send" data-send-id="'+esc(x.id)+'">Ingatkan</button><button type="button" class="rh-action rh-promise" data-promise-id="'+esc(x.id)+'">Janji Bayar</button><a class="rh-action rh-contact" target="_blank" rel="noopener" href="https://wa.me/'+esc(phone(x.data?.nomor_hp))+'">Hubungi</a></div></td>'+(deleteMode?'<td class="excel-row-check"><input type="checkbox" data-delete-id="'+esc(x.id)+'" '+(selectedDeleteIds.has(x.id)?'checked':'')+' aria-label="Pilih '+esc(x.data?.nama||'data')+'"></td>':'')+keys.map(k=>'<td>'+esc(display(k,x.data?.[k]))+'</td>').join('')+'<td><b style="color:'+statusColor+'">'+statusLabel+'</b>'+(st==='gagal'&&h?.failed_reason?'<small style="display:block;color:#b42318">'+esc(h.failed_reason)+'</small>':'')+'</td><td>'+esc(last?new Date(last).toLocaleString('id-ID'):'—')+'</td></tr>'}).join('')||'<tr><td colspan="'+(keys.length+(deleteMode?1:0)+3)+'">Belum ada data impor pada cabang ini.</td></tr>';
  $('#excelCount').textContent=visibleRecords.length.toLocaleString('id-ID')+' dari '+records.length.toLocaleString('id-ID')+' baris ditampilkan pada cabang '+active.nama+'.'+(deleteMode?' Pilih data yang akan dihapus.':'');
  
  syncDeleteControls();
 }
 function syncDeleteControls(){const count=selectedDeleteIds.size,canDelete=true;$('#excelDeleteMode').hidden=!canDelete||deleteMode||!records.length;$('#excelSelectAll').hidden=!canDelete||!deleteMode||!records.length;$('#excelDeleteSelected').hidden=!canDelete||!deleteMode;$('#excelDeleteSelected').disabled=count===0;$('#excelDeleteSelected').textContent='Hapus Terpilih ('+count.toLocaleString('id-ID')+')';$('#excelDeleteAll').hidden=!canDelete||!deleteMode||!records.length;$('#excelCancelDelete').hidden=!canDelete||!deleteMode;$('#excelDeleteConfirm').hidden=!deleteTarget;}
 function exitDeleteMode(){deleteMode=false;selectedDeleteIds.clear();deleteTarget=null;$('#excelDeleteConfirm').hidden=true;load().catch(e=>status('Gagal memuat ulang data: '+e.message,true));}
 async function deletePreviousBatches(branchId,categoryKey,currentBatch){const rows=[];for(let offset=0;;offset+=1000){const page=await db.from('pengingat_excel_lainnya').select('id,batch_impor,data').eq('cabang_id',branchId).eq('kategori',categoryKey).range(offset,offset+999);if(page.error)throw page.error;rows.push(...(page.data||[]));if(!page.data||page.data.length<1000)break;}const groups=new Map();for(const row of rows.filter(x=>isCurrentCategory(x)&&x.batch_impor!==currentBatch)){const key=row.batch_impor||'__tanpa_batch__';if(!groups.has(key))groups.set(key,[]);groups.get(key).push(row.id)}for(const [batch,ids] of groups){for(let i=0;i<ids.length;i+=250){let q=db.from('pengingat_excel_lainnya').delete().eq('cabang_id',branchId).eq('kategori',categoryKey);q=batch==='__tanpa_batch__'?q.is('batch_impor',null):q.eq('batch_impor',batch);const result=await q.in('id',ids.slice(i,i+250));if(result.error)throw result.error;}}return rows.length;}
 async function deleteByBatches(target){const b=selectedBranch();let targets;if(target.all){targets=[];for(let offset=0;;offset+=1000){const page=await db.from('pengingat_excel_lainnya').select('id,batch_impor,data').eq('cabang_id',b.id).eq('kategori',kind).range(offset,offset+999);if(page.error)throw page.error;targets.push(...(page.data||[]));if(!page.data||page.data.length<1000)break;}targets=targets.filter(isCurrentCategory);}else targets=records.filter(x=>target.ids.includes(x.id));const groups=new Map();for(const row of targets){const key=row.batch_impor||'__tanpa_batch__';if(!groups.has(key))groups.set(key,[]);groups.get(key).push(row.id)}let deleted=0;for(const [batch,rowIds] of groups){for(let i=0;i<rowIds.length;i+=250){let q=db.from('pengingat_excel_lainnya').delete().eq('cabang_id',b.id).eq('kategori',kind);q=batch==='__tanpa_batch__'?q.is('batch_impor',null):q.eq('batch_impor',batch);const chunk=rowIds.slice(i,i+250);const res=await q.in('id',chunk);if(res.error)throw res.error;deleted+=chunk.length;}}return deleted;}
 function showCachedQuota(){const el=$('#excelQuota'),cached=fonnteQuotaCache.get(selectedBranch().id);if(!cached){el.textContent='Belum diperiksa';return}if(cached.error){el.textContent='Gagal diperbarui';return}const data=cached.data;el.textContent=data?.ok?(data.sisa_kuota??'—').toLocaleString?.('id-ID')??String(data.sisa_kuota):data?.message||'Tidak tersedia';}
 async function refreshQuota(){const branchId=selectedBranch().id,el=$('#excelQuota');el.textContent='Memeriksa…';try{const {data,error}=await db.rpc('ambil_kuota_fonnte',{p_cabang_id:branchId});if(error)throw error;fonnteQuotaCache.set(branchId,{data,error:null});showCachedQuota();}catch(error){fonnteQuotaCache.set(branchId,{data:null,error});el.textContent='Gagal diperbarui';console.error('Pemeriksaan kuota Fonnte:',error);}}
 let promiseTarget=null;
 $('#excelRefreshQuota').onclick=refreshQuota;
 $('#excelPromiseCancel').onclick=()=>{$('#excelPromiseModal').hidden=true;promiseTarget=null};
 $('#excelPromiseSave').onclick=async()=>{if(!promiseTarget)return;const date=$('#excelPromiseDate').value;if(!date){status('Pilih tanggal janji bayar terlebih dahulu.',true);return}const btn=$('#excelPromiseSave');btn.disabled=true;const {data,error}=await db.rpc('buat_janji_bayar_excel',{p_cabang_id:selectedBranch().id,p_source_row_id:promiseTarget.id,p_tanggal_janji:date});btn.disabled=false;if(error){status('Janji bayar gagal disimpan: '+error.message,true);return}$('#excelPromiseModal').hidden=true;promiseTarget=null;status('Janji bayar berhasil dicatat. Pengingat otomatis dijadwalkan H-1.');}
 $('#excelRowsBody').addEventListener('click',async e=>{const send=e.target.closest('[data-send-id]'),promise=e.target.closest('[data-promise-id]');if(promise){promiseTarget=records.find(x=>x.id===promise.dataset.promiseId);if(!promiseTarget)return;$('#excelPromiseName').textContent=promiseTarget.data?.nama||'Anggota';$('#excelPromiseDate').min=today();$('#excelPromiseDate').value='';$('#excelPromiseModal').hidden=false;return}if(send){const row=records.find(x=>x.id===send.dataset.sendId);if(!row)return;try{const preview=await buildReminderPreview(db,selectedBranch().id,user.id,{...row,kategori:kind});const approved=await showReminderPreview(preview);if(!approved)return;send.disabled=true;send.textContent='Mengirim…';const {error}=await db.rpc('kirim_pengingat_excel',{p_cabang_id:selectedBranch().id,p_source_row_id:row.id});if(error)throw error;status('Permintaan pengingat dikirim ke Fonnte. Status akan diperbarui setelah callback.');await load()}catch(error){send.disabled=false;send.textContent='Ingatkan';status('Pengingat gagal dikirim: '+(error.message||String(error)),true)}}});
 $('#excelDeleteMode').onclick=()=>{deleteMode=true;selectedDeleteIds.clear();load()};
  $('#excelDataSearch').addEventListener('input',drawRows);['excelDataDateFrom','excelDataDateTo'].forEach(id=>$('#'+id).addEventListener('change',drawRows));
 $('#excelCancelDelete').onclick=exitDeleteMode;
 $('#excelSelectAll').onclick=()=>{filteredRecords().forEach(x=>selectedDeleteIds.add(x.id));load()};
 $('#excelRowsBody').addEventListener('change',e=>{const el=e.target.closest('[data-delete-id]');if(!el)return;if(el.checked)selectedDeleteIds.add(el.dataset.deleteId);else selectedDeleteIds.delete(el.dataset.deleteId);syncDeleteControls()});
 $('#excelDeleteSelected').onclick=()=>{if(!selectedDeleteIds.size)return;deleteTarget={ids:[...selectedDeleteIds],all:false};$('#excelDeleteConfirm').hidden=false;$('#excelDeleteConfirm').innerHTML='<b>Konfirmasi penghapusan</b><p>Anda akan menghapus '+deleteTarget.ids.length.toLocaleString('id-ID')+' data terpilih dari '+(kind==='jatuh_tempo'?'Jatuh Tempo':'Tunggakan')+' → '+(category==='mgb'?'MGB':'Lain-lainnya')+' pada cabang '+esc(selectedBranch().nama)+'.</p><div class="excel-actions"><button type="button" id="excelConfirmDelete">Ya, Hapus Data</button><button type="button" class="secondary" id="excelDismissDelete">Jangan Hapus</button></div>';bindDeleteConfirmation()};
 $('#excelDeleteAll').onclick=()=>{if(!records.length)return;deleteTarget={ids:records.map(x=>x.id),all:true};$('#excelDeleteConfirm').hidden=false;$('#excelDeleteConfirm').innerHTML='<b>Konfirmasi Hapus Semua</b><p>Seluruh '+deleteTarget.ids.length.toLocaleString('id-ID')+' data pada '+(kind==='jatuh_tempo'?'Jatuh Tempo':'Tunggakan')+' → '+(category==='mgb'?'MGB':'Lain-lainnya')+' di cabang '+esc(selectedBranch().nama)+' akan dihapus. Data pada tab, kelompok, dan cabang lain tetap aman.</p><div class="excel-actions"><button type="button" id="excelConfirmDelete">Ya, Hapus Semua</button><button type="button" class="secondary" id="excelDismissDelete">Jangan Hapus</button></div>';bindDeleteConfirmation()};
 function bindDeleteConfirmation(){$('#excelConfirmDelete').onclick=async()=>{const target=deleteTarget;if(!target?.ids.length)return;const btn=$('#excelConfirmDelete');btn.disabled=true;btn.textContent='Menghapus batch…';try{const n=await deleteByBatches(target);status('Berhasil menghapus '+n.toLocaleString('id-ID')+' data '+(category==='mgb'?'MGB':'Lain-lainnya')+' dalam batch. Data kategori dan cabang lain tetap aman.');deleteMode=false;selectedDeleteIds.clear();deleteTarget=null;await load()}catch(err){status('Penghapusan batch gagal: '+err.message,true);btn.disabled=false;btn.textContent='Coba Hapus Lagi'}};$('#excelDismissDelete').onclick=()=>{deleteTarget=null;$('#excelDeleteConfirm').hidden=true;};}
 async function setKind(next){kind=category==='mgb'?'jatuh_tempo':next;pending=null;deleteMode=false;selectedDeleteIds.clear();deleteTarget=null;$('#excelPreviewCard').hidden=true;$('#excelKindJatuh').classList.toggle('active',kind==='jatuh_tempo');$('#excelKindTunggakan').classList.toggle('active',kind==='tunggakan');status('');await loadConfig();await load()}
 $('#excelBranch').value=active.id;$('#excelBranch').onchange=async()=>{pending=null;deleteMode=false;selectedDeleteIds.clear();deleteTarget=null;$('#excelPreviewCard').hidden=true;await loadConfig();await load();showCachedQuota();};
 $('#excelKindJatuh').onclick=()=>setKind('jatuh_tempo');$('#excelKindTunggakan').onclick=()=>setKind('tunggakan');
 function closeModal(cardId,buttonId,toggleId,label){$(cardId).hidden=true;$(toggleId).setAttribute('aria-expanded','false');$(toggleId).textContent=label;}
 $('#excelCloseConfig').onclick=()=>closeModal('#excelConfigCard','#excelCloseConfig','#excelToggleConfig','⚙️ Pengaturan Konfigurasi');
 $('#excelCloseTemplate').onclick=()=>closeModal('#excelTemplateCard','#excelCloseTemplate','#excelToggleTemplate','💬 Format Pesan WhatsApp');
 $('#excelToggleConfig').onclick=()=>{const open=$('#excelConfigCard').hidden;$('#excelConfigCard').hidden=!open;$('#excelToggleConfig').setAttribute('aria-expanded',String(open));$('#excelToggleConfig').textContent=open?'✕ Tutup Pengaturan Konfigurasi':'⚙️ Pengaturan Konfigurasi';};
 $('#excelToggleTemplate').onclick=()=>{const open=$('#excelTemplateCard').hidden;$('#excelTemplateCard').hidden=!open;$('#excelToggleTemplate').setAttribute('aria-expanded',String(open));$('#excelToggleTemplate').textContent=open?'✕ Tutup Format Pesan':'💬 Format Pesan WhatsApp';};
 $('#excelSaveConfig').onclick=saveConfig;$('#excelResetConfig').onclick=async()=>{const cfg=defaultConfig();$('#cfgHeaderRow').value=cfg.headerRow;$('#cfgStartRow').value=cfg.startRow;root.querySelectorAll('[data-config-field]').forEach(el=>el.value=cfg.columns[el.dataset.configField]||'');await saveConfig()};
 $('#excelAddUpload').onclick=()=>{importMode='add';$('#excelFile').click()};
 $('#excelReplaceUpload').onclick=()=>{importMode='replace';$('#excelFile').click()};
 $('#excelFile').onchange=async e=>{const f=e.target.files?.[0];e.target.value='';if(!f)return;try{pending=await parseFile(f);const keys=cols();$('#excelSummary').textContent=pending.length.toLocaleString('id-ID')+' baris terbaca dari '+f.name+'. '+(importMode==='add'?'Mode TAMBAH DATA: semua baris ditambahkan tanpa deduplikasi.':'Mode GANTI DATA: data lama kategori ini akan diganti setelah Excel baru berhasil disimpan.')+' Periksa pratinjau sebelum menyimpan.';$('#excelPreviewHead').innerHTML='<tr>'+keys.map(k=>'<th>'+esc(labels[k]||k)+'</th>').join('')+'</tr>';$('#excelPreviewBody').innerHTML=pending.slice(0,30).map(d=>'<tr>'+keys.map(k=>'<td>'+esc(display(k,d[k]))+'</td>').join('')+'</tr>').join('')+(pending.length>30?'<tr><td colspan="'+keys.length+'">… dan '+(pending.length-30)+' baris lainnya</td></tr>':'');$('#excelPreviewCard').hidden=false;status('File berhasil dibaca. Data lama tetap aman sampai Anda menekan Simpan.')}catch(err){pending=null;$('#excelPreviewCard').hidden=true;status(err.message||'File Excel gagal dibaca.',true)}};
  function cancelImport(){pending=null;$('#excelPreviewCard').hidden=true;$('#excelImportConfirm').hidden=true;status('Impor dibatalkan. Data sebelumnya tidak berubah.')}
  $('#excelCancel').onclick=cancelImport;$('#excelPreviewClose').onclick=cancelImport;
  $('#excelConfirm').onclick=()=>{if(!pending?.length)return;const b=selectedBranch();$('#excelImportConfirmText').textContent=(importMode==='add'?'Tambahkan ':'Ganti seluruh data dengan ')+pending.length.toLocaleString('id-ID')+' baris untuk '+b.nama+' – '+(kind==='jatuh_tempo'?'Jatuh Tempo':'Tunggakan')+' '+categoryLabel+'? '+(importMode==='add'?'Semua baris ditambahkan, termasuk anggota dengan nama atau nomor yang sama karena akad berbeda.':'Data lama pada kategori dan jenis ini akan dihapus setelah Excel baru berhasil disimpan. Kategori dan jenis lain tetap aman.');$('#excelImportConfirm').hidden=false};
  $('#excelImportConfirmNo').onclick=()=>{$('#excelImportConfirm').hidden=true};
  $('#excelImportConfirmYes').onclick=async()=>{if(!pending?.length)return;$('#excelImportConfirm').hidden=true;const b=selectedBranch(),btn=$('#excelConfirm');btn.disabled=true;btn.textContent=importMode==='add'?'Menambahkan…':'Mengganti…';const batch=crypto.randomUUID();const payload=pending.map(data=>({cabang_id:b.id,owner_id:user.id,kategori:kind,batch_impor:batch,data:{...data,_produk:category}}));let error=null;for(let i=0;i<payload.length;i+=250){const res=await db.from('pengingat_excel_lainnya').insert(payload.slice(i,i+250));if(res.error){error=res.error;break}}if(error){await db.from('pengingat_excel_lainnya').delete().eq('cabang_id',b.id).eq('kategori',kind).eq('batch_impor',batch);status('Penyimpanan gagal. Batch baru dibatalkan dan data lama tetap aman: '+error.message,true)}else if(importMode==='replace'){let cleanupError=null;try{await deletePreviousBatches(b.id,kind,batch)}catch(e){cleanupError=e}if(cleanupError)status('Excel baru tersimpan, tetapi sebagian data lama belum terhapus. Riwayat belum direset. Periksa kembali: '+cleanupError.message,true);else{const reset=await db.rpc('reset_riwayat_pengingat_cabang',{p_cabang_id:b.id});if(reset.error)status('Data Excel berhasil diganti, tetapi riwayat cabang gagal dikosongkan: '+reset.error.message,true);else status('Berhasil mengganti data '+categoryLabel+' · '+(kind==='tunggakan'?'Tunggakan':'Jatuh Tempo')+' dengan '+pending.length+' baris. Seluruh riwayat WhatsApp dan Janji Bayar pada cabang ini telah dikosongkan. Cabang lain tetap aman.')}}else status('Berhasil menambahkan '+pending.length+' baris ke '+categoryLabel+' · '+(kind==='tunggakan'?'Tunggakan':'Jatuh Tempo')+'. Data sebelumnya tetap dipertahankan, termasuk akad anggota yang sama.');btn.disabled=false;btn.textContent='Simpan data cabang ini';pending=null;$('#excelPreviewCard').hidden=true;await load()};
 $('#excelSaveTemplate').onclick=async()=>{const b=selectedBranch(),value=$('#excelTemplate').value,cfg={...(activeConfig||defaultConfig()),template:value};const {error}=await db.from('pengingat_excel_konfigurasi').upsert({cabang_id:b.id,owner_id:user.id,produk:category,jenis:kind,konfigurasi:cfg,updated_at:new Date().toISOString()},{onConflict:'cabang_id,produk,jenis'});if(!error){activeConfig=cfg;status('Format pesan '+categoryLabel+' · '+(kind==='jatuh_tempo'?'Jatuh Tempo':'Tunggakan')+' berhasil disimpan untuk cabang '+b.nama+'.');closeModal('#excelTemplateCard','#excelCloseTemplate','#excelToggleTemplate','💬 Format Pesan WhatsApp')}else status('Gagal menyimpan format pesan: '+error.message,true)};
$('#excelKindTunggakan').hidden=category==='mgb';await loadConfig();await load();showCachedQuota();
}

export async function renderReport(db,root,user,branch,page='whatsapp',branches=[]){
 const isPromise=page==='promise';
 const branchId=branch?.id;
 root.innerHTML=cardStyle+`<section class="reminder-home-card"><div class="eyebrow">LAPORAN PENGIRIMAN</div><h2>Laporan Pengingat</h2><div id="reportHistoryPanel"><p class="reminder-home-muted">Riwayat pengiriman WhatsApp dari sistem lama dan pengingat Excel.</p><div class="reminder-home-scroll"><table class="reminder-home-table"><thead><tr><th>Waktu</th><th>Nama</th><th>Nomor HP</th><th>Jatuh Tempo</th><th>Status</th><th>Catatan</th></tr></thead><tbody id="rhHistory"><tr><td colspan="6">Memuat riwayat…</td></tr></tbody></table></div></div><div id="reportPromisePanel" hidden>
 <style>
 .promise-template-modal[hidden]{display:none!important}.promise-template-modal{position:fixed;z-index:11080;inset:0;display:grid;place-items:center;padding:16px;background:rgba(12,31,21,.62);backdrop-filter:blur(5px)}
 .promise-template-card{width:min(620px,100%);max-height:calc(100dvh - 32px);overflow:auto;background:#fff;border:1px solid #dce9df;border-radius:18px;padding:20px;box-shadow:0 22px 70px #0005;color:#20372b}
 .promise-template-card textarea{display:block;width:100%;min-height:170px;box-sizing:border-box;padding:12px;border:1px solid #dce6de;border-radius:10px;font:14px/1.6 Arial;resize:vertical}
 .promise-template-actions{display:flex;gap:9px;justify-content:flex-end;margin-top:14px}.promise-template-actions button{min-height:42px;border-radius:10px;padding:10px 15px;font-weight:750}
 .promise-template-card select{display:block;width:100%;padding:11px;border:1px solid #dce6de;border-radius:10px;background:#fff;margin-top:6px}
 @media(max-width:520px){.promise-template-card{padding:15px;border-radius:15px}.promise-template-actions{flex-direction:column}.promise-template-actions button{width:100%}}
 </style>
 <div class="excel-actions"><button type="button" id="openPromiseTemplate" class="secondary">💬 Format Pesan Janji Bayar</button></div>
 <div class="promise-template-modal" id="promiseTemplateModal" hidden role="dialog" aria-modal="true" aria-labelledby="promiseTemplateTitle">
  <section class="promise-template-card">
   <div style="display:flex;align-items:center;justify-content:space-between;gap:12px"><div><div class="eyebrow">FORMAT PESAN WHATSAPP CABANG</div><h3 id="promiseTemplateTitle" style="margin:7px 0 4px">Format Pesan Janji Bayar</h3></div><button type="button" id="closePromiseTemplate" class="secondary" aria-label="Tutup popup">✕</button></div>
   <p class="reminder-home-muted">Format ini hanya digunakan untuk pengingat Janji Bayar H-1. Setiap cabang menyimpan formatnya sendiri. Gunakan variabel {nama}, {no_rekening}, {alamat}, {jenis_barang}, {tanggal_transaksi}, dan {tanggal_janji}.</p>
   <label class="excel-field">Cabang<select id="promiseTemplateBranch"></select></label>
   <label class="excel-field">Isi format pesan<textarea id="promiseTemplateText" rows="7" placeholder="Tempel atau tulis format pesan WhatsApp Janji Bayar…"></textarea></label>
   <p class="reminder-home-muted" id="promiseTemplateStatus" aria-live="polite">Format tersimpan akan dimuat sesuai cabang yang dipilih.</p>
   <div class="promise-template-actions"><button type="button" id="savePromiseTemplate">Simpan Format Pesan</button><button type="button" id="cancelPromiseTemplate" class="secondary">Batal</button></div>
  </section>
 </div>
 <p class="reminder-home-muted">Riwayat semua janji bayar dan status pesan pengingat H-1.</p><div class="reminder-home-scroll"><table class="reminder-home-table"><thead><tr><th>Tanggal Dicatat</th><th>Nama</th><th>Janji Bayar</th><th>Tanggal Pembayaran</th><th>Status Janji</th><th>Status WhatsApp</th><th>Waktu Kirim</th><th>Aksi</th></tr></thead><tbody id="rhPromises"><tr><td colspan="6">Memuat janji bayar…</td></tr></tbody></table></div></div></section>`;
 root.insertAdjacentHTML('beforeend',`<style>.promise-row-actions{display:flex;gap:6px;min-width:190px}.promise-row-actions button{border:1px solid #dce8df;border-radius:8px;padding:7px 9px;background:#e9f5ed;color:#17613d;font-weight:750;cursor:pointer}.promise-row-actions button.secondary{background:#fff7e8;color:#855514;border-color:#f0e1c1}.promise-action-modal[hidden]{display:none!important}.promise-action-modal{position:fixed;z-index:12000;inset:0;background:#10251bb8;display:grid;place-items:center;padding:16px}.promise-action-card{width:min(420px,100%);background:#fff;border-radius:16px;padding:19px;box-shadow:0 20px 70px #0004}.promise-action-card input{display:block;width:100%;box-sizing:border-box;padding:12px;border:1px solid #dce8df;border-radius:9px;margin-top:7px}.promise-action-buttons{display:flex;gap:8px;margin-top:14px}.promise-action-buttons button{flex:1;min-height:42px;border-radius:9px;border:1px solid #dce8df;font-weight:750}.promise-action-buttons button:first-child{background:#176b48;color:#fff}</style><div class="promise-action-modal" id="promiseActionModal" hidden><section class="promise-action-card" role="dialog" aria-modal="true"><h3 id="promiseActionTitle">Catat Tanggal</h3><p id="promiseActionName" class="reminder-home-muted"></p><label class="excel-field" id="promiseActionLabel">Tanggal<input id="promiseActionDate" type="date"></label><p id="promiseActionError" class="excel-note error" hidden></p><div class="promise-action-buttons"><button type="button" id="promiseActionSave">Simpan</button><button type="button" class="secondary" id="promiseActionCancel">Batal</button></div></section></div>`);
 enableMouseDragScroll(root);
 const $=x=>root.querySelector(x);
 $('#reportHistoryPanel').hidden=isPromise;$('#reportPromisePanel').hidden=!isPromise;
 const [legacy,current,promises]=await Promise.all([
  db.from('pengingat_anggota_riwayat').select('created_at,dikirim_pada,nama,nomor_hp,tanggal_jatuh_tempo,status,detail').eq('cabang_id',branchId).order('created_at',{ascending:false}).limit(300),
  db.from('pengingat_excel_riwayat').select('created_at,sent_at,nama,nomor_hp,tanggal_jatuh_tempo,tanggal_janji,promise_id,status,detail,failed_reason,jenis,delivered_at,read_at').eq('cabang_id',branchId).order('created_at',{ascending:false}).limit(500),
  db.from('pengingat_excel_janji_bayar').select('id,source_row_id,produk,kategori,data_snapshot,nama,nomor_hp,tanggal_janji,tanggal_pembayaran,status,created_at').eq('cabang_id',branchId).order('created_at',{ascending:false}).limit(1000)
 ]);
 const statusIcon=x=>x==='dibaca'?'<b style="color:#1677df">✓✓ Dibaca</b>':x==='sampai'?'<b style="color:#66736c">✓✓ Diterima</b>':x==='terkirim'?'<b style="color:#66736c">✓ Terkirim</b>':x==='gagal'?'<b style="color:#b42318">Gagal</b>':x==='pending'||x==='queued'?'Menunggu':'—';
 const body=$('#rhHistory');
 if(legacy.error&&current.error)body.innerHTML='<tr><td colspan="6">'+esc(legacy.error.message||current.error.message)+'</td></tr>';
 else {
  const rows=sortByDay([...(legacy.data||[]).map(x=>({...x,jenis:'otomatis'})),...(current.data||[])],x=>x.sent_at||x.dikirim_pada||x.created_at);
  body.innerHTML=rows.map(x=>'<tr><td>'+esc(new Date(x.sent_at||x.dikirim_pada||x.created_at).toLocaleString('id-ID'))+'</td><td>'+esc(x.nama)+'</td><td>'+esc(x.nomor_hp)+'</td><td>'+dateId(x.tanggal_jatuh_tempo)+'</td><td>'+statusIcon(x.status)+'</td><td>'+esc(x.failed_reason||x.detail||x.jenis||'—')+'</td></tr>').join('')||'<tr><td colspan="6">Belum ada riwayat pengiriman.</td></tr>';
 }
 const historyPromise=current.data||[];
 const promiseBody=$('#rhPromises');
 let promiseActionMode=null,promiseActionTarget=null;
 const actionModal=$('#promiseActionModal'),actionDate=$('#promiseActionDate');
 const closePromiseAction=()=>{actionModal.hidden=true;promiseActionMode=null;promiseActionTarget=null;$('#promiseActionError').hidden=true};
 $('#promiseActionCancel').onclick=closePromiseAction;
 promiseBody.addEventListener('click',e=>{const paid=e.target.closest('[data-paid-id]'),next=e.target.closest('[data-next-id]');if(!paid&&!next)return;promiseActionTarget=(promises.data||[]).find(p=>p.id===(paid?.dataset.paidId||next?.dataset.nextId));if(!promiseActionTarget)return;promiseActionMode=paid?'paid':'next';$('#promiseActionTitle').textContent=paid?'Catat Pembayaran':'Catat Janji Bayar Berikutnya';$('#promiseActionName').textContent=promiseActionTarget.nama+' · '+promiseActionTarget.nomor_hp;$('#promiseActionLabel').firstChild.textContent=paid?'Tanggal pembayaran':'Tanggal janji berikutnya';actionDate.value=paid?(promiseActionTarget.tanggal_pembayaran||today()):'';actionDate.min=paid?'':today();$('#promiseActionSave').textContent=paid?'Simpan Pembayaran':'Simpan Janji';actionModal.hidden=false});
 $('#promiseActionSave').onclick=async()=>{if(!promiseActionTarget||!promiseActionMode)return;const mode=promiseActionMode,date=actionDate.value;if(!date){$('#promiseActionError').textContent='Pilih tanggal terlebih dahulu.';$('#promiseActionError').hidden=false;return}const btn=$('#promiseActionSave');btn.disabled=true;btn.textContent='Menyimpan…';try{const rpc=mode==='paid'?'catat_pembayaran_janji_bayar':'buat_janji_bayar_lanjutan';const args=mode==='paid'?{p_promise_id:promiseActionTarget.id,p_tanggal_pembayaran:date}:{p_promise_id:promiseActionTarget.id,p_tanggal_janji:date};const {error}=await db.rpc(rpc,args);if(error)throw error;closePromiseAction();await renderReport(db,root,user,branch,page,branches)}catch(err){$('#promiseActionError').textContent=err.message||String(err);$('#promiseActionError').hidden=false}finally{btn.disabled=false;btn.textContent='Simpan'}};
  const promiseBody=$('#rhPromises');
 if(promises.error)promiseBody.innerHTML='<tr><td colspan="6">'+esc(promises.error.message)+'</td></tr>';
 else promiseBody.innerHTML=sortByDay(promises.data||[],p=>p.tanggal_janji).map(p=>{const h=historyPromise.find(x=>x.promise_id===p.id)||null;return '<tr><td>'+esc(new Date(p.created_at).toLocaleDateString('id-ID'))+'</td><td>'+esc(p.nama)+'<small style="display:block">'+esc(p.nomor_hp)+'</small></td><td>'+dateId(p.tanggal_janji)+'</td><td>'+dateId(p.tanggal_pembayaran)+'</td><td>'+esc(p.status==='aktif'?'Aktif':p.status==='terpenuhi'?'Terpenuhi':'Digantikan')+'</td><td>'+statusIcon(h?.status)+'</td><td>'+esc(h?.sent_at?new Date(h.sent_at).toLocaleString('id-ID'):'Belum dikirim')+'</td><td><div class="promise-row-actions"><button type="button" data-paid-id="'+esc(p.id)+'">'+(p.status==='terpenuhi'?'Ubah Tanggal Bayar':'Sudah Bayar')+'</button><button type="button" class="secondary" data-next-id="'+esc(p.id)+'">Janji Bayar</button></div></td></tr>'}).join('')||'<tr><td colspan="8">Belum ada janji bayar yang dicatat.</td></tr>';

 const fixedBranch=user?.app_metadata?.cabang_id||null;
 const templateBranches=(branches||[]).filter(b=>!fixedBranch||b.id===fixedBranch);
 const branchOptions=templateBranches.length?templateBranches:(branch?[branch]:[]);
 $('#promiseTemplateBranch').innerHTML=branchOptions.map(b=>'<option value="'+esc(b.id)+'">'+esc(b.nama)+'</option>').join('');
 const templateModal=$('#promiseTemplateModal'),templateBranch=$('#promiseTemplateBranch'),templateText=$('#promiseTemplateText'),templateStatus=$('#promiseTemplateStatus');
 async function loadPromiseTemplate(){
  const id=templateBranch.value;
  if(!id){templateStatus.textContent='Cabang tidak tersedia untuk akun ini.';templateText.value='';return}
  templateStatus.textContent='Memuat format pesan…';
  const {data,error}=await db.from('pengingat_excel_konfigurasi').select('konfigurasi').eq('cabang_id',id).eq('owner_id',user.id).eq('produk','janji_bayar').eq('jenis','janji_bayar').maybeSingle();
  if(error){templateStatus.textContent='Gagal memuat format: '+error.message;return}
  templateText.value=data?.konfigurasi?.template||'';
  const selected=branchOptions.find(b=>b.id===id);
  templateStatus.textContent=data?.konfigurasi?.template?'Format cabang '+(selected?.nama||'terpilih')+' berhasil dimuat.':'Belum ada format untuk cabang '+(selected?.nama||'terpilih')+'.';
 }
 const closePromiseTemplate=()=>{templateModal.hidden=true};
 $('#openPromiseTemplate').onclick=async()=>{templateModal.hidden=false;await loadPromiseTemplate()};
 $('#closePromiseTemplate').onclick=closePromiseTemplate;$('#cancelPromiseTemplate').onclick=closePromiseTemplate;
 templateBranch.onchange=loadPromiseTemplate;
 templateModal.addEventListener('click',e=>{if(e.target===templateModal)closePromiseTemplate()});
 $('#savePromiseTemplate').onclick=async()=>{
  const id=templateBranch.value,value=templateText.value;
  if(!id){templateStatus.textContent='Pilih cabang terlebih dahulu.';return}
  if(!value.trim()){templateStatus.textContent='Format pesan belum diisi. Isi format sebelum menyimpan.';return}
  const btn=$('#savePromiseTemplate');btn.disabled=true;btn.textContent='Menyimpan…';
  const {error}=await db.from('pengingat_excel_konfigurasi').upsert({cabang_id:id,owner_id:user.id,produk:'janji_bayar',jenis:'janji_bayar',konfigurasi:{template:value},updated_at:new Date().toISOString()},{onConflict:'cabang_id,produk,jenis'});
  btn.disabled=false;btn.textContent='Simpan Format Pesan';
  if(error){templateStatus.textContent='Gagal menyimpan format: '+error.message;return}
  const selected=branchOptions.find(b=>b.id===id);
  templateStatus.textContent='Format pesan Janji Bayar berhasil disimpan untuk cabang '+(selected?.nama||'terpilih')+'.';closePromiseTemplate();
 };

}
export { renderBranchSettings };
