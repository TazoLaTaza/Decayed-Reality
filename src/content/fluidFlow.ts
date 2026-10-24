export type FluidPosition={x:number;y:number;z:number};
export type FluidState={id:string;source:boolean;level:number;falling:boolean;covered?:boolean};
export type FluidBlock={empty:boolean;fluid?:FluidState};
export interface FluidWorld{read:(p:FluidPosition)=>FluidBlock|undefined;write:(p:FluidPosition,fluid?:FluidState)=>void}
export const FLUID_SIDES=[{x:1,y:0,z:0},{x:-1,y:0,z:0},{x:0,y:0,z:1},{x:0,y:0,z:-1}];
export const FLUID_NEIGHBORS=[...FLUID_SIDES,{x:0,y:1,z:0},{x:0,y:-1,z:0}];
export const offsetFluid=(p:FluidPosition,d:FluidPosition):FluidPosition=>({x:p.x+d.x,y:p.y+d.y,z:p.z+d.z});
export const advanceFluid=(world:FluidWorld,p:FluidPosition):FluidPosition[]=>{
 const current=world.read(p)?.fluid;if(!current)return [];
 const changed:FluidPosition[]=[],below=offsetFluid(p,{x:0,y:-1,z:0}),above=world.read(offsetFluid(p,{x:0,y:1,z:0})),floor=world.read(below);
 if(!above||!floor)return changed;
 const supports=(block:FluidBlock):boolean=>!block.empty&&(!block.fluid||block.fluid.id!==current.id||!block.fluid.falling);
 let next:FluidState|undefined={...current,covered:above.fluid?.id===current.id};
 if(!current.source){
  if(above.fluid?.id===current.id)next={id:current.id,source:false,level:1,falling:true,covered:true};
  else{
   let level=8;
   for(const d of FLUID_SIDES){const q=offsetFluid(p,d),neighbor=world.read(q),under=world.read(offsetFluid(q,{x:0,y:-1,z:0}));if(!neighbor||!under)return changed;const f=neighbor.fluid;if(f?.id===current.id&&supports(under))level=Math.min(level,(f.falling?0:f.level)+1)}
   next=level<=7?{id:current.id,source:false,level,falling:false}:undefined;
  }
 }
 if(!next||next.level!==current.level||next.falling!==current.falling||!!next.covered!==!!current.covered){world.write(p,next);changed.push(p)}
 if(!next)return changed;
 if(floor.empty){world.write(below,{id:next.id,source:false,level:1,falling:true});changed.push(below)}
 else if(supports(floor)){
  const level=(next.falling?0:next.level)+1;
  if(level<=7)for(const d of FLUID_SIDES){const q=offsetFluid(p,d);if(world.read(q)?.empty){world.write(q,{id:next.id,source:false,level,falling:false});changed.push(q)}}
 }
 return changed;
};
