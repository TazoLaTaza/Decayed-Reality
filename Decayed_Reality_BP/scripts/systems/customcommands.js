import { world, GameMode } from "@minecraft/server";

const PREFIX=/^[!;]/;
const GROUPS={
  dangerous:{
    creativeOnly:true,
    cmds:{
      hi:{run:["say hi"]},
      thunder:{run:["weather thunder"]},
      say:{run:["say {args}"]},
      phase4:{run:["event entity @e[family=main_wither_storm] decayed:phase4"]},
      vortex_on:{run:["tag @e add vortex_debris_enabled"]},
      vortex_off:{run:["tag @e remove vortex_debris_enabled"]}
    }
  }
};

const ok=e=>!!e?.isValid?.();
const msg=(p,t)=>{try{p.sendMessage(t)}catch{}};
const runCmd=async(p,cmd)=>{
  cmd=cmd.startsWith("/")?cmd.slice(1):cmd;
  try{ if(p?.runCommandAsync) return await p.runCommandAsync(cmd); }catch{}
  try{ return await p.dimension.runCommandAsync(cmd); }catch{}
};

function fmt(s,ctx){
  return String(s)
    .replaceAll("{args}",ctx.args.join(" "))
    .replaceAll("{player}",ctx.player.name)
    .replaceAll("{x}",Math.floor(ctx.player.location.x)+"")
    .replaceAll("{y}",Math.floor(ctx.player.location.y)+"")
    .replaceAll("{z}",Math.floor(ctx.player.location.z)+"");
}

async function handle(ev){
  const p=ev.sender,raw=(ev.message??"").trim();
  if(!PREFIX.test(raw)||!ok(p)) return;

  const parts=raw.slice(1).trim().split(/\s+/).filter(Boolean);
  const groupName=(parts.shift()||"").toLowerCase();
  const alias=(parts.shift()||"help").toLowerCase();
  const group=GROUPS[groupName];
  if(!group) return;

  if(group.creativeOnly){
    let gm;
    try{gm=p.getGameMode()}catch{return;}
    if(gm!==GameMode.creative) return;
  }
  ev.cancel=true;

  if(alias==="help"){
    const keys=Object.keys(group.cmds);
    msg(p,`§7${groupName}: §f${keys.join(" §7| §f")}`);
    return;
  }

  const entry=group.cmds[alias];
  if(!entry){msg(p,`§cUnknown: §f${groupName} ${alias}`);return;}

  const ctx={player:p,args:parts,group:groupName,alias};
  if(entry.fn){try{entry.fn(ctx);}catch(e){msg(p,"§cError");}return;}
  const list=Array.isArray(entry.run)?entry.run:[entry.run];
  for(const c of list){
    const cmd=fmt(c,ctx);
    try{await runCmd(p,cmd);}catch{}
  }
}

try{world.beforeEvents.chatSend.subscribe(ev => handle(ev));}
catch{try{world.afterEvents.chatSend.subscribe(ev => handle(ev));}catch{}}
