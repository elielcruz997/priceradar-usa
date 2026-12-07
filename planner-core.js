"use strict";
(function(root){
  const validCents=n=>Number.isSafeInteger(n)&&n>=0&&n<=100000000;
  function cents(value){
    const s=String(value??"").trim();
    if(!/^\d{1,7}(?:\.\d{1,2})?$/.test(s))return null;
    const [a,b=""]=s.split("."),n=Number(a)*100+Number(b.padEnd(2,"0"));
    return validCents(n)?n:null;
  }
  function count(value){
    const s=String(value??"");
    return /^\d{1,2}$/.test(s)&&Number(s)>=1&&Number(s)<=99?Number(s):null;
  }
  // Accept a single explicit package measure only; no title guessing or multipack inference.
  function measure(value){
    const s=String(value??"").trim().toLowerCase();
    const m=s.match(/^(\d{1,6}(?:\.\d{1,3})?)\s*(fl\s*oz|fluid ounces?|onz|oz|ounces?|lb|lbs|pounds?|g|grm|kg|ml|l|ct|count|items?)$/);
    if(!m)return null;
    const n=Number(m[1]),u=m[2];
    if(!Number.isFinite(n)||n<=0)return null;
    if(/^(?:ct|count|items?)$/.test(u))return Number.isSafeInteger(n)?{dimension:"count",base:n,unit:"item"}:null;
    if(/^(?:fl\s*oz|fluid ounces?|ml|l)$/.test(u))return {dimension:"volume",base:n*(u==="ml"?1:u==="l"?1000:29.5735295625),unit:"fl oz"};
    return {dimension:"mass",base:n*(u==="kg"?1000:/^(?:lb|lbs|pounds?)$/.test(u)?453.59237:/^(?:g|grm)$/.test(u)?1:28.349523125),unit:"oz"};
  }
  function unitPrice(price,quantity,confirmed,basis){
    if(!validCents(price)||confirmed!==true)return null;
    const m=measure(quantity);if(!m)return null;
    const scale=m.dimension==="mass"?(basis==="lb"?453.59237:28.349523125):m.dimension==="volume"?29.5735295625:1;
    return {cents:price*scale/m.base,unit:m.dimension==="mass"&&basis==="lb"?"lb":m.unit};
  }
  function estimate(rows){
    const stores=[0,1].map(i=>{
      let subtotal=0,covered=0;
      for(const row of rows){
        const n=count(row.count),p=cents(row.prices[i]);
        if(n===null||p===null||row.confirmed[i]!==true||!String(row.label||"").trim())continue;
        subtotal+=n*p;covered++;
      }
      return {subtotal,covered,total:rows.length&&covered===rows.length?subtotal:null};
    });
    const cheapest=stores.every(s=>s.total!==null)?stores[0].total===stores[1].total?"tie":stores[0].total<stores[1].total?0:1:null;
    return {stores,cheapest,savings:cheapest===null?null:Math.abs(stores[0].total-stores[1].total)};
  }
  function prefill(hash,canonical){
    const p=new URLSearchParams(String(hash||"").replace(/^#/,"")),code=p.get("gtin");
    if(!canonical(code))return null;
    const clean=(s,n)=>String(s||"").replace(/[\x00-\x1f\x7f]/g," ").trim().slice(0,n);
    return {code:canonical(code),label:clean(p.get("label"),120),quantity:clean(p.get("quantity"),80)};
  }
  const api={cents,count,measure,unitPrice,estimate,prefill};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.PriceRadarPlanner=api;
})(typeof globalThis!=="undefined"?globalThis:this);