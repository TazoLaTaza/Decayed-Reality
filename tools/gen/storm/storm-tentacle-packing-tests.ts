import assert from "node:assert/strict";
import { encodeStormPose, decodeStormPose, STORM_POSE_MAX, stormPoseMolang, encodeStormA1Effects, decodeStormA1Effects } from "../../../src/systems/stormTentaclePose.ts";

const expressions=stormPoseMolang("packed"),math={floor:Math.floor,mod:(a:number,b:number)=>Math.fround(a-Math.fround(Math.floor(a/b)*b)),clamp:(v:number,a:number,b:number)=>Math.max(a,Math.min(b,v))};
let checked=0;
for(let owner=1;owner<=5;owner++)for(let yaw=0;yaw<64;yaw++)for(let pitch=0;pitch<64;pitch++)for(const curl of [0,1,15,30,31])for(const extension of [0,1,7,14,15]){
 const pose={yaw:-90+yaw/63*180,pitch:-90+pitch/63*180,curl:curl/31,extension:extension/15},packed=encodeStormPose(owner,pose),decoded=decodeStormPose(Math.fround(packed))!;
 assert.equal(decoded.owner,owner);assert.ok(packed<=STORM_POSE_MAX);assert.equal(encodeStormPose(decoded.owner,decoded.pose),packed);
 for(const[factor,radix,digit]of [[1,8,owner],[8,64,yaw],[512,64,pitch],[32768,32,curl],[1048576,16,extension]])assert.equal(math.mod(Math.floor(Math.fround(Math.fround(packed)/factor)),radix),digit);
 for(const key of ["yaw","pitch","curl","extension"] as const)assert.ok(Math.abs(decoded.pose[key]-pose[key])<1e-10);
 checked++;
}
for(const packed of [1,5,1048573,8388605,16777213])for(const key of ["yaw","pitch","curl","extension"] as const){const evaluated=new Function("packed","math",`return ${expressions[key]}`)(Math.fround(packed),math);assert.ok(Math.abs(evaluated-decodeStormPose(packed)!.pose[key])<1e-10);}
assert.equal(decodeStormPose(0),undefined);assert.equal(decodeStormPose(6),undefined);assert.equal(decodeStormPose(7),undefined);
for(const value of [-1,STORM_POSE_MAX+1,1.5,NaN])assert.throws(()=>decodeStormPose(value));
assert.throws(()=>encodeStormPose(0,{yaw:0,pitch:0,curl:0,extension:1}));
const channels=[1,3,5].map(owner=>encodeStormPose(owner,{yaw:owner*10,pitch:-owner*10,curl:owner/5,extension:1})),before=channels.slice();channels[1]=encodeStormPose(2,{yaw:-90,pitch:90,curl:1,extension:0});assert.equal(channels[0],before[0]);assert.equal(channels[2],before[2]);assert.deepEqual(channels.map(p=>decodeStormPose(p)!.owner),[1,2,5]);
console.log(`${checked} quantized round trips passed; three independent channels; range 0..${STORM_POSE_MAX}; yaw/pitch error <= ${90/63} degrees, curl <= ${0.5/31}, extension <= ${0.5/15}.`);

let effectsChecked=0;
for(let stretch=0;stretch<16;stretch++)for(const tick of [0,1,7199,7200,7201,1234567])for(let lost=0;lost<16;lost++){
 const packed=encodeStormA1Effects(1+stretch/15*.2,tick,1-lost/15),decoded=decodeStormA1Effects(Math.fround(packed));assert.equal(packed%8,6);assert.ok(packed<=STORM_POSE_MAX);assert.ok(Math.abs(decoded.stretch-(1+stretch/15*.2))<1e-10);assert.equal(decoded.time,(tick%7200)/20);assert.ok(Math.abs(decoded.distalScale-(1-lost/15))<1e-10);effectsChecked++;
}
for(const n of [NaN,Infinity])assert.throws(()=>encodeStormA1Effects(n,0,1));
console.log(`${effectsChecked} stretch/sleep-clock/sever-scale float32 metadata round trips passed with no added Entity Properties.`);
