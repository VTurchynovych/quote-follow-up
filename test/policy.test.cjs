const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { evaluateQuotes, reviewBatch } = require('../src/policy.js');
const build = require('../n8n/build.cjs');
const batch = require('../examples/batch.json');
const expected = require('../examples/decisions.json');
const time = '2026-03-16T16:00:00Z';
const yes = { id:'P', quote:'A', source:'WEB', at:time, kind:'granted' };
const kit = (events=[yes], arrivals=[]) => ({quotes:[{id:'A',due:time}],asOf:time,checkAt:time,events,arrivals});
const change = (kind, fields) => ({...yes, id:'C', kind, ...fields});
const key = (rows) => rows.filter(r=>r.status==='DRAFT').map(r=>r.draftKey);
test('two-minute replay equals the complete eight-row fixture', () => {
  assert.deepEqual(reviewBatch(batch), expected);
  assert.equal(evaluateQuotes(batch).filter(r=>r.status==='DRAFT').length,3);
  assert.deepEqual(key(reviewBatch(batch)), ['Q-043/follow-up/1']);
  assert.deepEqual(reviewBatch(batch).filter(r=>r.removed).map(r=>r.quote), ['Q-041','Q-042']);
});
test('an exact repeat has one decision, never a second draft', () => {
  const d=reviewBatch(kit([yes,{...yes}]))[0];
  assert.equal(d.repeats,1); assert.equal(d.draftKey,'A/follow-up/1');
});
test('a repeated batch does not add candidates', () => {
  const copy = { ...batch, events:[...batch.events,...batch.events], arrivals:[...batch.arrivals,...batch.arrivals] };
  const omitCounter = rows => rows.map(({repeats,...d})=>d);
  assert.deepEqual(omitCounter(reviewBatch(copy)),omitCounter(expected));
});
test('event IDs are scoped to a producer', () => {
  assert.equal(reviewBatch(kit([yes,{...yes,source:'CRM'}]))[0].repeats,0);
});
test('one reused event ID blocks both affected quotes', () => {
  const data=kit([yes,{...yes, quote:'B'}]);data.quotes.push({...data.quotes[0],id:'B'});
  assert.deepEqual(reviewBatch(data).map(d=>d.status),['REVIEW','REVIEW']);
});
test('reversed input, shuffled arrivals and changed field order are immaterial', () => {
  const copy=structuredClone(batch);
  copy.quotes.reverse(); copy.events.reverse(); copy.arrivals.reverse();
  copy.events=copy.events.map(e=>Object.fromEntries(Object.entries(e).reverse()));
  assert.deepEqual(reviewBatch(copy),expected);
});
test('a repeat followed by a conflict stays blocked in all orders', () => {
  const a=[yes,yes,{...yes,kind:'declined'}];
  assert.deepEqual(reviewBatch(kit(a)),reviewBatch(kit([...a].reverse())));
  assert.equal(reviewBatch(kit(a))[0].repeats,null);
});
for (const kind of ['replied','accepted','booked','declined','sent','uncertain']) {
  test('a late '+kind+' removes a candidate', () => {
    const d=reviewBatch(kit([yes],[change(kind)]))[0];
    assert.equal(d.previous,'DRAFT');assert.equal(d.removed,true);
    assert.equal(d.status,kind==='uncertain'?'REVIEW':'STOP');assert.equal(d.draftKey,null);
  });
}
test('consent is explicit and opt-out is sticky for this quote', () => {
  assert.equal(reviewBatch(kit([]))[0].reason,'No permission');
  assert.equal(reviewBatch(kit([change('declined'),yes]))[0].reason,'Opted out');
});
test('a newly eligible quote cannot enter the already prepared queue', () => {
  const d=reviewBatch(kit([],[yes]))[0];assert.equal(d.reason,'Next run');assert.equal(d.draftKey,null);
});
test('a due date on the boundary is included, one second later waits', () => {
  const b=kit();assert.equal(reviewBatch(b)[0].status,'DRAFT');
  b.quotes[0].due='2026-03-16T16:00:01Z';assert.equal(reviewBatch(b)[0].status,'WAIT');
});
test('invalid dates, unsupported timestamps and unknown event types fail closed', () => {
  for(const at of ['2026-02-29T16:00:00Z','2026-03-16T16:00:00','16:01',false,2]) {
    const data=kit([yes,change('granted',{at})]);assert.equal(reviewBatch(data)[0].status,'REVIEW');
    const b=kit();b.quotes[0].due=at;assert.equal(reviewBatch(b)[0].reason,'Invalid deadline');
  }
  assert.equal(reviewBatch(kit([{...yes,kind:'granted?'}]))[0].reason,'Invalid event');
  assert.equal(reviewBatch(kit([change('declined',{at:'2027-01-01T00:00:00Z'})]))[0].status,'REVIEW');
});
test('invalid snapshots or untraceable keys cannot return a partial queue', () => {
  const b=kit();assert.throws(()=>reviewBatch({...b,asOf:'bad'}),/UTC/);
  assert.throws(()=>reviewBatch({...b,checkAt:'2026-01-01T00:00:00Z'}),/predates/);
  assert.throws(()=>reviewBatch({...b,quotes:[...b.quotes,...b.quotes]}),/duplicate/);
  assert.throws(()=>reviewBatch(kit([yes],[{...yes,quote:'UNKNOWN'}])),/attribute/);
  assert.throws(()=>reviewBatch({...b,arrivals:undefined}),/second snapshot/);
});
test('execution is pure and does not change the supplied batch', () => {
  const copy=structuredClone(batch);reviewBatch(copy);assert.deepEqual(copy,batch);
});
test('workflow export matches source and uses only local manual nodes', () => {
  const text=fs.readFileSync(path.join(__dirname,'../n8n/quote-review.json'),'utf8').replace(/\r\n/g,'\n');
  assert.equal(text, build());
  const flow=JSON.parse(text);assert.equal(flow.active,false);
  assert.equal(flow.nodes.filter(x=>x.type==='n8n-nodes-base.manualTrigger').length,1);
  for(const node of flow.nodes) {
    assert.ok(/^n8n-nodes-base\.(manualTrigger|code|if|merge|stickyNote)$/.test(node.type));
    assert.equal(node.credentials,undefined);
    assert.doesNotMatch(node.parameters.jsCode||'',/\b(?:httpRequest|require|fetch|process|eval)\b/);
  }
});

test('the offline browser loads the same eight estimates and both arrivals', () => {
  const script=fs.readFileSync(path.join(__dirname,'../demo/fixture.js'),'utf8').trim();
  assert.ok(script.startsWith('const SAMPLE = ') && script.endsWith(';'));
  assert.deepEqual(JSON.parse(script.slice('const SAMPLE = '.length,-1)),batch);
});
test('captured n8n output matches the policy and both lanes ran', () => {
  const captured=require('../examples/verified-run.json');
  assert.deepEqual(captured.result,reviewBatch(batch));
  assert.deepEqual(captured.nodes.find(n=>n.node==='Draft allowed?').outputs,[1,7]);
  assert.equal(captured.nodes.length,8);
  assert.equal(captured.lastNode,'Assert eight outcomes');
});
