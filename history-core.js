"use strict";
(function(root){
  const valid=n=>Number.isSafeInteger(n)&&n>=0&&n<=100000000;
  function analyze(rows,target){
    if(!Array.isArray(rows)||!valid(target)||target===0)throw Error("Invalid preview inputs.");
    const validRows=rows.filter(r=>r&&typeof r.source==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(r.day)&&valid(r.cents));
    const groups=new Map();
    for(const row of validRows){
      if(!groups.has(row.source))groups.set(row.source,[]);
      groups.get(row.source).push(row);
    }
    const series=[...groups].map(([source,points])=>({source,points:points.slice().sort((a,b)=>a.day.localeCompare(b.day))}));
    const latest=series.map(s=>({source:s.source,...s.points[s.points.length-1]}));
    const matches=latest.filter(r=>r.cents<=target);
    return {series,latest,matches,lowest:latest.length?Math.min(...latest.map(r=>r.cents)):null};
  }
  const api={analyze};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.PriceRadarHistory=api;
})(typeof globalThis!=="undefined"?globalThis:this);
