import { system } from "@minecraft/server";
import type { Entity } from "@minecraft/server";
import { Config } from "../customComponents/config.js";

export type RuntimeLogLevel="debug"|"info"|"warn"|"error";
export type StormTriggerKind="procedural_weather"|"procedural_destruction"|"procedural_difficulty"|"procedural_reset";
export type TickInterval=number|(()=>number);

export interface TickContext{tick:number;}
export interface StormTriggerEvent{storm:Entity;kind:StormTriggerKind;level:number;intensity:number;active:boolean;tick:number;}
export interface TickTaskOptions{id:string;interval:TickInterval;offset?:number;enabled?:()=>boolean;run:(context:TickContext)=>void;}
export interface TickTaskDiagnostics{id:string;runs:number;errors:number;lastTick:number;lastDurationMs:number;maxDurationMs:number;nextTick:number;}

type TickTask=TickTaskOptions&TickTaskDiagnostics;
type StormTriggerHandler=(event:StormTriggerEvent)=>void;

const tasks=new Map<string,TickTask>();
const stormHandlers=new Set<StormTriggerHandler>();
let runId:number|undefined;
let debugEventsStarted=false;
let logRefreshTick=-1;
let logEnabled=false;
let logLevel:RuntimeLogLevel="warn";

const levels:Record<RuntimeLogLevel,number>={debug:0,info:1,warn:2,error:3};
const clampInterval=(value:number):number=>Math.max(1,Math.min(1200,Math.floor(Number.isFinite(value)?value:1)));
const resolveInterval=(value:TickInterval):number=>clampInterval(typeof value==="function"?Number(value()):Number(value));

const refreshLogging=():void=>{
  if(system.currentTick<logRefreshTick)return;
  logRefreshTick=system.currentTick+40;
  logEnabled=Config.get("runtime.debug.enabled",false)===true;
  const raw=String(Config.get("runtime.debug.level","warn")??"warn").toLowerCase() as RuntimeLogLevel;
  logLevel=raw in levels?raw:"warn";
};

export const runtimeLog=(scope:string,level:RuntimeLogLevel,message:string,data?:Record<string,unknown>):void=>{
  refreshLogging();
  if(!logEnabled&&level!=="error")return;
  if(levels[level]<levels[logLevel])return;
  const suffix=data?` ${JSON.stringify(data)}`:"";
  const text=`[DecayedReality:${scope}] ${message}${suffix}`;
  if(level==="error")console.error(text);
  else if(level==="warn")console.warn(text);
  else console.info(text);
};

export const registerTickTask=(options:TickTaskOptions):(()=>void)=>{
  const interval=resolveInterval(options.interval);
  const task:TickTask={...options,runs:0,errors:0,lastTick:-1,lastDurationMs:0,maxDurationMs:0,nextTick:system.currentTick+Math.max(0,options.offset??interval)};
  tasks.set(options.id,task);
  return()=>{if(tasks.get(options.id)===task)tasks.delete(options.id)};
};

export const onTick=registerTickTask;
export const onStormTrigger=(handler:StormTriggerHandler):(()=>void)=>{stormHandlers.add(handler);return()=>stormHandlers.delete(handler)};

export const emitStormTrigger=(event:Omit<StormTriggerEvent,"tick">):void=>{
  const payload:StormTriggerEvent={...event,tick:system.currentTick};
  for(const handler of [...stormHandlers])try{handler(payload)}catch(error){runtimeLog("TickBus","error","storm trigger handler failed",{kind:event.kind,error:String(error)})}
};

const runTask=(task:TickTask,tick:number):void=>{
  if(tick<task.nextTick)return;
  const interval=resolveInterval(task.interval);
  task.nextTick=tick+interval;
  if(task.enabled)try{if(!task.enabled())return}catch(error){task.errors++;runtimeLog("TickBus","error","task enabled check failed",{id:task.id,error:String(error)});return}
  const started=Date.now();
  try{task.run({tick});task.runs++}
  catch(error){task.errors++;runtimeLog("TickBus","error","tick task failed",{id:task.id,error:String(error)})}
  const elapsed=Math.max(0,Date.now()-started);
  task.lastTick=tick;
  task.lastDurationMs=elapsed;
  if(elapsed>task.maxDurationMs)task.maxDurationMs=elapsed;
  if(elapsed>=20)runtimeLog("TickBus","warn","slow tick task",{id:task.id,ms:elapsed});
};

const tick=():void=>{
  const now=system.currentTick;
  for(const task of tasks.values())runTask(task,now);
};

const startDebugEvents=():void=>{
  if(debugEventsStarted)return;
  debugEventsStarted=true;
  system.afterEvents.scriptEventReceive.subscribe(event=>{
    if(event.id!=="decayed:runtime_debug")return;
    const source=event.sourceEntity as unknown as {sendMessage?:(message:string)=>void}|undefined;
    if(!source?.sendMessage)return;
    const diagnostics=getTickBusDiagnostics();
    source.sendMessage(`§bRuntime tasks: ${diagnostics.length}`);
    for(const task of diagnostics)source.sendMessage(`§7${task.id} §finterval next=${Math.max(0,task.nextTick-system.currentTick)} runs=${task.runs} errors=${task.errors} last=${task.lastDurationMs}ms max=${task.maxDurationMs}ms`);
  });
};

export const startTickBus=():void=>{if(runId!==undefined)return;startDebugEvents();runId=system.runInterval(tick,1)};
export const stopTickBus=():void=>{if(runId===undefined)return;system.clearRun(runId);runId=undefined};
export const getTickBusDiagnostics=():TickTaskDiagnostics[]=>[...tasks.values()].map(({id,runs,errors,lastTick,lastDurationMs,maxDurationMs,nextTick})=>({id,runs,errors,lastTick,lastDurationMs,maxDurationMs,nextTick}));
