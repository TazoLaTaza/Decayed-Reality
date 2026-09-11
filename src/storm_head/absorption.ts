import { isCatalystState,isActiveStormBody } from "../core/stormIdentity.js";
import type { Entity } from "@minecraft/server";
const feeders=new Map<string,(owner:Entity,amount:number)=>void>();
export const registerStormFeeder=(type:string,feed:(owner:Entity,amount:number)=>void):void=>{feeders.set(type,feed)};
export const feedAbsorbedEntity=(owner:Entity):void=>{if(isCatalystState(owner))feeders.get("catalyst")?.(owner,1);else if(isActiveStormBody(owner))feeders.get(owner.typeId)?.(owner,1)};
