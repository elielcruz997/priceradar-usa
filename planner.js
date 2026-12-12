"use strict";
(function(){
 const $=id=>document.getElementById(id),P=PriceRadarPlanner,G=PriceRadarGrocery;
 const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
 const money=n=>new Intl.NumberFormat("en-US",{style:"currency",currency:"USD",minimumFractionDigits:2,maximumFractionDigits:2}).format(n/100);
 const inputs=(title,opts={})=>{const label=el("label",title),input=el("input");Object.assign(input,opts);label.append(input);return [label,input];};
 const checkbox=title=>{const label=el("label",undefined,"checkbox"),input=el("input");input.type="checkbox";label.append(input,document.createTextNode(" "+title));return [label,input];};
 const button=(title,fn)=>{const b=el("button",title,"secondary");b.type="button";b.addEventListener("click",fn);return b;};
 const lines=[];
 function store(i){return $(i?"store-b":"store-a").value.trim()||"Store "+(i?"B":"A");}
 function add(draft={}){
   if(lines.length>=15)return;
   const node=el("article",undefined,"track planner-line");
   const fields=el("div",undefined,"planner-fields");
   const [labelL,label]=inputs("Product / exact variant",{maxLength:120,value:draft.label||"",placeholder:"e.g. original cereal 12 oz"});
   const [codeL,code]=inputs("UPC / GTIN (optional)",{maxLength:14,inputMode:"numeric",value:draft.code||""});
   const [qtyL,qty]=inputs("Total contents per package",{maxLength:80,value:draft.quantity||"",placeholder:"12 oz"});
   const [countL,count]=inputs("Packages needed",{type:"number",min:"1",max:"99",step:"1",value:"1"});
   const [measureL,verified]=checkbox("I verified the total contents per package");
   const note=el("p","","fine");
   fields.append(labelL,codeL,qtyL,countL);
   const actions=el("div",undefined,"filters");
   const scan=button("Scan UPC",()=>PriceRadarScanner.start(code));
   const remove=button("Remove item",()=>{PriceRadarScanner.stop();lines.splice(lines.indexOf(row),1);node.remove();if(!lines.length)add();draw();});
   const live=el("a","Check barcode offers");live.hidden=true;
   const history=el("a","Check history");history.hidden=true;
   actions.append(scan,remove,live,history);
   node.append(fields,measureL,actions,note);
   const quotes=el("div",undefined,"planner-quotes"), prices=[],confirmed=[],outputs=[],names=[];
   for(let i=0;i<2;i++){
      const box=el("div",undefined,"planner-quote");
      const heading=el("h3",store(i));names.push(heading);
      const [priceL,price]=inputs("USD per package",{type:"text",inputMode:"decimal",maxLength:10,placeholder:"0.00"});
      const [confirmL,confirm]=checkbox("Quote is for this exact package / variant");
      const out=el("p","","fine");prices.push(price);confirmed.push(confirm);outputs.push(out);
      box.append(heading,priceL,confirmL,out);quotes.append(box);
      price.addEventListener("input",()=>{confirm.checked=false;draw();});
   }
   const row={node,label,code,qty,count,verified,prices,confirmed,outputs,names,note,live,history};
   lines.push(row);node.append(quotes);$("planner-lines").append(node);
   for(const input of [label,code,qty])input.addEventListener("input",()=>{verified.checked=false;confirmed.forEach(c=>c.checked=false);draw();});
   count.addEventListener("input",draw);verified.addEventListener("change",draw);confirmed.forEach(c=>c.addEventListener("change",draw));draw();
 }
 function draw(){
   const data=lines.map(r=>{
     const code=r.code.value.trim(),canonical=G.canonical(code),validCode=!code||Boolean(canonical);
     r.note.textContent=code&&!canonical?"Barcode check digit or length is invalid. This line is excluded until corrected.":canonical?"Barcode checksum valid; verify the package on the label.":"No barcode — identity is manually confirmed, not verified by PriceRadar.";
     r.live.hidden=!canonical;r.history.hidden=!canonical;
     if(canonical){r.live.href="/?"+new URLSearchParams({q:canonical,exact:"1"});r.history.href="/history.html#"+new URLSearchParams({gtin:canonical});}
     r.outputs.forEach((out,i)=>{
       r.names[i].textContent=store(i);
       const p=P.cents(r.prices[i].value),u=P.unitPrice(p,r.qty.value,r.verified.checked&&r.confirmed[i].checked&&validCode,$("mass-unit").value,$("volume-unit").value);
       out.textContent=u?P.formatUnitPrice(u)+" · based on your confirmed package":"Unit price not calculated — confirm quote and a supported package quantity.";
     });
     return {label:validCode?r.label.value:"",quantity:r.qty.value,count:r.count.value,prices:r.prices.map(p=>p.value),confirmed:r.confirmed.map(c=>c.checked)};
   });
   const result=P.estimate(data),target=$("planner-totals");target.replaceChildren();
   result.stores.forEach((s,i)=>{const box=el("div");box.append(el("span",store(i)+" · "+s.covered+"/"+data.length+" confirmed lines"),el("strong",s.total===null?"Partial "+money(s.subtotal):money(s.total)));target.append(box);});
   $("planner-result").textContent=result.cheapest===null?"Full comparison unavailable until every line is confirmed at both stores.":result.cheapest==="tie"?"Both entered baskets have the same estimated subtotal.":store(result.cheapest)+" is "+money(result.savings)+" lower on your entered item subtotals (before fees).";
   const fees=["trip-a","trip-b"].map(id=>P.cents($(id).value)),budgetText=$("trip-budget").value.trim(),budget=budgetText?P.cents(budgetText):null;
   const combinedText=$("trip-combined").value.trim(),combined=combinedText?P.cents(combinedText):null;
   const invalid=fees.some(v=>v===null)||(budgetText&&budget===null)||(combinedText&&combined===null);
   const allowSplit=$("trip-split").checked;
   const optimized=invalid?null:P.optimize(data,fees,budget,combined,allowSplit);
   const targetPlan=$("optimizer-plan");targetPlan.replaceChildren();
   const status=$("optimizer-status");
   if(invalid)status.textContent="Enter valid trip costs and budget.";
   else if(!optimized?.best){
     status.textContent="No complete confirmed shopping plan yet.";
     const missing=data.filter(row=>!row.label.trim()||P.count(row.count)===null||!row.prices.some((p,i)=>P.cents(p)!==null&&row.confirmed[i]===true));
     if(missing.length)targetPlan.append(el("p",missing.length+" of "+data.length+" item lines need a valid product, package count and at least one confirmed quote.","fine"));
   }
   else{
     const best=optimized.best;
     status.textContent="Lowest estimated total: "+money(best.total)+" · "+best.used.map(store).join(" + ");
     targetPlan.append(el("p","Items: "+money(best.subtotal)+" · Trip costs: "+money(best.travel)));
     if(optimized.savingsVsSingle!==null)targetPlan.append(el("p","Savings versus best complete single-store plan: "+money(optimized.savingsVsSingle)));
     else targetPlan.append(el("p","No complete single-store plan to compare; savings cannot be calculated."));
     targetPlan.append(el("h3","Complete shopping options"));
     const options=el("ul");
     for(const plan of optimized.plans){
       const difference=plan.total-best.total;
       options.append(el("li",plan.used.map(store).join(" + ")+" — "+money(plan.total)+" (items "+money(plan.subtotal)+", trip "+money(plan.travel)+") · "+(plan===best?"Recommended":difference===0?"Same estimated total":money(difference)+" more")));
     }
     targetPlan.append(options);
     const threshold=optimized.twoStoreBreakEven;
     if(threshold!==null){
       const message=threshold<0?"Even with zero combined trip cost, the two-store plan costs more than the best single-store plan."
         :threshold===0?"A two-store trip only ties the best single-store total if its combined trip cost is zero."
         :"Two-store break-even: "+money(threshold)+" in total trip costs. Below this amount, two stores cost less; at this amount, they tie the best single-store total.";
       targetPlan.append(el("p",message,"fine"));
     }
     if(!optimized.plans.some(p=>p.used.length===2))targetPlan.append(el("p",allowSplit?"No complete two-store option using confirmed identical packages.":"No complete two-store option using separate whole shopping lines.","fine"));
     targetPlan.append(el("p",allowSplit?"Identical confirmed packages may be split across stores; no different-size substitution or route estimate.":"Each item line is purchased entirely at one store; no package splitting or route estimate.","fine"));
     if(optimized.budgetRemaining!==null)targetPlan.append(el("p",money(Math.abs(optimized.budgetRemaining))+(optimized.budgetRemaining>=0?" remaining in budget":" over budget")));
     for(const i of best.used){
       const subtotal=best.allocations.reduce((sum,a,j)=>sum+(a[i]?a[i]*P.cents(data[j].prices[i]):0),0);
       targetPlan.append(el("h3",store(i)+" shopping list — "+money(subtotal)+" in items"));
       const list=el("ul");
       best.allocations.forEach((a,j)=>{if(a[i])list.append(el("li",a[i]+" × "+data[j].label+" — "+store(i)));});
       targetPlan.append(list);
     }
   }
   $("planner-add").disabled=lines.length>=15;
 }
 $("planner-add").addEventListener("click",()=>add());
 $("planner-clear").addEventListener("click",()=>{PriceRadarScanner.stop();$("trip-a").value="0";$("trip-b").value="0";$("trip-combined").value="";$("trip-budget").value="";$("trip-split").checked=false;$("planner-export-status").textContent="";lines.length=0;$("planner-lines").replaceChildren();add();});
 for(const id of ["store-a","store-b"])$(id).addEventListener("input",()=>{const i=id==="store-b"?1:0;lines.forEach(r=>r.confirmed[i].checked=false);draw();});
 for(const id of ["mass-unit","volume-unit"])$(id).addEventListener("change",draw);
 for(const id of ["trip-a","trip-b","trip-combined","trip-budget"])$(id).addEventListener("input",draw);
 $("trip-split").addEventListener("change",draw);
 $("planner-export").addEventListener("click",()=>{
   const value=P.shoppingList(lines.map(r=>({label:r.label.value,quantity:r.qty.value,count:r.count.value})));
   if(!value){$("planner-export-status").textContent="Add a named item first.";return;}
   const url=URL.createObjectURL(new Blob([value+"\n"],{type:"text/plain;charset=utf-8"}));
   const a=el("a");a.href=url;a.download="priceradar-shopping-list.txt";document.body.append(a);a.click();a.remove();
   setTimeout(()=>URL.revokeObjectURL(url),1000);
   $("planner-export-status").textContent="Shopping list export requested. No prices or retailer data included.";
 });
 const draft=P.prefill(location.hash,G.canonical);if(location.hash)history.replaceState(null,"",location.pathname);add(draft||{});
 window.addEventListener("pagehide",()=>{PriceRadarScanner.stop();lines.length=0;$("planner-lines").replaceChildren();$("planner-totals").replaceChildren();$("planner-result").textContent="Plan cleared.";$("optimizer-plan").replaceChildren();$("optimizer-status").textContent="Plan cleared.";$("trip-a").value="0";$("trip-b").value="0";$("trip-combined").value="";$("trip-budget").value="";$("trip-split").checked=false;$("planner-export-status").textContent="";});
 window.addEventListener("pageshow",()=>{if(!lines.length)add();});
})();