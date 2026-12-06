const assert=require("node:assert/strict");const {analyze}=require("./history-core.js");
const rows=[{source:"A",day:"2026-12-01",cents:100},{source:"A",day:"2026-12-02",cents:200},{source:"B",day:"2026-12-02",cents:150}];
assert.equal(analyze(rows,160).lowest,150);
assert.deepEqual(analyze(rows,160).matches.map(r=>r.source),["B"]);
assert.equal(analyze(rows,100).matches.length,0);
assert.equal(analyze(rows,200).matches.length,2);
assert.equal(analyze([],100).lowest,null);
assert.throws(()=>analyze(rows,0));console.log("History preview tests passed");