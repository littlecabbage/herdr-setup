// @ts-check
// Pi Web settings: per machine, the Pi Web address this computer opens, the host its server
// binds to when pi-web starts it, and whether to start it. Opened by pi-web.settings.
import { View, div } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, Checkbox } from "gpui-base";
import { machines, theme, props, closeOverlay, notify, hc, checking } from "herdr";
import { loadConfig, saveConfig, parseUrl, hostOfTarget, label, LOCAL, DEFAULT_PORT } from "./lib/config.js";

const BROWSERS = [
  ["herdr-web-browser", "Beside the terminal (herdr-web-browser)"],
  ["chrome-app", "Chrome app window"],
];

export default class PiWebSettings extends View {
  init(_props, cx) {
    this.conf = loadConfig();
    this.browser = this.conf.browser;
    this.error = "";
    this.hosts = {}; // machine → its ssh host, from hc machine ls
    // This computer, every connected machine, and any machine already configured.
    const names = [LOCAL, ...machines().map((m) => m.name).filter((n) => !!n), ...Object.keys(this.conf.machines)];
    this.rows = [...new Set(names)].map((name) => {
      const m = this.conf.machines[name] ?? {};
      const url = InputState.new({
        placeholder: name === LOCAL ? `http://127.0.0.1:${DEFAULT_PORT}` : `http://<host>:${DEFAULT_PORT}   (empty: not set up)`,
        value: m.url ?? "",
      });
      const bind = InputState.new({ placeholder: "Bind host when starting it (default: the address's host)", value: m.bind ?? "" });
      for (const s of [url, bind]) s.on("submit", (_e, cx) => this.save(cx));
      return { name, url, bind, autoStart: m.autoStart ?? true };
    });
    // The dialog only gets keys when its root tracks a focus handle.
    this.handle = cx.focus_handle();
    this.rows[0].url.focus();
    cx.timer.after(600, () => this.rows[0]?.url.focus());
    if (!checking()) cx.spawn(async (cx) => {
      const r = await hc(["machine", "ls", "--json"]).catch(() => null);
      try {
        for (const m of JSON.parse(r?.stdout || "{}").machines ?? []) this.hosts[m.name] = hostOfTarget(m.target);
      } catch (_e) { /* no suggestions */ }
      cx.notify();
    });
  }

  save(cx) {
    const out = { ...this.conf, browser: this.browser, machines: {} };
    for (const r of this.rows) {
      const url = r.url.value().trim();
      const bind = r.bind.value().trim();
      if (url && !parseUrl(url)) {
        this.error = `${label(r.name)}: "${url}" isn't an http(s) address`;
        cx.notify();
        return;
      }
      if (url || bind || r.name === LOCAL) out.machines[r.name] = { url, bind, autoStart: r.autoStart };
    }
    saveConfig(out);
    notify({ title: "Pi Web", body: "Settings saved", level: "success" });
    closeOverlay(props().overlay);
  }

  button(t, id, text, onClick, strong = false) {
    return div().id(id).px(12).py(6).rounded(6).flex_none().cursor_pointer()
      .bg(strong ? t.accent : t.hover).text_color(strong ? t.background : t.foreground)
      .on_click((_e, cx) => onClick(cx))
      .child(text);
  }

  input(t, state) {
    return Input.new(state).h(30).px(10).items_center().rounded(6).border(1).border_color(t.input).bg(t.background).text_color(t.foreground);
  }

  row(t, r) {
    const host = r.name === LOCAL ? "" : this.hosts[r.name];
    const box = div().w(15).h(15).rounded(3).border(1).border_color(r.autoStart ? t.accent : t.border)
      .bg(r.autoStart ? t.accent : t.background).text_size(11).text_color(t.background)
      .flex().items_center().justify_center().child(r.autoStart ? "✓" : "");
    return v_flex().gap(6).py(8)
      .child(h_flex().gap(10).items_center()
        .child(div().flex_1().child(r.name === LOCAL ? "This computer" : r.name))
        .when(!!host, (el) => el
          .child(div().text_color(t.dim).child(`ssh ${host}`))
          .child(this.button(t, `use-${r.name}`, "Use this host", (cx) => {
            r.url.set_value(`http://${host}:${DEFAULT_PORT}`);
            cx.notify();
          }))))
      .child(this.input(t, r.url))
      .child(this.input(t, r.bind))
      .child(Checkbox.new(`auto-${r.name}`).checked(r.autoStart).on_change((v, cx) => { r.autoStart = !!v; cx.notify(); })
        .child(h_flex().gap(8).items_center().cursor_pointer().child(box)
          .child(div().text_color(t.muted).child("Start pi-web there when it doesn't answer"))))
      .child(div().h(1).bg(t.border));
  }

  render(_cx) {
    const t = theme();
    const browsers = h_flex().gap(6).flex_wrap().items_center()
      .child(div().text_color(t.muted).child("Open in:"))
      .children(BROWSERS.map(([id, text]) => div().id(`browser-${id}`).px(10).py(3).rounded(12).cursor_pointer()
        .bg(id === this.browser ? t.accent : t.hover).text_color(id === this.browser ? t.background : t.foreground)
        .on_click((_e, cx) => { this.browser = id; cx.notify(); })
        .child(text)));
    return v_flex().id("pi-web-settings").track_focus(this.handle).size_full().bg(t.popover).p(14).gap(10).text_size(13).text_color(t.foreground)
      .child(div().text_size(15).child("Pi Web settings"))
      .child(div().text_color(t.muted).child("The Pi Web address for each machine's terminals, as this computer reaches it. A machine without one isn't set up. Binding to a non-local host makes Pi Web reachable by anyone on that network."))
      .child(browsers)
      .child(div().h(1).bg(t.border))
      .child(v_flex().flex_1().min_h(0).overflow_y_scrollbar().children(this.rows.map((r) => this.row(t, r))))
      .child(h_flex().gap(10).items_center()
        .child(div().flex_1().text_color(this.error ? t.blocked : t.dim).child(this.error || "Enter saves."))
        .child(this.button(t, "cancel", "Cancel", () => closeOverlay(props().overlay)))
        .child(this.button(t, "save", "Save", (cx) => this.save(cx), true)));
  }
}
