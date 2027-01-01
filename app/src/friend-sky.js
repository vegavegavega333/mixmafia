// ======================= La rete degli amici: tu al centro, attorno i DJ con cui hai avuto a che fare =======================
// Inserito da build.js dentro app.js, prima di friends.js. Sta al centro della vista Amici quando nessuna chat è aperta. Ogni DJ è una cellula di polvere con la sua
// foto: più vi siete sentiti (messaggi, brani, back to back) più è grande, vicina, e più il fascio di fili che vi lega è fitto. I colori sono i suoi generi, se li mostra.
// Da sola sta ferma e non consuma niente: ogni tanto una scintilla corre lungo un filo, poi il disegno si spegne di nuovo. Si muove quando la tocchi.
const Sky = (() => {
  const FOV = 3.17, N = 32000, GROW = 1500, ME = [214, 222, 244], WH = [236, 240, 255], PANEL = 288, esc = escapeHtml;
  let el = null, cv = null, box = null, people = [], sig = '', lit = null, pick = null, shown = false;
  const no0 = -1, by = (no) => people.find((x) => x.no === no) || null;

  // ---------- chi c'è, e quanto vi siete sentiti ----------
  const TIE = { msg: 1, track: 4, soul: 5, play: 10, min: 0.25 }, raw = (t) => Object.keys(TIE).reduce((s, k) => s + ((t && t[k]) || 0) * TIE[k], 0);
  const times = (n, a, b) => `${n.toLocaleString('it-IT')} ${n === 1 ? a : b}`, hours = (m) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ' ' + (m % 60) + ' min' : ''}`);
  const short = (t) => [t.play && times(t.play, 'back to back', 'back to back'), t.track && times(t.track, 'brano', 'brani'), t.msg && times(t.msg, 'messaggio', 'messaggi')].filter(Boolean).slice(0, 2).join(', ');
  // con chi hai suonato senza essere amici: se lo ricorda solo questo PC
  const met = (() => { try { const l = JSON.parse(localStorage.getItem('mm_met') || '[]'); return Array.isArray(l) ? l.filter((x) => x && Number.isInteger(x.no) && typeof x.name === 'string') : []; } catch (e) { return []; } })();
  function gather() {
    const L = Friends.list.map((f) => ({ no: f.no, name: f.name, kind: 'ok', f, tie: f.tie || {}, raw: raw(f.tie), since: f.since, dj: DjCard.of(f.no) })), has = new Set(L.map((x) => x.no)), add = (x, kind) => { if (has.has(x.no) || x.no === Friends.me.no) return; has.add(x.no); L.push({ no: x.no, name: x.name, kind, x, tie: x.tie || {}, raw: raw(x.tie), since: x.at || 9e15 }); };
    Friends.asks.forEach((x) => add(x, 'ask')); Friends.sent.forEach((x) => add(x, 'sent')); met.forEach((x) => add(x, 'met'));
    const top = Math.max(40, ...L.map((x) => x.raw)); for (const x of L) x.w = Math.log1p(x.raw) / Math.log1p(top); return L.sort((a, b) => a.since - b.since || a.no - b.no);
  }

  // ---------- dove stanno: io al centro, gli altri tanto più vicini quanto più vi sentite. Nessuno sta sopra un altro ----------
  // la rete prende la forma del riquadro: larga sul computer, più raccolta dove c'è meno spazio
  const shape = () => { const r = el.getBoundingClientRect(), a = clamp(r.width / Math.max(1, r.height), 0.7, 2.4); return [Math.sqrt(a) * 1.12, 1.02 / Math.sqrt(a)].map((x) => +x.toFixed(1)); };
  function place(P) {
    const [X, Y] = shape(), k = P.length > 24 ? Math.max(0.55, Math.sqrt(24 / P.length)) : 1; P.forEach((p, i) => { const q = p.kind === 'ok' ? 1 : 0.72, a = i * 2.39996 - 0.42, r = 1.2 + (1 - p.w) * 0.75 + (p.kind === 'ok' ? 0 : 0.15); p.R = (0.25 + 0.2 * p.w) * q * k; p.r = r; p.at = [Math.cos(a) * r * X, Math.sin(a) * r * Y, Math.sin(i * 1.7 + 0.6) * 0.42]; });
    for (let n = 0; n < 220; n++) {
      for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) { const a = P[i], b = P[j], dx = b.at[0] - a.at[0], dy = (b.at[1] - a.at[1]) / 1.25, l = Math.hypot(dx, dy) || 0.01, m = (a.R + b.R) * 1.34 + 0.16 * k; if (l < m) { const f = (m - l) * 0.3 / l; a.at[0] -= dx * f; a.at[1] -= dy * f; b.at[0] += dx * f; b.at[1] += dy * f; } }
      for (const p of P) { const l = Math.hypot(p.at[0] / X, p.at[1] / Y) || 0.01, f = (p.r - l) * 0.05 / l, m = 0.5 + p.R * 1.3 + 0.2, d = Math.hypot(p.at[0], p.at[1]) || 0.01; p.at[0] += p.at[0] * f; p.at[1] += p.at[1] * f; if (d < m) { p.at[0] *= m / d; p.at[1] *= m / d; } }
    }
  }
  // la materia. Per ogni vertice: posto, cellula (centro e raggio), colore e forza, [misura, fase, posto lungo il filo o -1, di chi è]
  function body(P) {
    const D = [], L = [], rnd = Galaxy.rng(P.map((p) => p.no).join() + '|'), gs = () => (rnd() + rnd() + rnd() - 1.5) * 0.9, mix = Galaxy.mix, put = (S, p, c, R, col, al, sz, ph, u, o) => S.push(p[0], p[1], p[2], c[0], c[1], c[2], R, col[0] / 255, col[1] / 255, col[2] / 255, al, sz, ph, u, o), ball = () => { const z = rnd() * 2 - 1, f = rnd() * 6.283, q = Math.sqrt(1 - z * z); return [q * Math.cos(f), q * Math.sin(f), z]; };
    const wt = P.map((p) => p.R ** 1.6), ws = wt.reduce((a, b) => a + b, 0.5), cell = (o, at, R, n, cols, dim) => {
      const s = [rnd() * 6, rnd() * 6, rnd() * 6], lobe = (d) => 1 + 0.1 * Math.sin(d[0] * 2.8 + s[0]) + 0.08 * Math.sin(d[1] * 3.6 + s[1] + d[2]) + 0.05 * Math.sin(d[2] * 5 + s[2]), at3 = (d, r) => at.map((x, i) => x + d[i] * R * r * lobe(d)), C = cols.map(([c, v]) => ({ c, v, d: ball() }));
      for (let j = 0; j < n; j++) {
        const r = rnd(), d = ball(), skin = Math.sin(d[0] * 5 + s[1]) + Math.sin(d[1] * 6 + s[2]) + Math.sin(d[2] * 5 + s[0]) > -0.7, edge = r > 0.3 && r < 0.8 && skin, rr = r <= 0.3 ? 0.35 + 0.6 * Math.sqrt(rnd()) : edge ? 0.97 + gs() * 0.05 : 1 + rnd() ** 2 * 0.5;
        // ogni genere ha la sua zona di membrana, grande quanto lo suona
        let b = C[0], m = -9; for (const q of C) { const v = (d[0] * q.d[0] + d[1] * q.d[1] + d[2] * q.d[2]) * 0.8 + Math.sqrt(q.v) * 1.5 + gs() * 0.18; if (v > m) { m = v; b = q; } }
        const w = rnd(); put(D, at3(d, rr), at, R, w < 0.12 ? WH : mix(b.c, WH, rnd() * 0.28), (edge ? 0.95 : 0.5) * (0.4 + rnd() * 0.7) * dim, 1.5 + rnd() ** 3 * 1.5, rnd(), -1, o);
      }
      put(D, at, at, R, C[0].c, 0.1 * dim, 400 * R, 0.5, -1, o); put(D, at, at, R, C[0].c, 0.13 * dim, 230 * R, 0.5, -1, o);
    };
    cell(0, [0, 0, 0], 0.46, Math.round(N * 0.16), [[ME, 1]], 0.9);
    P.forEach((p, i) => {
      const o = i + 1, H = p.dj && p.dj.g.length ? DjCard.hues(p.dj) : null, cols = H ? p.dj.g.map((g, j) => [H[j], g[1]]) : [[Galaxy.RGB[p.no % 6], 1]], c = (p.c = cols[0][0]), ok = p.kind === 'ok', dim = ok ? 1 : p.kind === 'ask' ? 0.8 : 0.42; cell(o, p.at, p.R, Math.round(Math.min(2400, N * 0.62 * wt[i] / ws)), cols, dim);
      // il legame: più vi sentite più fili, e più polvere che ci viaggia dentro
      const n = ok ? Math.round(3 + 15 * p.w) : 2, l = Math.hypot(...p.at), side = [-p.at[1] / l, p.at[0] / l, 0], bend = 0.16 * (i % 2 ? 1 : -1), al = (0.15 + 0.17 * p.w) * (ok ? 1 : 0.55), wide = 0.05 + 0.1 * p.w;
      const line = (f, g, h) => { const M = [0.34, 0.68].map((u, k) => p.at.map((x, j) => x * u + side[j] * (bend + f * wide * 2.2 + (k ? g : -g) * wide) * l * 0.62 + (j === 2 ? h * wide * 2.4 : 0))); return (u) => { const v = 1 - u; return [0, 1, 2].map((j) => 3 * v * v * u * M[0][j] + 3 * v * u * u * M[1][j] + u * u * u * p.at[j]); }; };
      for (let s = 0; s < n; s++) {
        const at = line(gs(), gs(), gs()), ph = rnd(); let was = at(0); for (let k = 1; k <= 26; k++) { const u = k / 26, q = at(u); for (const [x, y] of [[was, (k - 1) / 26], [q, u]]) put(L, x, p.at, p.R, mix(ME, c, Math.min(1, y * 1.5)), al, 1, ph, y, o); was = q; }
        if (ok) for (let k = 0, m = Math.round(8 + 44 * p.w); k < m; k++) { const u = 0.14 + rnd() * 0.74, q = at(u).map((x) => x + gs() * 0.03); put(D, q, p.at, p.R, mix(mix(ME, c, Math.min(1, u * 1.5)), WH, rnd() * 0.3), 0.3 + rnd() * 0.45, 1.3 + rnd() * 0.9, ph, u, o); }
      }
    });
    for (let j = 0; j < 700; j++) { const d = ball(), r = 1.8 + rnd() * 3.2; put(D, [d[0] * r * 1.3, d[1] * r * 0.9, d[2] * r * 0.7], [0, 0, 0], 9, [132, 138, 162], 0.26, 1.2, rnd(), -1, -1); }
    return [new Float32Array(L), new Float32Array(D)];
  }

  const VS = `attribute vec3 p;attribute vec4 c,a,b;uniform vec4 r,s,h,g,t;uniform vec3 m;uniform vec4 sp[3];uniform vec2 wv[3];varying vec4 k;
float L(float H){return H<-.5?1.:abs(b.w-H)<.5?1.55:b.w<.5&&b.w>-.5?.85:.24;}
void main(){vec3 o=p;float T=s.x,P=b.y,f=0.,A=a.w;vec3 q=p-c.xyz;
if(b.z<0.&&b.w>-.5){float l=length(q),R=l/c.w,F=.5*sin(T*.3+b.w*2.)+.22*sin(T*.55-R*2.4+b.w);q.xz=vec2(q.x*cos(F)-q.z*sin(F),q.x*sin(F)+q.z*cos(F));q*=1.+.03*sin(T*.9+b.w*1.7)+.025*sin(T*1.1+q.x/c.w*3.+P*2.);
for(int i=0;i<3;i++)if(abs(wv[i].x-b.w)<.5){float e=R-wv[i].y*1.3,E=exp(-e*e*26.)*exp(-wv[i].y*1.7);f+=E*1.2;q*=1.+.09*E;}o=c.xyz+q;}
else if(b.z>=0.){float w=sin(b.z*3.1416);o+=w*.022*vec3(sin(T*.8+P*40.),cos(T*.7+P*31.),sin(T*.6+P*23.));
for(int i=0;i<3;i++)if(abs(sp[i].x-b.w)<.5){float x=(b.z-sp[i].y)*sp[i].z-P*.07;f+=sp[i].w*(x>0.?exp(-x*x*3000.):exp(x*9.));}}
float K=clamp(g.x*1.6-(b.w<.5?0.:.25)-P*.35,0.,1.);K=1.-pow(1.-K,3.);if(b.w>.5)o*=K;A*=K;
o-=t.xyz;float x=o.x*r.x+o.z*r.y,z=o.z*r.x-o.x*r.y,y=o.y*r.z-z*r.w;z=z*r.z+o.y*r.w;float d=max(.05,s.y-z);
vec2 V=vec2(x,y)*FV/d-m.xy;float G=m.z*exp(-dot(V,V)/.05);V*=G*(.1+.28*fract(P*5.))*(b.z<0.?1.:sin(b.z*3.1416))*d/FV;if(b.x<12.){x+=V.x;y+=V.y;}
gl_Position=vec4((x*FV+g.y*d)*s.z,-y*FV+t.w*d,0.,d);
A*=mix(L(h.x),L(h.y),h.z)*(1.+f*2.2+(b.x<12.?G*1.1:0.))*(b.x<12.?.82+.18*sin(T*(.5+P)+P*50.):1.)*mix(1.1,.62,clamp((d-s.y)/1.6+.5,0.,1.));
float u=clamp(.74+f*.8+G*.6,0.,1.);vec3 C=mix(vec3(dot(a.xyz,vec3(.32,.42,.26)))*vec3(.86,.9,1.02),a.xyz,u);C=mix(C,vec3(1.),min(1.,f)*.45);
k=vec4(C,A);gl_PointSize=clamp(b.x*s.w*(b.x>12.?g.z*g.w/d:clamp(sqrt(g.w/d),.8,1.9))*(1.+min(1.,f)*.35),1.,360.);}`.replace(/FV/g, FOV.toFixed(2)),
    FS = 'precision mediump float;varying vec4 k;uniform highp float n;void main(){float a=k.a;if(n>.5){float d=length(gl_PointCoord-.5)*2.;a*=1.-smoothstep(0.,1.,d);}a=clamp(a,0.,1.);gl_FragColor=vec4(k.rgb*a,a);}';

  // ---------- il disegno ----------
  const V = (() => {
    const cam = { yaw: 0, pitch: 0, D: 7, x: 0, y: 0 }, to = { ...cam }, K = Object.keys(cam); let gl = null, g2 = null, pr = null, U = {}, B = [null, null], n = [0, 0], data = [], raf = 0, last = 0, drawn = 0, w = 1, h = 1, px = 1, lean = 1, T = 5, gain = 0, awake = 0, grow = 1, t0 = 0, D0 = 7, mid = [0, 0], inset = 0, inTo = 0, hot = [-1, -1, 1], aim = null, reach = [0, 0, 0], hold = false, spin = [0, 0], tm = 0, moved = false, slow = [0, 0], frames = 0;
    const SP = []; // scintille: { i, t, out }
    const still = () => Motion.still, stride = 60;
    function init() {
      gl = cv.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: 'low-power' }); if (!gl) return false; const sh = (ty, s) => { const x = gl.createShader(ty); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) console.warn('rete', gl.getShaderInfoLog(x)); return x; };
      pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); 'pcab'.split('').forEach((x, i) => gl.bindAttribLocation(pr, i, x)); gl.linkProgram(pr); if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return false; gl.useProgram(pr); for (const x of ['r', 's', 'h', 'g', 't', 'm', 'sp', 'wv', 'n']) U[x] = gl.getUniformLocation(pr, x);
      for (let i = 0; i < 4; i++) gl.enableVertexAttribArray(i); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_COLOR); gl.clearColor(0, 0, 0, 0); B = [gl.createBuffer(), gl.createBuffer()]; fill(); return true;
    }
    function fill() { n = data.map((x) => x.length / 15); if (gl) data.forEach((x, i) => { gl.bindBuffer(gl.ARRAY_BUFFER, B[i]); gl.bufferData(gl.ARRAY_BUFFER, x, gl.STATIC_DRAW); }); }
    function mount() { if (!init()) { gl = null; g2 = cv.getContext('2d'); } cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); gl = null; }); cv.addEventListener('webglcontextrestored', () => { init(); go(); }); }
    const rot = (p) => { const x = p[0] - cam.x - mid[0], y = p[1] - cam.y - mid[1], z = p[2], cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch), z1 = z * cy - x * sy; return [x * cy + z * sy, y * cp - z1 * sp, z1 * cp + y * sp]; };
    // in pixel della pagina: [x, y, scala, quanto è lontano]
    const at = (p) => { const v = rot(p), d = Math.max(0.05, cam.D - v[2]), f = FOV * h / 2 / d; return [w / 2 - inset / 2 + v[0] * f, h / 2 + v[1] * f, f, d]; };
    const ease = (i) => { const k = clamp(grow * 1.6 - (i ? 0.25 : 0) - 0.12, 0, 1); return 1 - (1 - k) ** 3; };
    function fit() {
      let x0 = -0.6, x1 = 0.6, y0 = -0.6, y1 = 0.72; for (const p of people) { x0 = Math.min(x0, p.at[0] - p.R * 1.5); x1 = Math.max(x1, p.at[0] + p.R * 1.5); y0 = Math.min(y0, p.at[1] - p.R * 1.4); y1 = Math.max(y1, p.at[1] + p.R * 1.4 + 0.16); }
      mid = [(x0 + x1) / 2, (y0 + y1) / 2]; D0 = Math.max(3.6, FOV * Math.max((y1 - y0) / 2, (x1 - x0) / 2 * h / Math.max(200, w - inTo))) + 0.35; if (!moved) to.D = D0; to.D = clamp(to.D, 1.4, D0 * 1.3);
    }
    function size() { const r = el.getBoundingClientRect(); if (!r.width || !r.height) return; w = r.width; h = r.height; px = Math.min(1.6, devicePixelRatio || 1) * lean; cv.width = Math.round(w * px); cv.height = Math.round(h * px); const was = D0; fit(); if (was !== D0 && !frames) cam.D = to.D; go(); }
    // uno in più o in meno: la rete si riapre da poco più dentro invece di saltare
    function set(P, fresh, anew) { data = body(P); fill(); fit(); if (fresh) { grow = still() ? 1 : 0; t0 = performance.now(); cam.D = to.D * 1.08; } else if (anew && !still()) { grow = 0.45; t0 = performance.now() - GROW * 0.45; } go(700); }
    function fire(i, out) { if (still() || !shown || !people[i - 1]) return; if (SP.length > 2) SP.shift(); SP.push({ i, t: performance.now(), out }); go(); }
    // ogni tanto pensa a qualcuno: più spesso a chi senti di più. Tra una volta e l'altra non si disegna niente
    function think() { clearTimeout(tm); if (!shown || still() || !people.length) return; const over = lit && lit !== no0; tm = setTimeout(() => { if (!document.hidden && !hold && !SP.length) { const L = people.filter((p) => p.kind === 'ok'); if (over) fire(people.findIndex((p) => p.no === lit) + 1, Math.random() < 0.5); else if (L.length) { let r = Math.random() * L.reduce((s, p) => s + 0.15 + p.w, 0), q = L[0]; for (const p of L) if ((r -= 0.15 + p.w) < 0) { q = p; break; } fire(people.indexOf(q) + 1, Math.random() < 0.5); } } think(); }, over ? 2600 : 6000 + Math.random() * 6000); }
    function light(no) { const i = no == null ? -1 : no === no0 ? 0 : people.findIndex((p) => p.no === no) + 1; if (i === hot[1]) return; hot = [hot[2] > 0.5 ? hot[1] : hot[0], i, still() ? 1 : 0]; if (i > 0) fire(i, true); think(); go(300); }
    function paint(now) {
      if (!gl) { if (g2) flat(); return; } const sp = new Float32Array(12).fill(-9), wv = new Float32Array(6).fill(-9); SP.forEach((q, j) => { const e = (now - q.t) / 1000, u = e / 1.05; sp.set([u < 1.35 ? q.i : -9, q.out ? u : 1 - u, q.out ? 1 : -1, u > 1 ? Math.max(0, 1 - (u - 1) * 3) : Math.min(1, u * 6)], j * 4); if (e > 1) wv.set([q.out ? q.i : 0, e - 1], j * 2); });
      gl.viewport(0, 0, cv.width, cv.height); gl.clear(gl.COLOR_BUFFER_BIT); gl.uniform4f(U.r, Math.cos(cam.yaw), Math.sin(cam.yaw), Math.cos(cam.pitch), Math.sin(cam.pitch)); gl.uniform4f(U.s, T, cam.D, h / w, px); gl.uniform4f(U.h, hot[0], hot[1], hot[2], 0); gl.uniform4f(U.g, grow, -inset / h, h / 760, D0); gl.uniform4f(U.t, cam.x + mid[0], cam.y + mid[1], 0, 0);
      gl.uniform3f(U.m, (reach[0] - w / 2 + inset / 2) / (h / 2), (reach[1] - h / 2) / (h / 2), hold ? 0 : reach[2]); gl.uniform4fv(U.sp, sp); gl.uniform2fv(U.wv, wv);
      for (const i of [0, 1]) { if (!n[i]) continue; gl.uniform1f(U.n, i); gl.bindBuffer(gl.ARRAY_BUFFER, B[i]); [[3, 0], [4, 12], [4, 28], [4, 44]].forEach(([c, o], j) => gl.vertexAttribPointer(j, c, gl.FLOAT, false, stride, o)); gl.drawArrays(i ? gl.POINTS : gl.LINES, 0, n[i]); }
    }
    // senza scheda video: gli stessi posti, meno puntini
    function flat() {
      g2.setTransform(px, 0, 0, px, 0, 0); g2.globalCompositeOperation = 'source-over'; g2.clearRect(0, 0, w, h); g2.globalCompositeOperation = 'lighter'; const lit1 = (o) => (hot[1] < 0 ? 1 : o === hot[1] ? 1.5 : o === 0 ? 0.85 : 0.24);
      const [L, D] = data, col = (S, i) => `rgb(${[7, 8, 9].map((j) => (S[i + j] * 255) | 0)})`; for (let i = 0; L && i < L.length; i += 30) { const a = at(L.subarray(i, i + 3)), b = at(L.subarray(i + 15, i + 18)); g2.globalAlpha = Math.min(1, L[i + 10] * lit1(L[i + 14]) * grow); g2.strokeStyle = col(L, i); g2.beginPath(); g2.moveTo(a[0], a[1]); g2.lineTo(b[0], b[1]); g2.stroke(); }
      for (let i = 0; D && i < D.length; i += 45) { const z = D[i + 11]; if (z > 12) continue; const a = at(D.subarray(i, i + 3)); g2.globalAlpha = Math.min(1, D[i + 10] * lit1(D[i + 14]) * grow); g2.fillStyle = col(D, i); g2.fillRect(a[0], a[1], z * 0.8, z * 0.8); }
    }
    function frame(now) {
      raf = 0; if (!shown || document.hidden) return; const gap = last ? now - last : 16, dt = Math.min(50, gap); last = now; const st = still(); while (SP.length && now - SP[0].t > 2100) SP.shift();
      if (grow < 1) { grow = st ? 1 : Math.min(1, (now - t0) / GROW); } const act = hold || now < awake || SP.length > 0 || grow < 1; gain = st ? 0 : gain + ((act ? 1 : 0) - gain) * (1 - Math.exp(-dt / (act ? 160 : 420))); if (!act && gain < 0.02) gain = 0; T += dt / 1000 * gain;
      if (!hold && (spin[0] || spin[1])) { to.yaw += spin[0] * dt; to.pitch = clamp(to.pitch + spin[1] * dt, -1.2, 1.2); const f = Math.exp(-dt / 260); spin = spin.map((x) => (Math.abs(x * f) < 2e-5 ? 0 : x * f)); }
      const e = st ? 1 : 1 - Math.exp(-dt / 90); let mv = 0; for (const k of K) { const d = (to[k] - cam[k]) * e; cam[k] = Math.abs(to[k] - cam[k]) < 2e-4 ? to[k] : cam[k] + d; mv += Math.abs(d); } { const d = (inTo - inset) * e; inset = Math.abs(inTo - inset) < 0.3 ? inTo : inset + d; mv += Math.abs(d); }
      if (hot[2] < 1) hot[2] = st ? 1 : Math.min(1, hot[2] + dt / 190); const q = st ? 1 : 1 - Math.exp(-dt / 70); if (aim) { reach[0] += (aim[0] - reach[0]) * q; reach[1] += (aim[1] - reach[1]) * q; } reach[2] += ((aim && !st ? 1 : 0) - reach[2]) * q; if (!aim && reach[2] < 0.01) reach[2] = 0;
      const fast = hold || mv > 1e-3 || grow < 1 || (aim && now < awake); let air = false; try { Soul.pulse(now); air = Soul.live; } catch (x) { /* nessun deck */ }
      if (now - drawn > (fast && !air ? 0 : 30) || st) {
        // la qualità si sceglie una volta sola, all'inizio: un PC lento parte con meno pixel e resta così, non peggiora mentre la guardi
        if (fast && frames < 50 && drawn && now - drawn < 400) { slow[0] += now - drawn; slow[1]++; if (++frames === 50 && slow[0] / slow[1] > 42 && lean === 1) { lean = 0.66; size(); } } drawn = now; paint(now); labels(mv > 1e-3 || grow < 1); }
      if (!st && (act || gain || mv > 1e-4 || hot[2] < 1 || (!aim && reach[2]))) raf = requestAnimationFrame(frame); else { last = 0; drawn = 0; }
    }
    function go(ms = 0) { if (ms) awake = Math.max(awake, performance.now() + ms); if (!raf && shown && cv) { last = 0; raf = requestAnimationFrame(frame); } }
    function stop() { cancelAnimationFrame(raf); raf = 0; clearTimeout(tm); SP.length = 0; aim = null; reach[2] = 0; hold = false; spin = [0, 0]; }
    function reset() { moved = false; spin = [0, 0]; Object.assign(to, { yaw: 0, pitch: 0, x: 0, y: 0, D: D0 }); go(200); }
    return { mount, size, set, fire, think, light, go, stop, reset, at, ease, get on() { return !!raf; }, get gpu() { return !!gl; }, get moved() { return moved; }, get T() { return T; }, get px() { return px; }, get wh() { return [w - inset, h]; },
      room(v) { if (v === inTo) return; inTo = v; fit(); if (still()) inset = v; go(200); }, near(x, y) { aim = x == null ? null : [x, y]; if (aim && reach[2] < 0.02) reach = [x, y, reach[2]]; go(650); }, grab(v) { hold = v; if (v) spin = [0, 0]; go(); }, fling(v) { spin = v; go(); },
      turn(dx, dy) { moved = true; const s = 2.6 / Math.min(w, h); to.yaw += dx * s; to.pitch = clamp(to.pitch - dy * s, -1.2, 1.2); go(200); return [dx * s, -dy * s]; }, zoom(f, x, y) { moved = true; const D = to.D, N2 = clamp(D / f, 1.4, D0 * 1.3), k = (D - N2) / (FOV * h / 2); to.D = N2; if (f > 1) { to.x += (x - w / 2 + inset / 2) * k * Math.cos(cam.yaw); to.y += (y - h / 2) * k; } else { const e = clamp((N2 - D) / Math.max(0.01, D0 - D), 0, 1); to.x *= 1 - e; to.y *= 1 - e; } to.x = clamp(to.x, -3, 3); to.y = clamp(to.y, -2, 2); go(200); } };
  })();

  // ---------- le foto e i nomi, sopra il disegno ----------
  const nodes = new Map();
  const note = (p) => (p.kind === 'ask' ? 'Vuole la tua amicizia' : p.kind === 'sent' ? 'In attesa' : p.kind === 'met' ? 'Avete suonato insieme' : p.f.fresh ? 'Ti ha scritto' : '');
  function dress() {
    const L = [{ no: no0, me: true }, ...people], live = new Set(L.map((p) => p.no)); for (const [k, e] of nodes) if (!live.has(k)) { e.remove(); nodes.delete(k); }
    L.forEach((p) => {
      let e = nodes.get(p.no); if (!e) { e = document.createElement('button'); e.className = 'sk-dj' + (p.me ? ' me' : ''); e.dataset.sk = p.no; box.append(e); nodes.set(p.no, e); }
      const on = !p.me && p.kind === 'ok' && Friends.on(p.no), s = p.me ? '' : note(p), html = p.me ? `<span class="fr-av">${Friends.avatar()}</span><b>Tu</b>` : `<span class="fr-av${on ? ' live' : ''}">${Friends.face(p)}</span><b>${esc(p.name)}<small>${esc(s || short(p.tie) || (p.kind === 'ok' ? 'Siete amici' : ''))}</small></b>`;
      if (e._h !== html) { e._h = html; e.innerHTML = html; } e.classList.toggle('say', !!s); e.classList.toggle('dim', !p.me && p.kind !== 'ok'); e.classList.toggle('news', !p.me && (p.kind === 'ask' || (p.kind === 'ok' && p.f.fresh))); e.setAttribute('aria-label', p.me ? 'Tu: che DJ sei per i tuoi amici' : `${p.name}${s ? ', ' + s.toLowerCase() : ''}${on ? ', online' : ''}`);
      e.classList.toggle('on', pick === p.no); e.setAttribute('aria-pressed', pick === p.no); e._w = 0;
    }); labels(true);
  }
  function labels(moved) {
    if (!moved) return; const [w, h] = V.wh, L = [{ no: no0, at: [0, 0, 0], R: 0.46, w: 2, i: 0 }, ...people.map((p, i) => ({ no: p.no, at: p.at, R: p.R, w: p.w, i: i + 1 }))], boxes = [], tip = el.querySelector('.sk-tip'), hot = (o) => (o.no === lit || o.no === pick ? 1 : 0);
    for (const o of L) { const k = V.ease(o.i), q = V.at(o.at.map((x) => x * k)); o.x = q[0]; o.y = q[1]; o.d = q[3]; o.s = clamp(o.R * q[2] * 1.2, 24, 190); o.k = k; const e = (o.e = nodes.get(o.no)); if (!e) continue; e.style.transform = `translate(${o.x.toFixed(1)}px,${o.y.toFixed(1)}px)`; e.style.setProperty('--s', o.s.toFixed(1) + 'px'); e.style.opacity = Math.min(1, k * 1.4).toFixed(2); boxes.push([o.x - o.s / 2, o.y - o.s / 2, o.x + o.s / 2, o.y + o.s / 2, o.no]); }
    [...L].sort((a, b) => b.d - a.d).forEach((o, z) => { if (o.e) o.e.style.zIndex = hot(o) ? 90 : z + 1; });
    if (!tip.hidden && tip.offsetWidth) boxes.push([tip.offsetLeft, tip.offsetTop, tip.offsetLeft + tip.offsetWidth, tip.offsetTop + tip.offsetHeight, 0]);
    for (const o of L.sort((a, b) => hot(b) - hot(a) || b.w - a.w)) { if (!o.e) continue; const b = o.e.lastElementChild; if (!o.e._w) { o.e._w = b.offsetWidth; o.e._h2 = b.offsetHeight; } const lw = o.e._w / 2 + 3, y = o.y + o.s / 2 + o.s * 0.3, r = [o.x - lw, y, o.x + lw, y + o.e._h2], bad = !hot(o) && (r[0] < 0 || r[2] > w + 4 || r[3] > h || boxes.some((q) => q[4] !== o.no && r[0] < q[2] && r[2] > q[0] && r[1] < q[3] && r[3] > q[1])); o.e.classList.toggle('mute', bad); if (!bad) boxes.push([...r, 0]); }
    el.classList.toggle('moved', V.moved);
  }
  const over = (no) => { if (lit === no) return; lit = no; for (const [k, e] of nodes) { e.classList.toggle('is', k === no); e._w = 0; } V.light(no ?? pick); labels(true); };

  // ---------- chi guardi: a destra chi è ----------
  function choose(no) { pick = no != null && (no === no0 || by(no)) ? no : null; for (const [k, e] of nodes) { e.classList.toggle('on', k === pick); e.setAttribute('aria-pressed', k === pick); e._w = 0; } V.light(pick ?? lit); el.classList.toggle('open', pick !== null); V.room(pick !== null && innerWidth > 760 ? PANEL : 0); labels(true); Friends.paintProf(); }
  // "voi due": solo quello che c'è stato davvero
  const pair = (t, since) => DjSoul.sec('Voi due', DjSoul.kv([t.play && ['Back to back', t.play], t.min && ['Suonato insieme', hours(t.min)], t.track && ['Brani mandati', t.track], t.msg && ['Messaggi', t.msg.toLocaleString('it-IT')], t.soul && ['Soul e switch', t.soul], since && ['Amici dal', new Date(since).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' })]]));
  function about(f) { const dj = DjCard.of(f.no); return `<div class="dj-b fr-dj">${pair(f.tie || {}, f.since)}</div>` + (dj ? `<h4>Che DJ è</h4>${DjCard.html(dj)}` : `<p class="fr-hush">${esc(f.name)} non mostra ancora che DJ è. Lo sceglie dalla sua foto, al centro della sua rete.</p>`); }
  function mine() {
    const on = !!(Friends.me && Friends.me.dj), dj = DjCard.make(); return `<div class="fr-card"><span class="fr-av big">${Friends.avatar()}</span><b>${esc(Friends.me.name)}</b><small>${times(Friends.list.length, 'amico', 'amici')}</small></div>
      <div class="fr-share"><div><b id="skShare">Mostra agli amici che DJ sei</b><small>${dj || on ? (on ? 'Lo vedono i tuoi amici, e solo loro.' : 'Vedrebbero quello che c\'è qui sotto. Mai titoli né file.') : `Si accende dopo ${DjCard.MIN} brani suonati.`}</small></div><button class="fr-sw" role="switch" aria-checked="${on}" aria-labelledby="skShare" data-f="share"${dj || on ? '' : ' disabled'}><i></i></button></div>${dj ? DjCard.html(dj, true) : ''}`;
  }
  function panel() {
    if (pick === null) return ''; const x = (h) => `<button class="fr-ic sk-x" data-f="unpick" title="Chiudi" aria-label="Chiudi">${Friends.I.no}</button>${h}`; if (pick === no0) return x(mine()); const p = by(pick); if (!p || p.kind === 'ok') return ''; const card = (sub, btn) => x(`<div class="fr-card"><span class="fr-av big">${Friends.face(p)}</span><b>${esc(p.name)}</b><small>${sub}</small>${btn}</div>`);
    if (p.kind === 'ask') return card(p.x.note ? `«${esc(p.x.note)}»` : 'Vuole la tua amicizia', `<button class="primary" data-f="yes" data-no="${p.no}">Accetta</button><button class="fr-out" data-f="no" data-no="${p.no}">Rifiuta</button>`); if (p.kind === 'sent') return card('Non ha ancora risposto', `<button class="fr-out" data-f="unask" data-no="${p.no}">Ritira la richiesta</button>`);
    return card('Avete suonato insieme', `<button class="primary" data-frask="${esc(p.name + '#' + p.no)}">Chiedi l'amicizia</button>`) + `<div class="dj-b fr-dj">${pair(p.tie)}</div>`;
  }

  // ---------- dentro la vista ----------
  function mount(root) {
    el = document.createElement('section'); el.className = 'panel fr-sky'; el.setAttribute('aria-label', 'La tua rete'); el.innerHTML = '<canvas aria-hidden="true"></canvas><div class="sk-tags"></div><div class="sk-h"><b></b><span></span></div><button class="sk-tip" data-sk="-1"></button><button class="fr-ic sk-all" data-f="skall" title="Vedi tutta la rete" aria-label="Vedi tutta la rete"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg></button>';
    root.append(el); cv = el.firstChild; box = el.querySelector('.sk-tags'); new ResizeObserver(() => { if (shown) { V.size(); paint(); } }).observe(el);
    const F = new Map(), rel = (e) => { const r = el.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }; let drag = false, down = null, dist = 0, v = [0, 0], t0 = 0;
    el.addEventListener('pointerdown', (e) => { if (e.target.closest('.sk-tip,.sk-all')) return; const p = rel(e); F.set(e.pointerId, p); if (F.size === 1) { down = p; drag = false; } else { const [a, b] = [...F.values()]; dist = Math.hypot(a[0] - b[0], a[1] - b[1]); drag = true; } });
    el.addEventListener('pointermove', (e) => {
      const p = rel(e), o = F.get(e.pointerId); if (!o) { if (e.pointerType === 'mouse') { V.near(...p); const b = e.target.closest('.sk-dj'); over(b ? +b.dataset.sk : null); } return; } F.set(e.pointerId, p); if (!drag && Math.hypot(p[0] - down[0], p[1] - down[1]) < 5) return; if (!drag || F.size === 1 && !el.classList.contains('drag')) { drag = true; try { el.setPointerCapture(e.pointerId); } catch (x) { } el.classList.add('drag'); V.grab(true); }
      if (F.size === 2) { const [a, b] = [...F.values()], n = Math.hypot(a[0] - b[0], a[1] - b[1]); if (dist) V.zoom(n / dist, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); dist = n; } else { v = V.turn(p[0] - o[0], p[1] - o[1]); t0 = performance.now(); }
    });
    const up = (e) => { if (!F.delete(e.pointerId) || F.size) return; V.grab(false); el.classList.remove('drag'); if (drag && performance.now() - t0 < 60) V.fling(v.map((x) => clamp(x / 16, -0.003, 0.003))); setTimeout(() => { drag = false; }, 0); };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('pointerleave', () => { V.near(null); over(null); });
    el.addEventListener('wheel', (e) => { e.preventDefault(); V.zoom(Math.exp(-clamp(e.deltaY * (e.deltaMode ? 30 : 1), -120, 120) * (e.ctrlKey ? 0.012 : 0.0024)), ...rel(e)); }, { passive: false });
    // un clic guarda chi è; un altro sulla stessa faccia apre la chat; nel vuoto si torna alla rete intera
    el.addEventListener('click', (e) => { if (drag) { e.stopPropagation(); return; } const b = e.target.closest('[data-sk]'); if (e.target.closest('[data-f]')) return; if (!b) return choose(null); const no = +b.dataset.sk, p = by(no); if (no === pick && p && p.kind === 'ok') return Friends.open(no); choose(no); });
    el.addEventListener('focusin', (e) => { const b = e.target.closest('.sk-dj'); if (b && b.matches(':focus-visible')) over(+b.dataset.sk); }); el.addEventListener('focusout', () => over(null));
    root.addEventListener('keydown', (e) => { if (e.key === 'Escape' && shown && pick !== null) { e.stopPropagation(); const n = nodes.get(pick); choose(null); if (n) n.focus({ preventScroll: true }); } });
    document.addEventListener('visibilitychange', () => { if (document.hidden) V.stop(); else if (shown) { V.go(); V.think(); } });
    setInterval(together, 60e3);
  }
  let ready = false, was = '';
  function paint() {
    const on = Friends.shown && !Friends.sel && !!Friends.me && Friends.list.length > 0, root = el.parentNode; root.classList.toggle('sky', on); if (!on) { if (shown) { shown = false; lit = null; V.stop(); } return; }
    const first = !shown; shown = true; if (!ready) { ready = true; V.mount(); } const P = gather(), s = P.map((p) => [p.no, p.kind, p.w.toFixed(1), p.dj ? JSON.stringify(p.dj.g) : ''].join()).join(';') + shape(), same = s === sig;
    if (same) P.forEach((p, i) => { const o = people[i]; p.at = o.at; p.R = o.R; p.r = o.r; p.c = o.c; }); else place(P); people = P; if (pick !== null && pick !== no0 && !by(pick)) choose(null); if (first) V.size(); if (!same) { const who = P.map((p) => p.no + p.kind).join(); V.set(P, !sig, who !== was); was = who; sig = s; } dress();
    const n = Friends.list.filter((f) => Friends.on(f.no)).length, h = el.querySelector('.sk-h'); h.firstChild.textContent = people.length; h.lastChild.textContent = `DJ nella tua rete${n ? `, ${n} online` : ''}`; const tip = el.querySelector('.sk-tip'); tip.hidden = !!Friends.me.dj || Friends.me.dj === undefined; tip.textContent = 'I tuoi amici non vedono ancora che DJ sei';
    if (first) { V.think(); DjCard.fresh(); }
  }
  // è arrivato o partito qualcosa: la scintilla corre davvero dalla parte giusta
  function news(no, out) { const i = people.findIndex((p) => p.no === no); if (shown && i >= 0) V.fire(i + 1, out); }

  // ---------- il back to back conta: i minuti li dice chi ha aperto la stanza, una volta sola per tutti e due ----------
  let mins = 0, told = 0, with_ = 0;
  function together() {
    const s = window.B2B && B2B.linked && B2B.state, u = s && s.partner && s.partner.u, m = /^(.{1,60})#(\d{4,8})$/.exec(u || ''); if (!m) { mins = told = with_ = 0; return; } const no = +m[2]; if (no !== with_) { with_ = no; mins = told = 0; } mins++; if (mins !== 2 && mins - told < 5) return; if (mins < 2) return;
    const add = mins - told, first = !told; told = mins; if (Friends.F(no)) { if (s.S && s.S.role === 'host') Friends.api('played', { no, min: add, first }); return; }
    let x = met.find((q) => q.no === no); if (!x) met.push((x = { no, name: m[1], tie: { play: 0, min: 0 } })); x.name = m[1]; x.at = x.at || Date.now(); x.tie.min += add; if (first) x.tie.play++; while (met.length > 30) met.shift(); try { localStorage.setItem('mm_met', JSON.stringify(met)); } catch (e) { /* spazio pieno */ }
  }
  return { mount, paint, news, panel, about, choose, together, all: V.reset, get shown() { return shown; }, get pick() { return pick; }, get people() { return people; }, V };
})();
