import { createClient } from "npm:@supabase/supabase-js@2";
const URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const APP_URL = "https://bmt-nu-jawa-timur.vercel.app/";
const admin = createClient(URL, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });
const authClient = createClient(URL, ANON, { auth: { persistSession: false, autoRefreshToken: false } });
const cors = {"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"GET, POST, OPTIONS","Content-Type":"application/json"};
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), {status,headers:cors});
const syntheticEmail = (kode: string) => `cabang-${kode}@branch.bmt-nu-jatim.org`;
const PIN_PEPPER = Deno.env.get("PIN_PEPPER") || "";
async function hmacPin(kode: string, pin: string) {
  if (!PIN_PEPPER) throw new Error("Secret PIN_PEPPER belum diatur.");
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(PIN_PEPPER), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(kode + pin));
  return Array.from(new Uint8Array(signature), b => b.toString(16).padStart(2, "0")).join("");
}
const html = `<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#0b5138"><title>Portal Cabang | BMT NU Jawa Timur</title><style>
*{box-sizing:border-box}body{margin:0;background:linear-gradient(145deg,#e8f3ed,#f7f9f7);font-family:Inter,system-ui,Arial,sans-serif;color:#17372b;min-height:100vh}.wrap{max-width:960px;margin:auto;padding:32px 18px}.brand{display:flex;align-items:center;gap:12px;margin:4px 0 28px}.mark{width:48px;height:48px;border-radius:15px;background:#0b5138;color:white;display:grid;place-items:center;font-weight:900}.brand small{display:block;color:#688075}.grid{display:grid;grid-template-columns:1.1fr .9fr;gap:18px}.card{background:white;border:1px solid #e1eae4;border-radius:20px;padding:24px;box-shadow:0 12px 35px #174c3010}.eyebrow{font-size:11px;letter-spacing:1.6px;font-weight:800;color:#73887d}.title{font-size:27px;margin:8px 0}.muted{color:#718178;line-height:1.6;font-size:14px}.tabs{display:flex;gap:8px;margin:20px 0}.tab{background:#edf4ef;color:#315b47;padding:10px 14px;border-radius:10px;border:0;font-weight:700}.tab.active{background:#0b5138;color:white}label{display:block;font-size:13px;font-weight:700;margin:14px 0 7px}input{width:100%;padding:13px;border:1px solid #dbe6de;border-radius:10px;font-size:15px;outline-color:#0b8c5a}button.primary{width:100%;padding:13px;background:#0b5138;color:white;border:0;border-radius:11px;font-weight:800;font-size:14px;margin-top:18px;cursor:pointer}button:disabled{opacity:.55}.branch{display:flex;align-items:center;justify-content:space-between;border:1px solid #e6eee8;border-radius:12px;padding:12px 14px;margin-top:9px;cursor:pointer}.branch:hover{border-color:#70a78b;background:#f8fbf8}.branch b{font-size:14px}.branch small{color:#77877d}.branch button{border:0;background:#eaf3ed;color:#0b5138;border-radius:8px;padding:8px 10px;font-weight:700}.msg{font-size:13px;margin-top:12px;color:#a23b31;min-height:18px}.hide{display:none}.foot{font-size:12px;color:#809087;margin-top:20px;text-align:center}@media(max-width:700px){.grid{grid-template-columns:1fr}.wrap{padding:20px 14px}.card{padding:20px}.title{font-size:23px}}
</style></head><body><main class="wrap"><div class="brand"><div class="mark">NU</div><div><b>BMT NU JAWA TIMUR</b><small>Portal akses cabang · Generator dokumen</small></div></div><div class="grid"><section class="card"><div class="eyebrow">AKSES CABANG</div><h1 class="title">Selamat datang</h1><p class="muted">Pilih cabang atau masukkan username cabang dan PIN untuk masuk ke dashboard.</p><div id="branches"></div><div class="tabs"><button class="tab active" id="tabLogin" onclick="show('login')">Login cabang</button><button class="tab" id="tabRegister" onclick="show('register')">Daftarkan cabang</button></div><div id="login"><label>Username / Nama Cabang</label><input id="loginName" placeholder="Contoh: Sukosari" autocomplete="username"><label>PIN</label><input id="loginPin" type="password" inputmode="numeric" placeholder="Masukkan PIN" autocomplete="current-password"><button class="primary" onclick="login()">Masuk ke Dashboard</button></div><div id="register" class="hide"><label>Nama Cabang</label><input id="regName" placeholder="Contoh: Sukosari"><label>Kode Cabang</label><input id="regCode" inputmode="numeric" placeholder="Contoh: 33"><label>PIN (6–12 digit)</label><input id="regPin" type="password" inputmode="numeric" placeholder="Buat PIN"><label>Ulangi PIN</label><input id="regPin2" type="password" inputmode="numeric" placeholder="Ulangi PIN"><button class="primary" onclick="registerBranch()">Daftarkan Cabang</button><p class="muted">Jika cabang sudah terdaftar, gunakan nama dan kode cabang yang sama untuk membuat akun pertamanya.</p></div><div class="msg" id="message"></div></section></div><div class="foot">Akses cabang terpisah · Data setiap cabang dilindungi oleh pembatasan akses database.</div></main><script>
const API='https://vfmblvkfentvokqlnhgh.supabase.co/functions/v1/branch-access';const APP="https://bmt-nu-jawa-timur.vercel.app/";
function show(which){document.getElementById('login').classList.toggle('hide',which!=='login');document.getElementById('register').classList.toggle('hide',which!=='register');document.getElementById('tabLogin').classList.toggle('active',which==='login');document.getElementById('tabRegister').classList.toggle('active',which==='register');msg('')}
function msg(t){document.getElementById('message').textContent=t}
async function call(data){const r=await fetch(API,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});const j=await r.json();if(!r.ok)throw new Error(j.error||'Permintaan gagal');return j}
async function loadBranches(){try{const j=await call({action:'list'});const el=document.getElementById('branches');if(!j.branches.length){el.innerHTML='<p class="muted">Belum ada akun cabang aktif. Daftarkan cabang untuk memulai.</p>';return}el.innerHTML='<div class="eyebrow" style="margin-top:18px">DAFTAR CABANG TERSEDIA</div>'+j.branches.map(b=>'<div class="branch" onclick="pick(\''+esc(b.nama)+'\')"><div><b>'+esc(b.nama)+'</b><br><small>Kode '+esc(b.kode)+'</small></div><button type="button">Pilih</button></div>').join('')}catch(e){msg(e.message)}}
function esc(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function pick(n){show('login');document.getElementById('loginName').value=n;document.getElementById('loginPin').focus()}
async function login(){try{msg('Memeriksa akun...');const j=await call({action:'login',nama:document.getElementById('loginName').value,pin:document.getElementById('loginPin').value});location.href=APP+'#access_token='+encodeURIComponent(j.session.access_token)+'&refresh_token='+encodeURIComponent(j.session.refresh_token)+'&token_type=bearer'}catch(e){msg(e.message)}}
async function registerBranch(){try{const nama=document.getElementById('regName').value,kode=document.getElementById('regCode').value,pin=document.getElementById('regPin').value;if(pin!==document.getElementById('regPin2').value)throw new Error('Ulangi PIN harus sama.');msg('Mendaftarkan cabang...');const j=await call({action:'register',nama,kode,pin});show('login');document.getElementById('loginName').value=nama;msg(j.message);loadBranches()}catch(e){msg(e.message)}}
loadBranches();
</script></body></html>`;
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", {headers:cors});
  if (req.method === "GET") { const pageHeaders = new Headers(); pageHeaders.set("Content-Type", "text/html; charset=utf-8"); pageHeaders.set("Cache-Control", "no-store"); return new Response(html, { status: 200, headers: pageHeaders }); }
  if (req.method !== "POST") return reply({error:"Method tidak diizinkan."},405);
  try {
    const body=await req.json(); const action=String(body.action||"");
    const platformAuth = async () => {
      const token=(req.headers.get("Authorization")||"").replace(/^Bearer\s+/i,"").trim();
      if(!token)throw Object.assign(new Error("Sesi login tidak ditemukan."),{status:401});
      const {data,error}=await authClient.auth.getUser(token);
      if(error||!data.user)throw Object.assign(new Error("Sesi login tidak valid."),{status:401});
      const {data:account,error:accountError}=await admin.rpc("platform_account_by_user",{p_user_id:data.user.id});
      if(accountError)throw accountError;
      if(!account||!account.is_active)throw Object.assign(new Error("Akses platform tidak aktif."),{status:403});
      return {user:data.user,account};
    };
    if(action==="platform_bootstrap_super_admin"){
      const username=String(body.username||"").trim().toLowerCase();
      const displayName=String(body.display_name||username).trim();
      const pin=String(body.pin||"");
      if(!/^[a-z0-9._-]{3,64}$/.test(username)||displayName.length<2||displayName.length>80||!/^[0-9]{6,12}$/.test(pin))
        return reply({error:"Username, nama, atau PIN tidak memenuhi ketentuan."},400);
      const {data:allowed,error:guardError}=await admin.rpc("platform_check_bootstrap_pin",{p_username:username,p_pin:pin});
      if(guardError)throw guardError;
      if(allowed!==true)return reply({error:"Aktivasi pertama tidak valid, sudah ditutup, atau sementara dikunci."},403);
      const email="platform-"+username+"@platform.bmt-nu-jatim.org";
      const password=await hmacPin(username,pin);
      const {data:created,error:createError}=await admin.auth.admin.createUser({email,password,email_confirm:true,app_metadata:{account_type:"platform"},user_metadata:{display_name:displayName}});
      if(createError||!created.user)return reply({error:createError?.message||"Gagal membuat akun Super Admin."},409);
      const {error:recordError}=await admin.rpc("platform_bootstrap_super_admin_record",{p_user_id:created.user.id,p_username:username,p_display_name:displayName,p_pin:pin});
      if(recordError){
        await admin.auth.admin.deleteUser(created.user.id);
        if(recordError.message?.includes("sudah dibuat"))return reply({error:"Akun platform sudah pernah dibuat. Aktivasi pertama telah ditutup."},409);
        throw recordError;
      }
      return reply({success:true,message:"Akun Super Admin pertama berhasil dibuat. Silakan login melalui halaman login yang sama."},201);
    }
    if(action==="platform_branch_data"){
      const {user,account}=await platformAuth();
      const {data:ctx,error:ctxError}=await admin.rpc("platform_context_for_user",{p_user_id:user.id});
      if(ctxError)throw ctxError;
      const branchId=String(body.branch_id||"");
      const branch=(ctx?.branches||[]).find((x:any)=>x.id===branchId);
      if(!branch)return reply({error:"Cabang tidak termasuk dalam penugasan akun ini."},403);
      const isSuper=account.role==="super_admin";
      const permissions=ctx?.permissions||{};
      if(!isSuper&&!permissions.view_reports&&!permissions.manage_whatsapp&&!permissions.manage_branch_settings)
        return reply({error:"Akun ini tidak memiliki izin melihat data cabang."},403);
      const count=async(table:string)=>{const {count,error}=await admin.from(table).select("id",{count:"exact",head:true}).eq("cabang_id",branchId);if(error)throw error;return count||0};
      const [personal,lasisma,mgb,kolektibilitas,whatsapp,promises,config,templates,notification]=await Promise.all([
        count("pembiayaan_personal"),count("pembiayaan_lasisma"),count("pembiayaan_mgb"),count("kolektibilitas_anggota"),
        count("pengingat_excel_riwayat"),count("pengingat_excel_janji_bayar"),count("pengingat_excel_konfigurasi"),count("pengingat_template_pesan"),
        admin.from("cabang_notifikasi").select("cabang_id").eq("cabang_id",branchId).maybeSingle()
      ]);
      const members:any[]=[];
      if(isSuper||permissions.view_reports){
        const memberQueries=await Promise.all([
          admin.from("pembiayaan_personal").select("id,no_rekening,nama,alamat,nomor_hp,tanggal_jatuh_tempo,jumlah_tunggakan").eq("cabang_id",branchId).order("nama").limit(100),
          admin.from("pembiayaan_lasisma").select("id,no_rekening,nama,alamat,nomor_hp,tanggal_jatuh_tempo,jumlah_tunggakan").eq("cabang_id",branchId).order("nama").limit(100),
          admin.from("pembiayaan_mgb").select("id,no_rekening,nama,alamat,nomor_hp,tanggal_jatuh_tempo,jumlah_tunggakan").eq("cabang_id",branchId).order("nama").limit(100),
          admin.from("kolektibilitas_anggota").select("id,no_rekening,nama,kolektibilitas,aktif,data").eq("cabang_id",branchId).order("nama").limit(100)
        ]);
        const groups=["Personal","LASISMA","MGB","Kolektibilitas"];
        memberQueries.forEach((result,index)=>{
          if(result.error)throw result.error;
          (result.data||[]).forEach((raw:any)=>{
            const x=index===3?{
              ...raw,
              alamat:raw.data?.alamat??null,
              nomor_hp:raw.data?.nomor_hp??null,
              tanggal_jatuh_tempo:raw.data?.tanggal_jatuh_tempo??null,
              jumlah_tunggakan:raw.data?.jumlah_tunggakan??null
            }:raw;
            members.push({...x,kelompok:groups[index],total_pembayaran:0,jumlah_transaksi:0,janji_bayar_terakhir:null});
          });
        });
      }
      const [waResult,janjiResult,promiseHistoryResult,paymentResult]=await Promise.all([
        (isSuper||permissions.view_reports||permissions.manage_whatsapp)
          ?admin.from("pengingat_excel_riwayat").select("nama,nomor_hp,jenis,produk,status,detail,failed_reason,created_at").eq("cabang_id",branchId).order("created_at",{ascending:false}).limit(20)
          :Promise.resolve({data:[],error:null}),
        (isSuper||permissions.view_reports)
          ?admin.from("pengingat_excel_janji_bayar").select("nama,nomor_hp,tanggal_janji,status,catatan").eq("cabang_id",branchId).order("created_at",{ascending:false}).limit(20)
          :Promise.resolve({data:[],error:null}),
        (isSuper||permissions.view_reports)
          ?admin.from("pengingat_excel_janji_bayar").select("anggota_personal_id,anggota_lasisma_id,anggota_mgb_id,anggota_kolektibilitas_id,tanggal_janji,status,data_snapshot").eq("cabang_id",branchId).order("tanggal_janji",{ascending:false}).limit(2000)
          :Promise.resolve({data:[],error:null}),
        (isSuper||permissions.view_reports)
          ?admin.from("pengingat_excel_pembayaran").select("anggota_personal_id,anggota_lasisma_id,anggota_mgb_id,anggota_kolektibilitas_id,nominal,status").eq("cabang_id",branchId).limit(5000)
          :Promise.resolve({data:[],error:null})
      ]);
      if(waResult.error)throw waResult.error;
      if(janjiResult.error)throw janjiResult.error;
      if(promiseHistoryResult.error)throw promiseHistoryResult.error;
      if(paymentResult.error)throw paymentResult.error;
      const wa:any[]=waResult.data||[];
      const janji:any[]=janjiResult.data||[];
      const promiseIds=new Set<string>();
      const latestPromise=new Map<string,string>();
      const promiseAccountKeys=new Set<string>();
      const latestPromiseByAccount=new Map<string,string>();
      const paymentTotals=new Map<string,{total:number,count:number}>();
      const fkByGroup:any={Personal:"anggota_personal_id",LASISMA:"anggota_lasisma_id",MGB:"anggota_mgb_id",Kolektibilitas:"anggota_kolektibilitas_id"};
      (promiseHistoryResult.data||[]).forEach((x:any)=>{
        for(const group of Object.keys(fkByGroup)){
          const id=x[fkByGroup[group]];
          if(id){
            const key=group+"|"+String(id);
            if(x.status==="aktif")promiseIds.add(key);
            const current=latestPromise.get(key);
            if(!current||String(x.tanggal_janji||"")>current)latestPromise.set(key,String(x.tanggal_janji||""));
          }
        }
        const snap=x.data_snapshot||{};
        const product=String(snap._produk||snap.produk||"").toLowerCase();
        const group=product.includes("kolekt")?"Kolektibilitas":product.includes("lasisma")?"LASISMA":product.includes("mgb")?"MGB":product.includes("personal")?"Personal":null;
        const rekening=String(snap.no_rekening||snap.nomor_rekening||"").trim();
        if(group&&rekening){
          const accountKey=group+"|"+rekening;
          if(x.status==="aktif")promiseAccountKeys.add(accountKey);
          const current=latestPromiseByAccount.get(accountKey);
          if(!current||String(x.tanggal_janji||"")>current)latestPromiseByAccount.set(accountKey,String(x.tanggal_janji||""));
        }
      });
      (paymentResult.data||[]).forEach((x:any)=>{
        for(const group of Object.keys(fkByGroup)){
          const id=x[fkByGroup[group]];if(!id)continue;
          const key=group+"|"+String(id);
          const current=paymentTotals.get(key)||{total:0,count:0};
          current.total+=Number(x.nominal)||0;current.count+=1;paymentTotals.set(key,current);
        }
      });
      members.forEach((x:any)=>{
        const key=String(x.kelompok||"")+"|"+String(x.id||"");
        const accountKey=String(x.kelompok||"")+"|"+String(x.no_rekening||"").trim();
        const paid=paymentTotals.get(key)||{total:0,count:0};
        x.sudah_janji_bayar=promiseIds.has(key)||promiseAccountKeys.has(accountKey);
        x.janji_bayar_terakhir=latestPromise.get(key)||latestPromiseByAccount.get(accountKey)||null;
        x.total_pembayaran=paid.total;
        x.jumlah_transaksi=paid.count;
      });
      const rekeningNumbers=[...new Set(members.map((x:any)=>String(x.no_rekening||"").trim()).filter(Boolean))];
      let paidRows:any[]=[];
      if(rekeningNumbers.length){
        const {data,error}=await admin.from("pengingat_excel_pembayaran").select("produk,no_rekening").eq("cabang_id",branchId).eq("status","sudah_bayar").in("no_rekening",rekeningNumbers);
        if(error)throw error;
        paidRows=data||[];
      }
      const paidSet=new Set(paidRows.map((x:any)=>String(x.produk||"").toLowerCase()+"|"+String(x.no_rekening||"").trim()));
      members.forEach((x:any)=>{const group=String(x.kelompok||"").toLowerCase();const product=group==="personal"?"personal":group==="lasisma"?"lasisma":group==="mgb"?"mgb":"kolektibilitas";x.sudah_bayar=paidSet.has(product+"|"+String(x.no_rekening||"").trim())});
      return reply({branch:{id:branch.id,nama:branch.nama,kode:branch.kode},counts:{personal,lasisma,mgb,kolektibilitas,whatsapp,promises,config,templates},notification:!!notification.data,members,whatsapp:wa,promises:janji});
    }
    if(action==="platform_context"){
      const {user}=await platformAuth();
      const {data,error}=await admin.rpc("platform_context_for_user",{p_user_id:user.id});
      if(error)throw error;
      const ctx=data||{};
      const branchIds=(ctx.branches||[]).map((b:any)=>String(b.id));
      if(branchIds.length){
        const {data:settings,error:settingsError}=await admin.from("cabang").select("id,tampilkan_no_rekening").in("id",branchIds);
        if(settingsError)throw settingsError;
        const byId=new Map((settings||[]).map((b:any)=>[String(b.id),b.tampilkan_no_rekening]));
        ctx.branches=(ctx.branches||[]).map((b:any)=>({...b,tampilkan_no_rekening:byId.get(String(b.id))!==false}));
      }
      return reply(ctx);
    }
    if(action==="platform_admin_details"){
      const {account}=await platformAuth();
      if(account.role!=="super_admin")return reply({error:"Hanya Super Admin yang dapat melihat rincian Admin."},403);
      const {data,error}=await admin.rpc("platform_admin_details",{p_admin_user_id:String(body.admin_user_id||"")});
      if(error)throw error;
      return reply(data||{});
    }
    if(action==="platform_update_branch_rekening"){
      const {user,account}=await platformAuth();
      const {data:ctx,error:ctxError}=await admin.rpc("platform_context_for_user",{p_user_id:user.id});
      if(ctxError)throw ctxError;
      const branchId=String(body.branch_id||"");
      const assigned=(ctx?.branches||[]).some((b:any)=>String(b.id)===branchId);
      const permissions=ctx?.permissions||{};
      if(!assigned)return reply({error:"Cabang tidak termasuk dalam penugasan akun ini."},403);
      if(account.role!=="super_admin"&&!permissions.manage_branch_settings)return reply({error:"Akun ini tidak memiliki izin mengubah pengaturan cabang."},403);
      if(typeof body.enabled!=="boolean")return reply({error:"Status No. Rekening tidak valid."},400);
      const {data,error}=await admin.from("cabang").update({tampilkan_no_rekening:body.enabled}).eq("id",branchId).select("id,tampilkan_no_rekening").single();
      if(error)throw error;
      return reply({success:true,enabled:data.tampilkan_no_rekening,message:"Pengaturan No. Rekening cabang berhasil disimpan secara permanen."});
    }
    if(action==="platform_update_branch"){
      const {user}=await platformAuth();
      const {data,error}=await admin.rpc("platform_update_branch_profile",{p_actor_id:user.id,p_branch_id:String(body.branch_id||""),p_nama:String(body.nama||""),p_pengelola_nama:String(body.pengelola_nama||""),p_pengelola_nip:String(body.pengelola_nip||"")});
      if(error)throw error;
      return reply({success:true,branch:data});
    }
    if(action==="platform_delete_branch"){
      const {user}=await platformAuth();
      const {data,error}=await admin.rpc("platform_delete_branch",{p_actor_id:user.id,p_branch_id:String(body.branch_id||""),p_confirm_name:String(body.confirm_name||"")});
      if(error)throw error;
      const authId=data?.auth_user_id;
      if(authId){
        const {error:authDeleteError}=await admin.auth.admin.deleteUser(authId);
        const {error:markError}=await admin.rpc("platform_mark_auth_cleanup",{p_auth_user_id:authId,p_success:!authDeleteError,p_error:authDeleteError?.message||null});
        if(markError)console.error("Audit status cleanup gagal:",markError.message);
        if(authDeleteError)return reply({success:false,branch_deleted:true,auth_cleanup_pending:true,message:"Data cabang sudah terhapus, tetapi pembersihan akun login belum selesai. Perlu percobaan ulang oleh pengelola."},207);
      }
      return reply({success:true,branch_deleted:true,message:"Cabang dan data turunannya berhasil dihapus."});
    }
    if(action==="platform_create_admin"){
      const {user,account}=await platformAuth();
      if(account.role!=="super_admin")return reply({error:"Hanya Super Admin yang dapat membuat Admin."},403);
      const username=String(body.username||"").trim().toLowerCase();
      const displayName=String(body.display_name||"").trim();
      const pin=String(body.pin||"");
      const branchIds=Array.isArray(body.branch_ids)?[...new Set(body.branch_ids.map(String))]:[];
      if(!branchIds.length)return reply({error:"Pilih minimal satu cabang untuk Admin."},400);
      if(!/^[a-z0-9._-]{3,64}$/.test(username)||displayName.length<2||displayName.length>80||!/^[0-9]{6,12}$/.test(pin))return reply({error:"Username, nama, atau PIN tidak memenuhi ketentuan."},400);
      const email="platform-"+username+"@platform.bmt-nu-jatim.org";
      const password=await hmacPin(username,pin);
      const {data:created,error:createError}=await admin.auth.admin.createUser({email,password,email_confirm:true,app_metadata:{account_type:"platform"},user_metadata:{display_name:displayName}});
      if(createError||!created.user)return reply({error:createError?.message||"Gagal membuat akun."},409);
      const {error:recordError}=await admin.rpc("platform_create_admin_record",{p_user_id:created.user.id,p_username:username,p_display_name:displayName,p_created_by:user.id,p_branch_ids:branchIds});
      if(recordError){await admin.auth.admin.deleteUser(created.user.id);if(recordError.message?.includes("Username sudah digunakan"))return reply({error:"Username sudah digunakan."},409);throw recordError;}
      return reply({success:true,message:"Akun Admin berhasil dibuat."},201);
    }
    if(action==="platform_update_admin"){
      const {user,account}=await platformAuth();
      if(account.role!=="super_admin")return reply({error:"Hanya Super Admin yang dapat mengubah Admin."},403);
      const {error}=await admin.rpc("platform_update_admin_access",{p_actor_id:user.id,p_admin_user_id:String(body.admin_user_id||""),p_branch_ids:Array.isArray(body.branch_ids)?[...new Set(body.branch_ids.map(String))]:[],p_permissions:body.permissions||{}});
      if(error)throw error;
      return reply({success:true,message:"Penugasan cabang dan izin Admin berhasil diperbarui."});
    }
    if(action==="update_credentials"){
      const authorization=req.headers.get("Authorization")||"";
      const token=authorization.replace(/^Bearer\s+/i,"").trim();
      if(!token)return reply({error:"Sesi login tidak ditemukan. Silakan login kembali."},401);
      const {data:authData,error:authError}=await authClient.auth.getUser(token);
      if(authError||!authData.user)return reply({error:"Sesi login tidak valid. Silakan login kembali."},401);
      const account=authData.user;
      if(account.app_metadata?.account_type!=="cabang"||!account.app_metadata?.cabang_id)return reply({error:"Akun ini bukan akun cabang yang valid."},403);
      const {data:branch,error:branchError}=await admin.from("cabang").select("id,kode,nama,aktif,auth_user_id").eq("id",account.app_metadata.cabang_id).eq("auth_user_id",account.id).maybeSingle();
      if(branchError)throw branchError;
      if(!branch||!branch.aktif)return reply({error:"Akun cabang tidak ditemukan atau tidak aktif."},403);
      const oldPin=String(body.old_pin||"");
      if(!/^\d{6,12}$/.test(oldPin))return reply({error:"Masukkan PIN lama yang benar (6–12 digit)."},400);
      const nama=String(body.nama||"").trim().replace(/\s+/g," ");
      const pin=String(body.pin||"");
      if(!PIN_PEPPER)return reply({error:"Konfigurasi keamanan belum lengkap. Hubungi pengelola."},503);
      const verifyClient=createClient(URL,ANON,{auth:{persistSession:false,autoRefreshToken:false}});
      const hashedOldPin=await hmacPin(branch.kode,oldPin);
      let {error:oldPinError}=await verifyClient.auth.signInWithPassword({email:syntheticEmail(branch.kode),password:hashedOldPin});
      let migrateLegacyPin=false;
      if(oldPinError){
        const legacyAttempt=await verifyClient.auth.signInWithPassword({email:syntheticEmail(branch.kode),password:oldPin});
        if(legacyAttempt.error)return reply({error:"PIN lama salah. Perubahan tidak disimpan."},401);
        migrateLegacyPin=true;
      }
      if(nama.length<3||nama.length>80)return reply({error:"Nama cabang harus 3–80 karakter."},400);
      if(pin&&!/^\d{6,12}$/.test(pin))return reply({error:"PIN baru harus 6–12 digit angka."},400);
      const {data:duplicates,error:duplicateError}=await admin.from("cabang").select("id").ilike("nama",nama).neq("id",branch.id).limit(1);
      if(duplicateError)throw duplicateError;
      if(duplicates?.length)return reply({error:"Nama cabang tersebut sudah digunakan cabang lain."},409);
      const {error:updateBranchError}=await admin.from("cabang").update({nama}).eq("id",branch.id).eq("auth_user_id",account.id);
      if(updateBranchError)throw updateBranchError;
      const nextPassword=pin?await hmacPin(branch.kode,pin):(migrateLegacyPin?hashedOldPin:null);
      const {error:updateAuthError}=await admin.auth.admin.updateUserById(account.id,{
        ...(nextPassword?{password:nextPassword}:{}),
        user_metadata:{...(account.user_metadata||{}),nama_cabang:nama,kode_cabang:branch.kode}
      });
      if(updateAuthError){
        if(nama!==branch.nama)await admin.from("cabang").update({nama:branch.nama}).eq("id",branch.id).eq("auth_user_id",account.id);
        throw updateAuthError;
      }
      return reply({success:true,branch:{id:branch.id,kode:branch.kode,nama},message:pin?"Nama cabang dan PIN berhasil diperbarui. Gunakan nama dan PIN baru saat login berikutnya.":"Nama cabang berhasil diperbarui. Gunakan nama baru saat login berikutnya."});
    }
    if(action==="list"){
      const {data,error}=await admin.from("cabang").select("kode,nama,aktif").eq("aktif",true).not("auth_user_id","is",null).order("nama");
      if(error)throw error; return reply({branches:data||[]});
    }
    if(action==="register"){
      if(!PIN_PEPPER)return reply({error:"Konfigurasi keamanan belum lengkap. Hubungi pengelola."},503);
      const nama=String(body.nama||"").trim().replace(/\s+/g," "); const kode=String(body.kode||"").trim(); const pin=String(body.pin||"");
      if(nama.length<3||nama.length>80)return reply({error:"Nama cabang harus 3–80 karakter."},400);
      if(!/^\d{1,6}$/.test(kode))return reply({error:"Kode cabang harus 1–6 digit angka."},400);
      if(!/^\d{6,12}$/.test(pin))return reply({error:"PIN harus 6–12 digit angka."},400);
      let branch:any=null; let createdNew=false;
      const {data:existing,error:lookupError}=await admin.from("cabang").select("id,kode,nama,auth_user_id,aktif").eq("kode",kode).ilike("nama",nama).maybeSingle();
      if(lookupError)throw lookupError;
      if(existing){
        if(existing.auth_user_id)return reply({error:"Cabang ini sudah memiliki akun. Silakan login atau hubungi pengelola jika lupa PIN."},409);
        branch=existing;
        if(!branch.aktif)return reply({error:"Cabang ini belum aktif. Hubungi pengelola."},403);
      }else{
        const {data:byCode}=await admin.from("cabang").select("id").eq("kode",kode).maybeSingle();
        const {data:byName}=await admin.from("cabang").select("id").ilike("nama",nama).maybeSingle();
        if(byCode||byName)return reply({error:"Nama dan kode tidak cocok dengan data cabang yang ada."},409);
        const {data,error}=await admin.from("cabang").insert({nama,kode,aktif:true,owner_id:null}).select("id,kode,nama,aktif").single();
        if(error){if(error.code==="23505")return reply({error:"Nama atau kode cabang sudah terdaftar."},409);throw error;}
        branch=data; createdNew=true;
      }
      const password=await hmacPin(kode,pin);
      const {data:created,error:createError}=await admin.auth.admin.createUser({email:syntheticEmail(kode),password,email_confirm:true,app_metadata:{cabang_id:branch.id,account_type:"cabang"},user_metadata:{nama_cabang:nama,kode_cabang:kode}});
      if(createError||!created.user){
        if(createdNew)await admin.from("cabang").delete().eq("id",branch.id);
        if(createError?.message?.toLowerCase().includes("already"))return reply({error:"Akun untuk kode cabang ini sudah ada. Hubungi pengelola."},409);
        throw createError||new Error("Gagal membuat akun cabang.");
      }
      const {error:linkError}=await admin.from("cabang").update({auth_user_id:created.user.id}).eq("id",branch.id).is("auth_user_id",null);
      if(linkError){await admin.auth.admin.deleteUser(created.user.id);throw linkError;}
      return reply({success:true,branch:{nama:branch.nama||nama,kode:branch.kode||kode},message:"Akun cabang berhasil dibuat. Silakan login dengan nama cabang dan PIN."},201);
    }
    if(action==="login"){
      const nama=String(body.nama||"").trim().replace(/\s+/g," "); const pin=String(body.pin||"");
      if(!nama||!/^\d{6,12}$/.test(pin))return reply({error:"Username atau PIN tidak valid."},400);
      // Platform accounts are checked before branch accounts; public login UI remains unchanged.
      const normalizedUsername=nama.toLowerCase();
      const {data:platformRows,error:platformLookupError}=await admin.rpc("platform_account_for_login",{p_username:normalizedUsername});
      if(platformLookupError && platformLookupError.code!=="42883")throw platformLookupError;
      const platformAccount=Array.isArray(platformRows)?platformRows[0]:null;
      if(platformAccount){
        if(!platformAccount.is_active || !/^[0-9]{6,12}$/.test(pin))return reply({error:"Username atau PIN salah."},401);
        const {data:platformUser,error:platformUserError}=await admin.auth.admin.getUserById(platformAccount.user_id);
        if(platformUserError||!platformUser.user?.email)return reply({error:"Akun tidak aktif atau tidak tersedia."},401);
        const platformPassword=await hmacPin(normalizedUsername,pin);
        const platformAuth=await authClient.auth.signInWithPassword({email:platformUser.user.email,password:platformPassword});
        if(platformAuth.error||!platformAuth.data.session)return reply({error:"Username atau PIN salah."},401);
        const session=platformAuth.data.session;
        return reply({success:true,account:{role:platformAccount.role,display_name:platformAccount.display_name},session:{access_token:session.access_token,refresh_token:session.refresh_token}});
      }
      const {data:branch,error:branchError}=await admin.from("cabang").select("id,kode,nama,aktif,auth_user_id,gagal_login,terkunci_sampai").ilike("nama",nama).maybeSingle();
      if(branchError)throw branchError;
      if(!branch||!branch.aktif||!branch.auth_user_id)return reply({error:"Username atau PIN salah, atau akun cabang belum diaktifkan."},401);
      if(branch.terkunci_sampai&&new Date(branch.terkunci_sampai).getTime()>Date.now())return reply({error:"Login dikunci sementara. Coba lagi beberapa menit."},429);
      if(!PIN_PEPPER)return reply({error:"Konfigurasi keamanan belum lengkap. Hubungi pengelola."},503);
      const hashedPin=await hmacPin(branch.kode,pin);
      let authResult=await authClient.auth.signInWithPassword({email:syntheticEmail(branch.kode),password:hashedPin});
      let usedLegacyPin=false;
      if(authResult.error||!authResult.data.session){
        authResult=await authClient.auth.signInWithPassword({email:syntheticEmail(branch.kode),password:pin});
        usedLegacyPin=true;
      }
      if(authResult.error||!authResult.data.session){const next=(branch.gagal_login||0)+1;await admin.from("cabang").update({gagal_login:next>=6?0:next,terkunci_sampai:next>=6?new Date(Date.now()+15*60*1000).toISOString():null}).eq("id",branch.id);return reply({error:next>=6?"Terlalu banyak percobaan. Akun dikunci 15 menit.":"Username atau PIN salah."},401);}
      if(usedLegacyPin){
        const {error:migrationError}=await admin.auth.admin.updateUserById(branch.auth_user_id,{password:hashedPin});
        if(migrationError)console.error("Migrasi PIN lama gagal:",migrationError.message);
      }
      await admin.from("cabang").update({gagal_login:0,terkunci_sampai:null}).eq("id",branch.id);
      return reply({success:true,branch:{id:branch.id,kode:branch.kode,nama:branch.nama},session:{access_token:authResult.data.session.access_token,refresh_token:authResult.data.session.refresh_token}});
    }
    return reply({error:"Aksi tidak dikenal."},400);
  }catch(err){console.error("branch-access:",err);const status=Number((err as any)?.status)||500;return reply({error:status===401||status===403?(err as Error).message:"Terjadi kesalahan server. Silakan coba lagi."},status);}
});