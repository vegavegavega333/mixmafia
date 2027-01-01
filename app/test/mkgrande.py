# Chiavetta grande finta: solo il database Engine e l'elenco dei brani (i file li inventa grande.js). Uso: python3 mkgrande.py CARTELLA BRANI KB_PER_BRANO
import sqlite3, json, os, sys, zlib, struct, random
D, N, KB = sys.argv[1], int(sys.argv[2]), float(sys.argv[3]); os.makedirs(D, exist_ok=True); random.seed(7)
# genere atteso: [artisti], titoli, cartelle che non dicono niente
W = {
 'trapita': (['Sfera Ebbasta', 'Shiva, Geolier', 'Enny P, Guè', 'Enny P', 'Artie 5ive', 'Kid Yugi', 'MC Pao, Baby Kirua'], ['Notte %d', 'Milano %d (feat. ANNA)', 'Mc Drive %d (feat. Shiva)']),
 'trapusa': (['Future, Lil Uzi Vert', 'Travis Scott', 'Ken Carson', 'Gunna'], ['Money %d', 'Night %d']),
 'reggaeton': (['Bad Bunny', 'Feid, KAROL G', 'Daddy Yankee'], ['Noche %d', 'Perreo %d']),
 'dembow': (['El Alfa', 'Rochy RD'], ['Suave %d']),
 'funk': (['MC Ryan SP, DJ Oreia', 'DJ Nuovo da ZL', 'MC Sconosciuto %d', 'Novinho 011, DJ Ignoto', 'Tizio BR'], ['Senta pra mim %d', 'NÃO PARA NÃO %d', 'Ladrão de coração %d', 'Vai novinha %d']),
 'house': (['ANOTR', 'FISHER', 'Keinemusik'], ['Groove %d']),
 'techno': (['Charlotte de Witte', 'Amelie Lens'], ['Acid %d'])}
L = []; G = list(W)
for i in range(N):
    g = G[i % len(G)]; a, t = W[g]; ar = a[(i // len(G)) % len(a)]; ti = t[(i // len(G) // len(a)) % len(t)] % i; ar = ar % i if '%d' in ar else ar
    L.append(dict(dir='Musica %d/Cartella %d' % (i % 9, i % 140), name='%05d.mp3' % i, artist=ar, title=ti, gen=g, size=8000000 + i))
p = D + '/m.db'
if os.path.exists(p): os.remove(p)
c = sqlite3.connect(p); c.executescript('''CREATE TABLE Information (id INTEGER PRIMARY KEY, uuid TEXT); INSERT INTO Information VALUES (1,'usb');
CREATE TABLE Track (id INTEGER PRIMARY KEY, path TEXT, filename TEXT, title TEXT, artist TEXT, genre TEXT, bitrate INTEGER, length INTEGER, originDatabaseUuid TEXT, originTrackId INTEGER);
CREATE TABLE PerformanceData (trackId INTEGER PRIMARY KEY, trackData BLOB, overviewWaveFormData BLOB, beatData BLOB, quickCues BLOB);
CREATE TABLE Playlist (id INTEGER PRIMARY KEY, title TEXT, parentListId INTEGER, isPersisted BOOLEAN, nextListId INTEGER);
CREATE TABLE PlaylistEntity (id INTEGER PRIMARY KEY, listId INTEGER, trackId INTEGER, databaseUuid TEXT, nextEntityId INTEGER);''')
z = lambda b: struct.pack('>I', len(b)) + zlib.compress(b)
td = z(struct.pack('>d', 44100.0) + bytes(20)); m = lambda o, b: struct.pack('<dqii', o, b, 0, 0)
bd = z(struct.pack('>ddB', 44100.0, 9e6, 1) + struct.pack('>q', 2) + m(1000.0, 0) + m(1000.0 + 44100 * 60 / 128 * 400, 400) + struct.pack('>q', 0))
qc = z(struct.pack('>q', 1) + bytes([1]) + b'A' + struct.pack('>d', 44100.0 * 9) + bytes(4) + struct.pack('>d', 44100.0))
for i, x in enumerate(L, 1):
    c.execute('INSERT INTO Track VALUES (?,?,?,?,?,?,320,200,NULL,NULL)', (i, '../' + x['dir'] + '/' + x['name'], x['name'], x['title'], x['artist'], 'Music'))
    c.execute('INSERT INTO PerformanceData VALUES (?,?,?,?,?)', (i, td, os.urandom(int(KB * 1024)), bd, qc))
P = 60; e = 0
for k in range(P):
    c.execute('INSERT INTO Playlist VALUES (?,?,0,1,?)', (k + 1, 'Serata %d' % k, k + 2 if k + 1 < P else 0))
    ids = [j for j in range(k + 1, N + 1, P)]
    for q, j in enumerate(ids): e += 1; c.execute("INSERT INTO PlaylistEntity VALUES (?,?,?,'usb',?)", (e, k + 1, j, e + 1 if q + 1 < len(ids) else 0))
c.commit(); c.close(); json.dump(L, open(D + '/brani.json', 'w')); print(os.path.getsize(p) // 1000000, 'MB')
