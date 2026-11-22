import { CommandPermissionLevel, CustomCommandParamType } from "@minecraft/server";
import type { CustomCommandOrigin, CustomCommandResult, Entity } from "@minecraft/server";

export const NS = "decayed";
export const ANY = CommandPermissionLevel.Any;
export const ADMIN = CommandPermissionLevel.Admin;
export const DIRECTOR = CommandPermissionLevel.GameDirectors;

export interface CommandParameterSpec {
  name: string;
  argName?: string;
  type: CustomCommandParamType;
  enumName?: string;
  values?: readonly string[];
  optional?: boolean;
  numeric?: "int" | "float";
}
export interface CommandContext {
  origin: CustomCommandOrigin;
  args: Record<string, unknown>;
  rawArgs: unknown[];
  source: Entity | null;
  action: string;
  groupName: string;
  reply: (message: string) => void;
  ok: (message?: string) => CustomCommandResult;
  fail: (message?: string) => CustomCommandResult;
  group: CommandGroupSpec;
}
export interface CommandAction {
  description?: string;
  run: (context: CommandContext) => CustomCommandResult | string | void;
}
export interface CommandGroupSpec {
  group: string;
  name?: string;
  command?: string;
  description: string;
  permissionLevel?: CommandPermissionLevel;
  cheatsRequired?: boolean;
  defaultAction?: string;
  parameters: CommandParameterSpec[];
  commands: Record<string, CommandAction>;
}

export const enumParam = (
  name: string,
  enumName: string,
  values: readonly string[] = [],
  optional = false,
): CommandParameterSpec => ({
  argName: name,
  name: enumName ?? name,
  type: CustomCommandParamType.Enum,
  enumName: enumName ?? name,
  values,
  optional,
});
export const intParam = (name: string, optional = false): CommandParameterSpec => ({
  name,
  type: CustomCommandParamType.Integer,
  optional,
});
export const floatParam = (name: string, optional = false): CommandParameterSpec => ({
  name,
  type: CustomCommandParamType.Float,
  optional,
});
export const boolParam = (name: string, optional = false): CommandParameterSpec => ({
  name,
  type: CustomCommandParamType.Boolean,
  optional,
});
export const stringParam = (name: string, optional = false): CommandParameterSpec => ({
  name,
  type: CustomCommandParamType.String,
  optional,
});
export const playerParam = (name: string, optional = false): CommandParameterSpec => ({
  name,
  type: CustomCommandParamType.PlayerSelector,
  optional,
});
export const entityParam = (name: string, optional = false): CommandParameterSpec => ({
  name,
  type: CustomCommandParamType.EntitySelector,
  optional,
});
export const locParam = (name: string, optional = false): CommandParameterSpec => ({
  name,
  type: CustomCommandParamType.Location,
  optional,
});

export const commandGroup = <T extends CommandGroupSpec>(spec: T): T => spec;
