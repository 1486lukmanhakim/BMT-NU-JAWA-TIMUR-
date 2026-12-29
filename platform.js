import {createClient} from 'https://esm.sh/@supabase/supabase-js@2.89.0';
const db=createClient('https://vfmblvkfentvokqlnhgh.supabase.co','sb_publishable_kW1VicmOscKQmp1OBRlqlg_xPhpvpGB',{auth:{persistSession:true,autoRefreshToken:true}});
const API='https://vfmblvkfentvokqlnhgh.supabase.co/functions/v1/branch-access', $=s=>document.querySelector(s);
let session=null,context=null,selectedAdmin=null;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
async function call(action,extra={}){const r=await fetch(API,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.access_token},body:JSON.stringify({action,...extra})});const j=await r.json();if(!r.ok)throw new Error(j.error||'Permintaan gagal');return j}
let noticeTimer=null;function notice(t,error=false){let el=$('#toast');if(!el){el=document.createElement('div');el.id='toast';el.className='toast';el.setAttribute('role','status');el.setAttribute('aria-live','polite');document.body.append(el)}el.textContent=t;el.className=error?'toast error':'toast success';el.hidden=false;clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>{el.classList.add('toast-hide');setTimeout(()=>el?.remove(),220)},3200)}

let branchData=null;
const fmt=v=>Number(v||0).toLocaleString('id-ID');
function fullDate(value){if(!value)return '—';const s=String(value);const m=s.match(/^(\\d{4})-(\\d{2})-(\\d{2})/);if(!m)return s;const dt=new Date(Number(m[1]),Number(m[2])-1,Number(m[3]));return dt.toLocaleDateString('id-ID',{day:'numeric',month:'long',year:'numeric'});}\nfunction renderBranchData(d){
 branchData=d;const p=$('#dataPanel');if(!p)return;
 const cards=[['Personal',d.counts.personal],['LASISMA',d.counts.lasisma],['MGB',d.counts.mgb],['Kolektibilitas',d.counts.kolektibilitas],['Riwayat WhatsApp',d.counts.whatsapp],['Janji Bayar',d.counts.promises]];
 $('#dataStats').innerHTML=cards.map(x=>'<div class="stat"><b>'+fmt(x[1])+'</b>'+x[0]+'</div>').join('');
 const rows=(items,cols)=>items.length?'<div class="data-table"><table><thead><tr>'+cols.map(c=>'<th>'+c[0]+'</th>').join('')+'</tr></thead><tbody>'+items.map(x=>'<tr>'+cols.map(c=>'<td>'+esc(c[1](x)??'—')+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>':'<p class="muted">Belum ada data.</p>';
 $('#memberData').innerHTML='<h3>Data anggota / rekening</h3><div class="member-filters"><label>Cari nama<input id="memberNameFilter" type="search" placeholder="Ketik nama anggota…"></label><label>Filter tanggal jatuh tempo (1–31)<input id="memberDayFilter" inputmode="numeric" type="number" min="1" max="31" placeholder="Contoh: 10"></label><button type="button" class="secondary" id="clearMemberFilters">Reset filter</button></div><p id="memberResultCount" class="muted"></p><div id="memberTable"></div><p class="muted"><span class="paid-swatch"></span>Kuning = Sudah Bayar</p>';
 const renderMembers=()=>{
  const name=($('#memberNameFilter').value||'').trim().toLocaleLowerCase('id-ID'),dayText=($('#memberDayFilter').value||'').trim(),day=dayText?Number(dayText):null;
  let list=[...d.members].filter(x=>(!name||String(x.nama||'').toLocaleLowerCase('id-ID').includes(name))&&(!day||(x.tanggal_jatuh_tempo&&Number(String(x.tanggal_jatuh_tempo).slice(8,10))===day)));
  list.sort((a,b)=>{const da=Number(String(a.tanggal_jatuh_tempo||'9999-99-99').slice(8,10))||99,db=Number(String(b.tanggal_jatuh_tempo||'9999-99-99').slice(8,10))||99;return da-db||String(a.nama||'').localeCompare(String(b.nama||''),'id')});
  $('#memberResultCount').textContent=fmt(list.length)+' data ditampilkan · urutan tanggal 1–31';
  $('#memberTable').innerHTML=list.length?'<div class="data-table"><table><thead><tr>'+['Kelompok','No. rekening','Nama','WhatsApp','Tanggal','Tunggakan','Status'].map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+list.map(x=>'<tr class="'+(x.sudah_bayar?'paid-row':'')+'"><td>'+esc(x.kelompok)+'</td><td>'+esc(x.no_rekening||'—')+'</td><td>'+esc(x.nama||'—')+'</td><td>'+esc(x.nomor_hp||'—')+'</td><td>'+esc(fullDate(x.tanggal_jatuh_tempo))+'</td><td>'+esc(x.jumlah_tunggakan==null?'—':fmt(x.jumlah_tunggakan))+'</td><td>'+(x.sudah_bayar?'<b>Sudah Bayar</b>':'—')+'</td></tr>').join('')+'</tbody></table></div>':'<p class="muted">Tidak ada data yang cocok.</p>';
 };
 $('#memberNameFilter').oninput=renderMembers;$('#memberDayFilter').oninput=renderMembers;$('#clearMemberFilters').onclick=()=>{$('#memberNameFilter').value='';$('#memberDayFilter').value='';renderMembers()};renderMembers();
 $('#waData').innerHTML='<h3>Riwayat WhatsApp terbaru</h3>'+rows(d.whatsapp,[['Tanggal',x=>x.created_at?new Date(x.created_at).toLocaleString('id-ID'):'—'],['Nama',x=>x.nama],['Nomor',x=>x.nomor_hp],['Jenis',x=>x.jenis||x.produk],['Status',x=>x.status],['Keterangan',x=>x.detail||x.failed_reason]]);
 $('#promiseData').innerHTML='<h3>Janji Bayar terbaru</h3>'+rows(d.promises,[['Nama',x=>x.nama],['Nomor',x=>x.nomor_hp],['Tanggal janji',x=>fullDate(x.tanggal_janji)],['Status',x=>x.status],['Catatan',x=>x.catatan]]);
 $('#configData').innerHTML='<h3>Pengaturan cabang</h3><p>Konfigurasi pengingat: <b>'+fmt(d.counts.config)+'</b> · Template pesan: <b>'+fmt(d.counts.templates)+'</b> · Notifikasi cabang: <b>'+(d.notification?'Terdaftar':'Belum diatur')+'</b></p><p class="muted">Informasi token Fonnte tidak ditampilkan untuk menjaga keamanan.</p>';
 p.hidden=false;
}
async function loadBranchData(autoSelect=false){
 const select=$('#branchSelect'),id=select?.value;if(!id)return;
 $('#dataLoading').hidden=false;$('#dataPanel').hidden=true;
 try{
  let d=await call('platform_branch_data',{branch_id:id});
  const total=x=>Object.values(x.counts||{}).reduce((n,v)=>n+(Number(v)||0),0);
  if(autoSelect&&total(d)===0){
   for(const option of [...select.options]){
    if(option.value===id)continue;
    const candidate=await call('platform_branch_data',{branch_id:option.value});
    if(total(candidate)>0){select.value=option.value;d=candidate;break}
   }
  }
  renderBranchData(d)
 }catch(e){notice(e.message,true)}finally{$('#dataLoading').hidden=true}
}

function setupSectionMenu(){
 if($('#sectionMenu'))return;
 const role=document.body.dataset.role;
 const entries=role==='super_admin'?[['Cabang','#branchSection'],['Data Cabang','#dataSection'],['Buat Admin','#createAdminSection'],['Daftar Admin','#adminsSection'],['Ubah Akses','#editPanel']]:[['Cabang','#branchSection'],['Data Cabang','#dataSection']];
 const nav=document.createElement('nav');nav.id='sectionMenu';nav.className='section-menu';nav.setAttribute('aria-label','Menu halaman');
 nav.innerHTML=entries.map(([label,href])=>'<a href="'+href+'">'+label+'</a>').join('');
 document.querySelector('.top').insertAdjacentElement('afterend',nav);
}
\nasync function refresh(){\n setupSectionMenu();const list=$('#branches');if(list&&!context)list.innerHTML='<p class="muted loading">Memuat data cabang…</p>';context=await call('platform_context');$('#heading').textContent=context.account.role==='super_admin'?'Super Admin':'Admin';$('#welcome').textContent='Selamat datang, '+context.account.display_name;$('#branchCount').textContent=context.branches.length;$('#branches').innerHTML=context.branches.map(b=>'<article class="branch"><div><b>'+esc(b.nama)+'</b><small>Kode '+esc(b.kode)+' · '+(b.aktif?'Aktif':'Tidak aktif')+'</small></div><div class="branch-actions">'+((context.account.role==='super_admin'||context.permissions.manage_branch_profile)?'<button class="secondary" data-edit-branch="'+esc(b.id)+'">Ubah</button>':'')+((context.account.role==='super_admin'||context.permissions.delete_branch)?'<button class="danger" data-delete-branch="'+esc(b.id)+'">Hapus</button>':'')+'</div></article>').join('')||'<p class="muted">Belum ada cabang yang ditugaskan.</p>';
if($('#branchSelect')){$('#branchSelect').innerHTML=context.branches.map(b=>'<option value="'+esc(b.id)+'">'+esc(b.nama)+' · Kode '+esc(b.kode)+'</option>').join('');if(context.branches.length)await loadBranchData(true);$('#branchSelect').onchange=loadBranchData;$('#reloadBranchData').onclick=loadBranchData}
$('#branches').querySelectorAll('[data-edit-branch]').forEach(x=>x.onclick=()=>editBranch(x.dataset.editBranch));
$('#branches').querySelectorAll('[data-delete-branch]').forEach(x=>x.onclick=()=>deleteBranch(x.dataset.deleteBranch));const isSuper=context.account.role==='super_admin';if(isSuper){$('#admins').innerHTML=context.admins.map(a=>'<button class="admin-row" data-id="'+esc(a.user_id)+'"><span><b>'+esc(a.display_name)+'</b><small>@'+esc(a.username)+'</small></span><span>Atur akses →</span></button>').join('')||'<p class="muted">Belum ada akun Admin.</p>';$('#admins').querySelectorAll('[data-id]').forEach(b=>b.onclick=()=>editAdmin(b.dataset.id));$('#newBranches').innerHTML=context.branches.map(b=>'<label class="check"><input type="checkbox" value="'+esc(b.id)+'"> '+esc(b.nama)+'</label>').join('')}}
async function editAdmin(id){const a=context.admins.find(x=>x.user_id===id);selectedAdmin=id;const r=await call('platform_admin_details',{admin_user_id:id});const assigned=new Set(r.branch_ids||[]);$('#editName').textContent=a.display_name+' (@'+a.username+')';$('#editBranches').innerHTML=context.branches.map(b=>'<label class="check"><input type="checkbox" value="'+esc(b.id)+'" '+(assigned.has(b.id)?'checked':'')+'> '+esc(b.nama)+'</label>').join('');const p=r.permissions||{};const items=[['view_reports','Melihat laporan'],['manage_branch_profile','Mengelola profil cabang'],['manage_branch_account','Mengelola akun cabang'],['manage_branch_settings','Mengelola pengaturan cabang'],['manage_whatsapp','Mengelola WhatsApp'],['delete_branch','Menghapus cabang']];$('#editPermissions').innerHTML=items.map(x=>'<label class="check"><input type="checkbox" data-permission="'+x[0]+'" '+(p[x[0]]?'checked':'')+'> '+x[1]+'</label>').join('');$('#editPanel').hidden=false}

function dialog(title,body,submitLabel,onSubmit){const d=document.createElement('dialog');d.className='modal';d.innerHTML='<form method="dialog" class="modal-card"><h2>'+title+'</h2>'+body+'<div class="actions"><button type="button" class="secondary" data-cancel>Batal</button><button type="button" data-submit>'+submitLabel+'</button></div></form>';document.body.append(d);d.querySelector('[data-cancel]').onclick=()=>d.close();d.querySelector('[data-submit]').onclick=async()=>{const btn=d.querySelector('[data-submit]');btn.disabled=true;try{await onSubmit(d);d.close()}catch(e){notice(e.message,true)}finally{btn.disabled=false}};d.addEventListener('close',()=>d.remove());d.showModal()}
function editBranch(id){const b=context.branches.find(x=>x.id===id);if(!b)return;dialog('Ubah profil cabang','<label>Nama cabang<input name="nama" value="'+esc(b.nama)+'"></label><label>Nama pengelola<input name="pengelola_nama" value="'+esc(b.pengelola_nama||'')+'"></label><label>NIP pengelola<input name="pengelola_nip" value="'+esc(b.pengelola_nip||'')+'"></label>','Simpan',async d=>{const val=n=>d.querySelector('[name="'+n+'"]').value;await call('platform_update_branch',{branch_id:id,nama:val('nama'),pengelola_nama:val('pengelola_nama'),pengelola_nip:val('pengelola_nip')});notice('Profil cabang berhasil diperbarui.');await refresh()})}
function deleteBranch(id){const b=context.branches.find(x=>x.id===id);if(!b)return;dialog('Hapus cabang secara permanen','<p class="muted">Seluruh data anggota, riwayat WhatsApp, Janji Bayar, pengaturan, dan data turunan cabang ini akan dihapus. Tindakan tidak dapat dibatalkan.</p><p>Ketik nama cabang <b>'+esc(b.nama)+'</b> untuk konfirmasi.</p><label>Nama cabang<input name="confirm" autocomplete="off"></label>','Hapus permanen',async d=>{const value=d.querySelector('[name="confirm"]').value;if(value!==b.nama)throw new Error('Nama cabang belum cocok.');const result=await call('platform_delete_branch',{branch_id:id,confirm_name:value});notice(result.message||'Cabang berhasil dihapus.',!result.success);await refresh()})}

async function init(){document.body.classList.add('is-loading');const r=await db.auth.getSession();session=r.data.session;if(!session){location.replace('/login.html');return}try{await refresh();if(context.account.role!==document.body.dataset.role)location.replace(context.account.role==='super_admin'?'/super-admin.html':'/admin.html')}catch(e){notice(e.message,true)}finally{document.body.classList.remove('is-loading')}}
$('#logout').onclick=async()=>{await db.auth.signOut();location.replace('/login.html')};
$('#createAdmin')?.addEventListener('click',async()=>{const btn=$('#createAdmin');btn.disabled=true;btn.textContent='Membuat akun…';try{const branch_ids=[...$('#newBranches').querySelectorAll('input:checked')].map(x=>x.value);await call('platform_create_admin',{username:$('#newUsername').value,display_name:$('#newName').value,pin:$('#newPin').value,branch_ids});notice('Akun Admin berhasil dibuat.');$('#newUsername').value='';$('#newName').value='';$('#newPin').value='';await refresh()}catch(e){notice(e.message,true)}finally{btn.disabled=false;btn.textContent='Buat akun Admin'}});
$('#saveAdmin')?.addEventListener('click',async()=>{const btn=$('#saveAdmin');btn.disabled=true;btn.textContent='Menyimpan…';try{const branch_ids=[...$('#editBranches').querySelectorAll('input:checked')].map(x=>x.value);const permissions=Object.fromEntries([...$('#editPermissions').querySelectorAll('[data-permission]')].map(x=>[x.dataset.permission,x.checked]));await call('platform_update_admin',{admin_user_id:selectedAdmin,branch_ids,permissions});notice('Hak akses Admin berhasil diperbarui.');$('#editPanel').hidden=true;await refresh()}catch(e){notice(e.message,true)}finally{btn.disabled=false;btn.textContent='Simpan perubahan'}});
init();
