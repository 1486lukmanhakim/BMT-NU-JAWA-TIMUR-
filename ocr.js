const FIELD_IDS = {
  member: { nik: 'nik', name: 'nama', place: 'tempat', birth: 'lahir', address: 'alamat' },
  spouse: { nik: 'nikpasangan', name: 'pasangan', place: 'tempatpasangan', birth: 'lahirpasangan', address: 'alamatpasangan' }
};
const OCR_OPTIONS = {
  workerPath: 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/worker.min.js',
  corePath: 'https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.1/tesseract-core-simd.wasm.js',
  langPath: 'https://tessdata.projectnaptha.com/4.0.0',
  gzip: true
};
import * as pdfjsLib from 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.10.38/pdf.min.mjs';
pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.10.38/pdf.worker.min.mjs';
let activeDialog = null;
function cleanLine(value) { return String(value || '').replace(/\s+/g, ' ').replace(/[|]/g, 'I').trim(); }
function afterLabel(lines, expression) {
  const index = lines.findIndex(line => expression.test(line));
  if (index < 0) return '';
  const same = lines[index].replace(expression, '').replace(/^[:.\s-]+/, '').trim();
  return same || cleanLine(lines[index + 1] || '');
}
function dateToIso(value) {
  const match = String(value || '').match(/\b(\d{1,2})[./-](\d{1,2})[./-](\d{4})\b/);
  if (!match) return '';
  const day = Number(match[1]), month = Number(match[2]), year = Number(match[3]);
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return '';
  return String(year) + '-' + String(month).padStart(2, '0') + '-' + String(day).padStart(2, '0');
}
function parseKtp(raw) {
  const lines = String(raw || '').split(/\r?\n/).map(cleanLine).filter(Boolean);
  const all = lines.join('\n');
  const nikMatches = [...all.matchAll(/(?:\d[\s.-]?){16}/g)].map(match => match[0].replace(/\D/g, ''));
  const nik = nikMatches.find(value => value.length === 16) || '';
  const name = afterLabel(lines, /^\s*N[4A@]M[4A]\b\s*[:.]?\s*/i) || afterLabel(lines, /^\s*NAMA\b\s*[:.]?\s*/i);
  const birthLine = afterLabel(lines, /^\s*TEMPAT\s*\/?\s*TGL\s*LAHIR\b\s*[:.]?\s*/i)
    || lines.find(line => /\b\d{1,2}[./-]\d{1,2}[./-]\d{4}\b/.test(line)) || '';
  const birth = dateToIso(birthLine);
  const dateMatch = birthLine.match(/\b\d{1,2}[./-]\d{1,2}[./-]\d{4}\b/);
  let place = dateMatch ? cleanLine(birthLine.slice(0, dateMatch.index).replace(/[,;:\s]+$/, '')) : '';
  place = place.replace(/^TEMPAT\s*\/?\s*TGL\s*LAHIR\s*[:.]?\s*/i, '').trim();
  const addressIndex = lines.findIndex(line => /^\s*ALAMAT\b/i.test(line));
  let address = '';
  if (addressIndex >= 0) {
    const first = lines[addressIndex].replace(/^\s*ALAMAT\b\s*[:.]?\s*/i, '').trim();
    const parts = first ? [first] : [];
    for (let i = addressIndex + 1; i < lines.length; i++) {
      const line = lines[i];
      if (/^(KEL(?:URAHAN)?|DESA|KECAMATAN|AGAMA|STATUS|PEKERJAAN|KEWARGANEGARAAN|BERLAKU HINGGA)\b/i.test(line)) break;
      if (/^(PROVINSI|KABUPATEN|KOTA)\b/i.test(line)) break;
      parts.push(line);
      if (/RT\s*\/?\s*RW/i.test(line) && i + 1 < lines.length && /^(KEL|DESA|KECAMATAN)\b/i.test(lines[i + 1])) break;
    }
    address = parts.join(', ').replace(/\s*,\s*,+/g, ', ').trim();
  }
  return { nik, name, place, birth, address };
}
async function pdfFirstPageToCanvas(file) {
  const bytes = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(bytes) }).promise;
  try {
    const page = await pdf.getPage(1);
    const base = page.getViewport({ scale: 1 });
    const scale = Math.min(3, Math.max(2, 2400 / Math.max(base.width, base.height)));
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    const context = canvas.getContext('2d', { willReadFrequently: true });
    await page.render({ canvasContext: context, viewport, background: '#ffffff' }).promise;
    return canvas;
  } finally {
    await pdf.destroy();
  }
}
async function makePreprocessedCanvas(source) {
  let bitmap = null;
  let width, height, draw;
  if (source instanceof HTMLCanvasElement) {
    width = source.width;
    height = source.height;
    draw = (context, w, h) => context.drawImage(source, 0, 0, w, h);
  } else {
    bitmap = await createImageBitmap(source);
    width = bitmap.width;
    height = bitmap.height;
    draw = (context, w, h) => context.drawImage(bitmap, 0, 0, w, h);
  }
  const scale = Math.min(3, Math.max(2, 2600 / Math.max(width, height)));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.filter = 'grayscale(1) contrast(1.35)';
  draw(context, canvas.width, canvas.height);
  if (bitmap) bitmap.close();
  const image = context.getImageData(0, 0, canvas.width, canvas.height);
  const pixels = image.data, histogram = new Uint32Array(256);
  for (let i = 0; i < pixels.length; i += 4) {
    const gray = Math.round(0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2]);
    pixels[i] = pixels[i + 1] = pixels[i + 2] = gray;
    histogram[gray]++;
  }
  const total = pixels.length / 4;
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * histogram[i];
  let sumBackground = 0, weightBackground = 0, bestVariance = -1, threshold = 160;
  for (let i = 0; i < 256; i++) {
    weightBackground += histogram[i];
    if (!weightBackground) continue;
    const weightForeground = total - weightBackground;
    if (!weightForeground) break;
    sumBackground += i * histogram[i];
    const meanBackground = sumBackground / weightBackground;
    const meanForeground = (sum - sumBackground) / weightForeground;
    const variance = weightBackground * weightForeground * (meanBackground - meanForeground) ** 2;
    if (variance > bestVariance) { bestVariance = variance; threshold = i; }
  }
  for (let i = 0; i < pixels.length; i += 4) {
    const value = pixels[i] > Math.max(125, threshold - 12) ? 255 : 0;
    pixels[i] = pixels[i + 1] = pixels[i + 2] = value;
    pixels[i + 3] = 255;
  }
  context.putImageData(image, 0, 0);
  return canvas;
}
async function makeOriginalCanvas(source) {
  let bitmap = null;
  let width, height, draw;
  if (source instanceof HTMLCanvasElement) {
    width = source.width;
    height = source.height;
    draw = (context, w, h) => context.drawImage(source, 0, 0, w, h);
  } else {
    bitmap = await createImageBitmap(source);
    width = bitmap.width;
    height = bitmap.height;
    draw = (context, w, h) => context.drawImage(bitmap, 0, 0, w, h);
  }
  const scale = Math.min(3, Math.max(2, 2600 / Math.max(width, height)));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  draw(context, canvas.width, canvas.height);
  if (bitmap) bitmap.close();
  return canvas;
}
function mergeOcrCandidates(candidates) {
  const fields = ['nik', 'name', 'place', 'birth', 'address'];
  const merged = {};
  for (const field of fields) {
    merged[field] = candidates.map(item => item[field]).find(value => value && String(value).trim()) || '';
  }
  return merged;
}
function setStatus(message, error = false) {
  let node = document.getElementById('ktpOcrStatus');
  if (!node) {
    node = document.createElement('div');
    node.id = 'ktpOcrStatus';
    node.className = 'notice';
    node.setAttribute('role', 'status');
    const app = document.getElementById('app');
    (app || document.body).appendChild(node);
  }
  node.textContent = message;
  node.classList.toggle('err', error);
}
function addDialogStyles() {
  if (document.getElementById('ktpOcrStyles')) return;
  const style = document.createElement('style');
  style.id = 'ktpOcrStyles';
  style.textContent = '.ocr-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:0 0 12px}.ocr-actions small{font-weight:400;flex-basis:100%}.ktp-ocr-backdrop{position:fixed;inset:0;z-index:9999;background:#10271dcc;display:flex;align-items:center;justify-content:center;padding:14px;overflow:auto}.ktp-ocr-dialog{width:min(560px,100%);max-height:92vh;overflow:auto;background:#fff;border-radius:16px;padding:18px;color:#193428;box-shadow:0 20px 60px #0005}.ktp-ocr-dialog h2{margin:0 0 8px;font-size:19px}.ktp-ocr-dialog p{font-size:13px;line-height:1.5;color:#607267}.ktp-ocr-dialog label{display:block;margin:10px 0;font-size:12px}.ktp-ocr-dialog input,.ktp-ocr-dialog textarea{width:100%;margin-top:5px}.ktp-ocr-actions{display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap;margin-top:16px}.ktp-ocr-warning{padding:9px 11px;background:#fff2e5;color:#91440c;border-radius:8px;font-size:12px;margin:10px 0}';
  document.head.appendChild(style);
}
function showConfirmation(role, parsed) {
  addDialogStyles();
  if (activeDialog) activeDialog.remove();
  const title = role === 'member' ? 'Konfirmasi data KTP anggota' : 'Konfirmasi data KTP pasangan';
  const labels = [['nik', 'NIK', 'text'], ['name', 'Nama lengkap', 'text'], ['place', 'Tempat lahir', 'text'], ['birth', 'Tanggal lahir', 'date'], ['address', 'Alamat (termasuk RT/RW)', 'textarea']];
  const backdrop = document.createElement('div');
  backdrop.className = 'ktp-ocr-backdrop';
  const dialog = document.createElement('section');
  dialog.className = 'ktp-ocr-dialog';
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-labelledby', 'ktpOcrTitle');
  const heading = document.createElement('h2');
  heading.id = 'ktpOcrTitle';
  heading.textContent = title;
  const intro = document.createElement('p');
  intro.textContent = 'Periksa dan edit hasil pembacaan sebelum diterapkan. Isian formulir lama tidak berubah sampai tombol Pakai data ini ditekan.';
  const warning = document.createElement('div');
  warning.className = 'ktp-ocr-warning';
  warning.hidden = true;
  const controls = {};
  dialog.append(heading, intro, warning);
  for (const [key, label, type] of labels) {
    const wrapper = document.createElement('label');
    wrapper.textContent = label;
    const input = type === 'textarea' ? document.createElement('textarea') : document.createElement('input');
    if (type !== 'textarea') input.type = type;
    input.value = parsed[key] || '';
    input.dataset.ocrField = key;
    if (key === 'nik') { input.inputMode = 'numeric'; input.maxLength = 20; }
    if (key === 'address') input.rows = 3;
    controls[key] = input;
    wrapper.appendChild(input);
    dialog.appendChild(wrapper);
  }
  const actions = document.createElement('div');
  actions.className = 'ktp-ocr-actions';
  const cancel = document.createElement('button');
  cancel.type = 'button';
  cancel.className = 'secondary';
  cancel.textContent = 'Batal';
  const apply = document.createElement('button');
  apply.type = 'button';
  apply.textContent = 'Pakai data ini';
  const validate = () => {
    const digits = controls.nik.value.replace(/\D/g, '');
    const invalid = !!digits && digits.length !== 16;
    warning.hidden = !invalid;
    warning.textContent = invalid ? 'NIK harus tepat 16 digit. Perbaiki NIK sebelum memakai data.' : '';
    apply.disabled = invalid;
  };
  controls.nik.addEventListener('input', validate);
  cancel.addEventListener('click', () => { backdrop.remove(); activeDialog = null; });
  apply.addEventListener('click', () => {
    validate();
    if (apply.disabled) return;
    const ids = FIELD_IDS[role];
    for (const [key, id] of Object.entries(ids)) {
      const value = String(controls[key].value || '').trim();
      if (!value) continue;
      const target = document.getElementById(id);
      if (!target) continue;
      target.value = key === 'nik' ? value.replace(/\D/g, '') : value;
      target.dispatchEvent(new Event('input', { bubbles: true }));
      target.dispatchEvent(new Event('change', { bubbles: true }));
    }
    backdrop.remove();
    activeDialog = null;
    setStatus('Data KTP diterapkan. Kolom yang tidak terbaca tetap memakai isian sebelumnya.');
  });
  actions.append(cancel, apply);
  dialog.appendChild(actions);
  backdrop.appendChild(dialog);
  backdrop.addEventListener('click', event => {
    if (event.target === backdrop) { backdrop.remove(); activeDialog = null; }
  });
  document.body.appendChild(backdrop);
  activeDialog = backdrop;
  validate();
  controls.name.focus();
}
async function scanKtp(role, file) {
  if (!file) return;
  const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name || '');
  const isImage = /^image\/(jpeg|png|webp)$/i.test(file.type) || /\.(jpe?g|png|webp)$/i.test(file.name || '');
  if (!isPdf && !isImage) {
    setStatus('Pilih gambar JPEG, PNG, WebP, atau PDF yang valid. Pengisian manual tetap tersedia.', true);
    return;
  }
  if (!window.Tesseract || typeof window.Tesseract.createWorker !== 'function') {
    setStatus('Mesin OCR tidak berhasil dimuat. Silakan isi formulir secara manual.', true);
    return;
  }
  let worker;
  try {
    setStatus('Menyiapkan foto KTP dengan beberapa metode pembacaan…');
    const source = isPdf ? await pdfFirstPageToCanvas(file) : file;
    const originalCanvas = await makeOriginalCanvas(source);
    const processedCanvas = await makePreprocessedCanvas(source);
    setStatus('Membaca teks KTP dalam beberapa tahap. Foto tetap diproses di perangkat ini…');
    worker = await window.Tesseract.createWorker('ind', window.Tesseract.OEM.LSTM_ONLY, {
      ...OCR_OPTIONS,
      logger: event => {
        if (event.status === 'recognizing text') setStatus('Membaca teks KTP… ' + Math.round((event.progress || 0) * 100) + '%');
      }
    });
    const candidates = [];
    for (const [canvas, pageMode] of [[originalCanvas, '6'], [originalCanvas, '11'], [processedCanvas, '6'], [processedCanvas, '11']]) {
      await worker.setParameters({ tessedit_pageseg_mode: pageMode });
      const result = await worker.recognize(canvas);
      candidates.push(parseKtp(result.data.text || ''));
    }
    const parsed = mergeOcrCandidates(candidates);
    if (!parsed.nik && !parsed.name && !parsed.place && !parsed.birth && !parsed.address) {
      setStatus('Teks KTP belum berhasil dibaca. Silakan coba foto yang lebih jelas atau isi manual.', true);
      return;
    }
    showConfirmation(role, parsed);
    setStatus('Hasil OCR siap diperiksa. Formulir belum diubah.');
  } catch (error) {
    console.error('KTP OCR error:', error);
    setStatus('OCR gagal membaca foto. Formulir manual tetap dapat digunakan.', true);
  } finally {
    if (worker) { try { await worker.terminate(); } catch (_) {} }
  }
}
export function initKtpOcr() {
  if (window.__ktpOcrInitialized) return;
  window.__ktpOcrInitialized = true;
  const bindings = [
    ['scanKtpMemberCamera', 'ktpFileMemberCamera'],
    ['scanKtpMemberFile', 'ktpFileMember'],
    ['scanKtpSpouseCamera', 'ktpFileSpouseCamera'],
    ['scanKtpSpouseFile', 'ktpFileSpouse']
  ];
  document.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    const binding = bindings.find(item => item[0] === button.id);
    if (binding) document.getElementById(binding[1])?.click();
  });
  document.addEventListener('change', event => {
    const role = event.target.id.includes('Member') ? 'member' : event.target.id.includes('Spouse') ? 'spouse' : null;
    if (!role || !['ktpFileMemberCamera', 'ktpFileMember', 'ktpFileSpouseCamera', 'ktpFileSpouse'].includes(event.target.id)) return;
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) scanKtp(role, file);
  });
}
