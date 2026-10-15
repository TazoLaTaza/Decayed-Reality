import { readFileSync } from "node:fs";
import { writeGeneratedText as writeFileSync } from "./generatedText.ts";
import { PROCEDURAL_TENTACLE_TEST, TENTACLE_CHAIN, TENTACLE_REST, TENTACLE_MODEL_SCALE, TENTACLE_SMOOTHING, TENTACLE_LOCATOR, TENTACLE_LENGTH, TENTACLE_SCALES, TENTACLE_COLLISION, TENTACLE_IDLE, tentacleRotationExpressions } from "../../../src/systems/proceduralTentacleMath.ts";

const read=<T>(path:string):T=>JSON.parse(readFileSync(path,"utf8")) as T;
const write=(path:string,value:unknown)=>writeFileSync(path,JSON.stringify(value,null,2)+"\n");
const bpPath="Decayed_Reality_BP/entities/tentacles/tentacle.json",rpPath="Decayed_Reality_RP/entity/wither_storm/tentacle.json",geometryPath="Decayed_Reality_RP/models/entity/decayed_bio/geometry_tentacle.json";

type Geometry={"minecraft:geometry":{description:Record<string,unknown>;bones:{name:string;parent?:string;pivot:number[];rotation?:number[];locators?:Record<string,number[]>}[]}[]};
const geometry=read<Geometry>(geometryPath),model=geometry["minecraft:geometry"][0];
for(const[index,segment]of TENTACLE_CHAIN.entries()){
 const bone=model.bones.find(b=>b.name===segment.bone);
 if(!bone||bone.parent!==(index?TENTACLE_CHAIN[index-1].bone:"root")||JSON.stringify(bone.pivot)!==JSON.stringify(Object.values(segment.pivot))||JSON.stringify(bone.rotation??[0,0,0])!==JSON.stringify(index?[0,0,0]:[0,0,90]))throw new Error(`Procedural FK does not match geometry bone ${segment.bone}.`);
}
if(model.bones.filter(b=>["root","tentacle",...TENTACLE_CHAIN.map(segment=>segment.bone)].includes(b.name)).length!==TENTACLE_CHAIN.length+2||model.bones.find(b=>b.name==="root")?.parent!=="tentacle"||model.bones.filter(b=>b.name==="root"||b.name==="tentacle").some(b=>b.rotation?.some(value=>value!==0)))throw new Error("Unexpected procedural tentacle ancestors.");
if(JSON.stringify(model.bones.at(-1)?.locators?.procedural_tip)!==JSON.stringify(Object.values(TENTACLE_LOCATOR)))throw new Error("Procedural tip locator does not match FK.");

type BP={format_version:string;"minecraft:entity":{description:{properties?:Record<string,unknown>};components:Record<string,unknown>;component_groups:Record<string,Record<string,unknown>>;events:Record<string,unknown>}};
const bp=read<BP>(bpPath),entity=bp["minecraft:entity"];
bp.format_version="1.21.0";
entity.description.properties=Object.fromEntries(Object.entries(TENTACLE_REST).map(([key,value])=>[`decayed:tentacle_${key}`,{type:"float",range:key==="yaw"||key==="pitch"?[-90,90]:[0,1],default:value,client_sync:true}]));
entity.description.properties["decayed:tentacle_idle"]={type:"float",range:[0,1],default:1,client_sync:true};
entity.description.properties["decayed:tentacle_profile"]={type:"float",range:[-1,1],default:0,client_sync:true};
entity.description.properties["decayed:tentacle_state"]={type:"int",range:[0,4],default:0,client_sync:true};
entity.description.properties["decayed:tentacle_severed"]={type:"bool",default:false,client_sync:true};
entity.events["decayed:sever"]={set_property:{"decayed:tentacle_severed":true},remove:{component_groups:["attack","grab","authored_test"]}};
entity.components["minecraft:scale"]={value:TENTACLE_SCALES.large};
entity.components["minecraft:collision_box"]={...TENTACLE_COLLISION};
const scaleGroups=Object.keys(TENTACLE_SCALES).map(size=>`decayed:scale_${size}`);
for(const[size,value]of Object.entries(TENTACLE_SCALES)){
 const name=`decayed:scale_${size}`;
 entity.component_groups[name]={"minecraft:scale":{value},"minecraft:collision_box":{...TENTACLE_COLLISION}};
 entity.events[name]={sequence:[{remove:{component_groups:scaleGroups}},{add:{component_groups:[name]}}]};
}
entity.events["minecraft:entity_spawned"]={add:{component_groups:["decayed:scale_large"]}};
entity.component_groups.authored_test??={};
entity.component_groups.authored_test["minecraft:health"]??={value:60,max:60};
for(const key of ["minecraft:on_target_escape","minecraft:on_target_acquired","minecraft:behavior.nearest_attackable_target","minecraft:behavior.look_at_target","minecraft:target_nearby_sensor","minecraft:timer","minecraft:despawn"]){
 if(PROCEDURAL_TENTACLE_TEST.enabled&&key in entity.components){entity.component_groups.authored_test[key]=entity.components[key];delete entity.components[key];}
}
if(!PROCEDURAL_TENTACLE_TEST.enabled)Object.assign(entity.components,entity.component_groups.authored_test);
entity.events["decayed:authored_test"]={add:{component_groups:["authored_test"]}};
for(const name of ["minecraft:attack","minecraft:grab","decayed:authored_test"])entity.events[name].filters={test:"bool_property",domain:"decayed:tentacle_severed",value:false};
entity.components["minecraft:health"]=PROCEDURAL_TENTACLE_TEST.enabled?{value:1000,max:1000}:entity.component_groups.authored_test["minecraft:health"];
write(bpPath,bp);
// Float definitions need decimal literals for Bedrock's strict float property validation.
const bpText=readFileSync(bpPath,"utf8").replace(/("range": \[\s*)(-?\d+)(,\s*)(-?\d+)(\s*\])/g,"$1$2.0$3$4.0$5").replace(/("default": )(-?\d+)(,)/g,"$1$2.0$3");
writeFileSync(bpPath,bpText.replace(/("decayed:tentacle_state": \{[^}]*\})/,block=>block.replaceAll("0.0","0").replaceAll("4.0","4")));
type RP={"minecraft:client_entity":{description:{scripts:Record<string,unknown>;animations:Record<string,string>;particle_effects?:Record<string,string>}}};
const rp=read<RP>(rpPath),client=rp["minecraft:client_entity"].description;
client.scripts.scale=String(TENTACLE_MODEL_SCALE);
client.scripts.animate=PROCEDURAL_TENTACLE_TEST.enabled?["procedural","general"]:["general"];
client.scripts.initialize=["v.tentacle_profile = q.property('decayed:tentacle_profile');",`v.tentacle_smoothing = ${TENTACLE_SMOOTHING};`,...Object.entries(TENTACLE_REST).map(([key])=>`v.tentacle_${key} = q.property('decayed:tentacle_${key}');`)];
client.scripts.pre_animation=["v.tentacle_alpha = 1.0 - math.pow(0.5, math.max(0.0, q.delta_time) * v.tentacle_smoothing);",...Object.keys(TENTACLE_REST).map(key=>{
 const target=`q.property('decayed:tentacle_${key}')`,current=`v.tentacle_${key}`;
 return key==="yaw"||key==="pitch"?`v.tentacle_difference = math.mod(${target} - ${current} + 540.0, 360.0) - 180.0; v.tentacle_difference = math.abs(v.tentacle_difference) >= 179.999 ? ${target} - ${current} : v.tentacle_difference; ${current} = math.clamp(${current} + v.tentacle_difference * v.tentacle_alpha, -90.0, 90.0);`:`${current} = math.clamp(${current} + (${target} - ${current}) * v.tentacle_alpha, 0.0, 1.0);`;
})];
client.animations.hurt_low="animation.decayed_bio.tentacle.hurt_low";
client.animations.hurt="animation.decayed_bio.tentacle.hurt";
client.animations.panic="animation.decayed_bio.tentacle.panic";
client.animations.slight_sleep="animation.decayed_bio.tentacle.slight_sleep";
client.animations.procedural="animation.decayed_bio.tentacle.procedural";
client.particle_effects??={};client.particle_effects.obsidian_break="decayed:obsidian_break";client.particle_effects.procedural_tip="decayed:tentacle_visual_tip";
client.scripts.pre_animation=[...(client.scripts.pre_animation as string[]),"v.tentacle_profile = math.clamp(v.tentacle_profile + (q.property('decayed:tentacle_profile') - v.tentacle_profile) * v.tentacle_alpha, -1.0, 1.0);",`v.tentacle_idle_time = math.mod(q.time_stamp, ${TENTACLE_IDLE.PERIOD_TICKS}.0) / 20.0; v.tentacle_idle = q.property('decayed:tentacle_idle');`];
write(rpPath,rp);
const controllerPath="Decayed_Reality_RP/animation_controllers/decayed_bio/17_controller_animation_tentacle.json",controller=read<any>(controllerPath);
for(const state of Object.values(controller.animation_controllers["controller.animation.decayed_bio.tentacle"].states) as any[])for(const transition of state.transitions??[])for(const [name,expression] of Object.entries(transition) as [string,string][])if(!expression.includes("tentacle_severed")){
 if(name==="panic")transition[name]=`(${expression}) || (q.property('decayed:tentacle_severed') && q.property('decayed:tentacle_state') != 3 && q.property('decayed:tentacle_state') != 4)`;
 else if(name!=="hurt"&&name!=="hurt_low")transition[name]=`(${expression}) && !q.property('decayed:tentacle_severed')`;
}
write(controllerPath,controller);
const bones=Object.fromEntries(TENTACLE_CHAIN.map((segment,index)=>[segment.bone,{rotation:tentacleRotationExpressions(index)}]));
const bounds=Math.ceil(TENTACLE_LENGTH*TENTACLE_MODEL_SCALE/8)+2;
Object.assign(model.description,{visible_bounds_width:bounds,visible_bounds_height:bounds,visible_bounds_offset:[0,0,0]});
writeFileSync(geometryPath,JSON.stringify(geometry)+"\n");
const animationPath="Decayed_Reality_RP/animations/decayed_bio/tentacle_procedural.animation.json";
write(animationPath,{format_version:"1.10.0",animations:{"animation.decayed_bio.tentacle.procedural":{loop:true,override_previous_animation:false,animation_length:0.25,bones,particle_effects:{"0.0":[{effect:"procedural_tip",locator:"procedural_tip"}]}}}});
for(const [kind,color]of [["server",[0,1,0,1]],["visual",[1,0.1,0.1,1]]] as const)write(`Decayed_Reality_RP/particles/decayed_bio/tentacle_${kind}_tip.particle.json`,{
 format_version:"1.10.0",particle_effect:{description:{identifier:`decayed:tentacle_${kind}_tip`,basic_render_parameters:{material:"particles_add",texture:"textures/particle/particles"}},components:{
 "minecraft:emitter_local_space":{position:kind==="visual",rotation:kind==="visual"},"minecraft:emitter_rate_instant":{num_particles:1},"minecraft:emitter_lifetime_once":{active_time:0.25},"minecraft:emitter_shape_point":{},"minecraft:particle_lifetime_expression":{max_lifetime:0.25},"minecraft:particle_initial_speed":0,"minecraft:particle_motion_dynamic":{},"minecraft:particle_appearance_billboard":{size:[0.08,0.08],facing_camera_mode:"lookat_xyz",uv:{texture_width:128,texture_height:128,uv:[0,0],uv_size:[8,8]}},"minecraft:particle_appearance_tinting":{color}
 }}
});
