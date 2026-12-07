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
    return {tag,id,children:[],dataset:{},attributes:{},events:{},value:"",checked:false,hidden:false,disabled:false,textContent:"",
      addEventListener(k,f){this.events[k]=f;},setAttribute(k,v){this.attributes[k]=v;},
      append(...n){this.children.push(...n);},replaceChildren(...n){this.children=n;},
      get childElementCount(){return this.children.length;},focus(){focused=id;},
      querySelector(){return node("summary","filter-summary");},remove(){}};
  }
  function $(id){if(!nodes.has(id))nodes.set(id,node("div",id));return nodes.get(id);}
  $("sort").value="total";
  const document={getElementById:$,createElement:tag=>node(tag),createTextNode:s=>s};
  async function fetch(url){calls.push(url);if(url==="/api/status")return {ok:true,json:async()=>({demo:true,sources:["demo"]})};const value=responses.shift();if(value instanceof Error)throw value;return {ok:true,json:async()=>value};}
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
  a.$("pickup").checked=false;await a.submit();
  assert.equal(a.$("search-status").textContent,"offline");assert.equal(a.$("search-button").disabled,false);
  assert.equal(a.$("result-filters").hidden,true);
});
test("empty results do not reveal empty controls",async()=>{
  const a=boot([{offers:[],sources:[]}]);a.$("query").value="Sample";await a.submit();
  assert.equal(a.$("offer-wrap").hidden,true);assert.equal(a.$("result-summary").hidden,true);
  assert.match(a.$("search-status").textContent,/No offers returned/);
});
