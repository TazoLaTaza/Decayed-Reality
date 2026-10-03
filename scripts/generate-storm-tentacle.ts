import { readFileSync, readdirSync } from "node:fs";
import { writeGeneratedText } from "./generatedText.ts";
import { STORM_POSE_PROPERTIES, STORM_POSE_MAX, STORM_POSE_REST, stormPoseMolang } from "../src/systems/stormTentaclePose.ts";

const read=(p:string)=>JSON.parse(readFileSync(p,"utf8"));
const check=process.argv.includes("--check"),audit=process.argv.includes("--audit");
const outputs=new Map<string,string>(),put=(p:string,v:unknown)=>outputs.set(p,JSON.stringify(v,null,2)+"\n");
const bpPath="Decayed_Reality_BP/entities/wither_storm/wither_storm_maincode.json",rpPath="Decayed_Reality_RP/entity/wither_storm/wither_storm.json",geometryPath="Decayed_Reality_RP/models/entity/wither_storm_models/storm_phases/wither_storm_phases.geo.json";
const geometry=read(geometryPath),model=geometry["minecraft:geometry"].find((g:any)=>g.description.identifier==="geometry.wither_storm_phases"),bones=new Map<string,any>(model.bones.map((b:any)=>[b.name,b]));
const fixture=read("scripts/fixtures/tentacle-animation-ownership.json"),owners=fixture.owners.filter((o:any)=>o.slot<5);
const motion=Object.assign({},...['birth','idle','attacks','layouts'].flatMap(folder=>readdirSync(`Decayed_Reality_RP/animations/wither_storm/tentacles/destroyer/${folder}`).filter(name=>name.endsWith(".json")).map(name=>read(`Decayed_Reality_RP/animations/wither_storm/tentacles/destroyer/${folder}/${name}`).animations)));
if(!motion["animation.wither_storm.tentacles.destroyer_a1.attack_A1"])throw new Error("Missing authored A1 attack.");
const grabs=read("Decayed_Reality_RP/animations/wither_storm/tentacles/destroyer/grabs/grabs.animation.json").animations;
const roots=["Tentacle6","Tentacle1","Tentacle3","Tentacle4","Tentacle5"];
const ancestorNames=["wither_storm","main_body","tentacles","destroyer_tentacles"];
const minimal=(b:any)=>({name:b.name,parent:b.parent??null,pivot:b.pivot,rotation:b.rotation??[0,0,0]});
const profiles=owners.map((o:any,index:number)=>{
 if(o.root!==roots[index]||o.slot!==index)throw new Error(`Wrong owner mapping ${o.name}.`);
 const names=Object.values(o.bones) as string[],owned=model.bones.filter((b:any)=>names.includes(b.name));
 if(owned.length!==names.length||owned.some((b:any)=>b.name!==o.root&&!names.includes(b.parent)))throw new Error(`Incomplete hierarchy ${o.name}.`);
 const clip=grabs[`animation.wither_storm_phases.grab_A${index===1?6:index+1}`];
 if(!clip||Object.keys(clip.bones).some(name=>!names.includes(name)))throw new Error(`Grab clip crosses owner ${o.name}.`);
 const segments=owned.filter((b:any)=>/^Part/.test(b.name)).map((b:any)=>({from:b.parent,to:b.name,lengthUnits:Math.hypot(...b.pivot.map((v:number,i:number)=>v-bones.get(b.parent).pivot[i]))}));
 const chain=(name:string):string[]=>name===o.root?[name]:[...chain(bones.get(name).parent),name],path=segments.map(s=>chain(s.to)).sort((a,b)=>b.length-a.length)[0],last=path[path.length-1];
 const tipMeshes=owned.filter((b:any)=>b.parent===last&&b.cubes?.length).map((b:any)=>({name:b.name,cubes:b.cubes.map((c:any)=>({origin:c.origin,size:c.size}))}));
 return{owner:o.name,slot:index,root:o.root,path,tipMeshes,ancestors:ancestorNames.map(name=>minimal(bones.get(name))),bones:owned.map(minimal),segments,grabBones:Object.keys(clip.bones),attack:o.animations[`tentacle_attack_destroyerA${index+1}`],visibleVariants:index===4?[1,2,3,4]:index===2||index===3?[1,2,3,4,5]:[1,2,3,4,5,6]};
});
const a1=owners[0],jointNames=model.bones.filter((b:any)=>b.name===a1.root||/^Part/.test(b.name)&&Object.values(a1.bones).includes(b.name)).map((b:any)=>b.name);
const atZero=(track:any,fallback:any)=>track===undefined?fallback:Array.isArray(track)||typeof track==="number"?track:(track[Object.keys(track).sort((a,b)=>Number(a)-Number(b))[0]].post??track[Object.keys(track).sort((a,b)=>Number(a)-Number(b))[0]]);
const resting=(alias:string)=>Object.fromEntries(jointNames.map((name:string)=>{const b=motion[`animation.wither_storm.tentacles.destroyer_a1.${alias}`].bones[name]??{};return[name,{rotation:atZero(b.rotation,[0,0,0]),position:atZero(b.position,[0,0,0]),scale:atZero(b.scale,1)}];}));
const controls=jointNames.map((name:string,index:number)=>({name,yaw:index===0?0.9:index<8?0.1/7:0,pitch:index===0?0.9:index<8?0.1/7:0,attackYaw:index===0?0.7:index<8?0.3/7:0,attackPitch:index===0?0.7:index<8?0.3/7:0,curl:grabs["animation.wither_storm_phases.grab_A1"].bones[name]?.rotation??[0,0,0],contract:index>=1&&index<=4?-90:index>=5&&index<=8?90:0}));
const tipBone=bones.get("offset21"),cube=tipBone.cubes[0],tip=[cube.origin[0]+cube.size[0],cube.origin[1]+cube.size[1]/2,cube.origin[2]+cube.size[2]/2];
const layouts=Object.fromEntries([1,2,3,4,5,6].map(variant=>[variant,variant<3?{}:motion[`animation.wither_storm.tentacles.destroyer_a1.phase_4_${variant-1}`].bones]));
const body=read("Decayed_Reality_RP/animations/wither_storm/wither_storm_idle.json").animations;
const location=read("Decayed_Reality_RP/animations/wither_storm/wither_storm_debris_n_particles.animation.json").animations["animation.wither_storm.location"].bones.wither_storm;
const standalone=read("Decayed_Reality_RP/animations/decayed_bio/18_animation_tentacle_asleep.json").animations;
const reactions=Object.fromEntries(["hurt_low","hurt","panic"].map(kind=>{const original=standalone[`animation.decayed_bio.tentacle.${kind}`],sourceNames=Object.keys(original.bones),mapped=jointNames.filter(name=>name!=="Part66");return[kind,{loop:kind!=="hurt",animation_length:original.animation_length,...original.sound_effects?{sound_effects:Object.fromEntries(Object.entries(original.sound_effects).map(([time,event]:[string,any])=>[time,{...event,effect:"t_destroyer_a1_pain"}]))}:{},bones:Object.fromEntries(mapped.map((name,i)=>[name,original.bones[sourceNames[Math.round(i*(sourceNames.length-1)/(mapped.length-1))]]]))}];}));
const sleep=read("scripts/animation_sources/storm_a1_sleep.json").animations["animation.wither_storm.tentacles.destroyer_a1.sleep"];
const mainChain=profiles[0].path,stretchBone=mainChain[2];
let chainLength=0;
const distances=mainChain.map((name:string,i:number)=>{if(i)chainLength+=Math.hypot(...bones.get(name).pivot.map((v:number,axis:number)=>v-bones.get(mainChain[i-1]).pivot[axis]));return{name,distance:chainLength};});
chainLength+=Math.hypot(...tip.map((v:number,axis:number)=>v-bones.get(mainChain.at(-1)).pivot[axis]));
const midpoint=distances.reduce((best:{name:string;distance:number},candidate:{name:string;distance:number})=>Math.abs(candidate.distance-chainLength/2)<Math.abs(best.distance-chainLength/2)?candidate:best).name;
if(Object.keys(sleep.bones).some(name=>!Object.values(a1.bones).includes(name)))throw new Error("Sleep crosses A1 ownership.");
for(const name of mainChain.slice(1,5)){const bone=bones.get(name),parent=bones.get(bone.parent),delta=bone.pivot.map((v:number,i:number)=>v-parent.pivot[i]);if(Math.abs(delta[0])<Math.hypot(delta[1],delta[2]))throw new Error("A1 extension axis is not local X.");}

const data={sleep,midpoint,stretchBone,bones:[...ancestorNames,...jointNames,"offset21"].map(name=>minimal(bones.get(name))),jointNames,controls,rest:{phase4:resting("phase4_idle"),phase4_extras:resting("phase4_idle_extra")},layouts,body:{phase4:body["animation.wither_storm_phase4.idle"].bones.wither_storm,phase4_extras:body["animation.wither_storm_phase4.idle_extra"].bones.wither_storm},location,tip,tipBone:"offset21",gripBone:"Part68",attack:motion["animation.wither_storm.tentacles.destroyer_a1.attack_A1"],reactions};
outputs.set("src/systems/stormTentacleRigData.ts",`import type { StormTentacleRigData } from "./stormTentacleRig.js";\nexport const STORM_A1_RIG=${JSON.stringify(data)} as unknown as StormTentacleRigData;\n`);
put("scripts/fixtures/storm-tentacle-geometry.json",profiles);
if(!audit){
 const bp=read(bpPath),properties=bp["minecraft:entity"].description.properties;
 for(const name of STORM_POSE_PROPERTIES)properties[name]={type:"int",range:[0,STORM_POSE_MAX],default:0,client_sync:true};
 if(Object.keys(properties).length>32)throw new Error("Storm Entity Property limit exceeded.");
 let bpText=readFileSync(bpPath,"utf8").replace(/,\s*"decayed:tentacle_pose_[012]":\s*\{[^{}]*\}/g,"");
 const added=STORM_POSE_PROPERTIES.map(name=>`        "${name}": { "type": "int", "range": [0, ${STORM_POSE_MAX}], "default": 0, "client_sync": true }`).join(",\n");
 bpText=bpText.replace(/("decayed:tentacles_4":\s*\{[^{}]*\})/,`$1,\n${added}`);
 outputs.set(bpPath,bpText);
 const rp=read(rpPath),client=rp["minecraft:client_entity"].description;
 client.scripts.initialize=client.scripts.initialize.filter((s:string)=>!s.startsWith("v.a1_"));
 client.scripts.initialize.push(...Object.entries(STORM_POSE_REST).map(([key,value])=>`v.a1_${key} = ${value}.0;`));
 client.scripts.initialize.push("v.a1_meta = -1.0; v.a1_sleep_time = 0.0; v.a1_stretch = 1.0; v.a1_distal = 1.0;");
 client.scripts.initialize.push("v.a1_extra = q.property('decayed:storm_phases') == 'phase4_extras' ? 1.0 : 0.0;");
 client.scripts.pre_animation=client.scripts.pre_animation.filter((s:string)=>!s.startsWith("v.a1_"));
 const channels=STORM_POSE_PROPERTIES.map(p=>`math.clamp((q.has_property('${p}') ? q.property('${p}') : 0), 0.0, ${STORM_POSE_MAX}.0)`);
 client.scripts.pre_animation.push(...channels.map((s,i)=>`v.a1_channel_${i} = ${s};`),`v.a1_packed = math.mod(v.a1_channel_0, 8.0) == 1.0 ? v.a1_channel_0 : (math.mod(v.a1_channel_1, 8.0) == 1.0 ? v.a1_channel_1 : (math.mod(v.a1_channel_2, 8.0) == 1.0 ? v.a1_channel_2 : 0.0));`,`v.a1_alpha = 1.0 - math.pow(0.5, math.max(0.0, q.delta_time) * 18.0);`);
 for(const[key,expression]of Object.entries(stormPoseMolang("v.a1_packed")))client.scripts.pre_animation.push(`v.a1_${key} = v.a1_${key} + ((v.a1_packed > 0.0 ? (${expression}) : ${STORM_POSE_REST[key as keyof typeof STORM_POSE_REST]}.0) - v.a1_${key}) * v.a1_alpha;`);
 client.scripts.pre_animation.push("v.a1_extra = math.clamp(v.a1_extra + (q.property('decayed:storm_phases') == 'phase4_extras' ? 1.0 : -1.0) * q.delta_time / 2.0, 0.0, 1.0);");
 client.scripts.pre_animation.push("v.a1_meta_value = math.mod(v.a1_channel_1, 8.0) >= 6.0 ? v.a1_channel_1 : 6.0;",
  "v.a1_sleep_time = v.a1_meta_value != v.a1_meta ? math.mod(math.floor(v.a1_meta_value / 128.0), 8192.0) / 20.0 : math.mod(v.a1_sleep_time + q.delta_time, 360.0);",
  "v.a1_meta = v.a1_meta_value;",
  "v.a1_stretch = v.a1_stretch + (1.0 + math.mod(math.floor(v.a1_meta_value / 8.0), 16.0) / 15.0 * 0.2 - v.a1_stretch) * v.a1_alpha;",
  "v.a1_distal = v.a1_distal + (1.0 - math.floor(v.a1_meta_value / 1048576.0) / 15.0 - v.a1_distal) * v.a1_alpha; v.a1_distal = v.a1_distal < 0.00001 ? 0.0 : (v.a1_distal > 0.99999 ? 1.0 : v.a1_distal);");
 client.scripts.pre_animation.push("v.a1_holding = math.mod(v.a1_channel_1, 8.0) == 7.0;");
 client.animations.t_destroyer_a1_sleep="animation.wither_storm.tentacles.destroyer_a1.sleep";
 client.animations.t_destroyer_a1_procedural_grab="animation.wither_storm.tentacles.destroyer_a1.procedural_grab";
 delete client.animations.t_storm_a1_isolation;
 client.animations.t_destroyer_a1_attack_aim="animation.wither_storm.tentacles.destroyer_a1.attack_aim";
 client.sound_effects.t_destroyer_a1_pain="mob.tentacle.death";
 for(const kind of ["hurt_low","hurt","panic"])client.animations[`t_destroyer_a1_${kind}`]=`animation.wither_storm.tentacles.destroyer_a1.${kind}`;
 client.scripts.animate=client.scripts.animate.filter((entry:any)=>typeof entry==="string"||!("t_storm_a1_isolation" in entry));
 put(rpPath,rp);
 const expressions=Object.fromEntries(controls.map((c:any)=>[c.name,{rotation:[0,1,2].map(axis=>{
  const r4=data.rest.phase4[c.name].rotation[axis],extra=data.rest.phase4_extras[c.name].rotation[axis];
  return`(${r4} + (${extra} - ${r4}) * v.a1_extra) + ${axis===1?`v.a1_yaw * ${c.yaw}`:axis===2?`v.a1_pitch * ${c.pitch} + ((1.0 - v.a1_extension) / 3.0 + math.max(0.0, 6.0 - v.a1_extension * 10.0) / 9.0) * ${c.contract}`:"0.0"} + v.a1_curl * ${c.curl[axis]}`;
 }),position:[0,1,2].map(axis=>`${data.rest.phase4[c.name].position[axis]} + (${data.rest.phase4_extras[c.name].position[axis]} - ${data.rest.phase4[c.name].position[axis]}) * v.a1_extra`)}]));
 expressions[stretchBone].scale=["v.a1_stretch",1,1];
 expressions[midpoint].scale=["v.a1_distal","v.a1_distal","v.a1_distal"];
 put("Decayed_Reality_RP/animations/wither_storm/tentacles/procedural/a1.animation.json",{format_version:"1.10.0",animations:{[client.animations.t_destroyer_a1_procedural_grab]:{loop:true,animation_length:1,bones:expressions},[client.animations.t_destroyer_a1_attack_aim]:{loop:true,animation_length:1,bones:Object.fromEntries(controls.filter((c:any)=>c.yaw||c.pitch||c.contract).map((c:any)=>[c.name,{...(c.name===stretchBone?{scale:["v.a1_stretch",1,1]}:{}),rotation:[0,`v.a1_yaw * ${c.attackYaw}`,`v.a1_pitch * ${c.attackPitch} + (1.0 - v.a1_extension) * ${c.contract/3}`]}]))}}});
 put("Decayed_Reality_RP/animations/wither_storm/tentacles/procedural/a1_damage.animation.json",{format_version:"1.10.0",animations:{[client.animations.t_destroyer_a1_sleep]:{...sleep,bones:Object.fromEntries(Object.entries(sleep.bones).map(([name,b]:[string,any])=>[name,{rotation:b.rotation.map((v:any)=>typeof v==="string"?v.replace(/query.life_time/g,"v.a1_sleep_time"):v)}]))},...Object.fromEntries(Object.entries(reactions).map(([kind,clip]:[string,any])=>[client.animations[`t_destroyer_a1_${kind}`],{...clip,bones:Object.fromEntries(Object.entries(clip.bones).map(([name,b]:[string,any])=>[name,{rotation:typeof b.rotation==="object"&&!Array.isArray(b.rotation)?Object.fromEntries(Object.entries(b.rotation).map(([time,key]:[string,any])=>[time,Array.isArray(key)?key.map((v:number)=>v*0.25):{...key,...key.pre?{pre:key.pre.map((v:number)=>v*0.25)}:{},post:key.post.map((v:number)=>v*0.25)}])):b.rotation}]))}]))}});
 const controllerPath="Decayed_Reality_RP/animation_controllers/wither_storm/tentacles/destroyer_a1.json",controller=read(controllerPath),states=controller.animation_controllers["controller.animation.wither_storm.tentacles.destroyer_a1.destroyer"].states;
 const eligible="!q.is_chested && q.skin_id == 1 && q.variant >= 1 && q.variant <= 6 && !q.property('decayed:catalyst') && q.property('decayed:death') == 0 && (q.property('decayed:storm_phases') == 'phase4' || q.property('decayed:storm_phases') == 'phase4_extras') && (q.property('decayed:storm_cycles') == 'destroyer' || q.property('decayed:storm_cycles') == 'charged')";
 for(const[name,state]of Object.entries(states) as [string,any][]){
  if(!["attack","procedural_grab","hurt_low","hurt","panic","default","respawn","birth"].includes(name)){state.transitions=state.transitions.filter((t:any)=>!("procedural_grab" in t));state.transitions.unshift({procedural_grab:`v.t_destroyer_a1 == 3 && v.a1_packed > 0 && ${eligible}`});}
 }
 states.attack.blend_transition=0.25;
 states.attack.animations=states.attack.animations.filter((a:any)=>typeof a==="string"?a!=="t_destroyer_a1_sleep":!("t_destroyer_a1_attack_aim" in a)&&!("t_destroyer_a1_sleep" in a));
 states.attack.animations.push({t_destroyer_a1_sleep:`v.a1_packed > 0 && ${eligible} ? 0.25 : 0.0`},{t_destroyer_a1_attack_aim:`v.a1_packed > 0 && ${eligible}`});
 states.procedural_grab={animations:["t_destroyer_a1_procedural_grab",{t_destroyer_a1_sleep:"v.a1_holding ? 0.0 : 0.25"}],transitions:[{attack:`v.t_destroyer_a1 == 1 && ${eligible}`},{respawn:"q.is_chested"},{phase4_idle_extra:"(v.t_destroyer_a1 != 3 || v.a1_packed == 0) && q.property('decayed:storm_phases') == 'phase4_extras'"},{phase4_idle:`v.t_destroyer_a1 != 3 || v.a1_packed == 0 || !(${eligible})`}],blend_transition:0.25};
 for(const kind of ["hurt_low","hurt","panic"])states[kind]={animations:["t_destroyer_a1_procedural_grab",{t_destroyer_a1_sleep:"v.a1_holding ? 0.0 : 0.25"},kind==="panic"?"t_destroyer_a1_panic":`t_destroyer_a1_${kind}`],transitions:[{respawn:"q.is_chested"},{procedural_grab:`v.t_destroyer_a1 == 3 && v.a1_packed > 0 && ${eligible}`},{phase4_idle_extra:`v.t_destroyer_a1 < 3 && q.property('decayed:storm_phases') == 'phase4_extras'`},{phase4_idle:`v.t_destroyer_a1 < 3 || !(${eligible})`}],blend_transition:0.2};
 for(const[name,state]of Object.entries(states) as [string,any][]){
  state.transitions??=[];state.transitions=state.transitions.filter((t:any)=>!t.hurt_low&&!t.hurt&&!t.panic);
  if(["default","respawn","birth"].includes(name))continue;
  state.transitions.unshift(...[["hurt_low",4],["hurt",5],["panic",6]].filter(([kind])=>kind!==name).map(([kind,value])=>({[kind]:`v.t_destroyer_a1 == ${value} && v.a1_packed > 0 && ${eligible}`})));
 }
 put(controllerPath,controller);
 tipBone.locators??={};tipBone.locators.storm_a1_tip=tip;
 bones.get(data.gripBone).locators??={};bones.get(data.gripBone).locators.storm_a1_grip=bones.get(data.gripBone).pivot;
 bones.get(a1.root).locators??={};bones.get(a1.root).locators.storm_a1_root=bones.get(a1.root).pivot;
 outputs.set(geometryPath,JSON.stringify(geometry)+"\n");
}
for(const[p,content]of outputs){if(check){if(readFileSync(p,"utf8")!==content)throw new Error(`Stale generated Storm tentacle file: ${p}`);}else if(!audit)writeGeneratedText(p,content);}
console.log(`${audit?"Audited":"Validated"} five owner geometries, grab_A6 belongs to A2, ${jointNames.length} A1 control joints, ${Object.keys(read(bpPath)["minecraft:entity"].description.properties).length} Storm properties; ${outputs.size} deterministic outputs${check?" match source":""}.`);
