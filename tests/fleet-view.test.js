const assert = require('node:assert/strict');
const V = require('../fleet-view.js');
const printer = {name:'Saturn',id:'saturn',type:'elegoo-resin',technology:'resin',location:'Workshop',lifecycle:'active',connection:{state:'online'},job:{state:'printing'}};
assert.equal(V.matches(printer,'printing','resin','SATURN'),true);
const stale = {...printer, connection:{state:'stale'}};
assert.equal(V.state(stale),'Stale data');
assert.equal(V.matches(stale,'printing','all',''),false);
assert.equal(V.attention(stale),true);
assert.deepEqual(V.totals([printer, stale]),{all:2,printing:1,attention:1,ready:0});
assert.equal(V.duration(null),'Not reported');
assert.equal(V.age(null),'No observation yet');
assert.equal(V.state({...printer,lifecycle:'retired'}),'Retired');
const paused = {...printer,id:'eighttrack',name:'EightTrack',job:{state:'paused'}};
assert.deepEqual(V.attentionSummary([printer,paused]),{
  count:1,description:'EightTrack · Print paused',hint:'Open printer →',printerId:'eighttrack'
});
const offline = {...printer,id:'sam',name:'Sam',connection:{state:'offline'}};
assert.deepEqual(V.attentionSummary([paused,offline]),{
  count:2,description:'EightTrack · Print paused; Sam · Offline',hint:'Review printers →',printerId:null
});
assert.equal(V.attentionSummary([printer]).description,'No printers need review');
assert.equal(V.attentionSummary([printer]).printerId,null);
assert.deepEqual(V.attentionReasons({...paused,lifecycle:'maintenance',connection:{state:'stale'}}),
  ['Status is stale','Print paused','In maintenance']);
assert.equal(V.attentionSummary([paused,offline,{...offline,id:'third',name:'Third'}]).description,
  'EightTrack · Print paused; Sam · Offline; +1 more');
console.log('Fleet presentation: stale work excluded from active totals, resin search and unknown values passed.');
