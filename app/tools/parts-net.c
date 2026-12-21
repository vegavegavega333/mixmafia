// Conti pesanti della rete che riconosce le parti del brano (src/parts-worker.js): convoluzioni 2D e prodotti tra matrici, float32 con SIMD.
#include <wasm_simd128.h>
extern unsigned char __heap_base;
typedef float f32; typedef unsigned long usize;
void *heap(void) { return (void *)(((usize)&__heap_base + 15) & ~15ul); }
// in: ci immagini h x w già con il bordo (pad per lato); out: co immagini oh x ow; W: co*ci*k*k; b: co. Dilatazione d
void conv(const f32 *in, int ci, int h, int w, const f32 *W, const f32 *b, int co, int k, int d, f32 *out) {
  int oh = h - d * (k - 1), ow = w - d * (k - 1), kk = k * k;
  for (int o = 0; o < co; o++) {
    f32 *O = out + (usize)o * oh * ow;
    for (int i = 0; i < oh * ow; i++) O[i] = b[o];
    for (int y = 0; y < oh; y++) {
      f32 *r = O + (usize)y * ow;
      for (int c = 0; c < ci; c++) {
        const f32 *w0 = W + (usize)(o * ci + c) * kk;
        for (int q = 0; q < k; q++, w0 += k) {
          const f32 *s = in + ((usize)c * h + y + q * d) * w; int x = 0;
          if (k == 1) { v128_t a = wasm_f32x4_splat(w0[0]); for (; x + 4 <= ow; x += 4) wasm_v128_store(r + x, wasm_f32x4_add(wasm_v128_load(r + x), wasm_f32x4_mul(a, wasm_v128_load(s + x)))); for (; x < ow; x++) r[x] += w0[0] * s[x]; }
          else if (k == 3) {
            v128_t a = wasm_f32x4_splat(w0[0]), e = wasm_f32x4_splat(w0[1]), f = wasm_f32x4_splat(w0[2]);
            for (; x + 4 <= ow; x += 4) wasm_v128_store(r + x, wasm_f32x4_add(wasm_f32x4_add(wasm_v128_load(r + x), wasm_f32x4_mul(a, wasm_v128_load(s + x))), wasm_f32x4_add(wasm_f32x4_mul(e, wasm_v128_load(s + x + d)), wasm_f32x4_mul(f, wasm_v128_load(s + x + 2 * d)))));
            for (; x < ow; x++) r[x] += w0[0] * s[x] + w0[1] * s[x + d] + w0[2] * s[x + 2 * d];
          } else {
            v128_t a = wasm_f32x4_splat(w0[0]), e = wasm_f32x4_splat(w0[1]), f = wasm_f32x4_splat(w0[2]), g = wasm_f32x4_splat(w0[3]), l = wasm_f32x4_splat(w0[4]);
            for (; x + 4 <= ow; x += 4) {
              v128_t t = wasm_f32x4_add(wasm_v128_load(r + x), wasm_f32x4_mul(a, wasm_v128_load(s + x)));
              t = wasm_f32x4_add(t, wasm_f32x4_mul(e, wasm_v128_load(s + x + d))); t = wasm_f32x4_add(t, wasm_f32x4_mul(f, wasm_v128_load(s + x + 2 * d)));
              t = wasm_f32x4_add(t, wasm_f32x4_mul(g, wasm_v128_load(s + x + 3 * d))); wasm_v128_store(r + x, wasm_f32x4_add(t, wasm_f32x4_mul(l, wasm_v128_load(s + x + 4 * d))));
            }
            for (; x < ow; x++) r[x] += w0[0] * s[x] + w0[1] * s[x + d] + w0[2] * s[x + 2 * d] + w0[3] * s[x + 3 * d] + w0[4] * s[x + 4 * d];
          }
        }
      }
    }
  }
}
// O[n,p] = A[n,m] * B[m,p]
void matmul(const f32 *A, const f32 *B, int n, int m, int p, f32 *O) {
  for (int i = 0; i < n; i++) {
    f32 *r = O + (usize)i * p; for (int j = 0; j < p; j++) r[j] = 0;
    for (int k = 0; k < m; k++) {
      f32 a = A[(usize)i * m + k]; if (a == 0) continue; const f32 *s = B + (usize)k * p; v128_t v = wasm_f32x4_splat(a); int j = 0;
      for (; j + 4 <= p; j += 4) wasm_v128_store(r + j, wasm_f32x4_add(wasm_v128_load(r + j), wasm_f32x4_mul(v, wasm_v128_load(s + j))));
      for (; j < p; j++) r[j] += a * s[j];
    }
  }
}
