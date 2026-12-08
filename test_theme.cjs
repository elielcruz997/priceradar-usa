"use strict";
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const code = fs.readFileSync("theme.js", "utf8");
function setup({saved=null, dark=false, blocked=false, loading=true}={}) {
  const handlers={}, dom={}, mediaHandlers={}, selectHandlers={};
  const root={dataset:{}}, meta={content:"",setAttribute(k,v){assert.equal(k,"content");this.content=v;}};
  const select={value:"system",addEventListener(k,f){selectHandlers[k]=f;}};
  const media={matches:dark,addEventListener(k,f){mediaHandlers[k]=f;}};
  let stored=saved;
  const localStorage={getItem(k){assert.equal(k,"priceradar-theme-v1");if(blocked)throw Error("blocked");return stored;},setItem(k,v){assert.equal(k,"priceradar-theme-v1");if(blocked)throw Error("blocked");stored=v;},removeItem(k){assert.equal(k,"priceradar-theme-v1");if(blocked)throw Error("blocked");stored=null;}};
  const document={documentElement:root,readyState:loading?"loading":"complete",getElementById(id){assert.equal(id,"theme");return loading?null:select;},querySelector(){return meta;},addEventListener(k,f){dom[k]=f;}};
  const window={matchMedia(q){assert.equal(q,"(prefers-color-scheme: dark)");return media;},localStorage,addEventListener(k,f){handlers[k]=f;}};
  vm.runInNewContext(code,{document,window});
  if(loading){loading=false;dom.DOMContentLoaded();}
  return {root,meta,select,stored:()=>stored,choose(v){select.value=v;selectHandlers.change();},system(v){media.matches=v;mediaHandlers.change();},storage(k,v){handlers.storage({key:k,newValue:v});}};
}
let p=setup({dark:true});assert.equal(p.root.dataset.theme,"dark");assert.equal(p.select.value,"system");assert.equal(p.meta.content,"#111d31");
p.choose("light");assert.equal(p.meta.content,"#ffffff");assert.equal(p.stored(),"light");assert.equal(p.root.dataset.theme,"light");p.system(false);p.system(true);assert.equal(p.root.dataset.theme,"light");
p.choose("dark");assert.equal(p.stored(),"dark");assert.equal(p.root.dataset.theme,"dark");
p.choose("system");assert.equal(p.stored(),null);p.system(false);assert.equal(p.root.dataset.theme,"light");
p=setup({saved:"dark",loading:false});assert.equal(p.root.dataset.theme,"dark");assert.equal(p.select.value,"dark");p.storage("another-key","light");assert.equal(p.root.dataset.theme,"dark");p.storage("priceradar-theme-v1","light");assert.equal(p.root.dataset.theme,"light");p.storage(null,null);assert.equal(p.select.value,"system");
p=setup({saved:"invalid",dark:true});assert.equal(p.select.value,"system");p.choose("invalid");assert.equal(p.root.dataset.theme,"dark");
p=setup({blocked:true});p.choose("dark");assert.equal(p.root.dataset.theme,"dark");p.choose("system");assert.equal(p.root.dataset.theme,"light");
console.log("Shared appearance preference tests passed");
