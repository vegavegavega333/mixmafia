// La sinapsi: due cellule di puntini (blu = chi esce, arancio = chi entra), tre fasci di fili (alti, medi, bassi) e il nucleo viola, che è l'effetto.
// Tutto sta in un solo programma WebGL. Un vertice: aP posto, aQ secondo posto (per cambiare forma), aC colore, aM = grandezza, gruppo, u, fase.
// Gruppi: 0 cellula blu, 1 cellula arancio, 2-4 fasci, 5 nucleo, 6 gusci del secondo effetto, 7 beat sui fasci, 8 luci dei centri.
const LabOrg = {
  B: [0.25, 0.64, 1], O: [1, 0.48, 0.24], V: [0.65, 0.55, 0.98], P: [0.93, 0.45, 0.74], W: [0.92, 0.94, 1],
  Y: [0.62, 0, -0.78], NP: 5200, NL: 1500, // Y = quanto è alto l'arco di ogni fascio
  yaw: -0.18, pitch: 0.1, zoom: 1, pan: [0, 0, 0], D: 1.45, cx: 0, cy: 0, sh: 1, morph: 1, v: { fade: 0.5, hi: 0, mid: 0.5, low: 1, amt: 0.5, sec: 0, rate: 1, la: 1, lb: 1, fx: 0.6, flash: 0, kick: 0, beat: -1, len: 16, fin: 0 },
  // mouse: x, y (−1…1 sullo schermo, x già per il lato lungo) e quanto tira; ring: l'onda di un clic; lit: gruppo in evidenza e quanto; born: 0…1 i punti si radunano
  mouse: [0, 0, 0], ring: [0, 0, 9, 0], echo: [0, 0, 9, 0], lit: [0, 0], foc: [0, 8, 0], born: 1, q: 1,
  // dai pixel della tela al posto usato da mouse e onde
  spot(x, y) { return [(x - this.w / 2) / this.h * 2, 1 - y / this.h * 2]; },
  // due onde insieme: la nuova prende il posto della più vecchia
  wave(x, y, k = 1) { const w = [...this.spot(x, y), 0, k]; if (this.ring[2] > this.echo[2]) this.ring = w; else this.echo = w; },
  // l'apertura in tre passi, così la schermata non si ferma mai ad aspettare: start (programma alla scheda video, che lo prepara per conto suo),
  // done (è pronto?), finish (puntini e primo disegno). warm li fa in anticipo su una tela sua, quando si vede la porta; take la passa alla schermata
  pre: null,
  warm() {
    if (this.gl || this.pre || LabUI.cur) return; const c = document.createElement('canvas'), P = (this.pre = { c, ok: false }); c.width = c.height = 2; if (!this.start(c)) { this.gl = this.cv = null; return; }
    const go = () => { if (this.pre !== P || P.used) return; if (!this.done()) return void setTimeout(go, 40); this.data(); setTimeout(() => { if (this.pre !== P || P.used) return; this.finish(); this.w = this.h = 2; this.dpr = 1; this.draw(0); P.ok = true; }, 30); }; setTimeout(go, 40);
  },
  take(cv) { const P = this.pre; this.pre = null; if (!P || !this.gl || this.gl.isContextLost()) { this.gl = null; this.cv = cv; return { cv, ok: false }; } P.used = true; P.c.id = cv.id; P.c.setAttribute('aria-label', cv.getAttribute('aria-label')); cv.replaceWith(P.c); return { cv: P.c, ok: P.ok }; },
  done() { const e = this.gl.getExtension('KHR_parallel_shader_compile'); return !e || this.gl.isContextLost() || this.gl.getProgramParameter(this.pr, e.COMPLETION_STATUS_KHR); },
  start(cv) {
    this.cv = cv; const gl = (this.gl = cv.getContext('webgl', { antialias: true, alpha: false, powerPreference: 'low-power' })); if (!gl) return false;
    const vs = `precision highp float;attribute vec3 aP,aQ;attribute vec4 aC,aM;varying vec4 vC;varying float vS;
uniform vec4 uCam,uView;uniform vec3 uPan,uT;uniform vec4 uA,uB,uE,uM,uR,uQ;uniform vec3 uH,uF;uniform float uD,uTime,uDpr,uLine;
const vec3 BL=vec3(.25,.64,1.),OR=vec3(1.,.48,.24),VI=vec3(.68,.56,1.);
float sq(float x){return x*x;} // pow con base negativa non è definito
float G=1.;vec2 wv(vec2 S,vec4 R){vec2 r=S-R.xy;float l=length(r),h=R.w*exp(-sq((l-R.z*.5)*5.))*exp(-R.z*.9);G+=h*.9;return S+r/(l+.01)*h*.012;}
vec3 bez(vec3 a,vec3 b,vec3 c,vec3 d,float t){float s=1.-t;return a*s*s*s+3.*b*s*s*t+3.*c*s*t*t+d*t*t*t;}
void main(){float sz=aM.x,g=aM.y,u=aM.z,f=aM.w;vec3 p=aP;vec4 c=aC;float la=uA.x,lb=uA.y,fx=uA.z,amt=uB.x,sec=uB.y,beat=uB.z,len=uB.w,fade=uE.x,mo=uE.y,flash=uE.z,rad=uE.w;
if(g<1.5){float l=length(aP);vec3 n=aP/(l+.001);float w=.045*sin(3.*n.y+2.*n.x+uTime*.16+g*2.)+.03*sin(4.5*n.z-uTime*.21+g)+.012*uH.z;p*=1.+w*smoothstep(0.,.5,l);p+=vec3(n.z,-n.x,n.y)*l*l*.022*sin(uTime*.22+f*12.);if(u>0.){float h=u-fract(uTime*.045*(.7+f*.6)+f*9.)*9.+.3,e=exp(-sq(h*(h>0.?13.:5.)));if(uLine>.5){c.rgb=mix(c.rgb,vec3(1.),e*.5);c.a*=.85+1.1*e;}else{c.rgb=mix(c.rgb,vec3(1.),e*.3);c.a*=.85+.5*e;sz*=.85+e*.4;float tk=uTime*.22+f*37.,s=step(.994,fract(sin(floor(tk)*12.9+f*78.2)*437.5))*sq(sin(fract(tk)*3.1416));sz*=1.+.8*s;c.a*=1.+1.6*s;}}}
if(g<.5){float gone=smoothstep(la-.12,la+.12,f*.92);p.x-=uD;p=mix(p,vec3(p.x+.35+.5*f,p.yz*.7),gone*.55);c.a*=mix(1.,.1,gone);c.rgb=mix(c.rgb,VI,gone*.6);}
else if(g<1.5){float on=1.-smoothstep(lb-.12,lb+.12,f*.92);p*=1.+flash*.16*(.4+f);p.x+=uD;c.a*=mix(.16,1.,on)*(1.+flash*1.2);c.rgb=mix(c.rgb,vec3(1.),flash*.35);}
else if(g<4.5||g>6.5&&g<7.5){float b=g<4.5?g-2.:aP.x;float h=b<.5?.62:b<1.5?0.:-.78,t=b<.5?uT.x:b<1.5?uT.y:uT.z;float q=u;if(g>6.5){q=(u+.5)/len;}else if(uLine<.5)q=fract(u+uTime*.012*(.6+f));
vec3 j=g<4.5?aP:vec3(0.);float w=sin(3.1416*q);p=bez(vec3(-uD,0,0),vec3(-uD*.45,h*1.18,0),vec3(uD*.45,h*1.18,0),vec3(uD,0,0),q)+j*w;if(g<4.5){p.yz+=w*.014*vec2(sin(uTime*.2+f*19.+q*5.),cos(uTime*.17+f*23.+q*4.));if(uLine>.5&&fract(f*13.)<.3){float h=q-fract(uTime*(.07+.03*f)+f*7.)*3.+.2,e=exp(-sq(h*(h>0.?30.:11.)));c.rgb=mix(c.rgb,vec3(1.),e);c.a*=1.+1.5*e*min(1.,la+lb);}}float k=smoothstep(t-.09,t+.09,q);c.rgb=mix(mix(BL,VI,smoothstep(t-.4,t,q)*.7),mix(VI,OR,smoothstep(t,t+.35,q)),k);float near=exp(-sq((q-t)*13.));c.rgb=mix(c.rgb,vec3(1.),near*.6);
if(g<4.5){c.a*=1.+near*1.4;c.a*=q<t?mix(.35,1.,la):mix(.4,1.,lb);}else{if(u>=len)c.a=0.;float hit=exp(-sq((beat-u-.5)*1.4));c.a*=.75+hit;sz*=1.+hit*2.2;c.rgb=mix(c.rgb,vec3(1.),hit*.8);}}
else if(g<5.5){float m=smoothstep(f*.45,f*.45+.55,mo);p=mix(aP,aQ,m)+sin(m*3.1416)*normalize(aP+aQ+.01)*.05;float a=u*uTime;p=vec3(p.x,p.y*cos(a)-p.z*sin(a),p.y*sin(a)+p.z*cos(a));{float go=sin(m*3.1416);sz*=1.+.25*go;c.a*=1.+.25*go;}p*=rad*(1.+.03*fx+.012*sin(uTime*.35+length(p)*4.)+.02*uH.z);c.a*=(.34+.5*fx)*mix(.3,1.,smoothstep(.08,.5,length(p)));c.rgb=mix(c.rgb*vec3(.86,.78,1.08),vec3(1.),fx*.08);}
else if(g<6.5){float r=.6+u*(.02+.09*amt);p*=r;p+=normalize(aP)*.008*sin(uTime*.25+f*30.);c.a*=sec*(.25+amt)*pow(.72,u)*(.6+.8*fx);}
else if(g>8.5){p+=.16*vec3(sin(uTime*.05+f*50.),cos(uTime*.04+f*70.),sin(uTime*.045+f*90.));c.a*=.65+.3*sin(uTime*.25+f*60.);}
else{if(f<.5){p.x-=uD;c.a*=.25+.75*la;}else if(f<1.5){p.x+=uD;c.a*=.3+.7*lb+flash;sz*=1.+flash*.7;}else c.a*=.45+.6*fx;}
float born=smoothstep(min(f,1.)*.35,min(f,1.)*.35+.65,uA.w);if(born<1.){float e=1.-born;float h=f*61.+aP.y*7.;p=p*(1.+e*e*1.4)+vec3(cos(h),sin(h*1.3),sin(h))*e*e*1.1;c.a*=.35+.65*born;}
if(g<8.5){float gr=g>6.5&&g<7.5?aP.x+2.:g>7.5?(f<.5?0.:f<1.5?1.:5.):g;float same=step(abs(gr-uH.x),.3);float in_=step(uF.x-.5,gr)*step(gr,uF.y+.5);c.a*=mix(1.,mix(.34,1.12,in_),uF.z)*mix(1.,mix(.5,1.55,same),uH.y);}
float cy=cos(uCam.x),sy=sin(uCam.x),cp=cos(uCam.y),sp=sin(uCam.y);p-=uPan;p=vec3(cy*p.x+sy*p.z,p.y,cy*p.z-sy*p.x);p=vec3(p.x,cp*p.y-sp*p.z,sp*p.y+cp*p.z);float z=uCam.z-p.z;
if(z<.12){gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=1.;vC=vec4(0.);vS=0.;return;}
vec2 S=vec2(p.x*uCam.w/z+uView.z/uView.x,p.y*uCam.w/z+uView.w);if(g<7.5){vec2 d=uM.xy-S;float e=uM.z*exp(-dot(d,d)/.05);if(g<1.5)S+=d*e*(.1+.14*f)*(g<1.5&&u>0.?u:1.);else if(g<4.5)S-=d*e*.07;else S+=d*e*.06;G+=e*.7;
S=wv(wv(S,uR),uQ);}c.a*=G;if(g<9.5)c.rgb=mix(vec3(dot(c.rgb,vec3(.3,.5,.2))),c.rgb,min(1.,.66+.45*(G-1.)+.3*uH.z));if(uLine>.5&&g<1.5)c.a*=.82;gl_Position=vec4(S.x*uView.x,S.y,0.,1.);float ps=sz*uDpr*uView.y/z;gl_PointSize=clamp(ps,1.,340.);c.a*=min(1.,ps*ps)*smoothstep(.12,.5,z);if(uLine>.5)c.a*=clamp(uView.y/z,.5,1.6);vC=vec4(c.rgb*c.a,0.);vS=sz>20.?1.:0.;}`;
    const fs = `precision highp float;varying vec4 vC;varying float vS;uniform float uLine;void main(){float k=1.;if(uLine<.5){float d=length(gl_PointCoord-.5)*2.;k=vS>.5?pow(max(0.,1.-d),2.6):1.-smoothstep(.45,1.,d);}gl_FragColor=vC*k;}`;
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return o; }, pr = (this.pr = gl.createProgram());
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(pr); return true;
  },
  finish() {
    const gl = this.gl, pr = this.pr; if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr) || gl.getAttachedShaders(pr).map((s) => gl.getShaderInfoLog(s)).join()); gl.useProgram(pr);
    this.U = {}; for (const n of ['uCam', 'uView', 'uPan', 'uT', 'uA', 'uB', 'uE', 'uM', 'uR', 'uQ', 'uH', 'uF', 'uD', 'uTime', 'uDpr', 'uLine']) this.U[n] = gl.getUniformLocation(pr, n);
    this.at = ['aP', 'aQ', 'aC', 'aM'].map((n) => gl.getAttribLocation(pr, n)); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.clearColor(0.0275, 0.0314, 0.047, 1);
    this.build();
  },
  rnd: (() => { let s = 77; return () => (s = (s * 16807) % 2147483647) / 2147483647; })(),
  // alla chiusura si libera la scheda grafica
  close() { Soul.letGo(this.gl, this.cv); this.gl = this.cv = this.N = this.L = this.Dt = this.seed = null; Object.assign(this, { zoom: 1, pan: [0, 0, 0], yaw: -0.18, pitch: 0.1, D: 1.45, time: 0, t0: 0, morph: 1, mouse: [0, 0, 0], ring: [0, 0, 9, 0], echo: [0, 0, 9, 0], lit: [0, 0], foc: [0, 8, 0] }); },
  // i puntini si calcolano una volta sola e restano da parte (circa 2,6 MB)
  data() {
    if (this.geo) return this.geo; const R = this.rnd, L = { a: new Float32Array(38000 * 14), i: 0 }, D = { a: new Float32Array(10500 * 14), i: 0 }, G = () => (R() + R() + R() - 1.5) / 1.5, mix = (a, b, k) => a.map((x, i) => x + (b[i] - x) * k), put = (T, p, c, a, sz, g, u, f, q = p) => { const A = T.a; let i = T.i; A[i++] = p[0]; A[i++] = p[1]; A[i++] = p[2]; A[i++] = q[0]; A[i++] = q[1]; A[i++] = q[2]; A[i++] = c[0]; A[i++] = c[1]; A[i++] = c[2]; A[i++] = a; A[i++] = sz; A[i++] = g; A[i++] = u; A[i++] = f; T.i = i; }, ball = () => { const z = R() * 2 - 1, f = R() * 6.283, q = Math.sqrt(1 - z * z); return [q * Math.cos(f), q * Math.sin(f), z]; };
    const { B, O, V, P, W } = this;
    for (const [g, k] of [[0, B], [1, O]]) {
      const sg = g ? 1 : -1, skin = (d) => 0.62 * (1 + 0.15 * Math.sin(3.1 * d[1] + 2.4 * d[0] + g * 2) + 0.12 * Math.sin(4.7 * d[2] - 2 * d[1] + g) + 0.1 * Math.sin(5 * d[0] * sg + 1)) * (d[0] * sg > 0 ? 1.12 : 0.94);
      for (let i = 0; i < 780; i++) { // filamenti dal centro alla membrana, con un punto in cima
        const d = ball(), r = skin(d) * (0.86 + 0.16 * R()), e = d.map((x) => x * r), m = e.map((x) => x * 0.5 + G() * 0.1), f = R(), c = mix(k, R() < 0.3 ? V : R() < 0.2 ? P : W, R() * 0.5), al = 0.1 + 0.13 * R(); let o = [0, 0, 0];
        for (let s = 1; s <= 6; s++) { const t = s / 6, w = 1 - t, p = e.map((x, j) => 2 * t * w * m[j] + t * t * x); put(L, o, mix(k, c, t), al, 1, g, t - 1 / 6, f); put(L, p, mix(k, c, t), al, 1, g, t, f); o = p; }
        put(D, e, c, 0.75, 2 + 3 * R() ** 2, g, 1, f); if (i % 5 === 0) { const x = e.map((v) => v * (1.1 + R() * 0.4) + G() * 0.08); put(L, e, k, 0.16, 1, g, 1, f); put(L, x, k, 0, 1, g, 1.3, f); }
      }
      for (let i = 0; i < 1900; i++) { const d = ball(), r = skin(d) * (i % 3 ? 0.97 + 0.07 * G() : R() ** 0.5); put(D, d.map((x) => x * r), mix(k, W, R() * 0.55), i % 3 ? 0.6 : 0.35, 1.3 + 2 * R(), g, 0, R()); }
    }
    [[70, 0.022, 0.2], [60, 0.034, 0.2], [96, 0.1, 0.2]].forEach(([n, w, al], b) => { for (let i = 0; i < n; i++) { const j = [0, G() * w, G() * w * 1.6], f = R(); for (let s = 0; s < 40; s++) for (const u of [s / 40, (s + 1) / 40]) put(L, j, W, al, 1, 2 + b, u, f); for (let q = 0; q < 4; q++) put(D, [0, j[1] * 1.3, j[2] * 1.3], W, 0.7, 1.6 + b * 0.9 + R(), 2 + b, R(), R()); }
      for (let k = 0; k < 32; k++) put(D, [b, 0, 0], W, 0.8, 6 + b * 1.6, 7, k, 0); });
    for (let s = 1; s < 6; s++) for (let i = 0; i < 520; i++) { const f = R() * 6.283, z = G() * 0.9; const d = [Math.sin(z), Math.cos(z) * Math.cos(f), Math.cos(z) * Math.sin(f)]; put(D, d, mix(V, W, R() * 0.6), 0.6, 1.5 + R() * 1.6, 6, s, R()); }
    for (let i = 0; i < 700; i++) put(D, [G() * 3.4, G() * 1.7, G() * 2 - 0.4], mix([B, O, V][i % 3], W, 0.3), 0.2 + 0.25 * R(), 1.2 + 2.2 * R() ** 3, 9, 0, R()); // polvere attorno: dà la profondità entrando
    for (const [f, k, s] of [[0, B, 230], [1, O, 230], [2, V, 260]]) { put(D, [0, 0, 0], k, 0.55, s, 8, 0, f); put(D, [0, 0, 0], W, 0.85, 52, 8, 0, f); }
    return (this.geo = [L, D].map((T) => T.a.subarray(0, T.i)));
  },
  build() {
    const R = this.rnd, { V, P, W } = this, mix = (a, b, k) => a.map((x, i) => x + (b[i] - x) * k), [L, D] = this.data();
    const gl = this.gl, buf = (T) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, T, gl.STATIC_DRAW); return { b, n: T.length / 14 }; };
    this.L = buf(L); this.Dt = buf(D);
    // il nucleo cambia forma: i vertici restano gli stessi, cambiano solo il posto di partenza e quello d'arrivo
    const N = this.NP + this.NL * 2, n = new Float32Array(N * 14); for (let i = 0; i < N; i++) { const o = i * 14, ln = i >= this.NP, c = mix(R() < 0.4 ? P : V, W, R() * 0.6); n.set(c, o + 6); n[o + 9] = ln ? 0.26 : 0.7; n[o + 10] = 1.5 + 2.4 * R() ** 2; n[o + 11] = 5; n[o + 12] = 0; n[o + 13] = ln ? ((i - this.NP) >> 1) / this.NL : R(); }
    this.N = { d: n, b: gl.createBuffer(), n: N }; this.seed = Array.from({ length: N * 4 }, R); this.shape('loop', 1, true);
  },
  // ---------- le dieci forme: i = quale punto, a b c = tre numeri a caso fissi, r = ritmo 0-3 ----------
  F: {
    ring: (R, h, x, w, a, b) => [x + (a - 0.5) * w, Math.cos(h) * R + (b - 0.5) * w, Math.sin(h) * R + (a - b) * w],
    loop(i, a, b, c, r) { const q = i % 3, R = [0.56, 0.36, 0.17][q] * (1.12 - r * 0.07); return this.ring(R, a * 6.283, (q - 1) * 0.1, 0.05 + 0.02 * c, b, c); },
    roll(i, a, b, c, r) { const n = 6 + r * 4, q = i % n; return this.ring(0.5 - 0.38 * q / (n - 1), a * 6.283, -0.55 + 1.1 * q / (n - 1), 0.03, b, c); },
    echo(i, a, b, c, r) { const n = 3 + r, q = i % n, h = a * 6.283, z = b * 2 - 1, s = Math.sqrt(1 - z * z), R = 0.4 * 0.74 ** q; return [-0.42 + q * (1.05 / n) + z * R, Math.cos(h) * s * R, Math.sin(h) * s * R]; },
    reverb(i, a, b, c, r) { const h = a * 6.283, z = b * 2 - 1, s = Math.sqrt(1 - z * z), R = (0.85 - r * 0.13) * c ** 0.6; return [z * R * 0.9, Math.cos(h) * s * R, Math.sin(h) * s * R]; },
    filter(i, a, b, c, r) { const x = c, R = 0.08 + 0.5 * x * x + (r ? 0.07 * Math.sin(x * 6.283 * r * 2) : 0); return this.ring(R, a * 6.283, 0.6 - 1.2 * x, 0.02, b, a); },
    scratch(i, a, b, c, r) { const n = 3 + r * 2, x = a * n, t = Math.abs((x % 1) * 2 - 1); return [-0.6 + 1.2 * a, (t - 0.5) * 0.95, (b - 0.5) * 0.42 * (0.4 + t) + (c - 0.5) * 0.04]; },
    backspin(i, a, b, c, r) { const t = a ** 0.8, h = t * 6.283 * (4 - r * 0.6) + (i % 2) * 3.1416; return [(b - 0.5) * 0.06 + (1 - t) * 0.26, Math.cos(-h) * t * 0.6, Math.sin(-h) * t * 0.6]; },
    brake(i, a, b, c, r) { const h = a * 6.283 * 6, t = (a * 6) / 6, R = 0.06 + 0.56 * t ** (2.4 - r * 0.3); return [(b - 0.5) * 0.05 + 0.5 * (t - 0.5), Math.cos(h) * R, Math.sin(h) * R]; },
    voice(i, a, b, c, r) { const x = a * 2 - 1, q = (i % 7) - 3, env = Math.exp(-x * x * 3.2), k = 5 + r * 2.5; return [x * 0.72, env * (0.42 * Math.sin(x * k + q * 0.22) * (1 - Math.abs(q) * 0.08) + 0.05 * q), 0.09 * q + (c - 0.5) * 0.03 + env * 0.14 * Math.cos(x * k)]; },
    cut(i, a, b, c, r) { const side = i % 2 ? 1 : -1, h = a * 6.283, z = b, s = Math.sqrt(1 - z * z), R = i % 5 ? 0.5 : 0.5 * Math.sqrt(c); return i % 5 === 0 ? [side * (0.09 + r * 0.025), Math.cos(h) * R, Math.sin(h) * R] : [side * (0.09 + r * 0.025 + z * R), Math.cos(h) * s * R, Math.sin(h) * s * R]; }
  },
  SPIN: { loop: 0.07, roll: 0.09, echo: 0.04, reverb: 0.02, filter: 0.05, scratch: 0, backspin: -0.12, brake: 0.05, voice: 0, cut: 0.02 },
  shape(id, rate, now) {
    const N = this.N, d = N.d, S = this.seed, k = this.ease(this.morph); let sp = this.SPIN[id];
    for (let i = 0; i < N.n; i++) {
      const o = i * 14, ln = i >= this.NP, j = ln ? this.NP + ((i - this.NP) & ~1) : i, m = ln ? (j - this.NP) / 2 : i, f = d[o + 13], w = this.stag(k, f), end = ln && i !== j, s = j * 4;
      // un filo unisce due punti vicini della stessa forma
      if (!now && d[o + 12]) { const h = d[o + 12] * (this.time - this.t0), co = Math.cos(h), si = Math.sin(h); for (const x of [o, o + 3]) { const y = d[x + 1], zz = d[x + 2]; d[x + 1] = y * co - zz * si; d[x + 2] = y * si + zz * co; } } // il giro già fatto resta nella forma di partenza
      const a = Math.min(1, S[s] + (end ? 0.035 : 0)), p = this.F[id](m, a, S[s + 1], S[s + 2], rate), q = now ? p : [0, 1, 2].map((x) => d[o + x] + (d[o + 3 + x] - d[o + x]) * w);
      d[o] = q[0]; d[o + 1] = q[1]; d[o + 2] = q[2]; d[o + 3] = p[0]; d[o + 4] = p[1]; d[o + 5] = p[2]; d[o + 12] = sp * (id === 'loop' ? [1, -1.2, 1.5][m % 3] : 1);
    }
    const gl = this.gl; gl.bindBuffer(gl.ARRAY_BUFFER, N.b); gl.bufferData(gl.ARRAY_BUFFER, d, gl.DYNAMIC_DRAW); this.morph = now ? 1 : 0; this.t0 = this.time; // il giro riparte da zero, così la forma nuova nasce dritta
  },
  ease: (x) => x, stag: (mo, f) => { const x = Math.min(1, Math.max(0, (mo - f * 0.45) / 0.55)); return x * x * (3 - 2 * x); },
  time: 0, t0: 0,
  size() { const c = this.cv, r = c.getBoundingClientRect(), dpr = Math.max(1, Math.min(2, devicePixelRatio || 1) * this.q); this.w = r.width; this.h = r.height; this.dpr = dpr; const W = Math.round(r.width * dpr), H = Math.round(r.height * dpr); if (c.width !== W || c.height !== H) { c.width = W; c.height = H; } },
  // quanto deve stare lontana la camera perché ci stia tutto nella parte libera (fw, fh = larghezza e altezza libere)
  cam() { const f = 3.1, need = Math.max((this.D + 0.82) * f / (this.fw / this.h), 1.2 * f / (this.fh / this.h)); return { f, z: need / this.zoom }; },
  // da un punto del mondo ai pixel dello schermo
  to(p) { const { f, z } = this.cam(), q = p.map((x, i) => x - (this.pan[i] || 0)), cy = Math.cos(this.yaw), sy = Math.sin(this.yaw), cp = Math.cos(this.pitch), sp = Math.sin(this.pitch), x = cy * q[0] + sy * q[2], z1 = cy * q[2] - sy * q[0], y = cp * q[1] - sp * z1, zz = z - (sp * q[1] + cp * z1), k = f / Math.max(0.12, zz) * this.h / 2; return [this.w / 2 + this.cx + x * k, this.h / 2 + this.cy - y * k, zz, k]; },
  arc(b, u) { const D = this.D, h = this.Y[b] * 1.18, s = 1 - u, X = -D * s ** 3 - 3 * D * 0.45 * s * s * u + 3 * D * 0.45 * s * u * u + D * u ** 3; return [X, 3 * h * (s * s * u + s * u * u), 0]; },
  draw(dt) {
    const gl = this.gl, U = this.U, v = this.v; this.time += dt; this.ring[2] += dt; this.echo[2] += dt; this.morph = Math.min(1, this.morph + dt / 1.1); const { f, z } = this.cam(); gl.viewport(0, 0, this.cv.width, this.cv.height); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform4f(U.uCam, this.yaw, this.pitch, z, f); gl.uniform4f(U.uView, this.h / this.w, z * this.zoom * Math.min(1.15, Math.max(0.5, this.fw / 1000)), 2 * this.cx / this.w, -2 * this.cy / this.h); gl.uniform3f(U.uPan, this.pan[0], this.pan[1], this.pan[2]); gl.uniform3f(U.uT, v.hi, v.mid, v.low);
    gl.uniform4f(U.uM, this.mouse[0], this.mouse[1], this.mouse[2], 0); gl.uniform4f(U.uR, ...this.ring); gl.uniform4f(U.uQ, ...this.echo); gl.uniform3f(U.uH, this.lit[0], this.lit[1], v.kick); gl.uniform3f(U.uF, this.foc[0], this.foc[1], this.foc[2]); gl.uniform4f(U.uA, v.la, v.lb, v.fx, this.born); gl.uniform4f(U.uB, v.amt, v.sec, v.beat, v.len); gl.uniform4f(U.uE, v.fade, this.morph, v.flash, 1); gl.uniform1f(U.uD, this.D); gl.uniform1f(U.uDpr, this.dpr);
    const go = (o, line, t) => { gl.bindBuffer(gl.ARRAY_BUFFER, o.b); this.at.forEach((a, i) => { if (a < 0) return; gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, i < 2 ? 3 : 4, gl.FLOAT, false, 56, [0, 12, 24, 40][i]); }); gl.uniform1f(U.uTime, t); gl.uniform1f(U.uLine, line ? 1 : 0); };
    go(this.L, true, this.time); gl.drawArrays(gl.LINES, 0, this.L.n); go(this.N, true, this.time - this.t0); gl.drawArrays(gl.LINES, this.NP, this.NL * 2); go(this.N, false, this.time - this.t0); gl.drawArrays(gl.POINTS, 0, this.NP); go(this.Dt, false, this.time); gl.drawArrays(gl.POINTS, 0, this.Dt.n);
  }
};
