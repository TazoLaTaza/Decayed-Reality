import { system, CustomCommandParamType } from "@minecraft/server";
import { ANY, NS } from "./common.js";
import { fail, ok, reply, sourcePlayer } from "../systems/commandHelpers.js";
import stormCommands from "./stormCommands.js";
import stormAICommands from "./stormAICommands.js";
import stormHuntCommands from "./stormHuntCommands.js";
import clusterCommands from "./clusterCommands.js";
import musicCommands from "./musicCommands.js";
import debugCommands from "./debugCommands.js";
import configCommands from "./configCommands.js";

const GROUPS = [
  stormCommands,
  stormAICommands,
  stormHuntCommands,
  clusterCommands,
  musicCommands,
  debugCommands,
  configCommands,
].flatMap((g) => Array.isArray(g) ? g : [g]).filter(Boolean);

const GROUP_LOOKUP = new Map();
const ENUM_VALUES = new Map();
const NORMALIZED_GROUPS = GROUPS.map(normalizeGroup).filter(Boolean);

function normalizeGroup(def) {
  const group = String(def?.group ?? def?.name ?? "").trim();
  if (!group) return null;
  const name = String(def?.command ?? group).trim();
  const description = String(def?.description ?? `${group} commands`).trim();
  const permissionLevel = def?.permissionLevel;
  const cheatsRequired = def?.cheatsRequired !== false;
  const parameters = Array.isArray(def?.parameters) ? def.parameters.filter(Boolean) : [];
  const commands = def?.commands && typeof def.commands === "object" ? def.commands : {};
  return { ...def, group, name, description, permissionLevel, cheatsRequired, parameters, commands };
}

function normalizeArgValue(value) {
  if (value && typeof value === "object") {
    if (Array.isArray(value)) return value.length === 1 ? normalizeArgValue(value[0]) : value;
    return normalizeArgValue(value.value ?? value.name ?? value.text ?? value.id ?? value.rawValue ?? value);
  }
  return value;
}

function normalizeRawArgs(rawArgs) {
  if (Array.isArray(rawArgs)) return rawArgs;
  if (typeof rawArgs === "string") return [rawArgs];
  if (rawArgs && typeof rawArgs === "object") {
    if (typeof rawArgs.length === "number" && rawArgs.length >= 0) {
      try { return Array.from(rawArgs); } catch {}
    }
    return [rawArgs];
  }
  return [];
}

function runtimeParam(param) {
  const out = {
    name: String(param?.name ?? "").trim(),
    type: param?.type,
  };
  if (param?.optional) out.optional = true;
  if (param?.type === CustomCommandParamType.Enum && typeof param?.enumName === "string" && param.enumName.trim()) {
    out.enumName = String(param.enumName).trim();
  }
  return out;
}

function runtimeParams(params) {
  return params.map(runtimeParam).filter((p) => p.name && p.type);
}

function addEnum(name, values) {
  const key = String(name ?? "").trim();
  if (!key) return;
  let set = ENUM_VALUES.get(key);
  if (!set) {
    set = new Set();
    ENUM_VALUES.set(key, set);
  }
  for (const value of values ?? []) {
    const text = String(value ?? "").trim();
    if (text) set.add(text);
  }
}

function collectEnums() {
  addEnum("decayed:command_group", NORMALIZED_GROUPS.map((g) => g.group));
  for (const group of NORMALIZED_GROUPS) {
    addEnum(`decayed:${group.group}_action`, Object.keys(group.commands));
    for (const param of group.parameters) {
      if (param.type !== CustomCommandParamType.Enum || !Array.isArray(param.values) || !param.values.length) continue;
      addEnum(param.enumName ?? param.name, param.values);
    }
  }
}

function registerEnums(registry) {
  for (const [name, values] of ENUM_VALUES) {
    try { registry.registerEnum(name, [...values]); } catch (e) { console.warn(`[Commands] enum ${name} failed: ${String(e?.message ?? e)}`); }
  }
}

function buildArgsMap(params, rawArgs) {
  const out = {};
  for (let i = 0; i < params.length; i++) {
    const key = String(params[i]?.argName ?? params[i]?.displayName ?? params[i]?.name ?? "").trim();
    if (key) out[key] = normalizeArgValue(rawArgs[i]);
  }
  return out;
}

function groupHelp(group) {
  const lines = [`§6${group.group}§r - ${group.description}`];
  for (const [actionName, action] of Object.entries(group.commands)) lines.push(`§e/${NS}:${group.name} ${actionName}§7 - ${action.description ?? "No description"}`);
  return lines;
}

function allHelpLines() {
  const lines = ["§6Decayed Reality commands"];
  for (const group of NORMALIZED_GROUPS) lines.push(`§e${group.group}§7 - ${group.description}`);
  lines.push("§7Use §e/decayed:stormhelp <group>§7 for details.");
  return lines;
}

function registerHelpCommands(registry) {
  const helpParams = [{ argName: "group", name: "decayed:command_group", type: CustomCommandParamType.Enum, enumName: "decayed:command_group", optional: true }];
  const run = (origin, args) => {
    const groupName = String(normalizeArgValue(args?.[0]) ?? "").trim();
    if (!groupName) return ok(allHelpLines().join("\n"));
    const group = GROUP_LOOKUP.get(groupName);
    if (!group) return fail(`§cUnknown command group: ${groupName}`);
    return ok(groupHelp(group).join("\n"));
  };
  try {
    registry.registerCommand({
      name: `${NS}:stormhelp`,
      description: "Decayed Reality command help",
      permissionLevel: ANY,
      cheatsRequired: false,
      mandatoryParameters: [],
      optionalParameters: runtimeParams(helpParams),
    }, (origin, rawArgs) => {
      const args = normalizeRawArgs(rawArgs);
      system.run(() => {
        try {
          const res = run(origin, args);
          if (res?.message) reply(origin, res.message);
        } catch (e) {
          reply(origin, `§cstormhelp failed: ${String(e?.message ?? e)}`);
        }
      });
      return ok("§7Running stormhelp...");
    });
  } catch (e) {
    console.warn(`[Commands] failed to register stormhelp: ${String(e?.message ?? e)}`);
  }
}

function registerGroup(registry, group) {
  const actions = Object.keys(group.commands);
  if (!actions.length) return;
  GROUP_LOOKUP.set(group.group, group);
  const actionEnum = `decayed:${group.group}_action`;
  const actionParam = { argName: "action", name: actionEnum, type: CustomCommandParamType.Enum, enumName: actionEnum };
  const mandatoryParams = [actionParam, ...group.parameters.filter((p) => !p.optional)];
  const customCommand = {
    name: `${NS}:${group.name}`,
    description: group.description,
    permissionLevel: group.permissionLevel ?? ANY,
    cheatsRequired: group.cheatsRequired !== false,
    mandatoryParameters: runtimeParams(mandatoryParams),
    optionalParameters: runtimeParams(group.parameters.filter((p) => p.optional)),
  };
  try {
    registry.registerCommand(customCommand, (origin, rawArgs) => {
      const args = normalizeRawArgs(rawArgs);
      system.run(() => {
        try {
          const actionName = String(normalizeArgValue(args[0]) ?? "").trim();
          const action = group.commands[actionName];
          if (!action) {
            reply(origin, `§cUnknown ${group.group} action: ${actionName}`);
            return;
          }
          const ctx = {
            origin,
            group,
            action: actionName,
            rawArgs: args.slice(1),
            args: buildArgsMap(group.parameters, args.slice(1)),
            source: sourcePlayer(origin) ?? origin?.sourceEntity ?? null,
            reply: (msg) => reply(origin, msg),
            ok,
            fail,
            groupName: group.group,
          };
          const res = action.run(ctx);
          if (typeof res === "string") reply(origin, res);
          else if (res?.message) reply(origin, res.message);
        } catch (e) {
          reply(origin, `§c${group.group} failed: ${String(e?.message ?? e)}`);
        }
      });
      return ok(`§7Running ${group.group}...`);
    });
  } catch (e) {
    console.warn(`[Commands] failed to register group ${group.group}: ${String(e?.message ?? e)}`);
  }
}

system.beforeEvents.startup.subscribe((ev) => {
  try {
    collectEnums();
    registerEnums(ev.customCommandRegistry);
    for (const group of NORMALIZED_GROUPS) registerGroup(ev.customCommandRegistry, group);
    registerHelpCommands(ev.customCommandRegistry);
  } catch (e) {
    console.warn(`[Commands] startup registration failed: ${String(e?.message ?? e)}`);
  }
});
