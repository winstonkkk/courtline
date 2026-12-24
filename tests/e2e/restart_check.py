"""
tests/e2e/restart_check.py
Checks persistence after a restart: after a comment, a
favourite and a booking are added, stopping the server and running only
"npm start" again keeps all three. Uses its own test database.
Usage (in the project folder, MongoDB running): python3 tests/e2e/restart_check.py
"""
import json, os, re, signal, subprocess, sys, time, urllib.request
from http.cookiejar import CookieJar

DB = os.environ.get('RESTART_DB', 'mongodb://127.0.0.1:27017/courtline_restart')
PORT = os.environ.get('RESTART_PORT', '3200')
BASE = f'http://127.0.0.1:{PORT}/api'
NPM = 'npm.cmd' if os.name == 'nt' else 'npm'
if re.search(r'/courtline(\?|$)', DB):
    raise SystemExit('Refusing to use the demo database. Pick another database name.')
env = {**os.environ, 'MONGODB_URI': DB, 'PORT': PORT}
jar = CookieJar()
web = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))
results = []

def call(method, path, body=None):
    req = urllib.request.Request(BASE + path, method=method, data=None if body is None else json.dumps(body).encode(),
                                 headers={'Content-Type': 'application/json', 'X-Requested-With': 'Courtline'})
    try:
        with web.open(req) as res:
            text = res.read().decode()
            return res.status, (json.loads(text) if text else None)
    except urllib.error.HTTPError as err:
        return err.code, None

def start():
    proc = subprocess.Popen([NPM, 'start'], env=env, stdout=subprocess.DEVNULL, stderr=subprocess.STDOUT,
                            start_new_session=(os.name != 'nt'))
    for _ in range(120):
        try:
            urllib.request.urlopen(f'http://127.0.0.1:{PORT}/', timeout=1)
            return proc
        except Exception:
            time.sleep(0.5)
    raise SystemExit('server did not start')

def stop(proc):
    if os.name == 'nt':
        subprocess.run(['taskkill', '/PID', str(proc.pid), '/T', '/F'], capture_output=True)
    else:
        os.killpg(proc.pid, signal.SIGINT)
    proc.wait(timeout=20)

def check(name, ok):
    results.append(ok)
    print(('PASS ' if ok else 'FAIL ') + name, flush=True)

# First run: same steps as a fresh unzip (import, then start).
subprocess.run([NPM, 'run', 'import', '--', '--fresh'], env=env, check=True, stdout=subprocess.DEVNULL)
server = start()
call('POST', '/auth/login', {'username': 'user1', 'password': 'demo-user', 'mode': 'user'})
venue = call('GET', '/venues/siu-sai-wan-sports-centre')[1]
event = next(e for e in venue['events'] if e['placesLeft'] > 0 and e['status'] != 'ended')
stamp = str(int(time.time()))
check('add a comment', call('POST', '/venues/siu-sai-wan-sports-centre/comments', {'body': f'Restart check {stamp}'})[0] == 201)
check('add a favourite', call('PUT', f"/me/favourites/{venue['venue']['id']}")[0] == 200)
check('book a place', call('POST', f"/events/{event['id']}/booking")[0] == 201)
stop(server)

# Starting again later: only "npm start".
server = start()
call('POST', '/auth/login', {'username': 'user1', 'password': 'demo-user', 'mode': 'user'})
comments = call('GET', '/venues/siu-sai-wan-sports-centre/comments')[1]['comments']
check('comment kept after restart', any(stamp in c['body'] for c in comments))
check('favourite kept after restart', any(v['id'] == venue['venue']['id'] for v in call('GET', '/me/favourites')[1]['venues']))
check('booking kept after restart', any(b['event']['id'] == event['id'] for b in call('GET', '/me/bookings')[1]['bookings']))
stop(server)
print(f'{sum(results)}/{len(results)} restart checks passed')
sys.exit(0 if all(results) else 1)
