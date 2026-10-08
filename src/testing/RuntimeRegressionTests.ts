import { profileCallback } from "../core/RuntimePerformance.js";
import { Player, system } from "@minecraft/server";
import type { SchedulerLane } from "../core/Scheduler.js";
import {
  clearScheduledRun,getSchedulerDiagnostics,getSchedulerHealth,registerScheduledTask,scheduleTimeout,setSchedulerPressureForTesting
} from "../core/Scheduler.js";
import { getDiagnosticStats, logDiagnostic, reportCaughtError } from "../core/diagnostics.js";
import { getCacheDiagnostics } from "../clusters/cache.js";
import { Config, testConfigTransactionFallback } from "../customComponents/config.js";
import { getStormRepairDiagnostics } from "../respawn.js";

type TestGroup="scheduler"|"config"|"cache"|"diagnostics"|"api";
interface TestCase{name:string;group:TestGroup;run:(player:Player)=>void|Promise<void>;}
const TESTER_TAG="decayed:runtime_tester",TEST_KEY="runtime.test.roundtrip";
let running=false,sequence=0;
function assert(condition:unknown,message:string):asserts condition{if(!condition)throw new Error(message)}
const expectThrow=(callback:()=>unknown,message:string):void=>{let threw=false;try{callback()}catch{threw=true}assert(threw,message)};
const wait=(ticks:number):Promise<void>=>system.waitTicks(ticks);

const schedulerValidation:TestCase={name:"scheduler rejects invalid input atomically",group:"scheduler",run:()=>{
  const before=getSchedulerDiagnostics().length;
  expectThrow(()=>registerScheduledTask({id:"",interval:1,run:()=>{}}),"empty task id was accepted");
  expectThrow(()=>registerScheduledTask({id:"test:bad-lane",lane:"invalid" as SchedulerLane,interval:1,run:()=>{}}),"invalid lane was accepted");
  expectThrow(()=>registerScheduledTask({id:"test:bad-offset",interval:1,offset:Number.NaN,run:()=>{}}),"NaN offset was accepted");
  expectThrow(()=>registerScheduledTask({id:"test:fractional-offset",interval:1,offset:1.5,run:()=>{}}),"fractional offset was accepted");
  expectThrow(()=>registerScheduledTask({id:"test:string-interval",interval:"1" as unknown as number,run:()=>{}}),"string interval was coerced");
  expectThrow(()=>registerScheduledTask({id:"test:bad-priority",interval:1,priority:Number.POSITIVE_INFINITY,run:()=>{}}),"infinite priority was accepted");
  expectThrow(()=>registerScheduledTask({id:"test:bad-error-limit",interval:1,maxConsecutiveErrors:0,run:()=>{}}),"invalid failure limit was accepted");
  expectThrow(()=>scheduleTimeout("test/bad-delay","gameplay",()=>{},Number.NaN),"NaN delay was accepted");
  assert(getSchedulerDiagnostics().length===before,"invalid registration leaked a task");
}};
const duplicateAtomicity:TestCase={name:"failed replacement preserves original task",group:"scheduler",run:()=>{
  const id=`test:duplicate:${++sequence}`;
  const dispose=registerScheduledTask({id,interval:1000,offset:1000,run:()=>{}});
  expectThrow(()=>registerScheduledTask({id,replaceExisting:true,interval:()=>{throw new Error("interval probe")},run:()=>{}}),"throwing interval provider was accepted");
  assert(getSchedulerDiagnostics().some(task=>task.id===id),"original task disappeared after failed replacement");dispose();
}};
const cancellationSnapshot:TestCase={name:"same-tick cancellation prevents stale snapshot execution",group:"scheduler",run:async()=>{
  const suffix=++sequence;let victimRuns=0;
  const removeVictim=registerScheduledTask({id:`test:victim:${suffix}`,lane:"critical",priority:10,interval:100,offset:1,repeat:false,run:()=>{victimRuns++}});
  const removeCanceller=registerScheduledTask({id:`test:canceller:${suffix}`,lane:"critical",priority:20,interval:100,offset:1,repeat:false,run:()=>removeVictim()});
  await wait(3);removeVictim();removeCanceller();assert(victimRuns===0,`cancelled task ran ${victimRuns} time(s)`);
}};
const oneShotLifecycle:TestCase={name:"tracked one-shot executes once and double-clear is harmless",group:"scheduler",run:async()=>{
  let runs=0;const handle=scheduleTimeout("test/one-shot","critical",()=>{runs++},1,999_000);
  await wait(3);assert(runs===1,`one-shot ran ${runs} times`);assert(clearScheduledRun(handle)===false,"completed handle remained registered");assert(clearScheduledRun(handle)===false,"double-clear changed state");
}};
const failureQuarantine:TestCase={name:"repeated task failure is quarantined",group:"scheduler",run:async()=>{
  const id=`test:poison:${++sequence}`,quarantinedBefore=getSchedulerHealth().quarantinedTasks;
  const dispose=registerScheduledTask({id,lane:"critical",priority:999_000,interval:1,maxConsecutiveErrors:2,failurePolicy:"disable",run:()=>{throw new Error("intentional regression probe")}});
  await wait(8);const task=getSchedulerDiagnostics().find(candidate=>candidate.id===id);assert(task?.suspended===true,"poison task was not quarantined");assert(task.errors===2,`expected 2 failures, received ${task.errors}`);dispose();assert(getSchedulerHealth().quarantinedTasks===quarantinedBefore,"disposed quarantine remained in health counters");
}};
const asyncExclusion:TestCase={name:"async interval cannot overlap and records lifetime",group:"scheduler",run:async()=>{
  const id=`test:async:${++sequence}`;let active=0,maxActive=0;
  const dispose=registerScheduledTask({id,lane:"critical",priority:999_000,interval:1,maxAsyncTicks:20,run:async()=>{active++;maxActive=Math.max(maxActive,active);await wait(2);active--}});
  await wait(8);const task=getSchedulerDiagnostics().find(candidate=>candidate.id===id);dispose();assert(maxActive===1,`async callback overlapped ${maxActive} executions`);assert((task?.lastAsyncDurationTicks??0)>=2,"async lifetime was not recorded");
}};
const asyncTimeout:TestCase={name:"never-settling Promise is detected and quarantined",group:"scheduler",run:async()=>{
  const id=`test:hung:${++sequence}`;
  const dispose=registerScheduledTask({id,lane:"critical",priority:999_000,interval:1,maxAsyncTicks:2,maxConsecutiveErrors:1,failurePolicy:"disable",run:()=>new Promise<void>(()=>{})});
  await wait(5);const task=getSchedulerDiagnostics().find(candidate=>candidate.id===id);assert(task?.suspended===true,"hung Promise was not quarantined");dispose();
}};
const backgroundPressure:TestCase={name:"background one-shots progress under maximum pressure",group:"scheduler",run:async()=>{
  let ran=false;setSchedulerPressureForTesting(3);
  try{scheduleTimeout("test/background","background",()=>{ran=true},1,999_000);await wait(20);assert(ran,"background lane starved at pressure 3")}
  finally{setSchedulerPressureForTesting(0)}
}};
const configRoundTrip:TestCase={name:"configuration saves, reloads, and rejects corrupt values",group:"config",run:()=>{
  assert(Config.isLoaded(),"configuration was not initialized after world load");
  const had=Config.has(TEST_KEY),previous=Config.get<unknown>(TEST_KEY,undefined);
  try{
    assert(Config.set(TEST_KEY,{token:"roundtrip",tick:system.currentTick}),"valid value was rejected");assert(Config.flush(),"configuration save failed");Config.reload();
    const restored=Config.get<{token?:string}>(TEST_KEY,{});assert(restored.token==="roundtrip","saved value did not survive reload");
    const cyclic:Record<string,unknown>={};cyclic.self=cyclic;assert(Config.set(TEST_KEY,cyclic)===false,"cyclic value was accepted");
    assert(Config.set(TEST_KEY,"x".repeat(31_000))===false,"oversized value was accepted");
    assert(Config.set(TEST_KEY,Number.NaN)===false,"non-finite number was accepted");
    assert(Config.set(TEST_KEY,()=>undefined)===false,"function value was silently discarded");
    assert(Config.set("__proto__","polluted")===false,"reserved configuration key was accepted");
  }finally{if(had)Config.set(TEST_KEY,previous);else Config.delete(TEST_KEY);Config.flush()}
}};
const transactionFallback:TestCase={name:"corrupt active config slot falls back to previous revision",group:"config",run:()=>{
  assert(testConfigTransactionFallback(),"backup slot was not recovered");
}};
const cacheCoverage:TestCase={name:"cache contains vanilla dimensions and fresh core snapshot",group:"cache",run:async()=>{
  await wait(22);const diagnostics=getCacheDiagnostics(),ids=new Set(diagnostics.dimensions);
  for(const id of ["minecraft:overworld","minecraft:nether","minecraft:the_end"])assert(ids.has(id),`cache omitted ${id}`);
  assert(diagnostics.nextCoreTick>system.currentTick,"core cache refresh did not advance");
}};
const diagnosticsLimit:TestCase={name:"diagnostic flood is capped without losing suppression state",group:"diagnostics",run:()=>{
  for(let index=0;index<12;index++)logDiagnostic("Regression","warn",`rate-limit-probe-${sequence}-${index}`);
  const stats=getDiagnosticStats();assert(stats.writtenThisTick<=8,`wrote ${stats.writtenThisTick} diagnostics in one tick`);assert(stats.suppressedPending+stats.suppressedThisTick>0,"excess diagnostics were not counted");
}};
const commandApi:TestCase={name:"stable synchronous command API is available",group:"api",run:player=>{
  const result=player.runCommand("testfor @s");assert(result.successCount>0,"stable runCommand probe failed");
}};
const runtimeState:TestCase={name:"runtime state exposes no stuck storm repair",group:"api",run:()=>{
  const repairs=getStormRepairDiagnostics(),health=getSchedulerHealth();assert(repairs.active===0&&repairs.pending===0,"storm repair queue is already stuck");assert(Number.isInteger(health.pressure)&&health.pressure>=0&&health.pressure<=3,"scheduler pressure is invalid");
}};

const tests:TestCase[]=[schedulerValidation,duplicateAtomicity,cancellationSnapshot,oneShotLifecycle,failureQuarantine,asyncExclusion,asyncTimeout,backgroundPressure,configRoundTrip,transactionFallback,cacheCoverage,diagnosticsLimit,commandApi,runtimeState];
const send=(player:Player,message:string):void=>{try{player.sendMessage(message)}catch(error){reportCaughtError("Regression","send test result",error,{level:"error"})}};
const runTests=async(player:Player,requested:string):Promise<void>=>{
  if(running){send(player,"§cA Decayed Reality regression run is already active.");return}
  const selected=requested==="all"?tests:tests.filter(test=>test.group===requested||test.name===requested);
  if(selected.length===0){send(player,`§cUnknown group '${requested}'. Use all, scheduler, config, cache, diagnostics, or api.`);return}
  running=true;let passed=0;
  send(player,`§b[DR Tests] Running ${selected.length} non-destructive regression tests...`);
  try{
    for(const test of selected){
      try{await test.run(player);passed++;send(player,`§aPASS §7${test.name}`)}
      catch(error){send(player,`§cFAIL §7${test.name}: ${error instanceof Error?error.message:String(error)}`);reportCaughtError("Regression",test.name,error,{level:"error",cooldownTicks:1})}
      await wait(1);
    }
  }finally{running=false;send(player,`${passed===selected.length?"§a":"§c"}[DR Tests] ${passed}/${selected.length} passed.`)}
};

system.afterEvents.scriptEventReceive.subscribe(profileCallback("testing/RuntimeRegressionTests/event:ScriptEventCommandMessageAfterEventSignal",event=>{
  if(event.id!=="decayed:test")return;
  if(!(event.sourceEntity instanceof Player))return;
  const player=event.sourceEntity;
  if(!player.hasTag(TESTER_TAG)){send(player,`§cAdd the ${TESTER_TAG} tag before running tests.`);return}
  const request=event.message.trim().toLowerCase()||"all";
  if(request==="list"){send(player,"§bDR test groups: §fscheduler, config, cache, diagnostics, api, all");return}
  void runTests(player,request).catch(profileCallback("testing/RuntimeRegressionTests/catch:0",error=>{running=false;reportCaughtError("Regression","run test suite",error,{level:"error"});send(player,`§c[DR Tests] Harness failed: ${String(error)}`)}));
}));
