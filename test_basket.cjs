const assert=require("node:assert/strict");
const {gtin,condition,compare,options,relevance,selectionTotals}=require("./basket-core.js");
const code="012345600012",other="4006381333931";
assert.equal(gtin(code),"00012345600012");
assert.equal(gtin("012345600013"),null);assert.equal(gtin("00000000"),null);
assert.equal(condition("New other"),null);assert.equal(condition("Certified refurbished"),"refurbished");
const offer=(provider,gtin,price,ship=0,extra={})=>({provider,gtin,price_cents:price,shipping_cents:ship,condition:"New",...extra});
const rows=compare([
 {gtin:code,condition:"new",offers:[offer("ebay",code,100,10),offer("ebay",code,90,null),offer("ebay",other,1),offer("bestbuy",code,120),offer("ebay",code,1,0,{condition:"Used"}),offer("ebay",code,1,0,{available:false})]},
 {gtin:other,condition:"new",offers:[offer("ebay",other,200,20),offer("authorized",other,150)]}
]).rows;
assert.equal(rows[0].provider,"ebay");assert.equal(rows[0].total,330);
assert.equal(rows.find(r=>r.provider==="bestbuy").total,null);
assert.equal(rows.find(r=>r.provider==="authorized").covered,1);
assert.deepEqual(compare([]).rows,[]);
const candidates=options({gtin:code,condition:"new",offers:[
  offer("ebay",code,100,null),offer("ebay",null,90),offer("ebay",other,1),
  offer("ebay",code,1,0,{condition:"Used"}),offer("ebay",code,1,0,{condition:""}),
  offer("ebay",code,1,0,{available:false})
]});
assert.equal(candidates.length,2);
assert.equal(candidates[0].exact,true);
assert.equal(candidates[0].total,null);
assert.equal(candidates.filter(c=>!c.exact).length,1);
assert.equal(options({gtin:null,condition:"new",offers:[offer("ebay",code,100)]})[0].exact,false);
assert.equal(compare([{gtin:null,condition:"new",offers:[offer("ebay",code,100)]}]).rows.length,0);
assert.equal(condition("Open box"),"open_box");
assert.equal(condition("New - Open box"),"open_box");
assert.equal(condition("For parts or not working"),"parts");
const line={query:"MacBook Air M4",condition:"new",offers:[
  offer("ebay",null,100,0,{title:"MacBook Air M5"}),
  offer("ebay",null,200,0,{title:"MacBook Air M4",condition:"Open box"}),
  offer("ebay",null,300,0,{title:"MacBook Air M4"}),
  offer("ebay",null,400,null,{title:"MacBook Air M4",condition:""}),
  offer("ebay",null,500,0,{title:"MacBook Air M4",condition:"For parts or not working"})
]};
assert.equal(relevance("MacBook Air M4","MacBook Air M5"),-1);
assert.equal(relevance("iPhone 16 Pro Max","iPhone 15 Pro Max"),-1);
assert.ok(relevance("MacBook Air M4","MacBook Air M4")>relevance("MacBook Air M4","MacBook Air"));
assert.equal(options(line).length,1);
assert.equal(options(line)[0].offer.price_cents,300);
assert.equal(options(line,true).length,3);
assert.equal(options(line,true).filter(c=>!c.conditionMatch).length,2);
assert.equal(options({...line,condition:"open_box"})[0].offer.price_cents,200);
const chosen=options(line)[0], unknown=options(line,true).find(c=>c.total===null);
assert.deepEqual(selectionTotals([chosen],2),{count:1,itemSubtotal:300,knownShipping:0,unknownShipping:0,total:null});
assert.equal(selectionTotals([chosen,unknown],2).total,null);
assert.equal(selectionTotals([chosen,unknown],2).unknownShipping,1);
assert.equal(selectionTotals([chosen],1).total,300);
assert.equal(selectionTotals([],0).total,null);
console.log("Basket tests passed");
