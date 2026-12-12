mkdir -p results; exec > results/log.txt 2>&1; set -x
shot() { screencapture -x "results/$1.png"; sips -Z 1400 "results/$1.png" >/dev/null; }
hdiutil attach -quiet release/New-*-mac-arm64.dmg; ls -la /Volumes/New; hdiutil detach -quiet /Volumes/New
sudo installer -pkg release/New-*-mac-arm64.pkg -target /
ls -la /Applications/New.app/Contents/MacOS; codesign -dv /Applications/New.app; codesign --verify --strict /Applications/New.app
lipo -archs /Applications/New.app/Contents/MacOS/*
open -a TextEdit; sleep 2
open /Applications/New.app; sleep 15; shot 1-welcome
D=~/Library/Application\ Support/New; ls -la "$D"; cat "$D/log.txt"; ps aux | grep -i "New.app" | grep -v grep
python3 - <<'P'
import json, os
p = os.path.expanduser('~/Library/Application Support/New/config.json')
c = json.load(open(p)); s = c['settings']
s.update(configured=True, name='Alex', greet=True); s['ai']['keys']['groq'] = 'test'
json.dump(c, open(p, 'w'))
P
pkill -x New; sleep 2
sqlite3 ~/Library/Application\ Support/com.apple.TCC/TCC.db "select service,client,auth_value from access" | head -30
open /Applications/New.app; sleep 12; shot 2-idle
say -v Samantha "hey new"; sleep 2; shot 3-wake
cat "$D/log.txt"
osascript -e 'tell application "System Events" to name of first process whose frontmost is true'
python3 .github/trial/helper.py mac
codesign --verify --strict /Applications/New.app; pkill -x New; sleep 2; pgrep -fl new-helper
