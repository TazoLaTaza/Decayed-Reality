// @ts-nocheck Legacy Bedrock module: migrated to TypeScript; typing follows in focused passes.
import { CommandPermissionLevel, CustomCommandParamType } from "@minecraft/server";

export const NS = "decayed";
export const ANY = CommandPermissionLevel.Any;
export const ADMIN = CommandPermissionLevel.Admin;
export const DIRECTOR = CommandPermissionLevel.GameDirectors;

export const enumParam = (name, enumName, values = [], optional = false) => ({ argName: name, name: enumName ?? name, type: CustomCommandParamType.Enum, enumName: enumName ?? name, values, optional });
export const intParam = (name, optional = false) => ({ name, type: CustomCommandParamType.Integer, optional });
export const floatParam = (name, optional = false) => ({ name, type: CustomCommandParamType.Float, optional });
export const boolParam = (name, optional = false) => ({ name, type: CustomCommandParamType.Boolean, optional });
export const stringParam = (name, optional = false) => ({ name, type: CustomCommandParamType.String, optional });
export const playerParam = (name, optional = false) => ({ name, type: CustomCommandParamType.PlayerSelector, optional });
export const entityParam = (name, optional = false) => ({ name, type: CustomCommandParamType.EntitySelector, optional });
export const locParam = (name, optional = false) => ({ name, type: CustomCommandParamType.Location, optional });

export function commandGroup(spec) {
  return spec;
}
