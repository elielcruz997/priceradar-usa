"use strict";
const $=id=>document.getElementById(id);
const {gtin,compare,options}=PriceRadarBasket;
const names={ebay:"eBay marketplace",bestbuy:"Best Buy",authorized:"Authorized feed",demo:"Fictional demo"};
const money=n=>new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(n/100);
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
let running=false, generation=0;
function clearResults(){$("basket-results").hidden=true;$("basket-summary").replaceChildren();$("basket-detail").replaceChildren();}
function addItem(){
  if($("basket-items").childElementCount>=5)return;
  clearResults();
  const row=el("div",undefined,"basket-input-row"), label=el("label","Product name, model or barcode");
  const input=el("input");input.type="text";input.required=true;input.minLength=2;input.maxLength=100;input.placeholder="e.g. MacBook Air M4 or UPC";label.append(input);
  const remove=el("button","Remove","secondary");remove.type="button";remove.addEventListener("click",()=>{if(running)return;if($("basket-items").childElementCount>1){row.remove();clearResults();sync();}});
  row.append(label,remove);$("basket-items").append(row);sync();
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
  for(const line of lines){
    const block=el("div",undefined,"basket-diagnostic");
    block.append(el("h3",line.query));
    const choices=options(line);
    if(!choices.length&&!line.error)block.append(el("p","No eligible offers returned. Try another search or condition."));
    for(const [label,subset] of [["Barcode and condition match",choices.filter(c=>c.exact)],["Possible matches — verify model, variant and condition",choices.filter(c=>!c.exact)]]){
      if(!subset.length)continue;
      block.append(el("h4",label));
      const list=el("ul");
      for(const c of subset){
        const o=c.offer, item=el("li");
        item.append(el("strong",o.title||"Untitled offer"),el("p",(names[o.provider]||o.provider)+" · "+(o.condition||"Condition not reported")+" · Item "+money(o.price_cents)+" · "+(c.total===null?"Shipping unknown":"Shipping "+money(o.shipping_cents)+" · Estimated total "+money(c.total)),"fine"));
        if(o.url&&o.provider!=="demo")try{const u=new URL(o.url);if(u.protocol==="https:"&&!u.username&&!u.password){const a=el("a","View offer");a.href=u.href;a.target="_blank";a.rel="noopener noreferrer";item.append(a);}}catch{}
        list.append(item);
      }
      block.append(list);
    }
    if(line.error)block.append(el("p",line.error));
    else for(const s of line.sources)block.append(el("p",(names[s.provider]||s.provider)+": "+String(s.message||s.status||"").slice(0,200),"fine"));
    details.append(block);
  }
  $("basket-results").hidden=false;
}
$("add-item").addEventListener("click",addItem);
$("clear-basket").addEventListener("click",()=>{if(running)return;$("basket-form").reset();$("basket-items").replaceChildren();addItem();clearResults();$("basket-status").textContent="";});
$("basket-form").addEventListener("input",()=>{if(!running)clearResults();});
$("basket-form").addEventListener("submit",async e=>{
  e.preventDefault();if(running)return;clearResults();
  const inputs=[...$("basket-items").querySelectorAll("input")], queries=inputs.map(i=>i.value.trim()), codes=queries.map(gtin);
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
      const line={query:queries[i],gtin:codes[i],condition:selected,offers:[],sources:[]};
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
