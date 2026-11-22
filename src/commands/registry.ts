// @ts-nocheck Legacy Bedrock module: migrated to TypeScript; typing follows in focused passes.
import { profileCallback } from "../core/RuntimePerformance.js";
import { scheduleNextTick as deferNextTick, scheduleTimeout as deferTimeout } from "../core/Scheduler.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { system, CustomCommandParamType } from "@minecraft/server";
import { ANY, NS } from "./common.js";
import { nativeVariants } from "./nativeSchemas.js";
import { fail, ok, reply, sourcePlayer } from "../systems/commandHelpers.js";
import corruptionCommands from "./corruptionCommands.js";
import stormCommands from "./stormCommands.js";
import stormAICommands from "./stormAICommands.js";
import stormHuntCommands from "./stormHuntCommands.js";
import clusterCommands from "./clusterCommands.js";
import musicCommands from "./musicCommands.js";
import debugCommands from "./debugCommands.js";
import configCommands from "./configCommands.js";
import decadenceCommands from "./decadenceCommands.js";
import "./decadenceDiagnostics.js";

const GROUPS = [
  corruptionCommands,
  stormCommands,
  stormAICommands,
  stormHuntCommands,
  clusterCommands,
  musicCommands,
  debugCommands,
  configCommands,
  decadenceCommands,
]
  .flatMap((g) => (Array.isArray(g) ? g : [g]))
  .filter(Boolean);

const GROUP_LOOKUP = new Map();
const ENUM_VALUES = new Map();
const NORMALIZED_GROUPS = GROUPS.flatMap((def) => {
  const group = normalizeGroup(def);
  if (!group) return [];
  const actions = Object.keys(group.commands),
    variants = actions.length === 1 ? [] : nativeVariants(group);
  return [
    {
      ...group,
      ...(actions.length === 1 ? { fixedAction: actions[0] } : {}),
      parameters:
        actions.length > 1
          ? group.parameters.map((p) =>
              p.type === CustomCommandParamType.Enum
                ? { ...p, name: p.argName ?? p.name, type: CustomCommandParamType.String }
                : p,
            )
          : group.parameters,
    },
    ...variants.map((v) => ({
      ...group,
      name: group.name + "_" + v.suffix,
      group: group.group + "_" + v.suffix,
      defaultAction: "",
      nativeParent: group.group,
      fixedAction: v.action,
      parameters: v.parameters,
      commands: { [v.action]: group.commands[v.action] },
    })),
  ];
});
const TRACE_COMMAND_ARGS = false;
const names = new Set<string>();
for (const group of NORMALIZED_GROUPS) {
  if (names.has(group.name)) throw new Error("Duplicate custom command: " + group.name);
  names.add(group.name);
}
let registered = false;

function normalizeGroup(def) {
  const group = String(def?.group ?? def?.name ?? "").trim();
  if (!group) return null;
  const name = String(def?.command ?? group).trim();
  const description = String(def?.description ?? `${group} commands`).trim();
  const defaultAction = typeof def?.defaultAction === "string" ? def.defaultAction.trim() : "";
  const permissionLevel = def?.permissionLevel;
  const cheatsRequired = def?.cheatsRequired !== false;
  const parameters = Array.isArray(def?.parameters) ? def.parameters.filter(Boolean) : [];
  const commands = def?.commands && typeof def.commands === "object" ? def.commands : {};
  return {
    ...def,
    group,
    name,
    description,
    defaultAction,
    permissionLevel,
    cheatsRequired,
    parameters,
    commands,
  };
}

function normalizeArgValue(value) {
  if (value && typeof value === "object") {
    if (Array.isArray(value)) return value.length === 1 ? normalizeArgValue(value[0]) : value;
    const next = value.value ?? value.name ?? value.text ?? value.id ?? value.rawValue;
    return next === undefined || next === value ? value : normalizeArgValue(next);
  }
  return value;
}

function normalizeNumericArgValue(value) {
  const v = normalizeArgValue(value);
  if (typeof v === "number") return Number.isFinite(v) ? v : undefined;
  if (typeof v === "string") {
    const n = Number(v.trim());
    return Number.isFinite(n) ? n : undefined;
  }
  if (v && typeof v === "object") {
    for (const key of ["value", "amount", "count", "number", "num", "rawValue"]) {
      const n = normalizeNumericArgValue(v[key]);
      if (n !== undefined) return n;
    }
    if (Array.isArray(v) && v.length === 1) return normalizeNumericArgValue(v[0]);
  }
  return undefined;
}

function unwrapRawArgs(rawArgs) {
  return Array.isArray(rawArgs) && rawArgs.length === 1 && Array.isArray(rawArgs[0]) ? rawArgs[0] : rawArgs;
}

function normalizeRawArgs(rawArgs) {
  if (Array.isArray(rawArgs)) return unwrapRawArgs(rawArgs);
  if (typeof rawArgs === "string") return [rawArgs];
  if (rawArgs && typeof rawArgs === "object") {
    for (const key of ["args", "values", "parameters", "rawArgs"]) {
      const nested = rawArgs[key];
      if (Array.isArray(nested)) return unwrapRawArgs(nested);
    }
    if (typeof rawArgs.length === "number" && rawArgs.length >= 0) {
      try {
        return unwrapRawArgs(Array.from(rawArgs));
      } catch (error) {
        reportCaughtError(
          "commands/registry",
          "return unwrapRawArgs(Array.from(rawArgs)); at source line 78",
          error,
        );
      }
    }
    return [rawArgs];
  }
  return [];
}

function runtimeParam(param) {
  return { name: String(param?.name ?? "").trim(), type: param?.type };
}

function runtimeParams(params) {
  return params.map(runtimeParam).filter((p) => p.name && p.type);
}

function addEnum(name, values) {
  const key = String(name ?? "").trim();
  if (!key) return;
  let set = ENUM_VALUES.get(key);
  if (
    set &&
    JSON.stringify([...set].sort()) !== JSON.stringify([...new Set((values ?? []).map(String))].sort())
  )
    throw new Error("Conflicting command enum: " + key);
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
  addEnum(
    "decayed:command_group",
    NORMALIZED_GROUPS.filter((g) => !g.nativeParent).map((g) => g.group),
  );
  for (const group of NORMALIZED_GROUPS) {
    if (!group.fixedAction) addEnum(`decayed:${group.group}_action`, Object.keys(group.commands));
    for (const param of group.parameters) {
      if (param.type !== CustomCommandParamType.Enum || !Array.isArray(param.values) || !param.values.length)
        continue;
      addEnum(param.enumName ?? param.name, param.values);
    }
  }
}

function registerEnums(registry) {
  for (const [name, values] of ENUM_VALUES) {
    try {
      registry.registerEnum(name, [...values]);
    } catch (error) {
      reportCaughtError("commands/registry", `register enum ${name}`, error, { level: "error" });
    }
  }
}

function buildArgsMap(params, rawArgs) {
  const values = normalizeRawArgs(rawArgs);
  const named = rawArgs && typeof rawArgs === "object" && !Array.isArray(rawArgs) ? rawArgs : null;
  const out = {};
  for (let i = 0; i < params.length; i++) {
    const param = params[i];
    const key = String(param?.argName ?? param?.displayName ?? param?.name ?? "").trim();
    if (!key) continue;
    let value = values[i];
    if (value === undefined && named) {
      const alt = String(param?.name ?? "").trim();
      value = named[key] ?? (alt && alt !== key ? named[alt] : undefined);
    }
    if (
      param?.numeric ||
      param?.type === CustomCommandParamType.Float ||
      param?.type === CustomCommandParamType.Integer
    ) {
      const n = normalizeNumericArgValue(value);
      if (n !== undefined) value = n;
      if (
        (param?.numeric === "int" || param?.type === CustomCommandParamType.Integer) &&
        typeof value === "number"
      )
        value = Math.trunc(value);
    }
    out[key] = [
      CustomCommandParamType.EntitySelector,
      CustomCommandParamType.PlayerSelector,
      CustomCommandParamType.Location,
    ].includes(param.type)
      ? value
      : normalizeArgValue(value);
  }
  return out;
}

function summarizeCommandValue(value, depth = 0) {
  if (value == null) return value;
  const type = Array.isArray(value) ? "array" : typeof value;
  if (type !== "object" && type !== "array") return { type, value };
  if (depth > 1) return { type };
  if (Array.isArray(value))
    return {
      type,
      length: value.length,
      values: value.slice(0, 4).map((v) => summarizeCommandValue(v, depth + 1)),
    };
  const out = { type: value?.constructor?.name ?? "object" };
  for (const key of Object.keys(value).slice(0, 6)) out[key] = summarizeCommandValue(value[key], depth + 1);
  return out;
}

function traceCommandArgs(group, actionName, rawArgs, args, ctxArgs) {
  if (!TRACE_COMMAND_ARGS) return;
  const numericKeys = group.parameters
    .filter(
      (p) =>
        p.numeric || p.type === CustomCommandParamType.Float || p.type === CustomCommandParamType.Integer,
    )
    .map((p) => String(p?.argName ?? p?.displayName ?? p?.name ?? "").trim())
    .filter(Boolean);
  if (!numericKeys.length) return;
  try {
    const paramTypes = group.parameters
      .map(
        (p) =>
          `${String(p?.argName ?? p?.displayName ?? p?.name ?? "").trim()}:${String(p?.type ?? "").trim()}`,
      )
      .filter((s) => s && !s.startsWith(":"))
      .join(",");
    const numericPayload = Object.fromEntries(numericKeys.map((key) => [key, ctxArgs?.[key]]));
    console.warn(
      `[Commands] ${group.group}.${actionName || "unknown"} params=[${paramTypes}] numeric=${JSON.stringify(summarizeCommandValue(numericPayload))} raw=${JSON.stringify(summarizeCommandValue(rawArgs))} args=${JSON.stringify(summarizeCommandValue(args))} mapped=${JSON.stringify(summarizeCommandValue(ctxArgs))}`,
    );
  } catch (e) {
    console.warn(
      `[Commands] ${group.group}.${actionName || "unknown"} trace failed: ${String(e?.message ?? e)}`,
    );
  }
}

function groupHelp(group) {
  const lines = [`\u00A76${group.group}\u00A7r - ${group.description}`];
  if (!group.fixedAction && group.parameters.length)
    lines.push(
      "\u00A77Arguments after the action: " +
        group.parameters.map((p) => (p.optional ? "[" + p.name + "]" : "<" + p.name + ">")).join(" "),
    );
  for (const [actionName, action] of Object.entries(group.commands))
    lines.push(
      `\u00A7e/${NS}:${group.name} ${group.fixedAction ? group.parameters.map((p) => (p.optional ? "[" + p.name + "]" : "<" + p.name + ">")).join(" ") : actionName}\u00A77 - ${action.description ?? "No description"}`,
    );
  for (const variant of nativeVariants(group))
    lines.push(
      `\u00A7e/${NS}:${group.name}_${variant.suffix} ${variant.parameters.map((p) => (p.optional ? "[" + (p.argName ?? p.name) + "]" : "<" + (p.argName ?? p.name) + ">")).join(" ")}\u00A77 - typed ${variant.action}`,
    );
  return lines;
}

function allHelpLines() {
  const lines = ["\u00A76Decayed Reality commands"];
  for (const group of NORMALIZED_GROUPS.filter((g) => !g.nativeParent))
    lines.push(`\u00A7e${group.group}\u00A77 - ${group.description}`);
  lines.push("\u00A77Use \u00A7e/decayed:stormhelp <group>\u00A77 for details.");
  return lines;
}

function registerHelpCommands(registry) {
  const helpParams = [
    {
      argName: "group",
      name: "decayed:command_group",
      type: CustomCommandParamType.Enum,
      enumName: "decayed:command_group",
      optional: true,
    },
  ];
  const run = (origin, args) => {
    const groupName = String(normalizeArgValue(args?.[0]) ?? "").trim();
    if (!groupName) return ok(allHelpLines().join("\n"));
    const group = GROUP_LOOKUP.get(groupName);
    if (!group) return fail(`\u00A7cUnknown command group: ${groupName}`);
    return ok(groupHelp(group).join("\n"));
  };
  try {
    registry.registerCommand(
      {
        name: `${NS}:stormhelp`,
        description: "Decayed Reality command help",
        permissionLevel: ANY,
        cheatsRequired: false,
        mandatoryParameters: [],
        optionalParameters: runtimeParams(helpParams),
      },
      profileCallback("commands/registry/registerCommand", (origin, ...rawArgs) => {
        const args = normalizeRawArgs(rawArgs);
        deferNextTick("commands/registry", "gameplay", () => {
          try {
            const res = run(origin, args);
            if (res?.message) reply(origin, res.message);
          } catch (e) {
            reportCaughtError(
              "commands/registry",
              "const res = run(origin, args); if (res?.message) reply(origin, res.message); at source line 216",
              e,
            );
            reply(origin, `\u00A7cstormhelp failed: ${String(e?.message ?? e)}`);
          }
        });
        return ok();
      }),
    );
  } catch (e) {
    console.warn(`[Commands] failed to register stormhelp: ${String(e?.message ?? e)}`);
  }
}

function registerGroup(registry, group) {
  const actions = Object.keys(group.commands);
  if (!actions.length) return;
  if (!group.nativeParent) GROUP_LOOKUP.set(group.group, group);
  const actionEnum = `decayed:${group.group}_action`;
  const hasDefaultAction = typeof group.defaultAction === "string" && group.defaultAction.trim();
  const fixed = !!group.fixedAction;
  const actionParam = {
    argName: "action",
    name: actionEnum,
    type: CustomCommandParamType.Enum,
    enumName: actionEnum,
    optional: !!hasDefaultAction,
  };
  const mandatoryParams = fixed
    ? group.parameters.filter((p) => !p.optional)
    : hasDefaultAction
      ? group.parameters.filter((p) => !p.optional)
      : [actionParam, ...group.parameters.filter((p) => !p.optional)];
  const optionalParams = fixed
    ? group.parameters.filter((p) => p.optional)
    : hasDefaultAction
      ? [actionParam, ...group.parameters.filter((p) => p.optional)]
      : group.parameters.filter((p) => p.optional);
  const customCommand = {
    name: `${NS}:${group.name}`,
    description: group.description,
    permissionLevel: group.permissionLevel ?? ANY,
    cheatsRequired: group.cheatsRequired !== false,
    mandatoryParameters: runtimeParams(mandatoryParams),
    optionalParameters: runtimeParams(optionalParams),
  };
  try {
    registry.registerCommand(
      customCommand,
      profileCallback("commands/registry/registerCommand", (origin, ...rawArgs) => {
        const args = normalizeRawArgs(rawArgs);
        deferNextTick("commands/registry", "gameplay", () => {
          try {
            const actionName =
              group.fixedAction || String(normalizeArgValue(args[0]) ?? "").trim() || hasDefaultAction || "";
            const action = group.commands[actionName];
            if (!action) {
              reply(origin, `\u00A7cUnknown ${group.group} action: ${actionName}`);
              return;
            }
            const values = fixed ? args : args.slice(1),
              ctxArgs = buildArgsMap(group.parameters, values);
            const ctx = {
              origin,
              group,
              action: actionName,
              rawArgs: values,
              args: ctxArgs,
              source: sourcePlayer(origin) ?? origin?.sourceEntity ?? null,
              reply: (msg) => reply(origin, msg),
              ok,
              fail,
              groupName: group.group,
            };
            traceCommandArgs(group, actionName, rawArgs, args, ctxArgs);
            const res = action.run(ctx);
            if (typeof res === "string") reply(origin, res);
            else if (res?.message) reply(origin, res.message);
          } catch (e) {
            reportCaughtError(
              "commands/registry",
              'const actionName = String(normalizeArgValue(args[0]) ?? "").trim() || hasDefaultAction || ""; const action = group.commands[actionName]; if  at source line 272',
              e,
            );
            reply(origin, `\u00A7c${group.group} failed: ${String(e?.message ?? e)}`);
          }
        });
        return ok();
      }),
    );
  } catch (e) {
    console.warn(`[Commands] failed to register group ${group.group}: ${String(e?.message ?? e)}`);
  }
}

system.beforeEvents.startup.subscribe(
  profileCallback("commands/registry/event:StartupBeforeEventSignal", (ev) => {
    if (registered) return;
    registered = true;
    try {
      collectEnums();
      registerEnums(ev.customCommandRegistry);
      for (const group of NORMALIZED_GROUPS) registerGroup(ev.customCommandRegistry, group);
      registerHelpCommands(ev.customCommandRegistry);
    } catch (e) {
      console.warn(`[Commands] startup registration failed: ${String(e?.message ?? e)}`);
    }
  }),
);
