// Riconosce le parti di un brano (intro, strofa, ritornello...) e dove cambiano, beat per beat, con la rete LinkSeg (net/NOTICE.md).
// Il grafo della rete arriva già semplificato da tools/pack-parts.py: qui c'è un piccolo esecutore, con convoluzioni e matrici in WebAssembly.
var PartsNet = (function () {
  let G = null, W = null, H = 0;
  const prod = (s) => { let p = 1; for (const x of s) p *= x; return p; };
  const T = (d, s) => ({ d, s });
  const strides = (s) => { const r = new Array(s.length); let p = 1; for (let i = s.length - 1; i >= 0; i--) { r[i] = p; p *= s[i]; } return r; };
  const ax = (a, n) => a < 0 ? a + n : a;
  function room(floats) { const need = H + floats * 4 + 64, m = W.memory; if (m.buffer.byteLength < need) m.grow(Math.ceil((need - m.buffer.byteLength) / 65536)); return new Float32Array(m.buffer); }
  // operazioni a due ingressi con adattamento delle forme. "f" lavora una riga intera: una funzione per operazione, così il ciclo resta veloce
  function bin(f) {
    return (A, B) => {
      const n = Math.max(A.s.length, B.s.length), a = Array(n - A.s.length).fill(1).concat(A.s), b = Array(n - B.s.length).fill(1).concat(B.s), s = a.map((x, i) => x === 1 ? b[i] : x), N = prod(s);
      const o = A.d instanceof Float32Array || B.d instanceof Float32Array ? new Float32Array(N) : new Float64Array(N), x = A.d, y = B.d;
      if (!n || a.join() === b.join()) { f(x, 0, 1, y, 0, 1, o, 0, N); return T(o, s); }
      if (y.length === 1) { f(x, 0, 1, y, 0, 0, o, 0, N); return T(o, s); }
      if (x.length === 1) { f(x, 0, 0, y, 0, 1, o, 0, N); return T(o, s); }
      const sa = strides(a).map((v, i) => a[i] === 1 ? 0 : v), sb = strides(b).map((v, i) => b[i] === 1 ? 0 : v), L = s[n - 1], da = sa[n - 1], db = sb[n - 1], c = new Array(n).fill(0);
      for (let k = 0, i = 0, j = 0; k < N; k += L) {
        f(x, i, da, y, j, db, o, k, L);
        for (let z = n - 2; z >= 0; z--) { i += sa[z]; j += sb[z]; if (++c[z] < s[z]) break; i -= sa[z] * s[z]; j -= sb[z] * s[z]; c[z] = 0; }
      }
      return T(o, s);
    };
  }
  const un = (f) => (A) => { const n = A.d.length, o = new Float32Array(n), x = A.d; for (let i = 0; i < n; i++) o[i] = f(x[i]); return T(o, A.s); };
  // si toglie dal calcolo ogni asse che resta attaccato al precedente: i blocchi contigui si copiano interi
  function transpose(A, perm) {
    if (A.d instanceof Float32Array) {
      const st = strides(A.s), s = [], p = []; for (const q of perm) { if (A.s[q] === 1) continue; const k = p.length - 1; if (k >= 0 && p[k] === st[q] * A.s[q]) { s[k] *= A.s[q]; p[k] = st[q]; } else { s.push(A.s[q]); p.push(st[q]); } }
      while (s.length < 4) { s.unshift(1); p.unshift(0); }
      if (s.length === 4) {
        const x = A.d, o = new Float32Array(x.length), [a, b, c, d] = s, [pa, pb, pc, pd] = p; let k = 0;
        for (let i = 0; i < a; i++) for (let j = 0; j < b; j++) for (let l = 0; l < c; l++) { let u = i * pa + j * pb + l * pc; if (pd === 1) { o.set(x.subarray(u, u + d), k); k += d; } else for (let q = 0; q < d; q++, u += pd) o[k++] = x[u]; }
        return T(o, perm.map(q => A.s[q]));
      }
    }
    const n = A.s.length, s = perm.map(p => A.s[p]), st = strides(A.s), p = perm.map(q => st[q]), N = A.d.length, o = new A.d.constructor(N), c = new Array(n).fill(0), L = s[n - 1], dl = p[n - 1], x = A.d;
    for (let k = 0, i = 0; k < N; k += L) { for (let q = 0, u = i; q < L; q++, u += dl) o[k + q] = x[u]; for (let z = n - 2; z >= 0; z--) { i += p[z]; if (++c[z] < s[z]) break; i -= p[z] * s[z]; c[z] = 0; } }
    return T(o, s);
  }
  function reduce(kind) {
    return (A, axT, at) => {
      const n = A.s.length, axes = (axT ? Array.from(axT.d) : at.axes || A.s.map((_, i) => i)).map(a => ax(a, n)), on = A.s.map((_, i) => axes.includes(i)), s1 = A.s.map((x, i) => on[i] ? 1 : x), st = strides(s1).map((v, i) => on[i] ? 0 : v);
      const o = new Float64Array(prod(s1)).fill(kind === 'prod' ? 1 : 0), N = A.d.length, L = n ? A.s[n - 1] : 1, dl = n ? st[n - 1] : 0, c = new Array(n).fill(0), x = A.d;
      for (let k = 0, i = 0; k < N; k += L) {
        for (let q = 0, u = i; q < L; q++, u += dl) { const v = x[k + q]; if (kind === 'prod') o[u] *= v; else o[u] += kind === 'l2' ? v * v : v; }
        for (let z = n - 2; z >= 0; z--) { i += st[z]; if (++c[z] < A.s[z]) break; i -= st[z] * A.s[z]; c[z] = 0; }
      }
      const cnt = N / o.length; if (kind === 'mean') for (let i = 0; i < o.length; i++) o[i] /= cnt; if (kind === 'l2') for (let i = 0; i < o.length; i++) o[i] = Math.sqrt(o[i]);
      return T(A.d instanceof Float32Array ? Float32Array.from(o) : o, at.keepdims ? s1 : A.s.filter((_, i) => !on[i]));
    };
  }
  function matmul(A, B) {
    const a = A.s.length, b = B.s.length, n = A.s[a - 2], m = A.s[a - 1], p = B.s[b - 1], ba = prod(A.s.slice(0, a - 2)), bb = prod(B.s.slice(0, b - 2)), K = Math.max(ba, bb), o = new Float32Array(K * n * p);
    const M = room(n * m + m * p + n * p), h = H / 4, hb = h + n * m, ho = hb + m * p;
    for (let k = 0; k < K; k++) {
      if (ba > 1 || !k) M.set(A.d.subarray(ba > 1 ? k * n * m : 0, (ba > 1 ? k * n * m : 0) + n * m), h);
      if (bb > 1 || !k) M.set(B.d.subarray(bb > 1 ? k * m * p : 0, (bb > 1 ? k * m * p : 0) + m * p), hb);
      W.matmul(h * 4, hb * 4, n, m, p, ho * 4); o.set(M.subarray(ho, ho + n * p), k * n * p);
    }
    return T(o, (ba >= bb ? A.s : B.s).slice(0, -2).concat([n, p]));
  }
  function conv(X, K, B, at) {
    const [N, ci, h, w] = X.s, co = K.s[0], k = K.s[2], d = at.dilations[0], p = at.pads[0], ph = h + 2 * p, pw = w + 2 * p, oh = ph - d * (k - 1), ow = pw - d * (k - 1), nI = ci * ph * pw, nW = K.d.length, nO = co * oh * ow;
    const M = room(nI + nW + co + nO), hi = H / 4, hw = hi + nI, hb = hw + nW, ho = hb + co, o = new Float32Array(N * nO);
    M.set(K.d, hw); M.set(B.d, hb); M.fill(0, hi, hi + nI);
    for (let n = 0; n < N; n++) {
      for (let c = 0; c < ci; c++) for (let y = 0; y < h; y++) { const s = ((n * ci + c) * h + y) * w; M.set(X.d.subarray(s, s + w), hi + (c * ph + y + p) * pw + p); }
      W.conv(hi * 4, ci, ph, pw, hw * 4, hb * 4, co, k, d, ho * 4); o.set(M.subarray(ho, ho + nO), n * nO);
    }
    return T(o, [N, co, oh, ow]);
  }
  function reshape(A, s) { s = Array.from(s).map((x, i) => x === 0 ? A.s[i] : x); const k = s.indexOf(-1); if (k >= 0) { s[k] = 1; s[k] = A.d.length / prod(s); } return T(A.d, s); }
  function slice(A, st, en, axs, stp) {
    const n = A.s.length, b = new Array(n).fill(0), e = A.s.slice(), q = new Array(n).fill(1);
    for (let i = 0; i < st.d.length; i++) { const a = ax(axs ? axs.d[i] : i, n), L = A.s[a], p = stp ? stp.d[i] : 1; if (p < 0) throw new Error('slice'); const f = (v) => Math.max(0, Math.min(L, v < 0 ? v + L : v)); b[a] = f(st.d[i]); e[a] = f(en.d[i]); q[a] = p; }
    const s = b.map((x, i) => Math.max(0, Math.ceil((e[i] - x) / q[i]))), N = prod(s), o = new A.d.constructor(N), sa = strides(A.s), c = new Array(n).fill(0), base = b.reduce((v, x, i) => v + x * sa[i], 0);
    for (let k = 0, i = base; k < N; k++) { o[k] = A.d[i]; for (let z = n - 1; z >= 0; z--) { i += sa[z] * q[z]; if (++c[z] < s[z]) break; i -= sa[z] * q[z] * s[z]; c[z] = 0; } }
    return T(o, s);
  }
  function erf(x) { const s = x < 0 ? -1 : 1; x = Math.abs(x); const t = 1 / (1 + 0.3275911 * x); return s * (1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x)); }
  const DIV = bin((x, u, p, y, v, q, o, k, L) => { for (let i = 0; i < L; i++, u += p, v += q) o[k + i] = x[u] / y[v]; });
  const IDIV = bin((x, u, p, y, v, q, o, k, L) => { for (let i = 0; i < L; i++, u += p, v += q) o[k + i] = Math.trunc(x[u] / y[v]); }); // tra interi si tronca
  const OPS = {
    Add: bin((x, u, p, y, v, q, o, k, L) => { for (let i = 0; i < L; i++, u += p, v += q) o[k + i] = x[u] + y[v]; }),
    Sub: bin((x, u, p, y, v, q, o, k, L) => { for (let i = 0; i < L; i++, u += p, v += q) o[k + i] = x[u] - y[v]; }),
    Mul: bin((x, u, p, y, v, q, o, k, L) => { for (let i = 0; i < L; i++, u += p, v += q) o[k + i] = x[u] * y[v]; }),
    Pow: bin((x, u, p, y, v, q, o, k, L) => { for (let i = 0; i < L; i++, u += p, v += q) o[k + i] = Math.pow(x[u], y[v]); }),
    Div: (A, B) => A.d instanceof Float32Array || B.d instanceof Float32Array ? DIV(A, B) : IDIV(A, B),
    Sqrt: un(Math.sqrt), Exp: un(Math.exp), Abs: un(Math.abs), Erf: un(erf), Reciprocal: un(x => 1 / x), Sigmoid: un(x => 1 / (1 + Math.exp(-x))),
    Elu: (A) => { const n = A.d.length, x = A.d, o = new Float32Array(n); for (let i = 0; i < n; i++) { const v = x[i]; o[i] = v < 0 ? Math.exp(v) - 1 : v; } return T(o, A.s); }, LeakyRelu: (A, at) => un(x => x < 0 ? x * at.alpha : x)(A),
    Clip: (A, lo, hi) => { const a = lo ? lo.d[0] : -Infinity, b = hi ? hi.d[0] : Infinity; return un(x => x < a ? a : x > b ? b : x)(A); },
    Cast: (A) => T(Float32Array.from(A.d), A.s), Shape: (A) => T(Float64Array.from(A.s), [A.s.length]),
    BatchNormalization: (X, g, b, m, v, at) => { const s = g.d[0] / Math.sqrt(v.d[0] + at.epsilon), q = b.d[0] - m.d[0] * s; return un(x => x * s + q)(X); }, // un solo canale
    LayerNormalization: (X, g, b, at) => { const L = X.s[X.s.length - 1], o = new Float32Array(X.d.length), x = X.d; for (let k = 0; k < x.length; k += L) { let m = 0, v = 0; for (let i = 0; i < L; i++) m += x[k + i]; m /= L; for (let i = 0; i < L; i++) v += (x[k + i] - m) ** 2; v = 1 / Math.sqrt(v / L + at.epsilon); for (let i = 0; i < L; i++) o[k + i] = (x[k + i] - m) * v * g.d[i] + b.d[i]; } return T(o, X.s); },
    Conv: conv, MatMul: matmul,
    Gemm: (A, B, C, at) => OPS.Add(matmul(A, at.transB ? transpose(B, [1, 0]) : B), C),
    Einsum: (A, B, at) => at.equation === 'bhid,bhjd->bhij' ? matmul(A, transpose(B, [0, 1, 3, 2])) : matmul(A, B),
    MaxPool: (X, at) => { const [N, C, h, w] = X.s, [kh, kw] = at.kernel_shape, oh = h / kh | 0, ow = w / kw | 0, o = new Float32Array(N * C * oh * ow), x = X.d; let k = 0; for (let n = 0; n < N * C; n++) for (let y = 0; y < oh; y++) for (let z = 0; z < ow; z++) { let m = -Infinity; for (let a = 0; a < kh; a++) for (let b = 0; b < kw; b++) { const v = x[(n * h + y * kh + a) * w + z * kw + b]; if (v > m) m = v; } o[k++] = m; } return T(o, [N, C, oh, ow]); },
    Gather: (A, I) => { const L = prod(A.s.slice(1)), o = new A.d.constructor(I.d.length * L); I.d.forEach((v, i) => o.set(A.d.subarray(ax(v, A.s[0]) * L, (ax(v, A.s[0]) + 1) * L), i * L)); return T(o, I.s.concat(A.s.slice(1))); },
    Unsqueeze: (A, X) => { const n = A.s.length + X.d.length, s = new Array(n).fill(0); for (const a of X.d) s[ax(a, n)] = 1; let k = 0; for (let i = 0; i < n; i++) if (!s[i]) s[i] = A.s[k++]; return T(A.d, s); },
    Squeeze: (A, X) => { const q = Array.from(X.d).map(a => ax(a, A.s.length)); return T(A.d, A.s.filter((_, i) => !q.includes(i))); },
    Flatten: (A, at) => T(A.d, [prod(A.s.slice(0, at.axis)), prod(A.s.slice(at.axis))]), Reshape: (A, S) => reshape(A, S.d), Slice: slice,
    Expand: (A, S) => OPS.Mul(A, T(new Float32Array(prod(S.d)).fill(1), Array.from(S.d))), Range: (a, b, c) => { const r = []; for (let v = a.d[0]; v < b.d[0]; v += c.d[0]) r.push(v); return T(Float64Array.from(r), [r.length]); },
    Transpose: (A, at) => transpose(A, at.perm),
    ReduceMean: (A, X, at) => reduce('mean')(A, X, at), ReduceSum: (A, X, at) => reduce('sum')(A, X, at), ReduceProd: (A, X, at) => reduce('prod')(A, X, at), ReduceL2: (A, X, at) => reduce('l2')(A, X, at),
    Softmax: (A, at) => { const n = A.s.length, a = ax(at.axis, n), L = A.s[a], st = strides(A.s)[a], o = new Float32Array(A.d.length), x = A.d; for (let k = 0; k < x.length; k++) { if ((k / st | 0) % L) continue; let m = -Infinity, t = 0; for (let i = 0; i < L; i++) m = Math.max(m, x[k + i * st]); for (let i = 0; i < L; i++) t += o[k + i * st] = Math.exp(x[k + i * st] - m); for (let i = 0; i < L; i++) o[k + i * st] /= t; } return T(o, A.s); }
  };
  function concat(L, at) { const n = L[0].s.length, a = ax(at.axis, n), s = L[0].s.slice(); s[a] = L.reduce((v, x) => v + x.s[a], 0); const o = new (L.some(x => x.d instanceof Float32Array) ? Float32Array : Float64Array)(prod(s)), P = prod(s.slice(0, a)); let k = 0; for (let p = 0; p < P; p++) for (const x of L) { const q = x.d.length / P; o.set(x.d.subarray(p * q, (p + 1) * q), k); k += q; } return T(o, s); }
  const NARG = { ReduceMean: 2, ReduceSum: 2, ReduceProd: 2, ReduceL2: 2, Clip: 3, Slice: 5 };
  function run(from, to, V) {
    for (let i = from; i <= to; i++) {
      const [op, inp, out, at] = G.nodes[i], A = inp.map(k => k < 0 ? null : V[k] || G.cons[k]); let r;
      if (op === 'Concat') r = concat(A, at); else { const f = OPS[op]; if (!f) throw new Error('rete parti: ' + op); while (A.length < (NARG[op] || 0)) A.push(null); r = f(...A, at); }
      V[out[0]] = r; for (const k of inp) if (k >= 0 && G.last[k] === i) V[k] = null;
    }
  }
  const raw = (s) => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };
  const half = (h) => { const s = h & 0x8000 ? -1 : 1, e = h >> 10 & 31, m = h & 1023; return s * (e ? Math.pow(2, e - 15) * (1 + m / 1024) : Math.pow(2, -14) * m / 1024); };
  async function load(net) {
    W = (await WebAssembly.instantiate(net.wasmR && WebAssembly.validate(raw(net.wasmR)) ? raw(net.wasmR) : raw(net.wasm), {})).instance.exports; H = W.heap();
    const w = new Uint16Array(raw(net.w).buffer), g = net.graph; for (const k in g.cons) { const c = g.cons[k]; g.cons[k] = T(c.o != null ? Float32Array.from(w.subarray(c.o, c.o + prod(c.s)), half) : c.i ? Float64Array.from(c.d) : Float32Array.from(c.d), c.s); }
    g.last = {}; g.nodes.forEach((n, i) => n[1].forEach(k => { g.last[k] = i; })); for (const o of g.out) g.last[o] = -1; G = g;
  }
  // mel: N finestre 64 x 64, una per beat. bound: probabilità che la parte cambi tra un beat e il dopo; label: 7 valori per beat
  function infer(mel, N) {
    const S = 4096, E = [], c = G.nodes[G.cut][2][0];
    for (let n = 0; n < N; n += 16) { const V = {}, m = Math.min(16, N - n); V[G.inp] = T(mel.subarray(n * S, (n + m) * S), [m, 1, 64, 64]); run(0, G.cut, V); E.push(V[c]); }
    const V = {}; V[c] = concat(E, { axis: 0 }); run(G.cut + 1, G.nodes.length - 1, V); return { bound: V[G.out[0]].d, label: V[G.out[1]].d };
  }
  // ---- spettrogramma mel a 22050 Hz, finestra 1024, passo 256, in dB ----
  function to22k(x, sr) {
    const R = sr / 22050; if (Math.abs(R - 1) < 1e-6) return x; const n = Math.floor(x.length / R), o = new Float32Array(n), Z = 16, D = Math.max(1, R), P = Math.ceil(Z * D), F = 256, tab = new Float32Array((P + 2) * F);
    for (let i = 0; i < tab.length; i++) { const t = i / F, u = t / D; tab[i] = u >= Z ? 0 : (u ? Math.sin(Math.PI * u) / (Math.PI * u) : 1) / D * (0.5 + 0.5 * Math.cos(Math.PI * u / Z)); }
    for (let i = 0; i < n; i++) { const c = i * R, a = Math.max(0, Math.ceil(c - P)), b = Math.min(x.length - 1, Math.floor(c + P)); let s = 0; for (let k = a; k <= b; k++) s += x[k] * tab[Math.abs(k - c) * F + 0.5 | 0]; o[i] = s; }
    return o;
  }
  function melSpec(x) {
    const N = 1024, T0 = (x.length / 256 | 0) + 1, M = new Float32Array(T0 * 64), win = new Float32Array(N), co = new Float32Array(N), si = new Float32Array(N), rev = new Uint16Array(N), hz = (m) => 700 * (Math.pow(10, m / 2595) - 1), top = 2595 * Math.log10(1 + 11025 / 700), bands = [];
    for (let i = 0; i < N; i++) { win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N); co[i] = Math.cos(2 * Math.PI * i / N); si[i] = -Math.sin(2 * Math.PI * i / N); let r = 0; for (let b = 0; b < 10; b++) r |= (i >> b & 1) << (9 - b); rev[i] = r; }
    for (let b = 0; b < 64; b++) { const l = hz(top * b / 65), c = hz(top * (b + 1) / 65), h = hz(top * (b + 2) / 65), w = []; for (let k = 0; k <= 512; k++) { const f = k * 11025 / 512, v = Math.min((f - l) / (c - l), (h - f) / (h - c)); if (v > 0) w.push([k, v]); } bands.push(w); }
    const re = new Float32Array(N), im = new Float32Array(N), pw = new Float32Array(513), L = x.length, at = (i) => { if (i < 0) i = -i; if (i >= L) i = 2 * L - 2 - i; return x[i] || 0; };
    for (let t = 0; t < T0; t++) {
      const s = t * 256 - 512; for (let i = 0; i < N; i++) { re[rev[i]] = at(s + i) * win[i]; im[i] = 0; }
      for (let z = 2; z <= N; z <<= 1) { const h = z >> 1, q = N / z; for (let i = 0; i < N; i += z) for (let j = 0; j < h; j++) { const c = co[j * q], d = si[j * q], a = i + j, b = a + h, u = re[b] * c - im[b] * d, v = re[b] * d + im[b] * c; re[b] = re[a] - u; im[b] = im[a] - v; re[a] += u; im[a] += v; } }
      for (let k = 0; k <= 512; k++) pw[k] = re[k] * re[k] + im[k] * im[k];
      for (let b = 0; b < 64; b++) { let v = 0; for (const [k, w] of bands[b]) v += pw[k] * w; M[t * 64 + b] = 10 * Math.log10(Math.max(v, 1e-10)); }
    }
    return { M, T: T0 };
  }
  // beats: tempi (s) di ogni beat. Ritorna { step, bound: Uint8 0-255, label: parte più probabile } con un valore ogni "step" beat
  function analyze(mono, sr, beats) {
    const step = Math.ceil(beats.length / 640), B = beats.filter((_, i) => i % step === 0), N = B.length; if (N < 16) return null;
    const { M, T: n } = melSpec(to22k(mono, sr)), X = new Float32Array(N * 4096).fill(-100);
    for (let b = 0; b < N; b++) { const c = Math.round(B[b] * 22050 / 256) - 32; for (let t = 0; t < 64; t++) if (c + t >= 0 && c + t < n) for (let m = 0; m < 64; m++) X[b * 4096 + m * 64 + t] = M[(c + t) * 64 + m]; }
    const r = infer(X, N), label = new Uint8Array(N); for (let i = 0; i < N; i++) { let k = 0; for (let j = 1; j < 7; j++) if (r.label[i * 7 + j] > r.label[i * 7 + k]) k = j; label[i] = k; }
    const bound = new Uint8Array(N); for (let i = 1; i < N; i++) bound[i] = Math.round(255 * r.bound[i - 1]); return { step, bound, label };
  }
  return { load, infer, analyze, ready: () => !!G };
})();
if (typeof module !== 'undefined') module.exports = PartsNet;
if (typeof self !== 'undefined' && typeof window === 'undefined' && typeof module === 'undefined') {
  self.onmessage = async function (e) {
    const { id, op } = e.data; try { let r = true; if (op === 'net') await PartsNet.load(e.data.net); else r = PartsNet.analyze(e.data.mono, e.data.sr, e.data.beats); self.postMessage({ id, r }); }
    catch (x) { self.postMessage({ id, error: String(x && x.stack || x) }); }
  };
}
