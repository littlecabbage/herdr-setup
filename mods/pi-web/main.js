// @ts-check
// Pi Web for Herdr. pi-web.open (Cmd+Shift+O) opens the focused terminal's pi session in
// Pi Web, in a herdr-web-browser live view beside it. Terminals on other machines use that
// machine's Pi Web, whose address is set in "Pi Web: settings" (pi-web.settings).
// Headless: loaded as a floating block of the layout so its commands are registered.
import { View } from "gpui-kit";
import { focused, panes, notify, checking, nextCommand } from "herdr";
import { loadConfig, machineOf, parseUrl, label, openSettings, LOCAL } from "./lib/config.js";
import { findSession, terminalInfo } from "./lib/session.js";
import { ensureServer } from "./lib/server.js";
import { openUrl } from "./lib/browser.js";

const TITLE = "Pi Web";

export default class PiWeb extends View {
  init(_props, cx) {
    if (checking()) return;
    cx.spawn(async (cx) => {
      for (;;) {
        const cmd = await nextCommand();
        try {
          if (cmd === "open") await this.open();
          else if (cmd === "start") await this.start();
          else if (cmd === "settings") openSettings();
        } catch (e) {
          notify({ title: `${TITLE}: ${cmd} failed`, body: e?.message ?? String(e), level: "error" });
        }
        cx.notify();
      }
    });
  }

  /** The focused terminal: its address (the browser tab's owner), machine and folder. */
  focusedTerminal() {
    const f = focused();
    const owner = f?.terminal;
    if (!owner) return null;
    const pane = panes().find((p) => p.terminal === owner);
    return { owner, machine: machineOf(owner), cwd: f.cwd ?? pane?.cwd ?? null };
  }

  /** focusedTerminal(), with hc's view of it: the folder its program runs in now, its tab, pi or not. */
  async target() {
    const t = this.focusedTerminal();
    if (!t) return null;
    const info = await terminalInfo(t.owner);
    return { ...t, cwd: info?.cwd ?? t.cwd, where: info?.where ?? null, pi: info?.pi ?? false };
  }

  /** The machine's settings and parsed address; without a usable one, says so and opens settings. */
  endpoint(machine) {
    const conf = loadConfig();
    const m = conf.machines[machine] ?? {};
    const u = parseUrl(m.url);
    if (u) return { conf, m, u };
    notify({
      title: TITLE,
      body: m.url ? `"${m.url}" isn't a usable address for ${label(machine)}.` : `No Pi Web address set for ${label(machine)} yet.`,
      level: "warning",
    });
    openSettings();
    return null;
  }

  progress(msg) {
    notify({ title: TITLE, body: msg, level: "info" });
  }

  async open() {
    const t = await this.target();
    if (!t) {
      notify({ title: TITLE, body: "Focus a terminal first; Pi Web opens beside it.", level: "warning" });
      return;
    }
    const ep = this.endpoint(t.machine);
    if (!ep) return;

    const [session, server] = await Promise.all([
      t.cwd ? findSession(t.machine, t.cwd, t.where) : Promise.resolve(null),
      ensureServer(t.machine, ep.m, ep.u, (msg) => this.progress(msg)),
    ]);
    if (!server.ok) {
      notify({ title: `${TITLE}: server not reachable`, body: server.error, level: "error" });
      return;
    }

    // No session for this folder: open the session list instead.
    const url = session ? `${ep.u.base}/?session=${encodeURIComponent(session.id)}` : `${ep.u.base}/`;
    const r = await openUrl(ep.conf, t.owner, url);
    if (!r.ok) {
      notify({ title: `${TITLE}: couldn't open the browser`, body: r.message, level: "error" });
      return;
    }
    if (!session) {
      notify({ title: TITLE, body: `No pi session for ${t.cwd ?? "this terminal"}; opened the session list.`, level: "warning" });
      return;
    }
    const notes = [];
    if (!session.matched && session.candidates > 1)
      notes.push(`${session.candidates} pi sessions in ${t.cwd}, none named like this tab; opened the most recently written one.`);
    if (t.pi)
      notes.push("pi is running in this terminal: don't send from Pi Web too, the session would fork (both append to the same file and neither sees the other's turns).");
    if (notes.length) notify({ title: TITLE, body: notes.join(" "), level: "warning" });
  }

  /** Starts the focused terminal's machine's Pi Web (this computer's without one). */
  async start() {
    const machine = this.focusedTerminal()?.machine ?? LOCAL;
    const ep = this.endpoint(machine);
    if (!ep) return;
    const r = await ensureServer(machine, { ...ep.m, autoStart: true }, ep.u, (msg) => this.progress(msg));
    if (r.ok) notify({ title: `${TITLE} running on ${label(machine)}`, body: ep.u.base, level: "success" });
    else notify({ title: `${TITLE}: couldn't start`, body: r.error, level: "error" });
  }

  render() {
    return "";
  }
}
