import { renderBranchSettings } from './finance.js';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const dateId = v => v ? new Date(String(v).slice(0,10)+'T00:00:00').toLocaleDateString('id-ID',{day:'2-digit',month:'long',year:'numeric'}) : '—';
const today = () => { const d=new Date(); return new Date(d-d.getTimezoneOffset()*60000).toISOString().slice(0,10); };
const cardStyle = `<style>
.reminder-home{display:grid;gap:16px}.reminder-home-card{background:#fff;border:1px solid #e2ebe4;border-radius:16px;padding:18px;box-shadow:0 8px 24px #173b2810}.reminder-home-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}.reminder-home-stat{background:#f4faf6;border:1px solid #e0ece3;border-radius:12px;padding:14px}.reminder-home-stat small{display:block;color:#718178;font-weight:700}.reminder-home-stat strong{display:block;color:#14573b;font-size:26px;margin-top:5px}.reminder-home-muted{font-size:13px;color:#718178;line-height:1.5}.reminder-home-table{width:100%;border-collapse:collapse;min-width:760px}.reminder-home-table th,.reminder-home-table td{padding:10px;border-bottom:1px solid #e7eee8;text-align:left;font-size:13px}.reminder-home-table th{background:#f3f8f4;color:#496452}.reminder-home-scroll{overflow:auto}.excel-tabs{display:flex;gap:8px;flex-wrap:wrap;margin:14px 0}.excel-tabs button{background:#eaf2ec;color:#18583d}.excel-tabs button.active{background:#0b5138;color:#fff}.excel-tabs button:disabled{opacity:.45;cursor:not-allowed}.excel-page-nav{display:flex;flex-direction:column;gap:6px;width:100%;max-width:190px;padding:10px;margin:12px 0;background:#f0f8f2;border:1px solid #dcebe0;border-radius:13px}.excel-page-nav button{background:transparent!important;color:#315b43!important;text-align:left;border-radius:9px;padding:12px 13px}.excel-page-nav button.active{background:#d5efdf!important;color:#104b32!important;box-shadow:inset 3px 0 #229b78}.excel-page-nav .eyebrow{padding:4px 8px}.excel-note{padding:12px;border-radius:10px;background:#eef7f0;color:#24583b;margin:12px 0;line-height:1.5}.excel-note.error{background:#fff0ed;color:#913d2f}.excel-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}.excel-field{display:block;font-weight:bold;font-size:12px;color:#42574a;margin:12px 0}.excel-field select,.excel-field textarea,.excel-field input{display:block;width:100%;padding:11px;border:1px solid #dce6de;border-radius:9px;margin-top:6px;background:#fbfdfb;font:14px Arial}.excel-table{width:100%;border-collapse:collapse;min-width:850px}.excel-table th,.excel-table td{padding:9px;border-bottom:1px solid #e7eee8;text-align:left;font-size:12px;white-space:nowrap}.excel-table th{background:#f3f8f4;color:#496452}.excel-actions{display:flex;gap:8px;flex-wrap:wrap;margin:12px 0}.excel-actions button{min-height:42px}.excel-preview{max-height:360px;overflow:auto}.excel-muted{color:#718178;font-size:13px;line-height:1.5}@media(max-width:650px){.reminder-home-grid,.excel-grid{grid-template-columns:1fr}.reminder-home-card{padding:14px}.excel-actions{flex-direction:column}.excel-actions button{width:100%}}
</style>`;

export async function renderDashboard(db,root,user,branch){
 const branchId=branch?.id;
 root.innerHTML=cardStyle+'<div class="reminder-home"><section class="reminder-home-card"><div class="eyebrow">RINGKASAN PENGINGAT</div><h2>Pengingat Jatuh Tempo</h2><p class="reminder-home-muted">Ringkasan pengingat pada cabang '+esc(branch?.nama||'aktif')+'. Data anggota dokumen tetap tersimpan terpisah.</p><div class="reminder-home-grid"><div class="reminder-home-stat"><small>TOTAL ANGGOTA</small><strong id="rhTotal">—</strong></div><div class="reminder-home-stat"><small>SUDAH JATUH TEMPO</small><strong id="rhLate">—</strong></div><div class="reminder-home-stat"><small>JATUH TEMPO 7 HARI</small><strong id="rhSoon">—</strong></div></div></section><section class="reminder-home-card"><h3>Jatuh tempo terdekat</h3><div class="reminder-home-scroll"><table class="reminder-home-table"><thead><tr><th>Nama</th><th>Nomor HP</th><th>Tanggal jatuh tempo</th></tr></thead><tbody id="rhRows"><tr><td colspan="3">Memuat data…</td></tr></tbody></table></div></section></div>';
 const {data,error}=await db.from('pengingat_anggota').select('nama,nomor_hp,tanggal_jatuh_tempo').eq('cabang_id',branchId).order('tanggal_jatuh_tempo');
 if(error){root.querySelector('#rhRows').innerHTML='<tr><td colspan="3">'+esc(error.message)+'</td></tr>';return}
 const rows=data||[],now=today(),limit=new Date(now+'T00:00:00');limit.setDate(limit.getDate()+7);const end=limit.toISOString().slice(0,10);
 root.querySelector('#rhTotal').textContent=rows.length.toLocaleString('id-ID');
 root.querySelector('#rhLate').textContent=rows.filter(x=>x.tanggal_jatuh_tempo<now).length.toLocaleString('id-ID');
 root.querySelector('#rhSoon').textContent=rows.filter(x=>x.tanggal_jatuh_tempo>=now&&x.tanggal_jatuh_tempo<=end).length.toLocaleString('id-ID');
 root.querySelector('#rhRows').innerHTML=rows.slice(0,20).map(x=>'<tr><td><b>'+esc(x.nama)+'</b></td><td>'+esc(x.nomor_hp)+'</td><td>'+dateId(x.tanggal_jatuh_tempo)+'</td></tr>').join('')||'<tr><td colspan="3">Belum ada data anggota pengingat.</td></tr>';
}

export async function renderFinancing(db,root,user,branch,members,branches=[]){
 const fixedBranch=user?.app_metadata?.cabang_id||null;
 const allowed=(branches||[]).filter(b=>!fixedBranch||b.id===fixedBranch);
 let active=allowed.find(b=>b.id===branch?.id)||allowed[0];
 if(!active){root.innerHTML=cardStyle+'<section class="reminder-home-card"><h2>Pembiayaan</h2><p class="excel-note error">Tidak ada cabang yang dapat diakses oleh akun ini.</p></section>';return}
 root.innerHTML=cardStyle+`
 <div class="reminder-home">
  <section class="reminder-home-card">
   <div class="eyebrow">PENGINGAT PEMBIAYAAN</div><h2>Pembiayaan</h2>
   <p class="reminder-home-muted">Pembiayaan memiliki dua kelompok data. Pada Lainnya, pilih halaman Jatuh Tempo atau Tunggakan melalui navigasi samping. Data dan pengaturan tetap terpisah per cabang dan kategori.</p>
   <label class="excel-field">Cabang aktif<select id="excelBranch">${allowed.map(b=>'<option value="'+esc(b.id)+'">'+esc(b.nama)+' ('+esc(b.kode)+')</option>').join('')}</select></label>
   <div class="excel-tabs"><button type="button" id="excelMgb">MGB</button><button type="button" id="excelLainnya" class="active">Lainnya</button></div>
   <aside class="excel-page-nav" id="excelSubtabs" aria-label="Halaman Lainnya"><div class="eyebrow">HALAMAN LAINNYA</div><button type="button" data-kind="jatuh_tempo" class="active">◷ &nbsp; Jatuh Tempo</button><button type="button" data-kind="tunggakan">▤ &nbsp; Tunggakan</button></aside>
   <div id="excelStatus" class="excel-note" hidden role="status"></div>
   <div class="excel-actions"><button type="button" id="excelUpload">↑ Unggah Excel</button><input type="file" id="excelFile" accept=".xls,.xlsx,.xlsm" hidden></div>
   <p class="excel-muted" id="excelHelp">Gunakan file Tunggakan Pembiayaan Januari MB.xls untuk Jatuh Tempo Lainnya. Sistem membaca mulai baris 8.</p>
  </section>
  <section class="reminder-home-card" id="excelPreviewCard" hidden>
   <div class="eyebrow">PEMERIKSAAN IMPOR</div><h3>Pratinjau Excel</h3><p id="excelSummary" class="excel-muted"></p>
   <div class="excel-preview"><table class="excel-table"><thead id="excelPreviewHead"></thead><tbody id="excelPreviewBody"></tbody></table></div>
   <div class="excel-actions"><button type="button" id="excelConfirm">Simpan data cabang ini</button><button type="button" class="secondary" id="excelCancel">Batal</button></div>
  </section>
  <section class="reminder-home-card">
   <div class="eyebrow">FORMAT PESAN WHATSAPP CABANG</div><h3 id="excelTemplateTitle">Format Jatuh Tempo Lainnya</h3>
   <p class="excel-muted">Format pesan dapat ditempel atau diedit sendiri. Gunakan variabel yang tersedia: {nama}, {tanggal_jatuh_tempo}, {jumlah_angsuran}, {pokok}, {jasa}, {jumlah_tunggakan}, {no_rekening}.</p>
   <textarea id="excelTemplate" rows="5" class="excel-field" style="width:100%;padding:12px;border:1px solid #dce6de;border-radius:9px;font:14px Arial" placeholder="Tempel format pesan WhatsApp untuk kategori ini…"></textarea>
   <div class="excel-actions"><button type="button" id="excelSaveTemplate">Simpan Format Pesan</button></div>
  </section>
  <section class="reminder-home-card">
   <div class="eyebrow">DATA IMPOR</div><h3 id="excelRowsTitle">Data Jatuh Tempo Lainnya</h3>
   <p class="excel-muted" id="excelCount">Memuat data…</p>
   <div class="reminder-home-scroll"><table class="excel-table"><thead id="excelRowsHead"></thead><tbody id="excelRowsBody"><tr><td>Memuat data…</td></tr></tbody></table></div>
  </section>
 </div>`;
 const $=s=>root.querySelector(s), status=(t,err=false)=>{const e=$('#excelStatus');e.hidden=!t;e.textContent=t;e.className='excel-note'+(err?' error':'')};
 let category='lainnya',kind='jatuh_tempo',pending=null,records=[];
 const selectedBranch=()=>allowed.find(b=>b.id===$('#excelBranch').value)||active;
 const formatMoney=n=>Number(n||0).toLocaleString('id-ID');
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
  const start=kind==='tunggakan'?9:7, map=kind==='tunggakan'?{no_rekening:'B',nama:'C',alamat:'G',tanggal_jatuh_tempo:'I',nomor_hp:'J',plafond:'L',angsuran_tertunggak:'M',pokok:'N',jasa:'O',pokok_terbayarkan:'Q',tunggakan_pokok:'R',tunggakan_jasa:'T',jumlah_tunggakan:'U'}:{no_rekening:'B',nama:'D',alamat:'H',nomor_hp:'K',tanggal_transaksi:'M',tanggal_jatuh_tempo:'N',pokok:'P',jasa:'Q',tunggakan_pokok:'S',tunggakan_jasa:'T',total_angsuran_excel:'V'};
  const data=[],issues=[];
  for(let i=start;i<matrix.length;i++){const row=matrix[i];if(!row||row.every(v=>String(v??'').trim()===''))continue;
   const d={};for(const [k,col] of Object.entries(map))d[k]=cell(row,letters(col));
   const nama=String(d.nama??'').trim(),no=String(d.no_rekening??'').trim();if(!nama&&!no)continue;
   d.nama=nama;d.no_rekening=no;d.alamat=String(d.alamat??'').trim();d.nomor_hp=phone(d.nomor_hp);d.tanggal_jatuh_tempo=sheetDate(d.tanggal_jatuh_tempo);if(d.tanggal_transaksi)d.tanggal_transaksi=sheetDate(d.tanggal_transaksi);
   for(const k of ['plafond','angsuran_tertunggak','pokok','jasa','pokok_terbayarkan','tunggakan_pokok','tunggakan_jasa','jumlah_tunggakan','total_angsuran_excel'])if(d[k]!==undefined)d[k]=asNum(d[k]);
   d.jumlah_angsuran=asNum(d.pokok)+asNum(d.jasa);
   if(!d.nama)issues.push('Baris '+(i+1)+': nama kosong');
   if(!d.tanggal_jatuh_tempo)issues.push('Baris '+(i+1)+': tanggal jatuh tempo tidak terbaca');
   data.push(d);
  }
  if(!data.length)throw new Error('Tidak ditemukan data mulai baris '+(start+1)+'. Periksa apakah file yang dipilih sesuai dengan submenu '+(kind==='tunggakan'?'Tunggakan':'Jatuh Tempo')+'.');
  if(issues.length)throw new Error('Ada '+issues.length+' baris yang perlu diperbaiki. '+issues.slice(0,6).join(' · '));
  return data;
 }
 const cols=()=>kind==='tunggakan'?['no_rekening','nama','alamat','nomor_hp','tanggal_jatuh_tempo','plafond','angsuran_tertunggak','pokok','jasa','pokok_terbayarkan','tunggakan_pokok','tunggakan_jasa','jumlah_tunggakan','jumlah_angsuran']:['no_rekening','nama','alamat','nomor_hp','tanggal_jatuh_tempo','pokok','jasa','jumlah_angsuran','tunggakan_pokok','tunggakan_jasa'];
 const labels={no_rekening:'No. Rekening',nama:'Nama',alamat:'Alamat',nomor_hp:'No. HP',tanggal_jatuh_tempo:'Jatuh Tempo',plafond:'Plafond',angsuran_tertunggak:'Angsuran Tertunggak',pokok:'Pokok',jasa:'Jasa',pokok_terbayarkan:'Pokok Terbayarkan',tunggakan_pokok:'Tunggakan Pokok',tunggakan_jasa:'Tunggakan Jasa',jumlah_tunggakan:'Jumlah Tunggakan',jumlah_angsuran:'Jumlah Angsuran'};
 const display=(key,v)=>key.includes('tanggal')?dateId(v):['plafond','angsuran_tertunggak','pokok','jasa','pokok_terbayarkan','tunggakan_pokok','tunggakan_jasa','jumlah_tunggakan','jumlah_angsuran'].includes(key)?'Rp'+formatMoney(v):String(v??'—');
 async function load(){
  active=selectedBranch();$('#excelRowsTitle').textContent='Data '+(kind==='jatuh_tempo'?'Jatuh Tempo':'Tunggakan')+' Lainnya';$('#excelTemplateTitle').textContent='Format '+(kind==='jatuh_tempo'?'Jatuh Tempo':'Tunggakan')+' Lainnya';
  const [r,t]=await Promise.all([db.from('pengingat_excel_lainnya').select('id,data,created_at,batch_impor').eq('cabang_id',active.id).eq('kategori',kind).order('created_at',{ascending:false}),db.from('pengingat_template_pesan').select('template').eq('cabang_id',active.id).eq('kategori',kind).maybeSingle()]);
  if(r.error){status('Gagal membaca data: '+r.error.message,true);records=[]}else records=r.data||[];
  $('#excelTemplate').value=t.data?.template||'';
  const keys=cols();$('#excelRowsHead').innerHTML='<tr>'+keys.map(k=>'<th>'+esc(labels[k]||k)+'</th>').join('')+'</tr>';
  $('#excelRowsBody').innerHTML=records.map(x=>'<tr>'+keys.map(k=>'<td>'+esc(display(k,x.data?.[k]))+'</td>').join('')+'</tr>').join('')||'<tr><td colspan="'+keys.length+'">Belum ada data impor pada cabang ini.</td></tr>';
  $('#excelCount').textContent=records.length.toLocaleString('id-ID')+' baris tersimpan pada cabang '+active.nama+'.';
 }
 function setKind(next){kind=next;pending=null;$('#excelPreviewCard').hidden=true;$('#excelSubtabs').querySelectorAll('button[data-kind]').forEach(b=>{b.classList.toggle('active',b.dataset.kind===kind);b.setAttribute('aria-current',b.dataset.kind===kind?'page':'false')});$('#excelHelp').textContent=kind==='tunggakan'?'Gunakan file Tunggakan Angsuran Januari.xls untuk Tunggakan Lainnya. Sistem membaca mulai baris 10.':'Gunakan file Tunggakan Pembiayaan Januari MB.xls untuk Jatuh Tempo Lainnya. Sistem membaca mulai baris 8.';status('');load()}
 $('#excelBranch').value=active.id;$('#excelBranch').onchange=()=>{pending=null;$('#excelPreviewCard').hidden=true;load()};
 $('#excelMgb').onclick=()=>{category='mgb';$('#excelMgb').classList.add('active');$('#excelLainnya').classList.remove('active');$('#excelSubtabs').hidden=true;$('#excelHelp').textContent='Format Excel MGB akan ditambahkan setelah template MGB diberikan.';$('#excelUpload').disabled=true;status('Template MGB belum tersedia. Saat ini pengerjaan difokuskan pada Lainnya.');};
 $('#excelLainnya').onclick=()=>{category='lainnya';$('#excelLainnya').classList.add('active');$('#excelMgb').classList.remove('active');$('#excelSubtabs').hidden=false;$('#excelUpload').disabled=false;setKind(kind)};
 $('#excelSubtabs').querySelectorAll('button').forEach(b=>b.onclick=()=>setKind(b.dataset.kind));
 $('#excelUpload').onclick=()=>$('#excelFile').click();
 $('#excelFile').onchange=async e=>{const f=e.target.files?.[0];e.target.value='';if(!f)return;try{pending=await parseFile(f);const keys=cols();$('#excelSummary').textContent=pending.length.toLocaleString('id-ID')+' baris terbaca dari '+f.name+'. Data lama belum diubah. Periksa pratinjau sebelum menyimpan.';$('#excelPreviewHead').innerHTML='<tr>'+keys.map(k=>'<th>'+esc(labels[k]||k)+'</th>').join('')+'</tr>';$('#excelPreviewBody').innerHTML=pending.slice(0,30).map(d=>'<tr>'+keys.map(k=>'<td>'+esc(display(k,d[k]))+'</td>').join('')+'</tr>').join('')+(pending.length>30?'<tr><td colspan="'+keys.length+'">… dan '+(pending.length-30)+' baris lainnya</td></tr>':'');$('#excelPreviewCard').hidden=false;status('File berhasil dibaca. Data lama tetap aman sampai Anda menekan Simpan.')}catch(err){pending=null;$('#excelPreviewCard').hidden=true;status(err.message||'File Excel gagal dibaca.',true)}};
 $('#excelCancel').onclick=()=>{pending=null;$('#excelPreviewCard').hidden=true;status('Impor dibatalkan. Data sebelumnya tidak berubah.')};
 $('#excelConfirm').onclick=async()=>{if(!pending?.length)return;const b=selectedBranch();if(!confirm('Simpan '+pending.length+' baris untuk '+b.nama+' – '+(kind==='jatuh_tempo'?'Jatuh Tempo':'Tunggakan')+' Lainnya? Data kategori dan cabang lain tidak berubah.'))return;const btn=$('#excelConfirm');btn.disabled=true;btn.textContent='Menyimpan…';const batch=crypto.randomUUID();const payload=pending.map(data=>({cabang_id:b.id,owner_id:user.id,kategori:kind,batch_impor:batch,data}));let error=null;for(let i=0;i<payload.length;i+=250){const res=await db.from('pengingat_excel_lainnya').insert(payload.slice(i,i+250));if(res.error){error=res.error;break}}if(error){await db.from('pengingat_excel_lainnya').delete().eq('cabang_id',b.id).eq('kategori',kind).eq('batch_impor',batch);status('Penyimpanan gagal. Data lama tidak dihapus: '+error.message,true)}else{const del=await db.from('pengingat_excel_lainnya').delete().eq('cabang_id',b.id).eq('kategori',kind).neq('batch_impor',batch);if(del.error)status('Data baru tersimpan, tetapi pembersihan batch lama gagal: '+del.error.message,true);else status('Berhasil menyimpan '+pending.length+' baris untuk '+b.nama+'. Data cabang lain tetap aman.')}btn.disabled=false;btn.textContent='Simpan data cabang ini';pending=null;$('#excelPreviewCard').hidden=true;await load()};
 $('#excelSaveTemplate').onclick=async()=>{const b=selectedBranch(),value=$('#excelTemplate').value;const {error}=await db.from('pengingat_template_pesan').upsert({cabang_id:b.id,owner_id:user.id,kategori:kind,template:value,updated_at:new Date().toISOString()},{onConflict:'cabang_id,kategori'});status(error?'Gagal menyimpan format pesan: '+error.message:'Format pesan '+(kind==='jatuh_tempo'?'Jatuh Tempo':'Tunggakan')+' Lainnya berhasil disimpan untuk cabang '+b.nama+'.',!!error)};
 $('#excelSubtabs').hidden=false;$('#excelUpload').disabled=false;$('#excelHelp').textContent='Gunakan file Tunggakan Pembiayaan Januari MB.xls untuk Jatuh Tempo Lainnya. Sistem membaca mulai baris 8.';await load();
}

export async function renderReport(db,root,user,branch){
 const branchId=branch?.id;
 root.innerHTML=cardStyle+'<section class="reminder-home-card"><div class="eyebrow">LAPORAN PENGIRIMAN</div><h2>Riwayat Pengingat WhatsApp</h2><p class="reminder-home-muted">Riwayat pengiriman disimpan terpisah dari daftar impor, sehingga tidak ikut terhapus ketika data Excel diganti.</p><div class="reminder-home-scroll"><table class="reminder-home-table"><thead><tr><th>Waktu</th><th>Nama</th><th>Nomor HP</th><th>Jatuh Tempo</th><th>Status</th><th>Catatan</th></tr></thead><tbody id="rhHistory"><tr><td colspan="6">Memuat riwayat…</td></tr></tbody></table></div></section>';
 const {data,error}=await db.from('pengingat_anggota_riwayat').select('created_at,dikirim_pada,nama,nomor_hp,tanggal_jatuh_tempo,status,detail').eq('cabang_id',branchId).order('created_at',{ascending:false}).limit(200);
 const body=root.querySelector('#rhHistory');
 if(error){body.innerHTML='<tr><td colspan="6">'+esc(error.message)+'</td></tr>';return}
 body.innerHTML=(data||[]).map(x=>'<tr><td>'+esc(new Date(x.dikirim_pada||x.created_at).toLocaleString('id-ID'))+'</td><td>'+esc(x.nama)+'</td><td>'+esc(x.nomor_hp)+'</td><td>'+dateId(x.tanggal_jatuh_tempo)+'</td><td>'+esc(x.status)+'</td><td>'+esc(x.detail||'—')+'</td></tr>').join('')||'<tr><td colspan="6">Belum ada riwayat pengiriman.</td></tr>';
}
export { renderBranchSettings };
