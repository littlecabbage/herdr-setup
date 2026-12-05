// @ts-check
// Makes sure a machine's Pi Web answers, starting it in a background hc terminal if asked to.
// exec + nohup isn't used: processes exec starts get cleaned up; hc terminals stay alive.
import { exec, hc, home } from "herdr";
import { LOCAL, isLoopback, label } from "./config.js";

/** The hc terminal running Pi Web on each machine: `hc read pi-web`, `hc read desk-ubuntu/pi-web`. */
const NAME = "pi-web";

export function serverAddress(machine) {
  return machine === LOCAL ? NAME : `${machine}/${NAME}`;
}

/** Polled from this computer, where the browser is. Any HTTP answer counts (a 401 too).
 *  seconds 0: one try. Mods have no setTimeout, so the waiting is in the shell. */
export async function reachable(base, seconds) {
  const script = 'end=$(( $(date +%s) + $2 )); while :; do curl -s -o /dev/null -m 2 "$1" && exit 0; [ "$(date +%s)" -ge "$end" ] && exit 1; sleep 0.5; done';
  const r = await exec("/bin/sh", ["-c", script, "sh", base, String(seconds)], { timeout: (seconds + 10) * 1000 })
    .catch(() => ({ code: 1 }));
  return r.code === 0;
}

/** "live" / "finished" / null (no such terminal) / "unknown". */
async function serverState(addr) {
  const r = await hc(["get", addr, "--json"]).catch(() => null);
  if (!r || r.code === 3) return null; // 3 = not_found
  if (r.code === 11) return "finished";
  try {
    const j = JSON.parse(r.stdout);
    return j.state ?? j.terminal?.state ?? "unknown";
  } catch (_e) {
    return "unknown";
  }
}

/**
 * @param {string} machine
 * @param {{ bind?: string, autoStart?: boolean }} m  the machine's settings
 * @param {{ base: string, host: string, port: number }} u  its parsed url
 * @param {(msg: string) => void} report
 * @returns {Promise<{ ok: true } | { ok: false, error: string }>}
 */
export async function ensureServer(machine, m, u, report) {
  if (await reachable(u.base, 0)) return { ok: true };
  const where = label(machine);
  if (!m.autoStart) return { ok: false, error: `${u.base} doesn't answer, and auto-start is off for ${where}.` };

  const addr = serverAddress(machine);
  const on = machine === LOCAL ? null : machine;
  const state = await serverState(addr);
  if (state !== "live") {
    if (state === "finished") await hc(["rm", addr]).catch(() => null);
    // That machine's PATH and pi-web: hc terminals may lack Homebrew / npm prefixes, and pi-web finds node on PATH.
    // Other machines get a login shell, as their exec environment can be thin.
    const env = await exec("/bin/sh", [on ? "-lc" : "-c", 'printf "%s\\n" "$PATH"; command -v pi-web || true'], { on, timeout: 15000 })
      .catch(() => null);
    const [path = "", bin = ""] = (env?.stdout ?? "").split("\n").map((s) => s.trim());
    if (!bin) return { ok: false, error: `pi-web isn't installed on ${where}: npm install -g @agegr/pi-web` };

    const bind = (m.bind || u.host).trim();
    const vars = [`PATH=${path}`];
    if (!isLoopback(bind)) vars.push(`PI_WEB_ALLOWED_HOSTS=${u.host}`);
    report(`Starting pi-web on ${where} (${bind}:${u.port})`);
    // --no-open: pi-web would otherwise open the system browser once it's ready.
    const r = await hc(["run", "--bg", "--name", NAME, ...(on ? ["--on", on] : ["--cwd", home()]), "--",
      "/usr/bin/env", ...vars, bin, "--no-open", "--hostname", bind, "--port", String(u.port)]);
    if (r.code !== 0) return { ok: false, error: (r.stderr || r.stdout).trim().slice(0, 240) || `hc run failed (${r.code})` };
  }

  const wait = state === "live" ? 5 : 30;
  if (await reachable(u.base, wait)) return { ok: true };
  return { ok: false, error: `${u.base} still doesn't answer after ${wait}s. Check: hc read ${addr}` };
}
