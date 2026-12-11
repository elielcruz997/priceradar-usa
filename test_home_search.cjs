"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const vm=require("node:vm");
const fs=require("node:fs");
const code=fs.readFileSync("hosted.js","utf8");
function boot(responses=[]){
  const nodes=new Map(),calls=[];
  let focused="";
  function node(tag,id=""){
    return {tag,id,children:[],dataset:{},attributes:{},events:{},value:"",checked:false,hidden:false,disabled:false,textContent:"",isConnected:true,
      addEventListener(k,f){this.events[k]=f;},setAttribute(k,v){this.attributes[k]=v;},removeAttribute(k){delete this.attributes[k];},
      append(...n){this.children.push(...n);},replaceChildren(...n){this.children=n;},
      get childElementCount(){return this.children.length;},focus(){focused=id||this.textContent;},
      querySelector(){return node("summary","filter-summary");},remove(){}};
  }
  function $(id){if(!nodes.has(id))nodes.set(id,node("div",id));return nodes.get(id);}
  $("sort").value="total";
  const document={getElementById:$,createElement:tag=>node(tag),createTextNode:s=>s};
  async function fetch(url){calls.push(url);if(url==="/api/status")return {ok:true,json:async()=>({demo:true,sources:["demo"]})};const value=await responses.shift();if(value instanceof Error)throw value;return {ok:true,json:async()=>value};}
  vm.runInNewContext(code,{document,fetch,Intl,URL,URLSearchParams,PriceRadarBasket:require("./basket-core.js"),location:{search:""}});
  return {$,calls,focused:()=>focused,submit:()=> $("search-form").events.submit({preventDefault(){}})};
}
const offer=(extra={})=>({provider:"ebay",title:"Sample",price_cents:1000,shipping_cents:200,condition:"New",url:"https://example.com",...extra});
test("search moves focus to results and exposes totals without treating unknown shipping as free",async()=>{
  const a=boot([{offers:[offer(),offer({title:"Unknown delivery",shipping_cents:null})],sources:[]}]);
  a.$("query").value="Sample";
  const pending=a.submit();
  assert.equal(a.focused(),"results-title");
  assert.equal(a.$("search-button").disabled,true);
  await pending;
  assert.equal(a.$("metric-count").textContent,"2");
  assert.equal(a.$("metric-total").textContent,"$12.00");
  assert.equal(a.$("result-summary").hidden,false);
  assert.equal(a.$("result-filters").hidden,false);
  assert.equal(a.$("offers").children[1].children[3].children[1].textContent,"Unknown");
  assert.equal(a.$("search-button").textContent,"Find prices");
});
test("filter reset restores candidates and does not issue another search",async()=>{
  const a=boot([{offers:[offer(),offer({condition:"Used",shipping_cents:null})],sources:[]}]);
  a.$("query").value="Sample";await a.submit();
  a.$("known-total").checked=true;a.$("known-total").events.change();
  assert.equal(a.$("metric-count").textContent,"1");
  assert.equal(a.$("reset-filters").hidden,false);
  a.$("reset-filters").events.click();
  assert.equal(a.$("metric-count").textContent,"2");
  assert.equal(a.$("reset-filters").hidden,true);
  assert.equal(a.calls.length,2);
});
test("invalid pickup stays at form and failed search clears loading state",async()=>{
  const a=boot([Error("offline")]);a.$("query").value="Sample";a.$("pickup").checked=true;await a.submit();
  assert.equal(a.calls.length,1);assert.equal(a.focused(),"zip");assert.equal(a.$("form-error").hidden,false);
  assert.equal(a.$("zip").attributes["aria-invalid"],"true");
  assert.equal(a.$("zip").attributes["aria-describedby"],"form-error");
  a.$("query").events.input();
  assert.equal(a.$("zip").attributes["aria-invalid"],"true");
  a.$("pickup").checked=false;a.$("pickup").events.change();
  assert.equal(a.$("form-error").hidden,true);
  assert.equal(a.$("zip").attributes["aria-invalid"],undefined);
  assert.equal(a.$("zip").attributes["aria-describedby"],undefined);
  await a.submit();
  assert.equal(a.$("search-status").textContent,"offline");assert.equal(a.$("search-button").disabled,false);
  assert.equal(a.$("result-filters").hidden,true);
});
test("empty results do not reveal empty controls",async()=>{
  const a=boot([{offers:[],sources:[]}]);a.$("query").value="Sample";await a.submit();
  assert.equal(a.$("offer-wrap").hidden,true);assert.equal(a.$("result-summary").hidden,true);
  assert.match(a.$("search-status").textContent,/No offers returned/);
});

function pickupControl(a) {
  const row = a.$("offers").children[0];
  return row.children[4].children[0].children.find(node => node.tag === "button");
}
const pickupOffer = offer({provider:"bestbuy", sku:"12345", title:"Sample pickup"});
test("pickup displays context, moves focus and returns to the offer",async()=>{
  const a=boot([{offers:[pickupOffer],sources:[]},{stores:[{name:"Sample store",distance:2}]}]);
  a.$("query").value="Sample";a.$("zip").value="55423";await a.submit();
  const control=pickupControl(a);
  await control.events.click();
  assert.equal(a.focused(),"stores-title");
  assert.equal(a.$("store-panel").hidden,false);
  assert.match(a.$("stores-context").textContent,/Sample pickup.*55423/);
  assert.equal(a.$("stores").children.length,1);
  a.$("close-stores").events.click();
  assert.equal(a.$("store-panel").hidden,true);
  assert.equal(a.focused(),"Nearby pickup");
  assert.equal(a.calls.length,3);
});
test("closing pickup while loading ignores the late response",async()=>{
  let resolve;
  const late=new Promise(r=>{resolve=r;});
  const a=boot([{offers:[pickupOffer],sources:[]},late]);
  a.$("query").value="Sample";a.$("zip").value="55423";await a.submit();
  const pending=pickupControl(a).events.click();
  a.$("close-stores").events.click();
  resolve({stores:[{name:"Late store"}]});await pending;
  assert.equal(a.$("store-panel").hidden,true);
  assert.equal(a.$("stores").children.length,0);
  assert.equal(a.$("stores-status").textContent,"");
});
test("filtering clears the pickup panel and stale results",async()=>{
  const a=boot([{offers:[pickupOffer],sources:[]},{stores:[{name:"Sample store"}]}]);
  a.$("query").value="Sample";a.$("zip").value="55423";await a.submit();
  await pickupControl(a).events.click();
  a.$("retailer").value="ebay";a.$("retailer").events.change();
  assert.equal(a.$("store-panel").hidden,true);
  assert.equal(a.$("stores").children.length,0);
  assert.equal(a.$("metric-count").textContent,"0");
});

test("affiliate ad disclosure is adjacent to flagged eBay link only",async()=>{
  const a=boot([{offers:[offer({affiliate:true,url:"https://www.ebay.com/itm/123456789012?campid=1234567890"}),offer({provider:"bestbuy",affiliate:true,title:"Other"})],sources:[]}]);
  a.$("query").value="Sample";await a.submit();
  const groups=a.$("offers").children.map(r=>r.children[4].children[0].children);
  assert.equal(groups[0][0].textContent,"Ad · We earn from qualifying eBay purchases.");
  assert.equal(groups[0][1].textContent,"View eBay offer (affiliate ad)");
  assert.match(groups[0][1].rel,/sponsored/);
  assert.equal(groups[1][0].textContent,"Open source");
});

function labels(row){return row.children[0].children[0].children[1].children.map(n=>n.textContent);}
test("known total label handles ties, unavailable, unknown shipping and demo isolation",async()=>{
  const a=boot([{offers:[offer({title:"Sample A",price_cents:900}),offer({title:"Sample B",price_cents:1000,shipping_cents:100}),offer({title:"Unavailable",price_cents:10,available:false}),offer({title:"Unknown",price_cents:5,shipping_cents:null}),offer({provider:"demo",price_cents:1,shipping_cents:0})],sources:[]}]);
  a.$("query").value="Sample";await a.submit();
  assert.equal(a.$("metric-total").textContent,"$11.00");
  const winners=a.$("offers").children.filter(r=>labels(r).includes("Lowest known total · visible candidates"));
  assert.equal(winners.length,2);
  assert.ok(winners.every(r=>labels(r).some(x=>/^Sample [AB]$/.test(x))));
});
test("likely matches reject explicit wrong iPhone variant and accessories without hiding all candidates by default",async()=>{
  const a=boot([{offers:[offer({title:"iPhone 15 Pro 128GB"}),offer({title:"iPhone 15 Plus 128GB"}),offer({title:"Protective case for iPhone 15 Pro"})],sources:[]}]);
  a.$("query").value="iPhone 15 Pro 128GB";await a.submit();
  assert.equal(a.$("metric-count").textContent,"3");
  a.$("match").value="likely";a.$("match").events.change();
  assert.equal(a.$("metric-count").textContent,"1");
  assert.ok(labels(a.$("offers").children[0]).includes("Likely match · check variant"));
  a.$("reset-filters").events.click();assert.equal(a.$("metric-count").textContent,"3");
  assert.equal(a.calls.length,2);
});
test("bounded rendering keeps all filtered prices and reveals more without new retailer calls",async()=>{
  const offers=Array.from({length:29},(_,i)=>offer({title:"Sample "+i,price_cents:100+i,shipping_cents:0}));
  const a=boot([{offers,sources:[]}]);a.$("query").value="Sample";await a.submit();
  assert.equal(a.$("metric-count").textContent,"29");assert.equal(a.$("offers").children.length,12);
  assert.equal(a.$("shown-offers").textContent,"Showing 12 of 29 filtered offers");
  a.$("show-more").events.click();assert.equal(a.$("offers").children.length,24);
  a.$("show-more").events.click();assert.equal(a.$("offers").children.length,29);
  assert.equal(a.$("show-more").hidden,true);assert.equal(a.calls.length,2);
  a.$("sort").value="item";a.$("sort").events.change();assert.equal(a.$("offers").children.length,12);
});

test("ambiguous variants remain visible as candidates but are excluded from likely matches",async()=>{
  const a=boot([{offers:[offer({title:"Cereal 12 oz"}),offer({title:"Cereal 12 oz or 16 oz"}),offer({title:"Choose your size cereal"})],sources:[]}]);
  a.$("query").value="Cereal";await a.submit();
  assert.equal(a.$("metric-count").textContent,"3");
  assert.ok(labels(a.$("offers").children[1]).includes("Multiple variants indicated · confirm exact item"));
  assert.ok(!labels(a.$("offers").children[1]).includes("Likely match · check variant"));
  a.$("match").value="likely";a.$("match").events.change();
  assert.equal(a.$("metric-count").textContent,"1");
  a.$("reset-filters").events.click();assert.equal(a.$("metric-count").textContent,"3");
  assert.equal(a.calls.length,2);
});
test("reported barcode does not override ambiguous variant wording",async()=>{
  const gtin="012345600012";
  const a=boot([{offers:[offer({title:"Cereal 12 oz or 16 oz",gtin}),offer({title:"Cereal 12 oz",gtin:"00012345600012"}),offer({title:"Different cereal",gtin:"4006381333931"})],sources:[]}]);
  a.$("query").value=gtin;await a.submit();
  assert.equal(a.$("metric-count").textContent,"3");
  assert.ok(!labels(a.$("offers").children[0]).includes("Exact barcode · confirm condition"));
  a.$("match").value="gtin";a.$("match").events.change();
  assert.equal(a.$("metric-count").textContent,"1");
  assert.ok(labels(a.$("offers").children[0]).includes("Exact barcode · confirm condition"));
  a.$("match").value="likely";a.$("match").events.change();
  assert.equal(a.$("metric-count").textContent,"1");
  assert.equal(a.calls.length,2);
});
