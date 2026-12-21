#!/usr/bin/env python3
"""Pesi di Open-Unmix umxhq (vocals-b62c91ce.pth, zenodo.org/records/3370489) -> pesi.bin per tools/voice-net.c.
Il file è un vecchio pickle: si legge con un unpickler che accetta solo tensori, mai con torch.load.
Uscita: medie e scale d'ingresso (float32), poi ogni matrice a 8 bit con una scala per riga e i termini noti float32.
Le normalizzazioni (batch norm, scala d'uscita) sono già dentro le matrici. Uso: python3 -I pack-net.py file.pth pesi.bin"""
import collections, pickle, struct, sys
import numpy as np
def read(path):
    f = open(path, 'rb'); st = {}
    class U(pickle.Unpickler):
        def find_class(self, mod, n):
            if (mod, n) == ('collections', 'OrderedDict'): return collections.OrderedDict
            if (mod, n) == ('torch._utils', '_rebuild_tensor_v2'): return lambda s, off, size, stride, *a: (s, off, size, stride)
            if mod == 'torch' and n in ('FloatStorage', 'LongStorage'): return n
            raise pickle.UnpicklingError(f'non ammesso: {mod}.{n}')
        def persistent_load(self, p): st[p[2]] = p[1]; return p[2]
    for _ in range(3): U(f).load()
    raw, keys, data = U(f).load(), U(f).load(), {}
    for k in keys:
        n = struct.unpack('<q', f.read(8))[0]; t = np.dtype('<f4' if st[k] == 'FloatStorage' else '<i8'); data[k] = np.frombuffer(f.read(n * t.itemsize), t)
    return {k: np.lib.stride_tricks.as_strided(data[s][off:], size, [x * data[s].itemsize for x in stride]).astype(np.float64) for k, (s, off, size, stride) in raw.items()}
d = read(sys.argv[1]); out = []
def mat(W, b):
    s = np.abs(W).max(1) / 127; s[s == 0] = 1; q = np.round(W / s[:, None]).astype(np.int8)
    out.extend([s.astype('<f4').tobytes(), b.astype('<f4').tobytes(), q.tobytes(), b'\0' * (-q.size % 4)])
def bn(W, n):
    g = d[n + '.weight'] / np.sqrt(d[n + '.running_var'] + 1e-5); return W * g[:, None], d[n + '.bias'] - g * d[n + '.running_mean']
out += [d['input_mean'].astype('<f4').tobytes(), d['input_scale'].astype('<f4').tobytes()]
mat(*bn(d['fc1.weight'], 'bn1'))
for l in range(3):
    for r in ('', '_reverse'):
        mat(d[f'lstm.weight_ih_l{l}{r}'], d[f'lstm.bias_ih_l{l}{r}'] + d[f'lstm.bias_hh_l{l}{r}']); U = d[f'lstm.weight_hh_l{l}{r}']; mat(U, np.zeros(len(U)))
mat(*bn(d['fc2.weight'], 'bn2'))
W, b = bn(d['fc3.weight'], 'bn3'); os, om = np.tile(d['output_scale'], 2), np.tile(d['output_mean'], 2); mat(W * os[:, None], b * os + om)
open(sys.argv[2], 'wb').write(b''.join(out)); print(sum(map(len, out)), 'byte')
