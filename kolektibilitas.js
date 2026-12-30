import { showAlert, showConfirm } from './dialogs.js';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money = v => Math.trunc(Number(v || 0)).toLocaleString('id-ID');
const whatsappDigits = value => { let digits = String(value ?? '').replace(/\D/g, ''); if (digits.startsWith('0')) digits = '62' + digits.slice(1); else if (digits.startsWith('8')) digits = '62' + digits; return digits; };
const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const tomorrow = () => { const d = new Date(); d.setDate(d.getDate() + 1); return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-'); };
const dueDay = v => { const m = String(v || '').slice(0, 10).match(/^\d{4}-\d{2}-(\d{2})$/); return m ? Number(m[1]) : null; };
const dateLabel = v => {
  if (!v) return '—';
  const d = new Date(String(v).slice(0, 10) + 'T00:00:00');
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' });
};
const parseMoney = v => {
  if (typeof v === 'number') return Number.isFinite(v) ? Math.max(0, Math.trunc(v)) : 0;
  let raw = String(v ?? '').trim().replace(/\s/g, '').replace(/Rp/gi, '').replace(/[^0-9,.-]/g, '');
  if (!raw || !/[0-9]/.test(raw)) return 0;
  const comma = raw.lastIndexOf(','), dot = raw.lastIndexOf('.');
  let decimal = -1;
  if (comma >= 0 && dot >= 0) {
    decimal = Math.max(comma, dot);
  } else if (comma >= 0 || dot >= 0) {
    const last = Math.max(comma, dot), tail = raw.length - last - 1;
    const count = (raw.match(/[,.]/g) || []).length;
    const digitsBefore = (raw.slice(0, last).match(/\d/g) || []).length;
    if (tail > 0 && !(tail === 3 && (count > 1 || digitsBefore <= 3))) decimal = last;
  }
  let whole = decimal >= 0 ? raw.slice(0, decimal) : raw;
  whole = whole.replace(/[,.]/g, '');
  const digits = whole.replace(/\D/g, '');
  const amount = Number(digits || 0) * (whole.startsWith('-') ? -1 : 1);
  return Number.isFinite(amount) ? Math.max(0, amount) : 0;
};
const monthDiff = (due, now = today()) => {
  if (!due) return 0;
  const a = new Date(String(due).slice(0, 10) + 'T00:00:00');
  const b = new Date(String(now).slice(0, 10) + 'T00:00:00');
  if (Number.isNaN(a.getTime()) || a > b) return 0;
  let months = (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth();
  if (b.getDate() < a.getDate()) months--;
  return Math.max(0, months);
};
const classify = data => {
  const arrears = parseMoney(data?.jumlah_tunggakan);
  const due = String(data?.tanggal_jatuh_tempo || '').slice(0, 10);
  if (arrears <= 0 || (due && due >= today())) return 1;
  const months = monthDiff(due);
  if (months <= 1) return 2;
  if (months <= 3) return 3;
  return 4;
};
const defaultConfig = () => ({
  headerRow: 7, startRow: 9,
  columns: { no_rekening: 'B', nama: 'C', alamat: 'I', nomor_hp: 'H', tanggal_jatuh_tempo: 'G', jumlah_tunggakan: 'L' }
});
const configFields = [
  ['no_rekening', 'Nomor rekening'],
  ['nama', 'Nama anggota'],
  ['alamat', 'Alamat'],
  ['nomor_hp', 'Nomor HP'],
  ['tanggal_jatuh_tempo', 'Tanggal jatuh tempo'],
  ['jumlah_tunggakan', 'Jumlah tunggakan']
];
const columnIndex = value => {
  const s = String(value || '').trim().toUpperCase();
  if (!/^[A-Z]{1,3}$/.test(s)) return -1;
  return s.split('').reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
};
const excelDate = (value, XLSX) => {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return [value.getFullYear(), String(value.getMonth() + 1).padStart(2, '0'), String(value.getDate()).padStart(2, '0')].join('-');
  if (typeof value === 'number') {
    const d = XLSX.SSF.parse_date_code(value);
    if (d) return d.y + '-' + String(d.m).padStart(2, '0') + '-' + String(d.d).padStart(2, '0');
  }
  const s = String(value ?? '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const m = s.match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})$/);
  return m ? m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0') : '';
};

const style = `<style>
.kol-wrap{display:grid;gap:14px}.kol-card{background:#fff;border:1px solid #e2ebe4;border-radius:15px;padding:16px;box-shadow:0 6px 20px #173b2810}
.kol-muted{font-size:12px;color:#718178;line-height:1.5}.kol-toolbar{display:flex;gap:8px;flex-wrap:wrap;margin:12px 0}.kol-toolbar button{min-height:40px}.kol-bulk-delete{background:#ffebeb!important;color:#a32626!important;border:1px solid #f4caca!important}.kol-select-cell{text-align:center!important;width:38px}.kol-table .kol-select-cell{display:none}.kol-table.kol-selecting .kol-select-cell{display:table-cell}.kol-select-cell input{width:17px;height:17px;accent-color:#b42318;cursor:pointer}
.kol-search{display:grid;grid-template-columns:minmax(0,1fr) 170px;gap:9px;margin:12px 0}.kol-search input,.kol-search select{width:100%;box-sizing:border-box;padding:11px;border:1px solid #dce6de;border-radius:9px;background:#fff}
.kol-scroll{overflow:auto;border:1px solid #e5eee7;border-radius:11px}.kol-table{width:100%;min-width:850px;border-collapse:collapse}.kol-table th,.kol-table td{padding:10px 11px;border-bottom:1px solid #e8eee9;text-align:left;font-size:12px;vertical-align:middle;white-space:nowrap}.kol-table th{background:#f3f8f4;color:#496452;position:sticky;top:0}.kol-table tr.kol-paid td{background:#fff2b3!important}.kol-table tr.kol-paid:hover td{background:#ffe58a!important}.kol-table tr.kol-promise-row td{background:#dceeff!important}.kol-table tr.kol-promise-row:hover td{background:#c9e3ff!important}.kol-table tr.kol-duplicate td{background:#ffd29a!important}.kol-table tr.kol-duplicate:hover td{background:#ffc477!important}
.kol-actions{display:flex;gap:5px;flex-wrap:nowrap;flex:0 0 auto}.kol-actions button,.kol-actions a{min-height:32px;padding:6px 9px!important;border-radius:8px!important;font-size:11px;font-weight:750;box-sizing:border-box;text-align:center;text-decoration:none;display:inline-flex;align-items:center;justify-content:center}.kol-contact{background:#e5f5e9!important;color:#17613d!important;border:1px solid #c8e8d1!important}.kol-change-phone{background:#edf2ff!important;color:#334d91!important;border:1px solid #d8e1ff!important}.kol-delete{background:#ffebeb!important;color:#a32626!important;border:1px solid #f4caca!important}.kol-card-delete{margin-left:auto;flex:0 0 34px;width:34px;height:34px;padding:0!important;border:1px solid #f2c8c8!important;border-radius:9px!important;background:#fff0f0!important;color:#a32626!important;display:inline-flex;align-items:center;justify-content:center;cursor:pointer}.kol-card-delete svg{width:17px;height:17px;stroke:currentColor;fill:none;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}.kol-name-cell{display:flex;align-items:center;gap:10px;min-width:310px}.kol-name-text{min-width:0}.kol-name-text b{display:block;white-space:normal}.kol-name-text small{display:block;color:#718178;margin-top:4px;white-space:normal}.kol-pay{background:#e5f5e9!important;color:#17613d!important}.kol-promise{background:#fff4d9!important;color:#855514!important;border:1px solid #f0dfb8!important}
.kol-history-trigger{border:0;background:transparent!important;color:#17613d!important;padding:5px 0!important;font:inherit;font-weight:800;text-align:left;text-decoration:underline;text-decoration-style:dotted;cursor:pointer}.kol-history-list{display:grid;gap:10px;margin-top:12px}.kol-history-item{border:1px solid #e3ece5;border-radius:11px;padding:12px;background:#fbfdfb}.kol-history-top{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap}.kol-history-amount{font-size:16px;font-weight:800;color:#17613d}.kol-history-note{margin:8px 0 0;padding:9px 10px;background:#f2f6f2;border-radius:8px;color:#45564b;font-size:13px;white-space:pre-wrap;overflow-wrap:anywhere}.kol-history-empty{padding:18px;text-align:center;color:#718178;background:#f7faf7;border-radius:10px}.kol-tag{display:inline-block;border-radius:20px;padding:4px 8px;background:#edf5ef;color:#18583d;font-size:11px;font-weight:800}.kol-tag.k2{background:#fff5df;color:#8a5b0c}.kol-tag.k3{background:#ffead2;color:#99500c}.kol-tag.k4{background:#ffe7e7;color:#a33131}
.kol-modal[hidden]{display:none!important}.kol-modal{position:fixed;z-index:12000;inset:0;background:#10251bb8;display:grid;place-items:center;padding:14px}.kol-modal-card{width:min(560px,100%);max-height:calc(100dvh - 28px);overflow:auto;background:#fff;border-radius:16px;padding:18px;box-shadow:0 20px 70px #0004}.kol-modal-card h3{margin:4px 0 8px}.kol-field{display:block;margin:12px 0;font-size:12px;font-weight:750;color:#42574a}.kol-field input,.kol-field textarea{display:block;width:100%;box-sizing:border-box;padding:11px;border:1px solid #dce6de;border-radius:9px;margin-top:6px;background:#fff;font:14px Arial}.kol-field textarea{min-height:76px;resize:vertical}.kol-modal-actions{display:flex;gap:8px;margin-top:14px}.kol-modal-actions button{flex:1;min-height:42px}.kol-preview{max-height:42dvh;overflow:auto;border:1px solid #e5eee7;border-radius:10px;margin:10px 0}.kol-preview table{width:100%;border-collapse:collapse;min-width:540px}.kol-preview th,.kol-preview td{padding:8px;border-bottom:1px solid #eee;text-align:left;font-size:11px}
.kol-config-grid{display:grid;grid-template-columns:1fr 1fr;gap:0 10px}@media(max-width:760px){
.kol-search{grid-template-columns:1fr}.kol-toolbar{display:grid;grid-template-columns:1fr 1fr}.kol-toolbar button{width:100%}
.kol-card{padding:13px}
.kol-modal{padding:12px;align-items:center;justify-items:center;overflow-y:auto}
.kol-modal-card{box-sizing:border-box;width:min(560px,100%);max-height:calc(100vh - 32px);max-height:calc(100dvh - 32px);margin:auto;border-radius:18px;padding:16px;overflow-y:auto;overscroll-behavior:contain}
.kol-config-grid{grid-template-columns:1fr}
.kol-modal-card h3{font-size:20px;line-height:1.25}
.kol-field{margin:9px 0;font-size:13px}
.kol-field input,.kol-field textarea{padding:10px;font-size:14px}
.kol-field textarea{min-height:64px}
.kol-modal-actions{flex-direction:row;gap:8px;margin-top:12px}
.kol-modal-actions button{min-height:44px;padding:10px 8px;font-size:13px}
.kol-scroll{overflow:visible;border:0}
.kol-table{display:block;width:100%;min-width:0;border-collapse:separate}
.kol-table thead{display:none}
.kol-table tbody{display:grid;gap:10px}
.kol-table tbody tr{position:relative;display:block;overflow:hidden;border:1px solid #e2ebe4;border-radius:12px;background:#fff;box-shadow:0 2px 8px #173b280a}
.kol-table tbody td{display:flex;align-items:center;justify-content:space-between;gap:12px;width:auto;min-width:0;padding:10px 11px;white-space:normal;font-size:12px;text-align:right}
.kol-table tbody td:not(:last-child){border-bottom:1px solid #edf1ed}
.kol-table tbody td::before{content:attr(data-label);flex:0 0 40%;max-width:40%;color:#68786d;font-size:11px;font-weight:700;text-align:left}
.kol-table tbody td[data-label="Anggota"]{display:block;text-align:left}
.kol-table tbody td[data-label="Anggota"]::before{display:none}
.kol-name-cell{display:flex;flex-direction:column;align-items:stretch;gap:9px;min-width:0;padding-right:42px}.kol-card-delete{position:absolute;top:8px;right:8px;z-index:3}.kol-name-text{order:1}
.kol-table tbody td.kol-action-cell{display:block;text-align:left;border-bottom:0;padding-top:8px}.kol-table tbody td.kol-action-cell::before{display:none}
.kol-actions{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;width:100%}
.kol-actions button,.kol-actions a{width:100%;min-width:0;padding:8px 4px!important;font-size:11px}
.kol-name-text b{font-size:13px;line-height:1.35}.kol-name-text small{font-size:11px;line-height:1.4}
.kol-table tbody td.kol-select-cell{display:none}
.kol-table.kol-selecting tbody td.kol-select-cell{display:flex;justify-content:flex-start;padding:8px 11px}
.kol-table.kol-selecting tbody td.kol-select-cell::before{content:"Pilih anggota";display:block}
.kol-table tbody td[colspan]{display:block;text-align:center}
}
@media(max-width:380px){.kol-toolbar{grid-template-columns:1fr}.kol-table tbody td{gap:8px;padding:9px}.kol-table tbody td::before{flex-basis:36%;max-width:36%}.kol-actions button,.kol-actions a{font-size:10px}}
</style>`;

export async function renderKolektibilitas(db, root, user, branch, branches = []) {
  const fixedBranch = user?.app_metadata?.cabang_id || null;
  const allowed = (branches || []).filter(b => !fixedBranch || b.id === fixedBranch);
  let active = allowed.find(b => b.id === branch?.id) || allowed[0];
  if (!active) {
    root.innerHTML = style + '<section class="kol-card"><h2>Kolektibilitas</h2><p class="kol-muted">Cabang tidak tersedia untuk akun ini.</p></section>';
    return;
  }
  root.innerHTML = style + `
  <div class="kol-wrap">
    <section class="kol-card">
      <div class="eyebrow">PENGENDALIAN ANGGOTA</div><h2>Kolektibilitas</h2>
      <p class="kol-muted">Pencatatan kolektibilitas anggota per cabang. Menu ini tidak menjalankan pengingat, cron, atau pengiriman WhatsApp.</p>
      <label class="kol-field">Cabang aktif<select id="kolBranch">${allowed.map(b => '<option value="' + esc(b.id) + '">' + esc(b.nama) + ' (' + esc(b.kode) + ')</option>').join('')}</select></label>
      <div class="kol-toolbar">
        <button type="button" id="kolAdd">＋ Tambah Data</button>
        <button type="button" class="secondary" id="kolReplace">↻ Ganti Data</button>
        <button type="button" class="secondary" id="kolConfig">⚙ Konfigurasi Excel</button>
        <button type="button" class="kol-bulk-delete" id="kolBulkDelete">Hapus Data Masal</button><button type="button" class="secondary" id="kolCancelSelect" hidden>Batal</button>
        <input type="file" id="kolFile" accept=".xls,.xlsx,.xlsm" hidden>
      </div>
      <p class="kol-muted" id="kolStatus" role="status">Konfigurasi impor disimpan terpisah untuk setiap cabang.</p>
      <div class="kol-search">
        <input id="kolSearch" type="search" placeholder="Cari nama atau nomor rekening…">
        <select id="kolFilter"><option value="all">Semua kolektibilitas</option><option value="1">Kol 1</option><option value="2">Kol 2</option><option value="3">Kol 3</option><option value="4">Kol 4</option></select>
        <select id="kolPaymentFilter"><option value="all">Semua status pembayaran</option><option value="paid">Sudah Bayar</option><option value="unpaid">Belum Bayar</option></select>
        <select id="kolDueDayFilter"><option value="all">Semua tanggal jatuh tempo</option>${Array.from({length:31}, (_,i) => '<option value="' + (i+1) + '">Tanggal ' + (i+1) + '</option>').join('')}</select>
      </div>
      <p class="kol-muted" id="kolCount">Memuat data anggota…</p>
      <div class="kol-scroll"><table class="kol-table"><thead><tr><th class="kol-select-cell"><input type="checkbox" id="kolSelectVisible" aria-label="Pilih semua anggota yang tampil"></th><th>Nama Anggota</th><th>No. Rekening</th><th>WhatsApp</th><th>Tanggal Jatuh Tempo</th><th>Jumlah Tunggakan</th><th>Kolektibilitas</th><th>Total Pembayaran</th><th>Janji Bayar Terakhir</th><th>Aksi</th></tr></thead><tbody id="kolRows"><tr><td colspan="10">Memuat data…</td></tr></tbody></table></div>
    </section>
  </div>
  <div class="kol-modal" id="kolActionModal" hidden role="dialog" aria-modal="true">
    <section class="kol-modal-card"><div style="display:flex;justify-content:space-between;align-items:center;gap:10px"><div><div class="eyebrow">CATAT AKTIVITAS ANGGOTA</div><h3 id="kolActionTitle">Anggota</h3></div><button type="button" class="secondary" id="kolActionClose">✕</button></div><p class="kol-muted" id="kolActionInfo"></p>
      <div id="kolPaymentForm" hidden><label class="kol-field">Nominal pembayaran<input id="kolAmount" type="text" inputmode="numeric" autocomplete="off" placeholder="Contoh: 500.000"></label><label class="kol-field">Catatan pembayaran<textarea id="kolPaymentNote" placeholder="Catatan pembayaran (opsional)"></textarea></label><button type="button" class="secondary" id="kolTogglePromise" style="width:100%;margin:4px 0 8px">＋ Tambahkan Janji Bayar</button><div id="kolPromiseFields" hidden><div class="kol-tag k2" style="margin:4px 0 8px">Janji pelunasan sisa tunggakan</div><label class="kol-field">Tanggal janji bayar<input id="kolCombinedPromiseDate" type="date" min="${today()}" value="${tomorrow()}"></label><label class="kol-field">Catatan janji bayar<textarea id="kolCombinedPromiseNote" placeholder="Catatan janji bayar (opsional)"></textarea></label></div><div class="kol-modal-actions"><button type="button" id="kolPaymentSave">Simpan</button><button type="button" class="secondary" id="kolPaymentCancel">Batal</button></div></div>
      <div id="kolPromiseForm" hidden><label class="kol-field">Tanggal janji bayar<input id="kolPromiseDate" type="date" min="${today()}"></label><label class="kol-field">Catatan<textarea id="kolPromiseNote" placeholder="Catatan janji bayar (opsional)"></textarea></label><div class="kol-modal-actions"><button type="button" id="kolPromiseSave">Simpan Janji Bayar</button><button type="button" class="secondary" id="kolPromiseCancel">Batal</button></div></div>
    </section>
  </div>
  <div class="kol-modal" id="kolPhoneModal" hidden role="dialog" aria-modal="true"><section class="kol-modal-card"><div style="display:flex;justify-content:space-between;align-items:center;gap:10px"><div><div class="eyebrow">UBAH KONTAK ANGGOTA</div><h3 id="kolPhoneTitle">Ganti Nomor WhatsApp</h3></div><button type="button" class="secondary" id="kolPhoneClose">✕</button></div><p class="kol-muted" id="kolPhoneInfo"></p><label class="kol-field">Nomor WhatsApp baru<input id="kolPhoneInput" type="tel" inputmode="tel" autocomplete="tel" placeholder="Contoh: 081234567890"></label><p class="kol-muted">Nomor akan disimpan pada data anggota dan digunakan oleh tombol Hubungi.</p><div class="kol-modal-actions"><button type="button" id="kolPhoneSave">Simpan Nomor</button><button type="button" class="secondary" id="kolPhoneCancel">Batal</button></div></section></div>
  <div class="kol-modal" id="kolHistoryModal" hidden role="dialog" aria-modal="true"><section class="kol-modal-card"><div style="display:flex;justify-content:space-between;align-items:center;gap:10px"><div><div class="eyebrow">RIWAYAT PEMBAYARAN</div><h3 id="kolHistoryTitle">Anggota</h3></div><button type="button" class="secondary" id="kolHistoryClose">✕</button></div><p class="kol-muted" id="kolHistoryInfo"></p><div id="kolHistorySummary" class="kol-card" style="padding:12px;margin:10px 0"></div><div id="kolHistoryList" class="kol-history-list"></div><div class="kol-modal-actions"><button type="button" class="secondary" id="kolHistoryDone">Tutup</button></div></section></div>
  <div class="kol-modal" id="kolConfigModal" hidden role="dialog" aria-modal="true"><section class="kol-modal-card"><div style="display:flex;justify-content:space-between;align-items:center"><div><div class="eyebrow">PENGATURAN IMPOR EXCEL</div><h3>Konfigurasi baris dan kolom</h3></div><button type="button" class="secondary" id="kolConfigClose">✕</button></div><div class="kol-config-grid"><label class="kol-field">Baris judul kolom<input id="kolHeaderRow" type="number" min="1"></label><label class="kol-field">Baris awal data<input id="kolStartRow" type="number" min="1"></label></div><div class="kol-config-grid" id="kolConfigFields"></div><p class="kol-muted" id="kolConfigStatus"></p><div class="kol-modal-actions"><button type="button" id="kolConfigSave">Simpan Konfigurasi</button><button type="button" class="secondary" id="kolConfigReset">Kembalikan Default</button></div></section></div>
  <div class="kol-modal" id="kolPreviewModal" hidden role="dialog" aria-modal="true"><section class="kol-modal-card"><div style="display:flex;justify-content:space-between;align-items:center"><div><div class="eyebrow">PEMERIKSAAN IMPOR</div><h3>Pratinjau Excel</h3></div><button type="button" class="secondary" id="kolPreviewClose">✕</button></div><p class="kol-muted" id="kolPreviewInfo"></p><div class="kol-preview"><table><thead><tr><th>Nama</th><th>No. Rekening</th><th>Jatuh Tempo</th><th>Tunggakan</th></tr></thead><tbody id="kolPreviewRows"></tbody></table></div><div class="kol-modal-actions"><button type="button" id="kolImportConfirm">Simpan Data</button><button type="button" class="secondary" id="kolImportCancel">Batal</button></div></section></div>`;

  const $ = s => root.querySelector(s);
  const branchSelect = $('#kolBranch');
  branchSelect.value = active.id;
  const status = (message, error = false) => { $('#kolStatus').textContent = message; $('#kolStatus').style.color = error ? '#a33131' : '#718178'; };
  let records = [], payments = [], promises = [], activeConfig = defaultConfig(), pendingImport = null, importMode = 'add', activeMember = null, visibleIds = [];
  const selectedIds = new Set();
  let selectionMode = false;
  const branchId = () => branchSelect.value;
  const memberLabel = id => records.find(x => x.id === id)?.nama || 'Anggota';
  const loadConfig = async () => {
    const { data, error } = await db.from('kolektibilitas_konfigurasi').select('konfigurasi').eq('cabang_id', branchId()).maybeSingle();
    if (error) throw error;
    activeConfig = data?.konfigurasi || defaultConfig();
  };
  const saveConfig = async () => {
    try {
      const headerRow = Number($('#kolHeaderRow').value), startRow = Number($('#kolStartRow').value), columns = {};
      root.querySelectorAll('[data-kol-col]').forEach(el => { if (el.value.trim()) columns[el.dataset.kolCol] = el.value.trim().toUpperCase(); });
      if (!Number.isInteger(headerRow) || headerRow < 1 || !Number.isInteger(startRow) || startRow <= headerRow) throw new Error('Baris awal data harus setelah baris judul.');
      for (const [key, col] of Object.entries(columns)) if (columnIndex(col) < 0) throw new Error('Kolom ' + key + ' tidak valid. Gunakan huruf seperti A, B, AA.');
      if (!columns.no_rekening || !columns.nama) throw new Error('Kolom Nomor rekening dan Nama anggota wajib diisi.');
      const config = { headerRow, startRow, columns };
      const { error } = await db.from('kolektibilitas_konfigurasi').upsert({ cabang_id: branchId(), owner_id: user.id, konfigurasi: config, updated_at: new Date().toISOString() }, { onConflict: 'cabang_id' });
      if (error) throw error;
      activeConfig = config; $('#kolConfigModal').hidden = true; status('Konfigurasi Excel berhasil disimpan untuk cabang ini.');
    } catch (error) { $('#kolConfigStatus').textContent = error.message; }
  };
  const openConfig = () => {
    $('#kolHeaderRow').value = activeConfig.headerRow || 1; $('#kolStartRow').value = activeConfig.startRow || 2;
    $('#kolConfigFields').innerHTML = configFields.map(([key, label]) => '<label class="kol-field">' + esc(label) + '<input data-kol-col="' + key + '" maxlength="3" placeholder="Contoh: A" value="' + esc(activeConfig.columns?.[key] || '') + '"></label>').join('');
    $('#kolConfigStatus').textContent = ''; $('#kolConfigModal').hidden = false;
  };
  // Ambil seluruh halaman data karena batas default Supabase/PostgREST adalah 1.000 baris per permintaan.
  const fetchAllRows = async query => {
    const all = [];
    const pageSize = 1000;
    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await query.range(offset, offset + pageSize - 1);
      if (error) throw error;
      const page = data || [];
      all.push(...page);
      if (page.length < pageSize) break;
    }
    return all;
  };
  const loadData = async () => {
    const id = branchId();
    const [a, p, j] = await Promise.all([
      fetchAllRows(db.from('kolektibilitas_anggota').select('*').eq('cabang_id', id).eq('owner_id', user.id).eq('aktif', true).order('nama').order('id')),
      fetchAllRows(db.from('pengingat_excel_pembayaran').select('id,anggota_kolektibilitas_id,nominal,tanggal_bayar,catatan,dibuat').eq('cabang_id', id).eq('owner_id', user.id).eq('produk', 'kolektibilitas').eq('kategori', 'kolektibilitas').order('tanggal_bayar', { ascending: false }).order('dibuat', { ascending: false })),
      fetchAllRows(db.from('pengingat_excel_janji_bayar').select('id,anggota_kolektibilitas_id,tanggal_janji,catatan,created_at,status').eq('cabang_id', id).eq('owner_id', user.id).eq('produk', 'kolektibilitas').eq('kategori', 'kolektibilitas').order('created_at', { ascending: false }).order('id'))
    ]);
    records = a; payments = p; promises = j;
    draw();
  };
  const draw = () => {
    const term = $('#kolSearch').value.trim().toLocaleLowerCase('id'), filter = $('#kolFilter').value, paymentFilter = $('#kolPaymentFilter').value, dueDayFilter = $('#kolDueDayFilter').value;
    const paymentMap = new Map(), promiseMap = new Map(), accountCounts = new Map();
    records.forEach(x => { const key = normalizeAccount(x.no_rekening); accountCounts.set(key, (accountCounts.get(key) || 0) + 1); });
    payments.forEach(p => { const memberId = p.anggota_kolektibilitas_id; if (!memberId) return; const x = paymentMap.get(memberId) || { total: 0, count: 0 }; x.total += Number(p.nominal || 0); x.count++; paymentMap.set(memberId, x); });
    promises.forEach(p => { const memberId = p.anggota_kolektibilitas_id; if (memberId && p.status === 'aktif' && !promiseMap.has(memberId)) promiseMap.set(memberId, p); });
    const rows = records.map(x => { const key = normalizeAccount(x.no_rekening); return { ...x, duplicate: (accountCounts.get(key) || 0) > 1, kol: classify(x.data || {}), payment: paymentMap.get(x.id) || { total: 0, count: 0 }, promise: promiseMap.get(x.id) }; })
      .sort((a, b) => { const da = dueDay(a.data?.tanggal_jatuh_tempo) ?? 99, db = dueDay(b.data?.tanggal_jatuh_tempo) ?? 99; return da - db || normalizeAccount(a.no_rekening).localeCompare(normalizeAccount(b.no_rekening), 'id') || String(a.nama || '').localeCompare(String(b.nama || ''), 'id'); })
      .filter(x => (filter === 'all' || String(x.kol) === filter) && (paymentFilter === 'all' || (paymentFilter === 'paid' ? x.payment.count > 0 : x.payment.count === 0)) && (dueDayFilter === 'all' || String(dueDay(x.data?.tanggal_jatuh_tempo) || '') === dueDayFilter) && (!term || (x.nama + ' ' + x.no_rekening + ' ' + (x.data?.nomor_hp || '')).toLocaleLowerCase('id').includes(term)));
    $('#kolCount').textContent = rows.length.toLocaleString('id-ID') + ' anggota ditampilkan · ' + records.length.toLocaleString('id-ID') + ' anggota aktif di cabang ini.';
    $('#kolRows').innerHTML = rows.map(x => '<tr class="' + (x.duplicate ? 'kol-duplicate' : (x.payment.count ? 'kol-paid' : (x.promise ? 'kol-promise-row' : ''))) + '"><td class="kol-select-cell"><input type="checkbox" data-kol-select="' + esc(x.id) + '" aria-label="Pilih ' + esc(x.nama) + '" ' + (selectedIds.has(x.id) ? 'checked' : '') + '></td><td data-label="Anggota"><div class="kol-name-cell"><div class="kol-name-text"><b>' + esc(x.nama) + '</b><small>' + esc(x.data?.alamat || '—') + '</small></div><button type="button" class="kol-card-delete" data-kol-delete="' + esc(x.id) + '" aria-label="Hapus anggota ' + esc(x.nama) + '" title="Hapus anggota"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6m4-6v6M5 7l1 14h12l1-14M9 7V4h6v3"/></svg></button></div></td><td data-label="No. Rekening">' + esc(x.no_rekening) + '</td><td data-label="WhatsApp">' + esc(x.data?.nomor_hp || '—') + '</td><td data-label="Jatuh Tempo">' + dateLabel(x.data?.tanggal_jatuh_tempo) + '</td><td data-label="Tunggakan">Rp' + money(x.data?.jumlah_tunggakan) + '</td><td data-label="Kolektibilitas"><span class="kol-tag ' + (x.kol > 1 ? 'k' + x.kol : '') + '">Kol ' + x.kol + '</span></td><td data-label="Total Pembayaran"><button type="button" class="kol-history-trigger" data-kol-history="' + esc(x.id) + '" aria-label="Lihat riwayat pembayaran ' + esc(x.nama) + '">Rp' + money(x.payment.total) + ' <small>(' + x.payment.count + 'x)</small></button></td><td data-label="Janji Bayar Terakhir">' + (x.promise ? dateLabel(x.promise.tanggal_janji) : '—') + '</td><td data-label="Aksi" class="kol-action-cell"><div class="kol-actions"><button type="button" class="kol-pay" data-kol-pay="' + esc(x.id) + '">Bayar</button><button type="button" class="kol-promise" data-kol-promise="' + esc(x.id) + '">Janji Bayar</button>' + (whatsappDigits(x.data?.nomor_hp).length >= 8 ? '<a class="kol-contact" href="https://wa.me/' + whatsappDigits(x.data?.nomor_hp) + '" target="_blank" rel="noopener noreferrer">Hubungi</a>' : '<span class="kol-muted" aria-label="Nomor WhatsApp belum tersedia">—</span>') + '<button type="button" class="kol-change-phone" data-kol-phone="' + esc(x.id) + '">Ganti Nomor</button></div></td></tr>').join('') || '<tr><td colspan="10">Belum ada data anggota sesuai pencarian.</td></tr>';
    $('#kolRows').closest('table').classList.toggle('kol-selecting', selectionMode);
    visibleIds = rows.map(x => x.id);
    const selectVisible = $('#kolSelectVisible');
    selectVisible.checked = visibleIds.length > 0 && visibleIds.every(id => selectedIds.has(id));
    selectVisible.indeterminate = visibleIds.some(id => selectedIds.has(id)) && !selectVisible.checked;
    const bulkButton = $('#kolBulkDelete');
    bulkButton.textContent = selectionMode ? 'Hapus Terpilih (' + selectedIds.size.toLocaleString('id-ID') + ')' : 'Hapus Data Masal';
    bulkButton.disabled = selectionMode && selectedIds.size === 0;
    $('#kolCancelSelect').hidden = !selectionMode;
    selectVisible.disabled = !selectionMode;
  };
  const actionModal = $('#kolActionModal');
  const openAction = (id, mode) => {
    activeMember = records.find(x => x.id === id); if (!activeMember) return;
    $('#kolActionTitle').textContent = activeMember.nama; $('#kolActionInfo').textContent = 'No. rekening: ' + activeMember.no_rekening + ' · Tunggakan: Rp' + money(activeMember.data?.jumlah_tunggakan);
    $('#kolPaymentForm').hidden = mode !== 'pay'; $('#kolPromiseForm').hidden = mode !== 'promise';
    if (mode === 'pay') {
      $('#kolAmount').value = ''; $('#kolPaymentNote').value = '';
      $('#kolPromiseFields').hidden = true; $('#kolTogglePromise').textContent = '＋ Tambahkan Janji Bayar';
      $('#kolCombinedPromiseDate').value = tomorrow(); $('#kolCombinedPromiseNote').value = '';
    } else { $('#kolPromiseDate').value = tomorrow(); $('#kolPromiseNote').value = ''; }
    actionModal.hidden = false;
  };
  const closeAction = () => { actionModal.hidden = true; activeMember = null; };
  $('#kolTogglePromise').onclick = () => {
    const fields = $('#kolPromiseFields');
    fields.hidden = !fields.hidden;
    $('#kolTogglePromise').textContent = fields.hidden ? '＋ Tambahkan Janji Bayar' : '− Batalkan Janji Bayar';
    if (!fields.hidden && !$('#kolCombinedPromiseDate').value) $('#kolCombinedPromiseDate').value = tomorrow();
  };
  $('#kolActionClose').onclick = closeAction; $('#kolPaymentCancel').onclick = closeAction; $('#kolPromiseCancel').onclick = closeAction;
  actionModal.addEventListener('click', e => { if (e.target === actionModal) closeAction(); });
  $('#kolAmount').addEventListener('input', e => { const digits = e.target.value.replace(/\D/g, ''); e.target.value = digits ? Number(digits).toLocaleString('id-ID') : ''; });
  $('#kolPaymentSave').onclick = async () => {
    if (!activeMember) return;
    const nominal = Number($('#kolAmount').value.replace(/\D/g, ''));
    if (!Number.isSafeInteger(nominal) || nominal <= 0) { await showAlert('Masukkan nominal pembayaran lebih dari nol.', { title: 'Nominal Belum Benar', kind: 'warning' }); return; }
    const withPromise = !$('#kolPromiseFields').hidden;
    const promiseDate = withPromise ? $('#kolCombinedPromiseDate').value : '';
    if (withPromise && !promiseDate) { await showAlert('Pilih tanggal janji bayar terlebih dahulu.', { title: 'Tanggal Belum Dipilih', kind: 'warning' }); return; }
    const btn = $('#kolPaymentSave'); btn.disabled = true; btn.textContent = 'Menyimpan…';
    const paymentPayload = {
      cabang_id: branchId(), owner_id: user.id, source_row_id: activeMember.id,
      anggota_kolektibilitas_id: activeMember.id, produk: 'kolektibilitas', kategori: 'kolektibilitas',
      no_rekening: activeMember.no_rekening, nama: activeMember.nama,
      nomor_hp: activeMember.data?.nomor_hp || null, alamat: activeMember.data?.alamat || null,
      tanggal_jatuh_tempo: activeMember.data?.tanggal_jatuh_tempo || null,
      tanggal_bayar: today(), status: 'sudah_bayar', nominal,
      catatan: $('#kolPaymentNote').value.trim(), dicatat_oleh: user.id,
      dicatat_oleh_nama: user.user_metadata?.full_name || user.email || 'Petugas',
      diperbarui: new Date().toISOString()
    };
    const { error } = await db.from('pengingat_excel_pembayaran').insert(paymentPayload);
    if (error) { btn.disabled = false; btn.textContent = 'Simpan'; await showAlert('Pembayaran gagal disimpan: ' + error.message, { title: 'Gagal Menyimpan', kind: 'error' }); return; }
    if (withPromise) {
      const { error: promiseError } = await db.rpc('buat_janji_bayar_kolektibilitas', { p_cabang_id: branchId(), p_anggota_id: activeMember.id, p_tanggal_janji: promiseDate, p_catatan: $('#kolCombinedPromiseNote').value.trim() });
      if (promiseError) {
        btn.disabled = false; btn.textContent = 'Simpan';
        closeAction(); await loadData();
        await showAlert('Pembayaran berhasil dicatat, tetapi janji bayar gagal disimpan: ' + promiseError.message + '. Silakan catat janji bayarnya kembali melalui tombol Janji Bayar.', { title: 'Pembayaran Tersimpan, Janji Gagal', kind: 'warning' });
        return;
      }
    }
    btn.disabled = false; btn.textContent = 'Simpan';
    closeAction(); await loadData();
    await showAlert(withPromise ? 'Pembayaran dan janji pelunasan berhasil dicatat.' : 'Pembayaran berhasil dicatat. Baris anggota sekarang ditandai kuning.', { title: 'Catatan Tersimpan', kind: 'success' });
  };
  $('#kolPromiseSave').onclick = async () => {
    if (!activeMember) return;
    const tanggal = $('#kolPromiseDate').value;
    if (!tanggal) { await showAlert('Pilih tanggal janji bayar terlebih dahulu.', { title: 'Tanggal Belum Dipilih', kind: 'warning' }); return; }
    const btn = $('#kolPromiseSave'); btn.disabled = true;
    const { error } = await db.rpc('buat_janji_bayar_kolektibilitas', { p_cabang_id: branchId(), p_anggota_id: activeMember.id, p_tanggal_janji: tanggal, p_catatan: $('#kolPromiseNote').value.trim() });
    btn.disabled = false;
    if (error) { await showAlert('Janji bayar gagal disimpan: ' + error.message, { title: 'Gagal Menyimpan', kind: 'error' }); return; }
    closeAction(); await loadData(); await showAlert('Janji bayar berhasil dicatat. Pengingat WhatsApp khusus janji bayar mengikuti jadwal Janji Bayar khusus cabang ini.', { title: 'Janji Bayar Tersimpan', kind: 'success' });
  };
  const setSelectionMode = enabled => {
    selectionMode = enabled;
    selectedIds.clear();
    draw();
  };
  $('#kolBulkDelete').onclick = async () => {
    if (!selectionMode) { setSelectionMode(true); return; }
    const ids = [...selectedIds].filter(id => records.some(x => x.id === id));
    if (!ids.length) return;
    if (!await showConfirm(
      'Anda akan menghapus permanen ' + ids.length.toLocaleString('id-ID') + ' anggota Kolektibilitas terpilih beserta seluruh riwayat WhatsApp, pembayaran, dan Janji Bayar yang terhubung. Data yang dihapus tidak dapat dipulihkan. Anggota yang tidak dipilih, cabang lain, serta kelompok Personal, MGB, dan Lasisma tetap aman. Lanjutkan?',
      { title: 'Hapus Data Kolektibilitas Masal', okText: 'Ya, Hapus Permanen', kind: 'danger' }
    )) return;
    const btn = $('#kolBulkDelete'); btn.disabled = true; btn.textContent = 'Menghapus…';
    try {
      const { data: result, error } = await db.rpc('hapus_kolektibilitas_masal', {
        p_cabang_id: branchId(),
        p_anggota_ids: ids
      });
      if (error) throw error;
      if (!result || Number(result.deleted_members) !== ids.length) {
        throw new Error('Jumlah anggota yang dihapus tidak sesuai. Silakan muat ulang dan periksa data.');
      }
      setSelectionMode(false);
      await loadData();
      status(Number(result.deleted_members).toLocaleString('id-ID') + ' anggota dan riwayat terkait berhasil dihapus permanen.');
      await showAlert(
        result.deleted_members.toLocaleString('id-ID') + ' anggota berhasil dihapus permanen, termasuk ' +
        Number(result.deleted_whatsapp_history || 0).toLocaleString('id-ID') + ' riwayat WhatsApp, ' +
        Number(result.deleted_payments || 0).toLocaleString('id-ID') + ' catatan pembayaran, dan ' +
        Number(result.deleted_promises || 0).toLocaleString('id-ID') + ' Janji Bayar.',
        { title: 'Hapus Data Berhasil', kind: 'success' }
      );
    } catch (error) {
      await loadData();
      await showAlert('Penghapusan masal gagal. Tidak ada penghapusan sebagian karena proses dilakukan dalam satu transaksi. Detail: ' + error.message, { title: 'Gagal Menghapus', kind: 'error' });
    } finally {
      btn.disabled = false;
      draw();
    }
  };
  $('#kolCancelSelect').onclick = () => setSelectionMode(false);
  $('#kolSelectVisible').addEventListener('change', e => {
    visibleIds.forEach(id => e.target.checked ? selectedIds.add(id) : selectedIds.delete(id));
    draw();
  });
  $('#kolRows').addEventListener('change', e => {
    const checkbox = e.target.closest('[data-kol-select]');
    if (!checkbox || !selectionMode) return;
    if (checkbox.checked) selectedIds.add(checkbox.dataset.kolSelect);
    else selectedIds.delete(checkbox.dataset.kolSelect);
    draw();
  });
  const historyModal = $('#kolHistoryModal');
  const closeHistory = () => { historyModal.hidden = true; };
  const openHistory = id => {
    const member = records.find(x => x.id === id);
    if (!member) return;
    const items = payments.filter(p => p.anggota_kolektibilitas_id === id);
    const total = items.reduce((sum, p) => sum + Number(p.nominal || 0), 0);
    $('#kolHistoryTitle').textContent = member.nama || 'Anggota';
    $('#kolHistoryInfo').textContent = 'No. rekening: ' + member.no_rekening;
    $('#kolHistorySummary').innerHTML = '<div class="kol-muted">TOTAL PEMBAYARAN TERCATAT</div><div style="font-size:22px;font-weight:850;color:#17613d;margin-top:4px">Rp' + money(total) + '</div><div class="kol-muted">' + items.length.toLocaleString('id-ID') + ' transaksi pembayaran</div>';
    $('#kolHistoryList').innerHTML = items.length ? items.map((p, i) => '<article class="kol-history-item"><div class="kol-history-top"><strong>Transaksi ' + (i + 1) + '</strong><span class="kol-muted">' + dateLabel(p.tanggal_bayar) + '</span></div><div class="kol-history-amount">Rp' + money(p.nominal) + '</div><div class="kol-history-note">' + (p.catatan ? esc(p.catatan) : '<span class="kol-muted">Tidak ada catatan.</span>') + '</div></article>').join('') : '<div class="kol-history-empty">Belum ada riwayat pembayaran untuk anggota ini.</div>';
    historyModal.hidden = false;
  };
  $('#kolHistoryClose').onclick = closeHistory;
  $('#kolHistoryDone').onclick = closeHistory;
  historyModal.addEventListener('click', e => { if (e.target === historyModal) closeHistory(); });
  const phoneModal = $('#kolPhoneModal');
  let phoneMember = null;
  const openPhoneModal = id => {
    phoneMember = records.find(x => x.id === id);
    if (!phoneMember) return;
    $('#kolPhoneTitle').textContent = 'Ganti Nomor WhatsApp';
    $('#kolPhoneInfo').textContent = phoneMember.nama + ' · No. rekening: ' + phoneMember.no_rekening;
    $('#kolPhoneInput').value = phoneMember.data?.nomor_hp || '';
    phoneModal.hidden = false;
    $('#kolPhoneInput').focus();
  };
  const closePhoneModal = () => { phoneModal.hidden = true; phoneMember = null; };
  $('#kolPhoneClose').onclick = closePhoneModal;
  $('#kolPhoneCancel').onclick = closePhoneModal;
  phoneModal.addEventListener('click', e => { if (e.target === phoneModal) closePhoneModal(); });
  $('#kolPhoneSave').onclick = async () => {
    if (!phoneMember) return;
    const raw = $('#kolPhoneInput').value.trim();
    const digits = raw.replace(/\D/g, '');
    if (!raw || digits.length < 8 || digits.length > 15) {
      await showAlert('Masukkan nomor WhatsApp yang valid (8–15 digit).', { title: 'Nomor Tidak Valid', kind: 'warning' });
      return;
    }
    const btn = $('#kolPhoneSave'); btn.disabled = true; btn.textContent = 'Menyimpan…';
    try {
      const updatedData = { ...(phoneMember.data || {}), nomor_hp: raw };
      const { data: saved, error } = await db.from('kolektibilitas_anggota')
        .update({ data: updatedData, updated_at: new Date().toISOString() })
        .eq('id', phoneMember.id).eq('cabang_id', branchId()).eq('owner_id', user.id)
        .select('id,data').maybeSingle();
      if (error) throw error;
      if (!saved?.id) throw new Error('Data anggota tidak ditemukan atau perubahan belum tersimpan. Silakan periksa akses cabang dan coba kembali.');
      const memberName = phoneMember.nama;
      const savedPhone = saved.data?.nomor_hp || raw;
      const index = records.findIndex(x => x.id === saved.id);
      if (index >= 0) records[index] = { ...records[index], data: { ...(records[index].data || {}), ...(saved.data || {}), nomor_hp: savedPhone } };
      draw();
      closePhoneModal();
      status('Nomor WhatsApp ' + memberName + ' berhasil diperbarui menjadi ' + savedPhone + '.');
      await showAlert('Nomor WhatsApp ' + memberName + ' berhasil diperbarui menjadi ' + savedPhone + '. Tampilan sudah diperbarui.', { title: 'Nomor Diperbarui', kind: 'success' });
    } catch (error) {
      await showAlert('Nomor WhatsApp gagal diperbarui: ' + error.message, { title: 'Gagal Menyimpan', kind: 'error' });
    } finally { btn.disabled = false; btn.textContent = 'Simpan Nomor'; }
  };
  $('#kolRows').addEventListener('click', async e => {
    const changePhone = e.target.closest('[data-kol-phone]');
    if (changePhone) { openPhoneModal(changePhone.dataset.kolPhone); return; }
    const history = e.target.closest('[data-kol-history]');
    if (history) { openHistory(history.dataset.kolHistory); return; }
    const pay = e.target.closest('[data-kol-pay]'), promise = e.target.closest('[data-kol-promise]'), del = e.target.closest('[data-kol-delete]');
    if (pay) openAction(pay.dataset.kolPay, 'pay');
    if (promise) openAction(promise.dataset.kolPromise, 'promise');
    if (del) {
      const member = records.find(x => x.id === del.dataset.kolDelete);
      if (!member) return;
      if (!await showConfirm('Hapus permanen anggota "' + member.nama + '" dengan nomor rekening ' + member.no_rekening + '? Seluruh riwayat WhatsApp, pembayaran, semua Janji Bayar (aktif maupun selesai), serta riwayat WhatsApp Janji Bayar yang terkait akan ikut dihapus. Data anggota lain dan cabang lain tetap aman.', { title: 'Hapus Anggota Kolektibilitas', okText: 'Ya, Hapus Permanen', kind: 'danger' })) return;
      del.disabled = true;
      try {
        const { data: result, error } = await db.rpc('hapus_kolektibilitas_masal', {
          p_cabang_id: branchId(),
          p_anggota_ids: [member.id]
        });
        if (error) throw error;
        if (Number(result?.deleted_members) !== 1) throw new Error('Penghapusan tidak terkonfirmasi. Tidak ada pemberitahuan berhasil yang dapat diberikan.');
        await loadData();
        status('Anggota ' + member.nama + ' beserta seluruh data turunannya berhasil dihapus.');
        await showAlert('Anggota ' + member.nama + ' berhasil dihapus permanen beserta seluruh riwayat WhatsApp, pembayaran, dan Janji Bayar yang terkait.', { title: 'Penghapusan Berhasil', kind: 'success' });
      } catch (error) {
        del.disabled = false;
        await showAlert('Anggota gagal dihapus: ' + error.message + '. Jika proses gagal, transaksi dibatalkan dan data tetap utuh.', { title: 'Gagal Menghapus', kind: 'error' });
      }
    }
  });
  $('#kolConfig').onclick = openConfig; $('#kolConfigClose').onclick = () => $('#kolConfigModal').hidden = true;
  $('#kolConfigReset').onclick = () => { activeConfig = defaultConfig(); openConfig(); };
  $('#kolConfigSave').onclick = saveConfig;
  $('#kolConfigModal').addEventListener('click', e => { if (e.target === $('#kolConfigModal')) $('#kolConfigModal').hidden = true; });
  const redrawAfterFilterChange = () => { selectedIds.clear(); draw(); };
  $('#kolSearch').addEventListener('input', redrawAfterFilterChange);
  $('#kolFilter').addEventListener('change', redrawAfterFilterChange);
  $('#kolPaymentFilter').addEventListener('change', redrawAfterFilterChange);
  $('#kolDueDayFilter').addEventListener('change', redrawAfterFilterChange);
  $('#kolBranch').addEventListener('change', async () => {
    setSelectionMode(false);
    active = allowed.find(b => b.id === branchId()) || active;
    try { status('Memuat data cabang…'); await loadConfig(); await loadData(); status('Data cabang ' + active.nama + ' berhasil dimuat.'); }
    catch (error) { status('Gagal memuat data cabang: ' + error.message, true); }
  });

  const normalizeAccount = value => String(value ?? '').normalize('NFKC').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const parseFile = async file => {
    const mod = await import('https://esm.sh/xlsx@0.18.5?bundle'), XLSX = mod.default || mod;
    const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true, raw: false });
    const ws = wb.Sheets[wb.SheetNames[0]]; if (!ws) throw new Error('Lembar Excel tidak ditemukan.');
    // raw:false membaca nilai sesuai format tampilan Excel, termasuk nol di depan pada format angka.
    // Ambil nilai asli sel Excel (bukan teks hasil format tampilan). Ini mencegah 8.800.000,00 dibaca keliru sebagai 880.000.000.
    const matrix = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' });
    const cfg = activeConfig || defaultConfig(), start = Math.max(0, Number(cfg.startRow || 2) - 1), map = cfg.columns || {};
    const out = [];
    for (let i = start; i < matrix.length; i++) {
      const row = matrix[i]; if (!row || row.every(v => String(v ?? '').trim() === '')) continue;
      const d = {}; for (const [key, col] of Object.entries(map)) { const ix = columnIndex(col); if (ix >= 0) d[key] = row[ix] ?? ''; }
      d.no_rekening = String(d.no_rekening ?? '').trim(); d.nama = String(d.nama ?? '').trim();
      // Format baku Kolektibilitas perjenis 25: B=No Rekening, C=Nama Nasabah.
      // Abaikan judul kolom berulang dan angka urut pada kolom A yang bukan nomor rekening.
      const headerValue = value => String(value ?? '').trim().toLocaleLowerCase('id-ID').replace(/[._-]+/g, ' ').replace(/\\s+/g, ' ');
      if (/^(no|no rekening|nomor rekening)$/.test(headerValue(d.no_rekening)) || /^(no|nama|nama nasabah)$/.test(headerValue(d.nama)) || /^\\d{1,5}$/.test(d.no_rekening)) continue;
      if (!d.no_rekening || !d.nama) continue;
      const accountKey = normalizeAccount(d.no_rekening);
      if (!accountKey) throw new Error('Nomor rekening tidak valid pada baris ' + (i + 1) + '.');
      d.alamat = String(d.alamat ?? '').trim(); d.nomor_hp = String(d.nomor_hp ?? '').trim();
      d.tanggal_jatuh_tempo = excelDate(d.tanggal_jatuh_tempo, XLSX);
      d.jumlah_tunggakan = parseMoney(d.jumlah_tunggakan);
      if (d.jumlah_tunggakan > 0 && !d.tanggal_jatuh_tempo) throw new Error('Baris ' + (i + 1) + ': tanggal jatuh tempo wajib diisi jika ada tunggakan.');
      out.push(d);
    }
    if (!out.length) throw new Error('Tidak ditemukan data anggota. Periksa konfigurasi kolom Excel.');
    // Nomor rekening duplikat sengaja tetap diterima; daftar akan mengelompokkan dan menandainya oranye.
    return out;
  };
  const fileInput = $('#kolFile');
  const openImport = mode => { importMode = mode; fileInput.value = ''; fileInput.click(); };
  $('#kolAdd').onclick = () => openImport('add'); $('#kolReplace').onclick = async () => {
    if (!await showConfirm('Ganti Data akan menghapus seluruh anggota Kolektibilitas lama pada cabang ini beserta riwayat WhatsApp, pembayaran, dan seluruh Janji Bayar (aktif maupun selesai). Setelah itu data dari Excel baru akan dimasukkan. Data cabang lain dan kelompok pembiayaan lain tidak akan diubah. Proses dilakukan sekaligus; jika penyimpanan data baru gagal, penghapusan dibatalkan.', { title: 'Konfirmasi Ganti Data', okText: 'Pilih Excel' })) return;
    openImport('replace');
  };
  fileInput.onchange = async () => {
    const file = fileInput.files?.[0]; if (!file) return;
    try {
      status('Membaca dan memeriksa file Excel…');
      pendingImport = await parseFile(file);
      $('#kolPreviewInfo').textContent = pendingImport.length.toLocaleString('id-ID') + ' anggota ditemukan. Mode: ' + (importMode === 'replace' ? 'Ganti Data' : 'Tambah Data') + '. Data dipisahkan berdasarkan cabang aktif.';
      $('#kolPreviewRows').innerHTML = pendingImport.slice(0, 100).map(x => '<tr><td>' + esc(x.nama) + '</td><td>' + esc(x.no_rekening) + '</td><td>' + dateLabel(x.tanggal_jatuh_tempo) + '</td><td>Rp' + money(x.jumlah_tunggakan) + '</td></tr>').join('');
      $('#kolPreviewModal').hidden = false; status('Periksa pratinjau sebelum menyimpan.');
    } catch (error) { status('File Excel gagal diproses: ' + error.message, true); await showAlert('File Excel gagal diproses: ' + error.message, { title: 'Impor Excel Gagal', kind: 'error' }); }
  };
  const closePreview = () => { $('#kolPreviewModal').hidden = true; pendingImport = null; };
  $('#kolPreviewClose').onclick = closePreview; $('#kolImportCancel').onclick = closePreview;
  $('#kolPreviewModal').addEventListener('click', e => { if (e.target === $('#kolPreviewModal')) closePreview(); });
  $('#kolImportConfirm').onclick = async () => {
    if (!pendingImport?.length) return;
    const btn = $('#kolImportConfirm'); btn.disabled = true; btn.textContent = 'Menyimpan…';
    try {
      const id = branchId();
      const payload = pendingImport.map(d => ({ cabang_id: id, owner_id: user.id, no_rekening: d.no_rekening, nama: d.nama, data: d, kolektibilitas: classify(d), aktif: true, updated_at: new Date().toISOString() }));
      if (importMode === 'replace') {
        const { data: result, error } = await db.rpc('ganti_data_kolektibilitas', {
          p_cabang_id: id,
          p_data: payload.map(({ no_rekening, nama, data, kolektibilitas }) => ({ no_rekening, nama, data, kolektibilitas }))
        });
        if (error) throw error;
        if (!result || Number(result.inserted_members) !== payload.length) {
          throw new Error('Jumlah anggota yang tersimpan tidak sesuai dengan jumlah data Excel. Silakan periksa hasil impor.');
        }
      } else {
        for (let i = 0; i < payload.length; i += 200) {
          const { error } = await db.from('kolektibilitas_anggota').insert(payload.slice(i, i + 200));
          if (error) throw error;
        }
      }
      closePreview(); await loadData();
      status(payload.length.toLocaleString('id-ID') + ' data anggota berhasil disimpan pada cabang ini.');
      await showAlert(
        importMode === 'replace'
          ? 'Ganti Data Kolektibilitas berhasil. Anggota lama beserta riwayat WhatsApp, pembayaran, dan Janji Bayar yang terhubung telah dihapus. Data Excel baru berhasil dimasukkan.'
          : 'Impor Kolektibilitas berhasil. Data baru telah ditambahkan tanpa menghapus anggota dan riwayat yang sudah ada.',
        { title: importMode === 'replace' ? 'Penggantian Berhasil' : 'Impor Berhasil', kind: 'success' }
      );
    } catch (error) { status('Gagal menyimpan data Excel: ' + error.message, true); await showAlert('Gagal menyimpan data Excel: ' + error.message, { title: 'Gagal Menyimpan', kind: 'error' }); }
    finally { btn.disabled = false; btn.textContent = 'Simpan Data'; }
  };

  try { await loadConfig(); await loadData(); status('Data Kolektibilitas cabang ' + active.nama + ' berhasil dimuat.'); }
  catch (error) { status('Gagal memuat Kolektibilitas: ' + error.message, true); $('#kolRows').innerHTML = '<tr><td colspan="10">Data tidak dapat dimuat. ' + esc(error.message) + '</td></tr>'; }
}
