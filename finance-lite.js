import { renderBranchSettings } from './finance.js';
import { renderReminderMembers } from './reminder.js';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const dateId = v => v ? new Date(String(v).slice(0,10)+'T00:00:00').toLocaleDateString('id-ID',{day:'2-digit',month:'long',year:'numeric'}) : '—';
const today = () => { const d=new Date(); return new Date(d-d.getTimezoneOffset()*60000).toISOString().slice(0,10); };
const cardStyle = `<style>
.reminder-home{display:grid;gap:16px}.reminder-home-card{background:#fff;border:1px solid #e2ebe4;border-radius:16px;padding:18px;box-shadow:0 8px 24px #173b2810}.reminder-home-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}.reminder-home-stat{background:#f4faf6;border:1px solid #e0ece3;border-radius:12px;padding:14px}.reminder-home-stat small{display:block;color:#718178;font-weight:700}.reminder-home-stat strong{display:block;color:#14573b;font-size:26px;margin-top:5px}.reminder-home-muted{font-size:13px;color:#718178;line-height:1.5}.reminder-home-table{width:100%;border-collapse:collapse;min-width:520px}.reminder-home-table th,.reminder-home-table td{padding:10px;border-bottom:1px solid #e7eee8;text-align:left;font-size:13px}.reminder-home-table th{background:#f3f8f4;color:#496452}.reminder-home-scroll{overflow:auto}@media(max-width:650px){.reminder-home-grid{grid-template-columns:1fr}.reminder-home-card{padding:14px}}
</style>`;

export async function renderDashboard(db,root,user,branch){
 const branchId=branch?.id;
 root.innerHTML=cardStyle+'<div class="reminder-home"><section class="reminder-home-card"><div class="eyebrow">RINGKASAN PENGINGAT</div><h2>Pengingat Jatuh Tempo</h2><p class="reminder-home-muted">Ringkasan anggota pengingat pada cabang '+esc(branch?.nama||'aktif')+'. Data anggota dokumen tetap tersimpan terpisah.</p><div class="reminder-home-grid"><div class="reminder-home-stat"><small>TOTAL ANGGOTA</small><strong id="rhTotal">—</strong></div><div class="reminder-home-stat"><small>SUDAH JATUH TEMPO</small><strong id="rhLate">—</strong></div><div class="reminder-home-stat"><small>JATUH TEMPO 7 HARI</small><strong id="rhSoon">—</strong></div></div></section><section class="reminder-home-card"><h3>Jatuh tempo terdekat</h3><div class="reminder-home-scroll"><table class="reminder-home-table"><thead><tr><th>Nama</th><th>Nomor HP</th><th>Tanggal jatuh tempo</th></tr></thead><tbody id="rhRows"><tr><td colspan="3">Memuat data…</td></tr></tbody></table></div></section></div>';
 const {data,error}=await db.from('pengingat_anggota').select('nama,nomor_hp,tanggal_jatuh_tempo').eq('cabang_id',branchId).order('tanggal_jatuh_tempo');
 if(error){root.querySelector('#rhRows').innerHTML='<tr><td colspan="3">'+esc(error.message)+'</td></tr>';return}
 const rows=data||[],now=today(),limit=new Date(now+'T00:00:00');limit.setDate(limit.getDate()+7);const end=limit.toISOString().slice(0,10);
 root.querySelector('#rhTotal').textContent=rows.length.toLocaleString('id-ID');
 root.querySelector('#rhLate').textContent=rows.filter(x=>x.tanggal_jatuh_tempo<now).length.toLocaleString('id-ID');
 root.querySelector('#rhSoon').textContent=rows.filter(x=>x.tanggal_jatuh_tempo>=now&&x.tanggal_jatuh_tempo<=end).length.toLocaleString('id-ID');
 root.querySelector('#rhRows').innerHTML=rows.slice(0,20).map(x=>'<tr><td><b>'+esc(x.nama)+'</b></td><td>'+esc(x.nomor_hp)+'</td><td>'+dateId(x.tanggal_jatuh_tempo)+'</td></tr>').join('')||'<tr><td colspan="3">Belum ada data anggota pengingat.</td></tr>';
}

export async function renderFinancing(db,root,user,branch,members,branches=[]){
 return renderReminderMembers(db,root,user,branch,branches.length?branches:[branch].filter(Boolean));
}

export async function renderReport(db,root,user,branch){
 const branchId=branch?.id;
 root.innerHTML=cardStyle+'<section class="reminder-home-card"><div class="eyebrow">LAPORAN PENGIRIMAN</div><h2>Riwayat Pengingat WhatsApp</h2><p class="reminder-home-muted">Riwayat pengingat disimpan terpisah dari daftar anggota. Tidak ada pencatatan nominal pembiayaan atau transaksi.</p><div class="reminder-home-scroll"><table class="reminder-home-table"><thead><tr><th>Waktu</th><th>Nama</th><th>Nomor HP</th><th>Jatuh Tempo</th><th>Status</th><th>Catatan</th></tr></thead><tbody id="rhHistory"><tr><td colspan="6">Memuat riwayat…</td></tr></tbody></table></div></section>';
 const {data,error}=await db.from('pengingat_anggota_riwayat').select('created_at,dikirim_pada,nama,nomor_hp,tanggal_jatuh_tempo,status,detail').eq('cabang_id',branchId).order('created_at',{ascending:false}).limit(200);
 const body=root.querySelector('#rhHistory');
 if(error){body.innerHTML='<tr><td colspan="6">'+esc(error.message)+'</td></tr>';return}
 body.innerHTML=(data||[]).map(x=>'<tr><td>'+esc(new Date(x.dikirim_pada||x.created_at).toLocaleString('id-ID'))+'</td><td>'+esc(x.nama)+'</td><td>'+esc(x.nomor_hp)+'</td><td>'+dateId(x.tanggal_jatuh_tempo)+'</td><td>'+esc(x.status)+'</td><td>'+esc(x.detail||'—')+'</td></tr>').join('')||'<tr><td colspan="6">Belum ada riwayat pengiriman.</td></tr>';
}
export { renderBranchSettings };
