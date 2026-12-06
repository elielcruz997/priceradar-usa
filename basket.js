"use strict";
const $=id=>document.getElementById(id);
const {gtin,compare,options,selectionTotals}=PriceRadarBasket;
const names={ebay:"eBay marketplace",bestbuy:"Best Buy",authorized:"Authorized feed",demo:"Fictional demo"};
const money=n=>new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(n/100);
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
let running=false, generation=0, currentLines=[];
const picked=new Map();
const offerKey=c=>c.offer.provider+":"+String(c.offer.id||c.offer.url||"");
function clearResults(){
  currentLines=[];picked.clear();
  $("basket-results").hidden=true;
  for(const id of ["basket-summary","basket-detail","basket-picked","basket-picked-total"])$(id).replaceChildren();
  $("show-other").checked=false;
}
function safeLink(value){
  try{const u=new URL(value);if(u.protocol==="https:"&&!u.username&&!u.password){const a=el("a","View offer");a.href=u.href;a.target="_blank";a.rel="noopener noreferrer";return a;}}catch{}
  return null;
}
function updatePicked(){
  const target=$("basket-picked"), totals=$("basket-picked-total");target.replaceChildren();totals.replaceChildren();
  for(const [i,c] of picked){
    const row=el("div",undefined,"basket-picked-row");
    row.append(el("strong",currentLines[i].query),el("p",c.offer.title||"Offer","fine"),el("p",(names[c.offer.provider]||c.offer.provider)+" · "+(c.total===null?money(c.offer.price_cents)+" + unknown shipping":money(c.total))));
    const remove=el("button","Remove","secondary");remove.type="button";remove.addEventListener("click",()=>{picked.delete(i);updatePicked();});row.append(remove);target.append(row);
  }
  const t=selectionTotals([...picked.values()],currentLines.length);
  totals.append(el("p",t.count+" of "+currentLines.length+" products selected"),el("p","Item subtotal: "+money(t.itemSubtotal)),el("p","Known shipping: "+money(t.knownShipping)));
  totals.append(el("p",t.total===null?(t.unknownShipping?"Full total unavailable — shipping unknown":"Select an offer for every product"):"Estimated delivered total: "+money(t.total),"basket-total"));
  if(t.unknownShipping)totals.append(el("p",t.unknownShipping+" selected offer(s) have unknown shipping.","fine"));
  if(!t.count)target.append(el("p","Choose an offer below or beside this panel.","fine"));
  for(const b of $("basket-detail").querySelectorAll("button[data-offer-key]")){
    const chosen=picked.get(Number(b.dataset.line));
    const active=Boolean(chosen&&offerKey(chosen)===b.dataset.offerKey);
    b.setAttribute("aria-pressed",String(active));b.textContent=active?"Selected":"Select offer";
    b.disabled=!active&&[...picked].some(([i,c])=>i!==Number(b.dataset.line)&&offerKey(c)===b.dataset.offerKey);
  }
}
function offerCard(c,i){
  const o=c.offer, card=el("article",undefined,"basket-offer"), thumb=el("div",undefined,"product-thumb"), meta=el("div");
  thumb.append(el("span","No photo","fine"));
  if(o.image_url){
    try{const u=new URL(o.image_url);
      if(u.protocol==="https:"&&!u.username&&!u.password&&["i.ebayimg.com","origin-galleryplus.ebayimg.com","pisces.bbystatic.com","images.bestbuy.com"].includes(u.hostname)){
        const img=el("img");img.alt="";img.loading="lazy";img.referrerPolicy="no-referrer";img.addEventListener("error",()=>img.remove(),{once:true});img.src=u.href;thumb.append(img);
      }
    }catch{}
  }
  meta.append(el("h4",o.title||"Untitled offer"),el("p",(names[o.provider]||o.provider)+" · "+(o.condition||"Condition not reported"),"fine"),el("strong",money(o.price_cents)),el("p",c.total===null?"Shipping unknown":"Shipping "+money(o.shipping_cents)+" · Estimated total "+money(c.total),"fine"),el("p",c.exact?"Barcode and condition match":c.conditionMatch?"Possible match — check model and variant":"Other or unknown condition — verify before selecting","fine"));
  const actions=el("div",undefined,"offer-actions"), link=o.provider==="demo"?null:safeLink(o.url);
  if(link)actions.append(link);
  const select=el("button","Select offer");select.type="button";select.dataset.offerKey=offerKey(c);select.dataset.line=String(i);select.setAttribute("aria-pressed","false");
  select.addEventListener("click",()=>{
    if([...picked].some(([j,x])=>j!==i&&offerKey(x)===offerKey(c)))return;
    if(picked.has(i)&&offerKey(picked.get(i))===offerKey(c))picked.delete(i);else picked.set(i,c);
    updatePicked();
  });actions.append(select);meta.append(actions);card.append(thumb,meta);return card;
}
function drawDetails(){
  const details=$("basket-detail");details.replaceChildren();
  currentLines.forEach((line,i)=>{
    const block=el("div",undefined,"basket-diagnostic");block.append(el("h3",line.query));
    const choices=options(line,$("show-other").checked,$("basket-sort").value);
    if(!choices.length&&!line.error)block.append(el("p","No eligible offers. Accessories and obvious model mismatches are filtered. Try another search or condition."));
    for(const [label,subset] of [
      ["Barcode and condition match",choices.filter(c=>c.exact)],
      ["Possible matches — verify model and variant",choices.filter(c=>!c.exact&&c.conditionMatch)],
      ["Other or unknown conditions",choices.filter(c=>!c.conditionMatch)]
    ]){
      if(!subset.length)continue;
      block.append(el("h4",label));
      for(const c of subset)block.append(offerCard(c,i));
    }
    if(line.error)block.append(el("p",line.error));
    else for(const s of line.sources)block.append(el("p",(names[s.provider]||s.provider)+": "+String(s.message||s.status||"").slice(0,200),"fine"));
    details.append(block);
  });
  updatePicked();
}
$("show-other").addEventListener("change",()=>{
  if(!$("show-other").checked)for(const [i,c] of picked)if(!c.conditionMatch)picked.delete(i);
  drawDetails();
});
$("basket-sort").addEventListener("change",drawDetails);
function addItem(){
  if($("basket-items").childElementCount>=5)return;
  clearResults();
  const row=el("div",undefined,"basket-input-row"), label=el("label","Product name, model or barcode");
  const input=el("input");input.type="text";input.required=true;input.minLength=2;input.maxLength=100;input.placeholder="e.g. MacBook Air M4 or UPC";label.append(input);
  const catLabel=el("label","Product category"), cat=el("select");
  for(const [value,name] of [["auto","Auto detect"],["phones","Phones"],["laptops","Laptops"],["electronics","Other electronics"],["groceries","Groceries"],["accessories","Accessories"],["all","All products"]]){
    const option=el("option",name);option.value=value;cat.append(option);
  }
  catLabel.append(cat);
  const remove=el("button","Remove","secondary");remove.type="button";remove.addEventListener("click",()=>{if(running)return;if($("basket-items").childElementCount>1){row.remove();clearResults();sync();}});
  row.append(label,catLabel,remove);$("basket-items").append(row);sync();
}
function sync(){
  $("add-item").disabled=running||$("basket-items").childElementCount>=5;
  for(const node of $("basket-form").querySelectorAll("input,select,button"))if(node.id!=="add-item")node.disabled=running;
}
function draw(lines,zip,selected,mode){
  const result=compare(lines), summary=$("basket-summary"), details=$("basket-detail");
  $("basket-context").textContent=lines.length+" products · ZIP "+zip+" · "+selected+" · "+(mode?"Fictional demo":"Live lookup");
  if(!result.rows.length)summary.append(el("p","No confirmed delivered totals yet. Review the individual offers below.","status"));
  for(const row of result.rows){
    const card=el("article",undefined,"basket-source");
    card.append(el("h3",names[row.provider]||row.provider),el("p",row.total===null?"Incomplete · "+row.covered+" of "+lines.length+" items":money(row.total)+" estimated total","basket-total"));
    const list=el("ul");
    row.choices.forEach((choice,i)=>{
      const item=el("li",lines[i].query+" · "+(choice?choice.offer.title+" — "+money(choice.total):"No comparable offer"));
      if(choice&&choice.offer.url&&row.provider!=="demo"){
        try{const u=new URL(choice.offer.url);if(u.protocol==="https:"&&!u.username&&!u.password){const a=el("a"," View offer");a.href=u.href;a.target="_blank";a.rel="noopener noreferrer";item.append(a);}}catch{}
      }
      list.append(item);
    });card.append(list);summary.append(card);
  }
  currentLines=lines;
  drawDetails();
  $("basket-results").hidden=false;
}
$("add-item").addEventListener("click",addItem);
$("clear-basket").addEventListener("click",()=>{if(running)return;$("basket-form").reset();$("basket-items").replaceChildren();addItem();clearResults();$("basket-status").textContent="";});
$("basket-form").addEventListener("input",()=>{if(!running)clearResults();});
$("basket-form").addEventListener("submit",async e=>{
  e.preventDefault();if(running)return;clearResults();
  const inputs=[...$("basket-items").querySelectorAll("input")], queries=inputs.map(i=>i.value.trim()), codes=queries.map(gtin);
  const categories=[...$("basket-items").querySelectorAll("select")].map(s=>s.value);
  const keys=queries.map((q,i)=>codes[i]||q.toLowerCase());
  if(queries.some((q,i)=>q.length<2||q.length>100||(/^\d{8,14}$/.test(q)&&!codes[i]))||new Set(keys).size!==keys.length){$("basket-status").textContent="Enter distinct product names or valid barcodes including their check digits.";return;}
  const zip=$("basket-zip").value, selected=$("basket-condition").value;
  running=true;sync();const lines=[], stamp=++generation;
  try{
    const configResponse=await fetch("/api/status",{cache:"no-store"});
    if(!configResponse.ok)throw Error("Could not check connected sources.");
    const config=await configResponse.json();
    for(let i=0;i<codes.length;i++){
      if(stamp!==generation)return;
      $("basket-status").textContent="Checking product "+(i+1)+" of "+codes.length+"…";
      // Pace requests to respect the existing server limiter.
      if(i)await new Promise(r=>setTimeout(r,1100));
      const line={query:queries[i],gtin:codes[i],category:categories[i],condition:selected,offers:[],sources:[]};
      try{
        const res=await fetch("/api/search?"+new URLSearchParams({q:queries[i],zip,pickup:"0",details:codes[i]?"1":"0"}),{cache:"no-store"});
        if(!res.ok)throw Error(res.status===429?"Search rate limit reached. Retry the basket later.":"Lookup failed.");
        const data=await res.json();
        line.offers=Array.isArray(data.offers)?data.offers:[];
        line.sources=Array.isArray(data.sources)?data.sources:[];
      }catch(error){line.error=error.message;}
      lines.push(line);
    }
    if(stamp!==generation)return;
    draw(lines,zip,selected,config.demo);$("basket-status").textContent="Comparison complete. Recheck prices before checkout.";
  }catch(error){$("basket-status").textContent=error.message;}
  finally{running=false;sync();}
});
window.addEventListener("pagehide",()=>{generation++;clearResults();});
addItem();
