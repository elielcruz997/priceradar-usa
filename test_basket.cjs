const assert=require("node:assert/strict");
const {gtin,condition,compare}=require("./basket-core.js");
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
console.log("Basket tests passed");
