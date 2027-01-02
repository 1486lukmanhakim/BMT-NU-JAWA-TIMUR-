const W='http://schemas.openxmlformats.org/wordprocessingml/2006/main',X='http://www.w3.org/XML/1998/namespace';
const isP=n=>n.localName==='p'&&n.namespaceURI===W;
const sentenceCase=v=>String(v??'').trim().toLowerCase().replace(/(^|[\s-])(\p{L})/gu,(_,sep,ch)=>sep+ch.toUpperCase());
const upper=v=>String(v??'').trim().toUpperCase();
const ts=p=>Array.from(p.getElementsByTagNameNS(W,'t')).filter(t=>{let n=t.parentNode;while(n&&!isP(n))n=n.parentNode;return n===p});
const txt=p=>ts(p).map(t=>t.textContent).join('');
const inBox=p=>{for(let n=p.parentNode;n;n=n.parentNode)if(n.localName==='txbxContent')return true;return false};
function at(p,re,v){if(!p)return false;const a=ts(p),s=a.map(t=>t.textContent).join(''),m=re.exec(s);if(!m||!m[0].length)return false;let x=m.index,y=x+m[0].length,pos=0,done=false;a.forEach(t=>{let q=t.textContent,e=pos+q.length;if(e>x&&pos<y){t.textContent=q.slice(0,Math.max(x,pos)-pos)+(done?'':String(v))+q.slice(Math.min(y,e)-pos);done=true;t.setAttributeNS(X,'xml:space','preserve')}pos=e});return done}
function atExact(p,re,v){if(!p)return false;const a=ts(p),s=a.map(t=>t.textContent).join(''),m=re.exec(s);if(!m||!m[0].length)return false;let x=m.index,y=x+m[0].length,pos=0,done=false;a.forEach(t=>{let q=t.textContent,e=pos+q.length;if(e>x&&pos<y){t.textContent=q.slice(0,Math.max(x,pos)-pos)+(done?'':String(v))+q.slice(Math.min(y,e)-pos);done=true;t.setAttributeNS(X,'xml:space','preserve')}pos=e});return done}
function boldExact(documentXml,p,value,startAt=0){
 const v=String(value??'').trim();if(!p||!v)return false;
 const nodes=ts(p),full=nodes.map(t=>t.textContent).join(''),start=full.indexOf(v,Math.max(0,Number(startAt)||0));
 if(start<0)return false;
 const end=start+v.length;let offset=0,changed=false;
 const setBold=(r,on)=>{
  let props=Array.from(r.childNodes).find(n=>n.nodeType===1&&n.namespaceURI===W&&n.localName==='rPr');
  if(!props){props=documentXml.createElementNS(W,'w:rPr');r.insertBefore(props,r.firstChild)}
  for(const tag of ['b','bCs']){
   let node=props.getElementsByTagNameNS(W,tag)[0];
   if(!node){node=documentXml.createElementNS(W,'w:'+tag);props.appendChild(node)}
   node.setAttributeNS(W,'w:val',on?'1':'0');
  }
 };
 const makeRun=(sourceRun,part,bold)=>{
  if(!part)return null;
  const r=sourceRun.cloneNode(false);
  const rp=Array.from(sourceRun.childNodes).find(n=>n.nodeType===1&&n.namespaceURI===W&&n.localName==='rPr');
  if(rp)r.appendChild(rp.cloneNode(true));
  const t=documentXml.createElementNS(W,'w:t');t.setAttributeNS(X,'xml:space','preserve');t.textContent=part;r.appendChild(t);
  if(bold)setBold(r,true);
  return r;
 };
 for(const t of nodes){
  const source=t.textContent,from=offset,to=offset+source.length;offset=to;
  const a=Math.max(start,from),b=Math.min(end,to);
  if(a>=b)continue;
  const run=t.parentNode;
  if(!run||run.localName!=='r')continue;
  const parent=run.parentNode;if(!parent)continue;
  const runTexts=Array.from(run.getElementsByTagNameNS(W,'t'));
  if(runTexts.length!==1){setBold(run,true);changed=true;continue}
  const localA=a-from,localB=b-from;
  const before=source.slice(0,localA),middle=source.slice(localA,localB),after=source.slice(localB);
  const fragment=documentXml.createDocumentFragment();
  [makeRun(run,before,false),makeRun(run,middle,true),makeRun(run,after,false)].filter(Boolean).forEach(n=>fragment.appendChild(n));
  parent.replaceChild(fragment,run);changed=true;
 }
 return changed;
}
function atIndex(p,x,n,v){const a=ts(p);let pos=0,done=false;a.forEach(t=>{let q=t.textContent,e=pos+q.length;if(e>x&&pos<x+n){t.textContent=q.slice(0,Math.max(x,pos)-pos)+(done?'':v)+q.slice(Math.min(x+n,e)-pos);done=true;t.setAttributeNS(X,'xml:space','preserve')}pos=e});return done}
function ownRuns(p){return Array.from(p.getElementsByTagNameNS(W,'r')).filter(r=>{let n=r.parentNode;while(n&&!isP(n))n=n.parentNode;return n===p})}
function removeTrailingTab(p){const runs=ownRuns(p);for(let i=runs.length-1;i>=0;i--){const run=runs[i],s=Array.from(run.getElementsByTagNameNS(W,'t')).map(t=>t.textContent).join('');if(s.trim())break;const a=Array.from(run.getElementsByTagNameNS(W,'tab'));if(a.length){a[a.length-1].parentNode.removeChild(a[a.length-1]);return true}}return false}
function removeTabBeforeText(p,needle){for(const run of ownRuns(p)){const s=Array.from(run.getElementsByTagNameNS(W,'t')).map(t=>t.textContent).join('');if(s.includes(needle)){const tab=Array.from(run.getElementsByTagNameNS(W,'tab'))[0];if(tab){tab.parentNode.removeChild(tab);const t=Array.from(run.getElementsByTagNameNS(W,'t'))[0];if(t)t.setAttributeNS(X,'xml:space','preserve');return true}}}return false}
const pad=s=>String(s).padStart(2,'0'),dmy=s=>{let [y,m,d]=String(s||'').split('-');return y&&m&&d?pad(d)+'.'+m+'.'+y:''};
const bilangan=n=>{const a=['','satu','dua','tiga','empat','lima','enam','tujuh','delapan','sembilan','sepuluh','sebelas'];n=Number(n);if(!Number.isInteger(n)||n<1||n>31)return String(n||'');if(n<12)return a[n];if(n<20)return a[n-10]+' belas';return a[Math.floor(n/10)]+' puluh'+(n%10?' '+a[n%10]:'')};
function fixedIdentityRow(doc,p,label,value){
 if(!p||!p.parentNode)return;
 const WNS=W,XNS=X,source=ownRuns(p)[0],parent=p.parentNode;
 const run=(content,bold=false)=>{
  const r=source?source.cloneNode(false):doc.createElementNS(WNS,'w:r');
  const oldPr=source&&Array.from(source.childNodes).find(n=>n.nodeType===1&&n.namespaceURI===WNS&&n.localName==='rPr');
  if(oldPr)r.appendChild(oldPr.cloneNode(true));
  if(bold){
   let rp=Array.from(r.childNodes).find(n=>n.nodeType===1&&n.namespaceURI===WNS&&n.localName==='rPr');
   if(!rp){rp=doc.createElementNS(WNS,'w:rPr');r.insertBefore(rp,r.firstChild)}
   ['b','bCs'].forEach(tag=>{let b=rp.getElementsByTagNameNS(WNS,tag)[0];if(!b){b=doc.createElementNS(WNS,'w:'+tag);rp.appendChild(b)}b.setAttributeNS(WNS,'w:val','1')});
  }
  const t=doc.createElementNS(WNS,'w:t');t.setAttributeNS(XNS,'xml:space','preserve');t.textContent=content;r.appendChild(t);return r;
 };
 const el=(name,attrs={})=>{const n=doc.createElementNS(WNS,'w:'+name);for(const [k,v] of Object.entries(attrs))n.setAttributeNS(WNS,'w:'+k,String(v));return n};
 const table=el('tbl'),tblPr=el('tblPr');
 tblPr.appendChild(el('tblW',{w:9000,type:'dxa'}));
 tblPr.appendChild(el('tblLayout',{type:'fixed'}));
 const borders=el('tblBorders');
 ['top','left','bottom','right','insideH','insideV'].forEach(side=>borders.appendChild(el(side,{val:'nil'})));
 tblPr.appendChild(borders);
 const indent=el('tblInd',{w:0,type:'dxa'});tblPr.appendChild(indent);
 table.appendChild(tblPr);
 const grid=el('tblGrid');[2800,180,6020].forEach(w=>grid.appendChild(el('gridCol',{w})));table.appendChild(grid);
 const tr=el('tr');
 const values=[label,':',String(value??'')];
 [2800,180,6020].forEach((width,index)=>{
  const tc=el('tc'),tcPr=el('tcPr');
  tcPr.appendChild(el('tcW',{w:width,type:'dxa'}));
  const margins=el('tcMar');
  ['top','left','bottom','right'].forEach(side=>margins.appendChild(el(side,{w:0,type:'dxa'})));
  tcPr.appendChild(margins);tc.appendChild(tcPr);
  const para=el('p');
  const originalPPr=Array.from(p.childNodes).find(n=>n.nodeType===1&&n.namespaceURI===WNS&&n.localName==='pPr');
  if(originalPPr){
   const pPr=originalPPr.cloneNode(true);
   Array.from(pPr.childNodes).filter(n=>n.nodeType===1&&n.namespaceURI===WNS&&['tabs','ind'].includes(n.localName)).forEach(n=>pPr.removeChild(n));
   para.appendChild(pPr);
  }
  para.appendChild(run(values[index],index===2));tc.appendChild(para);tr.appendChild(tc);
 });
 table.appendChild(tr);
 parent.replaceChild(table,p);
}
function fillFixed(doc,type,d){
 const ps=Array.from(doc.getElementsByTagNameNS(W,'p')),find=r=>ps.find(p=>r.test(txt(p))),need=(v,w)=>{if(!v)throw Error('Template tidak sesuai, bagian "'+w+'" tidak ditemukan. Pastikan berkas template di GitHub belum diubah.')},put=(p,r,v,w)=>need(p&&at(p,r,v),w),norm=s=>s.replace(/\s+/g,'');
 const alignIdentity=p=>{
  if(!p)return;
  let pPr=p.getElementsByTagNameNS(W,'pPr')[0];
  if(!pPr){pPr=doc.createElementNS(W,'w:pPr');p.insertBefore(pPr,p.firstChild)}
  let tabs=pPr.getElementsByTagNameNS(W,'tabs')[0];
  if(!tabs){tabs=doc.createElementNS(W,'w:tabs');pPr.appendChild(tabs)}
  while(tabs.firstChild)tabs.removeChild(tabs.firstChild);
  [[2700,'left'],[3000,'left']].forEach(([pos,align])=>{
   const tab=doc.createElementNS(W,'w:tab');
   tab.setAttributeNS(W,'w:val',align);
   tab.setAttributeNS(W,'w:pos',String(pos));
   tabs.appendChild(tab);
  });
 };
 const ident=(l,v)=>{const p=ps.find(p=>norm(txt(p)).startsWith(norm(l)+':'));need(p,l);fixedIdentityRow(doc,p,l,upper(v))},dots=/^\([….]+\)$/;
 const sign=(p,v)=>at(p,/(?<=\()[….]+(?=\))/,upper(v));
 const sp=d.consentRole==='Pasangan',place=sp?d.temp:d.tempat,formatTanggalLahir=s=>{const [y,m,day]=String(s||'').split('-');return y&&m&&day?Number(day)+' '+(['januari','februari','maret','april','mei','juni','juli','agustus','september','oktober','november','desember'][Number(m)-1]||m)+' '+y:''},ttl=(place||'')+(d.lahir?(place?', ':'')+formatTanggalLahir(d.lahir):'');
 const date=()=>{if(type==='bawah'){const v=sentenceCase(d.nama_cabang)+', '+sentenceCase(d.tanggal_lengkap),a=ps.filter(p=>/^Sukosari\s*,/.test(txt(p)));need(a.length,'tanggal surat');a.forEach(p=>put(p,/^Sukosari\s*,[….]+,[….]+/,v,'tanggal surat'))}else put(find(/^Sukosari\s*,/),/^Sukosari\s*,[….]+,[….]+/,sentenceCase(d.nama_cabang)+', '+sentenceCase(d.tanggal_lengkap),'tanggal surat')};
 if(type==='atas'||type==='bawah'){
  const boldValue=(p,value)=>boldExact(doc,p,value);
  const dotted=(p,re,value,label,maxSide=12,makeBold=true)=>{const v=sentenceCase(value);if(!v)return;const m=p&&re.exec(txt(p));need(m,label);const side=Math.max(3,Math.min(maxSide,Math.floor((m[0].length-v.length)/2)));put(p,re,'.'.repeat(side)+v+'.'.repeat(side),label);if(makeBold)boldValue(p,v)};
  const identBold=(l,v)=>{const value=upper(v),p=ps.find(q=>norm(txt(q)).startsWith(norm(l)+':'));need(p,l);fixedIdentityRow(doc,p,l,value)};
  identBold('Nama',d.nama);identBold('Nomor Induk Anggota',d.no);identBold('Tempat/tgl lahir',ttl);identBold('NIK',d.nik);identBold('Alamat',d.alamat);
  let f=find(/melalui\s+kantor\s+cabang/);put(f,/Sukosari(?=\s+Sebesar)/,upper(d.nama_cabang),'cabang pembiayaan');boldValue(f,upper(d.nama_cabang));dotted(f,/(?<=Rp\.\s*)[….]+/,d.plafond,'plafon');dotted(f,/(?<=\()[….]+(?=\s*\))/,d.terbilang,'terbilang',12,true);
  date();
  let sig=ps.filter(p=>dots.test(txt(p).trim())),mem=type==='bawah'?sig:sig.filter(p=>!inBox(p)),spouse=type==='bawah'?[]:sig.filter(inBox);need(mem.length,'nama penandatangan');
  const signDotted=(p,v,label)=>{const value=upper(v);if(!value)return;need(p&&at(p,/(?<=\()[….]+(?=\))/,value),label);boldValue(p,value)};
  // Nama pasangan berada di dalam text box tanda tangan. Sesuaikan ukuran huruf
  // dengan lebar text box agar nama panjang tidak terpotong di sisi kanan.
  const fitSpouseName=(p,value)=>{
   const t=ts(p).find(x=>x.textContent.includes(value));if(!t)return;
   const run=t.parentNode;
   let rPr=run.getElementsByTagNameNS(W,'rPr')[0];
   if(!rPr){rPr=doc.createElementNS(W,'w:rPr');run.insertBefore(rPr,run.firstChild)}
   const szNode=rPr.getElementsByTagNameNS(W,'sz')[0];
   const rawSize=szNode&&(szNode.getAttributeNS(W,'val')||szNode.getAttribute('w:val')||szNode.getAttribute('val'));
   const parsedSize=Number(rawSize);
   const baseSize=Number.isFinite(parsedSize)&&parsedSize>0?parsedSize:22;
   let widthEmu=0;
   for(let n=p;n;n=n.parentNode){
    if(n.localName==='wsp'){
     const ext=n.getElementsByTagNameNS('http://schemas.openxmlformats.org/drawingml/2006/main','ext')[0];
     if(ext){
      widthEmu=Number(ext.getAttribute('cx')||0);
      // Tambah tinggi text box agar bagian bawah nama tidak terpotong.
      const heightEmu=Number(ext.getAttribute('cy')||0);
      if(heightEmu>0)ext.setAttribute('cy',String(heightEmu+127000));
     }
     break;
    }
   }
   // Hindari line spacing "exact" dari template yang memangkas bagian bawah huruf.
   let pPr=p.getElementsByTagNameNS(W,'pPr')[0];
   if(!pPr){pPr=doc.createElementNS(W,'w:pPr');p.insertBefore(pPr,p.firstChild)}
   let spacing=pPr.getElementsByTagNameNS(W,'spacing')[0];
   if(!spacing){spacing=doc.createElementNS(W,'w:spacing');pPr.appendChild(spacing)}
   spacing.setAttributeNS(W,'w:before','0');
   spacing.setAttributeNS(W,'w:after','0');
   spacing.setAttributeNS(W,'w:line','300');
   spacing.setAttributeNS(W,'w:lineRule','auto');
   let target=baseSize;
   if(widthEmu>0){
    const availablePt=Math.max(30,widthEmu/12700-12);
    target=Math.floor((2*availablePt)/(String(value).length*0.55));
   }else if(value.length>22)target=16;
   else if(value.length>17)target=18;
   target=Math.max(14,Math.min(baseSize,target));
   for(const tag of ['sz','szCs']){
    let node=rPr.getElementsByTagNameNS(W,tag)[0];
    if(!node){node=doc.createElementNS(W,'w:'+tag);rPr.appendChild(node)}
    node.setAttributeNS(W,'w:val',String(target));
   }
  };
  mem.forEach(p=>signDotted(p,d.nama,'nama penandatangan'));if(type==='atas'){need(spouse.length,'nama suami/istri');spouse.forEach(p=>{signDotted(p,d.pasangan,'nama suami/istri');fitSpouseName(p,upper(d.pasangan))})}
 }else if(type==='consent'||type==='consent_pasangan'){
  let r=find(/No\.Referensi/);put(r,/(?<=\/)\d+(?=\/)/,d.kode_cabang||'','kode cabang');put(r,/(?<=\/)[….]+\d{2}\.\d{4}\s*$/,dmy(d.tanggal),'tanggal referensi');
  ident('Nama',d.nama);ident('Tempat/tgl lahir',ttl);ident('NIK',d.nik);ident('Alamat',d.alamat);date();let sig=ps.filter(p=>dots.test(txt(p).trim()));need(sig.length,'nama penandatangan');sig.forEach(p=>sign(p,d.nama));
 }else if(type==='tabarruk'){
  const boldValue=(p,value)=>boldExact(doc,p,value);
  const dotted=(p,re,value,label,maxSide=12)=>{const v=sentenceCase(value);if(!v)return;const m=p&&re.exec(txt(p));need(m,label);const side=Math.max(3,Math.min(maxSide,Math.floor((m[0].length-v.length)/2)));put(p,re,'.'.repeat(side)+v+'.'.repeat(side),label);boldValue(p,v)};
  const plainField=(p,re,value,label)=>{const v=upper(value);if(!v)return;need(p&&at(p,re,v),label);boldValue(p,v)};
  plainField(find(/^Nama:/),/(?<=:\s*)\.{3,}/,d.nama,'nama');
  plainField(find(/^Alamat:/),/(?<=:\s*)\.{3,}/,d.alamat,'alamat');
  let p=find(/Demikian surat pernyataan/);
  dotted(p,/(?<=hari\s)\.{3,}/,d.hari,'hari');
  dotted(p,/(?<=tanggal\s)\.{3,}/,bilangan(d.tanggal_hari),'tanggal');
  dotted(p,/(?<=bulan\s)\.{3,}/,d.bulan,'bulan');
  dotted(p,/Dua Ribu Dua Puluh\s+\.{3,}/,String(d.tahun_terbilang||'').replace(/\s*Rupiah$/,''),'tahun');
  let manager=find(/MERI WAHYUNI/);
  let sigTable=Array.from(doc.getElementsByTagNameNS(W,'tbl')).find(t=>manager&&Array.from(t.getElementsByTagNameNS(W,'p')).includes(manager)),sigCells=sigTable&&Array.from(sigTable.getElementsByTagNameNS(W,'tc')),member=sigCells&&sigCells[1]&&Array.from(sigCells[1].getElementsByTagNameNS(W,'p')).find(q=>/[.…]{5,}/.test(txt(q)));if(!member){const mi=ps.indexOf(manager),after=ps.slice(mi>=0?mi+1:0);member=after.slice().reverse().find(q=>/\(\s*[.…]{5,}\s*\)/.test(txt(q)))||after.slice().reverse().find(q=>/[.…]{5,}/.test(txt(q)))}
  const managerName=String(d.pengelola_nama||'').trim();
  if(managerName&&!/^\.+$/.test(managerName)){put(manager,/MERI WAHYUNI/,upper(managerName),'nama pengelola');boldValue(manager,upper(managerName))}
  else put(manager,/MERI WAHYUNI/,'........ .......','placeholder nama pengelola');
  plainField(member,/[.…]{5,}/,d.nama,'nama penandatangan');
  const managerNip=String(d.pengelola_nip||'').trim(),nip=find(/^NIP:/);
  if(managerNip&&!/^\.+$/.test(managerNip)){put(nip,/(?<=NIP:\s)\S+/,upper(managerNip),'NIP pengelola');boldValue(nip,upper(managerNip))}
  else put(nip,/(?<=NIP:\s)\S+/,'.'.repeat(18),'placeholder NIP pengelola');
 }
}
function fillPermohonanFixed(doc,d){
 const body=doc.getElementsByTagNameNS(W,'body')[0],ps=Array.from(body.getElementsByTagNameNS(W,'p')),find=r=>ps.find(p=>r.test(txt(p))),need=(v,w)=>{if(!v)throw Error('Template surat permohonan tidak cocok: bagian "'+w+'" tidak ditemukan. Periksa kembali template permohonan_pembiayaan.docx.')},put=(p,r,v,w)=>need(p&&at(p,r,v??''),w);
 const sp=d.pemohon==='pasangan',nama=sp?(d.pasangan||''):(d.nama||''),nik=sp?(d.nikpasangan||''):(d.nik||''),alamat=sp?(d.alamatpasangan||''):(d.alamat||'');
 const boldText=(p,value,startAt=0)=>boldExact(doc,p,value,startAt);
 const putBold=(p,re,value,label)=>{put(p,re,value,label);boldText(p,value)};
 const putCentered=(p,re,value,label,pad=10,boldStart=0)=>{const m=p&&re.exec(txt(p));need(m,label);const v=sentenceCase(value);if(!v)return true;const side=Math.max(3,Math.min(pad,Math.floor((m[0].length-v.length)/2)));at(p,re,'.'.repeat(side)+v+'.'.repeat(side));boldText(p,v,boldStart);return true};
 const putDottedField=(p,label,value)=>{const re=new RegExp(label+'[ ]*:[ ]*'),m=re.exec(txt(p));need(m,'isian '+label);const v=upper(value);put(p,re,m[0]+' '.repeat(5)+' '+v+' '+' '.repeat(5),'isian '+label);boldText(p,v)};
 const setRunBold=(run,on)=>{
  let rPr=Array.from(run.childNodes).find(n=>n.nodeType===1&&n.namespaceURI===W&&n.localName==='rPr');
  if(!rPr){rPr=doc.createElementNS(W,'w:rPr');run.insertBefore(rPr,run.firstChild)}
  for(const tag of ['b','bCs']){
   let b=rPr.getElementsByTagNameNS(W,tag)[0];
   if(!b){b=doc.createElementNS(W,'w:'+tag);rPr.appendChild(b)}
   b.setAttributeNS(W,'w:val',on?'1':'0');
  }
 };
 const rebuildGuaranteeLine=(p,parts,tabs)=>{
  need(p,'baris jaminan');
  const source=Array.from(p.childNodes).find(n=>n.nodeType===1&&n.namespaceURI===W&&n.localName==='r');
  const pPr=Array.from(p.childNodes).find(n=>n.nodeType===1&&n.namespaceURI===W&&n.localName==='pPr');
  for(const child of Array.from(p.childNodes))if(child!==pPr)p.removeChild(child);
  let tabList=pPr&&Array.from(pPr.childNodes).find(n=>n.nodeType===1&&n.namespaceURI===W&&n.localName==='tabs');
  if(!pPr){const created=doc.createElementNS(W,'w:pPr');p.insertBefore(created,p.firstChild)}
  const actualPPr=Array.from(p.childNodes).find(n=>n.nodeType===1&&n.namespaceURI===W&&n.localName==='pPr');
  if(!tabList){tabList=doc.createElementNS(W,'w:tabs');actualPPr.appendChild(tabList)}
  while(tabList.firstChild)tabList.removeChild(tabList.firstChild);
  tabs.forEach(([pos,align,leader])=>{
   const t=doc.createElementNS(W,'w:tab');t.setAttributeNS(W,'w:val',align);t.setAttributeNS(W,'w:pos',String(pos));if(leader)t.setAttributeNS(W,'w:leader',leader);tabList.appendChild(t);
  });
  const addText=(value,bold=false)=>{
   if(value===undefined||value===null||String(value)==='')return;
   const r=source?source.cloneNode(false):doc.createElementNS(W,'w:r');
   const old=source&&Array.from(source.childNodes).find(n=>n.nodeType===1&&n.namespaceURI===W&&n.localName==='rPr');
   if(old)r.appendChild(old.cloneNode(true));
   setRunBold(r,bold);
   const t=doc.createElementNS(W,'w:t');t.setAttributeNS(X,'xml:space','preserve');t.textContent=String(value);r.appendChild(t);p.appendChild(r);
  };
  const addTab=()=>{
   const r=source?source.cloneNode(false):doc.createElementNS(W,'w:r');
   const old=source&&Array.from(source.childNodes).find(n=>n.nodeType===1&&n.namespaceURI===W&&n.localName==='rPr');
   if(old)r.appendChild(old.cloneNode(true));
   const t=doc.createElementNS(W,'w:tab');r.appendChild(t);p.appendChild(r);
  };
  parts.forEach(part=>part.type==='tab'?addTab():addText(part.text,!!part.bold));
 };
 const raiseApplicantSignatureBox=()=>{
  const emu=279400,seen=new Set(),boxes=Array.from(body.getElementsByTagNameNS(W,'txbxContent')).filter(box=>{
   const text=Array.from(box.getElementsByTagNameNS(W,'t')).map(t=>t.textContent).join('');
   return /Hormat\s*Saya/i.test(text)&&/Pemohon/i.test(text);
  });
  need(boxes.length,'text box tanda tangan Hormat Saya Pemohon');
  for(const box of boxes){
   let anchor=box.parentNode,shape=null;
   while(anchor&&anchor!==body){
    if((anchor.namespaceURI==='http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing'&&['anchor','inline'].includes(anchor.localName))||anchor.namespaceURI==='urn:schemas-microsoft-com:vml'&&anchor.localName==='shape'){shape=anchor;break}
    anchor=anchor.parentNode;
   }
   if(!shape||seen.has(shape))continue;seen.add(shape);
   if(shape.namespaceURI==='urn:schemas-microsoft-com:vml'){
    const style=shape.getAttribute('style')||'';
    const updated=style.replace(/height\s*:\s*([\d.]+)pt/i,(_,n)=>'height:'+(Number(n)+22)+'pt');
    need(updated!==style,'tinggi text box VML tanda tangan');shape.setAttribute('style',updated);
   }else{
    const ext=Array.from(shape.getElementsByTagNameNS('http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing','extent'));
    need(ext.length,'wp:extent text box tanda tangan');
    ext.forEach(n=>{const h=Number(n.getAttribute('cy'));need(Number.isFinite(h)&&h>0,'tinggi wp:extent');n.setAttribute('cy',String(h+emu))});
    const aExt=Array.from(shape.getElementsByTagNameNS('http://schemas.openxmlformats.org/drawingml/2006/main','ext')).filter(n=>{let x=n.parentNode;while(x&&x!==shape){if(x.localName==='xfrm')return true;x=x.parentNode}return false});
    need(aExt.length,'a:ext text box tanda tangan');
    aExt.forEach(n=>{const h=Number(n.getAttribute('cy'));need(Number.isFinite(h)&&h>0,'tinggi a:ext');n.setAttribute('cy',String(h+emu))});
   }
  }
  need(seen.size>=2,'DrawingML dan VML fallback text box tanda tangan');
 };

 const field=(l,v)=>{const p=ps.find(q=>txt(q).replace(/\s+/g,'').startsWith(l.replace(/\s+/g,'')+':'));put(p,/:\s*$/,': '+upper(v),l);removeTrailingTab(p)};
 const branch=find(/^BMT NU JATIM Cabang/);put(branch,/Cabang\s*$/,'Cabang '+upper(d.nama_cabang),'nama cabang');removeTrailingTab(branch);
 // Nama cabang di sel kanan kotak "CABANG" (bagian atas) dan pada baris "Di ......" (halaman 1).
 const branchName=upper(d.nama_cabang),branchNameTitle=sentenceCase(d.nama_cabang);
 if(branchName){
  const mkRun=(text,sz,bold)=>{const r=doc.createElementNS(W,'w:r'),rp=doc.createElementNS(W,'w:rPr'),f=doc.createElementNS(W,'w:rFonts');['ascii','eastAsia','hAnsi','cs'].forEach(a=>f.setAttributeNS(W,'w:'+a,'Arial'));rp.appendChild(f);if(bold){rp.appendChild(doc.createElementNS(W,'w:b'));rp.appendChild(doc.createElementNS(W,'w:bCs'))}['w:sz','w:szCs'].forEach(n=>{const e=doc.createElementNS(W,n);e.setAttributeNS(W,'w:val',String(sz));rp.appendChild(e)});r.appendChild(rp);const t=doc.createElementNS(W,'w:t');t.setAttributeNS(X,'xml:space','preserve');t.textContent=text;r.appendChild(t);return r};
  const box=Array.from(body.getElementsByTagNameNS(W,'tbl')).find(t=>{const c=t.getElementsByTagNameNS(W,'tc')[0];return c&&Array.from(c.getElementsByTagNameNS(W,'t')).map(n=>n.textContent).join('').trim()==='CABANG'});
  need(box,'kotak CABANG di bagian atas surat');
  const boxCells=Array.from(box.getElementsByTagNameNS(W,'tc')),boxPara=boxCells[1]&&boxCells[1].getElementsByTagNameNS(W,'p')[0];
  need(boxPara&&!txt(boxPara).trim(),'kolom nama cabang di samping kotak CABANG');
  boxPara.appendChild(mkRun(branchName,Math.max(14,Math.min(28,Math.floor(252/(branchName.length*0.75)))),true));
  const di=ps.find(q=>txt(q).trim()==='Di'&&q.getElementsByTagNameNS(W,'tab').length>=2);
  need(di,'baris "Di ......" pada alamat tujuan');
  const dotCount=3,diSz=Math.max(14,Math.min(21,Math.floor(2*(190-30-dotCount*2*2.9-6)/(branchName.length*0.75))));
  // Hapus tab placeholder lama agar setelah "Di" tampil tepat lima titik di kiri dan kanan nama cabang.
  Array.from(di.getElementsByTagNameNS(W,'tab')).forEach(tab=>tab.parentNode.removeChild(tab));
  di.appendChild(mkRun(' '+'.'.repeat(3),21,false));
  di.appendChild(mkRun(branchNameTitle,diSz,true));
  di.appendChild(mkRun('.'.repeat(3),21,false));
 }
 const marker='NAMACABANG,TGL BULANLATIN TAHUN',dateText=sentenceCase(d.nama_cabang)+', '+sentenceCase(d.tanggal_lengkap);
 const dateMarkers=ps.filter(q=>txt(q).includes(marker));need(dateMarkers.length>=2,'penanda nama cabang dan tanggal');
 dateMarkers.forEach(q=>putBold(q,new RegExp(marker),dateText,'penanda nama cabang dan tanggal'));
 field('No. KTP/SIM/KARTANU',nik);field('No. KTA KSPPS. BMT NU JATIM',d.no);if(d.tampilkan_no_rekening===false){const rekeningLine=ps.find(q=>txt(q).replace(/\\s+/g,'').startsWith('No.Rekening:'));if(rekeningLine?.parentNode)rekeningLine.parentNode.removeChild(rekeningLine)}else{field('No. Rekening',d.rekening)}field('Nama',nama);field('Alamat',alamat);field('NO. HP./Telp',d.hp);field('Pekerjaan',d.pekerjaan);field('Bidang Usaha',d.bidangusaha);
 let p=find(/^Mengajukan Permohonan Pembiayaan dengan Akad/);need(p,'kalimat akad');
 // Pastikan kapitalisasi mata uang tepat: Rp (bukan rp atau RP).
 need(at(p,/sebesar\s*rp\s*\.{3,}/i,'sebesar Rp ..... '+String(d.plafond||'').trim()+' ..... '),'nominal pembiayaan');
 boldText(p,'Rp');boldText(p,String(d.plafond||'').trim());
 // Cari baris terbilang berdasarkan konteks "selama ... bulan", bukan posisi awal paragraf.
 // Tetap cocok bila Word memecah teks ke beberapa run atau memakai titik elipsis.
 const amount=find(/selama\s+[.…]{4,}\s*bulan/i)||find(/\([.…]{5,}\)\s*selama/i);
 putCentered(amount,/(?<=\()[.…\s]{5,}(?=\)\s*selama)/i,d.terbilang,'terbilang');
 const durationStart=Math.max(0,txt(amount).toLowerCase().indexOf('selama')+'selama'.length);
 putCentered(amount, /\.{4,}(?=\s+bulan)/,d.tenor,'jangka waktu',3,durationStart);
 need(at(amount,/bulan\.?\s+yang/i,'bulan. Yang '),'titik dan kapitalisasi setelah jangka waktu');
 const purpose=find(/^\s*[.…]{20,}\s*$/);need(purpose,'tujuan penggunaan');
 // Teks tujuan pada template dapat berubah kapitalisasi atau pilihan katanya; cukup kenali frasa pengantar yang stabil.
 const purposeIntro=find(/yang akan digunakan untuk/i)||find(/akan digunakan untuk/i);need(purposeIntro,'kalimat tujuan penggunaan');

 // Baris tujuan tetap satu baris: titik kiri dan kanan seimbang.
 // Jika uraian panjang, ukuran huruf diperkecil secara proporsional agar muat.
 const purposeValue=sentenceCase(d.tujuan);
 if(purposeValue){
  const purposeMatch=/[.…]{20,}/.exec(txt(purpose));need(purposeMatch,'titik placeholder tujuan pembiayaan');
  const originalLength=purposeMatch[0].length;
  const totalLength=Math.max(Math.ceil(originalLength/2),purposeValue.length+8);
  const remaining=totalLength-purposeValue.length;
  const left=Math.floor(remaining/2),right=remaining-left;
  need(atExact(purpose,/[.…]{20,}/,'.'.repeat(left)+purposeValue+'.'.repeat(right)),'isi tujuan penggunaan');
  boldText(purpose,purposeValue);
  // Pusatkan seluruh baris tujuan, bukan hanya teks isian di antara titik.
  let purposePPr=purpose.getElementsByTagNameNS(W,'pPr')[0];
  if(!purposePPr){purposePPr=doc.createElementNS(W,'w:pPr');purpose.insertBefore(purposePPr,purpose.firstChild)}
  let purposeJc=purposePPr.getElementsByTagNameNS(W,'jc')[0];
  if(!purposeJc){purposeJc=doc.createElementNS(W,'w:jc');purposePPr.appendChild(purposeJc)}
  purposeJc.setAttributeNS(W,'w:val','center');
  if(totalLength>originalLength){
   const ratio=originalLength/totalLength;
   for(const t of ts(purpose)){
    if(!t.textContent.includes(purposeValue))continue;
    const run=t.parentNode;
    let rPr=run.getElementsByTagNameNS(W,'rPr')[0];
    if(!rPr){rPr=doc.createElementNS(W,'w:rPr');run.insertBefore(rPr,run.firstChild)}
    let size=rPr.getElementsByTagNameNS(W,'sz')[0];
    if(!size){size=doc.createElementNS(W,'w:sz');rPr.appendChild(size)}
    const raw=size.getAttributeNS(W,'val')||size.getAttribute('w:val');
    const current=Number(raw||22);
    const fitted=Math.max(8,Math.floor((Number.isFinite(current)&&current>0?current:22)*ratio));
    size.setAttributeNS(W,'w:val',String(fitted));
    let sizeCs=rPr.getElementsByTagNameNS(W,'szCs')[0];
    if(!sizeCs){sizeCs=doc.createElementNS(W,'w:szCs');rPr.appendChild(sizeCs)}
    sizeCs.setAttributeNS(W,'w:val',String(fitted));
   }
  }
 }

 // Gabungkan tiga bagian kalimat menjadi satu paragraf Word tanpa Enter.
 // Run dan format asli dipertahankan.
 const appendParagraphContent=(target,source)=>{
  // Jika sumber sudah merupakan paragraf utama, jangan menyalin atau menghapusnya.
  // Template dapat menyimpan seluruh kalimat akad, tenor, dan tujuan dalam satu paragraf.
  if(!target||!source||target===source)return;
  const targetText=txt(target),sourceText=txt(source);
  if(targetText.trim()&&sourceText.trim()&&!/\s$/.test(targetText)&&!/^\s/.test(sourceText)){
   const run=doc.createElementNS(W,'w:r'),t=doc.createElementNS(W,'w:t');
   t.setAttributeNS(X,'xml:space','preserve');t.textContent=' ';run.appendChild(t);target.appendChild(run);
  }
  for(const node of Array.from(source.childNodes)){
   if(node.nodeType===1&&node.namespaceURI===W&&node.localName==='pPr')continue;
   target.appendChild(node.cloneNode(true));
  }
  if(source.parentNode)source.parentNode.removeChild(source);
 };
 appendParagraphContent(p,amount);
 appendParagraphContent(p,purposeIntro);
 // Baris pertama sedikit menjorok; baris lanjutan kembali ke batas kiri.
 let mainPPr=p.getElementsByTagNameNS(W,'pPr')[0];
 if(!mainPPr){mainPPr=doc.createElementNS(W,'w:pPr');p.insertBefore(mainPPr,p.firstChild)}
 let indent=mainPPr.getElementsByTagNameNS(W,'ind')[0];
 if(!indent){indent=doc.createElementNS(W,'w:ind');mainPPr.appendChild(indent)}
 indent.setAttributeNS(W,'w:firstLine','360');
 indent.removeAttributeNS(W,'hanging');indent.removeAttribute('w:hanging');
 const pay=find(/^1\.\s*\s*Sistem Pembayaran/);need(pay,'sistem pembayaran');let boxes=Array.from(txt(pay).matchAll(/☐/g),m=>m.index);need(boxes.length>=2,'kotak pembayaran');atIndex(pay,boxes[1],1,d.pembayaran==='cash'?'☑':'☐');atIndex(pay,boxes[0],1,d.pembayaran==='angsuran'?'☑':'☐');
 const guaranteeLines=[
  {re:/^☐\s*Tanah\s*\/\s*Bangunan/,selected:d.jenisjaminan==='tanah',name:'☐  Tanah / Bangunan',first:'Jenis',firstValue:d.jaminan_jenis,second:'Luas',secondValue:d.jaminan_luas,kind:'wide'},
  {re:/^☐\s*Kendaraan Bermotor/,selected:d.jenisjaminan==='kendaraan',name:'☐  Kendaraan Bermotor',first:'Jenis',firstValue:d.kendaraan_jenis,second:'Tahun',secondValue:d.kendaraan_tahun,kind:'wide'},
  {re:/^\s*Merk\s*:/,selected:false,name:'Merk',firstValue:d.kendaraan_merk,kind:'merk'},
  {re:/^☐\s*Surat Keputusan/,selected:d.jenisjaminan==='sk',name:'☐  Surat Keputusan',first:'Tentang',firstValue:d.jaminan_sk,kind:'simple'},
  {re:/^☐\s*Harta Tetap/,selected:d.jenisjaminan==='hartatetap',name:'☐  Harta Tetap',first:'Berupa',firstValue:d.jaminan_harta,kind:'simple'}
 ];
 for(const item of guaranteeLines){
  const line=find(item.re);need(line,'bagian jaminan '+item.name);
  const checked=item.selected?'☑':'☐';
  if(item.kind==='wide')rebuildGuaranteeLine(line,[
   {text:checked+item.name.slice(1)},{type:'tab'},{text:': '+item.first},{type:'tab'},{text:': '},{text:upper(item.firstValue),bold:true},{type:'tab'},{text:item.second+' : '},{text:upper(item.secondValue),bold:true},{type:'tab'}
  ],[[3104,'left'],[4250,'left'],[6500,'left','dot'],[9319,'right','dot']]);
  else if(item.kind==='simple')rebuildGuaranteeLine(line,[
   {text:checked+item.name.slice(1)},{type:'tab'},{text:': '+item.first},{type:'tab'},{text:': '},{text:upper(item.firstValue),bold:true},{type:'tab'}
  ],[[3104,'left'],[4250,'left'],[9319,'right','dot']]);
  else rebuildGuaranteeLine(line,[
   {type:'tab'},{text:'Merk'},{type:'tab'},{text:': '},{text:upper(item.firstValue),bold:true},{type:'tab'}
  ],[[3240,'left'],[4250,'left'],[9319,'right','dot']]);
 }
 const payment=find(/^1\.\s*\s*Sistem Pembayaran/);need(payment&&at(payment,/Cash\s*Temp/i,'Cash Tempo'),'label Cash Tempo');
 raiseApplicantSignatureBox();
 const signatures=ps.filter(q=>/^\([\u002E\u2026]{5,}\)$/.test(txt(q).replace(/\s+/g,'')));
 need(signatures.length,'nama pemohon pada tanda tangan');
 const signName=upper(nama);
 if(signName)signatures.forEach(q=>{need(at(q,/[\u002E\u2026]{5,}/,signName),'isi titik nama pemohon pada tanda tangan');boldText(q,signName)});

 // Isi nama pengelola pada kolom Petugas dan nama anggota pada kolom Mitra.
 const tables=Array.from(body.getElementsByTagNameNS(W,'tbl'));
 const mitraTable=tables.find(t=>Array.from(t.getElementsByTagNameNS(W,'t')).some(n=>n.textContent.trim()==='Mitra,'));
 need(mitraTable,'tabel tanda tangan Mitra halaman kedua');
 const petugasCell=Array.from(mitraTable.getElementsByTagNameNS(W,'tc')).find(tc=>Array.from(tc.getElementsByTagNameNS(W,'t')).some(n=>n.textContent.trim()==='Petugas,'));
 need(petugasCell,'kolom Petugas halaman kedua');
 const petugasSign=Array.from(petugasCell.getElementsByTagNameNS(W,'p')).find(q=>/^\s*\.{5,}\s*$/.test(txt(q).trim()));
 putBold(petugasSign,/\.{5,}/,upper(d.pengelola_nama),'nama pengelola pada tanda tangan Petugas');
 const mitraCell=Array.from(mitraTable.getElementsByTagNameNS(W,'tc')).find(tc=>Array.from(tc.getElementsByTagNameNS(W,'t')).some(n=>n.textContent.trim()==='Mitra,'));
 need(mitraCell,'kolom Mitra halaman kedua');
 const mitraSign=Array.from(mitraCell.getElementsByTagNameNS(W,'p')).find(q=>/^\s*\.{5,}\s*$/.test(txt(q).trim()));
 putBold(mitraSign,/\.{5,}/,upper(nama),'nama pada tanda tangan Mitra');
 const inserted=ts(mitraSign).find(t=>t.textContent.includes(upper(nama)));
 if(inserted){const run=inserted.parentNode;let rp=run.getElementsByTagNameNS(W,'rPr')[0];if(!rp){rp=doc.createElementNS(W,'w:rPr');run.insertBefore(rp,run.firstChild)}if(!rp.getElementsByTagNameNS(W,'b').length)rp.appendChild(doc.createElementNS(W,'w:b'));}
}
export {fillFixed,fillPermohonanFixed};
