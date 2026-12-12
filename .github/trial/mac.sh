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
pkill -9 -x New; sleep 2
brew install --cask blackhole-2ch 2>&1 | tail -2; brew install switchaudio-osx 2>&1 | tail -1
sudo killall coreaudiod; sleep 3; SwitchAudioSource -a; SwitchAudioSource -t output -s "BlackHole 2ch"; SwitchAudioSource -t input -s "BlackHole 2ch"
for db in ~/Library/Application\ Support/com.apple.TCC/TCC.db "/Library/Application Support/com.apple.TCC/TCC.db"; do
  for s in kTCCServiceMicrophone; do sudo sqlite3 "$db" "insert or replace into access (service,client,client_type,auth_value,auth_reason,auth_version,indirect_object_identifier,flags) values ('$s','io.github.newsoftworks.new',0,2,3,1,'UNUSED',0)"; done
done
open /Applications/New.app; sleep 12; shot 2-idle
for i in 1 2 3; do say -v Samantha "hey new"; sleep 1.5; shot "3-wake-$i"; sleep 5; done
cat "$D/log.txt"
osascript -e 'tell application "System Events" to name of first process whose frontmost is true'
python3 .github/trial/helper.py mac
codesign --verify --strict /Applications/New.app
osascript -e 'tell application "System Events" to tell process "New"' -e 'click menu bar item 1 of menu bar 2' -e 'delay 1' -e 'get name of menu items of menu 1 of menu bar item 1 of menu bar 2' -e 'end tell'; shot 4-menu
osascript -e 'tell application "System Events" to tell process "New" to click menu item "Quit" of menu 1 of menu bar item 1 of menu bar 2'
sleep 6; shot 5-quit; pgrep -fl "New.app"; ls ~/Library/Logs/DiagnosticReports
open /Applications/New.app; sleep 8; osascript -e 'tell application "New" to quit'; sleep 4; pgrep -fl "New.app"; pkill -x New; sleep 5; ls ~/Library/Logs/DiagnosticReports; head -c 6000 ~/Library/Logs/DiagnosticReports/New*.ips
