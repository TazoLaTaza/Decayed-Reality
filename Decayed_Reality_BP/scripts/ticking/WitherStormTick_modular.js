import { system, world } from "@minecraft/server";
import { cache } from "../systems/cache.js";
import { StormAI } from "../systems/stormAI.js";
import { add,scale,caretAxesFromForward } from "./WitherStormTick_utils.js";
import { consumeClustersForMainStorm,passiveEvolutionTick,tickDevourDamageVortex } from "./WitherStormTick_evolution.js";

const overworld=world.getDimension("overworld");
const TICK_INTERVAL=3;
const EXPECTED=TICK_INTERVAL*50,LAG=EXPECTED+25,TEN_MIN=10*60*1000;
let last=Date.now(),lastLag=0,cachedMain=null;

const hasFam=(e,f)=>{try{const c=e.getComponent("minecraft:type_family");return !!c?.hasTypeFamily?.(f)}catch{return false}};

const runLag=()=>{
  const now=Date.now();
  if(now-lastLag<30_000) return;
  lastLag=now;
  try{overworld.runCommandAsync("function lag")}catch{}
};

system.runInterval(()=>{
  const now=Date.now(),dt=now-last;last=now;
  if(dt>LAG) runLag();
  if(now-lastLag>=TEN_MIN) runLag();

  if(!cachedMain||!cachedMain.isValid?.()) cachedMain=(cache.dragons||[]).find(d=>hasFam(d,"main_wither_storm"))||null;
  const main=cachedMain;
  if(main?.isValid?.()) try{StormAI.update(main)}catch{}

  const storms=(()=>{try{return (cache.dragons||[]).filter(d=>d?.isValid?.()&&hasFam(d,"main_wither_storm"))}catch{return []}})();
  consumeClustersForMainStorm(storms);

  if(main?.isValid?.()){tickDevourDamageVortex(main);passiveEvolutionTick(main)}

  try{
    const splitted=(cache.dragons||[]).filter(d=>d?.isValid?.()&&d.hasTag("splitted"));
    const L=cache.s_l2||[],R=cache.s_r2||[],D=cache.directionHelpers||[];
    for(const dr of splitted){
      const dim=dr.dimension,axes=caretAxesFromForward(dr.getViewDirection()),loc=dr.location;
      const face=add(loc,scale(axes.forward,500));
      const l=add(loc,add(scale(axes.right,-25),scale(axes.up,-13)));
      const r=add(loc,add(scale(axes.right,25),scale(axes.up,-13)));
      const d=add(loc,add(scale(axes.up,90),scale(axes.forward,50)));
      for(const e of L) if(e?.isValid?.()&&e.dimension.id===dim.id) e.teleport(l,{facingLocation:face});
      for(const e of R) if(e?.isValid?.()&&e.dimension.id===dim.id) e.teleport(r,{facingLocation:face});
      for(const e of D) if(e?.isValid?.()&&e.dimension.id===dim.id) e.teleport(d,{facingLocation:face});
    }
  }catch{}
},TICK_INTERVAL);

export { feedStorm } from "./WitherStormTick_evolution.js";
