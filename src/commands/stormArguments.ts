export type StormForm = "catalyst" | "destroyer" | "devour";
export const token = (value: unknown): string =>
  typeof value === "string" || typeof value === "number" ? String(value).trim().toLowerCase() : "";
export const phaseToken = (form: StormForm, value: unknown): string => {
  const tenth = typeof value === "number" ? Math.round(value * 10) / 10 : NaN;
  const raw = (
      typeof value === "number" && (value === tenth || value === Math.fround(tenth))
        ? tenth.toFixed(1)
        : token(value)
    )
      .replace(/^phase/, "")
      .replace(/_/g, "."),
    n = Number(raw);
  if (form === "catalyst" && /^1\.0_covered[1-4]$/.test(token(value))) return token(value);
  if (!/^\d+(\.\d)?$/.test(raw) || !Number.isFinite(n))
    throw new Error("Phase requires an exact supported number.");
  if (form === "catalyst" && n >= 0 && n <= 4) return n === 0 ? "0" : n.toFixed(1);
  if (form === "destroyer" && ((n >= 4 && n <= 4.5) || (n >= 5 && n <= 5.5))) return String(n);
  if (form === "devour" && Number.isInteger(n) && n >= 1 && n <= 7) return String(n);
  throw new Error("Unsupported " + form + " phase.");
};
export const boundedNumber = (value: unknown, min: number, max: number, integer = false): number => {
  const raw = token(value);
  if (!/^-?\d+(\.\d+)?$/.test(raw)) throw new Error("A numeric value is required.");
  const n = Number(raw);
  if (!Number.isFinite(n) || n < min || n > max || (integer && !Number.isInteger(n)))
    throw new Error(
      "Value must be " + (integer ? "an integer " : "") + "between " + min + " and " + max + ".",
    );
  return n;
};
export const phaseRequest = (
  action: string,
  operation: unknown,
  value: unknown,
): { form?: StormForm; stage?: string; operation: "get" | "evolve" | "set" } => {
  let op = token(operation),
    raw = value,
    form: StormForm | undefined;
  if (action === "setcatalystphase" || action === "setdestroyerphase" || action === "setdevourphase") {
    form = action === "setcatalystphase" ? "catalyst" : action === "setdevourphase" ? "devour" : "destroyer";
    raw = operation;
    op = "set";
  } else if (action === "devour") {
    form = "devour";
    if (op === "start") {
      raw = "1";
      op = "set";
    } else if (op === "end") {
      form = "destroyer";
      raw = "5.5";
      op = "set";
    }
  }
  if (op === "setcatalyst" || op === "setdestroyer" || op === "setdevour") {
    form = op.slice(3) as StormForm;
    op = "set";
  }
  if (!op || op === "get") {
    if (token(value) && token(value) !== "_") throw new Error("Get does not accept a phase value.");
    return { operation: "get", form };
  }
  if (op === "evolve") {
    if (token(value) && token(value) !== "_") throw new Error("Evolve does not accept a phase value.");
    return { operation: "evolve", form };
  }
  if (op !== "set") throw new Error("Use get, evolve, set, setcatalyst, setdestroyer, or setdevour.");
  if (!form) form = Number(token(raw).replace(/^phase/, "")) < 4 ? "catalyst" : "destroyer";
  return { operation: "set", form, stage: phaseToken(form, raw) };
};
