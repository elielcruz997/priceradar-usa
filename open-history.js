"use strict";
(function(){
 const $=id=>document.getElementById(id);
 const money=n=>new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(n/100);
 const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
 const svg=(tag,attrs={})=>{const n=document.createElementNS("http://www.w3.org/2000/svg",tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));return n;};
 let dataset=null,busy=false,catalog=null,catalogBusy=false,photoBusy=false;
 const storeLabel=r=>r.store+" · "+[r.city,r.zip].filter(Boolean).join(" ")+" · Store "+r.store_id;
 function reset(){
   dataset=null;$("open-result").hidden=true;$("open-discovery").replaceChildren();$("open-chart").replaceChildren();$("open-table").replaceChildren();$("open-match").textContent="";
 }
 async function load(code){
   if(busy)return;busy=true;reset();
   $("open-search").disabled=true;$("open-sample").disabled=true;
   $("open-status").textContent="Checking the open dataset…";
   try{
     const res=await fetch("/api/open-history?"+new URLSearchParams(code?{gtin:code}:{sample:"1"}),{cache:"no-store"});
     if(!res.ok){const err=await res.json().catch(()=>({}));throw Error(err.error||"Open Prices lookup unavailable. Try again later.");}
     const data=await res.json();
     if(!Array.isArray(data.rows)||data.license!=="ODbL 1.0")throw Error("Unexpected data format.");
     const note=data.partial?" Results may be incomplete (bounded dataset query).":"";
     $("open-status").textContent=data.rows.length+" eligible US observations returned."+note;
     if(!data.rows.length){$("open-status").textContent="No eligible US unit-price observations returned. Coverage is limited; this does not establish that the product is unavailable."+note;return;}
     if(!code){
       const products=new Map();
       for(const r of data.rows)if(!products.has(r.gtin))products.set(r.gtin,r);
       const list=el("ul");
       for(const r of [...products.values()].slice(0,20)){
         const li=el("li"), button=el("button","Use barcode "+r.product_code,"secondary");
         button.type="button";button.addEventListener("click",()=>{$("open-code").value=r.product_code;$("open-code").focus();$("open-status").textContent="Barcode selected. Click Find price history to search.";});
         li.append(el("p",r.product+" · "+r.day+" · "+money(r.cents)),button);list.append(li);
       }
       $("open-discovery").append(el("h3","Recent contributed sample products"),list);return;
     }
     dataset=data;
     $("open-product").textContent=data.rows[0].product+" · GTIN "+data.rows[0].gtin;
     const stores=new Map(data.rows.map(r=>[String(r.store_id),r]));
     $("open-store").replaceChildren();
     const all=el("option","All returned locations");all.value="";$("open-store").append(all);
     for(const [id,r] of stores){const option=el("option",storeLabel(r));option.value=id;$("open-store").append(option);}
     $("open-result").hidden=false;draw();
   }catch(e){$("open-status").textContent=e.message;}
   finally{busy=false;$("open-search").disabled=false;$("open-sample").disabled=false;}
 }
 function draw(){
   if(!dataset)return;
   const end=Date.parse(dataset.retrieved_on+"T00:00:00Z");
   const start=end-Number($("open-range").value)*86400000;
   const zip=$("open-zip").value.trim();
   const raw=$("open-target").value,cents=Math.round(Number(raw)*100);
   const valid=/^\d+(?:\.\d{1,2})?$/.test(raw)&&Number.isSafeInteger(cents)&&cents>0&&cents<=100000000;
   const result=PriceRadarGrocery.compare(dataset.rows,{zip,store:$("open-store").value,start,end,target:valid?cents:null});
   const rows=result.rows.slice().sort((a,b)=>a.day.localeCompare(b.day)||a.id-b.id);
   $("open-chart").replaceChildren();$("open-table").replaceChildren();$("open-metrics").replaceChildren();
   $("open-match").textContent="";
   $("open-store-summary").replaceChildren();$("open-chart-legend").replaceChildren();$("open-sparsity").textContent="";
   if(zip&&!/^\d{5}$/.test(zip)){$("open-match").textContent="Enter a five-digit US ZIP.";return;}
   if(!rows.length){$("open-match").textContent="No returned observations match these filters. Try another ZIP, store or range. This is not a stock check.";return;}
   const latestDay=rows[rows.length-1].day;
   const dateCount=new Set(rows.map(r=>r.day)).size;
   $("open-sparsity").textContent=rows.length+" observation(s) across "+result.stores.length+" location(s). "+(dateCount===1?"Only one observed date; no trend can be inferred.":"Dates may differ between stores; not a current price ranking.");
   const summary=el("table"),sh=el("thead"),sr=el("tr");
   for(const h of ["Location","Latest recorded date","Recorded price(s)","Target check"])sr.append(el("th",h));sh.append(sr);summary.append(sh);
   const sb=el("tbody");
   for(const st of result.stores){const tr=el("tr");for(const v of [storeLabel(st.latest[0]),st.day,st.low===st.high?money(st.low):money(st.low)+"–"+money(st.high),valid?(st.match?"Historical match":"Not reached"):"—"])tr.append(el("td",v));sb.append(tr);}
   summary.append(sb);const wrap=el("div",undefined,"table-wrap");wrap.append(summary);$("open-store-summary").append(wrap);
   const amounts=rows.map(r=>r.cents);
   const low=Math.min(...amounts),high=Math.max(...amounts);
   for(const [label,value] of [["Lowest observed",money(low)],["Highest observed",money(high)],["Latest observation date",latestDay]]){
     const n=el("div");n.append(el("span",label),el("strong",value));$("open-metrics").append(n);
   }
   const min=Math.max(0,low-Math.max(25,Math.round((high-low)*.15))),max=high+Math.max(25,Math.round((high-low)*.15));
   const chart=svg("svg",{viewBox:"0 0 640 300","aria-hidden":"true",class:"history-svg"});
   const x=d=>90+(Date.parse(d)-start)/(end-start)*500,y=v=>250-(v-min)/(max-min)*205;
   for(let i=0;i<=4;i++){const value=min+(max-min)*i/4;chart.append(svg("line",{x1:90,y1:y(value),x2:590,y2:y(value),class:"chart-grid"}));const label=svg("text",{x:82,y:y(value)+4,"text-anchor":"end",class:"chart-label"});label.textContent=money(Math.round(value));chart.append(label);}
   const palette=["#16836a","#4779bf","#b45d24","#8d4db3","#a33155","#637023","#007f94","#775a48"];
   const chartStores=result.stores.slice(0,8);
   chartStores.forEach((st,i)=>{
     const color=palette[i];
     const legend=el("p",(i+1)+". "+storeLabel(st.latest[0]));$("open-chart-legend").append(legend);
     for(const r of st.points){
       const point=svg("circle",{cx:x(r.day),cy:y(r.cents),r:5,stroke:color,"stroke-width":2,fill:r.discounted?"white":color});
       const tip=svg("title");tip.textContent=storeLabel(r)+" · "+r.day+" · "+money(r.cents)+(r.discounted?" · discounted":"");point.append(tip);chart.append(point);
       const label=svg("text",{x:x(r.day)+7,y:y(r.cents)-7,fill:color,class:"chart-label"});label.textContent=String(i+1);chart.append(label);
     }
   });
   if(result.stores.length>8)$("open-chart-legend").append(el("p","Chart shows up to eight locations; all returned locations remain in the tables. Select a location for its own chart."));
   for(const [pos,label] of [[90,new Date(start).toISOString().slice(0,10)],[590,dataset.retrieved_on]]){const n=svg("text",{x:pos,y:280,"text-anchor":pos===90?"start":"end",class:"chart-label"});n.textContent=label;chart.append(n);}
   if(valid&&cents>=min&&cents<=max)chart.append(svg("line",{x1:90,y1:y(cents),x2:590,y2:y(cents),class:"chart-target","stroke-dasharray":"6 5"}));
   $("open-chart").append(chart,el("p","Numbered dots identify store locations. Hollow dots are discounted observations. Dashed line: target when in scale. No interpolation.","fine"));
   if(valid){
     $("open-match").textContent=result.matches.length?"Historical target match: "+result.matches.length+" location(s) had a price at or below "+money(cents)+" on their own latest recorded day. Dates can differ. Not a current offer. No notification sent.":"No location met "+money(cents)+" on its latest recorded day in this range. No notification sent.";
   }else $("open-match").textContent=raw?"Enter a valid target price.":"Enter an optional target to compare with the latest recorded day.";
   const table=el("table"),head=el("thead"),tr=el("tr");
   for(const h of ["Date","Store location","Observed unit price","Price type"])tr.append(el("th",h));head.append(tr);table.append(head);
   const body=el("tbody");for(const r of rows.slice().reverse()){const tr=el("tr");for(const v of [r.day,storeLabel(r),money(r.cents),r.discounted?"Discounted":"Regular"])tr.append(el("td",v));body.append(tr);}table.append(body);$("open-table").append(table);
 }
 $("open-form").addEventListener("submit",e=>{e.preventDefault();load($("open-code").value.trim());});
 $("open-sample").addEventListener("click",()=>load(null));
 for(const id of ["open-store","open-range"])$(id).addEventListener("change",draw);
 $("open-target").addEventListener("input",draw);$("open-zip").addEventListener("input",draw);
 $("open-download").addEventListener("click",()=>{
   if(!dataset)return;
   const url=URL.createObjectURL(new Blob([JSON.stringify(dataset,null,2)],{type:"application/json"}));
   const a=el("a");a.href=url;a.download="open-prices-observations-odbl.json";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
 });
 function renderCatalog(){
   $("catalog-results").replaceChildren();
   if(!catalog)return;
   for(const p of catalog.items){
     const card=el("article",undefined,"track");
     card.append(el("h3",p.name),el("p",[p.brand,p.quantity,p.code,p.observed_day?"Observed "+p.observed_day:""].filter(Boolean).join(" · "),"fine"));
     if(p.product_url){const source=el("a","View USDA record","fine");source.href=p.product_url;source.target="_blank";source.rel="noopener noreferrer";card.append(source);}
     const links=PriceRadarGrocery.cardLinks(p.code,p.product_url?p.name:"");
     if(!links)continue;
     const photo=el("button","Show product photo","secondary");photo.type="button";
     const photoPanel=el("div",undefined,"catalog-photo-panel");
     photo.addEventListener("click",async()=>{
       if(photoBusy){photoPanel.textContent="Another photo request is running.";return;}
       photoBusy=true;photo.disabled=true;photoPanel.textContent="Checking exact barcode…";
       try{
         const res=await fetch("/api/grocery-photo?"+new URLSearchParams({gtin:p.code}),{cache:"no-store"});
         const data=await res.json();
         if(!res.ok)throw Error(data.error||"Photo temporarily unavailable.");
         if(data.gtin!==PriceRadarGrocery.canonical(p.code)||!data.image_url){photoPanel.textContent="No verified packaging photo found for this barcode.";return;}
         const image=el("img");image.className="catalog-photo";image.alt=p.name+" packaging (check size and label)";image.referrerPolicy="no-referrer";
         const credit=el("a",data.credit+" · original product page","fine");credit.href=data.source_url;credit.target="_blank";credit.rel="noopener noreferrer";
         const license=el("a","CC BY-SA 3.0","fine");license.href=data.license_url;license.target="_blank";license.rel="noopener noreferrer";
         photoPanel.replaceChildren(image,credit,el("span"," · "),license);
         image.addEventListener("error",()=>{photoPanel.textContent="Photo could not be loaded.";});
         image.src=data.image_url;
       }catch(error){photoPanel.textContent=error.message;}finally{photoBusy=false;photo.disabled=false;}
     });card.append(photo,photoPanel);
     if(p.observed_day)card.append(el("p","Historical observation recorded "+p.observed_day+" · Open Prices (ODbL)","fine"));
     const live=el("a","Check current offers by barcode","fine");live.href=links.live;card.append(live);
     if(links.candidate){const other=el("a","Search by name (possible matches)","fine");other.href=links.candidate;card.append(other);}
     const plan=el("a","Plan grocery costs","fine");plan.href="/planner.html#"+new URLSearchParams({gtin:p.code,label:p.product_url?p.name:"",quantity:p.product_url?p.quantity:""});card.append(plan);
     const save=el("a","Save a personal target","fine");save.href=links.watch;card.append(save);
     const pick=el("button","Select barcode for history","secondary");pick.type="button";pick.addEventListener("click",()=>{reset();$("open-code").value=p.code;$("open-code").focus();$("open-status").textContent="Selected "+p.name+". Click Find price history to check observations.";});card.append(pick);$("catalog-results").append(card);
   }
 }
 $("catalog-form").addEventListener("submit",async e=>{
   e.preventDefault();if(catalogBusy)return;catalogBusy=true;catalog=null;renderCatalog();$("catalog-search").disabled=true;$("catalog-status").textContent="Searching the local USDA product index…";
   try{
     const res=await fetch("/api/grocery-catalog?"+new URLSearchParams({q:$("catalog-query").value.trim()}),{cache:"no-store"});
     if(!res.ok){const err=await res.json().catch(()=>({}));throw Error(err.error||"Catalog temporarily unavailable. Try recent observations instead.");}
     const data=await res.json();if(!Array.isArray(data.items)||data.license!=="CC0 1.0")throw Error("Unexpected catalog response.");
     catalog=data;$("catalog-status").textContent=data.items.length+" candidate product(s) from "+data.catalog_count.toLocaleString("en-US")+" indexed US products (USDA "+data.release+"). Select the exact barcode and package size; historical coverage is not guaranteed.";renderCatalog();
   }catch(error){$("catalog-status").textContent=error.message;}finally{catalogBusy=false;$("catalog-search").disabled=false;}
 });
 $("catalog-observed").addEventListener("click",async()=>{
   if(catalogBusy)return;
   const query=$("catalog-query").value.trim();
   if(query.length===1||query.length>80){$("catalog-status").textContent="Enter at least two characters or leave blank to browse.";return;}
   catalogBusy=true;catalog=null;renderCatalog();$("catalog-search").disabled=true;$("catalog-observed").disabled=true;
   $("catalog-status").textContent="Searching recent contributed observations…";
   try{
     const res=await fetch("/api/open-history?sample=1",{cache:"no-store"});
     if(!res.ok)throw Error("Recent observations unavailable. Try again later.");
     const data=await res.json();
     if(!Array.isArray(data.rows)||data.license!=="ODbL 1.0")throw Error("Unexpected Open Prices response.");
     catalog={items:PriceRadarGrocery.observedCandidates(data.rows,query)};
     $("catalog-status").textContent=catalog.items.length+" products with recorded observations among "+data.rows.length+" recent US records. Not current offers or full coverage.";
     renderCatalog();
   }catch(error){$("catalog-status").textContent=error.message;}finally{catalogBusy=false;$("catalog-search").disabled=false;$("catalog-observed").disabled=false;}
 });
 const prefill=PriceRadarGrocery.readPrefill(location.hash);
 if(prefill.code){$("open-code").value=prefill.code;$("open-target").value=prefill.target;$("open-status").textContent="Saved barcode and target prefilled. Click Find price history to check historical observations.";history.replaceState(null,"",location.pathname);}
 window.addEventListener("pagehide",()=>{reset();catalog=null;renderCatalog();});
})();
