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
if([grant,withdraw,grantN,withdrawN].some(x=>x===null))return none();
if(![grant,withdraw,grantN,withdrawN].every(valid)||!Number.isInteger(grantN)||!Number.isInteger(withdrawN))return error('Enter valid non-negative steps and whole-number sample sizes.');
if(!grant||!grantN||!withdrawN)return none('A matched sample and non-zero grant step count are needed.');
const v=withdraw/grant;return result(v<=1&&!blockers?'pass':'fail',v,blockers?'Additional mandatory blockers were reported.':v<=1?'Withdrawal requires no more median steps than granting.':'Withdrawal requires more median steps than granting.');
}
function speed(sla,requests,ontime,acked,p50,p95){
const vals=[sla,requests,ontime,acked,p50,p95].map(num);[sla,requests,ontime,acked,p50,p95]=vals;
if([sla,requests,ontime,acked].some(x=>x===null))return none();
if(![sla,requests,ontime,acked].every(valid)||![requests,ontime,acked].every(Number.isInteger)||ontime>acked||acked>requests||sla===0)return error('Use a positive SLA and consistent counts: on-time ≤ acknowledged ≤ total.');
if((p50!==null&&!valid(p50))||(p95!==null&&!valid(p95))||(p50!==null&&p95!==null&&p95<p50)||(acked===0&&(p50!==null||p95!==null)))return error('Check acknowledgement latency values.');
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
function percentile(values,p){if(!values.length)return null;let a=[...values].sort((x,y)=>x-y);return a[Math.max(0,Math.ceil(p*a.length)-1)];}
function parseLog(text,sla){
sla=num(sla);if(sla===null||!valid(sla)||sla===0)throw new Error('Enter a positive SLA first.');
const lines=text.replace(/^\uFEFF/,'').trim().split(/\r?\n/);if(lines[0].trim().toLowerCase()!=='request_id,ack_seconds')throw new Error('CSV must start with request_id,ack_seconds.');
if(lines.length<2||lines.length>100001)throw new Error('Provide 1–100,000 rows.');
let seen=new Set(), lat=[];let ontime=0;
for(const [i,line] of lines.slice(1).entries()){
const row=line.split(',');if(row.length!==2||!row[0].trim())throw new Error('Malformed CSV row '+(i+2));
const id=row[0].trim();if(seen.has(id))throw new Error('Duplicate request ID in row '+(i+2));seen.add(id);const x=row[1].trim();if(x==='')continue;
const t=Number(x);if(!valid(t))throw new Error('Invalid acknowledgement seconds in row '+(i+2));lat.push(t);if(t<=sla)ontime++;
}
return {requests:seen.size,acked:lat.length,ontime,p50:percentile(lat,.5),p95:percentile(lat,.95)};
}
return {rates,revenue,effort,speed,scenario,percentile,parseLog};
});
