export const CONFIG_CATEGORIES=["Evolution","Storm Behavior","Tractor Beam","Clusters","Tentacles","Environment","Decadence","Sickness","Visuals","Bowels","Storm Catalyst Beacon","Advanced / Performance"] as const;
export type ConfigCategory=typeof CONFIG_CATEGORIES[number];
export type ConfigPermission="operator"|"player";
type Metadata={category:ConfigCategory;displayName:string;description:string;permission:ConfigPermission;requiresReload:boolean;preset:boolean;invalidate:()=>void};
const invalidators=new Map<string,()=>void>();
const invalidationCallbacks=new Map<string,()=>void>();
export const registerConfigInvalidator=(group:string,callback:()=>void):void=>{invalidators.set(group,callback)};
const invalidationFor=(key:string):(()=>void)=>{const group=key.split(".")[0];let callback=invalidationCallbacks.get(group);if(!callback){callback=()=>invalidators.get(group)?.();invalidationCallbacks.set(group,callback)}return callback};
const metadata=(key:string,category:ConfigCategory,displayName:string,description:string,preset=true):Metadata=>({category,displayName,description,permission:category==="Visuals"?"player":"operator",requiresReload:false,preset,invalidate:invalidationFor(key)});
const booleanSetting=<K extends string>(key:K,category:ConfigCategory,name:string,description:string,defaultValue=true,preset=true)=>({...metadata(key,category,name,description,preset),key,type:"boolean" as const,default:defaultValue});
const numberSetting=<K extends string>(key:K,category:ConfigCategory,name:string,description:string,defaultValue:number,min:number,max:number,step:number,preset=true)=>({...metadata(key,category,name,description,preset),key,type:"number" as const,default:defaultValue,min,max,step});

export const CONFIG_SCHEMA=[
  numberSetting("ticking.passive_evolution_interval","Evolution","Passive evolution interval","Ticks between passive growth rewards. Lower values grow the Storm faster.",1440,20,36000,20),
  numberSetting("evolution.growth_multiplier","Evolution","Consumed growth multiplier","Scales new consumed-mass rewards without changing existing mass or phase thresholds.",1,.25,3,.25),
  numberSetting("procedural.tier_base","Evolution","Procedural tier base","Pressure required for the first procedural tier. Existing phase thresholds stay intact.",64,8,2048,8),
  booleanSetting("ticking.storm_ai_enabled","Storm Behavior","Storm AI updates","Enable existing shared Storm AI updates."),
  numberSetting("stormBehavior.movement_multiplier","Storm Behavior","Movement speed","Scales normal Storm pursuit and Catalyst steering. Existing motion ownership stays intact.",1,.25,2,.25),
  numberSetting("stormBehavior.stormAI.stop_distance","Storm Behavior","Pursuit stopping distance","Distance at which the main Storm stops closing on its target.",16,0,100,1),
  numberSetting("stormBehavior.stormAI.decision_interval","Storm Behavior","AI decision interval","Ticks between adaptive Storm decisions. Lower values react sooner.",60,20,300,20),
  numberSetting("tentacles.attack_frequency","Storm Behavior","Tentacle attack frequency","Scales cooldown frequency while preserving authored attack playback.",1,.25,2,.25),
  numberSetting("tentacles.giant.side_attack_frequency","Storm Behavior","Giant side attack frequency","Scales side giant cooldowns and autonomous attack intervals.",1,.25,2,.25),
  booleanSetting("beam.enabled","Tractor Beam","Tractor beams","Disable beams through their availability owner, releasing existing locks safely."),
  numberSetting("beam.pull_multiplier","Tractor Beam","Beam pull speed","Scales entity and cluster transport speeds. Player escape controls remain available.",1,.25,2,.25),
  numberSetting("beam.cluster_generation_multiplier","Tractor Beam","Beam cluster generation","Scales clusters requested per beam terrain contact under existing work budgets.",1,.25,2,.25),
  numberSetting("beam.max_clusters","Tractor Beam","Maximum beam locks","Cap new simultaneous beam locks. Existing captures finish safely.",512,32,512,16),
  booleanSetting("beam.lighting.enabled","Tractor Beam","Beam lighting","Create temporary owned terrain lights. Existing lights fade when disabled."),
  booleanSetting("beam.player_effects","Tractor Beam","Player beam overlay","Show the existing beam capture overlay to affected players."),
  numberSetting("clusters.generation_multiplier","Clusters","Cluster generation intensity","Scales body cluster production under existing queue and watchdog limits.",1,.25,2,.25),
  numberSetting("clusters.max_active","Clusters","Maximum active clusters","Caps newly requested cluster groups; existing clusters finish their lifecycle.",256,32,512,16),
  numberSetting("clusters.terrain_frequency","Clusters","Terrain cluster frequency","Chance of choosing a terrain model from an eligible source block.",.86,0,1,.01),
  numberSetting("clusters.absorption_multiplier","Clusters","Cluster absorption speed","Scales vortex transport speeds, acceleration and impulse ceilings together.",1,.25,2,.25),
  booleanSetting("tentacles.procedural_enabled","Tentacles","Procedural tentacle combat","Allow procedural attacks while retaining authored appearance and state cleanup."),
  booleanSetting("tentacles.player_grabbing","Tentacles","Player grabbing","Allow new procedural player grabs. Existing grabs finish and release normally."),
  booleanSetting("tentacles.devour_grab.enabled","Tentacles","Limited Devour grabber","Use lower2 with three curl poses and limited steering. Other Devour lower tentacles retain attacks and idle animations.",false,false),
  numberSetting("tentacles.devour_grab.scan_ticks","Tentacles","Devour grab scan interval","Ticks between lower2 target searches in limited mode.",20,10,100,5,false),
  numberSetting("tentacles.devour_grab.hold_ticks","Tentacles","Devour grab duration","Ticks from capture until normal release, including the authored curl.",120,60,400,20,false),
  numberSetting("tentacles.proximity.devour_activation_radius","Tentacles","Devour lower activation radius","3D player distance that activates six lower tentacles. Large tentacles always remain active.",100,1,512,1,false),
  numberSetting("tentacles.proximity.devour_deactivation_radius","Tentacles","Devour lower deactivation radius","All players must leave this radius. Must exceed the activation radius.",120,2,1024,1,false),
  numberSetting("tentacles.proximity.severed_activation_radius","Tentacles","Severed activation radius","3D player distance that activates each Severed body's six tentacles independently.",64,1,512,1,false),
  numberSetting("tentacles.proximity.severed_deactivation_radius","Tentacles","Severed deactivation radius","All players must leave this radius. Must exceed the activation radius.",80,2,1024,1,false),
  numberSetting("tentacles.proximity.interval_ticks","Tentacles","Tentacle proximity interval","Ticks between shared player proximity evaluations.",20,10,20,1,false),
  booleanSetting("tentacles.contact.enabled","Tentacles","Terrain contact explosions","Enable destructive tentacle contact effects through the existing contact gate."),
  numberSetting("tentacles.explosions.max_per_attack","Tentacles","Destruction per attack","Existing per-attack explosion request allowance; protected-block and global budgets remain enforced.",12,0,24,1),
  booleanSetting("procedural.enabled","Environment","Procedural consequences","Enable pressure-driven weather, destruction, difficulty and environmental feedback."),
  booleanSetting("procedural.weather.enabled","Environment","Permanent Storm thunder","Refresh existing nearby Storm weather when its pressure threshold is reached."),
  numberSetting("procedural.weather.threshold","Environment","Thunder pressure threshold","Procedural pressure required before weather consequences activate.",80,0,5000,10),
  booleanSetting("procedural.destruction.enabled","Environment","Procedural destruction","Unlock terrain destruction by procedural level."),
  numberSetting("procedural.destruction.threshold","Environment","Destruction pressure threshold","Procedural pressure required before terrain destruction activates.",160,0,10000,10),
  numberSetting("procedural.destruction.max_scale","Environment","Maximum destruction scale","Maximum existing pressure-based terrain destruction scale.",2.5,.5,4,.25),
  booleanSetting("procedural.difficulty.enabled","Environment","Nearby hostile mob scaling","Apply the existing pressure-driven hostile mob difficulty effects."),
  numberSetting("procedural.difficulty.threshold","Environment","Difficulty pressure threshold","Procedural pressure required before hostile mob scaling activates.",120,0,5000,10),
  booleanSetting("procedural.environment.enabled","Environment","Environmental rumble","Enable existing progressive environmental feedback."),
  booleanSetting("decadence.enabled","Decadence","Decadence","Pause colony growth and new prey attacks without deleting saved colonies."),
  numberSetting("decadence.spread_multiplier","Decadence","Decadence spread intensity","Scales front exploration cadence while preserving existing per-tick work caps.",1,.25,2,.25),
  booleanSetting("decadence.vegetation","Decadence","Decadence vegetation","Place organic vegetation through the existing bounded decoration queue."),
  numberSetting("decadence.max_horizontal_reach","Decadence","Decadence maximum reach","Maximum horizontal distance from each starter. Loaded terrain and conversion budgets limit actual growth.",1536,64,8192,64),
  numberSetting("decadence.vertical_bias","Decadence","Decadence horizontal preference","Cost of vertical movement when choosing surface routes. Larger values favor horizontal growth.",3,0,10,.25),
  numberSetting("decadence.surface_bias","Decadence","Decadence surface preference","Priority of exposed top terrain over walls and caves.",8,0,16,1),
  numberSetting("decadence.width_multiplier","Decadence","Decadence route width","Width of irregular corruption routes under the same conversion budget.",1,.5,3,.25),
  numberSetting("decadence.cleanup_rate","Decadence","Decadence collapse rate","Maximum owned blocks removed per tick after a starter is destroyed. Shares the terrain write budget.",3,1,3,1),
  numberSetting("decadence.write_budget","Decadence","Corruption block budget","Maximum total colony block writes per tick, including veins and vegetation.",8,3,12,1),
  numberSetting("decadence.probe_budget","Decadence","Corruption probe budget","Maximum colony block reads per tick. Watchdog pressure still defers work.",256,96,384,16),
  numberSetting("decadence.active_frontiers","Decadence","Active growth fronts","Maximum advancing branches per colony.",24,4,24,1),
  numberSetting("decadence.foliage_density","Decadence","Corruption foliage density","Multiplier for spatial vegetation selection.",1,.25,2,.25),
  numberSetting("humans.withered_wake_radius","Sickness","Withered Human wake radius","Native detection radius in blocks. Applies on spawn and entity load.",8,4,12,4),
  numberSetting("decadence.fluid_depth","Decadence","Fluid conversion reach","Maximum connected fluid steps from converted terrain. Solidified Decadence cannot seed new fluid jobs.",2,1,3,1),
  numberSetting("decadence.solidified_damage","Decadence","Solidified Decadence damage","Damage to living entities standing on Solidified Decadence.",2,0,20,1),
  numberSetting("decadence.solidified_damage_interval","Decadence","Solidified damage interval","Minimum ticks between contact damage to the same entity.",20,5,200,5),
  numberSetting("decadence.solidified_impact_interval","Decadence","Solidified step particles","Minimum ticks between walking effects for the same entity.",10,5,100,5),
  numberSetting("decadence.solidified_aura_interval","Decadence","Solidified aura interval","Ticks between nearby surface aura samples.",80,20,400,20),
  numberSetting("decadence.particle_limit","Decadence","Corruption particle limit","Maximum transformation, contact and aura emitters per tick near players.",4,1,12,1),
  booleanSetting("decadence.custom_structures","Decadence","Custom structures","Allow enabled rules in the Decadence structure registry."),
  booleanSetting("decadence.block_tendrils","Decadence","Block tendrils","Allow mature corruption to grow defensive tendrils that remain until colony collapse."),
  numberSetting("decadence.tendril_max_active","Decadence","Active tendril limit","Maximum simultaneous block tendrils across all colonies.",2,1,3,1),
  numberSetting("decadence.tendril_max_per_colony","Decadence","Tendrils per colony","Each colony can maintain one active block tendril.",1,1,1,1),
  numberSetting("decadence.tendril_cooldown_ticks","Decadence","Tendril recovery time","Ticks before a colony can grow another defensive tendril.",400,80,2400,20),
  numberSetting("decadence.tendril_min_strength","Decadence","Tendril maturity","Minimum mature corruption strength required to defend its territory.",2,1,8,.25),
  numberSetting("decadence.tendril_min_energy","Decadence","Tendril energy threshold","Minimum colony energy required to begin a tendril attack.",100,0,8000,20),
  numberSetting("decadence.tendril_energy_cost","Decadence","Tendril energy cost","Colony energy spent when a defensive tendril begins growing.",40,0,400,10),
  numberSetting("decadence.tendril_range","Decadence","Tendril detection range","Distance at which mature corruption can choose a nearby player.",8,2,16,1),
  numberSetting("decadence.tendril_damage","Decadence","Tendril strike damage","Damage dealt by a successful block tendril strike.",6,0,20,1),
  booleanSetting("wither_sickness_enabled","Sickness","Wither Sickness","Enable persistent exposure, symptoms and delayed mob sickness."),
  numberSetting("sickness_corruption_exposure","Sickness","Corruption exposure","Scales sickness exposure from direct contact and nearby corruption.",1,0,4,.25),
  numberSetting("sickness_storm_exposure","Sickness","Storm exposure","Scales sickness exposure from nearby Storm bodies.",1,0,4,.25),
  numberSetting("sickness_dose_decay","Sickness","Exposure recovery","Scales exposure decay away from infection and Storm influence.",1,0,4,.25),
  numberSetting("sickness_severity","Sickness","Sickness severity","Scales the progression of existing Wither Sickness.",1,.25,4,.25),
  numberSetting("sickness.stage_duration","Sickness","Sickness stage duration","Ticks between disease stages. Existing effective-health pressure is preserved.",48000,1200,120000,1200),
  numberSetting("sickness.episode_min_ticks","Sickness","Minimum sickness episode interval","Minimum inventory disruption cooldown in ticks.",120,40,12000,20,false),
  numberSetting("sickness.episode_max_ticks","Sickness","Maximum sickness episode interval","Maximum randomized interval. Must not be below the minimum.",2400,40,12000,20,false),
  booleanSetting("sickness.camera_shake","Sickness","Sickness camera shake","Allow brief camera shake during inventory disruption episodes.",true,false),
  booleanSetting("sickness.micro_colonies","Sickness","Player-shed spore colonies","Allow sickness episodes to seed small colonies that infect eligible mobs, never players.",true,false),
  numberSetting("sickness.micro_radius","Sickness","Micro-colony growth radius","Maximum distance from a player-shed seed in blocks.",6,2,8,1,false),
  numberSetting("sickness.micro_max_cells","Sickness","Micro-colony area limit","Maximum owned vein and terrain cells per small colony.",32,8,64,1,false),
  numberSetting("sickness.micro_max_colonies","Sickness","Micro-colony count limit","Maximum persistent player-shed colonies.",16,1,16,1,false),
  numberSetting("sickness.micro_growth_ticks","Sickness","Micro-colony growth interval","Ticks between slow growth steps under a global one-write limit.",200,100,2400,20,false),
  numberSetting("sickness.spore_exposure_ticks","Sickness","Mob spore exposure duration","Meaningful exposure ticks needed to transform an eligible mob.",3600,1200,24000,20,false),
  booleanSetting("procedural.milestones.enabled","Environment","Procedural milestones","Enable absolute growth milestones and bounded local events."),
  numberSetting("procedural.milestones.sickening_wind.threshold","Environment","Sickening Wind growth","Absolute growth points required for contaminated wind.",1000,0,100000,100),
  numberSetting("procedural.milestones.gravity_scars.threshold","Environment","Gravity Scars growth","Absolute growth points required for gravitational dust.",2500,0,100000,100),
  numberSetting("procedural.milestones.miasma.threshold","Environment","Miasma growth","Absolute growth points required for local miasma clouds.",5000,0,100000,100),
  numberSetting("procedural.milestones.acid_rain.threshold","Environment","Acid Rain growth","Absolute growth points required for local acid rain.",10000,0,100000,100),
  numberSetting("procedural.milestones.corruption_surge.threshold","Environment","Corruption Surge growth","Absolute growth points required for temporary colony blooms.",20000,0,100000,100),
  booleanSetting("procedural.milestones.acid_rain","Environment","Acid rain","Maintain broad rain from the sky while the milestone is active."),
  booleanSetting("procedural.milestones.vortices","Environment","Miasma clouds","Show finite miasma clouds near players."),
  booleanSetting("procedural.milestones.atmosphere","Environment","Milestone atmosphere","Show bounded player-local atmospheric effects."),
  booleanSetting("procedural.atmosphere.heartbeat","Environment","Distant heartbeat","Play occasional pressure pulses and subtle tremors."),
  booleanSetting("procedural.atmosphere.shadow_front","Environment","Shadow fronts","Show sparse broad clouds between players and the Storm."),
  booleanSetting("procedural.atmosphere.predatory_silence","Environment","Predatory silence","Pause controlled ambience briefly before a pressure cue."),
  booleanSetting("storm_death_sky.enabled","Environment","Storm death shooting stars","Show the aftermath after a confirmed permanent main Storm defeat."),
  numberSetting("storm_death_sky.duration_ticks","Environment","Aftermath duration","Ticks of aftermath, counted continuously across night, day and reloads. 72000 ticks is three Minecraft days.",72000,1200,720000,1200),
  numberSetting("storm_death_sky.density","Environment","Shooting star density","Scales the bounded player-local shooting star cadence.",1,0,3,.25),
  booleanSetting("decayed:skybox_enabled","Visuals","Storm skybox","Your existing personal custom skybox preference."),
  booleanSetting("decayed:storm_fog_enabled","Visuals","Storm fog","Your existing personal Storm fog preference."),
  numberSetting("decayed:skybox_render_distance","Visuals","Skybox render distance","Your existing personal render distance in chunks.",12,8,76,1),
  booleanSetting("bowels.ambience","Bowels","Bowels ambience","Play existing internal Storm ambience inside the Bowels."),
  booleanSetting("bowels.tremors","Bowels","Bowels tremors","Enable bounded organic tremors and subtle camera shake."),
  booleanSetting("bowels.sickness","Bowels","Bowels sickness","Apply the existing sickness equivalent while inside the Storm."),
  numberSetting("bowels.intensity","Bowels","Interior intensity","Scale optional Bowels atmosphere and encounter activity under its fixed budgets.",1,.25,2,.25),
  booleanSetting("catalyst.attraction.enabled","Storm Catalyst Beacon","Attraction","Allow active Storm Catalyst Beacons to reserve eligible Storm bodies."),
  numberSetting("catalyst.attraction.reacquire_cooldown","Storm Catalyst Beacon","Reacquire cooldown","Ticks between target acquisition attempts, preserving target reservation and lock hysteresis.",100,20,1200,20),
  booleanSetting("catalyst.attraction.catalyst","Storm Catalyst Beacon","Catalyst forms","Allow Commanded Wither and Catalyst state bodies."),
  booleanSetting("catalyst.attraction.main","Storm Catalyst Beacon","Main Storm forms","Allow the normal main Wither Storm."),
  booleanSetting("catalyst.attraction.devour","Storm Catalyst Beacon","Devour forms","Allow Devour bodies."),
  booleanSetting("catalyst.attraction.severed_left","Storm Catalyst Beacon","Left Severed","Allow temporary attraction without changing parent ownership."),
  booleanSetting("catalyst.attraction.severed_right","Storm Catalyst Beacon","Right Severed","Allow temporary attraction without changing parent ownership."),
  numberSetting("ticking.main_interval","Advanced / Performance","Main Storm tick interval","Ticks between existing main Storm updates. Higher values affect responsiveness.",3,1,20,1,false),
  numberSetting("ticking.commanded_interval","Advanced / Performance","Commanded tick interval","Ticks between existing Commanded Wither updates.",2,1,20,1,false),
  booleanSetting("runtime.debug.enabled","Advanced / Performance","Runtime debug logging","Enable existing diagnostics. Native profiling is still required for aggregate performance evidence.",false,false)
] as const;

export type ConfigSetting=typeof CONFIG_SCHEMA[number];
export type ConfigKey=ConfigSetting["key"];
export type ConfigSettingValue<K extends ConfigKey>=Extract<ConfigSetting,{key:K}>["type"] extends "boolean"?boolean:number;
export type ConfigValues={[K in ConfigKey]:ConfigSettingValue<K>};
export const configSetting=(key:string):ConfigSetting|undefined=>CONFIG_SCHEMA.find(setting=>setting.key===key);
export const validateConfigValue=(setting:ConfigSetting,value:unknown):boolean=>setting.type==="boolean"?typeof value==="boolean":typeof value==="number"&&Number.isFinite(value)&&value>=setting.min&&value<=setting.max&&Math.abs((value-setting.min)/setting.step-Math.round((value-setting.min)/setting.step))<.000001;
export const validateConfigRelations=(read:(key:ConfigKey)=>unknown)=>["devour","severed"].every(form=>Number(read(`tentacles.proximity.${form}_deactivation_radius` as ConfigKey))>Number(read(`tentacles.proximity.${form}_activation_radius` as ConfigKey)))&&Number(read("sickness.episode_max_ticks"))>=Number(read("sickness.episode_min_ticks"));
export type PresetName="Balanced"|"Cinematic"|"Performance"|"Apocalypse";
const balanced=Object.fromEntries(CONFIG_SCHEMA.filter(setting=>setting.preset).map(setting=>[setting.key,setting.default])) as Partial<ConfigValues>;
export const CONFIG_PRESETS:Readonly<Record<PresetName,Readonly<Partial<ConfigValues>>>>={
  Balanced:balanced,
  Cinematic:{...balanced,"stormBehavior.movement_multiplier":1.25,"stormBehavior.stormAI.decision_interval":40,"tentacles.attack_frequency":1.25,"tentacles.giant.side_attack_frequency":1.25,"beam.cluster_generation_multiplier":1.5,"clusters.generation_multiplier":1.25,"storm_death_sky.density":2,"bowels.intensity":1.5,"decayed:skybox_render_distance":24},
  Performance:{...balanced,"beam.lighting.enabled":false,"beam.cluster_generation_multiplier":.5,"clusters.generation_multiplier":.5,"clusters.max_active":128,"decadence.spread_multiplier":.5,"storm_death_sky.density":.5,"bowels.intensity":.5,"decayed:skybox_render_distance":8},
  Apocalypse:{...balanced,"ticking.passive_evolution_interval":720,"evolution.growth_multiplier":2,"stormBehavior.movement_multiplier":1.5,"stormBehavior.stormAI.stop_distance":8,"stormBehavior.stormAI.decision_interval":20,"tentacles.attack_frequency":2,"tentacles.giant.side_attack_frequency":1.5,"beam.cluster_generation_multiplier":2,"clusters.generation_multiplier":2,"clusters.max_active":384,"tentacles.explosions.max_per_attack":20,"procedural.destruction.max_scale":4,"procedural.destruction.threshold":80,"decadence.spread_multiplier":2,"bowels.intensity":2,"storm_death_sky.density":2}
};
export const matchingConfigPreset=(read:(setting:ConfigSetting)=>unknown):PresetName|"Custom"=>{
  if(CONFIG_SCHEMA.some(setting=>!setting.preset&&read(setting)!==setting.default))return "Custom";
  for(const name of Object.keys(CONFIG_PRESETS) as PresetName[])if(Object.entries(CONFIG_PRESETS[name]).every(([key,value])=>read(configSetting(key)!)===value))return name;
  return "Custom";
};
