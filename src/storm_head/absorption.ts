import type { Entity } from "@minecraft/server";
const feeders=new Map<string,(owner:Entity,amount:number)=>void>();
export const registerStormFeeder=(type:string,feed:(owner:Entity,amount:number)=>void):void=>{feeders.set(type,feed)};
export const feedAbsorbedEntity=(owner:Entity):void=>{if(owner.isValid)feeders.get(owner.typeId)?.(owner,1)};
