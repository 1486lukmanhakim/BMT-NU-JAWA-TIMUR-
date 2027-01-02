import { showAlert, showWhatsAppPreview, showPrompt } from './dialogs.js';
import { renderBranchSettings } from './finance.js?v=20270102-rekening';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const integerNominal = value => {
 if(value===null||value===undefined||String(value).trim()==='')return null;
 if(typeof value==='number')return Number.isFinite(value)?Math.trunc(value):null;
 let raw=String(value).trim().replace(/\s/g,'').replace(/Rp/gi,'').replace(/[^0-9,.-]/g,'');
 if(!raw||!/[0-9]/.test(raw))return null;
 const comma=raw.lastIndexOf(','),dot=raw.lastIndexOf('.');
 let decimal=-1;
 if(comma>=0&&dot>=0){
  decimal=Math.max(comma,dot);
 }else if(comma>=0||dot>=0){
  const last=Math.max(comma,dot),tail=raw.length-last-1;
  const count=(raw.match(/[,.]/g)||[]).length;
  const digitsBefore=(raw.slice(0,last).match(/\d/g)||[]).length;
  if(tail>0&&!(tail===3&&(count>1||digitsBefore<=3)))decimal=last;
 }
 let whole=decimal>=0?raw.slice(0,decimal):raw;
 whole=whole.replace(/[,.]/g,'');
 const sign=whole.startsWith('-')?-1:1,digits=whole.replace(/\D/g,'');
 if(!digits)return 0;
 const amount=Number(digits)*sign;
 return Number.isFinite(amount)?amount:null;
};
const formatNominal = value => {
 const amount=integerNominal(value);
 return amount===null?'':amount.toLocaleString('id-ID',{maximumFractionDigits:0});
};
const formatTanggalLengkap = value => {
 if(value===null||value===undefined||String(value).trim()==='')return '';
 const raw=String(value).trim();
 let match=raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:T.*)?$/);
 if(match){
  const [,year,month,day]=match;
  return new Date(Date.UTC(Number(year),Number(month)-1,Number(day))).toLocaleDateString('id-ID',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});
 }
 match=raw.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
 if(match){
  const [,day,month,year]=match;
  return new Date(Date.UTC(Number(year),Number(month)-1,Number(day))).toLocaleDateString('id-ID',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});
 }
 const parsed=new Date(raw);
 return Number.isNaN(parsed.getTime())?raw:parsed.toLocaleDateString('id-ID',{day:'numeric',month:'long',year:'numeric',timeZone:'Asia/Jakarta'});
};
const dateId = v => v ? new Date(String(v).slice(0,10)+'T00:00:00').toLocaleDateString('id-ID',{day:'2-digit',month:'long',year:'numeric'}) : '—';
const dayNumber=v=>{const s=String(v??'').slice(0,10),m=s.match(/^\d{4}-\d{2}-(\d{2})$/);if(m)return Number(m[1]);const d=new Date(v);return Number.isNaN(d.getTime())?99:d.getDate()};
const sortByDay=(rows,getDate)=>[...(rows||[])].sort((a,b)=>dayNumber(getDate(a))-dayNumber(getDate(b)));
const today = () => { const d=new Date(); return new Date(d-d.getTimezoneOffset()*60000).toISOString().slice(0,10); };
const paymentKey = (branchId,product,kategori,data) => [branchId,product||'personal',kategori||'',String(data?.no_rekening||'').trim(),String(data?.tanggal_jatuh_tempo||'').slice(0,10)].join('|');
const dayOnly = value => { const s=String(value??'').slice(0,10),m=s.match(/^\d{4}-\d{2}-(\d{2})$/); return m?Number(m[1]):0; };
async function changeMemberPhone(db,branchId,row){
 const current=String(row?.data?.nomor_hp||'');
 const entered=await showPrompt('Masukkan nomor WhatsApp baru untuk anggota ini.',current,{title:'Ganti Nomor WhatsApp',placeholder:'Contoh: 081234567890',type:'tel'});
 if(entered===null||entered===undefined)return false;
 let value=String(entered).replace(/\D/g,'');
 if(value.startsWith('00'))value=value.slice(2);
 if(value.startsWith('0'))value='62'+value.slice(1);
 else if(value&&!value.startsWith('62'))value='62'+value;
 if(!/^62[0-9]{8,13}$/.test(value)){
  await showAlert('Nomor WhatsApp tidak valid. Gunakan nomor aktif dengan format Indonesia, misalnya 08xxxxxxxxxx.',{title:'Nomor Tidak Valid',kind:'warning'});
  return false;
 }
 const updatedData={...(row.data||{}),nomor_hp:value};
 const {data:saved,error}=await db.from('pengingat_excel_lainnya')
  .update({data:updatedData})
  .eq('id',row.id).eq('cabang_id',branchId)
  .select('id,data').maybeSingle();
 if(error){await showAlert('Nomor WhatsApp gagal diperbarui: '+error.message,{title:'Gagal Mengganti Nomor',kind:'error'});return false}
 if(!saved?.id){await showAlert('Database belum mengonfirmasi perubahan nomor. Silakan muat ulang data dan periksa kembali.',{title:'Perubahan Belum Terkonfirmasi',kind:'warning'});return false}
 const confirmedData=saved.data&&typeof saved.data==='object'?saved.data:updatedData;
 // Mutasi objek data yang sama agar tabel Dashboard, Personal, MGB, Lasisma,
 // dan laporan yang memakai baris sumber ini langsung melihat nomor terbaru.
 if(row.data&&typeof row.data==='object')Object.assign(row.data,confirmedData,{nomor_hp:confirmedData.nomor_hp||value});
 else row.data={...confirmedData,nomor_hp:confirmedData.nomor_hp||value};
 const savedPhone=String(row.data.nomor_hp||value);
 await showAlert('Nomor WhatsApp anggota berhasil diperbarui menjadi '+savedPhone+'. Tampilan langsung diperbarui.',{title:'Nomor Berhasil Diperbarui',kind:'success'});
 return true;
}

// Cache kuota hanya berlaku selama sesi halaman. Pemeriksaan Fonnte dilakukan
// secara manual melalui tombol muat ulang, bukan saat halaman/menu dibuka.
const fonnteQuotaCache = new Map();

const waitMs=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function waitExcelResponse(db,branchId,riwayatId){
 let latest=null;
 for(let attempt=0;attempt<12;attempt++){
  const {data,error}=await db.rpc('status_pengingat_excel',{p_cabang_id:branchId,p_riwayat_id:riwayatId});
  if(error)throw error;
  latest=data;
  if(data?.status&&data.status!=='pending')return data;
  await waitMs(900);
 }
 return latest;
}
async function readQuotaStatus(db,branchId){
 let latest=null;
 for(let attempt=0;attempt<10;attempt++){
  const {data,error}=await db.rpc('status_kuota_fonnte',{p_cabang_id:branchId});
  if(error)throw error;
  latest=data;
  if(!data?.refreshing)return data;
  await waitMs(900);
 }
 return latest;
}

async function buildReminderPreview(db,branchId,userId,row){
 const data=row?.data||{},product=data._produk||'lainnya',kategori=row.kategori||'jatuh_tempo';
 let template='';
 const {data:cfg,error}=await db.from('pengingat_excel_konfigurasi').select('konfigurasi').eq('cabang_id',branchId).eq('produk',product).eq('jenis',kategori).maybeSingle();
 if(error)throw error;template=cfg?.konfigurasi?.template||'';
 if(!String(template).trim()&&product==='lainnya'){
  const {data:personalCfg,error:personalError}=await db.from('pengingat_excel_konfigurasi').select('konfigurasi').eq('cabang_id',branchId).eq('produk','personal').eq('jenis',kategori).maybeSingle();
  if(personalError)throw personalError;template=personalCfg?.konfigurasi?.template||'';
 }
 if(!String(template).trim()&&(product==='personal'||product==='lainnya')){
  const {data:legacy,error:legacyError}=await db.from('pengingat_template_pesan').select('template').eq('cabang_id',branchId).eq('owner_id',userId).eq('kategori',kategori).maybeSingle();
  if(legacyError)throw legacyError;template=legacy?.template||'';
 }
 if(!String(template).trim())throw new Error('Format pesan WhatsApp untuk kelompok ini belum diisi.');
 if(!/\{nama\}/.test(String(template)))throw new Error('Format pesan wajib memuat variabel {nama}. Variabel lainnya bersifat opsional.');
 if(!String(data.nama||'').trim())throw new Error('Nama anggota belum tersedia. Lengkapi data nama anggota sebelum mengirim pengingat.');
 const date=String(data.tanggal_jatuh_tempo||'').slice(0,10);
 const validDate=/^\d{4}-\d{2}-\d{2}$/.test(date)?new Date(date+'T00:00:00Z'):null;
 const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
 const part=k=>Number(parts.find(x=>x.type===k)?.value||0);
 const ty=part('year'),tm=part('month'),td=part('day');
 const [dy,dm,dd]=date.split('-').map(Number);
 const monthsOverdue=validDate?Math.max(0,(ty-dy)*12+(tm-dm)-(td<dd?1:0)):0;
 const monthText=monthsOverdue<=0?'Kurang dari 1 bulan':monthsOverdue+' bulan';
 const dateText=validDate?formatTanggalLengkap(date):'';
 const replacements={
  '{nama}':data.nama??'','{no_rekening}':data.no_rekening??'','{alamat}':data.alamat??'',
  '{jenis_barang}':data.jenis_barang??'','{tanggal_transaksi}':formatTanggalLengkap(data.tanggal_transaksi)||data.tanggal_transaksi||'',
  '{tanggal_jatuh_tempo}':kategori==='tunggakan'?'':dateText,
  '{sejumlah}':formatNominal(data.sejumlah??data.jumlah_tunggakan??''),'{jumlah_tunggakan}':formatNominal(data.jumlah_tunggakan??''),
  '{jumlah_angsuran}':formatNominal(data.jumlah_angsuran??''),'{pokok}':formatNominal(data.pokok??''),'{jasa}':formatNominal(data.jasa??''),
  '{angsuran_tertunggak}':kategori==='tunggakan'?monthText:(data.angsuran_tertunggak??''),
  '{bulan_tunggakan}':kategori==='tunggakan'?monthText:(data.angsuran_tertunggak??''),
  '{tanggal_janji}':''
 };
 let message=String(template);
 for(const [token,value] of Object.entries(replacements))message=message.split(token).join(String(value??''));
 if(!message.trim())throw new Error('Isi pesan WhatsApp kosong. Lengkapi format pesan sebelum mengirim pengingat.');
 let phone=String(data.nomor_hp||'').replace(/\D/g,'');
 if(phone.startsWith('00'))phone=phone.slice(2);
 if(phone.startsWith('0'))phone='62'+phone.slice(1);
 else if(!phone.startsWith('62'))phone='62'+phone;
 if(!/^62[0-9]{8,13}$/.test(phone))throw new Error('Nomor WhatsApp anggota kosong atau tidak valid. Periksa nomor anggota sebelum mengirim pengingat.');
 return {message,phone,name:String(data.nama||'Anggota')};
}
function showReminderPreview(data){return showWhatsAppPreview({...data,sendable:true})}

const cardStyle = `<style>
.rh-name-trigger{display:inline;padding:0;border:0;background:transparent;color:#155b3b;text-align:left;font:inherit;font-weight:800;text-decoration:underline;text-decoration-color:#b8d9c3;text-underline-offset:3px;cursor:pointer}
.rh-action-modal[hidden]{display:none}.rh-action-modal{position:fixed;z-index:10080;inset:0;background:#10251bb8;display:grid;place-items:center;padding:16px}
.rh-action-card{width:min(430px,100%);max-height:calc(100dvh - 32px);overflow:auto;background:#fff;border:1px solid #dce9df;border-radius:18px;padding:18px;box-shadow:0 20px 70px #0004}
.rh-action-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px;margin-top:16px}.rh-action-grid .rh-action{min-height:44px;justify-content:center;white-space:normal}
.rh-action-close{display:flex;justify-content:flex-end;margin-bottom:8px}@media(max-width:420px){.rh-action-card{padding:15px}.rh-action-grid{gap:8px}.rh-action-grid .rh-action{font-size:12px}}
/* Popup aksi anggota — dibuat ringan untuk HP Android */
.rh-action-modal{background:rgba(10,34,24,.66);padding:12px;animation:none;backdrop-filter:none;-webkit-backdrop-filter:none}
.rh-action-card{position:relative;width:min(390px,calc(100vw - 24px));box-sizing:border-box;max-height:calc(100dvh - 24px);overflow:auto;padding:18px 16px 16px;border:1px solid #d8e9dd;border-radius:16px;background:#fff;box-shadow:0 8px 24px rgba(4,31,18,.16);animation:none;transform:none}
.rh-action-card:before{content:none}
.rh-action-card .eyebrow{margin-top:4px;color:#14734c;background:#e7f5ec;border:1px solid #d2eadb;border-radius:20px;padding:5px 9px;font-size:10px;letter-spacing:1px}
.rh-action-card h3{margin:10px 0 6px!important;color:#153e2c;font-size:20px;font-weight:800;line-height:1.25;overflow-wrap:anywhere}
.rh-action-card p{margin:0;color:#66786d;font-size:12px;line-height:1.5;overflow-wrap:anywhere}
.rh-action-close{margin:0 0 8px;position:relative;z-index:1}
.rh-action-card .rh-action-close button{border:1px solid #d7e9dd!important;background:#edf7f0!important;color:#17613f!important;border-radius:9px!important;padding:8px 11px!important;font-size:12px;font-weight:800;min-height:36px}
.rh-action-grid{margin-top:14px;gap:8px}
.rh-action-grid .rh-action{display:flex;align-items:center;justify-content:center;min-height:44px;padding:9px 8px!important;border-radius:10px!important;border:1px solid #dce8df!important;font-size:12px;font-weight:800!important;line-height:1.25;text-align:center;text-decoration:none;box-shadow:none;transition:none}
.rh-action-grid .rh-action:active{transform:none;filter:none}
.rh-action-grid .rh-send{background:#e2f5e9!important;border-color:#bfe2cc!important;color:#12613c!important}
.rh-action-grid .rh-promise{background:#fff4d9!important;border-color:#f0d99e!important;color:#85540d!important}
.rh-action-grid .rh-contact{background:#e7f1ff!important;border-color:#c7dcfa!important;color:#245b9b!important;text-decoration:none}
.rh-action-grid .rh-paid{background:#ffeded!important;border-color:#f3caca!important;color:#a13d3d!important}
.rh-action-grid .rh-action:disabled{opacity:.48;filter:none;cursor:not-allowed}
@media(max-width:420px){.rh-action-modal{padding:10px}.rh-action-card{width:100%;max-height:calc(100dvh - 20px);padding:16px 14px 14px;border-radius:15px}.rh-action-grid{gap:7px;margin-top:12px}.rh-action-grid .rh-action{min-height:43px;font-size:12px}.rh-action-card h3{font-size:19px}}
@media(prefers-reduced-motion:reduce){.rh-action-modal,.rh-action-card,.rh-action-grid .rh-action{animation:none;transition:none}}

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
 .rh-actions{display:flex;flex-direction:column;align-items:stretch;gap:4px;min-width:145px}
 .rh-name-trigger{display:inline;padding:0;border:0;background:transparent;color:#155b3b;text-align:left;font:inherit;font-weight:800;text-decoration:underline;text-decoration-color:#b8d9c3;text-underline-offset:3px;cursor:pointer}
 .rh-action-modal[hidden]{display:none}.rh-action-modal{position:fixed;z-index:10080;inset:0;background:#10251bb8;display:grid;place-items:center;padding:16px}
 .rh-action-card{width:min(430px,100%);max-height:calc(100dvh - 32px);overflow:auto;background:#fff;border:1px solid #dce9df;border-radius:18px;padding:18px;box-shadow:0 20px 70px #0004}
 .rh-action-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px;margin-top:16px}.rh-action-grid .rh-action{min-height:44px;justify-content:center;white-space:normal}
 .rh-action-close{display:flex;justify-content:flex-end;margin-bottom:8px}@media(max-width:420px){.rh-action-card{padding:15px}.rh-action-grid{gap:8px}.rh-action-grid .rh-action{font-size:12px}}
 .rh-actions .rh-action{width:100%;min-height:32px;min-width:0;box-sizing:border-box;display:flex;align-items:center;justify-content:center;text-align:center;line-height:1.15;padding:6px 8px!important;font-size:11px}
 .rh-actions .rh-send{background:#e9f5ed!important;color:#17613d!important}
 .rh-actions .rh-promise{background:#fff7e8!important;color:#855514!important;border-color:#f0e1c1!important}
 .rh-actions .rh-contact{background:#edf5ff!important;color:#245b9b!important;border-color:#dce9f8!important;text-decoration:none}
 .rh-modal[hidden]{display:none}.rh-modal{position:fixed;z-index:10100;inset:0;background:#10251bb8;display:grid;place-items:center;padding:18px}
 .rh-modal-card{width:min(420px,100%);background:#fff;border-radius:17px;padding:20px;box-shadow:0 20px 70px #0004}
 .rh-modal-card input,.rh-modal-card textarea{display:block;width:100%;box-sizing:border-box;padding:12px;border:1px solid #dce8df;border-radius:10px;margin:8px 0 14px;font:14px Arial}.rh-modal-card textarea{min-height:88px;resize:vertical}
 .rh-modal-actions{display:flex;gap:8px}.rh-modal-actions button{flex:1;min-height:42px;border-radius:9px;border:1px solid #dce8df;font-weight:700}
 .rh-paid-row td{background:#fff2b3!important}.rh-paid-row:hover td{background:#ffe58a!important}
 .rh-stat-click{cursor:pointer;transition:transform .15s,box-shadow .15s}.rh-stat-click:hover{transform:translateY(-2px);box-shadow:0 8px 20px #1c6a4020}.rh-stat-click:focus{outline:2px solid #229b78;outline-offset:2px}
 .rh-modal-card-wide{width:min(1050px,100%);max-height:calc(100dvh - 36px);overflow:auto}
 @media(max-width:650px){.rh-quota{align-items:flex-start}.rh-actions{min-width:0}.rh-actions .rh-action{font-size:11px;padding:7px!important}.reminder-home-table{min-width:920px}}
 </style>
 <div class="reminder-home">
  <section class="reminder-home-card">
   <div class="eyebrow">RINGKASAN PENGINGAT</div><h2>Aktivitas Pengingat</h2>
   <p class="reminder-home-muted">Ringkasan khusus cabang <b>${esc(branch?.nama||'aktif')}</b>. Daftar mengikuti hari pengingat (tanggal saja); bulan dan tahun tidak menjadi syarat pencocokan.</p>
   <div class="excel-grid" style="align-items:end"><label class="excel-field">Pilih tanggal<input id="rhDate" type="date" value="${initialDate}"></label><label class="excel-field">Kelompok data<select id="rhProduct"><option value="all">Semua kategori</option><option value="personal">PERSONAL</option><option value="lasisma">LASISMA</option><option value="mgb">MGB</option></select></label><label class="excel-field">Status pembayaran<select id="rhPaymentStatus"><option value="all">Semua status</option><option value="sudah_bayar">Sudah Bayar</option><option value="belum_bayar">Belum Bayar</option></select></label></div>
   <div class="reminder-home-grid"><div class="reminder-home-stat" id="rhJatuhCard" class="rh-stat-click" role="button" tabindex="0" data-rh-group="personal:jatuh_tempo"><small>JATUH TEMPO PERSONAL</small><strong id="rhJatuh">—</strong></div><div class="reminder-home-stat" id="rhTunggakanCard" class="rh-stat-click" role="button" tabindex="0" data-rh-group="personal:tunggakan"><small>TUNGGAKAN PERSONAL</small><strong id="rhTunggakan">—</strong></div><div class="reminder-home-stat" id="rhLasismaJatuhCard" class="rh-stat-click" role="button" tabindex="0" data-rh-group="lasisma:jatuh_tempo"><small>JATUH TEMPO LASISMA</small><strong id="rhLasismaJatuh">—</strong></div><div class="reminder-home-stat" id="rhLasismaTunggakanCard" class="rh-stat-click" role="button" tabindex="0" data-rh-group="lasisma:tunggakan"><small>TUNGGAKAN LASISMA</small><strong id="rhLasismaTunggakan">—</strong></div><div class="reminder-home-stat" id="rhMgbCard" class="rh-stat-click" role="button" tabindex="0" data-rh-group="mgb:jatuh_tempo"><small>JATUH TEMPO MGB</small><strong id="rhMgb">—</strong></div></div>
   <div class="rh-quota"><div><small style="font-weight:800;color:#557361">SISA KUOTA FONNTE · ${esc(branch?.nama||'CABANG AKTIF')}</small><strong id="rhQuota">Memuat…</strong><span class="reminder-home-muted" id="rhQuotaInfo">Mengambil kuota khusus cabang ini</span></div><button type="button" id="rhRefreshQuota" aria-label="Perbarui kuota">↻ Perbarui</button></div>
   <p class="reminder-home-muted" style="margin-bottom:0">Kuota diambil menggunakan token Fonnte cabang ini. Kuota cabang lain tidak digabungkan.</p>
  </section>
  <section class="reminder-home-card">
   <h3 id="rhListTitle">Daftar yang perlu diperhatikan</h3>
   <div class="reminder-home-scroll"><table class="reminder-home-table"><thead><tr><th>Kelompok</th><th>Nama</th><th>Nomor HP</th><th>Tanggal</th><th>Status Bayar</th><th>Status Pengingat</th><th>Terakhir Diingatkan</th></tr></thead><tbody id="rhRows"><tr><td colspan="7">Memuat data…</td></tr></tbody></table></div>
   <p class="reminder-home-muted" id="rhFoot">Memuat ringkasan…</p>
  </section>
 </div>
 <div class="rh-modal" id="rhGroupModal" hidden><div class="rh-modal-card rh-modal-card-wide"><button type="button" class="secondary" id="rhGroupClose" style="float:right">✕ Tutup</button><h3 id="rhGroupTitle">Data Kelompok</h3><div class="reminder-home-scroll"><table class="reminder-home-table"><thead><tr><th>Kelompok</th><th>Nama</th><th>Nomor HP</th><th>Tanggal</th><th>Status Bayar</th><th>Status Pengingat</th><th>Terakhir Diingatkan</th></tr></thead><tbody id="rhGroupRows"></tbody></table></div></div></div>
 <div class="rh-action-modal" id="rhActionModal" hidden><div class="rh-action-card"><div class="rh-action-close"><button type="button" class="secondary" id="rhActionClose">✕ Tutup</button></div><div class="eyebrow">AKSI ANGGOTA</div><h3 id="rhActionName" style="margin:7px 0 2px"></h3><p class="reminder-home-muted" id="rhActionInfo"></p><div class="rh-action-grid" id="rhActionButtons"></div></div></div>
 <div class="rh-modal" id="rhPromiseModal" hidden><div class="rh-modal-card"><h3>Catat Janji Bayar</h3><p id="rhPromiseName" class="reminder-home-muted"></p><label class="excel-field">Tanggal janji bayar<input id="rhPromiseDate" type="date"></label><label class="excel-field">Catatan (opsional)<textarea id="rhPromiseNote" rows="3" placeholder="Tambahkan keterangan janji pembayaran…"></textarea></label><div class="rh-modal-actions"><button type="button" id="rhPromiseSave">Simpan Janji</button><button type="button" id="rhPromiseCancel">Batal</button></div></div></div>`;
 enableMouseDragScroll(root);
 const $=s=>root.querySelector(s),body=$('#rhRows'),groupBody=$('#rhGroupRows');
 if(!branchId){body.innerHTML='<tr><td colspan="7">Cabang aktif belum dipilih.</td></tr>';return}
 let promiseTarget=null,quotaBusy=false,dashboardRows=[],paymentMap=new Map();
 const formatQuota=v=>{if(v===null||v===undefined||v==='')return 'Belum tersedia';const n=Number(v);return Number.isFinite(n)?n.toLocaleString('id-ID'):String(v)};
 async function refreshQuota(){
  if(quotaBusy)return;quotaBusy=true;
  const button=$('#rhRefreshQuota'),value=$('#rhQuota'),info=$('#rhQuotaInfo');
  button.disabled=true;value.textContent='Memeriksa…';info.textContent='Meminta data kuota dari Fonnte cabang '+(branch?.nama||'aktif')+'…';
  try{
   const {data:requested,error}=await db.rpc('ambil_kuota_fonnte',{p_cabang_id:branchId});
    if(error)throw error;
    const data=requested?.refreshing?await readQuotaStatus(db,branchId):requested;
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
  const [jatuhRows,tunggakanRows,history,payments,promises]=await Promise.all([readCategory('jatuh_tempo'),readCategory('tunggakan'),db.from('pengingat_excel_riwayat').select('source_row_id,status,created_at,sent_at,failed_reason').eq('cabang_id',branchId).order('created_at',{ascending:false}).limit(3000),db.from('pengingat_excel_pembayaran').select('*').eq('cabang_id',branchId).order('dibuat',{ascending:false}),db.from('pengingat_excel_janji_bayar').select('source_row_id,produk,kategori,tanggal_janji,status,created_at').eq('cabang_id',branchId).eq('status','aktif').order('created_at',{ascending:false})]);if(promises.error)throw promises.error;let promiseMap=new Map();(promises.data||[]).forEach(x=>{if(x.source_row_id&&!promiseMap.has(x.source_row_id))promiseMap.set(x.source_row_id,x)});
  const lastReminder=new Map();(history.data||[]).forEach(x=>{if(x.source_row_id&&!lastReminder.has(x.source_row_id))lastReminder.set(x.source_row_id,x)});if(payments.error)throw payments.error;paymentMap=new Map();(payments.data||[]).forEach(x=>{const k=paymentKey(branchId,x.produk,x.kategori,{no_rekening:x.no_rekening,tanggal_jatuh_tempo:x.tanggal_jatuh_tempo});if(!paymentMap.has(k))paymentMap.set(k,x)});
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
  const isPaid=x=>paymentMap.get(paymentKey(branchId,productOf(x),x.kategori,x.data))?.status==='sudah_bayar';
  const statusMatch=x=>$('#rhPaymentStatus').value==='all'||($('#rhPaymentStatus').value==='sudah_bayar'?isPaid(x):!isPaid(x));
  const dateValue=()=>$('#rhDate').value;
  const allDashboardRows=()=>[...jatuhRows.map(x=>({...x,kategori:'jatuh_tempo'})),...tunggakanRows.map(x=>({...x,kategori:'tunggakan'}))];
  const renderRows=rows=>rows.map(x=>{
   const h=lastReminder.get(x.id),st=h?.status||'belum',label=st==='dibaca'?'✓✓ Dibaca':st==='sampai'?'✓✓ Diterima':st==='terkirim'?'✓ Terkirim':st==='gagal'?'Gagal':st==='pending'?'Menunggu':'Belum diingatkan';
   const color=st==='dibaca'?'#1677df':st==='sampai'||st==='terkirim'?'#66736c':st==='gagal'?'#b42318':'#68796f';
   const paid=isPaid(x),promised=promiseMap.has(x.id),last=h?.sent_at||h?.created_at,rawPhone=String(x.data?.nomor_hp||'').replace(/\D/g,''),wa=rawPhone?(rawPhone.startsWith('0')?'62'+rawPhone.slice(1):rawPhone.startsWith('62')?rawPhone:'62'+rawPhone):'';
   return '<tr class="'+(paid?'rh-paid-row':(promised?'rh-promise-row':''))+'"><td><b>'+esc(x.kind||((x.kategori==='tunggakan'?'Tunggakan ':'Jatuh Tempo ')+productLabel(productOf(x))))+'</b></td><td><button type="button" class="rh-name-trigger" data-rh-open="'+esc(x.id)+'">'+esc(x.data?.nama||'—')+'</button></td><td>'+esc(x.data?.nomor_hp||'—')+'</td><td>'+dateId(x.data?.tanggal_jatuh_tempo)+'</td><td><b style="color:'+(paid?'#18733b':'#68796f')+'">'+(paid?'Sudah Bayar':'Belum Bayar')+'</b></td><td><b style="color:'+color+'">'+label+'</b>'+(st==='gagal'&&h?.failed_reason?'<small style="display:block;color:#b42318">'+esc(h.failed_reason)+'</small>':'')+'</td><td>'+esc(last?new Date(last).toLocaleString('id-ID'):'—')+'</td></tr>';
  }).join('')||'<tr><td colspan="7">Tidak ada data untuk tanggal dan kelompok yang dipilih.</td></tr>';
  const getGroupRows=key=>{const parts=key.split(':'),p=parts[0],k=parts[1];return allDashboardRows().filter(x=>productOf(x)===p&&x.kategori===k&&isDate(x,dateValue())&&statusMatch(x)).map(x=>({...x,kind:(k==='tunggakan'?'Tunggakan ':'Jatuh Tempo ')+productLabel(p)}));};
  const render=()=>{
   const date=dateValue(),product=$('#rhProduct').value;
   if(!date){body.innerHTML='<tr><td colspan="7">Silakan pilih tanggal.</td></tr>';return}
   const selected=p=>product==='all'||product===p;
   const jatuh=jatuhRows.filter(x=>selected(productOf(x))&&isDate(x,date)).map(x=>({...x,kategori:'jatuh_tempo'})).filter(statusMatch);
   const tunggakan=tunggakanRows.filter(x=>selected(productOf(x))&&isDate(x,date)).map(x=>({...x,kategori:'tunggakan'})).filter(statusMatch);
   const count=(rows,p)=>rows.filter(x=>productOf(x)===p).length;
   $('#rhJatuh').textContent=count(jatuh,'personal').toLocaleString('id-ID');$('#rhTunggakan').textContent=count(tunggakan,'personal').toLocaleString('id-ID');$('#rhLasismaJatuh').textContent=count(jatuh,'lasisma').toLocaleString('id-ID');$('#rhLasismaTunggakan').textContent=count(tunggakan,'lasisma').toLocaleString('id-ID');$('#rhMgb').textContent=count(jatuh,'mgb').toLocaleString('id-ID');
   $('#rhJatuhCard').hidden=!selected('personal');$('#rhTunggakanCard').hidden=!selected('personal');$('#rhLasismaJatuhCard').hidden=!selected('lasisma');$('#rhLasismaTunggakanCard').hidden=!selected('lasisma');$('#rhMgbCard').hidden=!selected('mgb');
   const detail=sortByDay([...jatuh.map(x=>({...x,kind:'Jatuh Tempo '+productLabel(productOf(x))})),...tunggakan.map(x=>({...x,kind:'Tunggakan '+productLabel(productOf(x))}))],x=>x.data?.tanggal_jatuh_tempo);
   dashboardRows=allDashboardRows();
   body.innerHTML=renderRows(detail);
   const groupName=product==='all'?'PERSONAL, LASISMA, dan MGB':product.toUpperCase();
   $('#rhListTitle').textContent='Daftar '+groupName+' · '+dateId(date);
   $('#rhFoot').textContent='Total '+detail.length.toLocaleString('id-ID')+' data · '+groupName+' · '+dateId(date)+'. Semua aksi dan data dibatasi pada cabang '+(branch?.nama||'aktif')+'.';
  };
  $('#rhDate').addEventListener('change',render);$('#rhProduct').addEventListener('change',render);$('#rhPaymentStatus').addEventListener('change',render);
  root.querySelectorAll('[data-rh-group]').forEach(card=>{const open=()=>{const rows=getGroupRows(card.dataset.rhGroup);$('#rhGroupModal').dataset.group=card.dataset.rhGroup;$('#rhGroupTitle').textContent=card.querySelector('small')?.textContent+' · '+rows.length.toLocaleString('id-ID')+' anggota';groupBody.innerHTML=renderRows(rows);$('#rhGroupModal').hidden=false};card.addEventListener('click',open);card.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();open()}})});
  $('#rhGroupClose').onclick=()=>$('#rhGroupModal').hidden=true;$('#rhGroupModal').addEventListener('click',e=>{if(e.target===$('#rhGroupModal'))$('#rhGroupModal').hidden=true});
  const actionModal=$('#rhActionModal');
  function openMemberActions(id){const row=dashboardRows.find(x=>x.id===id);if(!row)return;$('#rhGroupModal').hidden=true;const paid=isPaid(row),raw=String(row.data?.nomor_hp||'').replace(/\D/g,''),wa=raw?(raw.startsWith('0')?'62'+raw.slice(1):raw.startsWith('62')?raw:'62'+raw):'';$('#rhActionName').textContent=row.data?.nama||'Anggota';$('#rhActionInfo').textContent=(row.data?.no_rekening?'No. rekening: '+row.data.no_rekening+' · ':'')+(row.kategori==='tunggakan'?'Tunggakan':'Jatuh Tempo')+' · '+productLabel(productOf(row))+(wa?'':' · Nomor WhatsApp kosong');$('#rhActionButtons').innerHTML='<button type="button" class="rh-action rh-send" data-rh-send="'+esc(id)+'" '+((paid||!wa)?'disabled title="'+(paid?'Sudah bayar':'Nomor WhatsApp kosong')+'"':'')+'>Ingatkan</button><button type="button" class="rh-action rh-promise" data-rh-promise="'+esc(id)+'" '+((paid||!wa)?'disabled title="'+(paid?'Sudah bayar':'Nomor WhatsApp kosong')+'"':'')+'>Janji Bayar</button>'+(wa?'<a class="rh-action rh-contact" href="https://wa.me/'+esc(wa)+'" target="_blank" rel="noopener">Hubungi</a>':'<button type="button" class="rh-action" disabled title="Nomor WhatsApp kosong">Hubungi</button>')+'<button type="button" class="rh-action rh-paid" data-rh-paid="'+esc(id)+'">'+(paid?'Batalkan Sudah Bayar':'Sudah Bayar')+'</button><button type="button" class="rh-action rh-change-phone" data-rh-change-phone="'+esc(id)+'">Ganti Nomor</button>';actionModal.hidden=false;}
  [body,groupBody].forEach(el=>el.addEventListener('click',e=>{const trigger=e.target.closest('[data-rh-open]');if(trigger)openMemberActions(trigger.dataset.rhOpen)}));
  $('#rhActionClose').onclick=()=>actionModal.hidden=true;actionModal.addEventListener('click',e=>{if(e.target===actionModal)actionModal.hidden=true});
  async function handleDashboardAction(e){
   if(e.target.closest('.rh-contact')){$('#rhActionModal').hidden=true;return}
   const paidBtn=e.target.closest('[data-rh-paid]'),send=e.target.closest('[data-rh-send]'),promise=e.target.closest('[data-rh-promise]'),change=e.target.closest('[data-rh-change-phone]');
   const id=paidBtn?.dataset.rhPaid||send?.dataset.rhSend||promise?.dataset.rhPromise||change?.dataset.rhChangePhone,row=dashboardRows.find(x=>x.id===id);if(!row)return;
   if(change){if(await changeMemberPhone(db,branchId,row)){$('#rhActionModal').hidden=true;render();if(!$('#rhGroupModal').hidden)groupBody.innerHTML=renderRows(getGroupRows($('#rhGroupModal').dataset.group||''));}return}
   if((send||promise)&&!String(row.data?.nomor_hp||'').replace(/\D/g,'')){await showAlert('Nomor WhatsApp kosong. Silakan gunakan tombol Ganti Nomor terlebih dahulu.',{title:'Nomor WhatsApp Kosong',kind:'warning'});return}
   const key=paymentKey(branchId,productOf(row),row.kategori,row.data),currentlyPaid=paymentMap.get(key)?.status==='sudah_bayar';
   if(paidBtn){
    if(!String(row.data?.no_rekening||'').trim()){await showAlert('Nomor rekening tidak tersedia sehingga status pembayaran tidak dapat dikunci.');return}
    paidBtn.disabled=true;const next=currentlyPaid?'dibatalkan':'sudah_bayar';
    const payload={cabang_id:branchId,owner_id:user.id,source_row_id:row.id,produk:productOf(row),kategori:row.kategori,no_rekening:String(row.data.no_rekening).trim(),nama:String(row.data.nama||'Anggota'),nomor_hp:row.data.nomor_hp||null,alamat:row.data.alamat||null,tanggal_jatuh_tempo:String(row.data.tanggal_jatuh_tempo).slice(0,10),tanggal_bayar:next==='sudah_bayar'?today():null,status:next,dicatat_oleh:user.id,dicatat_oleh_nama:user.user_metadata?.full_name||user.email||'Petugas',diperbarui:new Date().toISOString()};
    const {error}=await db.from('pengingat_excel_pembayaran').insert(payload);
    if(error){paidBtn.disabled=false;await showAlert('Status pembayaran gagal disimpan: '+error.message,{title:'Gagal Menyimpan',kind:'error'});return}
    paymentMap.set(key,payload);$('#rhActionModal').hidden=true;render();if(!$('#rhGroupModal').hidden)groupBody.innerHTML=renderRows(getGroupRows($('#rhGroupModal').dataset.group||''));
    await showAlert(next==='sudah_bayar'?'Pembayaran berhasil dicatat. Pengingat untuk periode ini dinonaktifkan.':'Status pembayaran dibatalkan. Anggota kembali dapat menerima pengingat.',{title:'Status Pembayaran',kind:'success'});return;
   }
   if(currentlyPaid){await showAlert('Anggota ini sudah ditandai membayar. Batalkan status pembayaran terlebih dahulu jika ingin mengirim pengingat.',{title:'Pengingat Dicegah',kind:'warning'});return}
   if(promise){actionModal.hidden=true;promiseTarget=row;$('#rhPromiseName').textContent=row.data?.nama||'Anggota';$('#rhPromiseDate').min=today();$('#rhPromiseDate').value=today();$('#rhPromiseNote').value='';$('#rhPromiseModal').hidden=false;return}
   if(send){try{const approved=await showWhatsAppPreview({name:row.data?.nama||'Anggota',phone:row.data?.nomor_hp||'',message:'',sendable:true,loadMessage:()=>buildReminderPreview(db,branchId,user.id,row)});if(!approved)return;send.disabled=true;send.textContent='Mengirim…';const {data:riwayatId,error}=await db.rpc('kirim_pengingat_excel',{p_cabang_id:branchId,p_source_row_id:row.id});if(error)throw error;const result=await waitExcelResponse(db,branchId,riwayatId);$('#rhActionModal').hidden=true;send.textContent='Diproses…';await refreshDashboardRows();if(result?.status==='gagal')await showAlert('Fonnte menolak pengiriman: '+(result.failed_reason||result.detail||'Tidak diketahui'),{title:'Pengiriman Gagal',kind:'error'});else if(result?.status==='pending')await showAlert('Permintaan sudah dicatat. Status akhir akan diperbarui melalui webhook Fonnte.',{title:'Menunggu Status WhatsApp',kind:'info'});}catch(error){send.disabled=false;send.textContent='Ingatkan';await showAlert('Pengingat gagal dikirim: '+(error.message||String(error)),{title:'Pengiriman Gagal',kind:'error'})}}
  }
  body.addEventListener('click',handleDashboardAction);groupBody.addEventListener('click',handleDashboardAction);$('#rhActionButtons').addEventListener('click',handleDashboardAction);
  async function refreshDashboardRows(){const [h,p,j]=await Promise.all([db.from('pengingat_excel_riwayat').select('source_row_id,status,created_at,sent_at,failed_reason').eq('cabang_id',branchId).order('created_at',{ascending:false}).limit(3000),db.from('pengingat_excel_pembayaran').select('*').eq('cabang_id',branchId).order('dibuat',{ascending:false}),db.from('pengingat_excel_janji_bayar').select('source_row_id,produk,kategori,tanggal_janji,status,created_at').eq('cabang_id',branchId).eq('status','aktif').order('created_at',{ascending:false})]);if(!j.error){promiseMap=new Map();(j.data||[]).forEach(x=>{if(x.source_row_id&&!promiseMap.has(x.source_row_id))promiseMap.set(x.source_row_id,x)})}if(!h.error){lastReminder.clear();(h.data||[]).forEach(x=>{if(x.source_row_id&&!lastReminder.has(x.source_row_id))lastReminder.set(x.source_row_id,x)});}if(!p.error){paymentMap=new Map();(p.data||[]).forEach(x=>{const k=paymentKey(branchId,x.produk,x.kategori,{no_rekening:x.no_rekening,tanggal_jatuh_tempo:x.tanggal_jatuh_tempo});if(!paymentMap.has(k))paymentMap.set(k,x)})}render()}
  $('#rhPromiseCancel').onclick=()=>{$('#rhPromiseModal').hidden=true;promiseTarget=null};
  $('#rhPromiseSave').onclick=async()=>{if(!promiseTarget)return;const date=$('#rhPromiseDate').value;if(!date){await showAlert('Pilih tanggal janji bayar terlebih dahulu.',{title:'Tanggal Belum Dipilih',kind:'warning'});return}const btn=$('#rhPromiseSave');btn.disabled=true;const {error}=await db.rpc('buat_janji_bayar_excel',{p_cabang_id:branchId,p_source_row_id:promiseTarget.id,p_tanggal_janji:date,p_catatan:$('#rhPromiseNote').value.trim()});btn.disabled=false;if(error){await showAlert('Janji bayar gagal disimpan: '+error.message,{title:'Gagal Menyimpan Janji',kind:'error'});return}$('#rhPromiseModal').hidden=true;$('#rhActionModal').hidden=true;promiseTarget=null;await refreshDashboardRows();await showAlert('Janji bayar berhasil dicatat. Pengingat otomatis mengikuti jadwal Janji Bayar yang diatur khusus untuk cabang ini.',{title:'Berhasil',kind:'success'});};
  render();
 }catch(error){body.innerHTML='<tr><td colspan="7">Data tidak dapat ditampilkan.</td></tr>';$('#rhFoot').textContent='';showAlert('Ringkasan gagal dimuat dari data Pembiayaan: '+(error.message||String(error)),{title:'Gagal Memuat Ringkasan',kind:'error'})}
 $('#rhRefreshQuota').onclick=()=>refreshQuota();
 const cachedQuota=fonnteQuotaCache.get(branchId);
 if(cachedQuota){
  if(cachedQuota.error){$('#rhQuota').textContent='Gagal diperbarui';$('#rhQuotaInfo').textContent=cachedQuota.error.message||'Tidak dapat menghubungi Fonnte.'}
  else if(!cachedQuota.data?.ok){$('#rhQuota').textContent='Tidak tersedia';$('#rhQuotaInfo').textContent=cachedQuota.data?.message||'Fonnte belum aktif pada cabang ini.'}
  else{$('#rhQuota').textContent=formatQuota(cachedQuota.data.sisa_kuota);$('#rhQuotaInfo').textContent='Kuota cabang dari pemeriksaan sesi ini.'}
 }else{$('#rhQuota').textContent='Belum diperiksa';$('#rhQuotaInfo').textContent='Tekan tombol muat ulang untuk memeriksa kuota Fonnte.'}
}

export async function renderFinancing(db,root,user,branch,members,branches=[],page='jatuh_tempo'){
 const fixedBranch=user?.app_metadata?.cabang_id||null;
 const allowed=(branches||[]).filter(b=>!fixedBranch||b.id===fixedBranch);
 let active=allowed.find(b=>b.id===branch?.id)||allowed[0];
 if(!active){root.innerHTML=cardStyle+'<section class="reminder-home-card"><h2>Pembiayaan</h2></section>';showAlert('Tidak ada cabang yang dapat diakses oleh akun ini.',{title:'Akses Cabang Tidak Tersedia',kind:'error'});return}
 let category=['mgb','personal','lasisma','kolektibilitas'].includes(page)?page:'personal',kind='jatuh_tempo',pending=null,records=[],activeConfig=null,latestHistory=new Map(),paymentMap=new Map(),promiseMap=new Map(),deleteMode=false,selectedDeleteIds=new Set(),deleteTarget=null,importMode='add';
 const categoryLabel=category==='mgb'?'MGB':category==='lasisma'?'LASISMA':category==='kolektibilitas'?'KOLEKTIBILITAS':'PERSONAL';
 const isCurrentCategory=x=>{const p=x?.data?._produk||'lainnya';return category==='personal'?(p==='personal'||p==='lainnya'):p===category};
 root.innerHTML=cardStyle+`
 <style>
 .rh-actions{display:flex;flex-direction:column;align-items:stretch;gap:4px;min-width:120px}
 .rh-actions .rh-action{width:100%;min-height:32px;min-width:0;box-sizing:border-box;display:flex;align-items:center;justify-content:center;text-align:center;line-height:1.15;padding:6px 8px!important;border:1px solid #d9e8dd!important;background:#f6faf7!important;color:#245a3b!important;border-radius:8px!important;font-weight:700!important;font-size:11px;cursor:pointer;text-decoration:none}
 .excel-paid-row td{background:#fff2b3!important}.excel-paid-row:hover td{background:#ffe58a!important}.excel-promise-row td{background:#dceeff!important}.excel-promise-row:hover td{background:#c9e3ff!important}.rh-promise-row td{background:#dceeff!important}.rh-promise-row:hover td{background:#c9e3ff!important}
 .rh-actions .rh-send{background:#e9f5ed!important;color:#17613d!important}
 .rh-actions .rh-promise{background:#fff7e8!important;color:#855514!important;border-color:#f0e1c1!important}
 .rh-actions .rh-contact{background:#edf5ff!important;color:#245b9b!important;border-color:#dce9f8!important}
 @media(max-width:650px){.rh-actions{min-width:125px}.rh-actions .rh-action{font-size:11px;padding:7px!important}}
 </style>
 <div class="reminder-home">
  <section class="reminder-home-card">
   <div class="eyebrow">PENGINGAT PEMBIAYAAN</div><h2>Pembiayaan</h2>
   <p class="reminder-home-muted">${page==='mgb'?'Pengingat jatuh tempo MGB.':page==='lasisma'?'Pengingat LASISMA.':'Pengingat PERSONAL.'} Pilih jenis data melalui tab di bawah.</p>
   <label class="excel-field">Cabang aktif<select id="excelBranch">${allowed.map(b=>'<option value="'+esc(b.id)+'">'+esc(b.nama)+' ('+esc(b.kode)+')</option>').join('')}</select></label>
   <div class="excel-tabs" id="excelKindTabs"><button type="button" id="excelKindJatuh" class="active">Jatuh Tempo</button><button type="button" id="excelKindTunggakan" hidden>Tunggakan</button></div>
   <div id="excelStatus" class="excel-note" hidden role="status"></div><div class="excel-note" style="display:flex;justify-content:space-between;align-items:center;gap:10px"><span>Sisa Kuota Pesan</span><b id="excelQuota">Memuat…</b><button type="button" class="secondary" id="excelRefreshQuota">↻</button></div><div id="excelPromiseModal" class="reminder-home-card" hidden style="position:fixed;z-index:10100;inset:12% 4%;max-width:420px;margin:auto;box-shadow:0 20px 70px #0004;height:max-content"><h3>Catat Janji Bayar</h3><p id="excelPromiseName" class="excel-muted"></p><label class="excel-field">Tanggal janji bayar<input id="excelPromiseDate" type="date"></label><label class="excel-field">Catatan (opsional)<textarea id="excelPromiseNote" rows="3" placeholder="Tambahkan keterangan janji pembayaran…"></textarea></label><div class="excel-actions"><button type="button" id="excelPromiseSave">Simpan Janji</button><button type="button" class="secondary" id="excelPromiseCancel">Batal</button></div></div>
   <div class="excel-actions excel-tools"><button type="button" id="excelScheduleOpen" class="secondary">🕒 Atur Jadwal Pengingat</button><button type="button" id="excelToggleConfig" class="secondary" aria-expanded="false">⚙️ Pengaturan Konfigurasi</button><button type="button" id="excelToggleTemplate" class="secondary" aria-expanded="false">💬 Format Pesan WhatsApp</button></div>
   <div class="excel-actions"><button type="button" id="excelAddUpload">＋ Tambah Data</button><button type="button" class="secondary" id="excelReplaceUpload">↻ Ganti Data</button><input type="file" id="excelFile" accept=".xls,.xlsx,.xlsm" hidden></div>
   <p class="excel-muted" id="excelHelp">Format Excel mengikuti konfigurasi baris dan kolom yang Anda simpan.</p>
  </section>
  <style>.excel-schedule-modal[hidden]{display:none!important}.excel-schedule-modal{position:fixed;z-index:11200;inset:0;display:grid;place-items:center;padding:14px;background:rgba(12,31,21,.64);backdrop-filter:blur(4px)}.excel-schedule-card{width:min(440px,100%);max-height:calc(100dvh - 28px);overflow:auto;background:#fff;color:#20372b;border-radius:17px;padding:19px;box-shadow:0 22px 70px #0005}.excel-schedule-card label{display:block;margin:12px 0;font-size:13px;font-weight:700}.excel-schedule-card input,.excel-schedule-card select{display:block;width:100%;box-sizing:border-box;padding:11px;margin-top:6px;border:1px solid #dce6de;border-radius:9px;background:#fff;font:14px Arial}.excel-schedule-actions{display:flex;gap:8px;margin-top:16px}.excel-schedule-actions button{flex:1;min-height:42px}</style><div class="excel-schedule-modal" id="excelScheduleModal" hidden role="dialog" aria-modal="true" aria-labelledby="excelScheduleTitle"><section class="excel-schedule-card"><div style="display:flex;justify-content:space-between;align-items:center;gap:10px"><h3 id="excelScheduleTitle">Jadwal Pengingat</h3><button type="button" class="secondary" id="excelScheduleClose">✕</button></div><p class="excel-muted">Jadwal khusus kelompok dan jenis pengingat ini. Cron langsung diperbarui setelah disimpan.</p><label>Cabang<select id="excelScheduleBranch"></select></label><label>Hari pengingat<select id="excelScheduleDays"></select></label><label>Jam pengiriman (WIB)<input id="excelScheduleTime" type="time" step="60" value="07:30"></label><label>Status<select id="excelScheduleEnabled"><option value="true">Aktif</option><option value="false">Nonaktif</option></select></label><p id="excelScheduleStatus" class="excel-muted" aria-live="polite"></p><div class="excel-schedule-actions"><button type="button" id="excelScheduleSave">Simpan Jadwal</button><button type="button" class="secondary" id="excelScheduleCancel">Batal</button></div></section></div><section class="reminder-home-card" id="excelConfigCard" hidden>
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
   <div class="excel-data-toolbar"><div class="excel-delete-tools"><button type="button" id="excelDeleteMode" class="secondary">🗑️ Hapus Anggota</button><button type="button" id="excelSelectAll" class="secondary" hidden>Pilih Semua</button><button type="button" id="excelDeleteSelected" hidden disabled>Hapus Terpilih (0)</button><button type="button" id="excelDeleteAll" class="secondary" hidden>Hapus Semua</button><button type="button" id="excelCancelDelete" class="secondary" hidden>Batal</button></div><div class="excel-inline-filters"><label>Cari nama / rekening<input class="excel-filter-input" id="excelDataSearch" type="search" placeholder="Ketik nama / nomor rekening…"></label><label>Rentang tanggal jatuh tempo<input class="excel-filter-input" id="excelDataDateRange" type="text" inputmode="numeric" maxlength="5" placeholder="Contoh: 1-10"></label><label>Status bayar<select class="excel-filter-input" id="excelPaymentStatus"><option value="all">Semua status</option><option value="sudah_bayar">Sudah Bayar</option><option value="belum_bayar">Belum Bayar</option></select></label></div></div>
   <div id="excelDeleteConfirm" class="excel-delete-confirm" hidden role="alert"></div>
   <div class="reminder-home-scroll"><table class="excel-table"><thead id="excelRowsHead"></thead><tbody id="excelRowsBody"><tr><td>Memuat data…</td></tr></tbody></table></div>
  </section>
 </div>`;
 enableMouseDragScroll(root);
 root.insertAdjacentHTML('beforeend',"<div class=\"rh-action-modal\" id=\"excelActionModal\" hidden><div class=\"rh-action-card\"><div class=\"rh-action-close\"><button type=\"button\" class=\"secondary\" id=\"excelActionClose\">✕ Tutup</button></div><div class=\"eyebrow\">AKSI ANGGOTA</div><h3 id=\"excelActionName\" style=\"margin:7px 0 2px\"></h3><p class=\"reminder-home-muted\" id=\"excelActionInfo\"></p><div class=\"rh-action-grid\" id=\"excelActionButtons\"></div></div></div>\n ");
 const $=s=>root.querySelector(s), status=(t,err=false)=>{if(t)showAlert(t,{title:err?'Terjadi Kesalahan':'Pemberitahuan',kind:err?'error':'success'})};
 const selectedBranch=()=>allowed.find(b=>b.id===$('#excelBranch').value)||active;
 const formatMoney=n=>Math.trunc(Number(n)||0).toLocaleString('id-ID');
 const formatMonths=v=>{const n=Number(v);if(!Number.isFinite(n)||n<=0)return '0 bulan';const whole=Math.floor(n+1e-9);if(whole===0)return 'Kurang dari 1 bulan';return whole+' bulan'+(n-whole>1e-9?' lebih':'')};
 const asNum=v=>integerNominal(v)??0;
 const asDecimal=v=>{if(v===null||v===undefined||v==='')return 0;if(typeof v==='number')return Number.isFinite(v)?v:0;let s=String(v).trim().replace(/Rp/gi,'').replace(/\s/g,'');if(s.includes(',')&&s.includes('.'))s=s.lastIndexOf(',')>s.lastIndexOf('.')?s.replace(/\./g,'').replace(',','.'):s.replace(/,/g,'');else if(s.includes(','))s=s.replace(',','.');else if((s.match(/\./g)||[]).length>1)s=s.replace(/\./g,'');const n=Number(s);return Number.isFinite(n)?n:0};
 const phone=v=>{let n=String(v??'').trim().replace(/\D/g,'');if(!n)return '';if(n.startsWith('00'))n=n.slice(2);if(n.startsWith('0'))n='62'+n.slice(1);else if(!n.startsWith('62'))n='62'+n;return /^62\d{8,13}$/.test(n)?n:''};
 const dateVal=(v,XLSX)=>{if(v instanceof Date&&!Number.isNaN(v.getTime()))return [v.getFullYear(),String(v.getMonth()+1).padStart(2,'0'),String(v.getDate()).padStart(2,'0')].join('-');if(typeof v==='number'){const d=XLSX.SSF.parse_date_code(v);if(d)return d.y+'-'+String(d.m).padStart(2,'0')+'-'+String(d.d).padStart(2,'0')}const s=String(v??'').trim();if(/^\d{4}-\d{2}-\d{2}$/.test(s))return s;let m=s.match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})$/);if(m)return m[3]+'-'+m[2].padStart(2,'0')+'-'+m[1].padStart(2,'0');return ''};
 const cell=(row,i)=>row?.[i]??'';
 const letters=s=>s.split('').reduce((n,c)=>n*26+c.charCodeAt(0)-64,0)-1;
 const sheetDate=v=>dateVal(v,window.__excelXLSX);
 async function parseFile(file){
  const mod=await import('https://esm.sh/xlsx@0.18.5?bundle'),XLSX=mod.default||mod;window.__excelXLSX=XLSX;
  const buf=await file.arrayBuffer(),wb=XLSX.read(buf,{type:'array',cellDates:true,raw:true});const ws=wb.Sheets[wb.SheetNames[0]];if(!ws)throw new Error('Lembar kerja Excel tidak ditemukan.');
  const matrix=XLSX.utils.sheet_to_json(ws,{header:1,raw:true,defval:''});
  const cfg=category==='kolektibilitas'?defaultConfig():(activeConfig||defaultConfig()),start=Math.max(0,Number(cfg.startRow||2)-1),map=cfg.columns||{};
  const data=[],issues=[];
  for(let i=start;i<matrix.length;i++){const row=matrix[i];if(!row||row.every(v=>String(v??'').trim()===''))continue;
   const d={};for(const [k,col] of Object.entries(map))d[k]=cell(row,columnIndex(col));
   const nama=String(d.nama??'').trim(),no=String(d.no_rekening??'').trim();
   // Kolektibilitas memakai format baku file perjenis 25: A=No, B=No Rekening, C=Nama Nasabah.
   // Abaikan baris header berulang dan nomor urut yang bukan nomor rekening.
   if(category==='kolektibilitas'&&(/^(no|no\.? rekening)$/i.test(nama)||/^(no|no\.? rekening)$/i.test(no)||/^\d{1,5}$/.test(no)||/^\d{8,}$/.test(nama)))continue;
   // Lembar sumber berisi subtotal, judul kelompok, legenda CT/M, dan tanda tangan.
   // Baris hanya dianggap anggota jika nomor rekening, nama, dan tanggal jatuh tempo lengkap.
   if(!no||!nama)continue;
   d.nama=nama;d.no_rekening=no;d.alamat=String(d.alamat??'').trim();d.nomor_hp=phone(d.nomor_hp);d.tanggal_jatuh_tempo=sheetDate(d.tanggal_jatuh_tempo);if(d.tanggal_transaksi)d.tanggal_transaksi=sheetDate(d.tanggal_transaksi);
   if(!d.tanggal_jatuh_tempo){issues.push('Baris '+(i+1)+': nomor rekening '+no+' memiliki tanggal jatuh tempo kosong/tidak valid');continue;}
   d.jenis_barang=String(d.jenis_barang??'').trim();if(d.angsuran_tertunggak!==undefined)d.angsuran_tertunggak=asDecimal(d.angsuran_tertunggak);for(const k of ['plafond','pokok','jasa','pokok_terbayarkan','tunggakan_pokok','tunggakan_jasa','jumlah_tunggakan','total_angsuran_excel'])if(d[k]!==undefined)d[k]=asNum(d[k]);if(category==='mgb')d.sejumlah=d.jumlah_tunggakan;
   d.jumlah_angsuran=asNum(d.pokok)+asNum(d.jasa);
   data.push(d);
  }
  if(!data.length)throw new Error('Tidak ditemukan data mulai baris '+(start+1)+'. Periksa apakah file yang dipilih sesuai dengan submenu '+(kind==='tunggakan'?'Tunggakan':'Jatuh Tempo')+'.');
  if(issues.length)throw new Error('Ada '+issues.length+' baris yang perlu diperbaiki. '+issues.slice(0,6).join(' · '));
  return data;
 }
 const cols=()=>category==='kolektibilitas'?['nama','no_rekening','tanggal_transaksi','tanggal_jatuh_tempo','nomor_hp','alamat','jumlah_tunggakan']:category==='mgb'?['nama','no_rekening','alamat','nomor_hp','jenis_barang','tanggal_transaksi','tanggal_jatuh_tempo','jumlah_tunggakan']:category==='lasisma'&&kind==='jatuh_tempo'?['nama','no_rekening','alamat','tanggal_jatuh_tempo','nomor_hp','plafond','angsuran_tertunggak','pokok','jasa','pokok_terbayarkan','tunggakan_pokok','tunggakan_jasa','jumlah_tunggakan']:kind==='tunggakan'?['nama','no_rekening','alamat','nomor_hp','tanggal_jatuh_tempo','plafond','angsuran_tertunggak','pokok','jasa','pokok_terbayarkan','tunggakan_pokok','tunggakan_jasa','jumlah_tunggakan','jumlah_angsuran']:['nama','no_rekening','alamat','nomor_hp','tanggal_jatuh_tempo','pokok','jasa','jumlah_angsuran','tunggakan_pokok','tunggakan_jasa'];
 const labels={no_rekening:'No. Rekening',nama:'Nama',alamat:'Alamat',nomor_hp:'No. HP',jenis_barang:'Jenis Barang',tanggal_transaksi:'Tanggal Transaksi',tanggal_jatuh_tempo:'Jatuh Tempo',plafond:'Plafond',angsuran_tertunggak:'Angsuran Tertunggak',pokok:'Pokok',jasa:'Jasa',pokok_terbayarkan:'Pokok Terbayarkan',tunggakan_pokok:'Tunggakan Pokok',tunggakan_jasa:'Tunggakan Jasa',jumlah_tunggakan:'Jumlah Tunggakan',jumlah_angsuran:'Jumlah Angsuran'};
 const configFields=['no_rekening','nama','alamat','nomor_hp','jenis_barang','tanggal_transaksi','tanggal_jatuh_tempo','jumlah_tunggakan','plafond','angsuran_tertunggak','pokok','jasa','pokok_terbayarkan','tunggakan_pokok','tunggakan_jasa','total_angsuran_excel'];
 const configLabels={no_rekening:'Nomor rekening',nama:'Nama anggota',alamat:'Alamat',nomor_hp:'Nomor HP/WhatsApp',jenis_barang:'Jenis barang',tanggal_transaksi:'Tanggal transaksi',tanggal_jatuh_tempo:'Tanggal jatuh tempo',jumlah_tunggakan:'Jumlah tunggakan',plafond:'Plafond',angsuran_tertunggak:'Angsuran tertunggak',pokok:'Pokok',jasa:'Jasa',pokok_terbayarkan:'Pokok terbayarkan',tunggakan_pokok:'Tunggakan pokok',tunggakan_jasa:'Tunggakan jasa',total_angsuran_excel:'Total angsuran Excel'};
 const defaultConfig=()=>category==='kolektibilitas'?({headerRow:7,startRow:9,columns:{no_rekening:'B',nama:'C',tanggal_transaksi:'E',tanggal_jatuh_tempo:'G',nomor_hp:'H',alamat:'I',jumlah_tunggakan:'L'}}):category==='mgb'?({headerRow:4,startRow:5,columns:{no_rekening:'B',nama:'D',alamat:'G',nomor_hp:'K',jenis_barang:'L',tanggal_transaksi:'P',tanggal_jatuh_tempo:'Q',jumlah_tunggakan:'T'}}):category==='lasisma'&&(kind==='tunggakan'||kind==='jatuh_tempo')?({headerRow:5,startRow:10,columns:{no_rekening:'B',nama:'C',alamat:'F',tanggal_jatuh_tempo:'I',nomor_hp:'J',plafond:'L',angsuran_tertunggak:'M',pokok:'N',jasa:'O',pokok_terbayarkan:'Q',tunggakan_pokok:'R',tunggakan_jasa:'T',jumlah_tunggakan:'U'}}):kind==='tunggakan'?({headerRow:5,startRow:10,columns:{no_rekening:'B',nama:'C',alamat:'F',tanggal_jatuh_tempo:'I',nomor_hp:'J',plafond:'L',angsuran_tertunggak:'M',pokok:'N',jasa:'O',pokok_terbayarkan:'Q',tunggakan_pokok:'R',tunggakan_jasa:'T',jumlah_tunggakan:'U'}}):category==='personal'?({headerRow:6,startRow:8,columns:{no_rekening:'B',nama:'C',alamat:'G',nomor_hp:'J',tanggal_transaksi:'L',tanggal_jatuh_tempo:'M',pokok:'O',jasa:'P',tunggakan_pokok:'R',tunggakan_jasa:'S',total_angsuran_excel:'U'}}):({headerRow:6,startRow:8,columns:{no_rekening:'B',nama:'D',alamat:'H',nomor_hp:'K',tanggal_transaksi:'M',tanggal_jatuh_tempo:'N',pokok:'P',jasa:'Q',tunggakan_pokok:'S',tunggakan_jasa:'T',total_angsuran_excel:'V'}});
 const columnIndex=s=>{const v=String(s||'').trim().toUpperCase();if(!/^[A-Z]{1,3}$/.test(v))return -1;return v.split('').reduce((n,x)=>n*26+x.charCodeAt(0)-64,0)-1};
 async function loadConfig(){const branch=selectedBranch();let {data,error}=await db.from('pengingat_excel_konfigurasi').select('konfigurasi').eq('cabang_id',branch.id).eq('produk',category).eq('jenis',kind).maybeSingle();if(!error&&!data?.konfigurasi&&category==='personal'){const legacy=await db.from('pengingat_excel_konfigurasi').select('konfigurasi').eq('cabang_id',branch.id).eq('produk','lainnya').eq('jenis',kind).maybeSingle();if(legacy.error)error=legacy.error;else data=legacy.data}activeConfig=error||!data?.konfigurasi?defaultConfig():data.konfigurasi;$('#cfgHeaderRow').value=activeConfig.headerRow||1;$('#cfgStartRow').value=activeConfig.startRow||2;$('#excelConfigFields').innerHTML=configFields.map(k=>'<label class="excel-config-field">'+esc(configLabels[k])+'<input data-config-field="'+k+'" maxlength="3" placeholder="Contoh: B" value="'+esc(activeConfig.columns?.[k]||'')+'"></label>').join('');$('#excelConfigStatus').textContent='';if(error)showAlert('Konfigurasi default digunakan karena konfigurasi tersimpan gagal dibaca: '+error.message,{title:'Konfigurasi Tidak Dapat Dibaca',kind:'warning'});}
 function readConfig(){const headerRow=Number($('#cfgHeaderRow').value),startRow=Number($('#cfgStartRow').value),columns={};root.querySelectorAll('[data-config-field]').forEach(el=>{const v=el.value.trim().toUpperCase();if(v)columns[el.dataset.configField]=v});if(!Number.isInteger(headerRow)||headerRow<1||!Number.isInteger(startRow)||startRow<1)throw new Error('Baris judul dan awal data harus berupa angka minimal 1.');if(startRow<=headerRow)throw new Error('Baris awal data harus berada setelah baris judul.');for(const [k,v] of Object.entries(columns))if(columnIndex(v)<0)throw new Error('Kolom '+configLabels[k]+' tidak valid. Gunakan huruf Excel seperti A, B, AA.');if(!columns.nama&&!columns.no_rekening)throw new Error('Isi minimal kolom Nama anggota atau Nomor rekening.');return {headerRow,startRow,columns};}
 async function saveConfig(){try{const cfg=readConfig(),b=selectedBranch(),saved={...cfg,...(activeConfig?.template!==undefined?{template:activeConfig.template}:{})};const {error}=await db.from('pengingat_excel_konfigurasi').upsert({cabang_id:b.id,owner_id:user.id,produk:category,jenis:kind,konfigurasi:saved,updated_at:new Date().toISOString()},{onConflict:'cabang_id,produk,jenis'});if(error)throw error;activeConfig=saved;$('#excelConfigStatus').textContent='';showAlert('Konfigurasi berhasil disimpan untuk '+b.nama+' · '+(category==='mgb'?'MGB':'Lain-lainnya')+' · '+(kind==='tunggakan'?'Tunggakan':'Jatuh Tempo')+'.',{title:'Berhasil',kind:'success'});closeModal('#excelConfigCard','#excelCloseConfig','#excelToggleConfig','⚙️ Pengaturan Konfigurasi')}catch(e){$('#excelConfigStatus').textContent='';showAlert('Gagal menyimpan konfigurasi: '+e.message,{title:'Gagal Menyimpan',kind:'error'});}}

 const isPaid=x=>paymentMap.get(paymentKey(selectedBranch().id,category,kind,x.data))?.status==='sudah_bayar';
 const parseDayRange=value=>{const raw=String(value||'').trim();if(!raw)return {from:0,to:31};const m=raw.match(/^(\d{1,2})(?:\s*[-–]\s*(\d{1,2}))?$/);if(!m)return {from:0,to:31};const from=Number(m[1]),to=m[2]===undefined?from:Number(m[2]);return from>=1&&from<=31&&to>=from&&to<=31?{from,to}:{from:0,to:31}};
 const filteredRecords=()=>{const term=($('#excelDataSearch')?.value||'').trim().toLocaleLowerCase('id'),range=parseDayRange($('#excelDataDateRange')?.value),pay=$('#excelPaymentStatus')?.value||'all';return records.filter(x=>{const d=x.data||{},name=String(d.nama||'').toLocaleLowerCase('id'),account=String(d.no_rekening||'').toLocaleLowerCase('id'),day=dayOnly(d.tanggal_jatuh_tempo),paid=isPaid(x);return (!term||name.includes(term)||account.includes(term))&&day>=range.from&&day<=range.to&&(pay==='all'||(pay==='sudah_bayar'?paid:!paid))})};
  const display=(key,v)=>key==='angsuran_tertunggak'?formatMonths(v):key.includes('tanggal')?dateId(v):['plafond','pokok','jasa','pokok_terbayarkan','tunggakan_pokok','tunggakan_jasa','jumlah_tunggakan','jumlah_angsuran'].includes(key)?'Rp'+formatMoney(v):String(v??'—');
 async function load(){
  active=selectedBranch();const kindName=kind==='jatuh_tempo'?'Jatuh Tempo':'Tunggakan',productName=categoryLabel;$('#excelRowsTitle').textContent='Data '+kindName+' '+productName;$('#excelTemplateTitle').textContent='Format '+kindName+' '+productName;
  const [r,h,p,j]=await Promise.all([db.from('pengingat_excel_lainnya').select('id,data,created_at,batch_impor').eq('cabang_id',active.id).eq('kategori',kind).order('created_at',{ascending:false}),db.from('pengingat_excel_riwayat').select('source_row_id,status,created_at,sent_at,delivered_at,read_at,failed_reason,detail').eq('cabang_id',active.id).order('created_at',{ascending:false}).limit(3000),db.from('pengingat_excel_pembayaran').select('*').eq('cabang_id',active.id).order('dibuat',{ascending:false}),db.from('pengingat_excel_janji_bayar').select('source_row_id,tanggal_janji,status,created_at').eq('cabang_id',active.id).eq('produk',category==='personal'?'lainnya':category).eq('kategori',kind).eq('status','aktif').order('created_at',{ascending:false})]);
  if(r.error){status('Gagal membaca data: '+r.error.message,true);records=[]}else records=sortByDay((r.data||[]).filter(isCurrentCategory),x=>x.data?.tanggal_jatuh_tempo);
  latestHistory=new Map();(h.data||[]).forEach(x=>{if(x.source_row_id&&!latestHistory.has(x.source_row_id))latestHistory.set(x.source_row_id,x)});promiseMap=new Map();if(j.error){status('Gagal membaca Janji Bayar: '+j.error.message,true)}else{(j.data||[]).forEach(x=>{if(x.source_row_id&&!promiseMap.has(x.source_row_id))promiseMap.set(x.source_row_id,x)})}if(p.error){status('Gagal membaca status pembayaran: '+p.error.message,true);paymentMap=new Map()}else{paymentMap=new Map();(p.data||[]).forEach(x=>{const k=paymentKey(active.id,x.produk,x.kategori,{no_rekening:x.no_rekening,tanggal_jatuh_tempo:x.tanggal_jatuh_tempo});if(!paymentMap.has(k))paymentMap.set(k,x)})}
  $('#excelTemplate').value=activeConfig?.template||'';
  drawRows();
 }
 function drawRows(){
  const visibleRecords=filteredRecords();const keys=cols();$('#excelRowsHead').innerHTML='<tr>'+(deleteMode?'<th class="excel-row-check">Pilih</th>':'')+keys.map(k=>'<th>'+esc(labels[k]||k)+'</th>').join('')+'<th>Status Bayar</th><th>Status Pengingat</th><th>Terakhir Diingatkan</th></tr>';
  $('#excelRowsBody').innerHTML=visibleRecords.map(x=>{const h=latestHistory.get(x.id),st=h?.status||'belum',paid=isPaid(x),promised=promiseMap.has(x.id),statusLabel=st==='dibaca'?'✓✓ Dibaca':st==='sampai'?'✓✓ Diterima':st==='terkirim'?'✓ Terkirim':st==='gagal'?'Gagal':st==='pending'?'Menunggu':'Belum diingatkan',statusColor=st==='dibaca'?'#1677df':st==='sampai'||st==='terkirim'?'#66736c':st==='gagal'?'#b42318':'#68796f',last=h?.sent_at||h?.created_at;return '<tr class="'+(paid?'excel-paid-row':(promised?'excel-promise-row':''))+'">'+(deleteMode?'<td class="excel-row-check"><input type="checkbox" data-delete-id="'+esc(x.id)+'" '+(selectedDeleteIds.has(x.id)?'checked':'')+' aria-label="Pilih '+esc(x.data?.nama||'data')+'"></td>':'')+keys.map(k=>'<td>'+(k==='nama'?'<button type="button" class="rh-name-trigger" data-excel-open="'+esc(x.id)+'">'+esc(x.data?.[k]||'—')+'</button>':esc(display(k,x.data?.[k])))+'</td>').join('')+'<td><b style="color:'+(paid?'#18733b':'#68796f')+'">'+(paid?'Sudah Bayar':'Belum Bayar')+'</b></td><td><b style="color:'+statusColor+'">'+statusLabel+'</b>'+(st==='gagal'&&h?.failed_reason?'<small style="display:block;color:#b42318">'+esc(h.failed_reason)+'</small>':'')+'</td><td>'+esc(last?new Date(last).toLocaleString('id-ID'):'—')+'</td></tr>'}).join('')||'<tr><td colspan="'+(keys.length+(deleteMode?1:0)+3)+'">Belum ada data impor pada cabang ini.</td></tr>';
  $('#excelCount').textContent=visibleRecords.length.toLocaleString('id-ID')+' dari '+records.length.toLocaleString('id-ID')+' baris ditampilkan pada cabang '+active.nama+'.'+(deleteMode?' Pilih data yang akan dihapus.':'');
  syncDeleteControls();
 }
 function syncDeleteControls(){const count=selectedDeleteIds.size,canDelete=true;$('#excelDeleteMode').hidden=!canDelete||deleteMode||!records.length;$('#excelSelectAll').hidden=!canDelete||!deleteMode||!records.length;$('#excelDeleteSelected').hidden=!canDelete||!deleteMode;$('#excelDeleteSelected').disabled=count===0;$('#excelDeleteSelected').textContent='Hapus Terpilih ('+count.toLocaleString('id-ID')+')';$('#excelDeleteAll').hidden=!canDelete||!deleteMode||!records.length;$('#excelCancelDelete').hidden=!canDelete||!deleteMode;$('#excelDeleteConfirm').hidden=!deleteTarget;}
 function exitDeleteMode(){deleteMode=false;selectedDeleteIds.clear();deleteTarget=null;$('#excelDeleteConfirm').hidden=true;load().catch(e=>status('Gagal memuat ulang data: '+e.message,true));}
 async function deleteFinanceRows(ids,branchId,categoryKey){if(!ids.length)return 0;const {data,error}=await db.rpc('hapus_pengingat_excel_rows',{p_cabang_id:branchId,p_produk:category,p_kategori:categoryKey,p_source_row_ids:ids});if(error)throw error;const deleted=Number(data?.source_records_deleted||0);if(deleted!==ids.length)throw new Error('Jumlah data yang terhapus tidak sesuai.');return deleted;}
 async function deletePreviousBatches(branchId,categoryKey,currentBatch){const rows=[];for(let offset=0;;offset+=1000){const page=await db.from('pengingat_excel_lainnya').select('id,batch_impor,data').eq('cabang_id',branchId).eq('kategori',categoryKey).range(offset,offset+999);if(page.error)throw page.error;rows.push(...(page.data||[]));if(!page.data||page.data.length<1000)break;}const ids=rows.filter(x=>isCurrentCategory(x)&&x.batch_impor!==currentBatch).map(x=>x.id);if(ids.length>10000)throw new Error('Data lama melebihi batas 10.000 baris untuk satu penggantian. Tidak ada data lama yang dihapus.');await deleteFinanceRows(ids,branchId,categoryKey);return ids.length;}
 async function deleteByBatches(target){const b=selectedBranch();let targets;if(target.all){targets=[];for(let offset=0;;offset+=1000){const page=await db.from('pengingat_excel_lainnya').select('id,batch_impor,data').eq('cabang_id',b.id).eq('kategori',kind).range(offset,offset+999);if(page.error)throw page.error;targets.push(...(page.data||[]));if(!page.data||page.data.length<1000)break;}targets=targets.filter(isCurrentCategory);}else targets=records.filter(x=>target.ids.includes(x.id));const ids=targets.map(x=>x.id);if(ids.length>10000)throw new Error('Maksimal 10.000 data dalam satu kali penghapusan.');return deleteFinanceRows(ids,b.id,kind);}
 function showCachedQuota(){const el=$('#excelQuota'),cached=fonnteQuotaCache.get(selectedBranch().id);if(!cached){el.textContent='Belum diperiksa';return}if(cached.error){el.textContent='Gagal diperbarui';return}const data=cached.data;el.textContent=data?.ok?(data.sisa_kuota??'—').toLocaleString?.('id-ID')??String(data.sisa_kuota):data?.message||'Tidak tersedia';}
 async function refreshQuota(){const branchId=selectedBranch().id,el=$('#excelQuota');el.textContent='Memeriksa…';try{const {data:requested,error}=await db.rpc('ambil_kuota_fonnte',{p_cabang_id:branchId});if(error)throw error;const data=requested?.refreshing?await readQuotaStatus(db,branchId):requested;fonnteQuotaCache.set(branchId,{data,error:null});showCachedQuota();}catch(error){fonnteQuotaCache.set(branchId,{data:null,error});el.textContent='Gagal diperbarui';console.error('Pemeriksaan kuota Fonnte:',error);}}
 let promiseTarget=null;
 $('#excelRefreshQuota').onclick=refreshQuota;
 $('#excelPromiseCancel').onclick=()=>{$('#excelPromiseModal').hidden=true;promiseTarget=null};
 $('#excelPromiseSave').onclick=async()=>{if(!promiseTarget)return;const date=$('#excelPromiseDate').value;if(!date){status('Pilih tanggal janji bayar terlebih dahulu.',true);return}const btn=$('#excelPromiseSave');btn.disabled=true;const {data,error}=await db.rpc('buat_janji_bayar_excel',{p_cabang_id:selectedBranch().id,p_source_row_id:promiseTarget.id,p_tanggal_janji:date,p_catatan:$('#excelPromiseNote').value.trim()});btn.disabled=false;if(error){status('Janji bayar gagal disimpan: '+error.message,true);return}$('#excelPromiseModal').hidden=true;excelActionModal.hidden=true;promiseTarget=null;await load();status('Janji bayar berhasil dicatat. Pengingat otomatis mengikuti jadwal Janji Bayar yang diatur khusus untuk cabang ini.');}
 const excelActionModal=$('#excelActionModal'),excelActionButtons=$('#excelActionButtons');$('#excelActionClose').onclick=()=>excelActionModal.hidden=true;excelActionModal.addEventListener('click',e=>{if(e.target===excelActionModal)excelActionModal.hidden=true});
 const handleExcelRowAction=async e=>{if(e.target.closest('.rh-contact')){excelActionModal.hidden=true;return}const open=e.target.closest('[data-excel-open]');if(open){const x=records.find(r=>r.id===open.dataset.excelOpen);if(!x)return;const paid=isPaid(x);$('#excelActionName').textContent=x.data?.nama||'Anggota';$('#excelActionInfo').textContent=(x.data?.no_rekening?'No. rekening: '+x.data.no_rekening+' · ':'')+categoryLabel+' · '+(kind==='tunggakan'?'Tunggakan':'Jatuh Tempo')+(phone(x.data?.nomor_hp)?'':' · Nomor WhatsApp kosong');$('#excelActionButtons').innerHTML='<button type="button" class="rh-action rh-send" data-send-id="'+esc(x.id)+'" '+((paid||!phone(x.data?.nomor_hp))?'disabled title="'+(paid?'Sudah bayar':'Nomor WhatsApp kosong')+'"':'')+'>Ingatkan</button><button type="button" class="rh-action rh-promise" data-promise-id="'+esc(x.id)+'" '+((paid||!phone(x.data?.nomor_hp))?'disabled title="'+(paid?'Sudah bayar':'Nomor WhatsApp kosong')+'"':'')+'>Janji Bayar</button>'+(phone(x.data?.nomor_hp)?'<a class="rh-action rh-contact" target="_blank" rel="noopener" href="https://wa.me/'+esc(phone(x.data?.nomor_hp))+'">Hubungi</a>':'<button type="button" class="rh-action" disabled title="Nomor WhatsApp kosong">Hubungi</button>')+'<button type="button" class="rh-action" data-paid-id="'+esc(x.id)+'">'+(paid?'Batalkan Sudah Bayar':'Sudah Bayar')+'</button><button type="button" class="rh-action rh-change-phone" data-change-phone-id="'+esc(x.id)+'">Ganti Nomor</button>';excelActionModal.hidden=false;return}const paidBtn=e.target.closest('[data-paid-id]'),send=e.target.closest('[data-send-id]'),promise=e.target.closest('[data-promise-id]'),change=e.target.closest('[data-change-phone-id]'),row=records.find(x=>x.id===(paidBtn?.dataset.paidId||send?.dataset.sendId||promise?.dataset.promiseId||change?.dataset.changePhoneId));if(!row)return;if(change){if(await changeMemberPhone(db,selectedBranch().id,row)){excelActionModal.hidden=true;await load();status('Nomor WhatsApp anggota berhasil diperbarui.');}return}if((send||promise)&&!phone(row.data?.nomor_hp)){status('Nomor WhatsApp kosong. Silakan gunakan tombol Ganti Nomor terlebih dahulu.',true);return}const key=paymentKey(selectedBranch().id,category,kind,row.data),currentlyPaid=paymentMap.get(key)?.status==='sudah_bayar';if(paidBtn){if(!String(row.data?.no_rekening||'').trim()){status('Nomor rekening kosong. Status pembayaran tidak dapat disimpan.',true);return}paidBtn.disabled=true;const next=currentlyPaid?'dibatalkan':'sudah_bayar',payload={cabang_id:selectedBranch().id,owner_id:user.id,source_row_id:row.id,produk:category,kategori:kind,no_rekening:String(row.data.no_rekening).trim(),nama:String(row.data.nama||'Anggota'),nomor_hp:row.data.nomor_hp||null,alamat:row.data.alamat||null,tanggal_jatuh_tempo:String(row.data.tanggal_jatuh_tempo).slice(0,10),tanggal_bayar:next==='sudah_bayar'?today():null,status:next,dicatat_oleh:user.id,dicatat_oleh_nama:user.user_metadata?.full_name||user.email||'Petugas',diperbarui:new Date().toISOString()};const {error}=await db.from('pengingat_excel_pembayaran').insert(payload);if(error){paidBtn.disabled=false;status('Status pembayaran gagal disimpan: '+error.message,true);return}paymentMap.set(key,payload);excelActionModal.hidden=true;await load();status(next==='sudah_bayar'?'Pembayaran berhasil dicatat. Pengingat periode ini dinonaktifkan.':'Status pembayaran dibatalkan. Anggota kembali dapat menerima pengingat.');return}if(currentlyPaid){status('Anggota sudah membayar. Batalkan status pembayaran terlebih dahulu sebelum mengirim pengingat.',true);return}if(promise){promiseTarget=row;$('#excelPromiseName').textContent=row.data?.nama||'Anggota';$('#excelPromiseDate').min=today();$('#excelPromiseDate').value=today();$('#excelPromiseNote').value='';$('#excelPromiseModal').hidden=false;return}if(send){try{const preview=await buildReminderPreview(db,selectedBranch().id,user.id,{...row,kategori:kind});const approved=await showReminderPreview(preview);if(!approved)return;send.disabled=true;send.textContent='Mengirim…';const {data:riwayatId,error}=await db.rpc('kirim_pengingat_excel',{p_cabang_id:selectedBranch().id,p_source_row_id:row.id});if(error)throw error;const result=await waitExcelResponse(db,selectedBranch().id,riwayatId);excelActionModal.hidden=true;status(result?.status==='gagal'?'Pengiriman gagal: '+(result.failed_reason||result.detail||'Fonnte menolak permintaan.'):'Permintaan pengingat tercatat. Status selanjutnya diperbarui melalui webhook Fonnte.');await load()}catch(error){send.disabled=false;send.textContent='Ingatkan';status('Pengingat gagal dikirim: '+(error.message||String(error)),true)}}};$('#excelRowsBody').addEventListener('click',handleExcelRowAction);$('#excelActionButtons').addEventListener('click',handleExcelRowAction);
 $('#excelDeleteMode').onclick=()=>{deleteMode=true;selectedDeleteIds.clear();load()};
  $('#excelDataSearch').addEventListener('input',drawRows);$('#excelDataDateRange').addEventListener('input',drawRows);$('#excelPaymentStatus').addEventListener('change',drawRows);
 $('#excelCancelDelete').onclick=exitDeleteMode;
 $('#excelSelectAll').onclick=()=>{filteredRecords().forEach(x=>selectedDeleteIds.add(x.id));load()};
 $('#excelRowsBody').addEventListener('change',e=>{const el=e.target.closest('[data-delete-id]');if(!el)return;if(el.checked)selectedDeleteIds.add(el.dataset.deleteId);else selectedDeleteIds.delete(el.dataset.deleteId);syncDeleteControls()});
 $('#excelDeleteSelected').onclick=()=>{if(!selectedDeleteIds.size)return;deleteTarget={ids:[...selectedDeleteIds],all:false};$('#excelDeleteConfirm').hidden=false;$('#excelDeleteConfirm').innerHTML='<b>Konfirmasi penghapusan</b><p>Anda akan menghapus '+deleteTarget.ids.length.toLocaleString('id-ID')+' data terpilih dari '+(kind==='jatuh_tempo'?'Jatuh Tempo':'Tunggakan')+' → '+categoryLabel+' pada cabang '+esc(selectedBranch().nama)+'. Seluruh riwayat WhatsApp, pembayaran, Janji Bayar, dan riwayat WhatsApp Janji Bayar yang terkait ikut dihapus. Identitas anggota hanya dihapus jika tidak lagi dipakai rekening pembiayaan lain.</p><div class="excel-actions"><button type="button" id="excelConfirmDelete">Ya, Hapus Data</button><button type="button" class="secondary" id="excelDismissDelete">Jangan Hapus</button></div>';bindDeleteConfirmation()};
 $('#excelDeleteAll').onclick=()=>{if(!records.length)return;deleteTarget={ids:records.map(x=>x.id),all:true};$('#excelDeleteConfirm').hidden=false;$('#excelDeleteConfirm').innerHTML='<b>Konfirmasi Hapus Semua</b><p>Seluruh '+deleteTarget.ids.length.toLocaleString('id-ID')+' data pada '+(kind==='jatuh_tempo'?'Jatuh Tempo':'Tunggakan')+' → '+categoryLabel+' di cabang '+esc(selectedBranch().nama)+' akan dihapus beserta riwayat WhatsApp, pembayaran, Janji Bayar, dan riwayat WhatsApp Janji Bayar terkait. Identitas anggota hanya dihapus jika tidak lagi dipakai rekening pembiayaan lain. Data pada kelompok dan cabang lain tetap aman.</p><div class="excel-actions"><button type="button" id="excelConfirmDelete">Ya, Hapus Semua</button><button type="button" class="secondary" id="excelDismissDelete">Jangan Hapus</button></div>';bindDeleteConfirmation()};
 function bindDeleteConfirmation(){$('#excelConfirmDelete').onclick=async()=>{const target=deleteTarget;if(!target?.ids.length)return;const btn=$('#excelConfirmDelete');btn.disabled=true;btn.textContent='Menghapus batch…';try{const n=await deleteByBatches(target);status('Berhasil menghapus '+n.toLocaleString('id-ID')+' data '+categoryLabel+' beserta seluruh data turunan yang terkait. Data kategori dan cabang lain tetap aman.');deleteMode=false;selectedDeleteIds.clear();deleteTarget=null;await load()}catch(err){status('Penghapusan batch gagal: '+err.message,true);btn.disabled=false;btn.textContent='Coba Hapus Lagi'}};$('#excelDismissDelete').onclick=()=>{deleteTarget=null;$('#excelDeleteConfirm').hidden=true;};}
 async function setKind(next){if(category==='mgb'&&next==='tunggakan')return;kind=next;pending=null;deleteMode=false;selectedDeleteIds.clear();deleteTarget=null;$('#excelPreviewCard').hidden=true;$('#excelKindJatuh').classList.toggle('active',kind==='jatuh_tempo');$('#excelKindTunggakan').classList.toggle('active',kind==='tunggakan');status('');await loadConfig();await load()}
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
  $('#excelImportConfirmYes').onclick=async()=>{if(!pending?.length)return;$('#excelImportConfirm').hidden=true;const b=selectedBranch(),btn=$('#excelConfirm');btn.disabled=true;btn.textContent=importMode==='add'?'Menambahkan…':'Mengganti…';const batch=crypto.randomUUID();let payload;try{payload=pending.map((row,index)=>{if(!row||typeof row!=='object'||Array.isArray(row))throw new Error('Baris Excel ke-'+(index+1)+' tidak membentuk objek data yang valid.');const recordData=JSON.parse(JSON.stringify({...row,_produk:category}));if(!recordData||typeof recordData!=='object'||Array.isArray(recordData))throw new Error('Data anggota pada baris Excel ke-'+(index+1)+' tidak valid.');const account=String(row.no_rekening??recordData.no_rekening??'').trim();if(!account)throw new Error('Nomor rekening pada baris Excel ke-'+(index+1)+' kosong saat menyiapkan batch. Periksa pemetaan kolom B.');recordData.no_rekening=account;recordData.nama=String(row.nama??recordData.nama??'').trim();if(!recordData.nama)throw new Error('Nama anggota pada baris Excel ke-'+(index+1)+' kosong saat menyiapkan batch.');return {cabang_id:b.id,owner_id:user.id,kategori:kind,batch_impor:batch,data:recordData}})}catch(validationError){btn.disabled=false;btn.textContent='Simpan data cabang ini';status('Data Excel tidak dapat disiapkan: '+validationError.message,true);return}let error=null;const invalidIndex=payload.findIndex(item=>!item.data||typeof item.data!=='object'||Array.isArray(item.data)||!String(item.data.no_rekening??'').trim()||!String(item.data.nama??'').trim());if(invalidIndex>=0){error=new Error('Baris Excel ke-'+(invalidIndex+1)+' tidak memiliki nomor rekening atau nama yang valid. Batch tidak dikirim.')}else{const result=await db.from('pengingat_excel_lainnya').insert(payload,{defaultToNull:false});if(result.error)error=new Error('Penyimpanan batch '+payload.length+' baris gagal: '+result.error.message)}if(error){try{const inserted=await db.from('pengingat_excel_lainnya').select('id').eq('cabang_id',b.id).eq('kategori',kind).eq('batch_impor',batch);if(inserted.error)throw inserted.error;if(inserted.data?.length)await deleteFinanceRows(inserted.data.map(x=>x.id),b.id,kind)}catch(cleanupError){error=new Error(error.message+' Batch baru gagal dibersihkan sepenuhnya: '+cleanupError.message)}status('Penyimpanan gagal. Batch baru dibatalkan; data lama tidak dihapus: '+error.message,true)}else if(importMode==='replace'){let cleanupError=null;try{await deletePreviousBatches(b.id,kind,batch)}catch(e){cleanupError=e}if(cleanupError)status('Excel baru tersimpan, tetapi sebagian data lama belum terhapus. Riwayat belum direset. Periksa kembali: '+cleanupError.message,true);else status('Berhasil mengganti data '+categoryLabel+' · '+(kind==='tunggakan'?'Tunggakan':'Jatuh Tempo')+' dengan '+pending.length+' baris. Riwayat WhatsApp, pembayaran, dan Janji Bayar dari data lama pada kelompok ini telah dihapus.')}else status('Berhasil menambahkan '+pending.length+' baris ke '+categoryLabel+' · '+(kind==='tunggakan'?'Tunggakan':'Jatuh Tempo')+'. Data sebelumnya tetap dipertahankan, termasuk akad anggota yang sama.');btn.disabled=false;btn.textContent='Simpan data cabang ini';pending=null;$('#excelPreviewCard').hidden=true;await load()};
 
  const scheduleModal=$('#excelScheduleModal'),scheduleBranch=$('#excelScheduleBranch'),scheduleStatus=$('#excelScheduleStatus');
  scheduleBranch.innerHTML=allowed.map(b=>'<option value="'+esc(b.id)+'">'+esc(b.nama)+' ('+esc(b.kode)+')</option>').join('');
  $('#excelScheduleDays').innerHTML=Array.from({length:31},(_,i)=>'<option value="'+i+'">H-'+i+(i===0?' (Hari H)':'')+'</option>').join('');
  const closeSchedule=()=>{scheduleModal.hidden=true};
  async function loadGroupSchedule(){
    const {data,error}=await db.rpc('get_jadwal_pengingat_excel',{p_cabang_id:scheduleBranch.value,p_produk:category,p_jenis:kind});
    if(error){scheduleStatus.textContent='Gagal memuat jadwal: '+error.message;return}
    $('#excelScheduleDays').value=String(data?.hari_sebelum??1);$('#excelScheduleTime').value=data?.jam_kirim||'07:30';$('#excelScheduleEnabled').value=String(data?.enabled!==false);
    scheduleStatus.textContent='Jadwal '+categoryLabel+' · '+(kind==='tunggakan'?'Tunggakan':'Jatuh Tempo')+'.';
  }
  $('#excelScheduleOpen').onclick=async()=>{scheduleModal.hidden=false;scheduleBranch.value=selectedBranch().id;await loadGroupSchedule()};
  $('#excelScheduleClose').onclick=closeSchedule;$('#excelScheduleCancel').onclick=closeSchedule;
  scheduleModal.addEventListener('click',e=>{if(e.target===scheduleModal)closeSchedule()});scheduleBranch.onchange=loadGroupSchedule;
  $('#excelScheduleSave').onclick=async()=>{
    const btn=$('#excelScheduleSave'),id=scheduleBranch.value,time=$('#excelScheduleTime').value,days=Number($('#excelScheduleDays').value),enabled=$('#excelScheduleEnabled').value==='true';
    if(!time||!Number.isInteger(days)||days<0||days>30){scheduleStatus.textContent='Periksa hari pengingat dan jam pengiriman.';return}
    btn.disabled=true;btn.textContent='Menyimpan…';
    const {error}=await db.rpc('simpan_jadwal_pengingat_excel',{p_cabang_id:id,p_produk:category,p_jenis:kind,p_hari_sebelum:days,p_jam_kirim:time,p_enabled:enabled});
    btn.disabled=false;btn.textContent='Simpan Jadwal';
    if(error){scheduleStatus.textContent='Jadwal gagal disimpan: '+error.message;return}
    await showAlert(enabled?'Jadwal '+categoryLabel+' · '+(kind==='tunggakan'?'Tunggakan':'Jatuh Tempo')+' tersimpan: H-'+days+' pukul '+time+' WIB. Cron langsung diperbarui.':'Jadwal pengingat dinonaktifkan. Cron kelompok ini dihentikan.',{title:'Jadwal Berhasil Disimpan',kind:'success'});closeSchedule();
  };
  $('#excelSaveTemplate').onclick=async()=>{const b=selectedBranch(),value=$('#excelTemplate').value;if(!String(value).trim()){status('Format pesan tidak boleh kosong.',true);return}if(!/\{nama\}/.test(value)){status('Format pesan wajib memuat variabel {nama}. Variabel lainnya bersifat opsional.',true);return}const cfg={...(activeConfig||defaultConfig()),template:value};const {error}=await db.from('pengingat_excel_konfigurasi').upsert({cabang_id:b.id,owner_id:user.id,produk:category,jenis:kind,konfigurasi:cfg,updated_at:new Date().toISOString()},{onConflict:'cabang_id,produk,jenis'});if(!error){activeConfig=cfg;status('Format pesan '+categoryLabel+' · '+(kind==='jatuh_tempo'?'Jatuh Tempo':'Tunggakan')+' berhasil disimpan untuk cabang '+b.nama+'.');closeModal('#excelTemplateCard','#excelCloseTemplate','#excelToggleTemplate','💬 Format Pesan WhatsApp')}else status('Gagal menyimpan format pesan: '+error.message,true)};
$('#excelKindTunggakan').hidden=category==='mgb';await loadConfig();await load();showCachedQuota();
}

export async function renderReport(db,root,user,branch,page='whatsapp',branches=[]){
 const isPromise=page==='promise';
 const branchId=branch?.id;
 if(page==='unpaid'){
   root.innerHTML=cardStyle+'<section class="reminder-home-card"><div class="eyebrow">LAPORAN PEMBAYARAN</div><h2>Anggota Belum Bayar</h2><p class="reminder-home-muted">Daftar anggota pada cabang '+esc(branch?.nama||'aktif')+' yang status pembayaran terbarunya belum Sudah Bayar. Tanggal difilter berdasarkan angka hari (1–31), tanpa membedakan bulan dan tahun.</p><div class="excel-inline-filters"><label>Cari nama anggota<input class="excel-filter-input" id="unpaidSearch" type="search" placeholder="Ketik nama anggota…"></label><label>Produk / Kelompok<select class="excel-filter-input" id="unpaidProductGroup"><option value="all">Semua produk dan kelompok</option></select></label><label>Rentang tanggal jatuh tempo<input class="excel-filter-input" id="unpaidDateRange" type="text" inputmode="numeric" maxlength="5" placeholder="Contoh: 1-10"></label></div><p class="reminder-home-muted" id="unpaidCount">Memuat data anggota…</p><div class="reminder-home-scroll"><table class="reminder-home-table"><thead><tr><th>Nama Anggota</th><th>No. Rekening</th><th>Produk</th><th>Kelompok</th><th>Tanggal Jatuh Tempo</th><th>Status Bayar</th></tr></thead><tbody id="unpaidRows"><tr><td colspan="6">Memuat data anggota…</td></tr></tbody></table></div></section>';
   const body=root.querySelector('#unpaidRows'),search=root.querySelector('#unpaidSearch'),productGroup=root.querySelector('#unpaidProductGroup'),dateRange=root.querySelector('#unpaidDateRange');
   root.insertAdjacentHTML('beforeend',"<div class=\"rh-action-modal\" id=\"unpaidActionModal\" hidden><div class=\"rh-action-card\"><div class=\"rh-action-close\"><button type=\"button\" class=\"secondary\" id=\"unpaidActionClose\">✕ Tutup</button></div><div class=\"eyebrow\">AKSI ANGGOTA</div><h3 id=\"unpaidActionName\" style=\"margin:7px 0 2px\"></h3><p class=\"reminder-home-muted\" id=\"unpaidActionInfo\"></p><div class=\"rh-action-grid\" id=\"unpaidActionButtons\"></div></div></div>");
   const actionModal=root.querySelector('#unpaidActionModal'),actionButtons=root.querySelector('#unpaidActionButtons');let activeUnpaidRow=null;
   if(!branchId){body.innerHTML='<tr><td colspan="6">Cabang aktif belum dipilih.</td></tr>';return}
   const [source,payments]=await Promise.all([
    (async()=>{const all=[];for(let offset=0;;offset+=1000){const pageRows=await db.from('pengingat_excel_lainnya').select('id,data,kategori').eq('cabang_id',branchId).range(offset,offset+999);if(pageRows.error)throw pageRows.error;all.push(...(pageRows.data||[]));if(!pageRows.data||pageRows.data.length<1000)break;}return all})(),
    db.from('pengingat_excel_pembayaran').select('produk,kategori,no_rekening,tanggal_jatuh_tempo,status,dibuat,diperbarui').eq('cabang_id',branchId).order('dibuat',{ascending:false}).limit(10000)
   ]);
   if(payments.error)throw payments.error;
   const latest=new Map();
   (payments.data||[]).forEach(p=>{const product=p.produk==='lainnya'?'personal':p.produk||'personal',key=paymentKey(branchId,product,p.kategori,{no_rekening:p.no_rekening,tanggal_jatuh_tempo:p.tanggal_jatuh_tempo});if(!latest.has(key))latest.set(key,p)});
   const unpaid=(source||[]).filter(x=>x.data?.nama&&x.data?.no_rekening&&x.data?.tanggal_jatuh_tempo).map(x=>({...x,produk:(x.data?._produk||'lainnya')==='lainnya'?'personal':x.data?._produk||'personal'})).filter(x=>latest.get(paymentKey(branchId,x.produk,x.kategori,x.data))?.status!=='sudah_bayar');
   const dayOnlyReport=v=>{const m=String(v||'').slice(0,10).match(/^\d{4}-\d{2}-(\d{2})$/);return m?Number(m[1]):0};
   const parseDayRange=value=>{const raw=String(value||'').trim();if(!raw)return {from:0,to:31};const m=raw.match(/^(\d{1,2})(?:\s*[-–]\s*(\d{1,2}))?$/);if(!m)return {from:0,to:31};const from=Number(m[1]),to=m[2]===undefined?from:Number(m[2]);return from>=1&&from<=31&&to>=from&&to<=31?{from,to}:{from:0,to:31}};
   const productGroupKey=x=>x.produk+'|'+x.kategori;
   const productGroupLabel=x=>String(x.produk||'personal').toUpperCase()+' — '+(x.kategori==='tunggakan'?'Tunggakan':'Jatuh Tempo');
   const availableGroups=[...new Map(unpaid.map(x=>[productGroupKey(x),x])).values()].sort((a,b)=>productGroupLabel(a).localeCompare(productGroupLabel(b),'id'));
   productGroup.innerHTML='<option value="all">Semua produk dan kelompok</option>'+availableGroups.map(x=>'<option value="'+esc(productGroupKey(x))+'">'+esc(productGroupLabel(x))+'</option>').join('');
   const renderUnpaid=()=>{const term=search.value.trim().toLocaleLowerCase('id'),group=productGroup.value,range=parseDayRange(dateRange.value),rows=unpaid.filter(x=>latest.get(paymentKey(branchId,x.produk,x.kategori,x.data))?.status!=='sudah_bayar'&&(()=>{const name=String(x.data?.nama||'').toLocaleLowerCase('id'),day=dayOnlyReport(x.data?.tanggal_jatuh_tempo);return (!term||name.includes(term))&&(group==='all'||productGroupKey(x)===group)&&day>=range.from&&day<=range.to})()).sort((a,b)=>dayOnlyReport(a.data?.tanggal_jatuh_tempo)-dayOnlyReport(b.data?.tanggal_jatuh_tempo));root.querySelector('#unpaidCount').textContent=rows.length.toLocaleString('id-ID')+' anggota belum bayar ditampilkan.';body.innerHTML=rows.map(x=>'<tr><td><button type="button" class="rh-name-trigger" data-unpaid-open="'+esc(x.id)+'">'+esc(x.data?.nama||'—')+'</button></td><td>'+esc(x.data?.no_rekening||'—')+'</td><td>'+esc(String(x.produk||'').toUpperCase())+'</td><td>'+esc(x.kategori==='tunggakan'?'Tunggakan':'Jatuh Tempo')+'</td><td>'+dateId(x.data?.tanggal_jatuh_tempo)+'</td><td><b style="color:#9a6a13">Belum Bayar</b></td></tr>').join('')||'<tr><td colspan="6">Tidak ada anggota belum bayar sesuai filter.</td></tr>'};
   body.addEventListener('click',e=>{const trigger=e.target.closest('[data-unpaid-open]');if(!trigger)return;activeUnpaidRow=unpaid.find(x=>x.id===trigger.dataset.unpaidOpen);if(!activeUnpaidRow)return;const x=activeUnpaidRow,raw=String(x.data?.nomor_hp||'').replace(/\D/g,''),wa=raw?(raw.startsWith('0')?'62'+raw.slice(1):raw.startsWith('62')?raw:'62'+raw):'';root.querySelector('#unpaidActionName').textContent=x.data?.nama||'Anggota';root.querySelector('#unpaidActionInfo').textContent=(x.data?.no_rekening?'No. rekening: '+x.data.no_rekening+' · ':'')+String(x.produk||'personal').toUpperCase()+' · '+(x.kategori==='tunggakan'?'Tunggakan':'Jatuh Tempo')+(wa?'':' · Nomor WhatsApp kosong');actionButtons.innerHTML='<button type="button" class="rh-action rh-send" data-unpaid-send '+(!wa?'disabled title="Nomor WhatsApp kosong"':'')+'>Ingatkan</button><button type="button" class="rh-action rh-promise" data-unpaid-promise '+(!wa?'disabled title="Nomor WhatsApp kosong"':'')+'>Janji Bayar</button>'+(wa?'<a class="rh-action rh-contact" href="https://wa.me/'+esc(wa)+'" target="_blank" rel="noopener">Hubungi</a>':'<button type="button" class="rh-action" disabled title="Nomor WhatsApp kosong">Hubungi</button>')+'<button type="button" class="rh-action rh-paid" data-unpaid-paid>Sudah Bayar</button><button type="button" class="rh-action rh-change-phone" data-unpaid-change-phone>Ganti Nomor</button>';actionModal.hidden=false;});root.querySelector('#unpaidActionClose').onclick=()=>actionModal.hidden=true;actionModal.addEventListener('click',e=>{if(e.target===actionModal)actionModal.hidden=true});actionButtons.addEventListener('click',async e=>{if(e.target.closest('.rh-contact')){actionModal.hidden=true;return}const x=activeUnpaidRow;if(!x)return;const send=e.target.closest('[data-unpaid-send]'),promise=e.target.closest('[data-unpaid-promise]'),paid=e.target.closest('[data-unpaid-paid]'),change=e.target.closest('[data-unpaid-change-phone]');if(!send&&!promise&&!paid&&!change)return;if(change){if(await changeMemberPhone(db,branchId,x)){actionModal.hidden=true;await renderUnpaid();}return}if((send||promise)&&!phone(x.data?.nomor_hp)){await showAlert('Nomor WhatsApp kosong. Silakan gunakan tombol Ganti Nomor terlebih dahulu.',{title:'Nomor WhatsApp Kosong',kind:'warning'});return}if(promise){actionModal.hidden=true;const date=await showPrompt('Masukkan tanggal janji bayar.',today(),{title:'Janji Bayar',placeholder:'Pilih tanggal',type:'date'});if(!date)return;const catatan=await showPrompt('Tambahkan catatan janji bayar (opsional).','',{title:'Catatan Janji Bayar',placeholder:'Keterangan tambahan'});if(catatan===null)return;const {error}=await db.rpc('buat_janji_bayar_excel',{p_cabang_id:branchId,p_source_row_id:x.id,p_tanggal_janji:date,p_catatan:catatan});if(error){await showAlert('Janji bayar gagal disimpan: '+error.message,{title:'Gagal Menyimpan',kind:'error'});return}actionModal.hidden=true;await showAlert('Janji bayar berhasil dicatat. Pengingat otomatis mengikuti jadwal Janji Bayar yang diatur khusus untuk cabang ini.',{title:'Berhasil',kind:'success'});return}if(paid){const payload={cabang_id:branchId,owner_id:user.id,source_row_id:x.id,produk:x.produk,kategori:x.kategori,no_rekening:String(x.data.no_rekening).trim(),nama:String(x.data.nama||'Anggota'),nomor_hp:x.data.nomor_hp||null,alamat:x.data.alamat||null,tanggal_jatuh_tempo:String(x.data.tanggal_jatuh_tempo).slice(0,10),tanggal_bayar:today(),status:'sudah_bayar',dicatat_oleh:user.id,dicatat_oleh_nama:user.user_metadata?.full_name||user.email||'Petugas',diperbarui:new Date().toISOString()};const {error}=await db.from('pengingat_excel_pembayaran').insert(payload);if(error){await showAlert('Status pembayaran gagal disimpan: '+error.message,{title:'Gagal Menyimpan',kind:'error'});return}latest.set(paymentKey(branchId,x.produk,x.kategori,x.data),payload);actionModal.hidden=true;renderUnpaid();await showAlert('Pembayaran berhasil dicatat. Pengingat untuk periode ini dinonaktifkan.',{title:'Status Pembayaran',kind:'success'});return}if(send){try{const preview=await buildReminderPreview(db,branchId,user.id,{...x,kategori:x.kategori});const approved=await showReminderPreview(preview);if(!approved)return;send.disabled=true;send.textContent='Mengirim…';const {data:riwayatId,error}=await db.rpc('kirim_pengingat_excel',{p_cabang_id:branchId,p_source_row_id:x.id});if(error)throw error;const result=await waitExcelResponse(db,branchId,riwayatId);actionModal.hidden=true;await showAlert(result?.status==='gagal'?'Pengiriman gagal: '+(result.failed_reason||result.detail||'Fonnte menolak permintaan.'):'Permintaan pengingat tercatat. Status selanjutnya diperbarui melalui webhook Fonnte.',{title:'Pengingat Diproses',kind:result?.status==='gagal'?'error':'success'});}catch(error){send.disabled=false;send.textContent='Ingatkan';await showAlert('Pengingat gagal dikirim: '+(error.message||String(error)),{title:'Pengiriman Gagal',kind:'error'})}}});[search,dateRange].forEach(el=>el.addEventListener('input',renderUnpaid));productGroup.addEventListener('change',renderUnpaid);renderUnpaid();enableMouseDragScroll(root);return;
  }
  if(page==='paid'){
  root.innerHTML=cardStyle+`<section class="reminder-home-card"><div class="eyebrow">LAPORAN PEMBAYARAN</div><h2>Riwayat Sudah Bayar</h2><p class="reminder-home-muted">Hanya catatan status pembayaran anggota pada cabang ${esc(branch?.nama||'aktif')}. Pembatalan status juga ditampilkan sebagai jejak perubahan.</p><div class="excel-inline-filters"><label>Cari nama / rekening<input class="excel-filter-input" id="paidSearch" type="search" placeholder="Ketik nama atau nomor rekening…"></label><label>Status<select class="excel-filter-input" id="paidStatus"><option value="all">Semua riwayat</option><option value="sudah_bayar">Sudah Bayar</option><option value="dibatalkan">Dibatalkan</option></select></label></div><p class="reminder-home-muted" id="paidCount">Memuat riwayat…</p><div class="reminder-home-scroll"><table class="reminder-home-table"><thead><tr><th>Nama Anggota</th><th>No. Rekening</th><th>Produk</th><th>Kelompok</th><th>Jatuh Tempo</th><th>Tanggal Bayar</th><th>Petugas</th><th>Status</th></tr></thead><tbody id="paidRows"><tr><td colspan="8">Memuat riwayat pembayaran…</td></tr></tbody></table></div></section>`;
  const paidBody=root.querySelector('#paidRows'),paidSearch=root.querySelector('#paidSearch'),paidStatus=root.querySelector('#paidStatus');
  const {data,error}=await db.from('pengingat_excel_pembayaran').select('nama,no_rekening,produk,kategori,tanggal_jatuh_tempo,tanggal_bayar,status,dicatat_oleh_nama,dibuat,diperbarui').eq('cabang_id',branchId).order('diperbarui',{ascending:false}).limit(2000);
  if(error){paidBody.innerHTML='<tr><td colspan="8">Riwayat pembayaran gagal dimuat: '+esc(error.message)+'</td></tr>';showAlert('Riwayat pembayaran gagal dimuat: '+error.message,{title:'Gagal Memuat Laporan',kind:'error'});return}
  const renderPaid=()=>{const term=paidSearch.value.trim().toLocaleLowerCase('id'),status=paidStatus.value,rows=(data||[]).filter(x=>(status==='all'||x.status===status)&&(!term||String(x.nama||'').toLocaleLowerCase('id').includes(term)||String(x.no_rekening||'').toLocaleLowerCase('id').includes(term)));root.querySelector('#paidCount').textContent=rows.length.toLocaleString('id-ID')+' catatan pembayaran ditampilkan.';paidBody.innerHTML=rows.map(x=>'<tr class="'+(x.status==='sudah_bayar'?'rh-paid-row':'')+'"><td><b>'+esc(x.nama)+'</b></td><td>'+esc(x.no_rekening)+'</td><td>'+esc(String(x.produk||'').toUpperCase())+'</td><td>'+esc(x.kategori==='tunggakan'?'Tunggakan':'Jatuh Tempo')+'</td><td>'+dateId(x.tanggal_jatuh_tempo)+'</td><td>'+dateId(x.tanggal_bayar)+'</td><td>'+esc(x.dicatat_oleh_nama||'—')+'</td><td><b style="color:'+(x.status==='sudah_bayar'?'#18733b':'#a34b3d')+'">'+(x.status==='sudah_bayar'?'Sudah Bayar':'Dibatalkan')+'</b></td></tr>').join('')||'<tr><td colspan="8">Belum ada riwayat pembayaran.</td></tr>'};
  paidSearch.addEventListener('input',renderPaid);paidStatus.addEventListener('change',renderPaid);renderPaid();return;
 }
 root.innerHTML=cardStyle+`<section class="reminder-home-card"><div class="eyebrow">LAPORAN PENGIRIMAN</div><h2>Laporan Pengingat</h2><div id="reportHistoryPanel"><p class="reminder-home-muted">Riwayat pengiriman WhatsApp dari sistem lama dan pengingat Excel.</p><div class="reminder-home-scroll"><table class="reminder-home-table"><thead><tr><th>Waktu</th><th>Nama</th><th>Nomor HP</th><th>Jatuh Tempo</th><th>Status</th><th>Catatan</th></tr></thead><tbody id="rhHistory"><tr><td colspan="6">Memuat riwayat…</td></tr></tbody></table></div></div><div id="reportPromisePanel" hidden>
 <style>
 .promise-template-modal[hidden]{display:none!important}.promise-template-modal{position:fixed;z-index:11080;inset:0;display:grid;place-items:center;padding:16px;background:rgba(12,31,21,.62);backdrop-filter:blur(5px)}
 .promise-template-card{width:min(620px,100%);max-height:calc(100dvh - 32px);overflow:auto;background:#fff;border:1px solid #dce9df;border-radius:18px;padding:20px;box-shadow:0 22px 70px #0005;color:#20372b}
 .promise-template-card textarea{display:block;width:100%;min-height:170px;box-sizing:border-box;padding:12px;border:1px solid #dce6de;border-radius:10px;font:14px/1.6 Arial;resize:vertical}
 .promise-template-actions{display:flex;gap:9px;justify-content:flex-end;margin-top:14px}.promise-template-actions button{min-height:42px;border-radius:10px;padding:10px 15px;font-weight:750}
 .promise-template-card select{display:block;width:100%;padding:11px;border:1px solid #dce6de;border-radius:10px;background:#fff;margin-top:6px}
 @media(max-width:520px){.promise-template-card{padding:15px;border-radius:15px}.promise-template-actions{flex-direction:column}.promise-template-actions button{width:100%}}
 </style>
 <div class="excel-actions"><button type="button" id="openPromiseSchedule" class="secondary">🕒 Atur Jadwal Janji Bayar</button><button type="button" id="openPromiseTemplate" class="secondary">💬 Format Pesan Janji Bayar</button></div>
 <style>.promise-schedule-modal[hidden]{display:none!important}.promise-schedule-modal{position:fixed;z-index:11090;inset:0;display:grid;place-items:center;padding:16px;background:rgba(12,31,21,.62);backdrop-filter:blur(5px)}.promise-schedule-card{width:min(520px,100%);max-height:calc(100dvh - 32px);overflow:auto;background:#fff;border:1px solid #dce9df;border-radius:18px;padding:20px;box-shadow:0 22px 70px #0005;color:#20372b}.promise-schedule-card label{display:block;margin:12px 0;font-size:13px;font-weight:700}.promise-schedule-card input,.promise-schedule-card select{display:block;width:100%;box-sizing:border-box;padding:11px;margin-top:6px;border:1px solid #dce6de;border-radius:10px;background:#fff}.promise-schedule-actions{display:flex;gap:9px;margin-top:14px}.promise-schedule-actions button{flex:1;min-height:42px}</style><div class="promise-schedule-modal" id="promiseScheduleModal" hidden role="dialog" aria-modal="true" aria-labelledby="promiseScheduleTitle"><section class="promise-schedule-card"><div style="display:flex;justify-content:space-between;align-items:center;gap:12px"><h3 id="promiseScheduleTitle">Jadwal Janji Bayar</h3><button type="button" class="secondary" id="closePromiseSchedule">✕</button></div><p class="reminder-home-muted">Pengingat dihitung dari tanggal janji bayar. Perubahan akan langsung mengganti cron cabang ini.</p><label>Cabang<select id="promiseScheduleBranch"></select></label><label>Hari pengingat<select id="promiseScheduleDays"></select></label><label>Jam pengiriman (WIB)<input id="promiseScheduleTime" type="time" step="60" value="07:30"></label><label>Status<select id="promiseScheduleEnabled"><option value="true">Aktif</option><option value="false">Nonaktif</option></select></label><p id="promiseScheduleStatus" class="reminder-home-muted" aria-live="polite"></p><div class="promise-schedule-actions"><button type="button" id="savePromiseSchedule">Simpan Jadwal</button><button type="button" class="secondary" id="cancelPromiseSchedule">Batal</button></div></section></div><div class="promise-template-modal" id="promiseTemplateModal" hidden role="dialog" aria-modal="true" aria-labelledby="promiseTemplateTitle">
  <section class="promise-template-card">
   <div style="display:flex;align-items:center;justify-content:space-between;gap:12px"><div><div class="eyebrow">FORMAT PESAN WHATSAPP CABANG</div><h3 id="promiseTemplateTitle" style="margin:7px 0 4px">Format Pesan Janji Bayar</h3></div><button type="button" id="closePromiseTemplate" class="secondary" aria-label="Tutup popup">✕</button></div>
   <p class="reminder-home-muted">Format ini digunakan untuk pengingat Janji Bayar sesuai pengaturan H- dan jam masing-masing cabang. Gunakan variabel {nama}, {no_rekening}, {alamat}, {jenis_barang}, {tanggal_transaksi}, dan {tanggal_janji}.</p>
   <label class="excel-field">Cabang<select id="promiseTemplateBranch"></select></label>
   <label class="excel-field">Isi format pesan<textarea id="promiseTemplateText" rows="7" placeholder="Tempel atau tulis format pesan WhatsApp Janji Bayar…"></textarea></label>
   <p class="reminder-home-muted" id="promiseTemplateStatus" aria-live="polite">Format tersimpan akan dimuat sesuai cabang yang dipilih.</p>
   <div class="promise-template-actions"><button type="button" id="savePromiseTemplate">Simpan Format Pesan</button><button type="button" id="cancelPromiseTemplate" class="secondary">Batal</button></div>
  </section>
 </div>
 <p class="reminder-home-muted">Riwayat semua janji bayar dan status pesan pengingat sesuai jadwal cabang.</p><div class="reminder-home-scroll"><table class="reminder-home-table"><thead><tr><th>Tanggal Dicatat</th><th>Nama</th><th>Sumber</th><th>Janji Bayar</th><th>Catatan</th><th>Status Janji</th><th>Status WhatsApp</th><th>Waktu Kirim</th></tr></thead><tbody id="rhPromises"><tr><td colspan="8">Memuat janji bayar…</td></tr></tbody></table></div></div></section>`;
 enableMouseDragScroll(root);
 const $=x=>root.querySelector(x);
 $('#reportHistoryPanel').hidden=isPromise;$('#reportPromisePanel').hidden=!isPromise;
 const fetchPromiseRows=async()=>{const all=[];for(let offset=0;;offset+=1000){const {data,error}=await db.from('pengingat_excel_janji_bayar').select('id,nama,nomor_hp,tanggal_janji,status,created_at,produk,catatan').eq('cabang_id',branchId).order('created_at',{ascending:false}).range(offset,offset+999);if(error)return {data:null,error};all.push(...(data||[]));if(!data||data.length<1000)break}return {data:all,error:null}};
 const [legacy,current,promises]=await Promise.all([
   db.from('pengingat_anggota_riwayat').select('created_at,dikirim_pada,nama,nomor_hp,tanggal_jatuh_tempo,status,detail,pesan').eq('cabang_id',branchId).order('created_at',{ascending:false}).limit(500),
   db.from('pengingat_excel_riwayat').select('created_at,sent_at,nama,nomor_hp,tanggal_jatuh_tempo,tanggal_janji,promise_id,status,detail,failed_reason,jenis,delivered_at,read_at,pesan').eq('cabang_id',branchId).order('created_at',{ascending:false}).limit(1000),
   fetchPromiseRows()
  ]);
  const statusIcon=x=>x==='dibaca'?'<b style="color:#1677df">✓✓ Dibaca</b>':x==='sampai'?'<b style="color:#66736c">✓✓ Diterima</b>':x==='terkirim'?'<b style="color:#66736c">✓ Terkirim</b>':x==='gagal'?'<b style="color:#b42318">Gagal</b>':x==='pending'||x==='queued'?'Menunggu':'—';
  const body=$('#rhHistory');
  const historyRows=[
   ...(legacy.data||[]).map(x=>({...x,jenis:'otomatis',waktu:x.dikirim_pada||x.created_at,alasan:x.detail||''})),
   ...(current.data||[]).map(x=>({...x,waktu:x.sent_at||x.created_at,alasan:x.failed_reason||x.detail||''}))
  ].sort((a,b)=>new Date(b.waktu||0)-new Date(a.waktu||0));
  const historyErrors=[legacy.error,current.error].filter(Boolean);
  if(historyErrors.length&&historyRows.length===0){
   body.innerHTML='<tr><td colspan="6">Riwayat tidak dapat dimuat: '+esc(historyErrors.map(e=>e.message).join(' · '))+'</td></tr>';
   showAlert('Riwayat pengiriman gagal dimuat: '+historyErrors.map(e=>e.message).join(' · '),{title:'Gagal Memuat Riwayat',kind:'error'});
  }else{
   body.innerHTML=historyRows.map((x,i)=>'<tr><td>'+esc(new Date(x.waktu||x.created_at).toLocaleString('id-ID'))+'</td><td>'+esc(x.nama||'—')+'</td><td>'+esc(x.nomor_hp||'—')+'</td><td>'+dateId(x.tanggal_jatuh_tempo)+'</td><td>'+statusIcon(x.status)+'</td><td>'+esc(x.alasan||x.jenis||'—')+(x.pesan?'<button type="button" class="secondary" data-report-message="'+i+'" style="margin-top:6px">Lihat isi pesan</button>':'')+'</td></tr>').join('')||'<tr><td colspan="6">Belum ada riwayat pengiriman.</td></tr>';
   body.querySelectorAll('[data-report-message]').forEach(btn=>btn.onclick=()=>{const x=historyRows[Number(btn.dataset.reportMessage)];if(x?.pesan)showWhatsAppPreview({name:x.nama||'Anggota',phone:x.nomor_hp||'',message:x.pesan,status:x.status,sendable:false})});
   if(historyErrors.length)showAlert('Sebagian sumber riwayat tidak dapat dibaca: '+historyErrors.map(e=>e.message).join(' · '),{title:'Riwayat Sebagian',kind:'warning'});
  }
  const historyPromise=current.data||[];
 const promiseBody=$('#rhPromises');
 if(promises.error){promiseBody.innerHTML='<tr><td colspan="8">Riwayat janji bayar tidak dapat dimuat.</td></tr>';showAlert('Riwayat janji bayar gagal dimuat: '+promises.error.message,{title:'Gagal Memuat Riwayat',kind:'error'})}
 else promiseBody.innerHTML=sortByDay(promises.data||[],p=>p.tanggal_janji).map(p=>{const h=historyPromise.find(x=>x.promise_id===p.id)||null;return '<tr><td>'+esc(new Date(p.created_at).toLocaleDateString('id-ID'))+'</td><td>'+esc(p.nama)+'<small style="display:block">'+esc(p.nomor_hp||'—')+'</small></td><td>'+esc(p.produk==='kolektibilitas'?'Kolektibilitas':String(p.produk||'').toUpperCase())+'</td><td>'+dateId(p.tanggal_janji)+'</td><td>'+esc(p.catatan||'—')+'</td><td>'+esc(p.status==='aktif'?'Aktif':p.status==='terpenuhi'?'Terpenuhi':'Dibatalkan')+'</td><td>'+statusIcon(h?.status)+'</td><td>'+esc(h?.sent_at?new Date(h.sent_at).toLocaleString('id-ID'):'Belum dikirim')+'</td></tr>'}).join('')||'<tr><td colspan="8">Belum ada janji bayar yang dicatat.</td></tr>';

 const fixedBranch=user?.app_metadata?.cabang_id||null;
 const templateBranches=(branches||[]).filter(b=>!fixedBranch||b.id===fixedBranch);
 const branchOptions=templateBranches.length?templateBranches:(branch?[branch]:[]);
 
  $('#promiseScheduleBranch').innerHTML=branchOptions.map(b=>'<option value="'+esc(b.id)+'">'+esc(b.nama)+'</option>').join('');
  $('#promiseScheduleDays').innerHTML=Array.from({length:31},(_,i)=>'<option value="'+i+'">H-'+i+(i===0?' (Hari H)':'')+'</option>').join('');
  const promiseScheduleModal=$('#promiseScheduleModal'),promiseScheduleStatus=$('#promiseScheduleStatus');
  const closePromiseSchedule=()=>{promiseScheduleModal.hidden=true};
  async function loadPromiseSchedule(){
   const id=$('#promiseScheduleBranch').value;promiseScheduleStatus.textContent='Memuat jadwal…';
   const {data,error}=await db.rpc('get_jadwal_pengingat_excel',{p_cabang_id:id,p_produk:'janji_bayar',p_jenis:'janji_bayar'});
   if(error){promiseScheduleStatus.textContent='Gagal memuat jadwal: '+error.message;return}
   $('#promiseScheduleDays').value=String(data?.hari_sebelum??1);$('#promiseScheduleTime').value=data?.jam_kirim||'07:30';$('#promiseScheduleEnabled').value=String(data?.enabled!==false);promiseScheduleStatus.textContent='';
  }
  $('#openPromiseSchedule').onclick=async()=>{promiseScheduleModal.hidden=false;$('#promiseScheduleBranch').value=branchOptions.some(b=>b.id===branch?.id)?branch.id:(branchOptions[0]?.id||'');await loadPromiseSchedule()};
  $('#closePromiseSchedule').onclick=closePromiseSchedule;$('#cancelPromiseSchedule').onclick=closePromiseSchedule;
  promiseScheduleModal.addEventListener('click',e=>{if(e.target===promiseScheduleModal)closePromiseSchedule()});
  $('#promiseScheduleBranch').onchange=loadPromiseSchedule;
  $('#savePromiseSchedule').onclick=async()=>{
   const btn=$('#savePromiseSchedule'),id=$('#promiseScheduleBranch').value,time=$('#promiseScheduleTime').value,days=Number($('#promiseScheduleDays').value),enabled=$('#promiseScheduleEnabled').value==='true';
   if(!id||!time||!Number.isInteger(days)||days<0||days>30){promiseScheduleStatus.textContent='Periksa cabang, hari pengingat, dan jam pengiriman.';return}
   btn.disabled=true;btn.textContent='Menyimpan…';
   const {error}=await db.rpc('simpan_jadwal_pengingat_excel',{p_cabang_id:id,p_produk:'janji_bayar',p_jenis:'janji_bayar',p_hari_sebelum:days,p_jam_kirim:time,p_enabled:enabled});
   btn.disabled=false;btn.textContent='Simpan Jadwal';
   if(error){promiseScheduleStatus.textContent='Jadwal gagal disimpan: '+error.message;return}
   await showAlert(enabled?'Jadwal Janji Bayar tersimpan: H-'+days+' pukul '+time+' WIB. Cron langsung diperbarui.':'Jadwal Janji Bayar dinonaktifkan. Cron cabang ini dihentikan.',{title:'Jadwal Berhasil Disimpan',kind:'success'});closePromiseSchedule();
  };
  $('#promiseTemplateBranch').innerHTML=branchOptions.map(b=>'<option value="'+esc(b.id)+'">'+esc(b.nama)+'</option>').join('');
 const templateModal=$('#promiseTemplateModal'),templateBranch=$('#promiseTemplateBranch'),templateText=$('#promiseTemplateText'),templateStatus=$('#promiseTemplateStatus');
 async function loadPromiseTemplate(){
  const id=templateBranch.value;
  if(!id){templateStatus.textContent='';showAlert('Cabang tidak tersedia untuk akun ini.',{title:'Cabang Tidak Tersedia',kind:'warning'});templateText.value='';return}
  templateStatus.textContent='Memuat format pesan…';
  const {data,error}=await db.from('pengingat_excel_konfigurasi').select('konfigurasi').eq('cabang_id',id).eq('owner_id',user.id).eq('produk','janji_bayar').eq('jenis','janji_bayar').maybeSingle();
  if(error){templateStatus.textContent='';showAlert('Gagal memuat format pesan: '+error.message,{title:'Gagal Memuat Format',kind:'error'});return}
  templateText.value=data?.konfigurasi?.template||'';
  const selected=branchOptions.find(b=>b.id===id);
  templateStatus.textContent='';
 }
 const closePromiseTemplate=()=>{templateModal.hidden=true};
 $('#openPromiseTemplate').onclick=async()=>{templateModal.hidden=false;await loadPromiseTemplate()};
 $('#closePromiseTemplate').onclick=closePromiseTemplate;$('#cancelPromiseTemplate').onclick=closePromiseTemplate;
 templateBranch.onchange=loadPromiseTemplate;
 templateModal.addEventListener('click',e=>{if(e.target===templateModal)closePromiseTemplate()});
 $('#savePromiseTemplate').onclick=async()=>{
  const id=templateBranch.value,value=templateText.value;
  if(!id){templateStatus.textContent='';showAlert('Pilih cabang terlebih dahulu.',{title:'Cabang Belum Dipilih',kind:'warning'});return}
  if(!value.trim()){templateStatus.textContent='';showAlert('Format pesan belum diisi. Isi format sebelum menyimpan.',{title:'Format Belum Diisi',kind:'warning'});return}
  const btn=$('#savePromiseTemplate');btn.disabled=true;btn.textContent='Menyimpan…';
  const {error}=await db.from('pengingat_excel_konfigurasi').upsert({cabang_id:id,owner_id:user.id,produk:'janji_bayar',jenis:'janji_bayar',konfigurasi:{template:value},updated_at:new Date().toISOString()},{onConflict:'cabang_id,produk,jenis'});
  btn.disabled=false;btn.textContent='Simpan Format Pesan';
  if(error){templateStatus.textContent='';showAlert('Gagal menyimpan format pesan: '+error.message,{title:'Gagal Menyimpan Format',kind:'error'});return}
  const selected=branchOptions.find(b=>b.id===id);
  templateStatus.textContent='';showAlert('Format pesan Janji Bayar berhasil disimpan untuk cabang '+(selected?.nama||'terpilih')+'.',{title:'Berhasil',kind:'success'});closePromiseTemplate();
 };

}
export { renderBranchSettings };
