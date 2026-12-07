"use strict";
const $ = id => document.getElementById(id);
let config, token = "", items = [], busy = false;
let generation = 0;
const status = (id, text) => { $(id).textContent = text; };
const money = n => new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(n/100);
function gtin(value) {
  if (!/^(?:[0-9]{8}|[0-9]{12,14})$/.test(value) || /^0+$/.test(value)) return null;
  const sum = [...value].reverse().reduce((s,d,i)=>s+Number(d)*(i%2?3:1),0);
  return sum%10===0 ? value.padStart(14,"0") : null;
}
async function api(path, method="GET", body, authenticated=false) {
  const headers = {apikey:config.key};
  if (authenticated) {
    if (!token) throw Error("Please sign in again.");
    headers.Authorization = "Bearer " + token;
  }
  if (body !== undefined) headers["Content-Type"]="application/json";
  const res = await fetch(config.url+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),credentials:"omit",cache:"no-store",redirect:"error",referrerPolicy:"no-referrer"});
  if (res.status===401 && authenticated) { clearSession(); throw Error("Session expired. Sign in again."); }
  if (!res.ok) {
    if(res.status===429) throw Error("Too many requests. Try again later.");
    if(res.status===409) throw Error("This product or slot is already saved. Refresh and retry.");
    throw Error("Request failed. Check your credentials, email confirmation, and database setup.");
  }
  const text=await res.text();
  return text?JSON.parse(text):null;
}
function clearSession() {
  generation++; token=""; items=[]; $("dash-count").textContent="0"; $("watch-filter").value="";$("watch-sort").value="saved"; $("watch-list").replaceChildren(); $("watch-panel").hidden=true; $("auth-panel").hidden=false;
}
function render() {
  $("dash-count").textContent=String(items.length);
  const q=$("watch-filter").value.trim().toLowerCase(),sort=$("watch-sort").value;
  const visible=items.filter(i=>!q||String(i.label).toLowerCase().includes(q)||String(i.gtin).includes(q));
  if(sort==="name")visible.sort((a,b)=>a.label.localeCompare(b.label));
  if(sort==="low"||sort==="high")visible.sort((a,b)=>(sort==="low"?1:-1)*(a.target_cents-b.target_cents)||a.slot-b.slot);
  const nodes=visible.map(item=>{
    const row=document.createElement("article"); row.className="track";
    const title=document.createElement("h3"); title.textContent=item.label;
    const desc=document.createElement("p"); desc.textContent=item.gtin+" · "+item.condition+" · Target "+money(item.target_cents);
    const remove=document.createElement("button"); remove.type="button"; remove.className="secondary"; remove.textContent="Remove";
    remove.addEventListener("click",async()=>{
      if(busy)return; busy=true; remove.disabled=true;
      try{await api("/rest/v1/priceradar_watchlist?slot=eq."+encodeURIComponent(item.slot),"DELETE",undefined,true);await load();}
      catch(e){status("watch-status",e.message);}finally{busy=false;remove.disabled=false;}
    });
    const search=document.createElement("a"); search.href="/?"+new URLSearchParams({q:item.gtin,exact:"1"});search.textContent="Look up current prices";
    const actions=document.createElement("div");actions.className="dashboard-actions";actions.append(search);
    if(item.condition==="new"){
      const historyLink=document.createElement("a");historyLink.href="/history.html#"+new URLSearchParams({gtin:item.gtin,target:(item.target_cents/100).toFixed(2)});historyLink.textContent="Check grocery price history";actions.append(historyLink);
      const plan=document.createElement("a");plan.href="/planner.html#"+new URLSearchParams({gtin:item.gtin,label:item.label});plan.textContent="Plan grocery costs";actions.append(plan);
    }
    actions.append(remove);
    row.append(title,desc,actions); return row;
  });
  $("watch-list").replaceChildren(...nodes);
  status("watch-status",visible.length+" shown · "+items.length+" / 100 saved targets. Monitoring is not enabled.");
}
$("watch-filter").addEventListener("input",()=>{if(token)render();});
$("watch-sort").addEventListener("change",()=>{if(token)render();});
async function load(){
  const stamp=generation;
  const next=await api("/rest/v1/priceradar_watchlist?select=slot,gtin,label,condition,target_cents&order=slot.asc&limit=100","GET",undefined,true);
  if(stamp!==generation)return;
  if(!Array.isArray(next))throw Error("Watchlist unavailable.");
  items=next;render();
}
async function authenticate(){
  if(busy || !$("auth-form").reportValidity())return;
  busy=true; $("signin").disabled=true;
  const email=$("email").value.trim(), password=$("password").value;
  $("password").value="";
  try{
    const body={email,password};
    const endpoint="/auth/v1/token?grant_type=password";
    const data=await api(endpoint,"POST",body);
    if(!data?.access_token)throw Error("No session issued. Confirm your email and retry.");
    token=data.access_token; generation++; $("auth-panel").hidden=true;$("watch-panel").hidden=false;
    status("account-status",draft?"Signed in. Review the prefilled barcode and label, enter your target, then save.":"Signed in. Your session is kept in this tab only.");
    await load();
  }catch(e){status("account-status",e.message);}finally{busy=false;$("signin").disabled=false;}
}
$("auth-form").addEventListener("submit",e=>{e.preventDefault();authenticate();});

$("logout").addEventListener("click",async()=>{
  if(busy)return;busy=true;
  try{await api("/auth/v1/logout?scope=local","POST",undefined,true);}catch{}finally{clearSession();busy=false;status("account-status","Signed out locally.");}
});
$("watch-form").addEventListener("submit",async e=>{
  e.preventDefault();if(busy||!token)return;
  const barcode=gtin($("gtin").value.trim());
  if(!barcode){status("watch-status","Enter a valid product barcode including its check digit.");return;}
  const raw=$("target").value;
  if(!/^\d+(?:\.\d{1,2})?$/.test(raw)){status("watch-status","Enter a USD amount with up to two decimals.");return;}
  const [whole,fraction=""]=raw.split(".");
  const cents=Number(whole)*100+Number(fraction.padEnd(2,"0"));
  if(!Number.isSafeInteger(cents)||cents<1||cents>100000000)return;
  const used=new Set(items.map(i=>i.slot)),slot=Array.from({length:100},(_,i)=>i+1).find(i=>!used.has(i));
  if(!slot){status("watch-status","Watchlist is full.");return;}
  busy=true;$("save").disabled=true;
  try{
    await api("/rest/v1/priceradar_watchlist","POST",{slot,gtin:barcode,label:$("label").value.trim(),condition:$("condition").value,target_cents:cents},true);
    $("watch-form").reset();await load();
  }catch(error){status("watch-status",error.message);}finally{busy=false;$("save").disabled=false;}
});
// Never retain tokens delivered in a confirmation redirect or persist sessions.
const draft=PriceRadarGrocery.watchPrefill(location.hash);
if(location.hash)history.replaceState(null,"",location.pathname);
if(draft){
  $("gtin").value=draft.gtin;$("label").value=draft.label;$("condition").value="new";
  // No automatic save. User signs in and enters a personal target.
}
(async()=>{
  try{
    const res=await fetch("/api/account-config",{cache:"no-store"});
    if(!res.ok)throw Error("Account configuration unavailable.");
    config=await res.json();
    if(!config.enabled){status("account-status","Account database is not connected yet. Continue using the comparison beta.");return;}
    $("auth-panel").hidden=false;status("account-status","Account service configured. Sign in to manage your watchlist.");
  }catch(e){status("account-status",e.message);}
})();
