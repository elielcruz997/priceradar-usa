const assert=require("node:assert/strict");
const {gtin,condition,compare,options,relevance,selectionTotals,carrier,matchesFilters}=require("./basket-core.js");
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
const phones={query:"iPhone 16 Pro Max 256GB",condition:"new",offers:[
  offer("ebay",null,3499,630,{title:"Back Glass for Apple iPhone 16 Pro / 16 Pro Max with Magnets / NFC / Flex Flash"}),
  offer("ebay",null,70000,0,{title:"Apple iPhone 16 Pro Max 256GB Unlocked"}),
  offer("ebay",null,60000,0,{title:"Apple iPhone 16 Pro 256GB"}),
  offer("ebay",null,65000,0,{title:"Apple iPhone 16 Pro Max 512GB"}),
  offer("ebay",null,50000,0,{title:"Apple iPhone 15 Pro Max 256GB"}),
  offer("ebay",null,71000,null,{title:"Apple iPhone 16 Pro Max 256GB"}),
  offer("ebay",null,69000,4000,{title:"Apple iPhone 16 Pro Max 256GB"})
]};
assert.equal(options(phones).length,3);
assert.equal(options(phones,false,"price")[0].offer.price_cents,69000);
assert.equal(options(phones,false,"total")[0].offer.price_cents,70000);
assert.equal(options(phones,false,"total")[2].total,null);
assert.equal(relevance("MacBook Air M4 16GB RAM 512GB SSD",'MacBook Air M4 16GB RAM 256GB SSD'),-1);
assert.equal(relevance("MacBook Air M4 16GB RAM",'MacBook Air M4 24GB RAM'),-1);
assert.equal(relevance("MacBook Air M4 13-inch",'MacBook Air M4 15-inch'),-1);
assert.equal(relevance("MacBook Air M4",'MacBook Pro M4'),-1);
assert.equal(options({query:"iPhone 16 Pro Max case",category:"accessories",condition:"new",offers:[offer("ebay",null,100,0,{title:"Case for iPhone 16 Pro Max"})]}).length,1);
assert.equal(compare([{gtin:code,category:"phones",condition:"new",offers:[offer("ebay",code,100,0,{title:"Replacement screen for iPhone"})]}]).rows.length,0);
assert.equal(relevance("iPhone 16 Pro Max","iPhone 16 Pro Max Case"),-1);
assert.ok(relevance("iPhone 16 Pro Max case","iPhone 16 Pro Max Case")>=0);
assert.ok(relevance("iPhone 16 Pro Max","iPhone 16 Pro Max with case")>=0);
assert.equal(carrier("AT&T only Apple iPhone 16 Pro Max 256GB"),"att");
assert.equal(carrier("iPhone 16 Pro Max 256GB Factory Unlocked"),"unlocked");
assert.equal(carrier("iPhone 16 Pro Max Verizon"),"unknown");
assert.equal(carrier("iPhone 16 Pro Max T-Mobile locked"),"tmobile");
assert.equal(carrier("iPhone 16 Pro Max not unlocked"),"locked_other");
assert.equal(carrier("iPhone unlocked AT&T only"),"unknown");
const phoneOptions={query:"iPhone 16 Pro Max",category:"phones",condition:"new",filters:{carrier:"unlocked",storage:"256",color:"natural"},offers:[
  offer("ebay",null,65000,0,{title:"AT&T only iPhone 16 Pro Max 256GB Natural Titanium"}),
  offer("ebay",null,80000,0,{title:"iPhone 16 Pro Max 256GB Natural Titanium Unlocked"}),
  offer("ebay",null,90000,0,{title:"iPhone 16 Pro Max 512GB Natural Titanium Unlocked"}),
  offer("ebay",null,79000,0,{title:"iPhone 16 Pro Max 256GB Unlocked"}),
  offer("ebay",null,78000,0,{title:"iPhone 16 Pro Max 256GB Natural Titanium"})
]};
assert.equal(options(phoneOptions).length,1);
assert.equal(options(phoneOptions)[0].offer.price_cents,80000);
assert.equal(matchesFilters({query:"MacBook",category:"laptops",filters:{ram:"16",storage:"512",screen:"13"}},{title:'MacBook Air M4 13.6" 16GB RAM 512GB SSD'}),true);
assert.equal(matchesFilters({query:"MacBook",category:"laptops",filters:{ram:"16"}},{title:"MacBook Air M4 24GB RAM"}),false);
assert.equal(matchesFilters({query:"MacBook",category:"laptops",filters:{storage:"512"}},{title:"MacBook Air M4"}),false);
assert.equal(matchesFilters({query:"iPhone",category:"phones",filters:{screen:"6.7"}},{title:'iPhone 6.9" 256GB'}),false);
console.log("Basket tests passed");

const {ambiguousVariant}=require("./basket-core.js");
assert.equal(ambiguousVariant("iPhone 16 Pro Max 256GB / 512GB"),true);
assert.equal(ambiguousVariant("Cereal 12 oz or 16 oz"),true);
assert.equal(ambiguousVariant("Choose your size cereal"),true);
assert.equal(ambiguousVariant("Cereal 12 oz"),false);
assert.equal(options({query:"iPhone",gtin:code,condition:"new",offers:[offer("ebay",code,100,0,{title:"iPhone 256GB / 512GB"})]}).length,0);
assert.equal(compare([{gtin:code,condition:"new",offers:[offer("ebay",code,100,0,{title:"Cereal 12 oz or 16 oz"})]}]).rows.length,0);
