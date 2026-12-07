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
  function category(query,requested="auto"){
    if(requested!=="auto")return requested;
    const q=String(query||"").toLowerCase();
    if(accessory(q)||/\b(?:case|cover|charger|battery|adapter|cable|replacement screen)\s*$/.test(q))return "accessories";
    if(/\b(?:iphone|smartphone|pixel\s+\d|galaxy\s+s\d|cell phone)\b/.test(q))return "phones";
    if(/\b(?:macbook|laptop|notebook computer|chromebook|thinkpad)\b/.test(q))return "laptops";
    return "all";
  }
  function accessory(title){
    const t=String(title||"").toLowerCase();
    return /\b(?:back glass|rear glass|screen protector|replacement (?:screen|display|battery|keyboard|housing|glass|part|camera)|protective case|phone case|charging cable|flex cable|digitizer|logic board|motherboard|dummy phone|empty box|box only|parts only|for parts|not working)\b/.test(t)
      || /^(?:(?:new|genuine|original|oem|apple)\s+)*(?:case|cover|charger|battery|screen|display|glass|housing|adapter|keyboard|cable|camera module|repair kit)\b/.test(t)
      || /\b(?:case|cover|charger|battery|screen|display|housing|glass|adapter|keyboard|cable|repair kit)\s+(?:for|compatible with|fits)\b/.test(t)
      || /\b(?:iphone|macbook|galaxy|pixel)\b.*\b(?:case|cover|charger|screen protector|replacement battery|adapter|cable)\s*$/.test(t)&&!/\b(?:with|includes|including|and)\s+(?:a\s+)?(?:case|cover|charger|adapter|cable)\s*$/.test(t);
  }
  function specValues(value,unit){
    const s=String(value||"").toLowerCase();
    if(unit==="ram")return [...s.matchAll(/\b(\d+)\s*gb\s*(?:ram|memory|unified memory)\b|\b(?:ram|unified memory|memory)\s*[:=]?\s*(\d+)\s*gb\b/g)].map(m=>Number(m[1]||m[2]));
    if(unit==="storage")return [...s.matchAll(/\b(\d+)\s*(gb|tb)\s*(?:ssd|storage|rom|hdd)\b|\b(?:ssd|storage|rom|hdd)\s*[:=]?\s*(\d+)\s*(gb|tb)\b/g)].map(m=>Number(m[1]||m[3])*((m[2]||m[4])==="tb"?1024:1));
    return [...s.matchAll(/\b(\d{1,2}(?:\.\d+)?)\s*[-–]?\s*(?:inch(?:es)?\b|["″])/g)].map(m=>Number(m[1]));
  }
  function phoneModel(value){
    const m=String(value||"").toLowerCase().match(/\biphone\s+(\d{1,2})\s*(pro\s+max|pro|max|plus|mini|e\b)?/);
    return m?{generation:m[1],variant:(m[2]||"").replace(/\s+/g," ")}:null;
  }
  function relevance(query,title,requested="auto"){
    const q=tokens(query), t=new Set(tokens(title)), cat=category(query,requested);
    if(["phones","laptops","electronics"].includes(cat)&&accessory(title))return -1;
    const expected=phoneModel(query), actualPhone=phoneModel(title);
    if(expected&&actualPhone&&expected.generation===actualPhone.generation&&expected.variant&&actualPhone.variant!==expected.variant)return -1;
    if(cat==="phones"&&expected&&!actualPhone)return -1;
    if(cat==="laptops"&&q.includes("macbook")&&!t.has("macbook"))return -1;
    if(q.includes("macbook")&&q.includes("air")&&t.has("pro")&&!t.has("air"))return -1;
    for(const unit of ["ram","storage","screen"]){
      const wanted=specValues(query,unit), actual=specValues(title,unit);
      if(wanted.length&&actual.length&&!wanted.some(x=>actual.some(y=>unit==="screen"?Math.abs(x-y)<0.7:x===y)))return -1;
    }
    // Phone capacities often appear without a storage label.
    if(cat==="phones"){
      const capacities=s=>[...String(s||"").toLowerCase().matchAll(/\b(\d+)\s*(gb|tb)\b/g)].map(m=>Number(m[1])*(m[2]==="tb"?1024:1));
      const wanted=capacities(query), actual=capacities(title);
      if(wanted.length&&actual.length&&!wanted.some(x=>actual.includes(x)))return -1;
    }
    // Reject an explicitly different Apple chip or iPhone generation.
    // These are title heuristics, never verified product identities.
    const chips=q.filter(x=>/^m[1-9][0-9]?$/.test(x));
    const actual=[...t].filter(x=>/^m[1-9][0-9]?$/.test(x));
    const iphone=s=>String(s||"").toLowerCase().match(/\biphone\s+(\d{1,2})\b/)?.[1];
    if(chips.length&&actual.length&&!chips.some(x=>actual.includes(x)))return -1;
    if(iphone(query)&&iphone(title)&&iphone(query)!==iphone(title))return -1;
    return [...new Set(q)].reduce((a,x)=>a+(t.has(x)?(/^m\d+$|^\d+(?:gb|tb)$/.test(x)?3:1):0),0);
  }
  function carrier(title){
    const t=String(title||"").toLowerCase();
    // Contradictory claims stay unknown; never infer unlocked from a carrier name.
    const unlocked=/\b(?:factory |fully |sim |network )?unlocked\b/.test(t)&&!/\b(?:not|never)\s+unlocked\b|\b(?:unlocked only after|can be unlocked|unlockable)\b/.test(t);
    const locked=/\b(?:carrier|network|sim)[ -]locked\b|\blocked\b|\b(?:not|never)\s+unlocked\b/.test(t);
    const hits=[["att",/\b(?:at\s*&\s*t|att)\b/],["verizon",/\bverizon\b/],["tmobile",/\bt[ -]?mobile\b/]].filter(x=>x[1].test(t)).map(x=>x[0]);
    const restricted=/\bonly\b|\b(?:carrier|network|sim)[ -]locked\b|\blocked\b|\b(?:not|never)\s+unlocked\b/.test(t);
    if(unlocked&&!locked&&!restricted)return "unlocked";
    if(!unlocked&&restricted&&hits.length===1)return hits[0];
    if(!unlocked&&locked)return "locked_other";
    return "unknown";
  }
  function matchesFilters(line,o){
    const filters=line.filters||{}, title=String(o.title||""), t=title.toLowerCase(), cat=category(line.query,line.category||"auto");
    if(filters.carrier&&carrier(title)!==filters.carrier)return false;
    if(filters.ram&&!specValues(title,"ram").includes(Number(filters.ram)))return false;
    if(filters.storage){
      const values=cat==="phones"?[...t.matchAll(/\b(\d+)\s*(gb|tb)\b/g)].map(m=>Number(m[1])*(m[2]==="tb"?1024:1)):specValues(title,"storage");
      if(!values.includes(Number(filters.storage)))return false;
    }
    if(filters.screen&&!specValues(title,"screen").some(v=>Math.abs(v-Number(filters.screen))<(cat==="laptops"&&Number.isInteger(Number(filters.screen))?0.65:0.11)))return false;
    if(filters.color){
      const wanted=String(filters.color).toLowerCase();
      const colors={
        black:/\b(?:black|space black|midnight)\b/,white:/\b(?:white|starlight)\b/,silver:/\bsilver\b/,
        blue:/\b(?:blue|sky blue|navy)\b/,gray:/\b(?:gr[ae]y|graphite|space gr[ae]y)\b/,
        natural:/\bnatural titanium\b/,gold:/\b(?:gold|desert titanium)\b/,pink:/\bpink\b/,green:/\bgreen\b/
      };
      if(!colors[wanted]||!colors[wanted].test(t))return false;
    }
    return true;
  }
  function ambiguousVariant(title){
    const t=String(title||"").toLowerCase();
    return /\b(?:choose|select|pick)\s+(?:your\s+)?(?:size|capacity|variant|color|colour|quantity)\b|\b(?:assorted|random)\s+(?:flavo[u]?rs?|sizes?|colors?|colours?)\b|\b\d+(?:\.\d+)?\s*(?:gb|tb|fl\s*oz|oz|lb|kg|g|ml|l|ct)?\s*(?:\/|\bor\b)\s*\d+(?:\.\d+)?\s*(?:gb|tb|fl\s*oz|oz|lb|kg|g|ml|l|ct)\b/.test(t);
  }
  function classify(line,o,includeOther=false){
    if(!o||!["ebay","bestbuy","authorized","demo"].includes(o.provider)||o.available===false||!validPrice(o.price_cents))return null;
    if(ambiguousVariant(o.title)||!matchesFilters(line,o))return null;
    const requested=gtin(line.gtin), reported=gtin(o.gtin), c=condition(o.condition);
    if(requested&&reported&&requested!==reported)return null;
    if(c==="parts")return null;
    if(c!==line.condition&&!includeOther)return null;
    const cat=category(line.query,line.category||"auto");
    if(["phones","laptops","electronics"].includes(cat)&&accessory(o.title))return null;
    const score=requested?0:relevance(line.query,o.title,cat);
    if(score<0)return null;
    const exact=Boolean(requested&&reported===requested&&c===line.condition);
    const total=validPrice(o.shipping_cents)?o.price_cents+o.shipping_cents:null;
    return {offer:o,exact,total,score,conditionMatch:c===line.condition};
  }
  function options(line,includeOther=false,sort="relevance"){
    return (Array.isArray(line.offers)?line.offers:[]).map(o=>classify(line,o,includeOther)).filter(Boolean)
      .sort((a,b)=>Number(b.exact)-Number(a.exact)||Number(b.conditionMatch)-Number(a.conditionMatch)||(sort==="price"?a.offer.price_cents-b.offer.price_cents:sort==="total"?(a.total??Infinity)-(b.total??Infinity):b.score-a.score)||(a.total??Infinity)-(b.total??Infinity)||a.offer.price_cents-b.offer.price_cents);
  }
  function compare(lines){
    const providers=new Set(), each=[];
    for(const line of lines){
      const candidates=new Map();
      for(const o of (Array.isArray(line.offers)?line.offers:[])){
        const match=classify(line,o);
        if(!match||!match.exact||match.total===null)continue;
        const total=match.total;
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
  const api={gtin,condition,compare,options,relevance,selectionTotals,category,accessory,carrier,matchesFilters,ambiguousVariant};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  else root.PriceRadarBasket=api;
})(typeof globalThis!=="undefined"?globalThis:this);
