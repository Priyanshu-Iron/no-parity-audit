const {test}=require('node:test');const assert=require('node:assert/strict');const A=require('./audit.js');
test('revenue denominator, edge cases and target',()=>{assert.equal(A.revenue(100000,65000).value,65);assert.equal(A.revenue(100,0).state,'pass');assert.equal(A.revenue(0,0).state,'none');assert.equal(A.revenue(100,101).state,'error');assert.equal(A.revenue('',0).state,'none')});
test('matched effort',()=>{assert.equal(A.effort(3,5,20,20).state,'fail');assert.equal(A.effort(3,3,3,3).state,'pass');assert.equal(A.effort(3,3,3,3,true).state,'fail');assert.equal(A.effort(0,2,3,3).state,'none')});
test('acknowledgement uses all requests',()=>{assert.equal(A.speed(60,100,93,100,24,120).value,93);assert.equal(A.speed(60,20,19,19,5,59).state,'pass');assert.equal(A.speed(60,20,20,19,null,null).state,'error');assert.equal(A.speed(60,20,18,20,80,10).state,'error')});
test('official rate scenarios',()=>{const x=A.scenario(11.3,'seven','range');assert.equal(x.low.toFixed(2),'30.28');assert.equal(x.high.toFixed(2),'37.86');assert.equal(A.scenario(11.3,'month','range').low.toFixed(2),'4.78');assert.equal(A.scenario(0,'seven','range').low,0);assert.equal(A.scenario(-1,'seven'),null)});
test('CSV unacknowledged and duplicates',()=>{const s=A.parseLog('request_id,ack_seconds\na,15\nb,30\nc,\nd,70',60);assert.deepEqual(s,{requests:4,acked:3,ontime:2,p50:30,p95:70});assert.throws(()=>A.parseLog('request_id,ack_seconds\na,1\na,2',60),/Duplicate/);assert.throws(()=>A.parseLog('request_id,ack_seconds\na,-4',60),/Invalid/)});

test('effort needs at least one pair and equal counts',()=>{
  assert.equal(A.effort(3,3,20,19).state,'error');
  assert.equal(A.effort(3,3,0,1).state,'error');
  assert.equal(A.effort(3,3,0,0).state,'none');
  assert.equal(A.effort(3,3,1,null).state,'none');
});

test('SLA bounds use acknowledged cases for each optional percentile',()=>{
  assert.equal(A.speed(60,100,100,100,120,180).state,'error');
  assert.equal(A.speed(60,100,0,100,60).state,'error');
  assert.equal(A.speed(60,100,3,5,61).state,'error');
  assert.equal(A.speed(60,100,2,5,60).state,'error');
  for(const median of [45,60,75]){
    assert.equal(A.speed(60,100,2,4,median,90).state,'fail');
  }
  assert.equal(A.speed(60,100,19,20,null,60).state,'fail');
  assert.equal(A.speed(60,100,19,20,null,61).state,'error');
  assert.equal(A.speed(60,100,19,21,null,60).state,'error');
  assert.equal(A.speed(60,100,19,21,null,61).state,'fail');
  assert.equal(A.speed(60,100,0,0,null,0).state,'error');
  assert.equal(A.speed(60,100,100,100).p95,null);
});

test('revocation includes unknowns and requires every withdrawal to have a confirmed block',()=>{
  const mixed=A.revocation('5','3','1');
  assert.equal(mixed.value,60);
  assert.equal(mixed.unknown,1);
  assert.equal(mixed.state,'fail');
  const unresolved=A.revocation(4,0,0);
  assert.equal(unresolved.unknown,4);
  assert.equal(unresolved.value,0);
  assert.equal(unresolved.allowed,0);
  assert.equal(unresolved.state,'fail');
  assert.equal(A.revocation(1,0,1).unknown,0);
  assert.equal(A.revocation(100000,99999,0).state,'fail');
  assert.equal(A.revocation(1,1,0).state,'pass');
  assert.equal(A.revocation(1,1,0).value,100);
});

test('missing sample and impossible counts never pass',()=>{
  for(const counts of [[0,0,0],['',0,0],[4,3,null],[4,undefined,1]]){
    assert.equal(A.revocation(...counts).state,'none');
  }
  for(const counts of [[0,1,0],[1,2,''],[3,2,2],[3,-1,0],[2,1,.5],[' ',0,0],[3,NaN,0],
    [Infinity,0,0],[Number.MAX_SAFE_INTEGER+1,0,0]]){
    assert.equal(A.revocation(...counts).state,'error');
  }
});

test('retention disclosure distinguishes an absent explanation from missing evidence',()=>{
  assert.equal(A.retentionDisclosure('yes').state,'explained');
  assert.equal(A.retentionDisclosure('no').state,'unexplained');
  for(const answer of ['',null,undefined,'unknown','blocked']){
    assert.equal(A.retentionDisclosure(answer).state,'unknown');
  }
});

const header='request_id,withdrawn_at,acknowledged_at,fetch_at,fetch_outcome';
const start='2026-12-01T00:00:00Z',later='2026-12-01T00:00:00.001Z';
const events=(...rows)=>[header,...rows].join('\r\n');

test('paired events use independent denominators for timing and confirmed blocks',()=>{
  const csv=events(`a,${start},${start},,`,`b,${start},${later},${later},allowed`,
    `c,${start},,${later},blocked`,`d,${start},,${later},unknown`,`e,${start},,${later},`);
  const data=A.parseLog('\uFEFF'+csv,.001);
  assert.equal(data.requests,5);
  assert.equal(data.acked,2);
  assert.equal(data.ontime,2);
  assert.equal(data.p50,.0005);
  assert.equal(data.p95,.001);
  assert.deepEqual(data.revocation,A.revocation(5,1,1));
  assert.equal(data.revocation.unknown,3);
  assert.equal(A.parseLog(csv,'').ontime,null);
  assert.equal(A.parseLog(csv,'').revocation.value,20);
  assert.throws(()=>A.parseLog('request_id,ack_seconds\na,1',''),/positive SLA/);
});

test('reject invalid pairings instead of silently shrinking the sample',()=>{
  const row=`a,${start},,,`;
  assert.throws(()=>A.parseLog(events(row,row),60),/Duplicate.*3/);
  for(const invalid of [`a,${start},,${start},blocked`,`a,${later},,${start},allowed`,
    `a,${later},${start},,`,`a,${start},,,blocked`,`a,${start},,,allowed`,
    `a,${start},,${later},failed`,'a,2026-02-29T00:00:00Z,,,','a,2026-12-01T00:00:00,,,',
    'a,,,,',`,${start},,,`,`a,${start},,`]){
    assert.throws(()=>A.parseLog(events(invalid),60),/row 2/);
  }
});

test('CSV rejects excess rows and fields even at the split limits',()=>{
  const header='request_id,ack_seconds\n';
  assert.throws(()=>A.readLog(header+'a,1'+','.repeat(100000)),/Malformed CSV row 2/);
  assert.throws(()=>A.readLog(header+'a,1\n'.repeat(100001)),/100,000/);
  assert.throws(()=>A.readLog('request_id,withdrawn_at,acknowledged_at,fetch_at,fetch_outcome\na,,,,,'),/Malformed/);
  assert.deepEqual(A.readLog(header+'<img src=x>,1\r\n__proto__,2'),{requests:2,latencies:[1,2]});
});
