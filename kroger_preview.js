"use strict";
const $=id=>document.getElementById(id);
let stores=[], sequence=0;
function clearProducts(){sequence++;$("results").replaceChildren();$("product-status").textContent="";}
function money(cents){return Number.isSafeInteger(cents)&&cents>0?new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(cents/100):"Not reported";}
function addFact(dl,label,value){const dt=document.createElement("dt"),dd=document.createElement("dd");dt.textContent=label;dd.textContent=value;dl.append(dt,dd);}
async function get(path,params){const r=await fetch(path+"?"+new URLSearchParams(params),{cache:"no-store"});if(!r.ok)throw Error("Sample request unavailable.");return r.json();}
$("store-form").addEventListener("submit",async e=>{
 e.preventDefault();clearProducts();stores=[];$("store").replaceChildren();$("product-form").hidden=true;
 const stamp=sequence,zip=$("zip").value.trim();
 if(!/^[0-9]{5}$/.test(zip)){$("store-status").textContent="Enter a five-digit US ZIP code.";$("zip").setAttribute("aria-invalid","true");$("zip").focus();return;}
 $("zip").removeAttribute("aria-invalid");$("store-status").textContent="Finding fictional stores…";
 try{const rows=await get("/fixtures/locations",{zip});if(stamp!==sequence)return;stores=rows;
 const placeholder=new Option("Select a store","");placeholder.disabled=true;placeholder.selected=true;$("store").add(placeholder);
 for(const row of rows)$("store").add(new Option(row.name+" — "+row.zip,row.location_id));
 $("store-status").textContent=rows.length?rows.length+" fictional stores found. Choose one.":"No fictional stores for this ZIP.";
 $("product-form").hidden=!rows.length;if(rows.length)$("store").focus();
 }catch(_){if(stamp===sequence)$("store-status").textContent="Sample stores unavailable.";}
});
$("zip").addEventListener("input",()=>{$("zip").removeAttribute("aria-invalid");clearProducts();$("product-form").hidden=true;stores=[];$("store").replaceChildren();$("store-status").textContent="Find stores for the edited ZIP."});
$("store").addEventListener("change",clearProducts);
$("term").addEventListener("input",clearProducts);
$("product-form").addEventListener("submit",async e=>{
 e.preventDefault();clearProducts();const stamp=sequence,store=stores.find(s=>s.location_id===$("store").value),term=$("term").value.trim();
 if(!store){$("product-status").textContent="Select a sample store.";$("store").focus();return;}
 if(term.length<3||term.split(/\s+/).length>8){$("product-status").textContent="Enter at least three characters and up to eight words.";$("term").focus();return;}
 $("product-status").textContent="Finding fictional products…";
 try{const rows=await get("/fixtures/products",{store:store.location_id,term});if(stamp!==sequence)return;
 for(const row of rows){const card=document.createElement("article"),h=document.createElement("h3"),dl=document.createElement("dl");h.textContent=row.title;card.append(h,dl);
 addFact(dl,"Store",store.name);addFact(dl,"Package",row.size||"Not reported");addFact(dl,"Sold by",row.sold_by||"Not reported");addFact(dl,"Regular price",money(row.regular_cents));addFact(dl,"Promotional price (eligibility unverified)",money(row.promo_cents));if(row.sold_by==="weight")addFact(dl,"Estimated price per unit",money(row.regular_unit_estimate_cents));
 addFact(dl,"Stock",({HIGH:"High",LOW:"Low",TEMPORARILY_OUT_OF_STOCK:"Temporarily out of stock"})[row.stock_level]||"Not reported");addFact(dl,"Sold in store",row.fulfillment.instore===true?"Yes (not stock confirmation)":row.fulfillment.instore===false?"No":"Not reported");addFact(dl,"Shipping","Not reported");$("results").append(card);}
 $("product-status").textContent=rows.length?rows.length+" fictional products at "+store.name+".":"No matching fictional products.";$("results-title").focus();
 }catch(_){if(stamp===sequence)$("product-status").textContent="Sample products unavailable.";}
});
