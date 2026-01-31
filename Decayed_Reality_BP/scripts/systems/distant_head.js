import { system } from "@minecraft/server";
import { cache } from "./cache.js";

const SEATS={
destroyer:[[-14,6.5,13.5],[-1.2,0,13],[9,8.5,19]],
huge_destroyer:[[-14,7.5,11.5],[-1.2,1,13],[9,9.5,18]],
devour:[[-1.4,2,12]],
devour_three:[[-15,7.5,9],[-1.4,2,12],[11.5,6,11]],
severed:[[1,-0.5,10.5]],
severed_three:[[0.7,-2,8],[-4.4,-1.3,6.1],[6,-0.9,6.1]]
};

const CFG={
ACQ_D2:512*512,KEEP_D2:256*256,
ANCHOR_MAX_D2:640*640,HELP_D2:420*420,
SMOOTH:0.35,SNAP_D2:7*7,DEAD_D2:0.001,
LOCK_RIDER_ROTATION:90,ROTATE_RIDER_BY:0,ROT_SMOOTH:0.35,
USE_PITCH:false,PITCH_MAX:80
};

const headToStorm=new Map(),stormToSlots=new Map(),stormKey=new Map(),headState=new Map();
let run=-1,probe=-1;

function* flat(v){if(!v)return;if(Array.isArray(v))for(const a of v)yield* flat(a);else yield v}
const ok=e=>{try{return typeof e?.isValid==="function"?e.isValid():!!e?.isValid}catch{return false}};
const d2=(a,b)=>{const dx=a.x-b.x,dy=a.y-b.y,dz=a.z-b.z;return dx*dx+dy*dy+dz*dz};
const clamp=(n,a,b)=>n<a?a:n>b?b:n;
const wrap180=a=>{a%=360;if(a>180)a-=360;else if(a<-180)a+=360;return a};
const yawDiff=(t,c)=>wrap180(t-c);
const lerp=(a,b,t)=>a+(b-a)*t;
const lerpAngle=(cur,tgt,t)=>wrap180(cur+yawDiff(tgt,cur)*t);

const hasTag=(e,t)=>{try{return !!e?.hasTag?.(t)}catch{return false}};
const getSkinId=e=>{try{return e.getComponent("minecraft:skin_id")?.value??0}catch{return 0}};
const hasFamily=(e,f)=>{try{return !!e.getComponent("minecraft:type_family")?.hasTypeFamily(f)}catch{return false}};

const isRideHead=e=>e?.typeId==="decayed:storm_head"||(e?.typeId==="minecraft:ender_dragon"&&hasTag(e,"dragon_head"));
const isBodyStorm=e=>{
if(!ok(e)||e.typeId!=="minecraft:ender_dragon")return false;
if(hasTag(e,"dragon_head"))return false;
if(getSkinId(e)===10)return false;
return hasFamily(e,"main_wither_storm");
};
const isSideAnchor=e=>{
if(!ok(e)||e.typeId!=="minecraft:ender_dragon")return false;
if(hasTag(e,"dragon_head"))return false;
return hasTag(e,"s_l")||hasTag(e,"s_r");
};

function phaseOf(storm){try{return storm.getProperty("decayed:storm_phases")}catch{return "phase4"}}
function seatSetFor(phase,headCount){
if(phase==="phase5"||phase==="phase5_5")return SEATS.huge_destroyer;
if(phase==="phase_devour")return headCount>=3?SEATS.devour_three:SEATS.devour;
if(phase==="severed_left"||phase==="severed_right")return headCount>=3?SEATS.severed_three:SEATS.severed;
return SEATS.destroyer;
}

function basisYaw(yawDeg){
const y=yawDeg*Math.PI/180,sy=Math.sin(y),cy=Math.cos(y);
const f={x:-sy,y:0,z:cy},u={x:0,y:1,z:0},r={x:cy,y:0,z:sy},l={x:-r.x,y:0,z:-r.z};
return{f,u,l};
}
function localToWorld(origin,yaw,off){
const b=basisYaw(yaw);
return{x:origin.x+b.l.x*off[0]+b.u.x*off[1]+b.f.x*off[2],
y:origin.y+b.l.y*off[0]+b.u.y*off[1]+b.f.y*off[2],
z:origin.z+b.l.z*off[0]+b.u.z*off[1]+b.f.z*off[2]};
}

function currentBodies(){const out=[];for(const e of flat(cache.dragons))if(isBodyStorm(e))out.push(e);return out}
function currentAnchors(){const out=[];for(const e of flat(cache.dragons))if(isSideAnchor(e))out.push(e);return out}
function currentHeads(){
const out=[];
for(const h of flat(cache.stormHeads))if(ok(h))out.push(h);
for(const d of flat(cache.dragons))if(ok(d)&&isRideHead(d))out.push(d);
return out;
}

function nearestTaggedDragon(storm,anchors,tag){
let best=null,bd=Infinity;
for(const a of anchors){
if(a.dimension.id!==storm.dimension.id)continue;
if(!hasTag(a,tag))continue;
const dd=d2(a.location,storm.location);
if(dd<bd){bd=dd;best=a;}
}
return best&&bd<=CFG.ANCHOR_MAX_D2?best:null;
}

function nearestHelperFromCache(storm,isLeft){
let best=null,bd=Infinity;
const list=isLeft?cache.s_l2:cache.s_r2;
for(const e of flat(list)){
if(!ok(e)||e.dimension.id!==storm.dimension.id)continue;
const dd=d2(e.location,storm.location);
if(dd<bd){bd=dd;best=e;}
}
if(best&&bd<=CFG.HELP_D2)return best;

let ents=[];
try{ents=storm.dimension.getEntities({type:"decayed:direction_helper",location:storm.location,maxDistance:260});}catch{return null}
const needTag=isLeft?"s_l":"s_r",needName=needTag;
best=null;bd=Infinity;
for(const e of ents){
if(!ok(e))continue;
let hit=false;
try{hit=e.hasTag?.(needTag)}catch{}
if(!hit){try{hit=(e.nameTag===needName)}catch{}}
if(!hit)continue;
const dd=d2(e.location,storm.location);
if(dd<bd){bd=dd;best=e;}
}
return best&&bd<=CFG.HELP_D2?best:null;
}

function anchorFor(storm,phase,anchors){
if(phase==="severed_left")return nearestTaggedDragon(storm,anchors,"s_l")||nearestHelperFromCache(storm,true)||storm;
if(phase==="severed_right")return nearestTaggedDragon(storm,anchors,"s_r")||nearestHelperFromCache(storm,false)||storm;
return storm;
}

function bindHeads(heads,bodies){
const byId=new Map(bodies.map(s=>[s.id,s]));
const alive=new Set(heads.map(h=>h.id));
for(const hid of [...headToStorm.keys()])if(!alive.has(hid)){headToStorm.delete(hid);headState.delete(hid)}
for(const h of heads){
let sid=headToStorm.get(h.id),s=sid?byId.get(sid):null;
if(s){
if(h.dimension.id!==s.dimension.id||d2(h.location,s.location)>CFG.KEEP_D2)s=null;
}
if(!s){
let best=null,bd=Infinity;
for(const st of bodies){
if(st.id===h.id)continue;
if(h.dimension.id!==st.dimension.id)continue;
const dd=d2(h.location,st.location);
if(dd<bd){bd=dd;best=st;}
}
if(best&&bd<=CFG.ACQ_D2)headToStorm.set(h.id,best.id);
else headToStorm.delete(h.id);
}
}
}

function buildBoundByStorm(headsById){
const out=new Map();
for(const [hid,sid] of headToStorm){
const h=headsById.get(hid);
if(!h)continue;
let a=out.get(sid);
if(!a)out.set(sid,a=[]);
a.push(hid);
}
return out;
}

function assignSlots(bodies,headsById){
const bound=buildBoundByStorm(headsById);
for(const s of bodies){
const sid=s.id,phase=phaseOf(s);
const ids=bound.get(sid)||[];
const seats=seatSetFor(phase,ids.length);
const key=`${phase}:${seats.length}`;
if(stormKey.get(sid)!==key){stormKey.set(sid,key);stormToSlots.delete(sid);}
let slots=stormToSlots.get(sid);
if(!slots||slots.length!==seats.length)slots=new Array(seats.length).fill(null);

const live=new Set(ids);
for(let i=0;i<slots.length;i++)if(slots[i]&&!live.has(slots[i]))slots[i]=null;

const used=new Set(slots.filter(Boolean));
for(const hid of ids){
if(used.has(hid))continue;
let placed=false;
for(let i=0;i<slots.length&&i<3;i++)if(!slots[i]){slots[i]=hid;placed=true;break;}
if(!placed)break;
used.add(hid);
}
stormToSlots.set(sid,slots);
}
return bound;
}

function smoothPos(hid,cur,target){
let st=headState.get(hid);
if(!st){st={x:cur.x,y:cur.y,z:cur.z,yaw:null};headState.set(hid,st)}
const dx=target.x-st.x,dy=target.y-st.y,dz=target.z-st.z;
const dd=dx*dx+dy*dy+dz*dz;
if(dd<=CFG.DEAD_D2)return null;
if(dd>=CFG.SNAP_D2){st.x=target.x;st.y=target.y;st.z=target.z;}
else{st.x+=dx*CFG.SMOOTH;st.y+=dy*CFG.SMOOTH;st.z+=dz*CFG.SMOOTH;}
return{x:st.x,y:st.y,z:st.z};
}

function lockedRotation(h,bodyYaw){
let r;try{r=h.getRotation()}catch{return null}
const st=headState.get(h.id)||{yaw:r.y};
const desired=wrap180(bodyYaw+CFG.ROTATE_RIDER_BY);
let yaw=r.y,dy=wrap180(yaw-desired);
if(dy>CFG.LOCK_RIDER_ROTATION)yaw=wrap180(desired+CFG.LOCK_RIDER_ROTATION);
else if(dy<-CFG.LOCK_RIDER_ROTATION)yaw=wrap180(desired-CFG.LOCK_RIDER_ROTATION);
const prev=st.yaw==null?r.y:st.yaw;
const ny=lerpAngle(prev,yaw,CFG.ROT_SMOOTH);
st.yaw=ny;headState.set(h.id,st);
return{x:clamp(r.x,-CFG.PITCH_MAX,CFG.PITCH_MAX),y:ny};
}

function tick(){
const bodies=currentBodies();
if(!bodies.length){stop();startProbe();return;}
const anchors=currentAnchors();
const heads=currentHeads();
if(!heads.length)return;

bindHeads(heads,bodies);
const headsById=new Map(heads.map(h=>[h.id,h]));
const boundByStorm=assignSlots(bodies,headsById);

for(const s of bodies){
const sid=s.id,phase=phaseOf(s);
const slots=stormToSlots.get(sid)||[];
const headCount=(boundByStorm.get(sid)||[]).length;
const seats=seatSetFor(phase,headCount);
if(!slots.length||!seats.length)continue;

let rot={x:0,y:0};try{rot=s.getRotation()}catch{}
const bodyYaw=rot.y,usedYaw=bodyYaw,usedPitch=CFG.USE_PITCH?rot.x:0;

const anc=anchorFor(s,phase,anchors);
const origin=(ok(anc)&&anc.dimension.id===s.dimension.id)?anc.location:s.location;

for(let i=0;i<seats.length&&i<3;i++){
const hid=slots[i];
if(!hid)continue;
const h=headsById.get(hid);
if(!h||!ok(h)||h.dimension.id!==s.dimension.id)continue;

const target=localToWorld(origin,usedYaw,seats[i]);
const sm=smoothPos(hid,h.location,target);
if(!sm)continue;

const opt={dimension:s.dimension,checkForBlocks:false,keepVelocity:false};
const rr=lockedRotation(h,usedYaw);
if(rr)opt.rotation=rr;
try{h.teleport(sm,opt)}catch{}
}
}
}

function start(){if(run!==-1)return;run=system.runInterval(tick,1)}
function stop(){if(run===-1)return;system.clearRun(run);run=-1}
function startProbe(){
if(probe!==-1)return;
probe=system.runInterval(()=>{
let found=false;
for(const e of flat(cache.dragons))if(isBodyStorm(e)){found=true;break;}
if(found){system.clearRun(probe);probe=-1;start();}
},1);
}
startProbe();
