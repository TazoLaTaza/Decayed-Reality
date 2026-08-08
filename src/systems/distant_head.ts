import { system, world } from "@minecraft/server";
import type { Entity, Vector2, Vector3 } from "@minecraft/server";
import { cache } from "../clusters/cache";
import { getStormDistractionFocus } from "./stormDistraction.js";
import { isStormHuntEligible } from "./stormHuntEligibility.js";

const TAU=Math.PI*2;
const SEATS={
  destroyer:[[-2.2,-1.5,15],[-15,5.5,14.5],[8,5.5,22]],
  huge_destroyer:[[-1.2,-0.5,14],[-14,6,13.5],[9,6.5,20]],
  devour:[[-1.4,0,12.5],[-13,6,11],[11,7,13]],
  severed:[[-1.4,-7,6],[-6,-7,5],[3,-7,5]]
} as const;

type StormGroup="main"|"s_l"|"s_r";
type SeatSet=readonly (readonly [number,number,number])[];
type RotState={x:number;y:number};
type PosState={x:number;y:number;z:number};
type IdleState={x:number;y:number;pitchTarget:number;yawTarget:number;nextLook:number;a:number;b:number;c:number};
type CarrierState={x:number;y:number;turn:number};

const CFG={
  maxHeads:3,acquireDistanceSq:512*512,keepDistanceSq:256*256,helperDistanceSq:180*180,
  lockYaw:85,lockYawSevered:34,pitchClamp:78,pitchUpSevered:-6,pitchDownSevered:78,idlePitch:62,
  idleRethinkMin:72,idleRethinkMax:182,idleRethinkMinSevered:105,idleRethinkMaxSevered:215,idleTurn:0.018,idleTurnSevered:0.014,
  idleMicroYaw:2.7,idleMicroPitch:1.6,rotSmooth:0.25,posSmoothMain:0.52,posSmoothSide:0.48,posTurnBoost:0.018,posMaxMain:0.84,posMaxSide:0.80,posEpsilonSq:0.0002,
  carrierRotSmoothMain:0.68,carrierRotSmoothSide:0.62,carrierRotCatchup:0.018,carrierRotMax:0.92,
  structureLook:0.095,fireworkLook:0.38
} as const;

const headToStorm=new Map<string,string>(),rotState=new Map<string,RotState>(),posState=new Map<string,PosState>(),idleState=new Map<string,IdleState>(),carrierRot=new Map<string,CarrierState>();

const valid=(e:Entity|undefined|null):e is Entity=>{try{return !!e?.isValid}catch{return false}};
const hasTag=(e:Entity|undefined|null,t:string):boolean=>{try{return !!e?.hasTag(t)}catch{return false}};
const hasFamily=(e:Entity,f:string):boolean=>{try{return !!e.getComponent("minecraft:type_family")?.hasTypeFamily(f)}catch{return false}};
const d2=(a:Vector3,b:Vector3):number=>{const x=a.x-b.x,y=a.y-b.y,z=a.z-b.z;return x*x+y*y+z*z};
const clamp=(v:number,a:number,b:number):number=>v<a?a:v>b?b:v;
const lerp=(a:number,b:number,t:number):number=>a+(b-a)*t;
const wrap180=(a:number):number=>{a%=360;if(a>180)a-=360;else if(a<-180)a+=360;return a};
const lerpAng=(a:number,b:number,t:number):number=>wrap180(a+wrap180(b-a)*t);
const rand=(a:number,b:number):number=>a+Math.random()*(b-a);
const randInt=(a:number,b:number):number=>a+Math.floor(Math.random()*(b-a+1));
const hash=(id:string):number=>{let h=2166136261;for(let i=0;i<id.length;i++){h^=id.charCodeAt(i);h=Math.imul(h,16777619)}return h>>>0};
const norm=(v:Vector3):Vector3=>{const m=Math.hypot(v.x,v.y,v.z)||1;return{x:v.x/m,y:v.y/m,z:v.z/m}};
const cross=(a:Vector3,b:Vector3):Vector3=>({x:a.y*b.z-a.z*b.y,y:a.z*b.x-a.x*b.z,z:a.x*b.y-a.y*b.x});

const basis=(rot:Vector2):{f:Vector3;u:Vector3;l:Vector3}=>{
  const yaw=rot.y*Math.PI/180,pitch=rot.x*Math.PI/180,cp=Math.cos(pitch),f={x:-Math.sin(yaw)*cp,y:-Math.sin(pitch),z:Math.cos(yaw)*cp};
  const upRef=Math.abs(f.y)>.99?{x:0,y:0,z:1}:{x:0,y:1,z:0},r=norm(cross(upRef,f)),u=norm(cross(f,r));
  return{f,u,l:{x:-r.x,y:-r.y,z:-r.z}};
};
const localToWorld=(origin:Vector3,rot:Vector2,off:readonly [number,number,number]):Vector3=>{const b=basis(rot);return{x:origin.x+b.l.x*off[0]+b.u.x*off[1]+b.f.x*off[2],y:origin.y+b.l.y*off[0]+b.u.y*off[1]+b.f.y*off[2],z:origin.z+b.l.z*off[0]+b.u.z*off[1]+b.f.z*off[2]}};

const stormGroup=(s:Entity):StormGroup|""=>{if(!valid(s)||s.typeId!=="minecraft:ender_dragon")return"";if(hasTag(s,"s_l"))return"s_l";if(hasTag(s,"s_r"))return"s_r";return hasFamily(s,"main_wither_storm")?"main":""};
const phaseOf=(s:Entity):string=>{if(hasTag(s,"s_l"))return"severed_left";if(hasTag(s,"s_r"))return"severed_right";try{const v=s.getProperty("decayed:storm_phases" as never);return typeof v==="string"?v:"phase4"}catch{return"phase4"}};
const severedPhase=(p:string):boolean=>p==="severed_left"||p==="severed_right";
const seatsFor=(phase:string):SeatSet=>phase==="phase5"||phase==="phase5_5"?SEATS.huge_destroyer:phase==="phase_devour"?SEATS.devour:severedPhase(phase)?SEATS.severed:SEATS.destroyer;
const headGroup=(h:Entity):StormGroup=>hasTag(h,"dragon_head_s_l")?"s_l":hasTag(h,"dragon_head_s_r")?"s_r":"main";
const isMainHead=(e:Entity):boolean=>valid(e)&&(e.typeId==="decayed:storm_head"||hasTag(e,"dragon_head"));
const isSideHead=(e:Entity):boolean=>valid(e)&&e.typeId==="minecraft:ender_dragon"&&(hasTag(e,"dragon_head_s_l")||hasTag(e,"dragon_head_s_r"));

const currentStorms=():Entity[]=>{const out:Entity[]=[];for(const d of cache.dragons??[]){const data=cache.stormDragonDataById?.get(d.id);if(valid(d)&&stormGroup(d)&&!data?.isHead)out.push(d)}return out};
const currentHeads=():Entity[]=>{
  const out:Entity[]=[],seen=new Set<string>();
  for(const h of cache.stormHeads??[])if(isMainHead(h)&&!seen.has(h.id)){seen.add(h.id);out.push(h)}
  for(const h of cache.stormHeadDragons??[])if(valid(h)&&!seen.has(h.id)){seen.add(h.id);out.push(h)}
  for(const d of cache.dragons??[])if(valid(d)&&!stormGroup(d)&&(isMainHead(d)||isSideHead(d))&&!seen.has(d.id)){seen.add(d.id);out.push(d)}
  return out;
};

const nearestHelper=(storm:Entity,left:boolean):Entity|null=>{const need=left?"s_l":"s_r";let best:Entity|null=null,bd=Infinity;for(const e of cache.directionHelpers??[]){if(!valid(e)||e.dimension.id!==storm.dimension.id||(!hasTag(e,need)&&e.nameTag!==need))continue;const q=d2(e.location,storm.location);if(q<bd){bd=q;best=e}}return best&&bd<=CFG.helperDistanceSq?best:null};
const anchorFor=(storm:Entity,phase:string):Entity=>{const g=stormGroup(storm);if(g==="s_l"||g==="s_r")return storm;if(phase==="severed_left")return nearestHelper(storm,true)??storm;if(phase==="severed_right")return nearestHelper(storm,false)??storm;return storm};

const bindHeads=(heads:Entity[],storms:Entity[]):void=>{
  const byGroup:Record<StormGroup,Entity[]>={main:[],s_l:[],s_r:[]},byId=new Map<string,Entity>();
  for(const s of storms){byId.set(s.id,s);const g=stormGroup(s);if(g)byGroup[g].push(s)}
  const alive=new Set(heads.map(h=>h.id));for(const id of [...headToStorm.keys()])if(!alive.has(id)){headToStorm.delete(id);rotState.delete(id);posState.delete(id);idleState.delete(id)}
  for(const h of heads){const g=headGroup(h),existing=headToStorm.get(h.id),bound=existing?byId.get(existing):undefined;let storm=bound;
    if(storm&&(stormGroup(storm)!==g||storm.dimension.id!==h.dimension.id||d2(h.location,storm.location)>CFG.keepDistanceSq))storm=undefined;
    if(storm)continue;
    let best:Entity|undefined,bd=Infinity;for(const s of byGroup[g]){if(s.dimension.id!==h.dimension.id)continue;const q=d2(h.location,s.location);if(q<bd){bd=q;best=s}}
    if(best&&bd<=CFG.acquireDistanceSq)headToStorm.set(h.id,best.id);else headToStorm.delete(h.id);
  }
};

const smoothCarrier=(id:string,rot:Vector2,side:boolean):CarrierState=>{let s=carrierRot.get(id);if(!s){s={x:rot.x,y:rot.y,turn:0};carrierRot.set(id,s);return s}const base=side?CFG.carrierRotSmoothSide:CFG.carrierRotSmoothMain,turn=Math.max(Math.abs(wrap180(rot.y-s.y)),Math.abs(rot.x-s.x)),t=clamp(base+turn*CFG.carrierRotCatchup,base,CFG.carrierRotMax);s.y=lerpAng(s.y,rot.y,t);s.x=lerp(s.x,rot.x,t);s.turn=turn;return s};
const smoothPos=(id:string,target:Vector3,side:boolean,turn:number):{p:PosState;snap:boolean}=>{let s=posState.get(id);if(!s){s={...target};posState.set(id,s);return{p:s,snap:true}}const dx=target.x-s.x,dy=target.y-s.y,dz=target.z-s.z,q=dx*dx+dy*dy+dz*dz;if(q<CFG.posEpsilonSq)return{p:s,snap:false};const distance=Math.sqrt(q),base=side?CFG.posSmoothSide:CFG.posSmoothMain,max=side?CFG.posMaxSide:CFG.posMaxMain,t=clamp(base+Math.min(distance*(side?.016:.018),side?.12:.14)+Math.min(turn*CFG.posTurnBoost,side?.18:.20),base,max);s.x+=dx*t;s.y+=dy*t;s.z+=dz*t;return{p:s,snap:false}};

const chooseIdle=(s:IdleState,tick:number,severed:boolean):void=>{const lock=severed?CFG.lockYawSevered:CFG.lockYaw,edge=Math.random()<.72,mag=edge?rand(lock*.42,lock*.98):rand(0,lock*.34),roll=Math.random();s.yawTarget=(Math.random()<.5?-1:1)*mag;s.pitchTarget=severed?(roll<.7?rand(38,CFG.pitchDownSevered):rand(CFG.pitchUpSevered,54)):(roll<.6?rand(56,CFG.pitchClamp):roll<.88?rand(18,64):rand(-28,28));s.nextLook=tick+randInt(severed?CFG.idleRethinkMinSevered:CFG.idleRethinkMin,severed?CFG.idleRethinkMaxSevered:CFG.idleRethinkMax)};
const idleSway=(id:string,tick:number,severed:boolean):Vector2=>{let s=idleState.get(id);if(!s){const h=hash(id);s={x:CFG.idlePitch,y:0,pitchTarget:CFG.idlePitch,yawTarget:0,nextLook:tick,a:(h&65535)/65535*TAU,b:((h>>>16)&65535)/65535*TAU,c:((h>>>8)&65535)/65535*TAU};idleState.set(id,s)}if(tick>=s.nextLook)chooseIdle(s,tick,severed);const t=severed?CFG.idleTurnSevered:CFG.idleTurn;s.y=lerp(s.y,s.yawTarget,t);s.x=lerp(s.x,s.pitchTarget,t);const q=tick*(severed?.01:.013);return{x:s.x+Math.sin(q+s.a)*CFG.idleMicroPitch+Math.sin(q*1.73+s.b)*.45,y:s.y+Math.sin(q*.82+s.b)*CFG.idleMicroYaw+Math.sin(q*1.61+s.c)*.8}};

const distractionLook=(headId:string,headPos:Vector3,storm:Entity,anchorYaw:number,severed:boolean,snap:boolean):Vector2|null=>{
  if(severed||!isStormHuntEligible(storm))return null;
  const focus=getStormDistractionFocus(storm);if(!focus)return null;
  const h=hash(headId),spread=focus.kind==="structure"?6:1.5,a=(h%6283)/1000,target={x:focus.anchor.x+Math.cos(a)*spread,y:focus.anchor.y+3+((h>>>8)%5),z:focus.anchor.z+Math.sin(a)*spread};
  const dx=target.x-headPos.x,dy=target.y-headPos.y,dz=target.z-headPos.z,horizontal=Math.hypot(dx,dz)||.001;
  let yaw=Math.atan2(-dx,dz)*180/Math.PI,pitch=-Math.atan2(dy,horizontal)*180/Math.PI,diff=clamp(wrap180(yaw-anchorYaw),-CFG.lockYaw,CFG.lockYaw);yaw=wrap180(anchorYaw+diff);pitch=clamp(pitch,-CFG.pitchClamp,CFG.pitchClamp);
  let s=rotState.get(headId);if(!s||snap){s={x:pitch,y:yaw};rotState.set(headId,s);return s}
  const t=focus.kind==="firework"?CFG.fireworkLook:CFG.structureLook;s.y=lerpAng(s.y,yaw,t);s.x=lerp(s.x,pitch,t);return{x:s.x,y:s.y};
};

const idleRotation=(id:string,anchorYaw:number,severed:boolean,tick:number,snap:boolean):Vector2=>{const idle=idleSway(id,tick,severed),lock=severed?CFG.lockYawSevered:CFG.lockYaw;let yaw=wrap180(anchorYaw+clamp(wrap180(idle.y),-lock,lock)),pitch=severed?clamp(idle.x,CFG.pitchUpSevered,CFG.pitchDownSevered):clamp(idle.x,-CFG.pitchClamp,CFG.pitchClamp);let s=rotState.get(id)??{x:pitch,y:yaw};if(snap){s.x=pitch;s.y=yaw}else{s.y=lerpAng(s.y,yaw,CFG.rotSmooth);s.x=lerp(s.x,pitch,CFG.rotSmooth)}rotState.set(id,s);return{x:s.x,y:s.y}};

const tick=():void=>{
  const storms=currentStorms(),heads=currentHeads();if(!storms.length||!heads.length)return;bindHeads(heads,storms);
  const headsById=new Map(heads.map(h=>[h.id,h])),boundByStorm=new Map<string,string[]>();for(const [hid,sid] of headToStorm){if(!headsById.has(hid))continue;let a=boundByStorm.get(sid);if(!a){a=[];boundByStorm.set(sid,a)}a.push(hid)}
  const now=system.currentTick;
  for(const storm of storms){const phase=phaseOf(storm),severed=severedPhase(phase),anchor=anchorFor(storm,phase);if(!valid(anchor)||anchor.dimension.id!==storm.dimension.id)continue;let raw:Vector2={x:0,y:0};try{raw=storm.getRotation()}catch{}const side=stormGroup(storm)!=="main",carrier=smoothCarrier(storm.id,raw,side),origin=anchor.location,bound=(boundByStorm.get(storm.id)??[]).slice().sort(),seats=seatsFor(phase),count=Math.min(CFG.maxHeads,seats.length,bound.length);
    for(let i=0;i<count;i++){const head=headsById.get(bound[i]);if(!head||!valid(head)||head.dimension.id!==storm.dimension.id)continue;const target=localToWorld(origin,carrier,seats[i]),sm=smoothPos(head.id,target,side,carrier.turn),rot=distractionLook(head.id,sm.p,storm,raw.y,severed,sm.snap)??idleRotation(head.id,raw.y,severed,now,sm.snap);try{head.teleport(sm.p,{dimension:storm.dimension,checkForBlocks:false,keepVelocity:false,rotation:rot})}catch{}}
  }
};

try{world.afterEvents.entitySpawn.subscribe(({entity})=>{if(entity.typeId!=="minecraft:ender_dragon")return;try{if(entity.getComponent("minecraft:skin_id")?.value===10)entity.nameTag="Wither Storm Head"}catch{}})}catch{}

system.runInterval(tick,1);
