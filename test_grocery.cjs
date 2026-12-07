const assert=require("node:assert/strict");
const g=require("./grocery-core.js");
const rows=[{id:1,store_id:1,zip:"98118",day:"2026-12-01",cents:100},{id:2,store_id:1,zip:"98118",day:"2026-12-05",cents:300},{id:3,store_id:2,zip:"98118-1234",day:"2026-12-03",cents:200},{id:4,store_id:3,zip:"10001",day:"2026-12-06",cents:100}];
const result=g.compare(rows,{zip:"98118",target:250});
assert.equal(result.rows.length,3);assert.equal(result.stores.length,2);
assert.deepEqual(result.matches.map(s=>s.id),[2]);
assert.equal(result.stores[0].low,300);
assert.equal(g.compare(rows,{zip:"9811"}).rows.length,0);
assert.equal(g.compare(rows,{store:"2"}).rows.length,1);
assert.deepEqual(g.readPrefill("#gtin=0813305015736&target=11.00"),{code:"0813305015736",target:"11.00"});
assert.deepEqual(g.readPrefill("#gtin=00000000&target=-1"),{code:"",target:""});
console.log("Grocery comparison tests passed");
const observed=[{gtin:"00813305015736",product_code:"0813305015736",product:"Organic sliced bread",day:"2026-12-05"},{gtin:"00813305015736",product_code:"0813305015736",product:"Organic sliced bread",day:"2026-12-04"}];
assert.equal(g.observedCandidates(observed,"organic bread").length,1);
assert.equal(g.observedCandidates(observed,"cheerios").length,0);
assert.equal(g.observedCandidates(observed,"bread")[0].image_url,null);

assert.equal(g.cardLinks("0813305015736","Bread").live,"/?q=0813305015736&exact=1");
assert.deepEqual(g.watchPrefill("#gtin=0813305015736&label=Bread"),{gtin:"00813305015736",label:"Bread"});
assert.equal(g.watchPrefill("#gtin=00000000&label=Bad"),null);
assert.equal(g.cardLinks("invalid","Bread"),null);
assert.equal(g.observedCandidates(observed,"").length,1);

assert.equal(g.cardLinks("0813305015736","Bread & butter").candidate,"/?q=Bread+%26+butter&candidate=1");
assert.equal(g.cardLinks("0813305015736","").candidate,null);
