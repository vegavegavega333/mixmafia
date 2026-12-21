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
#define MA(a, b, c) wasm_f32x4_add(a, wasm_f32x4_mul(b, c))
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
/* Y[t] = W X[t] + b, W a righe; quattro finestre per volta */
static void mul(const float *W, const float *b, const float *X, float *Y, int rows, int cols, int T, int lx, int ly) {
  for (int t = 0; t < T; t += 4) {
    const float *x[4]; for (int i = 0; i < 4; i++) x[i] = X + (long)(t + i < T ? t + i : T - 1) * lx;
    for (int r = 0; r < rows; r++) {
      const float *w = W + (long)r * cols; V a[4], c[4]; for (int i = 0; i < 4; i++) a[i] = c[i] = S(0); int k = 0;
      for (; k + 8 <= cols; k += 8) { V p = LD(w + k), q = LD(w + k + 4); for (int i = 0; i < 4; i++) { a[i] = MA(a[i], p, LD(x[i] + k)); c[i] = MA(c[i], q, LD(x[i] + k + 4)); } }
      for (int i = 0; i < 4 && t + i < T; i++) { float s = sum(wasm_f32x4_add(a[i], c[i])); for (int j = k; j < cols; j++) s += w[j] * x[i][j]; Y[(long)(t + i) * ly + r] = s + b[r]; }
    }
  }
}
/* una direzione di uno strato LSTM; g = ingressi gia' moltiplicati (T x 4Q) */
static void lstm(const float *U, const float *g, float *out, int T, int back) {
  float h[Q] __attribute__((aligned(16))), c[Q] __attribute__((aligned(16))), z[4 * Q] __attribute__((aligned(16)));
  for (int i = 0; i < Q; i++) h[i] = c[i] = 0;
  for (int n = 0; n < T; n++) {
    int t = back ? T - 1 - n : n; const float *gt = g + (long)t * 4 * Q;
    for (int r = 0; r < 4 * Q; r += 4) {
      V a = S(0), b = S(0), d = S(0), e = S(0); const float *u = U + (long)r * Q;
      for (int k = 0; k < Q; k += 4) { V x = LD(h + k); a = MA(a, LD(u + k), x); b = MA(b, LD(u + Q + k), x); d = MA(d, LD(u + 2 * Q + k), x); e = MA(e, LD(u + 3 * Q + k), x); }
      ST(z + r, wasm_f32x4_add(LD(gt + r), wasm_f32x4_make(sum(a), sum(b), sum(d), sum(e))));
    }
    for (int k = 0; k < Q; k += 4) {
      V cc = MA(wasm_f32x4_mul(sig(LD(z + Q + k)), LD(c + k)), sig(LD(z + k)), vtanh(LD(z + 2 * Q + k)));
      ST(c + k, cc); ST(h + k, wasm_f32x4_mul(sig(LD(z + 3 * Q + k)), vtanh(cc)));
    }
    float *o = out + (long)t * H; for (int k = 0; k < Q; k += 4) ST(o + k, LD(h + k));
  }
}
__attribute__((export_name("heap"))) unsigned char *heap(void) { return (unsigned char *)(((unsigned long)&__heap_base + 63) & ~63ul); }
/* pesi: w (vedi pack-net.py), x: T x 2NB, m: T x 2NO, s: lavoro T x (H + 4Q + 2H) */
__attribute__((export_name("run"))) void run(const float *w, const float *x, float *m, float *s, int T) {
  float *a = s, *g = a + (long)T * H * 2, *l = g + (long)T * 4 * Q; /* a: T x 2H (fc1 | lstm) ; l: T x H */
  float *f = l, *in = l + (long)T * H;
  mul(w, w + (long)H * 2 * NB, x, f, H, 2 * NB, T, 2 * NB, H); w += (long)H * 2 * NB + H;
  for (long i = 0; i < (long)T * H; i += 4) { V v = vtanh(LD(f + i)); ST(f + i, v); ST(in + i, v); }
  float *o = in + (long)T * H;
  for (int y = 0; y < 3; y++) {
    for (int d = 0; d < 2; d++) { mul(w, w + 4L * Q * H, in, g, 4 * Q, H, T, H, 4 * Q); w += 4L * Q * H + 4 * Q; lstm(w, g, o + d * Q, T, d); w += 4L * Q * Q; }
    float *q = in; in = o; o = q;
  }
  for (int t = 0; t < T; t++) for (int k = 0; k < H; k += 4) { ST(a + (long)t * 2 * H + k, LD(f + (long)t * H + k)); ST(a + (long)t * 2 * H + H + k, LD(in + (long)t * H + k)); }
  mul(w, w + 2L * H * H, a, g, H, 2 * H, T, 2 * H, H); w += 2L * H * H + H;
  for (long i = 0; i < (long)T * H; i += 4) ST(g + i, wasm_f32x4_max(S(0), LD(g + i)));
  mul(w, w + 2L * NO * H, g, m, 2 * NO, H, T, H, 2 * NO);
  for (long i = 0; i < (long)T * 2 * NO; i++) if (!(m[i] > 0)) m[i] = 0;
}
