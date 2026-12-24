import { showAlert, showConfirm, showWhatsAppPreview } from './dialogs.js';
const style = `
<style>
.reminder-wrap{display:grid;gap:16px}.reminder-card{background:#fff;border:1px solid #e2ebe4;border-radius:16px;padding:18px;box-shadow:0 8px 24px #173b2810}.reminder-muted{color:#718178;font-size:13px;line-height:1.5}.reminder-actions{display:flex;gap:9px;flex-wrap:wrap;margin:12px 0}.reminder-input{width:100%;padding:11px;border:1px solid #dce6de;border-radius:9px;background:#fbfdfb;font:13px Arial}.reminder-table-wrap{overflow:auto}.reminder-table{width:100%;border-collapse:collapse;min-width:650px}.reminder-table th,.reminder-table td{padding:10px;border-bottom:1px solid #e7eee8;text-align:left;font-size:13px}.reminder-table th{background:#f3f8f4;color:#496452}.reminder-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}.reminder-stat{background:#f5faf6;border:1px solid #e0ece3;border-radius:12px;padding:13px}.reminder-stat b{font-size:22px;color:#14573b}.reminder-preview{max-height:300px;overflow:auto}.reminder-note{padding:11px;border-radius:9px;background:#edf7ef;color:#24583b;margin:10px 0}.reminder-error{background:#fff0ed;color:#913d2f}.reminder-warn{background:#fff8e8;color:#755d27}@media(max-width:650px){.reminder-grid{grid-template-columns:1fr}.reminder-card{padding:14px}.reminder-table{min-width:600px}}
</style>`;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const phone=v=>{let n=String(v??'').trim().replace(/\D/g,'');if(!n)return '';if(n.startsWith('00'))n=n.slice(2);if(n.startsWith('0'))n='62'+n.slice(1);else if(!n.startsWith('62'))n='62'+n;return /^62\d{8,13}$/.test(n)?n:''};
const dayNumber=v=>{const s=String(v??'').slice(0,10),m=s.match(/^\d{4}-\d{2}-(\d{2})$/);if(m)return Number(m[1]);const d=new Date(v);return Number.isNaN(d.getTime())?99:d.getDate()};
const sortByDay=(rows,getDate)=>[...(rows||[])].sort((a,b)=>dayNumber(getDate(a))-dayNumber(getDate(b)));
const isoDate=v=>{
 if(v instanceof Date&&!Number.isNaN(v.getTime()))return [v.getFullYear(),String(v.getMonth()+1).padStart(2,'0'),String(v.getDate()).padStart(2,'0')].join('-');
 if(typeof v==='number'&&Number.isFinite(v)){const d=new Date(Date.UTC(1899,11,30)+v*86400000);return d.toISOString().slice(0,10)}
 const s=String(v??'').trim();if(/^\d{4}-\d{2}-\d{2}$/.test(s))return s;
 let m=s.match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})$/);if(m)return m[3]+'-'+m[2].padStart(2,'0')+'-'+m[1].padStart(2,'0');
 return '';
};
const cellValue=c=>{const v=c?.value;if(v&&typeof v==='object'){if(v.text)return v.text;if(Array.isArray(v.richText))return v.richText.map(x=>x.text||'').join('');if(v.result!==undefined)return v.result}return v??''};

export async function renderReminderMembers(db,root,user,branch,branches=[]){
 const fixedBranch=user?.app_metadata?.cabang_id||null;
 const allowed=(branches||[]).filter(b=>!fixedBranch||b.id===fixedBranch);
 let active=allowed.find(b=>b.id===branch?.id)||allowed[0];
 if(!active){root.innerHTML=style+'<section class="reminder-card"><h2>Data Anggota Pengingat</h2></section>';showAlert('Tidak ada cabang yang dapat diakses oleh akun ini.',{title:'Akses Cabang Tidak Tersedia',kind:'error'});return}
 root.innerHTML=style+`
 <div class="reminder-wrap">
  <section class="reminder-card">
   <div class="eyebrow">DATA PENGINGAT TERPISAH</div><h2>Data Anggota Pengingat</h2>
   <p class="reminder-muted">Daftar ini khusus untuk pengingat WhatsApp. Tidak terhubung ke Data Anggota untuk dokumen. Impor Excel baru akan mengganti daftar pengingat pada cabang yang dipilih saja.</p>
   <label style="display:block;font-weight:bold;font-size:12px;margin:12px 0">Pilih cabang
    <select id="reminderBranch" class="reminder-input">${allowed.map(b=>'<option value="'+esc(b.id)+'">'+esc(b.nama)+' ('+esc(b.kode)+')</option>').join('')}</select>
   </label>
   <div class="reminder-actions">
    <button type="button" id="downloadReminderTemplate">↓ Unduh template Excel</button>
    <button type="button" class="secondary" id="uploadReminderExcel">↑ Impor Excel</button>
    <button type="button" class="secondary" id="refreshReminderRows">Muat ulang</button>
    <input type="file" id="reminderExcelFile" accept=".xlsx,.xlsm" hidden>
   </div>
   <p class="reminder-muted">Format kolom wajib: A Nama · B Alamat · C Nomor HP · D Tanggal Jatuh Tempo. Nomor HP disimpan sebagai teks agar angka nol di depan tidak hilang.</p>
   <div id="reminderMessage" class="reminder-note" hidden role="status"></div>
   <div class="reminder-grid">
    <div class="reminder-stat"><small>ANGGOTA PENGINGAT</small><br><b id="reminderCount">0</b></div>
    <div class="reminder-stat"><small>CABANG AKTIF</small><br><b id="reminderBranchName" style="font-size:16px">—</b></div>
   </div>
  </section>
  <section class="reminder-card" id="reminderPreviewCard" hidden>
   <div class="eyebrow">PEMERIKSAAN IMPOR</div><h3>Pratinjau data Excel</h3>
   <p class="reminder-muted" id="reminderImportSummary"></p>
   <div class="reminder-table-wrap reminder-preview"><table class="reminder-table"><thead><tr><th>Nama</th><th>Alamat</th><th>Nomor HP</th><th>Jatuh Tempo</th></tr></thead><tbody id="reminderPreviewRows"></tbody></table></div>
   <div class="reminder-actions"><button type="button" id="confirmReminderImport" disabled>Konfirmasi ganti seluruh data cabang</button><button type="button" class="secondary" id="cancelReminderImport">Batal</button></div>
  </section>
  <section class="reminder-card">
   <div class="eyebrow">DAFTAR CABANG</div><h3>Anggota untuk diingatkan</h3>
   <input id="reminderSearch" class="reminder-input" type="search" placeholder="Cari nama, alamat, atau nomor HP">
   <div class="reminder-table-wrap" style="margin-top:12px"><table class="reminder-table"><thead><tr><th>Nama</th><th>Alamat</th><th>Nomor HP</th><th>Tanggal Jatuh Tempo</th></tr></thead><tbody id="reminderRows"><tr><td colspan="4">Memuat data…</td></tr></tbody></table></div>
  </section>
  <section class="reminder-card">
   <div class="eyebrow">RIWAYAT PENGIRIMAN</div><h3>Riwayat WhatsApp</h3>
   <p class="reminder-muted">Riwayat pengiriman disimpan terpisah dari daftar impor, sehingga tidak ikut terhapus ketika daftar anggota pengingat diganti.</p>
   <div class="reminder-table-wrap"><table class="reminder-table"><thead><tr><th>Waktu</th><th>Nama</th><th>Nomor HP</th><th>Jatuh Tempo</th><th>Status</th><th>Catatan</th></tr></thead><tbody id="reminderHistoryRows"><tr><td colspan="6">Memuat riwayat…</td></tr></tbody></table></div>
  </section>
 </div>`;
 const $=s=>root.querySelector(s);
 const msg=(t,error=false)=>{if(t)showAlert(t,{title:error?'Terjadi Kesalahan':'Pemberitahuan',kind:error?'error':'success'})};
 let rows=[],pendingRows=null,excelModule=null;
 const selectedBranch=()=>allowed.find(b=>b.id===$('#reminderBranch').value)||active;
 async function excel(){if(!excelModule){const m=await import('https://esm.sh/exceljs@4.4.0?bundle');excelModule=m.default||m}return excelModule}
 async function template(){const ExcelJS=await excel(),wb=new ExcelJS.Workbook(),ws=wb.addWorksheet('Data Pengingat');ws.addRow(['Nama','Alamat','Nomor HP','Tanggal Jatuh Tempo']);ws.getRow(1).font={bold:true,color:{argb:'FFFFFFFF'}};ws.getRow(1).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF176C4B'}};ws.getRow(1).alignment={horizontal:'center'};ws.columns=[{width:30},{width:42},{width:22,style:{numFmt:'@'}},{width:24,style:{numFmt:'dd/mm/yyyy'}}];ws.addRow([]);ws.getCell('C2').numFmt='@';ws.getCell('D2').numFmt='dd/mm/yyyy';ws.views=[{state:'frozen',ySplit:1}];const buf=await wb.xlsx.writeBuffer(),blob=new Blob([buf],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),filename='Template-Data-Anggota-Pengingat.xlsx';if(typeof window.showSaveFilePicker==='function'){const handle=await window.showSaveFilePicker({suggestedName:filename,types:[{description:'File Excel',accept:{'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':['.xlsx']}}]});const writable=await handle.createWritable();await writable.write(blob);await writable.close();return}const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)}
 function normalizeHeader(v){return String(v??'').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z]/g,'')}
 async function parseExcel(file){const ExcelJS=await excel(),wb=new ExcelJS.Workbook();await wb.xlsx.load(await file.arrayBuffer());const ws=wb.worksheets[0];if(!ws)throw new Error('File Excel tidak memiliki lembar kerja.');const headers=ws.getRow(1).values.slice(1).map(normalizeHeader);const expected=['nama','alamat','nomorhp','tanggaljatuhtempo'];const indices=expected.map(h=>headers.indexOf(h));if(indices.some(i=>i<0))throw new Error('Header harus tepat: Nama, Alamat, Nomor HP, Tanggal Jatuh Tempo. Unduh template resmi terlebih dahulu.');const data=[],errors=[],seen=new Set();for(let n=2;n<=ws.rowCount;n++){const row=ws.getRow(n),raw=indices.map(i=>cellValue(row.getCell(i+1)));if(raw.every(v=>String(v??'').trim()===''))continue;const nama=String(raw[0]??'').trim(),alamat=String(raw[1]??'').trim(),nomor_hp=phone(raw[2]),tanggal_jatuh_tempo=isoDate(raw[3]);const issues=[];if(!nama)issues.push('nama kosong');if(!alamat)issues.push('alamat kosong');if(!nomor_hp)issues.push('nomor HP tidak valid');if(!tanggal_jatuh_tempo)issues.push('tanggal jatuh tempo tidak valid');if(nomor_hp&&seen.has(nomor_hp))issues.push('nomor HP duplikat');if(nomor_hp)seen.add(nomor_hp);if(issues.length)errors.push('Baris '+n+': '+issues.join(', '));else data.push({nama,alamat,nomor_hp,tanggal_jatuh_tempo})}if(!data.length)throw new Error(errors.length?'Tidak ada baris valid. '+errors.slice(0,5).join(' · '):'File tidak berisi data anggota.');if(errors.length)throw new Error('Impor dibatalkan karena ada '+errors.length+' baris bermasalah. '+errors.slice(0,8).join(' · '));return data}
 async function loadRows(){
  active=selectedBranch();$('#reminderBranchName').textContent=active.nama;
  $('#reminderRows').innerHTML='<tr><td colspan="4">Memuat data…</td></tr>';
  $('#reminderHistoryRows').innerHTML='<tr><td colspan="6">Memuat riwayat…</td></tr>';
  const [a,legacy,current]=await Promise.all([
   db.from('pengingat_anggota').select('id,nama,alamat,nomor_hp,tanggal_jatuh_tempo').eq('cabang_id',active.id).order('tanggal_jatuh_tempo'),
   db.from('pengingat_anggota_riwayat').select('created_at,dikirim_pada,nama,nomor_hp,tanggal_jatuh_tempo,status,detail,pesan').eq('cabang_id',active.id).order('created_at',{ascending:false}).limit(500),
   db.from('pengingat_excel_riwayat').select('created_at,sent_at,nama,nomor_hp,tanggal_jatuh_tempo,status,detail,failed_reason,pesan,jenis').eq('cabang_id',active.id).order('created_at',{ascending:false}).limit(1000)
  ]);
  if(a.error){
   $('#reminderRows').innerHTML='<tr><td colspan="4">Gagal memuat: '+esc(a.error.message)+'</td></tr>';
   msg('Data tidak dapat dimuat. Periksa hak akses cabang dan kebijakan database.',true);return;
  }
  rows=sortByDay(a.data||[],x=>x.tanggal_jatuh_tempo);
  $('#reminderCount').textContent=rows.length.toLocaleString('id-ID');drawRows();
  const historyErrors=[legacy.error,current.error].filter(Boolean);
  const historyRows=[
   ...(legacy.data||[]).map(x=>({...x,jenis:'otomatis',waktu:x.dikirim_pada||x.created_at,alasan:x.detail||''})),
   ...(current.data||[]).map(x=>({...x,waktu:x.sent_at||x.created_at,alasan:x.failed_reason||x.detail||''}))
  ].sort((x,y)=>new Date(y.waktu||0)-new Date(x.waktu||0));
  if(historyErrors.length&&historyRows.length===0){
   $('#reminderHistoryRows').innerHTML='<tr><td colspan="6">Riwayat gagal dimuat: '+esc(historyErrors.map(e=>e.message).join(' · '))+'</td></tr>';
   msg('Riwayat WhatsApp tidak dapat dibaca: '+historyErrors.map(e=>e.message).join(' · '),true);
  }else{
   const labels={queued:'Menunggu Fonnte',pending:'Menunggu',processing:'Diproses',sent:'Terkirim',terkirim:'Terkirim',sampai:'Sampai',delivered:'Sampai',dibaca:'Dibaca',read:'Dibaca',gagal:'Gagal',failed:'Gagal',dilewati:'Dilewati'};
   $('#reminderHistoryRows').innerHTML=historyRows.map((x,i)=>'<tr><td>'+esc(x.waktu?new Date(x.waktu).toLocaleString('id-ID'):'—')+'</td><td>'+esc(x.nama||'—')+'</td><td>'+esc(x.nomor_hp||'—')+'</td><td>'+esc(x.tanggal_jatuh_tempo?new Date(x.tanggal_jatuh_tempo+'T00:00:00').toLocaleDateString('id-ID',{day:'numeric',month:'long',year:'numeric'}):'—')+'</td><td>'+esc(labels[String(x.status||'').toLowerCase()]||x.status||'—')+'</td><td>'+esc(x.alasan||'—')+(x.pesan?'<button type="button" class="secondary" data-reminder-message="'+i+'" style="margin-top:6px">Lihat isi pesan</button>':'')+'</td></tr>').join('')||'<tr><td colspan="6">Belum ada riwayat pengiriman.</td></tr>';
   $('#reminderHistoryRows').querySelectorAll('[data-reminder-message]').forEach(btn=>btn.onclick=()=>{const x=historyRows[Number(btn.dataset.reminderMessage)];if(x?.pesan)showWhatsAppPreview({name:x.nama||'Anggota',phone:x.nomor_hp||'',message:x.pesan,sendable:false})});
   if(historyErrors.length)msg('Sebagian sumber riwayat tidak dapat dibaca: '+historyErrors.map(e=>e.message).join(' · '),true);
  }
 }
 function drawRows(){const term=$('#reminderSearch').value.trim().toLowerCase();const list=rows.filter(r=>[r.nama,r.alamat,r.nomor_hp].some(v=>String(v||'').toLowerCase().includes(term)));$('#reminderRows').innerHTML=list.map(r=>'<tr><td><b>'+esc(r.nama)+'</b></td><td>'+esc(r.alamat)+'</td><td>'+esc(r.nomor_hp)+'</td><td>'+esc(new Date(r.tanggal_jatuh_tempo+'T00:00:00').toLocaleDateString('id-ID'))+'</td></tr>').join('')||'<tr><td colspan="4">Belum ada data untuk cabang ini.</td></tr>'}
 $('#downloadReminderTemplate').onclick=async()=>{try{await template();msg('Template Excel berhasil disimpan.')}catch(e){if(e?.name==='AbortError')return;msg('Template gagal disimpan: '+e.message,true)}};
 $('#uploadReminderExcel').onclick=()=>$('#reminderExcelFile').click();
 $('#reminderExcelFile').onchange=async e=>{const file=e.target.files?.[0];e.target.value='';if(!file)return;try{pendingRows=await parseExcel(file);$('#reminderImportSummary').textContent=pendingRows.length.toLocaleString('id-ID')+' baris valid. Data lama pada cabang '+selectedBranch().nama+' belum diubah. Periksa pratinjau, lalu konfirmasi untuk mengganti daftar cabang tersebut.';$('#reminderPreviewRows').innerHTML=pendingRows.slice(0,15).map(r=>'<tr><td>'+esc(r.nama)+'</td><td>'+esc(r.alamat)+'</td><td>'+esc(r.nomor_hp)+'</td><td>'+esc(new Date(r.tanggal_jatuh_tempo+'T00:00:00').toLocaleDateString('id-ID'))+'</td></tr>').join('')+(pendingRows.length>15?'<tr><td colspan="4">… dan '+(pendingRows.length-15)+' baris lainnya</td></tr>':'');$('#reminderPreviewCard').hidden=false;$('#confirmReminderImport').disabled=false;msg('File lolos pemeriksaan. Belum ada data yang diubah.')}catch(err){pendingRows=null;$('#reminderPreviewCard').hidden=true;msg(err.message||'File Excel gagal dibaca.',true)}};
 $('#confirmReminderImport').onclick=async()=>{if(!pendingRows?.length)return;const b=selectedBranch();if(!await showConfirm('Ganti seluruh '+rows.length+' data pengingat lama pada cabang '+b.nama+' dengan '+pendingRows.length+' data dari Excel? Data Anggota utama dan cabang lain tidak akan berubah.',{title:'Konfirmasi Penggantian Data',okText:'Ya, Ganti Data'}))return;const btn=$('#confirmReminderImport');btn.disabled=true;btn.textContent='Menyimpan…';const {data,error}=await db.rpc('ganti_data_anggota_pengingat',{p_cabang_id:b.id,p_rows:pendingRows});btn.disabled=false;btn.textContent='Konfirmasi ganti seluruh data cabang';if(error){msg('Impor gagal. Data lama tetap dipertahankan: '+error.message,true);return}const count=Number(data?.jumlah??pendingRows.length);pendingRows=null;$('#reminderPreviewCard').hidden=true;msg('Berhasil mengganti data pengingat cabang '+b.nama+'. '+count+' anggota tersimpan. Riwayat pengiriman tidak dihapus.');await loadRows()};
 $('#cancelReminderImport').onclick=()=>{pendingRows=null;$('#reminderPreviewCard').hidden=true;msg('Impor dibatalkan. Data lama tidak berubah.')};
 $('#refreshReminderRows').onclick=loadRows;$('#reminderBranch').value=active.id;$('#reminderBranch').onchange=()=>{pendingRows=null;$('#reminderPreviewCard').hidden=true;loadRows()};$('#reminderSearch').oninput=drawRows;await loadRows();
}
