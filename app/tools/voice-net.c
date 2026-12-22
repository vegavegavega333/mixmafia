/* Rete che trova la voce (Open-Unmix "umxhq", solo voce): calcolo in WebAssembly SIMD, senza librerie.
 * Ingresso: ampiezze dello spettro, T finestre x (2 canali x 1487 righe). Uscita: maschera 0-1+, T x (2 x 2049).
 * Compilazione: app/tools/build-net.sh */
#include <wasm_simd128.h>
#define NB 1487
#define NO 2049
#define H 512
#define Q 256
typedef v128_t V;
#define LD wasm_v128_load
#define ST wasm_v128_store
#ifdef __wasm_relaxed_simd__
#define MA(a, b, c) wasm_f32x4_relaxed_madd(b, c, a) /* un'istruzione sola invece di due */
#else
#define MA(a, b, c) wasm_f32x4_add(a, wasm_f32x4_mul(b, c))
#endif
#define S(x) wasm_f32x4_splat(x)
extern unsigned char __heap_base;
static inline float sum(V a) { return wasm_f32x4_extract_lane(a, 0) + wasm_f32x4_extract_lane(a, 1) + wasm_f32x4_extract_lane(a, 2) + wasm_f32x4_extract_lane(a, 3); }
static inline V vexp(V x) {
  x = wasm_f32x4_max(S(-87.f), wasm_f32x4_min(S(87.f), x));
  V n = wasm_f32x4_nearest(wasm_f32x4_mul(x, S(1.44269504f))), r = MA(MA(x, n, S(-0.693359375f)), n, S(2.12194440e-4f));
  V p = S(1.3981999e-3f); p = MA(S(8.3334e-3f), p, r); p = MA(S(4.16667e-2f), p, r); p = MA(S(0.16666667f), p, r); p = MA(S(0.5f), p, r); p = MA(S(1.f), p, r); p = MA(S(1.f), p, r);
  return wasm_f32x4_mul(p, wasm_i32x4_shl(wasm_i32x4_add(wasm_i32x4_trunc_sat_f32x4(n), wasm_i32x4_splat(127)), 23));
}
static inline V sig(V x) { return wasm_f32x4_div(S(1.f), wasm_f32x4_add(S(1.f), vexp(wasm_f32x4_neg(x)))); }
static inline V vtanh(V x) { return wasm_f32x4_sub(wasm_f32x4_mul(S(2.f), sig(wasm_f32x4_add(x, x))), S(1.f)); }
/* I pesi sono interi a 8 bit con una scala per riga: restano interi (qui a 16 bit) e anche gli ingressi si arrotondano a 14-15 bit, finestra per
 * finestra. Un'istruzione fa 8 prodotti e si legge meta' memoria che con i float; lo scarto sulla voce e' sotto i -70 dB.
 * Matrice in memoria: scale (rows float), bias (rows float), pesi (rows x PC(cols) short) */
typedef short I;
#define PC(c) (((c) + 7) & ~7)
#define MSZ(r, c) (2L * (r) + (long)(r) * PC(c) / 2) /* in float */
#define DOT(a, w, x) a = wasm_i32x4_add(a, wasm_i32x4_dot_i16x8(w, x))
static inline float isum(V a) { V f = wasm_f32x4_convert_i32x4(a); return sum(f); }
/* x -> interi; ritorna il passo. top e' scelto perche' la somma di cols prodotti stia in 32 bit */
static float quant(const float *x, I *q, int cols) {
  V m = S(0); int k = 0; for (; k + 4 <= cols; k += 4) m = wasm_f32x4_max(m, wasm_f32x4_abs(LD(x + k)));
  float a[4]; ST(a, m); float t = 1e-20f; for (int i = 0; i < 4; i++) if (a[i] > t) t = a[i]; for (; k < cols; k++) { float v = x[k] < 0 ? -x[k] : x[k]; if (v > t) t = v; }
  float top = cols > 1024 ? 8191.f : 16383.f; V g = S(top / t);
  for (k = 0; k + 8 <= cols; k += 8) ST(q + k, wasm_i16x8_narrow_i32x4(wasm_i32x4_trunc_sat_f32x4(wasm_f32x4_nearest(wasm_f32x4_mul(LD(x + k), g))), wasm_i32x4_trunc_sat_f32x4(wasm_f32x4_nearest(wasm_f32x4_mul(LD(x + k + 4), g)))));
  for (int e = PC(cols); k < e; k++) q[k] = k < cols ? (I)(x[k] * (top / t)) : 0;
  return t / top;
}
/* Y[t] = W X[t] + b; quattro finestre per volta, a gruppi di TB: ogni riga di pesi si legge dalla memoria una volta ogni TB finestre */
#define TB 16
static void mul(const float *M, const float *X, float *Y, int rows, int cols, int T, int lx, int ly, I *q) {
  const float *sc = M, *b = M + rows; const I *W = (const I *)(M + 2L * rows); int pc = PC(cols); float st[TB + 4];
  for (int t0 = 0; t0 < T; t0 += TB) {
    int n = T - t0 < TB ? T - t0 : TB; for (int t = 0; t < n; t++) st[t] = quant(X + (long)(t0 + t) * lx, q + (long)t * pc, cols);
    for (int r = 0; r < rows; r++) {
      const I *w = W + (long)r * pc;
      for (int t = 0; t < n; t += 4) {
        const I *x[4]; for (int i = 0; i < 4; i++) x[i] = q + (long)(t + i < n ? t + i : n - 1) * pc;
        V a0 = S(0), a1 = a0, a2 = a0, a3 = a0; const I *x0 = x[0], *x1 = x[1], *x2 = x[2], *x3 = x[3]; int k = 0;
        #define P4(o) { V p = LD(w + k + o); DOT(a0, p, LD(x0 + k + o)); DOT(a1, p, LD(x1 + k + o)); DOT(a2, p, LD(x2 + k + o)); DOT(a3, p, LD(x3 + k + o)); }
        for (; k + 32 <= pc; k += 32) { P4(0) P4(8) P4(16) P4(24) }
        for (; k < pc; k += 8) P4(0)
        V a[4] = { a0, a1, a2, a3 };
        for (int i = 0; i < 4 && t + i < n; i++) Y[(long)(t0 + t + i) * ly + r] = isum(a[i]) * sc[r] * st[t + i] + b[r];
      }
    }
  }
}
/* una direzione di uno strato LSTM; g = ingressi gia' moltiplicati (T x 4Q) */
static void lstm(const float *M, const float *g, float *out, int T, int back) {
  float h[Q] __attribute__((aligned(16))), c[Q] __attribute__((aligned(16))), z[4 * Q] __attribute__((aligned(16))); I hq[Q] __attribute__((aligned(16)));
  const float *sc = M; const I *U = (const I *)(M + 8L * Q);
  for (int i = 0; i < Q; i++) h[i] = c[i] = 0;
  for (int n = 0; n < T; n++) {
    int t = back ? T - 1 - n : n; const float *gt = g + (long)t * 4 * Q; V st = S(quant(h, hq, Q));
    for (int r = 0; r < 4 * Q; r += 4) {
      V a = S(0), b = a, d = a, e = a; const I *u = U + (long)r * Q;
      for (int k = 0; k < Q; k += 8) { V x = LD(hq + k); DOT(a, LD(u + k), x); DOT(b, LD(u + Q + k), x); DOT(d, LD(u + 2 * Q + k), x); DOT(e, LD(u + 3 * Q + k), x); }
      ST(z + r, MA(LD(gt + r), wasm_f32x4_mul(LD(sc + r), st), wasm_f32x4_make(isum(a), isum(b), isum(d), isum(e))));
    }
    for (int k = 0; k < Q; k += 4) {
      V cc = MA(wasm_f32x4_mul(sig(LD(z + Q + k)), LD(c + k)), sig(LD(z + k)), vtanh(LD(z + 2 * Q + k)));
      ST(c + k, cc); ST(h + k, wasm_f32x4_mul(sig(LD(z + 3 * Q + k)), vtanh(cc)));
    }
    float *o = out + (long)t * H; for (int k = 0; k < Q; k += 4) ST(o + k, LD(h + k));
  }
}
__attribute__((export_name("heap"))) unsigned char *heap(void) { return (unsigned char *)(((unsigned long)&__heap_base + 63) & ~63ul); }
/* pesi: w (nell'ordine di pack-net.py, vedi load in stems-worker.js), x: T x 2NB, m: T x 2NO, s: lavoro T x (4H + 4Q) + TB x PC(2NB) short */
__attribute__((export_name("run"))) void run(const float *w, const float *x, float *m, float *s, int T) {
  float *a = s, *g = a + (long)T * H * 2, *f = g + (long)T * 4 * Q, *in = f + (long)T * H, *o = in + (long)T * H; I *q = (I *)(o + (long)T * H); /* a: T x 2H */
  mul(w, x, f, H, 2 * NB, T, 2 * NB, H, q); w += MSZ(H, 2 * NB);
  for (long i = 0; i < (long)T * H; i += 4) { V v = vtanh(LD(f + i)); ST(f + i, v); ST(in + i, v); }
  for (int y = 0; y < 3; y++) {
    for (int d = 0; d < 2; d++) { mul(w, in, g, 4 * Q, H, T, H, 4 * Q, q); w += MSZ(4 * Q, H); lstm(w, g, o + d * Q, T, d); w += MSZ(4 * Q, Q); }
    float *p = in; in = o; o = p;
  }
  for (int t = 0; t < T; t++) for (int k = 0; k < H; k += 4) { ST(a + (long)t * 2 * H + k, LD(f + (long)t * H + k)); ST(a + (long)t * 2 * H + H + k, LD(in + (long)t * H + k)); }
  mul(w, a, g, H, 2 * H, T, 2 * H, H, q); w += MSZ(H, 2 * H);
  for (long i = 0; i < (long)T * H; i += 4) ST(g + i, wasm_f32x4_max(S(0), LD(g + i)));
  mul(w, g, m, 2 * NO, H, T, H, 2 * NO, q);
  for (long i = 0; i < (long)T * 2 * NO; i++) if (!(m[i] > 0)) m[i] = 0;
}
