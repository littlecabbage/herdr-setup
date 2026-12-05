# herdr-setup

我自己的 Herdr 桌面环境：装过的 mod、我调的 layout、键位和界面设置，一份仓库存着，换机器一条命令还原。

仓库内容是 `~/.config/herdr-app` 的**可同步子集**：

```
mods/<name>/        我自己装的 mod（19 个：better-*、chat*、pi-web*、herdr-web-browser*）
layouts/personal.json   我改的 layout
themes/atom-one-dark.json
keys.json           我的键位
settings.json       字体、缩放、外观
programs.json       程序表
sync.sh             save / restore
SOURCES.md          每个 mod 的来源
```

## 为什么不含 Herdr 自带的

Herdr 自带的 mod 和 layout（`main`、`terminals`、`win98`、`files`、`pane`、`tabs`…）在 app 升级时会被**整份替换**，同步它们只会互相打架。`sync.sh` 用 `installed.json` 的键判断哪些是自带的，所以 Herdr 换了自带 mod 列表也不用改脚本。

## 用法

```sh
./sync.sh save      # 把这台机器的配置存进仓库
./sync.sh restore   # 把仓库的配置铺到这台机器（先备份到 ~/.config/herdr-app/.sync-backup-<时间>/）
```

换机器：

```sh
git clone <这个仓库> ~/herdr-setup && ~/herdr-setup/sync.sh restore
```

改完 mod / layout 之后：`./sync.sh save && git commit -am "update"`。`save` 用 `rsync --delete`，删掉的 mod 在仓库里也会消失。

Herdr 会热加载：`restore` 之后窗口基本立刻跟着变。异常时 `herdr-app status` 看 `.error`。

## 不同步的东西，以及为什么

| 不同步 | 原因 |
|---|---|
| `mods/*/gpui-kit.d.ts`、`herdr.d.ts`、`jsconfig.json` | app 每次启动按当前版本重写，31MB |
| `mods/chat/config.json` | herdr-chat 安装器生成，里面是绝对路径 |
| `layouts/.state/` | Herdr 记的点击状态 |
| `shared.json`、`seen.json`、`data/`、`view.json`、`window.json` | 混着 space/tab id，换机器无意义 |

`shared.json` 里其实也有真设置（`better-files.editors`、`new-menu.agents`、`cockpit.*`），要从这里同步得单独挑键；现在没做。

## 恢复后可能要补一步

`mods/herdr-web-browser*` 的 `main.js` 里写死了本机路径 `BIN = "/Users/sync/herdr/herdr-web-browser/target/release/..."`，是那个工具自己生成的。换机器后用它自己的安装命令重新生成，别直接信 git 里的版本。同理 `chat*`（`herdr-chat` 安装器）和 `pi-web*`。
