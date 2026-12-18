"use strict";
const cfg = window.APP_CONFIG || {};
const configured = cfg.SUPABASE_URL &&!cfg.SUPABASE_URL.includes("YOUR-") &&
cfg.SUPABASE_ANON_KEY &&!cfg.SUPABASE_ANON_KEY.includes("YOUR-");
const ROOM_ORDER = {"開放式":0,"1房":1,"2房":2,"3房":3,"4房或以上":4};
let sb = null, user = null, profile = null, listings = [], editingId = null;

const $ = id => document.getElementById(id);
function toast(msg){ const t=$("toast"); t.textContent=msg; t.classList.remove("hidden");
clearTimeout(t._h); t._h=setTimeout(()=>t.classList.add("hidden"),3200);}
function esc(s){ return String(s?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
// @均價 = 售價(萬) x 10000 ÷ 實用面積(呎)；缺失顯示 —
function avgPrice(priceWan, area){
const p=parseFloat(priceWan), a=parseFloat(area);
if(!isFinite(p)||!isFinite(a)||p<=0||a<=0) return null;
return Math.round(p*10000/a);
}
// 單位組成：座1＋層30＋室F →「1座30樓F室」；缺項只顯示有填部分，全空回傳 null
function composeUnit(block,floor,roomNo){
const b=String(block??"").trim(), f=String(floor??"").trim(), r=String(roomNo??"").trim();
let out="";
if(b) out+=b.endsWith("座")?b:b+"座";
if(f) out+=(f.endsWith("樓")||f.endsWith("層"))?f:f+"樓";
if(r) out+=r.endsWith("室")?r:r+"室";
return out||null;
}
// 修改既有資料：把 unit 文字解析回座／層／室；解析不到把原文字放室格，不遺失
function parseUnit(unit){
const s=String(unit??"").trim();
if(!s) return {block:"",floor:"",roomNo:""};
let rest=s, block="", floor="", roomNo="";
let m=rest.match(/^(.+?)座/);
if(m){ block=m[1]; rest=rest.slice(m[0].length); }
m=rest.match(/^(.+?)(樓|層)/);
if(m){ floor=m[2]==="層"?m[1]+"層":m[1]; rest=rest.slice(m[0].length); }
if(rest) roomNo=rest.endsWith("室")?rest.slice(0,-1):rest;
if(!block&&!floor&&roomNo===s) roomNo=s; // 無座/樓/層標記的原文字整段放室格
return {block,floor,roomNo};
}
function fmt(n){ return n==null? "—": Number(n).toLocaleString("zh-HK");}
const isAdmin = () => profile && profile.role === "admin";

const DEMO = [
{id:"demo1",estate:"Yoho Midtown",unit:"5座低層A室",price_wan:600,area_sqft:362,room_type:"1房",viewing:"鎖匙",remark:"示範資料",is_featured:true,featured_order:1,owner_id:"demo",created_at:"2026-12-18"},
{id:"demo2",estate:"朗城滙",unit:"",price_wan:null,area_sqft:null,room_type:"",viewing:"約睇",remark:"示範：售價及面積可選填",is_featured:false,owner_id:"demo",created_at:"2026-12-18"}
];

function cardHTML(x){
const avg = avgPrice(x.price_wan, x.area_sqft);
const mine = user && x.owner_id === user.id;
let acts = "";
if(user && (mine || isAdmin()))
acts += `<button data-act="edit" data-id="${x.id}">修改</button>`;
if(isAdmin()){
acts += `<button data-act="feature" data-id="${x.id}" class="star ${x.is_featured?"on":""}">${x.is_featured?"★ 已推介":"☆ 設為推介"}</button>`;
acts += `<button data-act="delete" data-id="${x.id}" class="danger">刪除</button>`;
}
return `<article class="listing">
<div class="estate">${esc(x.estate)||"（未填屋苑）"}</div>
${x.unit?`<div class="unit">${esc(x.unit)}</div>`:""}
<div class="price">${x.price_wan!=null?fmt(x.price_wan)+"萬":"售價 —"}</div>
<div class="meta">實用 ${x.area_sqft!=null?fmt(x.area_sqft)+"呎":"—"} · @均價 ${avg!=null?fmt(avg)+"元/呎":"—"}</div>
<div>${x.room_type?`<span class="tag">${esc(x.room_type)}</span>`:""}${x.viewing?`<span class="tag ${x.viewing==="鎖匙"?"key":""}">${esc(x.viewing)}</span>`:""}</div>
${x.remark?`<div class="meta">${esc(x.remark)}</div>`:""}
${acts?`<div class="actions">${acts}</div>`:""}
</article>`;
}

function visibleListings(){
let arr = listings.slice();
const rf = $("roomFilter").value;
const q = $("estateSearch").value.trim().toLowerCase();
if(q) arr = arr.filter(x=>String(x.estate||"").toLowerCase().includes(q));
if(rf) arr = arr.filter(x=>x.room_type===rf);
const s = $("sortSel").value;
const price = x => x.price_wan==null? Infinity: Number(x.price_wan);
if(s==="priceAsc") arr.sort((a,b)=>price(a)-price(b));
else if(s==="priceDesc") arr.sort((a,b)=>(b.price_wan??-Infinity)-(a.price_wan??-Infinity));
else if(s==="roomAsc") arr.sort((a,b)=>(ROOM_ORDER[a.room_type]??99)-(ROOM_ORDER[b.room_type]??99));
else if(s==="roomDesc") arr.sort((a,b)=>(ROOM_ORDER[b.room_type]??-1)-(ROOM_ORDER[a.room_type]??-1));
else arr.sort((a,b)=>String(b.created_at||"").localeCompare(String(a.created_at||"")));
return arr;
}

function render(){
const feat = listings.filter(x=>x.is_featured)
.sort((a,b)=>(a.featured_order??99)-(b.featured_order??99)).slice(0,6);
$("featured").innerHTML = feat.map(cardHTML).join("");
$("featuredEmpty").classList.toggle("hidden", feat.length>0);
const vis = visibleListings();
$("list").innerHTML = vis.length? vis.map(cardHTML).join(""): `<p class="meta">暫時未有筍盤。</p>`;
$("countInfo").textContent = `顯示 ${vis.length} / ${listings.length} 個筍盤`;
document.querySelectorAll("[data-act]").forEach(btn=>{
btn.onclick = () => onAction(btn.dataset.act, btn.dataset.id);
});
}

async function loadListings(){
if(!configured){ listings = DEMO.slice(); render(); return;}
const {data,error} = await sb.from("listings").select("*").order("created_at",{ascending:false});
if(error){ toast("讀取失敗："+error.message); return;}
listings = data || []; render();
}

function formData(){
const num = id => { const v=$(id).value.trim(); return v===""?null:Number(v);};
return { estate:$("fEstate").value.trim()||null, unit:composeUnit($("fBlock").value,$("fFloor").value,$("fRoomNo").value),
price_wan:num("fPrice"), area_sqft:num("fArea"),
room_type:$("fRoom").value||null, viewing:$("fViewing").value||null,
remark:$("fRemark").value.trim()||null};
}
function fillForm(x){
$("fEstate").value=x.estate||"";
const u=parseUnit(x.unit); $("fBlock").value=u.block; $("fFloor").value=u.floor; $("fRoomNo").value=u.roomNo;
$("fPrice").value=x.price_wan??""; $("fArea").value=x.area_sqft??"";
$("fRoom").value=x.room_type||""; $("fViewing").value=x.viewing||"";
$("fRemark").value=x.remark||""; updateAvg();
}
function updateAvg(){
const a = avgPrice($("fPrice").value, $("fArea").value);
$("fAvg").value = a==null? "—": fmt(a)+" 元/呎";
}
["fPrice","fArea"].forEach(id=>$(id).addEventListener("input",updateAvg));

async function onAction(act,id){
const x = listings.find(v=>String(v.id)===String(id)); if(!x) return;
if(act==="edit"){
editingId=x.id; fillForm(x);
$("formTitle").textContent="修改筍盤"; $("cancelEditBtn").classList.remove("hidden");
$("formCard").scrollIntoView({behavior:"smooth"}); return;
}
if(!configured) return;
if(act==="delete"){
if(!confirm("確定刪除這個筍盤？只有管理員可以刪除，刪除後不能復原。")) return;
const {error}=await sb.from("listings").delete().eq("id",id);
if(error) return toast("刪除失敗："+error.message);
toast("已刪除"); loadListings();
}
if(act==="feature"){
if(!x.is_featured && listings.filter(v=>v.is_featured).length>=6)
return toast("推介筍盤最多6個，請先取消一個。");
const order = x.is_featured? null:
Math.max(0,...listings.filter(v=>v.is_featured).map(v=>v.featured_order||0))+1;
const {error}=await sb.from("listings")
.update({is_featured:!x.is_featured,featured_order:order}).eq("id",id);
if(error) return toast("更新推介失敗："+error.message);
toast(x.is_featured?"已取消推介":"已設為推介筍盤"); loadListings();
}
}

$("saveBtn").onclick = async () => {
if(!user) return toast("請先登入");
const d = formData();
let error;
if(editingId){
({error} = await sb.from("listings").update(d).eq("id",editingId));
} else {
({error} = await sb.from("listings").insert({...d, owner_id:user.id}));
}
if(error) return toast("儲存失敗："+error.message);
toast(editingId?"已更新":"已新增筍盤");
editingId=null; fillForm({}); $("formTitle").textContent="新增筍盤";
$("cancelEditBtn").classList.add("hidden"); loadListings();
};
$("cancelEditBtn").onclick = () => { editingId=null; fillForm({});
$("formTitle").textContent="新增筍盤"; $("cancelEditBtn").classList.add("hidden");};
$("roomFilter").onchange = render;
$("estateSearch").oninput = render;
$("sortSel").onchange = render;

function refreshAuthUI(){
const logged =!!user;
$("loginCard").classList.toggle("hidden", logged);
$("formCard").classList.toggle("hidden",!logged);
$("logoutBtn").classList.toggle("hidden",!logged);
$("userInfo").textContent = logged
? `已登入：${profile?.username || user.email.split("@")[0]}${isAdmin()?"（管理員）":"（會員）"}`
: "未登入";
render();
}

$("loginBtn").onclick = async () => {
if(!configured) return toast("尚未完成 Supabase 設定，請按 README 設定 config.js");
const username = $("username").value.trim().toLowerCase().replace(/@langping\.local$/,"");
const password = $("password").value;
if(!username ||!password) return toast("請輸入用戶名稱和密碼");
// 用戶名稱登入：內部轉成 username@langping.local
const {error} = await sb.auth.signInWithPassword({
email: `${username}@langping.local`, password});
if(error) return toast("登入失敗：用戶名稱或密碼不正確");
toast("登入成功");
};
$("logoutBtn").onclick = async () => { await sb.auth.signOut(); toast("已登出");};

async function init(){
if(!configured){
$("setupNotice").classList.remove("hidden");
$("loginBtn").disabled = true;
listings = DEMO.slice(); refreshAuthUI(); return;
}
// persistSession：未登出保持登入狀態
sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY,
{ auth:{ persistSession:true, autoRefreshToken:true}});
const applySession = async session => {
user = session?.user || null; profile = null;
if(user){
const {data} = await sb.from("profiles").select("*").eq("id",user.id).single();
profile = data || {username:user.email.split("@")[0], role:"member"};
loadListings();
} else { listings = [];}
refreshAuthUI();
};
const {data:{session}} = await sb.auth.getSession();
await applySession(session);
sb.auth.onAuthStateChange((_e,session)=>applySession(session));
}
init();

// PWA 安裝
let deferredPrompt=window.__deferredInstall||null;
window.addEventListener("beforeinstallprompt",e=>{
e.preventDefault(); deferredPrompt=e; window.__deferredInstall=e;
});
$("installBtn").onclick=async()=>{
if(window.matchMedia("(display-mode: standalone)").matches) return toast("已安裝，正在App模式使用");
deferredPrompt=deferredPrompt||window.__deferredInstall;
if(deferredPrompt){ deferredPrompt.prompt(); const r=await deferredPrompt.userChoice; deferredPrompt=null; if(r.outcome==="accepted") toast("安裝中，請查看桌面"); return; }
if(/WhatsApp|FBAN|FBAV|Instagram|Line\/|SamsungBrowser/i.test(navigator.userAgent)){
location.href="intent://yuen-long-property.github.io/yuen-long-listings/langping-app/#Intent;scheme=https;package=com.android.chrome;end";
return;
}
alert("安裝方法：\n1. 按瀏覽器右上角「⋮」選單\n2. 選「安裝應用程式」或「加入主畫面」\n3. 按「安裝」\n\n桌面會出現「朗屏筍盤」圖示。");
};
if("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(()=>{});

// 導出PDF：頁內以 canvas 繪製後組裝 PDF，不用 CDN
$("pdfBtn").onclick = () => {
const vis = visibleListings();
const feat = listings.filter(x=>x.is_featured).slice(0,6);
const lines = ["朗屏站分行筍盤分享",
"導出日期：" + new Date().toLocaleDateString("zh-HK"), ""];
const push = (title,arr) => { lines.push(title);
if(!arr.length) lines.push("（暫無）");
arr.forEach((x,i)=>{ const avg=avgPrice(x.price_wan,x.area_sqft);
lines.push(`${i+1}. ${x.estate||"（未填屋苑）"} ${x.unit||""}`);
lines.push(` 售價 ${x.price_wan!=null?fmt(x.price_wan)+"萬":"—"}｜實用 ${x.area_sqft!=null?fmt(x.area_sqft)+"呎":"—"}｜@均價 ${avg!=null?fmt(avg)+"元/呎":"—"}｜${x.room_type||"—"}｜${x.viewing||"—"}`);
if(x.remark) lines.push(` 備註：${x.remark}`);});
lines.push("");};
push("",feat); push("",vis);
downloadTextPDF(lines,"朗屏站分行筍盤分享.pdf");
toast("PDF 已導出");
};

function downloadTextPDF(lines, filename){
const W=1240,H=1754,M=80,LH=44,perPage=Math.floor((H-M*2)/LH);
const pages=[];
for(let i=0;i<lines.length;i+=perPage) pages.push(lines.slice(i,i+perPage));
if(!pages.length) pages.push([""]);
const images=pages.map((page,pi)=>{
const c=document.createElement("canvas"); c.width=W; c.height=H;
const g=c.getContext("2d"); g.fillStyle="#fff"; g.fillRect(0,0,W,H);
g.fillStyle="#f5b301"; g.fillRect(0,0,W,26);
g.fillStyle="#2b2110"; g.textBaseline="top";
page.forEach((line,i)=>{
g.font=(pi===0&&i===0?"bold 52px":"32px")+" 'PingFang HK','Microsoft JhengHei',sans-serif";
g.fillText(line,M,M+i*LH,W-M*2);
});
g.font="26px sans-serif"; g.fillStyle="#7a6a4a";
g.fillText(`第 ${pi+1} / ${pages.length} 頁`,M,H-M);
return c.toDataURL("image/jpeg",0.92);
});
// 組裝最小 PDF（DCTDecode 圖片頁）
const enc=new TextEncoder(); const chunks=[]; let len=0; const offsets=[];
const add=b=>{ if(typeof b==="string") b=enc.encode(b); chunks.push(b); len+=b.length;};
add("%PDF-1.4\n");
const n=images.length, objs=3+n*3;
const bodies={};
bodies[1]="<< /Type /Catalog /Pages 2 0 R >>";
bodies[2]=`<< /Type /Pages /Kids [${images.map((_,i)=>`${4+i*3} 0 R`).join(" ")}] /Count ${n} >>`;
images.forEach((img,i)=>{
const pageObj=4+i*3, contentObj=5+i*3, imgObj=6+i*3;
bodies[pageObj]=`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Im ${imgObj} 0 R >> >> /Contents ${contentObj} 0 R >>`;
const stream=`q 595 0 0 842 0 0 cm /Im Do Q`;
bodies[contentObj]=`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
const b64=img.split(",")[1]; const bin=Uint8Array.from(atob(b64),c=>c.charCodeAt(0));
bodies[imgObj]={head:`<< /Type /XObject /Subtype /Image /Width ${W} /Height ${H} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${bin.length} >>\nstream\n`,bin,tail:"\nendstream"};
});
for(let i=1;i<=objs;i++){
if(!bodies[i]) continue;
offsets[i]=len; add(`${i} 0 obj\n`);
const b=bodies[i];
if(typeof b==="string") add(b); else { add(b.head); add(b.bin); add(b.tail);}
add("\nendobj\n");
}
const xref=len;
add(`xref\n0 ${objs+1}\n0000000000 65535 f \n`);
for(let i=1;i<=objs;i++) add(String(offsets[i]||0).padStart(10,"0")+" 00000 n \n");
add(`trailer\n<< /Size ${objs+1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
const blob=new Blob(chunks,{type:"application/pdf"});
const a=document.createElement("a"); a.href=URL.createObjectURL(blob);
a.download=filename; a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),4000);
}
