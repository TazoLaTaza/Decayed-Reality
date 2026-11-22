import {enumParam,entityParam,floatParam,locParam} from "./common.js";
import type {CommandGroupSpec,CommandParameterSpec} from "./common.js";
<<<<<<< HEAD
type Variant={suffix:string;action:string;parameters:CommandParameterSpec[]};
export const nativeVariants=(group:CommandGroupSpec):Variant[]=>group.group!=="witherstorm"?[]:[
 {suffix:"spawn",action:"spawn",parameters:[enumParam("operation","decayed:storm_spawn_operation",["catalyst","destroyer","devour"],true),locParam("location",true)]},
 {suffix:"phase",action:"phase",parameters:[enumParam("operation","decayed:storm_phase_operation",["get","next","catalyst","destroyer","devour"],true),floatParam("value",true),enumParam("scope","decayed:storm_scope",["nearest","all","selected"],true),entityParam("entity",true)]},
 {suffix:"tp",action:"tp",parameters:[locParam("location",true),enumParam("scope","decayed:storm_scope",["nearest","all","selected"],true),entityParam("entity",true)]}
];
=======
type Variant={suffix:string;action:string;parameters:CommandParameterSpec[];category?:string;actions?:readonly string[];};
const choice=(group:string,key:string,values:readonly string[],optional=true)=>enumParam(key,`decayed:${group}_${key}`,values,optional);
const scope=()=>[choice("storm","scope",["nearest","all","selected"]),entityParam("entity",true)];
export const nativeVariants=(group:CommandGroupSpec):Variant[]=>{
 const make=(action:string,parameters:CommandParameterSpec[],suffix=action,category?:string,actions?:readonly string[]):Variant=>({action,parameters,suffix,category,actions});
 switch(group.group){
  case "decadence":return[make("start",[locParam("location",true)]),make("outbreak",[locParam("location",true)]),make("remove_all",[]),make("energy",[intParam("colony"),intParam("amount")]),make("debug",[choice("decadence","enabled",["on","off"],false)]),...["info","pause","resume","remove","explore"].map(action=>make(action,[intParam("colony",action==="info")]))];
  case "witherstorm":return[
   make("spawn",[choice("storm_spawn","operation",["catalyst","destroyer","devour"]),locParam("location",true)]),
   make("phase",[choice("storm_phase","operation",["get","next","catalyst","destroyer","devour"]),floatParam("value",true),...scope()]),
   make("growth",[choice("storm_growth","operation",["add","remove","set"],false),intParam("value"),...scope()]),
   make("procedural",[choice("storm_procedural","operation",["on","off"],false),...scope()]),
   make("head",[choice("storm_head","operation",["repair","idle","auto","attack","tracking"],false),...scope()]),
   make("beam",[choice("storm_beam","operation",["on","off","auto"],false),...scope()]),
   make("target",[choice("storm_target","operation",["set","clear"],false),playerParam("player",true),...scope()]),
   ...["health","vortex"].map(action=>make(action,[choice("storm_"+action,"operation",["set"],false),floatParam("value"),...scope()])),
   make("tp",[locParam("location",true),...scope()]),
   make("info",scope(),"manage",undefined,["info","remove"]),
   make("debug",[choice("storm_debug","operation",["on","off"],false)])
  ];
  case "stormai":return[make("mode",[choice("stormai","mode",["aggressive","defensive","siege","passive"],false),choice("stormai","target",["nearest","all","selected"]),entityParam("entity",true)]),make("alertness",[floatParam("amount")])];
  case "stormhunt":return[
   make("target",[choice("hunt_target","choice",["nearest","random","player"]),playerParam("player",true)]),
   make("mode",[choice("hunt_mode","choice",["aggressive","defensive","siege"],false)]),
   make("radius",[floatParam("value")],"tuning",undefined,["radius","cooldown","searchdistance"]),
   make("forceplayer",[playerParam("player")]),make("set",[stringParam("key"),stringParam("value")])
  ];
  case "stormmusic":return[make("play",group.parameters),make("stop",[playerParam("players",true)],"control",undefined,["stop","debug"])];
  case "corruption":return[make("sickness",[playerParam("players",true),intParam("exposure",true)]),make("stage",[intParam("stage"),playerParam("players",true)]),make("cure",[playerParam("players",true)]),make("headache",[intParam("severity",true),playerParam("players",true)]),make("terrain",[locParam("location",true),intParam("radius",true)])];
  case "stormdebug":{
   const combat=["smack","slam","stab","release","status","dump","history","profile_on","profile_off"],local=["hurt","damage","damage_clear","summary","debug_on","debug_off"];
   return[make("reload",[]),...(["a","lower","side"] as const).map(category=>make("tentacle",[
    choice("tentacle_"+category,"owner",category==="a"?["a1","a2","a3","a4","a5","nearest"]:category==="lower"?["lower1","lower2","lower3","lower4","lower5","lower6","nearest"]:["giant_left","giant_right","nearest"],false),
    choice("tentacle_"+category,"x",category==="a"?[...combat,"grab"]:category==="lower"?[...combat,...local,"grab"]:[...combat,...local,"smack_random"]),floatParam("y",true)
   ],"tentacle_"+category,category)),make("tilt",[choice("tilt","owner",["status","auto","hold","strong","on","off","target_on","target_off","debug_on","debug_off","diagnose"]),floatParam("x",true),floatParam("y",true)])];
  }
  default:return[];
 }
};
>>>>>>> parent of 487dd7ab (bowels expansion)
