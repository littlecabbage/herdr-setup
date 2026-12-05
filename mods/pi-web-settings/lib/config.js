// Source of truth: shared/config.js. Copies in mods/*/lib/ are made by scripts/sync-shared.sh.
// @ts-check
// Pi Web settings, kept in Herdr's shared store (shared.json) under "pi-web.config":
//   { browser: "herdr-web-browser" | "chrome-app", browserBin: "",
//     machines: { local: { url, bind, autoStart }, "<hc machine name>": { ... } } }
// `local` is this computer; other keys are names from `hc machine ls`.
import { shared, setShared, run } from "herdr";

export const KEY = "pi-web.config";
export const LOCAL = "local";
export const DEFAULT_PORT = 30141;
export const SETTINGS_MOD = "pi-web-settings";

export function defaults() {
  return {
    version: 1,
    browser: "herdr-web-browser",
    browserBin: "", // empty: ~/.local/bin/herdr-web-browser
    machines: {
      [LOCAL]: { url: `http://127.0.0.1:${DEFAULT_PORT}`, bind: "", autoStart: true },
    },
  };
}

export function loadConfig() {
  const d = defaults();
  const j = /** @type {any} */ (shared(KEY));
  if (!j || typeof j !== "object") return d;
  return { ...d, ...j, machines: { ...d.machines, ...(j.machines ?? {}) } };
}

export function saveConfig(conf) {
  setShared(KEY, conf);
}

export function openSettings() {
  run("mod.open", { name: SETTINGS_MOD });
}

/** "desk-ubuntu/t1k" → "desk-ubuntu"; "t1k" (this computer) → LOCAL. */
export function machineOf(address) {
  const i = address.indexOf("/");
  return i > 0 ? address.slice(0, i) : LOCAL;
}

export function label(machine) {
  return machine === LOCAL ? "this computer" : machine;
}

/** ssh target "zihui@100.110.124.117" → "100.110.124.117". */
export function hostOfTarget(target) {
  return String(target ?? "").replace(/^.*@/, "").replace(/:\d+$/, "");
}

export function isLoopback(host) {
  return /^(127\.|localhost$|::1$)/.test(host);
}

/** "100.1.2.3:30141", "http://host" … → { base, host, port }; the port defaults to Pi Web's. */
export function parseUrl(url) {
  let s = String(url ?? "").trim().replace(/\/+$/, "");
  if (!s) return null;
  if (!/^https?:\/\//.test(s)) s = `http://${s}`;
  const m = /^(https?):\/\/(\[[0-9a-fA-F:]+\]|[^/:?#\s]+)(?::(\d{1,5}))?$/.exec(s);
  if (!m) return null;
  const port = m[3] ? Number(m[3]) : DEFAULT_PORT;
  if (port < 1 || port > 65535) return null;
  return { base: `${m[1]}://${m[2]}:${port}`, host: m[2].replace(/^\[|\]$/g, ""), port };
}
