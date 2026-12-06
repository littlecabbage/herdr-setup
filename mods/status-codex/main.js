import { View, div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { spaces, agents, theme, run, window, keys, checking, home } from "herdr";
import * as fs from "fs/promises";

// Live, read-only: the codex CLI's own token in ~/.codex/auth.json.
const USAGE_API = "https://chatgpt.com/backend-api/codex/usage";
const USAGE_EVERY = 60_000;

function remaining(w) {
  if (!w || typeof w.used_percent !== "number") return null;
  return Math.max(0, Math.round(100 - w.used_percent));
}

function clock(seconds) {
  const d = new Date(seconds * 1000);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

async function loadUsage() {
  const auth = JSON.parse(await fs.readFile(`${home()}/.codex/auth.json`, "utf8"));
  const t = auth?.tokens;
  if (!t?.access_token) throw new Error("codex not logged in");
  const r = await fetch(USAGE_API, {
    headers: { authorization: `Bearer ${t.access_token}`, "chatgpt-account-id": t.account_id ?? "" },
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const j = await r.json();
  const primary = j.rate_limit?.primary_window;
  const secondary = j.rate_limit?.secondary_window;
  const now = Date.now() / 1000;
  // "Next refresh": the window that resets soonest.
  const resets = [primary?.reset_at, secondary?.reset_at].filter((s) => s > now);
  return { week: remaining(secondary), five: remaining(primary), resetAt: resets.length ? Math.min(...resets) : null };
}

function formatShortcut(keys, mac) {
  const labels = mac
    ? { control: "⌃", alt: "⌥", shift: "⇧", platform: "⌘", function: "Fn" }
    : { control: "Ctrl", alt: "Alt", shift: "⇧", platform: "Super", function: "Fn" };
  const modifier = new Map([
    ["ctrl", "control"], ["alt", "alt"], ["shift", "shift"], ["fn", "function"],
    ["cmd", "platform"], ["super", "platform"], ["win", "platform"],
    ["secondary", mac ? "platform" : "control"],
  ]);
  const keyLabels = new Map([...Object.entries(labels), ["escape", "Esc"], ["pageup", "Page Up"], ["pagedown", "Page Down"]]);
  const lowerAscii = text => text.replace(/[A-Z]/g, letter => letter.toLowerCase());

  return (keys ?? "").split(/\p{White_Space}+/u).filter(Boolean).map(stroke => {
    const parts = stroke.split("-");
    const held = new Set();
    let key;
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      const lower = lowerAscii(part);
      const mod = modifier.get(lower);
      if (mod) {
        held.add(mod);
      } else if (i === parts.length - 1) {
        if (/^[A-Z]$/.test(part)) held.add("shift");
        key = lower;
      } else if (parts[i + 1] === "" && stroke.endsWith("-")) {
        key = "-";
        break;
      } else if (parts[i + 1].length > 1 && parts[i + 1].startsWith(">")) {
        key = part;
        i++;
      } else {
        return stroke;
      }
    }
    // A modifier-only stroke presses the first held key in GPUI's priority order.
    if (key === undefined) {
      key = ["shift", "control", "alt", "platform", "function"].find(mod => held.has(mod));
      if (key === undefined) return stroke;
      held.delete(key);
    }
    const first = [...key][0] ?? "";
    const label = keyLabels.get(key) ?? first.toUpperCase() + key.slice(first.length);
    return [...Object.keys(labels).filter(mod => held.has(mod)).map(mod => labels[mod]), label].join(mac ? "" : " ");
  }).join(", ");
}

export default class WorkspaceStatus extends View {
  init(_props, cx) {
    this.quota = null;
    if (checking()) return;
    this.refresh(cx);
    cx.timer.every(USAGE_EVERY, (cx) => {
      if (window()?.visible !== false) this.refresh(cx);
    });
  }

  refresh(cx) {
    cx.spawn(async (cx) => {
      try {
        this.quota = await loadUsage();
      } catch {
        this.quota = null;
      }
      cx.notify();
    });
  }

  usage(t) {
    const u = this.quota;
    const left = (p) => (p == null ? t.dim : p <= 10 ? t.blocked : p <= 30 ? t.working : t.foreground);
    const part = (label, p) => h_flex().gap(4).items_center()
      .child(div().text_color(t.dim).child(label))
      .child(div().text_color(left(p)).child(p == null ? "—" : `${p}%`));
    return h_flex().gap(6).items_center()
      .child(div().text_color(t.dim).child("OpenAI"))
      .child(part("7d", u?.week))
      .child(part("5h", u?.five))
      .when(Boolean(u?.resetAt), (el) => el.child(div().text_color(t.dim).child(`(${clock(u.resetAt)})`)));
  }

  // The palette key as actually bound, not a hardcoded one; without a
  // binding the hint stays useful ("commands") instead of lying.
  hint(t) {
    const b = keys().find((k) => k.section === "global" && k.action === "app.palette");
    const key = formatShortcut(b?.keys, window()?.platform === "macos");
    return key ? `${key}  commands` : "commands";
  }

  render() {
    const t = theme();
    const space = spaces().find(s => s.active);
    const list = agents();
    const needs = list.filter(a => a.status === "blocked").length;
    const label = (icon, text) => h_flex().gap(6).items_center().child(svg(`mods/workspace-chrome/${icon}.svg`).size(13)).child(text);
    return h_flex().size_full().px(14).gap(16).items_center().bg(t.chrome).border_t(1).border_color(t.border).text_size(11.8).text_color(t.muted)
      .child(label(space?.machine ? "server" : "monitor", space?.machine ?? "This computer"))
      .when(Boolean(space?.branch), el => el.child(label("branch", space.branch)))
      .child(h_flex().gap(6).items_center().child(div().size(6).rounded(3).bg(t.dim)).child(`${list.length} ${list.length === 1 ? "agent" : "agents"}`)
        .when(needs > 0, el => el.child(div().text_color(t.blocked).child(`· ${needs} ${needs === 1 ? "needs" : "need"} you`))))
      .child(this.usage(t))
      .child(div().flex_1())
      .child(div().id("palette").text_color(t.dim).on_click(() => run("app.palette")).child(this.hint(t)));
  }
}
