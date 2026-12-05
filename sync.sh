#!/bin/sh
# Mirror this machine's Herdr setup (your mods, layouts, UI files) into this repo, or back onto a machine.
#
#   ./sync.sh save      repo            <- ~/.config/herdr-app
#   ./sync.sh restore   ~/.config/herdr-app <- repo     (backs up what it replaces)
#
# Mods and layouts Herdr ships with are read from installed.json and left alone: Herdr
# replaces them whole on update, so this repo only carries what you added on top.
set -eu

repo=$(cd "$(dirname "$0")" && pwd)
home=${HERDR_APP_HOME:-$HOME/.config/herdr-app}
[ -f "$home/installed.json" ] || { echo "no $home/installed.json: Herdr is not installed there" >&2; exit 1; }

# One "no" per line for rsync: shipped mods, shipped layouts (`/<name>.*`), and files that
# are Herdr's per machine (type files, chat's installer state with baked absolute paths).
no=$(mktemp)
trap 'rm -f "$no"' EXIT
python3 -c 'import json,sys
d = json.load(open(sys.argv[1]))
for k in d:
    print("/%s.*" % k[7:] if k.startswith("layout:") else "/%s/" % k)' "$home/installed.json" > "$no"
cat >> "$no" <<'EOF'
*.d.ts
jsconfig.json
/chat/config.json
/.state/
EOF

case ${1:-} in
save)
	mkdir -p "$repo/mods" "$repo/layouts" "$repo/themes"
	rsync -a --delete --exclude-from="$no" "$home/mods/" "$repo/mods/"
	rsync -a --delete --exclude-from="$no" "$home/layouts/" "$repo/layouts/"
	rsync -a --exclude-from="$no" "$home/themes/" "$repo/themes/"
	for f in keys.json settings.json programs.json; do
		[ -f "$home/$f" ] && cp -a "$home/$f" "$repo/$f"
	done
	echo "saved into $repo"
	;;
restore)
	bak=$home/.sync-backup-$(date +%Y%m%d-%H%M%S)
	mkdir -p "$bak"
	cp -a "$home/keys.json" "$home/settings.json" "$home/programs.json" "$bak/" 2>/dev/null || true
	rsync -a --exclude-from="$no" "$home/layouts/" "$bak/layouts/" 2>/dev/null || true
	rsync -a --exclude-from="$no" "$home/mods/" "$bak/mods/" 2>/dev/null || true
	echo "backed up to $bak"

	rsync -a --delete --exclude-from="$no" "$repo/mods/" "$home/mods/"
	rsync -a --delete --exclude-from="$no" "$repo/layouts/" "$home/layouts/"
	rsync -a "$repo/themes/" "$home/themes/"
	for f in keys.json settings.json programs.json; do
		[ -f "$repo/$f" ] && cp -a "$repo/$f" "$home/$f"
	done
	echo "restored into $home"
	;;
*)
	echo "usage: ./sync.sh save|restore" >&2
	exit 2
	;;
esac
