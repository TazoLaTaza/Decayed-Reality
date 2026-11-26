import {enumParam,entityParam,floatParam,locParam} from "./common.js";
import type {CommandGroupSpec,CommandParameterSpec} from "./common.js";
type Variant={suffix:string;action:string;parameters:CommandParameterSpec[]};
export const nativeVariants=(group:CommandGroupSpec):Variant[]=>group.group!=="witherstorm"?[]:[
 {suffix:"spawn",action:"spawn",parameters:[enumParam("operation","decayed:storm_spawn_operation",["catalyst","destroyer","devour"],true),locParam("location",true)]},
 {suffix:"phase",action:"phase",parameters:[enumParam("operation","decayed:storm_phase_operation",["get","next","catalyst","destroyer","devour"],true),floatParam("value",true),enumParam("scope","decayed:storm_scope",["nearest","all","selected"],true),entityParam("entity",true)]},
 {suffix:"tp",action:"tp",parameters:[locParam("location",true),enumParam("scope","decayed:storm_scope",["nearest","all","selected"],true),entityParam("entity",true)]}
];
