import { system } from "@minecraft/server";
import { logDiagnostic, reportCaughtError } from "./diagnostics.js";

export type SchedulerLane="critical"|"gameplay"|"visual"|"background";
export type ScheduledInterval=number|(()=>number);
export type ScheduledCallback=(context:SchedulerContext)=>void|Promise<void>;

export interface SchedulerContext{tick:number;lane:SchedulerLane;pressure:number;}
export interface SchedulerTaskOptions{
  id:string;
  scope?:string;
  lane?:SchedulerLane;
  priority?:number;
  interval:ScheduledInterval;
  offset?:number;
  enabled?:()=>boolean;
  run:ScheduledCallback;
}
export interface SchedulerTaskDiagnostics{
  id:string;
  scope:string;
  lane:SchedulerLane;
  priority:number;
  runs:number;
  errors:number;
  deferrals:number;
  lastTick:number;
  nextTick:number;
  lastDurationMs:number;
  maxDurationMs:number;
  averageDurationMs:number;
  running:boolean;
}
export interface SchedulerHealth{
  tick:number;
  pressure:number;
  lastTickDurationMs:number;
  maxTickDurationMs:number;
  lastDriftMs:number;
  deferredLastTick:number;
  laneDurationMs:Record<SchedulerLane,number>;
}

interface SchedulerTask extends Omit<SchedulerTaskOptions,"scope"|"lane"|"priority">,SchedulerTaskDiagnostics{handle:number;totalDurationMs:number;}

const LANE_ORDER:SchedulerLane[]=["critical","gameplay","visual","background"];
const LANE_BUDGET_MS:Record<SchedulerLane,number>={critical:3,gameplay:3,visual:1.5,background:0.75};
const PRESSURE_MULTIPLIER:Record<SchedulerLane,number>={critical:1,gameplay:0.75,visual:0.35,background:0};
const HARD_TICK_BUDGET_MS=9;
const EXPECTED_TICK_MS=50;
const tasks=new Map<string,SchedulerTask>();
const handles=new Map<number,SchedulerTask>();
const laneTasks:Record<SchedulerLane,Set<SchedulerTask>>={critical:new Set(),gameplay:new Set(),visual:new Set(),background:new Set()};
const health:SchedulerHealth={tick:0,pressure:0,lastTickDurationMs:0,maxTickDurationMs:0,lastDriftMs:0,deferredLastTick:0,laneDurationMs:{critical:0,gameplay:0,visual:0,background:0}};
// Bedrock reserves non-negative run identifiers. Negative scheduler handles
// keep clearScheduledRun collision-free for native runTimeout handles.
let nextHandle=-1;
let nativeRunId:number|undefined;
let lastWallTime=Date.now();

const clampInterval=(value:number):number=>Math.max(1,Math.min(1200,Math.floor(Number.isFinite(value)?value:1)));
const resolveInterval=(value:ScheduledInterval):number=>clampInterval(typeof value==="function"?Number(value()):Number(value));
const effectivePriority=(task:SchedulerTask):number=>task.priority+Math.min(100,task.deferrals);
const budgetFor=(lane:SchedulerLane):number=>LANE_BUDGET_MS[lane]*(health.pressure>0?PRESSURE_MULTIPLIER[lane]:1);
const updatePressure=(elapsed:number,drift:number):void=>{
  const overloaded=elapsed>=HARD_TICK_BUDGET_MS||drift>=20;
  health.pressure=overloaded?Math.min(3,health.pressure+1):Math.max(0,health.pressure-0.1);
};

const recordFailure=(task:SchedulerTask,operation:string,error:unknown):void=>{
  task.errors++;
  reportCaughtError("Scheduler",`${task.scope}/${task.id} ${operation}`,error,{level:"error",cooldownTicks:100,details:{lane:task.lane}});
};

const removeTask=(task:SchedulerTask):void=>{
  if(tasks.get(task.id)===task)tasks.delete(task.id);
  handles.delete(task.handle);
  laneTasks[task.lane].delete(task);
};

const runTask=(task:SchedulerTask,tick:number):void=>{
  let interval:number;
  try{interval=resolveInterval(task.interval)}catch(error){recordFailure(task,"interval resolution",error);interval=20}
  task.nextTick=tick+interval;
  if(task.enabled){
    try{if(!task.enabled())return}catch(error){recordFailure(task,"enabled check",error);return}
  }
  const started=Date.now();
  task.running=true;
  try{
    const result=task.run({tick,lane:task.lane,pressure:health.pressure});
    task.runs++;
    if(result&&typeof(result as Promise<void>).then==="function"){
      (result as Promise<void>).catch(error=>recordFailure(task,"asynchronous callback",error)).finally(()=>{task.running=false});
    }else task.running=false;
  }catch(error){task.running=false;recordFailure(task,"callback",error)}
  const elapsed=Math.max(0,Date.now()-started);
  task.lastTick=tick;task.lastDurationMs=elapsed;task.totalDurationMs+=elapsed;
  task.averageDurationMs=task.runs?task.totalDurationMs/task.runs:0;
  task.maxDurationMs=Math.max(task.maxDurationMs,elapsed);
  task.deferrals=0;
  if(elapsed>=10)logDiagnostic("Scheduler","warn","slow scheduled task",{id:task.id,scope:task.scope,lane:task.lane,elapsedMs:elapsed});
};

const defer=(task:SchedulerTask):void=>{task.deferrals++;health.deferredLastTick++};

const runLane=(lane:SchedulerLane,tick:number,tickStarted:number):void=>{
  const laneStarted=Date.now(),budget=budgetFor(lane);
  const due=[...laneTasks[lane]].filter(task=>!task.running&&tick>=task.nextTick)
    .sort((a,b)=>effectivePriority(b)-effectivePriority(a)||a.lastTick-b.lastTick);
  for(const task of due){
    const laneElapsed=Date.now()-laneStarted,totalElapsed=Date.now()-tickStarted;
    if(laneElapsed>=budget||totalElapsed>=HARD_TICK_BUDGET_MS){defer(task);continue}
    runTask(task,tick);
  }
  health.laneDurationMs[lane]=Math.max(0,Date.now()-laneStarted);
};

const schedulerTick=():void=>{
  const started=Date.now(),tick=system.currentTick,wall=started;
  health.tick=tick;health.deferredLastTick=0;health.lastDriftMs=Math.max(0,wall-lastWallTime-EXPECTED_TICK_MS);lastWallTime=wall;
  for(const lane of LANE_ORDER)runLane(lane,tick,started);
  const elapsed=Math.max(0,Date.now()-started);
  health.lastTickDurationMs=elapsed;health.maxTickDurationMs=Math.max(health.maxTickDurationMs,elapsed);
  updatePressure(elapsed,health.lastDriftMs);
};

export const startScheduler=():void=>{if(nativeRunId===undefined){lastWallTime=Date.now();nativeRunId=system.runInterval(schedulerTick,1)}};
export const stopScheduler=():void=>{if(nativeRunId!==undefined){system.clearRun(nativeRunId);nativeRunId=undefined}};

export const registerScheduledTask=(options:SchedulerTaskOptions):(()=>void)=>{
  const previous=tasks.get(options.id);
  if(previous){removeTask(previous);logDiagnostic("Scheduler","warn","replaced duplicate task registration",{id:options.id})}
  const interval=resolveInterval(options.interval),handle=nextHandle--;
  const task:SchedulerTask={...options,scope:options.scope??"runtime",lane:options.lane??"gameplay",priority:options.priority??50,handle,runs:0,errors:0,deferrals:0,lastTick:-1,nextTick:system.currentTick+Math.max(0,options.offset??interval),lastDurationMs:0,maxDurationMs:0,averageDurationMs:0,running:false,totalDurationMs:0};
  tasks.set(task.id,task);handles.set(handle,task);laneTasks[task.lane].add(task);startScheduler();
  return()=>{removeTask(task);if(tasks.size===0)stopScheduler()};
};

export const scheduleInterval=(scope:string,lane:SchedulerLane,callback:()=>void|Promise<void>,interval=1,priority=50):number=>{
  const handle=nextHandle,id=`${scope}#${handle}`;
  registerScheduledTask({id,scope,lane,priority,interval,run:callback});
  return handle;
};

export const clearScheduledRun=(handle:number):void=>{
  const task=handles.get(handle);
  if(task){removeTask(task);if(tasks.size===0)stopScheduler();return}
  system.clearRun(handle);
};

export const createSchedulerScope=(scope:string,lane:SchedulerLane="gameplay",priority=50)=>({
  runInterval:(callback:()=>void|Promise<void>,interval=1):number=>scheduleInterval(scope,lane,callback,interval,priority),
  clearRun:clearScheduledRun
});

export const getSchedulerDiagnostics=():SchedulerTaskDiagnostics[]=>[...tasks.values()].map(({id,scope,lane,priority,runs,errors,deferrals,lastTick,nextTick,lastDurationMs,maxDurationMs,averageDurationMs,running})=>({id,scope,lane,priority,runs,errors,deferrals,lastTick,nextTick,lastDurationMs,maxDurationMs,averageDurationMs,running}));
export const getSchedulerHealth=():SchedulerHealth=>({...health,laneDurationMs:{...health.laneDurationMs}});
