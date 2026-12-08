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
  vm.runInNewContext(code,{document,fetch,Intl,URL,URLSearchParams,location:{search:""}});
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
