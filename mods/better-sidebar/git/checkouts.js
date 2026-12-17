// Reading a space's checkout from Git, with no view state.
import { exec } from "herdr";

const basename = (path) => path.replace(/\/+$/, "").split("/").pop();

// A Git read that hangs (a lock, a slow mount) must not hold up the whole list.
const GIT_TIMEOUT_MS = 10000;

// Keep the original first terminal for worktree grouping. Only the displayed
// checkout follows each space's selected tab and its focused split.
export function spacePanes(spaces, panes, focus) {
  const byTab = new Map();
  const result = new Map();
  for (const space of spaces) {
    const tabs = space.tabs ?? [];
    const active = focus?.space === space.id ? focus.tab : null;
    const entry = { tab: active ?? tabs.find((t) => t.active)?.id };
    result.set(space.id, entry);
    for (const tab of tabs) byTab.set(tab.id, entry);
  }
  for (const pane of panes) {
    const entry = byTab.get(pane.tab);
    if (!entry || !pane.cwd) continue;
    entry.first ??= pane;
    if (entry.tab !== pane.tab) continue;
    if (focus?.pane && pane.pane === focus.pane) entry.focused = pane;
    if (!entry.selected || pane.focused) entry.selected = pane;
  }
  return result;
}

// Both runs, finished: a read isn't done while one of its pair still holds a slot.
async function both(a, b) {
  const done = await Promise.allSettled([a, b]);
  const failed = done.find((d) => d.status === "rejected");
  if (failed) throw failed.reason;
  return done.map((d) => d.value);
}

// Branch, ahead/behind and repository, or null if this isn't a repository.
// Throws when Git couldn't be asked, so the caller keeps what it knew.
// Ref-only reads: they don't scan the worktree and don't wake the index watch.
export async function readCheckout(cwd, on) {
  const git = (args) => exec("git", args, { cwd, on, timeout: GIT_TIMEOUT_MS });
  const [top, common] = await both(
    git(["rev-parse", "--path-format=absolute", "--show-toplevel"]),
    git(["rev-parse", "--path-format=absolute", "--git-common-dir"]),
  );
  if (top.code !== 0 || common.code !== 0) {
    // Only Git's own "no" is remembered as no repo; anything else is asked again.
    const stderr = top.code !== 0 ? top.stderr : common.stderr;
    if (!/not a git repository/i.test(stderr ?? "")) throw new Error("Cannot read repository metadata");
    return null;
  }

  const [branch, counts] = await both(
    git(["symbolic-ref", "-q", "HEAD"]),
    git(["rev-list", "--left-right", "--count", "HEAD...@{upstream}"]),
  );
  // The repo's own .git folder names it; a worktree's top differs from it.
  const root = top.stdout.replace(/\n$/, "");
  const repo = common.stdout.replace(/\n$/, "");
  const info = {
    name: repo.endsWith("/.git") ? basename(repo.slice(0, -5)) : basename(repo).replace(/\.git$/, ""),
    branch: branch.code === 0 ? branch.stdout.trim().replace(/^refs\/heads\//, "") : "(detached)",
    ahead: 0,
    behind: 0,
    repo: JSON.stringify([on, repo]),
    linked: repo !== `${root}/.git`,
  };
  if (counts.code === 0) {
    const [ahead, behind] = counts.stdout.trim().split(/\s+/).map(Number);
    info.ahead = ahead || 0;
    info.behind = behind || 0;
  }
  return info;
}
