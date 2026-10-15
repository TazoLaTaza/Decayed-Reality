import { generateStormOwner } from "./stormTentacleGeneration.ts";
import { readFileSync, readdirSync } from "node:fs";
import { writeGeneratedText } from "./generatedText.ts";
import { STORM_POSE_PROPERTIES, STORM_POSE_MAX, STORM_POSE_REST, stormPoseMolang } from "../../../src/systems/stormTentaclePose.ts";

const read=(p:string)=>JSON.parse(readFileSync(p,"utf8"));
const check=process.argv.includes("--check"),audit=process.argv.includes("--audit");
const outputs=new Map<string,string>(),put=(p:string,v:unknown)=>outputs.set(p,JSON.stringify(v,null,2)+"\n");
const bpPath="Decayed_Reality_BP/entities/wither_storm/wither_storm_maincode.json",rpPath="Decayed_Reality_RP/entity/wither_storm/wither_storm.json",geometryPath="Decayed_Reality_RP/models/entity/wither_storm_models/storm_phases/wither_storm_phases.geo.json";
const geometry=read(geometryPath),model=geometry["minecraft:geometry"].find((g:any)=>g.description.identifier==="geometry.wither_storm_phases"),bones=new Map<string,any>(model.bones.map((b:any)=>[b.name,b]));
const fixture=read("tools/gen/storm/fixtures/tentacle-animation-ownership.json"),owners=fixture.owners.filter((o:any)=>o.slot<5);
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
const bp=read(bpPath),clientDocument=read(rpPath),client=clientDocument["minecraft:client_entity"].description;
client.scripts.initialize=client.scripts.initialize.filter((s:string)=>!/^v\.a[1-5]_/.test(s));
client.scripts.pre_animation=client.scripts.pre_animation.filter((s:string)=>!/^v\.a[1-5]_/.test(s));
delete client.animations.t_storm_a1_isolation;
client.scripts.animate=client.scripts.animate.filter((entry:any)=>typeof entry==="string"||!("t_storm_a1_isolation" in entry));
const rigs=profiles.map((_:any,index:number)=>generateStormOwner(index,{read,put,bones,motion,grabs,profiles,owners,ancestorNames,geometry,client,audit}));
outputs.set("src/systems/stormTentacleRigData.ts",`import type { StormTentacleRigData } from "./stormTentacleRig.js";\nexport const STORM_TENTACLE_RIGS=${JSON.stringify(rigs)} as unknown as StormTentacleRigData[];\nexport const STORM_A1_RIG=STORM_TENTACLE_RIGS[0];\n`);
put("tools/gen/storm/fixtures/storm-tentacle-geometry.json",profiles);
if(!audit){
 const properties=bp["minecraft:entity"].description.properties;
 for(const name of STORM_POSE_PROPERTIES)properties[name]={type:"int",range:[0,STORM_POSE_MAX],default:0,client_sync:true};
 for(let i=0;i<5;i++)properties[`decayed:tentacles_${i}`].range=[0,STORM_POSE_MAX];
 if(Object.keys(properties).length>32)throw new Error("Storm Entity Property limit exceeded.");
 let bpText=readFileSync(bpPath,"utf8");
 for(let i=0;i<5;i++){const key=`decayed:tentacles_${i}`;bpText=bpText.replace(new RegExp(`("${key}":\\s*\\{[^{}]*"range":\\s*\\[)0,\\s*\\d+(\\])`),`$10, ${STORM_POSE_MAX}$2`);}
 outputs.set(bpPath,bpText);put(rpPath,clientDocument);outputs.set(geometryPath,JSON.stringify(geometry)+"\n");
}
for(const[p,content]of outputs){if(check){if(readFileSync(p,"utf8").replace(/\r\n/g,"\n")!==content.replace(/\r\n/g,"\n"))throw new Error(`Stale generated Storm tentacle file: ${p}`);}else if(!audit)writeGeneratedText(p,content);}
console.log(`Validated five independent procedural rigs, 32 Storm properties; ${outputs.size} deterministic outputs${check?" match source":""}.`);
