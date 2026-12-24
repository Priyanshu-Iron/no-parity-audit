/* Pure functions shared by the offline UI and Node tests. */
(function(root,factory){const api=factory(); if(typeof module==='object'&&module.exports)module.exports=api; else root.NoParity=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const rates=Object.freeze({
day:[.08,.08,.08,.08],short:[.162,.166,.171,.180],week:[.315,.324,.333,.350],month:[.423,.435,.447,.470],four:[1.360,1.440,1.530,1.700],seven:[2.680,2.840,3.010,3.350],thirteen:[3.840,4.080,4.320,4.800]
});
const absent=x=>x===null||x===undefined||x==='';
const valid=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0;
const num=x=>absent(x)?null:Number(x);
const none=(note='Missing evidence is not a pass.')=>({state:'none',value:null,note});
const error=note=>({state:'error',value:null,note});
const result=(state,value,note)=>({state,value,note});
function revenue(total,dependent){
total=num(total);dependent=num(dependent);
if(total===null||dependent===null)return none();
if(!valid(total)||!valid(dependent)||dependent>total)return error('Enter non-negative figures with consent-dependent revenue no greater than total.');
if(total===0)return none('No revenue denominator; cannot assess dependence.');
const v=dependent/total*100;return result(v===0?'pass':'fail',v,v===0?'No conditional revenue reported.':'Consent-dependent revenue merits review; it is not evidence of misconduct.');
}
function effort(grant,withdraw,grantN,withdrawN,blockers=false){
grant=num(grant);withdraw=num(withdraw);grantN=num(grantN);withdrawN=num(withdrawN);
if(grantN!==null&&withdrawN!==null&&grantN!==withdrawN)return error('Pair each grant with one withdrawal. The journey counts must match.');
if([grant,withdraw,grantN,withdrawN].some(x=>x===null))return none();
if(![grant,withdraw,grantN,withdrawN].every(valid)||!Number.isSafeInteger(grantN)||!Number.isSafeInteger(withdrawN))return error('Enter valid non-negative steps and whole-number sample sizes.');
if(!grant||!grantN)return none('At least one matched pair and a positive median grant step count are needed.');
const v=withdraw/grant;
if(!Number.isFinite(v))return error('Withdrawal effort exceeds the numeric range.');
return result(v<=1&&!blockers?'pass':'fail',v,blockers?'Additional mandatory blockers were reported.':v<=1?'Withdrawal requires no more median steps than granting.':'Withdrawal requires more median steps than granting.');
}
function speed(sla,requests,ontime,acked,p50,p95){
const vals=[sla,requests,ontime,acked,p50,p95].map(num);[sla,requests,ontime,acked,p50,p95]=vals;
if(sla!==null&&(!valid(sla)||sla===0))return error('Enter a positive SLA.');
if([sla,requests,ontime,acked].some(x=>x===null))return none();
if(![requests,ontime,acked].every(x=>valid(x)&&Number.isSafeInteger(x))||ontime>acked||acked>requests)return error('Use a positive SLA and consistent counts: on-time ≤ acknowledged ≤ total.');
if((p50!==null&&!valid(p50))||(p95!==null&&!valid(p95))||(p50!==null&&p95!==null&&p95<p50)||(acked===0&&(p50!==null||p95!==null)))return error('Check acknowledgement latency values.');
// With an even split the two middle times straddle the inclusive SLA.
const late=acked-ontime;
if(p50!==null&&ontime!==late&&(p50<=sla)!==(ontime>late))
  return error('Median acknowledgement time conflicts with the on-time count and SLA.');
// ceil(0.95 * n) without floating-point rounding at large counts.
const rank95=acked-Math.floor(acked/20);
if(p95!==null&&(p95<=sla)!==(ontime>=rank95))
  return error('95th percentile conflicts with the on-time count and SLA.');
if(requests===0)return none('No withdrawal requests to assess.');
const v=100*ontime/requests;return {...result(v>=95?'pass':'fail',v,`${requests-acked} unacknowledged; ${acked-ontime} acknowledged late.`),p50,p95,sla};
}
function scenario(fetches,period,tier='range'){
fetches=num(fetches);if(!valid(fetches)||fetches>100000||!Object.hasOwn(rates,period))return null;
const row=rates[period], selected=tier==='range'?row:[row[Number(tier)]];
if(selected.some(x=>!valid(x)))return null;
const low=Math.min(...selected),high=Math.max(...selected);
return {fetches,feeLow:low,feeHigh:high,low:fetches*low,high:fetches*high,noFetch:0,period,tier};
}
function percentile(values,p){
  if(!values.length)return null;
  const a=[...values].sort((x,y)=>x-y),middle=a.length/2;
  if(p===.5&&a.length%2===0)return a[middle-1]/2+a[middle]/2;
  return a[Math.max(0,Math.ceil(p*a.length)-1)];
}
// One observation per sampled withdrawal. Unresolved cases stay in the base.
function revocation(withdrawals,blocked,allowed){
  const counts=[withdrawals,blocked,allowed];
  const isCount=x=>(typeof x==='number'||(typeof x==='string'&&/^\d+$/.test(x)))&&
    Number.isSafeInteger(Number(x))&&Number(x)>=0;
  if(counts.some(x=>!absent(x)&&!isCount(x)))
    return error('Enter non-negative whole counts for all three fields.');
  if(!absent(withdrawals)&&Number(blocked??0)+Number(allowed??0)>Number(withdrawals))
    return error('Blocked plus allowed cannot exceed sampled withdrawals.');
  if(counts.some(absent))return none('Enter the sample size and both confirmed counts. Use 0 when none were confirmed.');
  [withdrawals,blocked,allowed]=counts.map(Number);
  if(!withdrawals)return none('No sampled withdrawals to assess.');
  const unknown=withdrawals-blocked-allowed;
  const note=allowed?'Future access succeeded after withdrawal. Review each allowed fetch.':
    unknown?'Some withdrawals lack a conclusive fetch result.':'Every sampled withdrawal has a confirmed block.';
  return {...result(blocked===withdrawals?'pass':'fail',100*blocked/withdrawals,note),
    withdrawals,blocked,allowed,unknown};
}

function retentionDisclosure(answer){
  if(answer==='yes')return {state:'explained',note:'The user was told what happens to previously shared data.'};
  if(answer==='no')return {state:'unexplained',note:'The user received no explanation of prior data retention.'};
  return {state:'unknown',note:'There is no evidence of what the user was told about retention.'};
}

const eventsHeader='request_id,withdrawn_at,acknowledged_at,fetch_at,fetch_outcome';
function timestamp(value,field,row){
  // Round-trip to reject normalised dates such as 31 February.
  if(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value)){
    const ms=Date.parse(value);
    const canonical=value.includes('.')?value:value.replace('Z','.000Z');
    if(Number.isFinite(ms)&&new Date(ms).toISOString()===canonical)return ms;
  }
  throw new Error('Invalid UTC '+field+' in row '+row);
}

const maxLogRows=100000;
function readLog(text){
  // Keep one extra row or field to detect overflow without splitting the entire file.
  const lines=text.replace(/^\uFEFF/,'').trim().split(/\r?\n/,maxLogRows+2);
  const header=lines[0].trim().toLowerCase();
  const events=header===eventsHeader;
  if(!events&&header!=='request_id,ack_seconds')throw new Error('Use the header from one of the two sample CSVs.');
  if(lines.length<2||lines.length>maxLogRows+1)throw new Error('Provide 1–100,000 rows.');
  const fieldCount=events?5:2;
  const seen=new Set(),latencies=[];
  let blocked=0,allowed=0;
  for(let i=1;i<lines.length;i++){
    const row=i+1;
    const fields=lines[i].split(',',fieldCount+1).map(s=>s.trim());
    if(fields.length!==fieldCount||!fields[0])throw new Error('Malformed CSV row '+row);
    const [id,start,ack,fetchAt,outcome]=fields;
    if(seen.has(id))throw new Error('Duplicate request ID in row '+row);
    seen.add(id);
    if(!events){
      if(start==='')continue;
      if(!valid(Number(start)))throw new Error('Invalid acknowledgement seconds in row '+row);
      latencies.push(Number(start));
      continue;
    }
    const withdrawn=timestamp(start,'withdrawn_at',row);
    if(ack){
      const seconds=(timestamp(ack,'acknowledged_at',row)-withdrawn)/1000;
      if(seconds<0)throw new Error('Acknowledgement before withdrawal in row '+row);
      latencies.push(seconds);
    }
    if(fetchAt&&timestamp(fetchAt,'fetch_at',row)<=withdrawn)
      throw new Error('Fetch must be after withdrawal in row '+row);
    if(!['','blocked','allowed','unknown'].includes(outcome))
      throw new Error('Invalid fetch outcome in row '+row);
    if(outcome==='blocked'||outcome==='allowed'){
      if(!fetchAt)throw new Error('Confirmed outcome requires a fetch timestamp in row '+row);
      if(outcome==='blocked')blocked++;
      else allowed++;
    }
  }
  // Retain only durations and aggregate counts so the SLA can be changed locally.
  const log={requests:seen.size,latencies};
  if(events)log.revocation=revocation(seen.size,blocked,allowed);
  return log;
}

function countOnTime(latencies,sla){
  sla=num(sla);
  return valid(sla)&&sla>0?latencies.filter(x=>x<=sla).length:null;
}
function summariseLog(log,sla){
  const {requests,latencies,revocation}=log;
  const ontime=countOnTime(latencies,sla);
  // A missing SLA leaves speed unassessed but does not prevent checking future access.
  if(ontime===null&&!(revocation&&absent(sla)))throw new Error('Enter a positive SLA first.');
  const summary={requests,acked:latencies.length,ontime,
    p50:percentile(latencies,.5),p95:percentile(latencies,.95)};
  if(revocation)summary.revocation=revocation;
  return summary;
}
function parseLog(text,sla){return summariseLog(readLog(text),sla);}
return {rates,revenue,effort,speed,revocation,retentionDisclosure,scenario,percentile,readLog,countOnTime,summariseLog,parseLog};
});
