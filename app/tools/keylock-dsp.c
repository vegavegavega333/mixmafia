/* Motore del keylock: uno spettro per volta, in WebAssembly SIMD, senza librerie. Chi decide dove leggere è src/keylock.js.
 * Il brano sta in quattro memorie ad anello (sinistra, destra, voce sinistra, voce destra). Due fasce: finestra N sotto i 1500 Hz, N/2 sopra.
 * Ogni gruppo di frequenze (una nota, un'armonica) si ruota quanto basta per combaciare con quello che è appena uscito, uguale per tutti i canali.
 * Attorno a un colpo lo spettro è diviso in prima e dopo: quello che nasce sul colpo esce identico al file, quello che c'era già prosegue.
 * Compilazione: app/tools/build-keylock.sh */
#define NM 8192
#define HM (NM / 2)
#define RB (1 << 19)
#define OB (1 << 15)
#define PI 3.14159265358979323846
typedef float F;
static F ring[4][RB]; static int RM = (1 << 18) - 1;
typedef struct { int N, k0, k1, a0, a1; F w[NM], g[HM + 4], tw[2][NM]; F Y[4][HM + 4], c1[HM + 4], s1[HM + 4], c2[HM + 4], s2[HM + 4]; F out[4][OB]; } Band;
static Band B[2]; static F X[4][HM + 4], Q[4][HM + 4], V[4][HM + 4], W[4][HM + 4], mg[HM + 4], ed[HM + 4]; static int pk[HM + 4]; static F ra[NM], ia[NM], rb[NM], ib[NM];
static double sind(double x) { int q = (int)(x / (2 * PI)); x -= q * 2 * PI; if (x > PI) x -= 2 * PI; if (x < -PI) x += 2 * PI; if (x > PI / 2) x = PI - x; if (x < -PI / 2) x = -PI - x; double t = x, s = x; for (int i = 1; i < 11; i++) { t *= -x * x / ((2 * i) * (2 * i + 1)); s += t; } return s; }
static double cosd(double x) { return sind(x + PI / 2); }
static inline F sq(F x) { return __builtin_sqrtf(x); }
F *ringp(int c) { return ring[c]; }
static F blk[4][1024]; F *outp(int c) { return blk[c]; }
/* Stockham a base 4 (e un ultimo passo a base 2 se serve). Torna 1 se il risultato è nella seconda coppia di memorie */
static int fft(Band *b, F *restrict xr, F *restrict xi, F *restrict yr, F *restrict yi) {
  int N = b->N, n = N, s = 1, sw = 0; const F *cr = b->tw[0], *ci = b->tw[1];
  while (n >= 4) {
    int m = n / 4, st = N / n;
    for (int p = 0; p < m; p++) {
      const F w1r = cr[p * st], w1i = ci[p * st], w2r = cr[2 * p * st], w2i = ci[2 * p * st], w3r = cr[3 * p * st], w3i = ci[3 * p * st];
      const F *ar = xr + s * p, *ai = xi + s * p; F *restrict qr = yr + s * 4 * p, *restrict qi = yi + s * 4 * p; const int d = s * m;
#pragma clang loop vectorize(enable) interleave(disable)
      for (int q = 0; q < s; q++) {
        F a = ar[q], A = ai[q], bb = ar[q + d], BB = ai[q + d], c = ar[q + 2 * d], C = ai[q + 2 * d], e = ar[q + 3 * d], E = ai[q + 3 * d];
        F apc = a + c, aPC = A + C, amc = a - c, aMC = A - C, bpe = bb + e, bPE = BB + E, jr = BB - E, ji = e - bb; /* -j(b-d) */
        qr[q] = apc + bpe; qi[q] = aPC + bPE; F u = amc + jr, U = aMC + ji; qr[q + s] = u * w1r - U * w1i; qi[q + s] = u * w1i + U * w1r;
        u = apc - bpe; U = aPC - bPE; qr[q + 2 * s] = u * w2r - U * w2i; qi[q + 2 * s] = u * w2i + U * w2r; u = amc - jr; U = aMC - ji; qr[q + 3 * s] = u * w3r - U * w3i; qi[q + 3 * s] = u * w3i + U * w3r;
      }
    }
    F *t = xr; xr = yr; yr = t; t = xi; xi = yi; yi = t; sw ^= 1; n /= 4; s *= 4;
  }
  if (n == 2) { for (int q = 0; q < s; q++) { F a = xr[q], A = xi[q], c = xr[q + s], C = xi[q + s]; yr[q] = a + c; yi[q] = A + C; yr[q + s] = a - c; yi[q + s] = A - C; } sw ^= 1; }
  return sw;
}
static double up(double f, double c) { double x, r = f / c; /* log2(r)/0.5+0.5 senza libreria */ int e = 0; while (r >= 2) { r /= 2; e++; } while (r < 1) { r *= 2; e--; } double z = (r - 1) / (r + 1), t = z, l = 0; for (int i = 1; i < 25; i += 2) { l += t / i; t *= z * z; } x = (e + 2 * l / 0.693147180559945) * 2 + 0.5; return x <= 0 ? 0 : x >= 1 ? 1 : 0.5 - 0.5 * cosd(PI * x); }
void init(int N, float sr, int rbits) {
  RM = (1 << rbits) - 1;
  for (int q = 0; q < 2; q++) {
    Band *b = B + q; int n = b->N = N >> q, h = n / 2; for (int i = 0; i < n; i++) { b->w[i] = 0.5 - 0.5 * cosd(2 * PI * i / n); b->tw[0][i] = cosd(2 * PI * i / n); b->tw[1][i] = -sind(2 * PI * i / n); }
    for (int k = 0; k <= h; k++) { double f = k ? (double)k * sr / n : 1e-3, u = up(f, 1500); b->g[k] = q ? u : 1 - u; }
    int a = 0, z = h; while (b->g[a] <= 0) a++; while (b->g[z] <= 0) z--; b->a0 = a; b->a1 = z; b->k0 = a > 2 ? a - 2 : 0; b->k1 = z + 2 < h ? z + 2 : h;
  }
}
void reset(void) { for (int q = 0; q < 2; q++) for (int c = 0; c < 4; c++) for (int i = 0; i < OB; i++) B[q].out[c][i] = 0; for (int c = 0; c < 4; c++) for (int i = 0; i <= RM; i++) ring[c][i] = 0; }
/* spettro di due canali attorno al campione a; side -1 solo prima di cut, 1 solo dopo, 0 tutto */
static void spec(Band *b, int ch, int a, F (*O)[HM + 4], int side, int cut, int ramp) {
  int N = b->N, h = N / 2, s = (a - h) & RM; const F *L = ring[ch], *R = ring[ch + 1], *w = b->w; int n1 = RM + 1 - s; if (n1 > N) n1 = N;
  for (int i = 0; i < n1; i++) { ra[i] = L[s + i] * w[i]; ia[i] = R[s + i] * w[i]; } for (int i = n1; i < N; i++) { ra[i] = L[i - n1] * w[i]; ia[i] = R[i - n1] * w[i]; }
  if (side) { int c0 = cut - ramp - (a - h), c1 = c0 + ramp; if (c0 < 0) c0 = 0; if (c0 > N) c0 = N; int o = cut - ramp - (a - h); if (c1 < 0) c1 = 0; if (c1 > N) c1 = N;
    if (side > 0) for (int i = 0; i < c0; i++) ra[i] = ia[i] = 0; else for (int i = c1; i < N; i++) ra[i] = ia[i] = 0;
    for (int i = c0; i < c1; i++) { F u = (F)(i - o) / ramp; u = u * u * (3 - 2 * u); if (side < 0) u = 1 - u; ra[i] *= u; ia[i] *= u; } }
  int sw = fft(b, ra, ia, rb, ib); const F *r = sw ? rb : ra, *m = sw ? ib : ia; F *restrict o0 = O[0], *restrict o1 = O[1], *restrict o2 = O[2], *restrict o3 = O[3]; int k = b->k0;
  if (k == 0) { o0[0] = r[0]; o1[0] = 0; o2[0] = m[0]; o3[0] = 0; k = 1; }
  for (; k <= b->k1; k++) { F x = r[k], X_ = m[k], y = r[N - k], Y_ = m[N - k]; o0[k] = (x + y) * 0.5f; o1[k] = (X_ - Y_) * 0.5f; o2[k] = (X_ + Y_) * 0.5f; o3[k] = (y - x) * 0.5f; }
}
static void power(Band *b, F (*O)[HM + 4], F *restrict e) { for (int k = b->k0; k <= b->k1; k++) e[k] = O[0][k] * O[0][k] + O[1][k] * O[1][k] + O[2][k] * O[2][k] + O[3][k] * O[3][k]; }
static int peaks(Band *b, const F *e) { int np = 0, a = b->k0, z = b->k1; for (int k = a; k <= z; k++) { F v = e[k]; if (v > (k > a ? e[k - 1] : -1) && v >= (k < z ? e[k + 1] : -1) && (k < a + 2 || v > e[k - 2]) && (k > z - 2 || v >= e[k + 2])) pk[np++] = k; } if (!np) pk[np++] = a; return np; }
static int valley(const F *e, int a, int c) { int m = a + 1; for (int k = a + 1; k <= c; k++) if (e[k] < e[m]) m = k; return m; }
/* rotazione di ogni gruppo: quella che fa combaciare il pezzo nuovo con ciò che è appena uscito. ease > 0: torna piano verso l'originale */
static F rot(Band *b, F ce, F se) {
  power(b, X, mg); int np = peaks(b, mg), run = b->k0; F far = 0;
  for (int i = 0; i < np; i++) {
    int e = i < np - 1 ? valley(mg, pk[i], pk[i + 1]) : b->k1 + 1, q0 = pk[i] - 2 > run ? pk[i] - 2 : run, q1 = pk[i] + 3 < e ? pk[i] + 3 : e; F x = 0, y = 0;
    for (int j = 0; j < 4; j += 2) { const F *yr = b->Y[j], *yi = b->Y[j + 1], *qr = Q[j], *qi = Q[j + 1]; for (int k = q0; k < q1; k++) { x += yr[k] * qr[k] + yi[k] * qi[k]; y += yi[k] * qr[k] - yr[k] * qi[k]; } }
    F r = sq(x * x + y * y); if (r > 1e-14f) { x /= r; y /= r; } else { x = 1; y = 0; }
    if (se > 0) { if (x >= ce) { x = 1; y = 0; } else { F s = y > 0 ? -se : se, t = x * ce - y * s; y = x * s + y * ce; x = t; if (r > 1e-9f) far = 1; } }
    for (int k = run; k < e; k++) { b->c1[k] = x; b->s1[k] = y; } run = e;
  }
  return far;
}
static void turn(Band *b, F (*S)[HM + 4], F (*O)[HM + 4], const F *restrict c, const F *restrict s, int add) {
  for (int j = 0; j < 4; j += 2) { const F *restrict r = S[j], *restrict m = S[j + 1]; F *restrict x = O[j], *restrict y = O[j + 1]; int a = b->k0, z = b->k1;
    if (add) for (int k = a; k <= z; k++) { x[k] += r[k] * c[k] - m[k] * s[k]; y[k] += r[k] * s[k] + m[k] * c[k]; } else for (int k = a; k <= z; k++) { x[k] = r[k] * c[k] - m[k] * s[k]; y[k] = r[k] * s[k] + m[k] * c[k]; } }
}
static void back(Band *b, F (*S)[HM + 4], int ch, int o) {
  int N = b->N, h = N / 2; for (int i = 0; i < N; i++) ra[i] = ia[i] = 0; const F *g = b->g, sc = 1.f / (N * 1.5f); const F *lr = S[0], *li = S[1], *rr = S[2], *ri = S[3];
  for (int k = b->a0; k <= b->a1; k++) { F G = g[k] * sc; ra[k] = (lr[k] - ri[k]) * G; ia[k] = -(li[k] + rr[k]) * G; if (k && k < h) { ra[N - k] = (lr[k] + ri[k]) * G; ia[N - k] = -(rr[k] - li[k]) * G; } }
  int sw = fft(b, ra, ia, rb, ib); const F *r = sw ? rb : ra, *m = sw ? ib : ia, *w = b->w; F *L = b->out[ch], *R = b->out[ch + 1]; int s = (o - h) & (OB - 1), n1 = OB - s; if (n1 > N) n1 = N;
  for (int i = 0; i < n1; i++) { L[s + i] += r[i] * w[i]; R[s + i] -= m[i] * w[i]; } for (int i = n1; i < N; i++) { L[i - n1] += r[i] * w[i]; R[i - n1] -= m[i] * w[i]; }
}
/* Un pezzo della fascia q, letto attorno ad a e scritto attorno a o. mode 0: note; 1: identico al file; 2: entra il colpo in t; 3: il colpo t è ancora nella finestra.
 * v: ci sono i canali della voce. Torna 1 se il suono è ancora ruotato rispetto al file (serve solo con ease) */
int frame(int q, int a, int o, int mode, int t, int v, float ce, float se, int ramp) {
  Band *b = B + q; int N = b->N, h = N / 2, Hs = N / 4, cut = t - ramp * 2 / 3; F far = 0; F (*Y)[HM + 4] = b->Y;
  if (mode == 1) { spec(b, 0, a, Y, 0, 0, 0); back(b, Y, 0, o); if (v) { spec(b, 2, a, V, 0, 0, 0); back(b, V, 2, o); } return 0; }
  if (mode == 0) { spec(b, 0, a, X, 0, 0, 0); spec(b, 0, a - Hs, Q, 0, 0, 0); far = rot(b, ce, se); turn(b, X, Y, b->c1, b->s1, 0); }
  else {
    spec(b, 0, a, X, -1, cut, ramp);
    if (mode == 2) { /* quello che c'è già tiene la rotazione di adesso; un gruppo che sul colpo raddoppia riparte dal file */
      spec(b, 0, a - Hs, Q, -1, cut, ramp); rot(b, 0, 0); spec(b, 0, cut - h, Q, 0, 0, 0); power(b, Q, ed); spec(b, 0, t + h - (int)(N * 0.12f), Q, 0, 0, 0); power(b, Q, mg);
      int np = peaks(b, mg), run = b->k0; for (int i = 0; i < np; i++) { int e = i < np - 1 ? valley(mg, pk[i], pk[i + 1]) : b->k1 + 1; F x = 0, y = 0; for (int k = run; k < e; k++) { x += ed[k]; y += mg[k]; } int nu = y > 2 * x; for (int k = run; k < e; k++) { b->c2[k] = nu ? 1 : b->c1[k]; b->s2[k] = nu ? 0 : b->s1[k]; } run = e; }
    }
    spec(b, 0, a, Q, 1, cut, ramp); turn(b, X, Y, b->c1, b->s1, 0); turn(b, Q, Y, b->c2, b->s2, 1);
  }
  back(b, Y, 0, o);
  if (v) { if (mode == 0) { spec(b, 2, a, V, 0, 0, 0); turn(b, V, W, b->c1, b->s1, 0); } else { spec(b, 2, a, V, -1, cut, ramp); turn(b, V, W, b->c1, b->s1, 0); spec(b, 2, a, V, 1, cut, ramp); turn(b, V, W, b->c2, b->s2, 1); } back(b, W, 2, o); }
  return far > 0;
}
/* somma delle fasce per i prossimi n campioni; la memoria si libera */
void take(int o, int n) { for (int c = 0; c < 4; c++) { F *x = B[0].out[c], *y = B[1].out[c], *d = blk[c]; int s = o & (OB - 1); for (int i = 0; i < n; i++) { int p = (s + i) & (OB - 1); d[i] = x[p] + y[p]; x[p] = y[p] = 0; } } }
