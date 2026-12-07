"use strict";
(function(root){
  function canonical(code){
    if(typeof code!=="string"||!/^(?:[0-9]{8}|[0-9]{12,14})$/.test(code)||/^0+$/.test(code))return null;
    return [...code].reverse().reduce((s,c,i)=>s+Number(c)*(i%2?3:1),0)%10===0?code.padStart(14,"0"):null;
  }
  function zipMatch(row,zip){
    return !zip||/^\d{5}$/.test(zip)&&typeof row.zip==="string"&&row.zip.slice(0,5)===zip&&/^\d{5}(?:-\d{4})?$/.test(row.zip);
  }
  function compare(rows,{zip="",store="",start=-Infinity,end=Infinity,target=null}={}){
    const filtered=rows.filter(r=>zipMatch(r,zip)&&(!store||String(r.store_id)===store)&&Date.parse(r.day)>=start&&Date.parse(r.day)<=end);
    const groups=new Map();
    for(const row of filtered){if(!groups.has(row.store_id))groups.set(row.store_id,[]);groups.get(row.store_id).push(row);}
    const stores=[...groups].map(([id,points])=>{
      points.sort((a,b)=>a.day.localeCompare(b.day)||a.id-b.id);
      const day=points[points.length-1].day,latest=points.filter(r=>r.day===day);
      return {id,points,day,latest,low:Math.min(...latest.map(r=>r.cents)),high:Math.max(...latest.map(r=>r.cents)),match:Number.isInteger(target)&&target>0&&latest.some(r=>r.cents<=target)};
    }).sort((a,b)=>a.day.localeCompare(b.day)*-1||a.id-b.id);
    return {rows:filtered,stores,matches:stores.filter(s=>s.match)};
  }
  function readPrefill(hash){
    const p=new URLSearchParams(hash.replace(/^#/,"")),code=p.get("gtin"),target=p.get("target");
    return {code:canonical(code)?code:"",target:target&&/^\d+(?:\.\d{1,2})?$/.test(target)&&Number(target)>0&&Number(target)<=1000000?target:""};
  }
  function observedCandidates(rows,query){
    const words=query.toLowerCase().trim().split(/\s+/).filter(Boolean);
    const seen=new Set(),items=[];
    for(const r of rows.slice().sort((a,b)=>String(b.day).localeCompare(String(a.day)))){
      if(!canonical(r.product_code)||!r.product||seen.has(r.gtin)||!words.every(w=>r.product.toLowerCase().includes(w)))continue;
      seen.add(r.gtin);items.push({gtin:r.gtin,code:r.product_code,name:r.product,brand:"",quantity:"",image_url:null,observed_day:r.day});
      if(items.length>=20)break;
    }
    return items;
  }
  function cardLinks(code,label){
    if(!canonical(code))return null;
    const name=String(label||"").replace(/[\x00-\x1f\x7f]/g," ").trim().slice(0,100);
    return {live:"/?"+new URLSearchParams({q:code,exact:"1"}),candidate:name.length>=2?"/?"+new URLSearchParams({q:name,candidate:"1"}):null,watch:"/account.html#"+new URLSearchParams({gtin:code,label:String(label||"").slice(0,120)})};
  }
  function watchPrefill(hash){
    const p=new URLSearchParams(hash.replace(/^#/,"")),code=p.get("gtin");
    if(!canonical(code))return null;
    return {gtin:canonical(code),label:(p.get("label")||"").replace(/[\x00-\x1f\x7f]/g," ").trim().slice(0,120)};
  }
  const api={canonical,zipMatch,compare,readPrefill,observedCandidates,cardLinks,watchPrefill};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.PriceRadarGrocery=api;
})(typeof globalThis!=="undefined"?globalThis:this);