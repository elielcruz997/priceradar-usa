"use strict";
const $=id=>document.getElementById(id);
const money=n=>new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(n/100);
const sample=[
 {source:"Fictional Store A",day:"2026-11-07",cents:21999},{source:"Fictional Store A",day:"2026-11-15",cents:20999},{source:"Fictional Store A",day:"2026-11-29",cents:19999},{source:"Fictional Store A",day:"2026-12-03",cents:18999},{source:"Fictional Store A",day:"2026-12-06",cents:17999},
 {source:"Fictional Store B",day:"2026-11-07",cents:22999},{source:"Fictional Store B",day:"2026-11-15",cents:21999},{source:"Fictional Store B",day:"2026-11-29",cents:20999},{source:"Fictional Store B",day:"2026-12-03",cents:20499},{source:"Fictional Store B",day:"2026-12-06",cents:19499}
];
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
const svg=(tag,attrs={})=>{const n=document.createElementNS("http://www.w3.org/2000/svg",tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));return n;};
function draw(){
 const raw=$("history-target").value, cents=Math.round(Number(raw)*100);
 if(!/^\d+(?:\.\d{1,2})?$/.test(raw)||!Number.isSafeInteger(cents)||cents<1||cents>100000000){
   $("alert-preview").textContent="Enter a valid target price.";return;
 }
 const days=Number($("history-range").value),end=Date.parse("2026-12-06"),start=end-days*86400000;
 const rows=sample.filter(r=>Date.parse(r.day)>=start), data=PriceRadarHistory.analyze(rows,cents);
 const metrics=$("history-metrics");metrics.replaceChildren();
 for(const [label,value] of [["Latest lowest sample price",money(data.lowest)],["Your target",money(cents)],["Fictional stores at target",String(data.matches.length)]]){
   const item=el("div");item.append(el("span",label),el("strong",value));metrics.append(item);
 }
 const chart=svg("svg",{viewBox:"0 0 640 300","aria-hidden":"true",class:"history-svg"});
 const values=rows.map(r=>r.cents),min=Math.floor(Math.min(...values)/1000)*1000,max=Math.ceil(Math.max(...values)/1000)*1000+1000;
 const x=d=>85+(Date.parse(d)-start)/(end-start)*515,y=v=>250-(v-min)/(max-min)*210;
 for(let i=0;i<=4;i++){const value=min+(max-min)*i/4;chart.append(svg("line",{x1:85,y1:y(value),x2:600,y2:y(value),class:"chart-grid"}));const label=svg("text",{x:78,y:y(value)+4,"text-anchor":"end",class:"chart-label"});label.textContent=money(value);chart.append(label);}
 for(const [i,s] of data.series.entries()){
   const cls="series-"+i;chart.append(svg("polyline",{points:s.points.map(p=>x(p.day)+","+y(p.cents)).join(" "),class:cls,fill:"none","stroke-width":3}));
   for(const p of s.points)chart.append(svg("circle",{cx:x(p.day),cy:y(p.cents),r:4,class:cls}));
 }
 if(cents>=min&&cents<=max)chart.append(svg("line",{x1:85,y1:y(cents),x2:600,y2:y(cents),class:"chart-target","stroke-dasharray":"6 5"}));
 for(const [pos,label] of [[85,new Date(start).toISOString().slice(0,10)],[600,"2026-12-06"]]){const n=svg("text",{x:pos,y:280,"text-anchor":pos===85?"start":"end",class:"chart-label"});n.textContent=label;chart.append(n);}
 $("history-chart").replaceChildren(chart);$("history-legend").textContent="Green: Fictional Store A · Blue: Fictional Store B · Dashed: target (when within chart scale)";
 const table=el("table"),head=el("thead"),tr=el("tr");
 for(const h of ["Date","Fictional store","Item price"])tr.append(el("th",h));head.append(tr);table.append(head);
 const body=el("tbody");for(const r of rows.slice().sort((a,b)=>b.day.localeCompare(a.day)||a.source.localeCompare(b.source))){const tr=el("tr");for(const v of [r.day,r.source,money(r.cents)])tr.append(el("td",v));body.append(tr);}table.append(body);$("history-table").replaceChildren(table);
 $("alert-preview").textContent=data.matches.length?"SIMULATED TARGET MATCH: "+data.matches.map(r=>r.source+" at "+money(r.cents)).join("; ")+". No notification was sent.":"SIMULATION: no latest fictional price meets your target. No notification was sent.";
}
$("history-range").addEventListener("change",draw);$("history-target").addEventListener("input",draw);draw();
