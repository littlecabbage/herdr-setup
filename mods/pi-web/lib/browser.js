// @ts-check
// Shows a URL: in a herdr-web-browser live view beside the terminal (default), or a Chrome app window.
import { exec, home } from "herdr";

/** @returns {Promise<{ ok: boolean, message: string }>} */
export async function openUrl(conf, owner, url) {
  try {
    let r;
    if (conf.browser === "chrome-app") {
      r = await exec("/usr/bin/open", ["-na", "Google Chrome", "--args", `--app=${url}`], { timeout: 15000 });
    } else {
      // A mod's exec has no HC_TERMINAL_ID, so --owner names the terminal whose browser tab it is.
      const bin = conf.browserBin || `${home()}/.local/bin/herdr-web-browser`;
      r = await exec(bin, ["--owner", owner, "open", url, "--show"], { timeout: 60000 });
    }
    const out = (r.code === 0 ? r.stdout : r.stderr || r.stdout).trim().slice(0, 240);
    return { ok: r.code === 0, message: out || url };
  } catch (e) {
    const hint = conf.browser === "chrome-app" ? "Is Google Chrome installed?" : "Is herdr-web-browser installed? (herdr-web-browser install-cli)";
    return { ok: false, message: `${e?.message ?? String(e)}. ${hint}` };
  }
}
