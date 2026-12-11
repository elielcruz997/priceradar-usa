const assert=require("node:assert/strict");
const P=require("./planner-core.js"),G=require("./grocery-core.js");
assert.equal(P.cents("3.49"),349);assert.equal(P.cents("0"),0);
for(const v of ["","-2","3.999","1e3","1000001"])assert.equal(P.cents(v),null);
assert.equal(P.count("99"),99);assert.equal(P.count("0"),null);assert.equal(P.count("100"),null);
assert.equal(P.measure("12 ONZ").dimension,"mass");
assert.equal(P.measure("12 fl oz").dimension,"volume");
assert.equal(P.measure("6 ct").dimension,"count");
for(const v of ["12 oz / 16 oz","2 x 12 oz","12 oz or 16 oz","0 oz","6.5 ct","12","12-16 oz"])assert.equal(P.measure(v),null);
assert.equal(P.unitPrice(300,"12 oz",false,"oz"),null);
assert.ok(Math.abs(P.unitPrice(300,"12 oz",true,"oz").cents-25)<1e-8);
assert.ok(Math.abs(P.unitPrice(400,"16 oz",true,"lb").cents-400)<1e-8);
assert.equal(P.unitPrice(300,"6 ct",true,"oz").cents,50);
assert.equal(P.unitPrice(300,"12 fl oz",true,"lb").unit,"fl oz");
const rows=[{label:"Cereal 12 oz",count:"2",prices:["3.00","4.00"],confirmed:[true,true]},{label:"Milk",count:"1",prices:["2.00","1.00"],confirmed:[true,true]}];
assert.deepEqual(P.estimate(rows),{stores:[{subtotal:800,covered:2,total:800},{subtotal:900,covered:2,total:900}],cheapest:0,savings:100});
assert.equal(P.estimate([rows[0],{...rows[1],confirmed:[true,false]}]).cheapest,null);
assert.equal(P.estimate([{...rows[0],prices:["","0"],confirmed:[true,true]}]).stores[0].total,null);
assert.equal(P.estimate([{...rows[0],count:"0"}]).stores[0].total,null);
assert.equal(P.estimate([{...rows[0],label:""}]).stores[0].total,null);
assert.deepEqual(P.prefill("#gtin=0813305015736&label=Bread&quantity=12+oz",G.canonical),{code:"00813305015736",label:"Bread",quantity:"12 oz"});
assert.equal(P.prefill("#gtin=00000000",G.canonical),null);
console.log("Planner tests passed");
// Boundary cases: equal totals, free quotes, unit conversion and unconfirmed inputs.
assert.equal(P.estimate([]).cheapest,null);
assert.equal(P.estimate([{label:"Rice",count:"1",prices:["0","0"],confirmed:[true,true]}]).cheapest,"tie");
assert.equal(P.estimate([{label:"Rice",count:"2",prices:["3.50","3.00"],confirmed:[false,true]}]).stores[0].total,null);
assert.ok(Math.abs(P.unitPrice(100,"1 lb",true,"oz").cents-6.25)<1e-8);
assert.ok(Math.abs(P.unitPrice(100,"1 l",true,"oz").cents-2.95735295625)<1e-8);
assert.equal(P.unitPrice(null,"12 oz",true,"oz"),null);
assert.equal(P.unitPrice(100,"2 x 12 oz",true,"oz"),null);
assert.equal(P.measure("1 kg").dimension,"mass");
assert.equal(P.measure("1 l").dimension,"volume");

assert.ok(Math.abs(P.unitPrice(349,"1 gal",true,"oz","gal").cents-349)<1e-8);
assert.ok(Math.abs(P.unitPrice(199,"2 qt",true,"oz","gal").cents-398)<1e-8);
assert.equal(P.unitPrice(100,"1 pt",true,"oz","gal").unit,"gal");
assert.equal(P.measure("1 gal").dimension,"volume");
let optimized=P.optimize(rows,[0,0],1000);
assert.equal(optimized.best.total,700);
assert.deepEqual(optimized.best.choices,[0,1]);
assert.equal(optimized.savingsVsSingle,100);
assert.equal(optimized.budgetRemaining,300);
optimized=P.optimize(rows,[0,200],700);
assert.equal(optimized.best.total,800);
assert.deepEqual(optimized.best.used,[0]);
assert.equal(optimized.budgetRemaining,-100);
assert.equal(P.optimize(rows,[null,0]),null);
assert.equal(P.optimize([{...rows[0],confirmed:[false,false]}],[0,0]).best,null);
assert.equal(P.optimize([{...rows[0],confirmed:[false,true]}],[0,0]).best.total,800);
assert.equal(P.optimize([{...rows[0],confirmed:[true,false]},{...rows[1],confirmed:[false,true]}],[50,60]).best.total,810);
assert.equal(P.optimize([{...rows[0],confirmed:[true,false]},{...rows[1],confirmed:[false,true]}],[50,60]).savingsVsSingle,null);
assert.equal(P.optimize([],[0,0]),null);
assert.equal(P.shoppingList([{label:"Milk\nExtra",quantity:"1 gal",count:"2",prices:["3.49","4.99"]}]),"2 × Milk Extra — 1 gal");
assert.equal(P.shoppingList([{label:"",count:"1"},{label:"Milk",count:"0"}]),"");

// Metric comparison bases and positive sub-cent display.
assert.deepEqual(P.unitPrice(300,"500 g",true,"kg"),{cents:600,unit:"kg"});
assert.deepEqual(P.unitPrice(300,"750 ml",true,"oz","l"),{cents:400,unit:"l"});
assert.equal(P.unitPrice(300,"500 g",false,"kg"),null);
assert.equal(P.unitPrice(300,"2 x 500 g",true,"kg"),null);
assert.equal(P.unitPrice(300,"6 ct",true,"kg","l").unit,"item");
assert.equal(P.formatUnitPrice({cents:0.1,unit:"item"}),"Less than $0.01 / item");
assert.equal(P.formatUnitPrice({cents:0,unit:"item"}),"$0.00 / item");
assert.equal(P.formatUnitPrice({cents:12.345,unit:"oz"}),"$0.1235 / oz");
assert.equal(P.formatUnitPrice(null),null);

// Compare every feasible store set against exhaustive assignments (whole lines).
for(let scenario=0;scenario<729;scenario++){
  let n=scenario;
  const sample=Array.from({length:3},(_,j)=>{
    const prices=[0,1].map(()=>{const v=n%3;n=Math.floor(n/3);return ["","0","1"][v];});
    return {label:"Item "+j,count:String(j+1),prices,confirmed:[true,true]};
  });
  for(const fees of [[0,0],[0,100],[100,0],[50,50]]){
    const expected=new Map();
    for(let assignment=0;assignment<8;assignment++){
      const choices=sample.map((_,j)=>(assignment>>j)&1);
      const costs=choices.map((i,j)=>{const p=P.cents(sample[j].prices[i]);return p===null?null:p*(j+1);});
      if(costs.includes(null))continue;
      const used=[...new Set(choices)].sort(),key=used.join(",");
      const total=costs.reduce((a,b)=>a+b,0)+used.reduce((a,i)=>a+fees[i],0);
      expected.set(key,Math.min(expected.get(key)??Infinity,total));
    }
    const result=P.optimize(sample,fees);
    assert.deepEqual(Object.fromEntries(result.plans.map(p=>[p.used.join(","),p.total])),Object.fromEntries(expected));
    assert.equal(result.best?.total??null,expected.size?Math.min(...expected.values()):null);
    const single=Math.min(expected.get("0")??Infinity,expected.get("1")??Infinity);
    const threshold=Number.isFinite(single)&&expected.has("0,1")?single-(expected.get("0,1")-fees[0]-fees[1]):null;
    assert.equal(result.twoStoreBreakEven,threshold);
  }
}
assert.equal(P.optimize([rows[0]],[0,0]).plans.some(p=>p.used.length===2),false);
const sameStore=[{...rows[0],prices:["1","2"]},{...rows[1],prices:["1","4"]}];
assert.equal(P.optimize(sameStore,[0,0]).plans.find(p=>p.used.length===2).total,500);
console.log("Exhaustive shopping option tests passed (2916 scenarios)");

// Combined trip cost is an explicit override for two-store plans only.
let combined=P.optimize(rows,[200,200],1000,50);
assert.equal(combined.best.total,750);
assert.equal(combined.best.travel,50);
assert.equal(combined.budgetRemaining,250);
assert.equal(combined.plans.find(p=>p.used.join(",")==="0").total,1000);
assert.equal(combined.plans.find(p=>p.used.join(",")==="1").total,1100);
assert.equal(P.optimize(rows,[200,200],null,0).best.total,700);
assert.equal(P.optimize(rows,[200,200],null,1000).best.total,1000);
assert.equal(P.optimize(rows,[200,200],null,null).best.total,1000);
assert.equal(P.optimize([rows[0]],[200,200],null,0).best.total,800);
for(const invalid of [-1,0.5,NaN,Infinity,"0",100000001])assert.equal(P.optimize(rows,[200,200],null,invalid),null);
console.log("Combined trip cost tests passed");

assert.equal(P.optimize(rows,[0,0]).twoStoreBreakEven,100);
assert.equal(P.optimize(rows,[200,200],null,50).twoStoreBreakEven,300);
assert.equal(P.optimize(rows,[200,200],null,1000).twoStoreBreakEven,300);
assert.equal(P.optimize(sameStore,[0,0]).twoStoreBreakEven,-200);
assert.equal(P.optimize([rows[0]],[0,0]).twoStoreBreakEven,null);
assert.equal(P.optimize([{...rows[0],confirmed:[true,false]},{...rows[1],confirmed:[false,true]}],[0,0]).twoStoreBreakEven,null);
const tied=rows.map(row=>({...row,prices:["1","1"]}));
assert.equal(P.optimize(tied,[0,0]).twoStoreBreakEven,0);
console.log("Travel break-even tests passed");

// Split mode is opt-in and must preserve quantities and confirmed quote constraints.
const splitRow={label:"Rice",count:"3",prices:["1","2"],confirmed:[true,true]};
assert.equal(P.optimize([splitRow],[300,300],null,0).plans.length,2);
const split=P.optimize([splitRow],[300,300],null,0,true);
assert.equal(split.best.total,400);
assert.deepEqual(split.best.allocations,[[2,1]]);
assert.equal(P.optimize([{...splitRow,confirmed:[true,false]}],[300,300],null,0,true).plans.length,1);
assert.equal(P.optimize([{...splitRow,count:"1"}],[300,300],null,0,true).plans.length,2);
assert.deepEqual(P.optimize([{...splitRow,count:"99",prices:["0","0"]}],[1,1],null,0,true).best.allocations,[[98,1]]);
for(let scenario=0;scenario<729;scenario++){
  let n=scenario;
  const sample=Array.from({length:3},(_,j)=>({label:"Item "+j,count:String(j+1),prices:[0,1].map(()=>{const v=n%3;n=Math.floor(n/3);return ["","0","1"][v];}),confirmed:[true,true]}));
  for(const fees of [[0,0],[0,100],[100,0],[50,50]])for(const combined of [null,0,125]){
    const expected=new Map();
    for(let a=0;a<=1;a++)for(let b=0;b<=2;b++)for(let c=0;c<=3;c++){
      const alloc=[a,b,c].map((x,j)=>[x,j+1-x]);
      let subtotal=0,valid=true;
      for(let j=0;j<3;j++)for(let i=0;i<2;i++)if(alloc[j][i]){
        const p=P.cents(sample[j].prices[i]);if(p===null)valid=false;else subtotal+=alloc[j][i]*p;
      }
      if(!valid)continue;
      const used=[0,1].filter(i=>alloc.some(x=>x[i]>0)),key=used.join(",");
      const total=subtotal+(used.length===2&&combined!==null?combined:used.reduce((s,i)=>s+fees[i],0));
      expected.set(key,Math.min(expected.get(key)??Infinity,total));
    }
    const result=P.optimize(sample,fees,null,combined,true);
    assert.deepEqual(Object.fromEntries(result.plans.map(p=>[p.used.join(","),p.total])),Object.fromEntries(expected));
    for(const plan of result.plans)plan.allocations.forEach((a,j)=>{assert.equal(a[0]+a[1],j+1);a.forEach((v,i)=>{assert.ok(Number.isInteger(v)&&v>=0);if(v)assert.notEqual(P.cents(sample[j].prices[i]),null);});});
    assert.equal(result.best?.total??null,expected.size?Math.min(...expected.values()):null);
  }
}
console.log("Optional package splitting tests passed (8748 scenarios)");
