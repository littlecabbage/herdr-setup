import { div } from "gpui-kit";
import { focused, run, settings, spaces } from "herdr";

// A press is a click candidate until it moves far enough with the left button
// held. Only sibling spaces can trade positions; worktrees stay under their repo.
const DRAG_DISTANCE = 8;

export class SpaceDrag {
  constructor(cx, nav, manual) {
    this.focus = cx.focus_handle();
    this.nav = nav;
    this.manual = manual;
    this.press = null;
  }

  cancel(cx) {
    const press = this.press;
    if (!press) return;
    this.press = null;
    if (press.active && this.focus.is_focused() && press.pane && focused()?.pane === press.pane)
      run("pane.focus", { pane: press.pane });
    cx.notify();
  }

  watch(list) {
    return list
      .track_focus(this.focus)
      .on_key_down((event, cx) => {
        if (event.key !== "escape" || !this.press) return;
        cx.stop_propagation();
        this.cancel(cx);
      })
      .on_window_mouse_move((event, cx) => {
        if (this.press && event.pressed_button !== "left") this.cancel(cx);
      })
      .on_window_mouse_up("left", (_event, cx) => {
        const press = this.press;
        // A passive window observer can precede the target's mouse-up.
        // Let that handler commit first, then discard an unmatched release.
        if (press) cx.timer.after(0, (cx) => {
          if (this.press === press) this.cancel(cx);
        });
      });
  }

  move(event, cx, w, parent) {
    const press = this.press;
    if (!press) return;
    if (event.pressed_button !== "left") return this.cancel(cx);
    if (!press.manual || !this.manual()) return;
    if (!press.active) {
      const dx = event.position.x - press.start.x;
      const dy = event.position.y - press.start.y;
      if (Math.hypot(dx, dy) < DRAG_DISTANCE * (settings().zoom || 1)) return;
      press.active = true;
      press.pane = focused()?.pane;
      this.focus.focus();
      cx.notify();
    }
    const valid = press.id !== w.id && press.machine === w.machine && press.parent === parent;
    const over = valid ? w.id : null;
    if (press.over !== over) {
      press.over = over;
      cx.notify();
    }
  }

  finish(cx, w, parent) {
    const press = this.press;
    if (!press) return;
    this.cancel(cx);
    if (!press.active) {
      if (press.id === w.id) {
        this.nav.clicked({ space: w.id });
        run("space.select", { id: w.id });
      }
      return;
    }
    if (press.over !== w.id || press.parent !== parent || !this.manual()) return;
    const all = spaces();
    const index = all.findIndex((s) => s.id === w.id);
    const source = all.find((s) => s.id === press.id);
    if (index >= 0 && source && source.machine === all[index].machine)
      run("space.move", { id: press.id, index: index + 1 });
  }

  attach(row, w, parent, all, t) {
    const press = this.press;
    if (press?.active && press.id === w.id) row.opacity(0.5);
    if (press?.over === w.id) {
      const after = all.findIndex((s) => s.id === press.id) < all.findIndex((s) => s.id === w.id);
      row.child(
        div().absolute().left(0).right(0).h(2).bg(t.accent)
          .when(after, (el) => el.bottom(0))
          .when(!after, (el) => el.top(0))
          .child(
            div().absolute().right(4).max_w(140).px(5).py(2).rounded(4)
              .when(after, (el) => el.bottom(2))
              .when(!after, (el) => el.top(2))
              .bg(t.accent).text_color(t.accent_foreground).text_size(11).truncate().child(press.name),
          ),
      );
    }
    return row
      .on_mouse_down("left", (event, cx) => {
        if (event.click_count === 2) {
          this.cancel(cx);
          run("space.rename", { id: w.id });
          return;
        }
        this.press = {
          id: w.id, name: w.name, machine: w.machine, parent,
          start: event.position, manual: this.manual(), active: false, over: null,
        };
      })
      .on_mouse_move((event, cx) => this.move(event, cx, w, parent))
      .on_hover((inside, cx) => {
        if (!inside && this.press?.over === w.id) {
          this.press.over = null;
          cx.notify();
        }
      })
      .on_mouse_up("left", (_event, cx) => this.finish(cx, w, parent));
  }
}
