import { system } from "@minecraft/server";

const GROUPS={
  dangerous:{creativeOnly:true,cmds:{
    hi:["say hi"],
    thunder:["weather thunder"],
    say:["say {args}"]
  }},
  ws:{creativeOnly:true,cmds:{
    phase:["event entity @e[family=main_wither_storm] decayed:phase{args0}"],
    vortex_on:["tag @e remove no_vortex_debris"],
    vortex_off:["tag @e add no_vortex_debris"]
  }}
};

const ok=e=>!!e?.isValid?.();
const isCreative=p=>{try{const r=p.runCommand("testfor @s[m=creative]");return (r?.successCount??0)>0}catch{return false}};
const fmt=(s,p,args)=>{
  const a=args||[],loc=p.location;
  return String(s)
    .replaceAll("{args}",a.join(" "))
    .replaceAll("{args0}",a[0]??"")
    .replaceAll("{player}",p.nameTag??p.name??"")
    .replaceAll("{x}",(loc.x|0)+"").replaceAll("{y}",(loc.y|0)+"").replaceAll("{z}",(loc.z|0)+"");
};

async function runOne(p,cmd){
  cmd=cmd.startsWith("/")?cmd.slice(1):cmd;
  try{
    if(p.runCommandAsync) return await p.runCommandAsync(cmd);
    return p.runCommand(cmd);
  }catch{}
  try{
    if(p.dimension.runCommandAsync) return await p.dimension.runCommandAsync(cmd);
    return p.dimension.runCommand(cmd);
  }catch{}
  return null;
}

system.afterEvents.scriptEventReceive.subscribe(async ev=>{
  const p=ev.sourceEntity;
  if(!ok(p)||p.typeId!=="minecraft:player") return;

  const id=String(ev.id||"");
  const msgStr=String(ev.message||"").trim();

  const i=id.indexOf(":");
  if(i<=0) return;

  const groupName=id.slice(0,i).toLowerCase();
  const alias=id.slice(i+1).toLowerCase();
  const group=GROUPS[groupName];
  if(!group) return;

  if(group.creativeOnly&&!isCreative(p)) return;

  const args=msgStr?msgStr.split(/\s+/).filter(Boolean):[];
  const entry=group.cmds[alias];
  if(!entry){try{p.sendMessage(`§cUnknown: §f${groupName}:${alias}`)}catch{};return;}

  const list=Array.isArray(entry)?entry:[entry];
  let okAny=false,ran=0;

  for(const raw of list){
    const cmd=fmt(raw,p,args);
    const res=await runOne(p,cmd);
    ran++;
    if((res?.successCount??0)>0) okAny=true;
  }

  try{
    const status=okAny?"§aExecuted successfully":"§eExecuted (no output)";
    p.sendMessage(`${status} §7(${groupName}:${alias}, ${ran} cmd${ran===1?"":"s"})`);
  }catch{}
});
