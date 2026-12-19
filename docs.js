const W='http://schemas.openxmlformats.org/wordprocessingml/2006/main',X='http://www.w3.org/XML/1998/namespace';
const isP=n=>n.localName==='p'&&n.namespaceURI===W;
const ts=p=>Array.from(p.getElementsByTagNameNS(W,'t')).filter(t=>{let n=t.parentNode;while(n&&!isP(n))n=n.parentNode;return n===p});
const txt=p=>ts(p).map(t=>t.textContent).join('');
const inBox=p=>{for(let n=p.parentNode;n;n=n.parentNode)if(n.localName==='txbxContent')return true;return false};
function at(p,re,v){if(!p)return false;const a=ts(p),s=a.map(t=>t.textContent).join(''),m=re.exec(s);if(!m||!m[0].length)return false;let x=m.index,y=x+m[0].length,pos=0,done=false;a.forEach(t=>{let q=t.textContent,e=pos+q.length;if(e>x&&pos<y){t.textContent=q.slice(0,Math.max(x,pos)-pos)+(done?'':String(v))+q.slice(Math.min(y,e)-pos);done=true;t.setAttributeNS(X,'xml:space','preserve')}pos=e});return done}
function atIndex(p,x,n,v){const a=ts(p);let pos=0,done=false;a.forEach(t=>{let q=t.textContent,e=pos+q.length;if(e>x&&pos<x+n){t.textContent=q.slice(0,Math.max(x,pos)-pos)+(done?'':v)+q.slice(Math.min(x+n,e)-pos);done=true;t.setAttributeNS(X,'xml:space','preserve')}pos=e});return done}
const pad=s=>String(s).padStart(2,'0'),dmy=s=>{let [y,m,d]=String(s||'').split('-');return y&&m&&d?pad(d)+'.'+m+'.'+y:''};
function fillFixed(doc,type,d){
 const ps=Array.from(doc.getElementsByTagNameNS(W,'p')),find=r=>ps.find(p=>r.test(txt(p))),need=(v,w)=>{if(!v)throw Error('Template tidak sesuai, bagian "'+w+'" tidak ditemukan. Pastikan berkas template di GitHub belum diubah.')},put=(p,r,v,w)=>need(p&&at(p,r,v),w),norm=s=>s.replace(/\s+/g,'');
 const ident=(l,v)=>put(ps.find(p=>norm(txt(p))===norm(l)+':'),/:(?=\s*$)/,': '+(v||''),l),dots=/^\([….]+\)$/;
 const sign=(p,v)=>at(p,/(?<=\()[….]+(?=\))/,v||'');
 const sp=d.consentRole==='Pasangan',place=sp?d.temp:d.tempat,ttl=(place||'')+(d.lahir?(place?', ':'')+dmy(d.lahir):'');
 const date=()=>put(find(/^Sukosari\s*,/),/^Sukosari\s*,[….]+,[….]+/,(d.nama_cabang||'')+', '+(d.tanggal_lengkap||''),'tanggal surat');
 if(type==='atas'||type==='bawah'){
  ident('Nama',d.nama);ident('Nomor Induk Anggota',d.no);ident('Tempat/tgl lahir',ttl);ident('NIK',d.nik);ident('Alamat',d.alamat);
  let f=find(/melalui\s+kantor\s+cabang/);put(f,/Sukosari(?=\s+Sebesar)/,d.nama_cabang||'','cabang pembiayaan');put(f,/(?<=Rp\.\s*)[….]+/,d.plafond||'','plafon');put(f,/(?<=\()[….]+(?=\s*\))/,d.terbilang||'','terbilang');date();
  let sig=ps.filter(p=>dots.test(txt(p).trim())),mem=sig.filter(p=>!inBox(p)),spouse=sig.filter(inBox);need(mem.length,'nama penandatangan');mem.forEach(p=>sign(p,d.nama));if(type==='atas'){need(spouse.length,'nama suami/istri');spouse.forEach(p=>sign(p,d.pasangan))}
 }else if(type==='consent'||type==='consent_pasangan'){
  let r=find(/No\.Referensi/);put(r,/(?<=\/)\d+(?=\/)/,d.kode_cabang||'','kode cabang');put(r,/(?<=\/)[….]+\d{2}\.\d{4}\s*$/,dmy(d.tanggal),'tanggal referensi');
  ident('Nama',d.nama);ident('Tempat/tgl lahir',ttl);ident('NIK',d.nik);ident('Alamat',d.alamat);date();let sig=ps.filter(p=>dots.test(txt(p).trim()));need(sig.length,'nama penandatangan');sig.forEach(p=>sign(p,d.nama));
 }else if(type==='tabarruk'){
  put(find(/^Nama:/),/(?<=:\s*)\.{3,}/,d.nama||'','nama');put(find(/^Alamat:/),/(?<=:\s*)\.{3,}/,d.alamat||'','alamat');let p=find(/Demikian surat pernyataan/);
  put(p,/(?<=hari\s)\.{3,}/,d.hari||'','hari');put(p,/(?<=tanggal\s)\.{3,}/,String(d.tanggal_hari||''),'tanggal');put(p,/(?<=bulan\s)\.{3,}/,d.bulan||'','bulan');put(p,/Dua Ribu Dua Puluh\s+\.{3,}/,String(d.tahun_terbilang||'').replace(/\s*Rupiah$/,''),'tahun');
  let s=find(/MERI WAHYUNI/);if(d.pengelola_nama&&!/^\.+$/.test(d.pengelola_nama))put(s,/MERI WAHYUNI/,d.pengelola_nama,'nama pengelola');put(s,/\.{5,}/,d.nama||'','nama penandatangan');if(d.pengelola_nip&&!/^\.+$/.test(d.pengelola_nip))put(find(/^NIP:/),/(?<=NIP:\s)\S+/,d.pengelola_nip,'NIP');
 }
}
function fillPermohonanFixed(doc,d){
 const body=doc.getElementsByTagNameNS(W,'body')[0],ps=Array.from(body.children).filter(n=>n.namespaceURI===W&&n.localName==='p'),find=r=>ps.find(p=>r.test(txt(p))),need=(v,w)=>{if(!v)throw Error('Template surat permohonan tidak cocok: bagian "'+w+'" tidak ditemukan. Periksa kembali template permohonan_pembiayaan.docx.')},put=(p,r,v,w)=>need(p&&at(p,r,v??''),w);
 const sp=d.pemohon==='pasangan',nama=sp?(d.pasangan||''):(d.nama||''),nik=sp?(d.nikpasangan||''):(d.nik||''),alamat=sp?(d.alamatpasangan||''):(d.alamat||'');
 const field=(l,v)=>{let p=ps.find(q=>txt(q).replace(/\s+/g,'').startsWith(l.replace(/\s+/g,'')+':'));put(p,/:\s*$/,': '+(v||''),l)};
 put(find(/^BMT NU JATIM Cabang/),/Cabang\s*$/,'Cabang '+(d.nama_cabang||''),'nama cabang');
 field('No. KTP/SIM/KARTANU',nik);field('No. KTA KSPPS. BMT NU JATIM',d.no);field('No. Rekening',d.rekening);field('Nama',nama);field('Alamat',alamat);field('NO. HP./Telp',d.hp);field('Pekerjaan',d.pekerjaan);field('Bidang Usaha',d.bidangusaha);
 let p=find(/^Mengajukan Permohonan Pembiayaan dengan Akad/);put(p,/(?<=Akad\s).*?(?=\s+sebesar\s+RP)/,'........................','akad manual');put(p,/RP\s*$/,'RP '+(d.plafond||''),'plafon');
 p=find(/^\(\) selama/);put(p,/\(\)/,'('+(d.terbilang||'')+')','terbilang');put(p,/\.{4,}/,String(d.tenor||''),'jangka waktu');
 put(find(/^yang akan digunakan untuk/),/Modal usaha\s*\/Pembelian Barang\*\)/,d.tujuan||'','tujuan');
 p=find(/^1\.\s*\s*Sistem Pembayaran/);need(p,'sistem pembayaran');let boxes=Array.from(txt(p).matchAll(/☐/g),m=>m.index);need(boxes.length>=2,'kotak pembayaran');atIndex(p,boxes[1],1,d.pembayaran==='cash'?'☑':'☐');atIndex(p,boxes[0],1,d.pembayaran==='angsuran'?'☑':'☐');
 const cols=[
 [/^☐\s*Tanah\s*\/\s*Bangunan/,d.jenisjaminan==='tanah',[['Jenis',d.jaminan_jenis],['Luas',d.jaminan_luas]]],
 [/^☐\s*Kendaraan Bermotor/,d.jenisjaminan==='kendaraan',[['Jenis',d.kendaraan_jenis],['Tahun',d.kendaraan_tahun]]],
 [/^\s*Merk\s*:/,false,[['Merk',d.kendaraan_merk]]],
 [/^☐\s*Surat Keputusan/,d.jenisjaminan==='sk',[['Tentang',d.jaminan_sk]]],
 [/^☐\s*Harta Tetap/,d.jenisjaminan==='hartatetap',[['Berupa',d.jaminan_harta]]]
 ];
 for(const [re,selected,fields] of cols){p=find(re);need(p,'bagian jaminan');if(selected){let i=txt(p).indexOf('☐');need(i>=0,'kotak jaminan');atIndex(p,i,1,'☑')}for(const [label,value] of fields){let rx=new RegExp(label+'\\s*:\\s*'),m=rx.exec(txt(p));need(m,'isian '+label);put(p,rx,m[0]+(value||''),'isian '+label)}}
 put(find(/^\(\)$/),/^\(\)$/,'('+nama+')','nama pemohon pada tanda tangan');
 // Halaman belakang tidak disentuh agar tetap diisi manual.
}
export {fillFixed,fillPermohonanFixed};