import { ScrollHandle } from "gpui-base";

// Per scroll area. Selection, temporary expansion and pending scroll are local;
// only explicit fold gestures may change the user's saved choices.
export class Navigation {
  constructor() {
    this.scroll = ScrollHandle.new();
    this.closed = new Set();
    this.opened = new Set();
  }

  begin(focus, mode) {
    const key = JSON.stringify([focus?.space, focus?.tab, focus?.pane, focus?.terminal]);
    if (this.key !== key) {
      this.key = key;
      this.closed.clear();
      this.opened.clear();
      this.pending = !this.matches(focus, this.click);
      this.click = null;
    }
    if (this.mode !== mode) this.pending = true;
    this.mode = mode;
    this.focus = focus;
    this.target = null;
  }

  matches(focus, target) {
    return target && Object.entries(target).every(([k, v]) => focus?.[k] === v);
  }

  // Don't scroll a clicked row away from the pointer. A subsequent shortcut
  // to a different destination must still work, even within the same second.
  clicked(target) {
    this.click = this.matches(this.focus, target) ? null : target;
  }

  folded(saved, id, current) {
    return saved.has(id) && !this.opened.has(id) && (!current || this.closed.has(id));
  }

  toggle(saved, id, folded) {
    this.opened.delete(id);
    if (folded) {
      saved.delete(id);
      this.closed.delete(id);
    } else {
      saved.add(id);
      this.closed.add(id);
    }
  }

  // ScrollHandle addresses direct children. Carry the target through wrappers
  // (tree lines and the selected space's card) instead of estimating row heights.
  wrap(row, wrapper) {
    if (this.target === row) this.target = wrapper;
    return wrapper;
  }

  reveal(rows) {
    if (!this.pending || !this.target) return;
    const index = rows.indexOf(this.target);
    if (index < 0) return;
    this.pending = false;
    this.scroll.scroll_to_item(index);
  }
}
