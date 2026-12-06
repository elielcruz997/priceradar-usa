"use strict";
(function(root){
  function gtin(value){
    const s=String(value||"").trim();
    if(!/^(?:[0-9]{8}|[0-9]{12,14})$/.test(s)||/^0+$/.test(s))return null;
    return [...s].reverse().reduce((a,d,i)=>a+Number(d)*(i%2?3:1),0)%10===0?s.padStart(14,"0"):null;
  }
  function condition(value){
    const c=String(value||"").trim().toLowerCase();
    if(c==="new"||c==="brand new")return "new";
    if(["used","pre-owned","preowned","like new","very good","good","acceptable"].some(v=>c===v||c.startsWith(v+" ")))return "used";
    if(/refurbished|remanufactured/.test(c))return "refurbished";
    return null;
  }
  const validPrice=n=>Number.isSafeInteger(n)&&n>=0&&n<=100000000;
  function compare(lines){
    const providers=new Set(), each=[];
    for(const line of lines){
      const candidates=new Map();
      for(const o of (Array.isArray(line.offers)?line.offers:[])){
        if(!o||!["ebay","bestbuy","authorized","demo"].includes(o.provider)||!gtin(line.gtin)||gtin(o.gtin)!==gtin(line.gtin)||condition(o.condition)!==line.condition||o.available===false||!validPrice(o.price_cents)||!validPrice(o.shipping_cents))continue;
        const total=o.price_cents+o.shipping_cents;
        const prior=candidates.get(o.provider);
        if(!prior||total<prior.total)candidates.set(o.provider,{offer:o,total});
        providers.add(o.provider);
      }
      each.push(candidates);
    }
    const rows=[...providers].map(provider=>{
      const choices=each.map(m=>m.get(provider)||null);
      const covered=choices.filter(Boolean).length;
      return {provider,choices,covered,total:covered===lines.length&&lines.length?choices.reduce((a,c)=>a+c.total,0):null};
    }).sort((a,b)=>(a.total??Infinity)-(b.total??Infinity)||b.covered-a.covered||a.provider.localeCompare(b.provider));
    return {rows,each};
  }
  const api={gtin,condition,compare};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  else root.PriceRadarBasket=api;
})(typeof globalThis!=="undefined"?globalThis:this);
