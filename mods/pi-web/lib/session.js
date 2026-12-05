// @ts-check
// Finds the pi session of a terminal from its folder, on the terminal's own machine.
import { exec, hc } from "herdr";
import { LOCAL } from "./config.js";

// $1 = the terminal's cwd. pi keeps sessions in
//   ~/.pi/agent/sessions/--<cwd without the leading /, / → ->--/<time>_<id>.jsonl
// with the cwd resolved (/tmp is --private-tmp-- on macOS); `.` and `_` stay as they are.
// Fallback, in case that naming changes: the newest of the last 300 files whose header
// (first line: {"type":"session","id","cwd"}) names the folder.
// Prints, newest first, up to 5 candidates as tab-separated lines:
//   F <file>, H <header line>, I <its last session_info line (the session's name), or empty>.
// POSIX sh: runs on macOS and Linux.
const FIND = String.raw`
d="$HOME/.pi/agent/sessions"
c=$(cd "$1" 2>/dev/null && pwd -P) || c=$1
fs=
for p in "$1" "$c"; do
  e=--$(printf '%s' "$p" | sed 's#^/*##; s#/#-#g')--
  fs=$(ls -t "$d/$e"/*.jsonl 2>/dev/null | head -n 5)
  [ -n "$fs" ] && break
done
if [ -z "$fs" ]; then
  fs=$(ls -t "$d"/*/*.jsonl 2>/dev/null | head -n 300 | while IFS= read -r g; do
    head -n 1 "$g" | grep -F -q -e "\"cwd\":\"$1\"" -e "\"cwd\":\"$c\"" && { printf '%s\n' "$g"; break; }
  done)
fi
[ -n "$fs" ] || exit 3
printf '%s\n' "$fs" | while IFS= read -r g; do
  printf 'F\t%s\n' "$g"
  printf 'H\t%s\n' "$(head -n 1 "$g")"
  printf 'I\t%s\n' "$(grep '^{"type":"session_info"' "$g" | tail -n 1)"
done
`;

function parse(s) {
  try {
    return JSON.parse(s);
  } catch (_e) {
    return null;
  }
}

/**
 * The session of a folder. With several, the one whose latest name is the terminal's tab name
 * (`where` is hc's "space / tab" label), else the most recently written one.
 * @returns {Promise<{ id: string, file: string, matched: boolean, candidates: number } | null>}
 */
export async function findSession(machine, cwd, where) {
  const on = machine === LOCAL ? null : machine;
  const r = await exec("/bin/sh", ["-c", FIND, "sh", cwd], { on, timeout: 15000 }).catch(() => null);
  if (!r || r.code !== 0) return null;

  /** @type {{ file: string, id: string | null, name: string | null }[]} */
  const found = [];
  let cur = null;
  for (const line of r.stdout.split("\n")) {
    const tab = line.indexOf("\t");
    if (tab < 0) continue;
    const k = line.slice(0, tab);
    const v = line.slice(tab + 1);
    if (k === "F") {
      cur = { file: v, id: /_([0-9a-f-]+)\.jsonl$/.exec(v)?.[1] ?? null, name: null };
      found.push(cur);
    } else if (cur && k === "H") {
      const h = parse(v);
      if (h?.type === "session" && typeof h.id === "string") cur.id = h.id;
    } else if (cur && k === "I") {
      const i = parse(v);
      if (typeof i?.name === "string" && i.name) cur.name = i.name;
    }
  }
  const usable = found.filter((s) => s.id);
  if (!usable.length) return null;
  const hit = where ? usable.find((s) => s.name && (where === s.name || where.endsWith(` / ${s.name}`))) : undefined;
  const s = hit ?? usable[0];
  return { id: /** @type {string} */ (s.id), file: s.file, matched: !!hit, candidates: usable.length };
}

/**
 * What hc knows of a terminal now: the folder of the program running in it (pi may run in
 * another folder than the terminal started in), its "space / tab" label, and whether that
 * program is pi.
 * @returns {Promise<{ cwd: string | null, where: string | null, pi: boolean } | null>}
 */
export async function terminalInfo(addr) {
  const r = await hc(["get", addr, "--json"]).catch(() => null);
  if (!r || r.code !== 0) return null;
  const j = parse(r.stdout);
  if (!j) return null;
  const t = j.terminal ?? j;
  const fg = t.foreground ?? null;
  const prog = String(fg?.argv?.[0] ?? "").split("/").pop();
  return {
    cwd: typeof fg?.cwd === "string" ? fg.cwd : typeof t.cwd === "string" ? t.cwd : null,
    where: typeof t.labels?.where === "string" ? t.labels.where : null,
    pi: prog === "pi" || fg?.name === "pi",
  };
}
