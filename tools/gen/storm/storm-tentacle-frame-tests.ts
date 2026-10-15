import assert from "node:assert/strict";
import { encodeStormFrame, decodeStormFrame, stormFrameMolang, STORM_FRAME_BITS } from "../../../src/systems/stormTentacleFrame.ts";
let seed=123456789;
const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
const expressions=Array.from({length:5},(_,owner)=>new Function("b","math",`return ${stormFrameMolang(Array.from({length:8},(_,i)=>`b[${i}]`),owner*19,19)}`));
for(let sample=0;sample<20000;sample++){
 const poses=Array.from({length:5},()=>({pose:{yaw:random()*180-90,pitch:random()*180-90,curl:random(),extension:random()},stretch:random()<0.2?1.2:1,disabled:random()<0.3,distalScale:random()<0.5?0:random()})),tick=Math.floor(random()*1000000),banks=encodeStormFrame(poses,tick),decoded=decodeStormFrame(banks.map(Math.fround));
 assert.equal(decoded.time,tick%7200/20);
 for(const[bank,bits]of STORM_FRAME_BITS.entries()){assert.ok(banks[bank]<2**bits);assert.equal(Math.fround(banks[bank]),banks[bank]);}
 for(let owner=0;owner<5;owner++){
  const a=poses[owner],b=decoded.poses[owner];assert.ok(Math.abs(a.pose.yaw-b.pose.yaw)<=90/62+1e-10);assert.ok(Math.abs(a.pose.pitch-b.pose.pitch)<=90/62+1e-10);assert.equal(b.disabled,a.disabled);
  if(a.disabled){assert.equal(b.pose.curl,1);assert.ok(Math.abs(a.distalScale-b.distalScale)<=1/30+1e-10);}
  else{assert.ok(Math.abs(a.pose.curl-b.pose.curl)<=1/30+1e-10);assert.equal(b.stretch,a.stretch);assert.ok(Math.abs(b.pose.extension-(a.stretch>1?1:a.pose.extension))<=0.125+1e-10);}
  const reconstructed=expressions[owner](banks,{floor:Math.floor,mod:(a:number,b:number)=>a%b});assert.equal(reconstructed,expressions[owner](banks.map(Math.fround),{floor:Math.floor,mod:(a:number,b:number)=>a%b}));
  const changed=poses.map(p=>({...p,pose:{...p.pose}}));changed[owner].pose.yaw=changed[owner].pose.yaw>0?-90:90;const next=decodeStormFrame(encodeStormFrame(changed,tick));for(let other=0;other<5;other++)if(other!==owner)assert.deepEqual(next.poses[other],decoded.poses[other]);
 }
}
assert.throws(()=>encodeStormFrame([],0));assert.throws(()=>decodeStormFrame(Array(8).fill(16777216)));
console.log("100000 independent owner frame round trips, float32/Molang reconstruction, clock wrapping and cross-owner isolation passed.");
