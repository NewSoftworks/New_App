mkdir -p results; exec > results/log.txt 2>&1; set -x
sudo apt-get update -qq
sudo apt-get install -y -qq ./release/New-*-linux-x64.deb 2>&1 | tail -5
sudo apt-get install -y -qq xvfb openbox picom pulseaudio imagemagick x11-utils dbus-x11 at-spi2-core gnome-calculator fuse3 alsa-utils hsetroot 2>&1 | tail -3
dpkg -s new-assistant | head -12; ls -la /opt/new-assistant /usr/bin/new-assistant
export DISPLAY=:5; Xvfb :5 -screen 0 1600x900x24 & sleep 2
eval "$(dbus-launch --sh-syntax)"; openbox & picom --backend xrender & sleep 2
pulseaudio --start --exit-idle-time=-1; sleep 1
pactl load-module module-null-sink sink_name=mic sink_properties=device.description=TestMic
pactl load-module module-null-sink sink_name=out
pactl load-module module-remap-source source_name=testmic master=mic.monitor source_properties=device.description=TestMicrophone
pactl set-default-sink out; pactl set-default-source testmic
import -version >/dev/null; hsetroot -solid '#4682b4'; gnome-calculator & sleep 3
shot() { import -window root "results/$1.png"; }
new-assistant > results/app.txt 2>&1 & sleep 14
shot 1-welcome
kill $(pgrep -f /opt/new-assistant/new); sleep 2
ls -la ~/.config/New; cat ~/.config/New/log.txt
python3 - <<'P'
import json, os
p = os.path.expanduser('~/.config/New/config.json')
c = json.load(open(p)); s = c['settings']
s.update(configured=True, name='Alex', greet=True); s['ai']['keys']['groq'] = 'test'
json.dump(c, open(p, 'w'))
P
new-assistant > results/app2.txt 2>&1 & sleep 14
shot 2-idle
xdotool mousemove 800 700 click 1
espeak-ng -v en-us -s 130 -w /tmp/hey.wav "hey new"
for i in 1 2 3; do paplay --device=mic /tmp/hey.wav; sleep 1.2; shot "3-wake-$i"; sleep 2.5; done
sleep 5; paplay --device=mic /tmp/hey.wav; sleep 3
espeak-ng -v en-us -w /tmp/q.wav "what time is it"; paplay --device=mic /tmp/q.wav; sleep 3; shot 4-answer
new-assistant; sleep 4; shot 5-reopen
ps aux | grep -E "new|helper" | grep -v grep | head
cat ~/.config/New/log.txt; xwininfo -root -tree | grep -i -A3 "hey new"; xprop -name "Hey New" | grep -E "STATE|WM_HINTS|Client accepts"
kill $(pgrep -f /opt/new-assistant/new); sleep 2; pgrep -fa helper.py
xdotool search --name Calculator windowactivate; sleep 1; xdotool key Escape
python3 .github/trial/helper.py linux
chmod +x release/*x64.AppImage; (APPIMAGE_EXTRACT_AND_RUN=1 ./release/New-*-linux-x64.AppImage > results/appimage.txt 2>&1 &) ; sleep 12; shot 6-appimage; ps aux | grep AppRun | head -3
pkill -f appimage_extracted; sleep 1
mkdir /tmp/p; tar -xzf release/New-*-linux-x64-portable.tar.gz -C /tmp/p; (/tmp/p/New/new-assistant > results/portable.txt 2>&1 &); sleep 10; ls -la /tmp/p/New; shot 7-portable
sudo apt-get install -y -qq rpm | tail -1; rpm -qpR release/*x64.rpm; rpm -qpl release/*x64.rpm
