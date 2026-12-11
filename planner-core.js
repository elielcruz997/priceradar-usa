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
    const m=s.match(/^(\d{1,6}(?:\.\d{1,3})?)\s*(fl\s*oz|fluid ounces?|onz|oz|ounces?|lb|lbs|pounds?|g|grm|kg|ml|l|gal|gallons?|qt|quarts?|pt|pints?|ct|count|items?)$/);
    if(!m)return null;
    const n=Number(m[1]),u=m[2];
    if(!Number.isFinite(n)||n<=0)return null;
    if(/^(?:ct|count|items?)$/.test(u))return Number.isSafeInteger(n)?{dimension:"count",base:n,unit:"item"}:null;
    if(/^(?:fl\s*oz|fluid ounces?|ml|l|gal|gallons?|qt|quarts?|pt|pints?)$/.test(u))return {dimension:"volume",base:n*(u==="ml"?1:u==="l"?1000:/^(?:gal|gallons?)$/.test(u)?3785.411784:/^(?:qt|quarts?)$/.test(u)?946.352946:/^(?:pt|pints?)$/.test(u)?473.176473:29.5735295625),unit:"fl oz"};
    return {dimension:"mass",base:n*(u==="kg"?1000:/^(?:lb|lbs|pounds?)$/.test(u)?453.59237:/^(?:g|grm)$/.test(u)?1:28.349523125),unit:"oz"};
  }
  function unitPrice(price,quantity,confirmed,basis,volumeBasis="fl oz"){
    if(!validCents(price)||confirmed!==true)return null;
    const m=measure(quantity);if(!m)return null;
    const unit=m.dimension==="mass"?(basis==="lb"?"lb":basis==="kg"?"kg":"oz")
      :m.dimension==="volume"?(volumeBasis==="gal"?"gal":volumeBasis==="l"?"l":"fl oz"):"item";
    const scale={"lb":453.59237,"kg":1000,"oz":28.349523125,"gal":3785.411784,"l":1000,"fl oz":29.5735295625,"item":1}[unit];
    return {cents:price*scale/m.base,unit};
  }
  function formatUnitPrice(value){
    if(!value||!Number.isFinite(value.cents)||value.cents<0)return null;
    // Do not display a positive unit cost as free when it is below one cent.
    if(value.cents>0&&value.cents<1)return "Less than $0.01 / "+value.unit;
    return new Intl.NumberFormat("en-US",{style:"currency",currency:"USD",minimumFractionDigits:2,maximumFractionDigits:4}).format(value.cents/100)+" / "+value.unit;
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
  // Enumerate the three possible store sets, charging each visited store once.
  // A plan requires a confirmed quote for every line; incomplete plans never win.
  function optimize(rows,tripFees,budget=null,combinedTripFee=null,allowSplit=false){
    if(!Array.isArray(rows)||!rows.length||rows.length>15||!Array.isArray(tripFees)||tripFees.length!==2||!tripFees.every(validCents)||(combinedTripFee!==null&&!validCents(combinedTripFee)))return null;
    const quantities=rows.map(row=>count(row.count));
    const values=rows.map(row=>{
      const n=count(row.count);
      return [0,1].map(i=>{
        const p=cents(row.prices[i]);
        return n!==null&&p!==null&&row.confirmed[i]===true&&String(row.label||"").trim()?n*p:null;
      });
    });
    const plans=[];
    for(const mask of [1,2,3]){
      const choices=values.map(prices=>{
        const eligible=[0,1].filter(i=>(mask&(1<<i))&&prices[i]!==null);
        return eligible.sort((a,b)=>prices[a]-prices[b]||a-b)[0]??null;
      });
      if(choices.some(i=>i===null))continue;
      const allocations=choices.map((i,j)=>i===0?[quantities[j],0]:[0,quantities[j]]);
      // If greedy choices use one store, move the cheapest eligible whole line
      // (default) or one identical package (explicit opt-in). All move penalties
      // are nonnegative, so a single minimum-cost move is optimal.
      if(mask===3&&choices.every(i=>i===choices[0])){
        if(allowSplit===true?quantities.reduce((a,b)=>a+b,0)<2:choices.length<2)continue;
        const from=choices[0],to=1-from;
        const candidates=values.map((p,j)=>({j,penalty:p[to]===null?Infinity:(p[to]-p[from])/(allowSplit===true?quantities[j]:1)}))
          .filter(c=>Number.isFinite(c.penalty)).sort((a,b)=>a.penalty-b.penalty||a.j-b.j);
        if(!candidates.length)continue;
        const j=candidates[0].j,moved=allowSplit===true?1:quantities[j];
        allocations[j][from]-=moved;allocations[j][to]+=moved;
        if(!allocations[j][from])choices[j]=to;
      }
      const used=[0,1].filter(i=>allocations.some(a=>a[i]>0));
      if(used.reduce((m,i)=>m|(1<<i),0)!==mask)continue;
      const subtotal=allocations.reduce((s,a,j)=>s+a.reduce((sum,n,i)=>sum+(n?n*(values[j][i]/quantities[j]):0),0),0);
      const travel=used.length===2&&combinedTripFee!==null?combinedTripFee:used.reduce((s,i)=>s+tripFees[i],0);
      plans.push({choices,allocations,used,subtotal,travel,total:subtotal+travel});
    }
    plans.sort((a,b)=>a.total-b.total||a.used.length-b.used.length||a.used[0]-b.used[0]);
    const best=plans[0]??null, single=plans.find(p=>p.used.length===1)??null;
    // Compare total single-store cost with two-store items alone.
    // Negative means even a free combined trip cannot match the single-store total.
    const two=plans.find(p=>p.used.length===2)??null;
    const twoStoreBreakEven=single&&two?single.total-two.subtotal:null;
    return {best,plans,twoStoreBreakEven,savingsVsSingle:best&&single?single.total-best.total:null,
            budgetRemaining:best&&validCents(budget)?budget-best.total:null};
  }
  // Export only user-entered shopping-list fields, never fetched offers or prices.
  function shoppingList(rows){
    return rows.filter(r=>String(r.label||"").trim()&&count(r.count)!==null).map(r=>{
      const clean=(s,n)=>String(s||"").replace(/[\x00-\x1f\x7f]/g," ").trim().slice(0,n);
      return count(r.count)+" × "+clean(r.label,120)+(clean(r.quantity,80)?" — "+clean(r.quantity,80):"");
    }).join("\n");
  }
  const api={cents,count,measure,unitPrice,formatUnitPrice,estimate,prefill,optimize,shoppingList};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.PriceRadarPlanner=api;
})(typeof globalThis!=="undefined"?globalThis:this);