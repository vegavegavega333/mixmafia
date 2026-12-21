# Chiavetta finta con cartelle dentro cartelle: Engine DJ, rekordbox e Serato, ordine diverso da quello alfabetico,
# due file con lo stesso nome in cartelle diverse. Uso: python3 mktree.py /tmp/tree/MIXKEY
import sqlite3, struct, wave, math, os, shutil, sys
U = sys.argv[1]; shutil.rmtree(U, ignore_errors=True)
def wav(rel, hz, secs=12):
    p = os.path.join(U, rel); os.makedirs(os.path.dirname(p), exist_ok=True); sr = 11025
    with wave.open(p, 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr)
        w.writeframes(b''.join(struct.pack('<h', int(20000 * math.exp(-((i % int(sr * 60 / hz)) / sr) * 18) * math.sin(i * .05))) for i in range(sr * secs)))
wav('Musica/Trap/a.wav', 140); wav('Musica/Trap/ITA/b.wav', 142); wav('Musica/Reggaeton/a.wav', 96, 13); wav('Musica/Reggaeton/c.wav', 98); wav('Fuori/solo cartella.wav', 124)
# ---- Engine
d = U + '/Engine Library/Database2'; os.makedirs(d); c = sqlite3.connect(d + '/m.db')
c.executescript('''CREATE TABLE Information (id INTEGER PRIMARY KEY, uuid TEXT);
CREATE TABLE Track (id INTEGER PRIMARY KEY, path TEXT, filename TEXT, title TEXT, artist TEXT, originDatabaseUuid TEXT, originTrackId INTEGER);
CREATE TABLE Playlist (id INTEGER PRIMARY KEY, title TEXT, parentListId INTEGER, isPersisted BOOLEAN, nextListId INTEGER, lastEditTime DATETIME, isExplicitlyExported BOOLEAN);
CREATE TABLE PlaylistEntity (id INTEGER PRIMARY KEY, listId INTEGER, trackId INTEGER, databaseUuid TEXT, nextEntityId INTEGER, membershipReference INTEGER);
INSERT INTO Information VALUES (1,'usb');''')
for i, (p, o) in enumerate([('Trap/a.wav', 71), ('Trap/ITA/b.wav', 72), ('Reggaeton/a.wav', 73), ('Reggaeton/c.wav', 74)], 1):
    c.execute('INSERT INTO Track VALUES (?,?,?,?,?,?,?)', (i, '../Musica/' + p, p.split('/')[-1], None, None, 'pc', o))
# Serate > (Zeta, Estate / Beta > Notte, Alfa); "Trap / Drill" ha la barra nel nome; Warmup sta prima di Serate
for r in [(1, 'Serate', 0, 0), (2, 'Warmup', 0, 1), (3, 'Alfa', 1, 0), (4, 'Zeta', 1, 5), (5, 'Estate / Beta', 1, 3), (6, 'Notte', 5, 0), (7, 'Trap / Drill', 0, 2)]:
    c.execute('INSERT INTO Playlist VALUES (?,?,?,1,?,0,0)', r)
for r in [(1, 2, 1, 'usb', 2), (2, 2, 3, 'usb', 0), (3, 3, 74, 'pc', 4), (4, 3, 71, 'pc', 0), (5, 4, 2, 'usb', 0), (6, 6, 4, 'usb', 0), (7, 7, 3, 'usb', 0), (8, 5, 2, 'usb', 0)]:
    c.execute('INSERT INTO PlaylistEntity VALUES (?,?,?,?,?,0)', r)
# resti di playlist non più salvate: non si devono vedere
c.execute("INSERT INTO Playlist VALUES (8,'Resto',0,0,7,0,0)"); c.execute("INSERT INTO Playlist VALUES (9,'Resto figlio',8,0,0,0,0)")
c.commit(); c.close()
# ---- rekordbox (export.pdb)
PS = 4096
def s(t): b = t.encode('latin1'); return bytes([((len(b) + 1) << 1) | 1]) + b
def page(idx, typ, nxt, rows):
    p = bytearray(PS); struct.pack_into('<IIII', p, 0, 0, idx, typ, nxt); h = 0x28; n = len(rows); p[0x18] = n; p[0x1b] = 0x24; struct.pack_into('<H', p, 0x22, n)
    for i, r in enumerate(rows):
        base = PS - (i // 16) * 0x24; struct.pack_into('<H', p, base - (6 + 2 * (i % 16)), h - 0x28)
        struct.pack_into('<H', p, base - 4, struct.unpack_from('<H', p, base - 4)[0] | 1 << (i % 16)); p[h:h + len(r)] = r; h += len(r)
    return bytes(p)
def track(id, title, path):
    st = [''] * 21; st[17] = title; st[19] = path.split('/')[-1]; st[20] = path; head = bytearray(0x5e + 42); struct.pack_into('<I', head, 0x48, id); body = b''
    for i, x in enumerate(st): struct.pack_into('<H', head, 0x5e + i * 2, len(head) + len(body)); body += s(x)
    return bytes(head) + body
plt = lambda parent, sort, id, folder, name: struct.pack('<IIIII', parent, 0, sort, id, int(folder)) + s(name)
pg = [page(1, 0, 2, [track(1, 'RB Trap A', '/Musica/Trap/a.wav'), track(2, 'RB Reg A', '/Musica/Reggaeton/a.wav')]),
      page(2, 7, 3, [plt(0, 1, 10, 1, 'Club'), plt(10, 0, 11, 1, '2026'), plt(11, 0, 12, 0, 'Dicembre'), plt(0, 0, 13, 0, 'Prima')]),
      page(3, 8, 4, [struct.pack('<III', 1, 2, 12), struct.pack('<III', 2, 1, 12), struct.pack('<III', 1, 1, 13)])]
h = bytearray(PS); struct.pack_into('<IIIIIII', h, 0, 0, PS, 3, 4, 0, 1, 0)
for i, t in enumerate([(0, 0, 1, 1), (7, 0, 2, 2), (8, 0, 3, 3)]): struct.pack_into('<IIII', h, 28 + i * 16, *t)
os.makedirs(U + '/PIONEER/rekordbox'); open(U + '/PIONEER/rekordbox/export.pdb', 'wb').write(bytes(h) + b''.join(pg))
# ---- Serato
os.makedirs(U + '/_Serato_/Subcrates')
def crate(name, paths):
    tag = lambda t, b: t + struct.pack('>I', len(b)) + b
    open(U + '/_Serato_/Subcrates/' + name + '.crate', 'wb').write(tag(b'vrsn', '1.0'.encode('utf-16-be')) + b''.join(tag(b'otrk', tag(b'ptrk', p.encode('utf-16-be'))) for p in paths))
crate('Trap', ['Musica/Trap/a.wav']); crate('Trap%%Ita%%Nuove', ['Musica/Trap/ITA/b.wav'])
