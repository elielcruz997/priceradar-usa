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
    if(/^(?:new\s*[-–:]\s*)?open[ -]box$/.test(c))return "open_box";
    if(/^(?:for parts|not working)/.test(c))return "parts";
    if(["used","pre-owned","preowned","like new","very good","good","acceptable"].some(v=>c===v||c.startsWith(v+" ")))return "used";
    if(/refurbished|remanufactured/.test(c))return "refurbished";
    return null;
  }
  const validPrice=n=>Number.isSafeInteger(n)&&n>=0&&n<=100000000;
  const tokens=s=>String(s||"").toLowerCase().match(/[a-z0-9]+/g)||[];
  function relevance(query,title){
    const q=tokens(query), t=new Set(tokens(title));
    // Reject an explicitly different Apple chip or iPhone generation.
    // These are title heuristics, never verified product identities.
    const chips=q.filter(x=>/^m[1-9][0-9]?$/.test(x));
    const actual=[...t].filter(x=>/^m[1-9][0-9]?$/.test(x));
    const iphone=s=>String(s||"").toLowerCase().match(/\biphone\s+(\d{1,2})\b/)?.[1];
    if(chips.length&&actual.length&&!chips.some(x=>actual.includes(x)))return -1;
    if(iphone(query)&&iphone(title)&&iphone(query)!==iphone(title))return -1;
    return [...new Set(q)].reduce((a,x)=>a+(t.has(x)?(/^m\d+$|^\d+(?:gb|tb)$/.test(x)?3:1):0),0);
  }
  function classify(line,o,includeOther=false){
    if(!o||!["ebay","bestbuy","authorized","demo"].includes(o.provider)||o.available===false||!validPrice(o.price_cents))return null;
    const requested=gtin(line.gtin), reported=gtin(o.gtin), c=condition(o.condition);
    if(requested&&reported&&requested!==reported)return null;
    if(c==="parts")return null;
    if(c!==line.condition&&!includeOther)return null;
    const score=requested?0:relevance(line.query,o.title);
    if(score<0)return null;
    const exact=Boolean(requested&&reported===requested&&c===line.condition);
    const total=validPrice(o.shipping_cents)?o.price_cents+o.shipping_cents:null;
    return {offer:o,exact,total,score,conditionMatch:c===line.condition};
  }
  function options(line,includeOther=false){
    return (Array.isArray(line.offers)?line.offers:[]).map(o=>classify(line,o,includeOther)).filter(Boolean)
      .sort((a,b)=>Number(b.exact)-Number(a.exact)||Number(b.conditionMatch)-Number(a.conditionMatch)||b.score-a.score||(a.total??Infinity)-(b.total??Infinity)||a.offer.price_cents-b.offer.price_cents);
  }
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
  function selectionTotals(choices,count){
    const picked=choices.filter(Boolean);
    const itemSubtotal=picked.reduce((a,c)=>a+c.offer.price_cents,0);
    const knownShipping=picked.reduce((a,c)=>a+(validPrice(c.offer.shipping_cents)?c.offer.shipping_cents:0),0);
    const unknownShipping=picked.filter(c=>!validPrice(c.offer.shipping_cents)).length;
    return {count:picked.length,itemSubtotal,knownShipping,unknownShipping,total:picked.length===count&&count>0&&!unknownShipping?itemSubtotal+knownShipping:null};
  }
  const api={gtin,condition,compare,options,relevance,selectionTotals};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  else root.PriceRadarBasket=api;
})(typeof globalThis!=="undefined"?globalThis:this);
