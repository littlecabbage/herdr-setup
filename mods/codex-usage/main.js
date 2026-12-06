import { View, div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { checking, home, theme, window } from "herdr";
import * as fs from "fs/promises";

const API = "https://chatgpt.com/backend-api/codex/usage";
// Live endpoint, read-only; the token in ~/.codex/auth.json belongs to the CLI.
const REFRESH_MS = 60_000;

function remaining(w) {
  if (!w || typeof w.used_percent !== "number") return null;
  return Math.max(0, Math.round(100 - w.used_percent));
}

async function load() {
  const auth = JSON.parse(await fs.readFile(`${home()}/.codex/auth.json`, "utf8"));
  const t = auth?.tokens;
  if (!t?.access_token) throw new Error("codex not logged in");
  const r = await fetch(API, {
    headers: { authorization: `Bearer ${t.access_token}`, "chatgpt-account-id": t.account_id ?? "" },
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const j = await r.json();
  return { five: remaining(j.rate_limit?.primary_window), week: remaining(j.rate_limit?.secondary_window) };
}

export default class CodexUsage extends View {
  init(_props, cx) {
    this.usage = null;
    if (checking()) return;
    this.refresh(cx);
    cx.timer.every(REFRESH_MS, (cx) => {
      if (window()?.visible !== false) this.refresh(cx);
    });
  }

  refresh(cx) {
    cx.spawn(async (cx) => {
      try {
        this.usage = await load();
      } catch {
        this.usage = null;
      }
      cx.notify();
    });
  }

  render() {
    const t = theme();
    const left = (p) => (p == null ? t.dim : p <= 10 ? t.blocked : p <= 30 ? t.working : t.foreground);
    const item = (label, p) =>
      h_flex()
        .gap(4)
        .items_center()
        .child(div().text_color(t.dim).child(label))
        .child(div().text_color(left(p)).child(p == null ? "—" : `${p}%`));
    return h_flex()
      .size_full()
      .px(14)
      .gap(10)
      .items_center()
      .bg(t.chrome)
      .border_t(1)
      .border_color(t.border)
      .text_size(11.8)
      .text_color(t.muted)
      .child(div().text_color(t.dim).child("codex"))
      .child(item("5h", this.usage?.five))
      .child(item("7d", this.usage?.week));
  }
}
