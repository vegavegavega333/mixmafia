#!/usr/bin/env python3
# Due case vere in un computer solo: ogni "casa" ha un PC (netns mmpA, mmpB) dietro il suo router (mmrA, mmrB) con NAT di Linux, e in mezzo
# una internet finta con ritardo, banda, perdite e cadute. Qui fuori, su 203.0.113.1, stanno i server di prova e uno STUN.
# Lo usa reti-e2e.mjs. Serve root, iproute2 e iptables. Comandi da stdin, una riga JSON l'uno, risposta "ok":
#   {"casa":"A","ms":20,"jit":5,"loss":0.01,"up":10,"down":50,"coda":0.2}   banda in Mbit/s, coda del router in secondi
#   {"casa":"A","giu":true}                    rete staccata, senza avviso
#   {"casa":"A","nat":"cono|aperto|simmetrico|solotcp","ip":"198.51.100.77"}   router (e indirizzo) nuovo
import ctypes, fcntl, heapq, json, os, random, select, socket, struct, subprocess, sys, time

libc = ctypes.CDLL(None, use_errno=True)
run = lambda *c, ok=False: subprocess.run(c, check=not ok, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL if ok else None)
def ns(n, *c, ok=False): run('ip', 'netns', 'exec', n, *c, ok=ok)
def clean():
    for n in ('mmpA', 'mmpB', 'mmrA', 'mmrB'): run('ip', 'netns', 'del', n, ok=True)
def tun(name, where=None):
    me = os.open('/proc/self/ns/net', os.O_RDONLY)
    if where:
        f = os.open('/run/netns/' + where, os.O_RDONLY)
        if libc.setns(f, 0x40000000): raise OSError('setns')
        os.close(f)
    fd = os.open('/dev/net/tun', os.O_RDWR | os.O_NONBLOCK); fcntl.ioctl(fd, 0x400454ca, struct.pack('16sH', name.encode(), 0x1001))   # IFF_TUN | IFF_NO_PI
    libc.setns(me, 0x40000000); os.close(me); return fd

class Casa:
    def __init__(s, k, ip):
        s.k, s.ip, s.p, s.r = k, ip, 'mmp' + k, 'mmr' + k; s.ms, s.jit, s.loss, s.up, s.down, s.coda, s.giu = 1, 0, 0, 0, 0, .25, False; s.fu = s.fd = s.lu = s.ld = 0; s.n = [0, 0, 0]
        run('ip', 'netns', 'add', s.p); run('ip', 'netns', 'add', s.r); run('ip', '-n', s.p, 'link', 'add', 'lan', 'type', 'veth', 'peer', 'name', 'lan', 'netns', s.r)
        for n, a in ((s.p, '192.168.1.10/24'), (s.r, '192.168.1.1/24')):
            run('ip', '-n', n, 'link', 'set', 'lo', 'up'); run('ip', '-n', n, 'addr', 'add', a, 'dev', 'lan'); run('ip', '-n', n, 'link', 'set', 'lan', 'up')
        run('ip', '-n', s.p, 'route', 'add', 'default', 'via', '192.168.1.1'); ns(s.r, 'sh', '-c', 'echo 1 > /proc/sys/net/ipv4/ip_forward')
        s.fdn = tun('wan', s.r); s.wan(ip); s.nat('cono')
    def wan(s, ip): s.ip = ip; run('ip', '-n', s.r, 'addr', 'flush', 'dev', 'wan'); run('ip', '-n', s.r, 'addr', 'add', ip + '/32', 'dev', 'wan'); run('ip', '-n', s.r, 'link', 'set', 'wan', 'up'); run('ip', '-n', s.r, 'route', 'replace', 'default', 'dev', 'wan')
    def nat(s, t):
        r = lambda *a: ns(s.r, 'iptables', *a)
        for c in (('-t', 'nat', '-F'), ('-F',), ('-A', 'INPUT', '-i', 'wan', '-j', 'DROP')): r(*c)
        r('-A', 'FORWARD', '-i', 'wan', '-m', 'conntrack', '--ctstate', 'ESTABLISHED,RELATED' + (',NEW' if t == 'aperto' else ''), '-j', 'ACCEPT'); r('-A', 'FORWARD', '-i', 'wan', '-j', 'DROP')
        if t == 'solotcp': r('-I', 'FORWARD', '-p', 'udp', '-j', 'DROP')
        if t == 'aperto': r('-t', 'nat', '-A', 'PREROUTING', '-i', 'wan', '-p', 'udp', '-j', 'DNAT', '--to-destination', '192.168.1.10')
        r('-t', 'nat', '-A', 'POSTROUTING', '-o', 'wan', '-j', 'MASQUERADE', *(['--random-fully'] if t == 'simmetrico' else []))

def stun(sock):   # risponde solo "ti vedo da questo indirizzo"
    d, a = sock.recvfrom(2048)
    if len(d) < 20 or d[:2] != b'\0\1': return
    x = struct.pack('!HHBBH', 0x20, 8, 0, 1, a[1] ^ 0x2112) + bytes(p ^ q for p, q in zip(socket.inet_aton(a[0]), b'\x21\x12\xa4\x42')); sock.sendto(b'\1\1' + struct.pack('!H', len(x)) + d[4:20] + x, a)

clean(); run('ip', 'link', 'del', 'mmnet', ok=True); rete = tun('mmnet'); run('ip', 'addr', 'add', '203.0.113.1/32', 'dev', 'mmnet'); run('ip', 'link', 'set', 'mmnet', 'up'); run('ip', 'route', 'add', '198.51.100.0/24', 'dev', 'mmnet')
case = {'A': Casa('A', '198.51.100.10'), 'B': Casa('B', '198.51.100.20')}; S = []
for port in (19302, 3478): u = socket.socket(socket.AF_INET, socket.SOCK_DGRAM); u.bind(('203.0.113.1', port)); S.append(u)
q, n, buf = [], 0, b''; ep = select.epoll(); os.set_blocking(0, False)
for f in [rete, 0] + [c.fdn for c in case.values()] + [s.fileno() for s in S]: ep.register(f, select.EPOLLIN)
print('pronta', flush=True)

def passa(d, da):
    global n
    if len(d) < 20 or d[0] >> 4 != 4: return
    a = next((c for c in case.values() if c.ip == socket.inet_ntoa(d[16:20])), None); t = time.monotonic(); l = len(d) * 8e-6
    if da is None and a is None: return
    if da and (da.giu or random.random() < da.loss): da.n[2] += 1; return
    if a and (a.giu or random.random() < a.loss): a.n[2] += 1; return
    if da:   # salita di chi manda, poi il viaggio; i pacchetti restano in ordine, come quasi sempre su internet
        if da.up:
            if da.fu - t > da.coda: da.n[2] += 1; return
            t = da.fu = max(t, da.fu) + l / da.up
        t = da.lu = max(da.lu, t + (da.ms + random.random() * da.jit) / 1000); da.n[0] += len(d)
    if a:
        if a.down:
            if a.fd - t > a.coda: a.n[2] += 1; return
            t = a.fd = max(t, a.fd) + l / a.down
        t = a.ld = max(a.ld, t + (a.ms + random.random() * a.jit) / 1000); a.n[1] += len(d)
    n += 1; heapq.heappush(q, (t, n, a.fdn if a else rete, d, a))

try:
    while True:
        w = max(0, q[0][0] - time.monotonic()) if q else 1
        for f, _ in ep.poll(w):
            if f == 0:
                x = os.read(0, 65536)
                if not x: raise SystemExit
                buf += x
                while b'\n' in buf:
                    r, buf = buf.split(b'\n', 1); o = json.loads(r); c = case.get(o.pop('casa', None))
                    if c:
                        if 'ip' in o: c.wan(o.pop('ip')); ns(c.r, 'conntrack', '-F', ok=True)
                        if 'nat' in o: c.nat(o.pop('nat'))
                        c.__dict__.update(o)
                    print(json.dumps({k: c.n for k, c in case.items()}), flush=True)
                continue
            s = next((s for s in S if s.fileno() == f), None)
            if s: stun(s); continue
            da = next((c for c in case.values() if c.fdn == f), None)
            for _ in range(64):
                try: passa(os.read(f, 65536), da)
                except BlockingIOError: break
        t = time.monotonic()
        while q and q[0][0] <= t:
            _, _, f, d, a = heapq.heappop(q)
            if a and a.giu: continue
            try: os.write(f, d)
            except OSError: pass
finally: clean()
