import base64, json, subprocess, sys, time, os
kind = sys.argv[1]
if kind == 'linux':
    cmd = ['python3', 'resources/helpers/linux.py', str(os.getpid()), 'none', '560', '760']
else:
    cmd = ['/Applications/New.app/Contents/MacOS/new-helper', str(os.getpid())]
import shutil
if kind == 'linux':
    shutil.copy('resources/helpers/linux.py', '/tmp/helper.py'); cmd[1] = '/tmp/helper.py'
p = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
n = 0
def call(c, **a):
    global n; n += 1
    p.stdin.write(f'{n} {c} {base64.b64encode(json.dumps(a).encode()).decode()}\n'); p.stdin.flush()
    audio = 0; t = time.time()
    while True:
        line = p.stdout.readline()
        if not line: return print(c, 'HELPER DIED')
        x = line.split()
        if x[0] == 'audio': audio += 1; continue
        if x[0] in ('ok', 'err') and x[1] == str(n):
            print(c, x[0], base64.b64decode(x[2]).decode()[:700], f'{time.time()-t:.2f}s', 'audio', audio); return json.loads(base64.b64decode(x[2]))
        print('EVENT', line.strip()[:60])
if kind == 'mac': call('overlay', screen=0)
call('microphones'); v = call('voices')
wav = '/tmp/t.wav'
call('synthesize', text="Hello there, this is New.", voice=(v or [{'name': ''}])[0]['name'], path=wav)
print(os.path.getsize(wav) if os.path.exists(wav) else 'no file')
call('openSound', path=wav); call('playSound', **{'from': 0.5}); time.sleep(0.5); call('pauseSound'); call('playSound', **{'from': 1.0}); time.sleep(3)
call('cursor'); call('move', x=300, y=300, ms=200); call('cursor'); call('elements', withText=True)
call('keys', keys='ctrl+a'); call('keys', keys='nope'); call('type', text='12+30\n', msPerKey=10); time.sleep(1); call('elements', withText=True)
if kind == 'linux':
    five = next((e for e in call('elements', withText=False)['elements'] if e['name'] == '5'), None); print('FIVE', five)
    if five:
        call('move', x=five['x'], y=five['y'], ms=100); call('click', button='left', count=1); time.sleep(0.5)
        subprocess.run(['import', '-window', 'root', 'results/8-clicked-five.png'])
call('launch', target='calc'); call('nope')
call('record', id=''); time.sleep(1); call('cursor'); call('stopRecording')
p.stdin.close(); print('exit', p.wait(5))
