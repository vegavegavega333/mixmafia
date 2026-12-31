// ======================= Automix Soul aperta: l'anima in 3D, da girare e in cui entrare =======================
// Lo stesso cervello di soul.js (stesse zone, stessi colori, stessa scheda) con dentro quello che da lontano si intuisce soltanto: da ogni zona partono
// i filamenti verso la corteccia, da lì un nodo per ogni tipo di switch e da quello uno per ogni situazione (genere e BPM). Sotto, la spina con le vertebre
// e le costole lunghe come un'onda audio. La camera la muove solo chi guarda: trascina = gira, rotella, pad o due dita = entra dove punta, tasto destro = sposta.
// Punti e linee li disegna la scheda video (WebGL); dove manca si disegna lo stesso corpo, più rado, su un canvas normale.
const Soul3 = {
  WAVE: [4300, 3700], // quanto dura spegnersi, accendersi
  FOV: 3.17, MIN: 0.3, N: 12, // FOV = 1/tan(17,5°); N: numeri per vertice (x y z, r g b, u = posto lungo il filamento, fase, zona, forza, livello, misura)
  spine: (w) => [0.36 + 0.15 * Math.sin(w * 4.4) - 0.06 * w, 0.5 + 2.35 * w, 0],
  // il corpo: linee L e punti D, più i nodi con la loro posizione p. hubs: [{ z: zona, n: 0…1, kids: [{ n, kids: [{ n }] }] }]
  body(P, hubs) {
    const L = [], D = [], rnd = P.rnd, A = P.A, F = Soul.F, RGB = Soul.RGB, R = P.R, WH = [226, 232, 255], mix = (a, b, k) => a.map((x, i) => x + (b[i] - x) * k);
    const v = (T, p, c, a, u, ph, z, lv, s) => T.push(p[0], p[1], p[2], c[0] / 255, c[1] / 255, c[2] / 255, u, ph, z, a, lv, s), dot = (p, c, a, s, z = -1, lv = 0, ph = rnd(), u = 1) => v(D, p, c, a, u, ph, z, lv, s);
    // un filamento curvo da a a b, n tratti, piegato di k verso una direzione a caso
    const wire = (a, b, c, al, z, lv, n = 8, k = 0.12, ph = rnd(), end = 0, c2 = c) => { const d = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) * k, m = [0, 1, 2].map((i) => (a[i] + b[i]) / 2 + (rnd() - 0.5) * 2 * d); let o = a; for (let i = 1; i <= n; i++) { const u = i / n, w = 1 - u, p = [0, 1, 2].map((j) => w * w * a[j] + 2 * u * w * m[j] + u * u * b[j]); v(L, o, mix(c, c2, (i - 1) / n), al, (i - 1) / n, ph, z, lv, 1); v(L, p, mix(c, c2, u), al, u, ph, z, lv, 1); o = p; } if (end) dot(b, mix(c2, WH, 0.35), 0.75, end, z, lv, ph); };
    const ball = () => { const z = rnd() * 2 - 1, f = rnd() * 6.283, q = Math.sqrt(1 - z * z); return [q * Math.cos(f), q * Math.sin(f), z]; }, off = (p, d, r) => p.map((x, i) => x + d[i] * r), skin = P.skin;
    // corteccia: i punti della piccola, e sotto ognuno un pelo che scende verso l'interno
    for (let i = 0; i < P.n; i++) { const o = i * F; if (A[o + 7] !== -1) continue; const p = [A[o], A[o + 1], A[o + 2]], c = [A[o + 3], A[o + 4], A[o + 5]], z = A[o + 10], a = A[o + 6]; dot(p, c, a * 0.8, 1.5 + rnd() * 1.1, z, 0, A[o + 9]); if (i % 2 === 0) { const e = 0.8 + rnd() * 0.12; wire([p[0] * e, p[1] * e, p[2] * e], p, c, 0.16 + 0.2 * R[z], z, 0, 2, 0.3); } }
    // il nucleo alla base, dove tutto si incontra prima di scendere nella spina
    const core = [0.33, 0.36, 0], tint = P.tint; for (let i = 0; i < 420; i++) { const d = ball(), r = 0.13 * rnd() ** 0.6; dot([core[0] + d[0] * r, core[1] + d[1] * r * 1.35, core[2] + d[2] * r], rnd() < 0.25 ? WH : tint, 0.7, 1.4 + rnd() * 1.4, -1); } dot(core, tint, 0.55, 90, -2, 0);
    const nest = (h, o, c, k0, z) => h.kids.forEach((s, j) => {
        // i tipi di switch stanno attorno alla zona, sparsi in ogni direzione
        const y = 1 - 2 * (j + 0.5) / h.kids.length, f = j * 2.4 + h.z, q = Math.sqrt(1 - y * y), p = (s.p = off(o, [q * Math.cos(f), y * 0.8, q * Math.sin(f)], 0.25)), k = k0 + 1 + j, e = (s.c = RGB[k % 6]); for (let i = 0; i < 12; i++) wire(o, p, c, 0.4, z, 1, 8, 0.14, rnd(), 0, e);
        for (let i = 0, n = Math.round(40 + s.n * 170); i < n; i++) wire(p, off(p, ball(), 0.05 + rnd() * 0.15), e, 0.3, z, 1, 4, 0.12, rnd(), 2, rnd() < 0.25 ? RGB[(k + 1) % 6] : e); dot(p, e, 0.8, 24 + 20 * s.n, z, 1); dot(p, WH, 0.9, 8, z, 1);
        s.kids.forEach((t, m) => { const y = 1 - 2 * (m + 0.5) / s.kids.length, f = m * 2.4 + j, q = Math.sqrt(1 - y * y), x = (t.p = off(p, [q * Math.cos(f), y * 0.8, q * Math.sin(f)], 0.1)), g = (t.c = RGB[(k + 2 + m) % 6]); for (let i = 0; i < 9; i++) wire(p, x, e, 0.4, z, 2, 6, 0.16, rnd(), 0, g); for (let i = 0, n = Math.round(24 + t.n * 70); i < n; i++) wire(x, off(x, ball(), 0.016 + rnd() * 0.05), g, 0.38, z, 2, 3, 0.14, rnd(), 1.8); dot(x, g, 0.8, 15, z, 2); dot(x, WH, 0.9, 6, z, 2); });
      });
    for (const h of hubs) {
      if (h.z > 5) { const w = Soul.NODE[h.z - 6], c = (h.c = RGB[h.z % 6]); nest(h, (h.p = this.spine(w)), c, h.z, 10 + w); continue; } // una vertebra: una parte dell'anima
      const Z = Soul.SPOT[h.z], o = (h.p = [Z[0] * 0.72, Z[1] * 0.78, Z[2] * 0.8]), k0 = P.at[h.z], c = (h.c = RGB[k0]), near = skin.filter((q) => Math.hypot(q[0] - o[0], q[1] - o[1], q[2] - o[2]) < 0.62 + h.n * 0.5);
      for (let i = 0, n = near.length ? Math.round(60 + h.n * 520) : 0; i < n; i++) { const q = near[(rnd() * near.length) | 0]; wire(o, q, c, 0.1 + 0.07 * h.n, h.z, 0, 8, 0.16, rnd(), 2.2, rnd() < 0.3 ? RGB[(k0 + 1) % 6] : c); }
      for (let i = 0; i < 26 + h.n * 40; i++) wire(core, o, tint, 0.13, h.z, 0, 9, 0.2, rnd(), 0, c); for (let i = 0; i < 60 + 200 * h.n; i++) dot(off(o, ball(), 0.1 * rnd()), mix(c, WH, rnd() * 0.5), 0.7, 1.6, h.z); dot(o, c, 0.75, 46 + 54 * h.n, h.z); dot(o, WH, 0.9, 15 + 9 * h.n, h.z);
      nest(h, o, c, k0, h.z);
    }
    // pensieri: archi da un punto all'altro della corteccia
    for (let i = 0; i < 240; i++) { const a = skin[(rnd() * skin.length) | 0], b = skin[(rnd() * skin.length) | 0], c = RGB[P.at[a[3]]]; if (Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 1.3) wire(a, b, c, 0.09, a[3], 0, 12, 0.3, rnd(), 2.4, RGB[P.at[b[3]]]); }
    // spina: midollo che porta gli impulsi, vertebre a linee, costole come le barre di un'onda audio. Zona = 10 + posto lungo la spina
    const S = this.spine, V = 21, BONE = [176, 188, 222];
    for (let k = 0; k < 26; k++) { const f = rnd() * 6.283, r = 0.012 + rnd() * 0.026, c = k % 3 ? RGB[k % 6] : WH, ph = rnd(); let o = null; for (let i = 0; i <= 64; i++) { const w = i / 64, s = S(w), p = [s[0] + Math.cos(f + w * 5) * r, s[1], s[2] + Math.sin(f + w * 5) * r]; if (o) { v(L, o, c, 0.3, (i - 1) / 64, ph, 10 + w, 0, 1); v(L, p, c, 0.3, w, ph, 10 + w, 0, 1); } o = p; } }
    for (let k = 0; k < V; k++) {
      const w = (k + 0.5) / V, s = S(w), t = S(w + 0.012), nx = t[1] - s[1], ny = -(t[0] - s[0]), nl = Math.hypot(nx, ny), ax = [nx / nl, ny / nl], up = [-ax[1], ax[0]], z = 10 + w, r = 0.075 + 0.045 * w, m = (k + P.at[0]) % 6, c = mix(BONE, RGB[m], 0.18), ph = rnd(), at = (f, h, q = 1) => [s[0] + ax[0] * Math.cos(f) * r * q + up[0] * h, s[1] + ax[1] * Math.cos(f) * r * q + up[1] * h, Math.sin(f) * r * 1.2 * q], line = (a, b, al = 0.42) => { v(L, a, c, al, w, ph, z, 0, 1); v(L, b, c, al, w, ph, z, 0, 1); };
      for (const [h, q] of [[-0.034, 1.05], [-0.018, 0.93], [0, 0.89], [0.018, 0.93], [0.034, 1.05]]) for (let i = 0; i < 18; i++) line(at(i / 18 * 6.283, h, q), at((i + 1) / 18 * 6.283, h, q), Math.abs(h) > 0.03 ? 0.55 : 0.22); for (let i = 0; i < 12; i++) { const f = i / 12 * 6.283; line(at(f, -0.034, 1.05), at(f, 0, 0.89), 0.24); line(at(f, 0, 0.89), at(f, 0.034, 1.05), 0.24); }
      // le apofisi: una dietro, due ai lati
      const tip = [s[0] + ax[0] * (r + 0.15), s[1] + 0.07, 0]; for (const d of [-0.024, 0, 0.024]) { line(at(0.25, d), tip); line(at(-0.25, d), tip); } dot(tip, WH, 0.7, 2.4, z); for (const sg of [-1, 1]) { const e = [s[0] + ax[0] * r * 0.7, s[1] + 0.015, sg * (r + 0.12)]; for (const d of [-0.02, 0.02]) line(at(sg * 1.35, d), e); dot(e, WH, 0.6, 2.2, z); }
      // costole: l'altezza di ogni barra viene dalla zona del cervello che quel DJ usa
      const len = (0.16 + 0.62 * Math.sin(Math.PI * Math.min(1, w * 0.92 + 0.1)) ** 1.3 * (0.55 + 0.45 * Math.abs(Math.sin(k * 1.9 + P.ph)))) * (0.6 + 0.55 * R[m]);
      for (const sg of [-1, 1]) for (let q = 0; q < 5; q++) { const l = len * (1 - q * 0.05), y0 = (q - 2) * 0.007, h = rnd(); let o = null; for (let i = 0; i <= 20; i++) { const u = i / 20, f = u * 2.1, p = [s[0] - Math.sin(f * 0.72) ** 2 * l * 0.95, s[1] + y0 + u * u * 0.2, sg * (r + Math.sin(f) * l * 0.72)]; if (o) { const al = 0.26 * (1 - u * 0.55); v(L, o, RGB[m], al, (i - 1) / 20, h, z, 0, 1); v(L, p, RGB[m], al, u, h, z, 0, 1); } o = p; if (q === 2 && i % 2) dot(p, RGB[m], 0.5 * (1 - u * 0.4), 1.8, z, 0, h, u); } if (!q) dot(o, mix(RGB[m], WH, 0.4), 0.7, 2.6, z, 0, h); }
    }
    const E = S(1); for (let k = 0; k < 70; k++) wire([E[0], E[1] - 0.04, 0], [E[0] + (rnd() - 0.5) * 0.5, E[1] + 0.25 + rnd() * 0.4, (rnd() - 0.5) * 0.6], RGB[k % 6], 0.2, 11, 0, 10, 0.18, rnd(), 2);
    Soul.NODE.forEach((w) => { const s = S(w); dot(s, tint, 0.6, 38, 10 + w); dot(s, WH, 0.9, 11, 10 + w); });
    return { L: new Float32Array(L), D: new Float32Array(D), core };
  },
  // g = 0: il corpo. g = 1: l'anima, lo stesso corpo disegnato una seconda volta solo durante l'onda: spegnendo si stacca, si allunga, gira e se ne va verso
  // l'alto; accendendo arriva da fuori, si chiude sul corpo e poi si lancia oltre, mentre i filamenti rimbalzano e si assestano
  VS: `attribute vec3 p,c;attribute vec4 a;attribute vec2 b;uniform vec4 r,q;uniform vec3 t;uniform vec4 s;uniform vec3 f;uniform float m;uniform vec3 v;uniform vec2 j;uniform float g;uniform vec4 u;varying vec4 k;
float lit(float o){return o<-1.?1.:o<9.?(abs(a.z-o)<.5?1.35:.2):(a.z>=10.?.22+1.5*exp(-pow((a.z-o)/.07,2.)):.2);}
void main(){vec3 o=p;
float P=a.z>=10.?clamp((3.35-p.y)/2.9,0.,1.)*.5:.5+.5*clamp(length(p-vec3(.33,.36,0.))*.5+a.x*.1,0.,1.),h=P-v.x,L=mix(v.y,v.z,smoothstep(-.025,.025,h)),wv=step(v.x,1.94),on=step(.5,v.y),C=wv*exp(-h*h/mix(.0016,.003,on)),A=1.;
if(a.z>10.98)o.x+=sin(s.x*1.3+a.y*3.+a.x*6.)*.03*a.x*L;o.xz*=1.+C*.05;o.y-=C*.03;
if(m>.5&&b.y<4.&&fract(a.y*7.)>.55){if(v.y<v.z||v.y<.5){float R=clamp(-h*3.2,0.,1.);o.y-=R*R*1.1;o.x+=sin(a.y*40.+R*5.)*.16*R;A=1.-R;L=max(L,.8*(1.-R));}else{float R=clamp(1.-(-h*4.),0.,1.);o.y+=R*.45;o.x+=sin(a.y*40.+R*5.)*.12*R;A=1.-R;}}
if(wv>.5){float T=max(-h,0.),H=max(h,0.),w=(p.y-.5)/2.35,br=1.-step(10.,a.z);vec3 q=br>.5?p:vec3(p.x-.36-.15*sin(w*4.4)+.06*w,0.,p.z);float I=br*g*a.x*3.5,R=length(q),tp=br>.5?.35+.65*a.x:smoothstep(.05,.45,R);vec3 N=q/max(R,.001),W=vec3(sin(p.y*4.+s.x*2.6+a.y*5.+I),sin(p.x*4.5-s.x*2.+a.y*7.-I),sin(p.z*4.5+s.x*2.3+a.y*9.+I));
if(g<.5){float E=smoothstep(0.,.05,T)*exp(-T*5.5)*tp;if(on>.5)o+=N*.3*E*cos(T*17.)+W*.06*E;else{o+=N*.12*E+W*.08*E;o.y-=.16*E;}}
else{float K=on>.5?H:T,F=fract(a.y*13.),Z=smoothstep(.6,1.,F)*(br>.5?1.:smoothstep(.3,.5,R)),J=1.-smoothstep(1.4,1.85,v.x),O=br>.5&&m<.5?a.x*a.x:1.;if(on<.5){o+=N*K*(.25+.95*tp*F+3.3*Z*O)+W*K*(.42+1.3*Z*O);o.y-=K*K*(1.3+1.4*F)*(1.-.75*Z);A=smoothstep(0.,.035,T)*exp(-T*mix(3.6,2.,Z))*J;}
else if(h>0.){o+=N*K*(1.5*(.4+F)+3.6*Z*O)+W*K*(.6+Z);o.y+=K*.9;A=1.-smoothstep(0.,.4+.2*Z,H);A*=A*.6;}else{K=1.-exp(-T*mix(4.5,2.6,Z));o+=N*K*((.15+.6*F)*tp+2.2*Z*O)+W*K*(.16+.5*Z);A=exp(-T*mix(6.,2.8,Z))*J;}
float Y=K*(on>.5?-1.4:1.9)*(1.-.6*step(0.,-h)*on)*(1.+Z*O),cx=br>.5?0.:p.x-q.x,X=o.x-cx;o.x=cx+X*cos(Y)-o.z*sin(Y);o.z=X*sin(Y)+o.z*cos(Y);}}
o-=t;float x=o.x*r.x+o.z*r.y,z=o.z*r.x-o.x*r.y,y=o.y*r.z-z*r.w;z=z*r.z+o.y*r.w;float d=q.x-z;gl_Position=vec4(x*q.y/q.z*u.x+u.z*d,-y*q.y*u.y+u.w*d,0.,d);
float l=1.;if(b.x<.5)l=mix(.3,1.,smoothstep(.45,1.7,q.x))*(m<.5?mix(1.,a.z<9.?.78:1.7,smoothstep(1.8,5.5,q.x)):b.y>4.?mix(1.,.8,smoothstep(1.8,5.5,q.x)):mix(1.,1.7,smoothstep(1.8,5.5,q.x)));else if(b.x<1.5)l=1.35*mix(.12,1.,1.-smoothstep(1.5,2.9,q.x))*mix(.45,1.,smoothstep(.35,.8,q.x));else l=1.6*(1.-smoothstep(.75,1.35,q.x));
float e=(a.x-(fract(s.x*.1+a.y)*3.6-.4))/.1;e=exp(-e*e)*L;float n=m<.5?a.w*(1.+e*3.4):a.w*(.62+.38*L*sin(s.x*(1.+a.y)+a.y*40.)+e*.8);if(a.z>=0.&&a.z<9.&&m>.5&&b.y<4.)n*=.6+.6*L*pow(sin(s.x*(1.1+a.z*.23)-p.x*4.2+p.y*2.6+a.z*1.7),2.);
n*=mix(lit(j.x),lit(s.y),j.y);
n*=smoothstep(.04,.3,d/q.x)*mix(1.,.38,clamp((d-q.x)/1.7,0.,1.))*l*(1.+s.z*.4*L)*s.w;if(g>.5)n*=A*(b.y>4.?.35:1.3+(m<.5&&a.z<9.?.5:1.6)*smoothstep(.6,1.,fract(a.y*13.)));else n*=A*(mix(b.y>4.?.22:m<.5&&a.z<9.?.2:.55,1.,L)+C*3.);if(g>.5)L=1.;vec3 G=vec3(dot(c,vec3(.3,.45,.25)))*.4+vec3(.2,.21,.25);k=vec4(mix(mix(G,mix(c,vec3(1.),e*.5),L),vec3(.82,.95,1.),C*.75),n);float w=b.y*q.w;gl_PointSize=clamp(b.y>4.?w*(b.x<.5?mix(.55,1.,clamp(q.x/f.x,0.,1.))*f.y:1.):w*clamp(q.x/d,.6,2.4),1.,220.);}`,
  FS: `precision mediump float;varying vec4 k;uniform highp float m;void main(){float a=k.a;if(m>.5){float d=length(gl_PointCoord-.5)*2.;a*=(1.-smoothstep(0.,1.,d))*(1.-.6*min(d,1.));}a=clamp(a,0.,1.);gl_FragColor=vec4(k.rgb*a,a);}`,

  // vita di una vista: open(canvas, scheda, …) torna i comandi per la camera; each(vista) a ogni fotogramma, per le etichette
  open(cv, c, rays, hubs, { ripe = 1, life = true, each } = {}) {
    const P = Soul.from(c, rays, { open: true }), B = this.body(P, hubs), me = this, still = Soul.still, W = { P, hubs, core: B.core, focus: -2, D0: 6, home: [0.12, 1, 0], alive: true, turned: false, k: life ? 1 : 0, v: life ? [2, 1, 0] : [2, 0, 1], wv: 0 };
    // l'onda: parte dai filamenti in fondo alla spina, sale vertebra per vertebra e finisce nel cervello. Da spenta il corpo resta grigio e fermo.
    // v = dov'è l'onda, vita sotto, vita sopra; k = quanta vita c'è adesso, 0…1
    W.wave = (on) => { W.v = on ? [2, 1, 0] : [2, 0, 1]; if (still) W.k = on ? 1 : 0; else { W.wv = performance.now(); W.v[0] = -0.06; wide(true); } go(); };
    // durante l'onda la tela è grande quanto la finestra: l'anima esce dal riquadro e passa sopra tutta l'app. U.u = dove sta il riquadro nella finestra
    let full = [1, 1, 0, 0], room = [0, 0, 1, 1]; const wide = (on) => { if (!gl) return; const r = on && cv.parentNode.getBoundingClientRect(), a = on ? innerWidth : w, b = on ? innerHeight : h; cv.classList.toggle('wide', !!on); full = on ? [w / a, h / b, (r.left + w / 2) / a * 2 - 1, 1 - (r.top + h / 2) / b * 2] : [1, 1, 0, 0]; k = Math.min(1.5, devicePixelRatio || 1); cv.width = Math.round(a * k); cv.height = Math.round(b * k); if (on) room = [r.left, b - r.top - h, w, h].map((x) => Math.round(x * k)); };
    const wave = (now) => { if (!W.wv) return; const on = W.v[1] === 1, x = clamp((now - W.wv) / me.WAVE[+on], 0, 1); W.v[0] = x < 1 ? -0.06 + 2 * x ** (on ? 1.3 : 1.15) : 2; const q = clamp(W.v[0], 0, 1); W.k = on ? q : 1 - q; W.out = x < 1 ? Math.sin(Math.PI * x ** 0.8) ** 1.5 : 0; if (x === 1) { W.wv = 0; wide(false); } };
    const cam = (W.cam = { yaw: 0.42, pitch: 0.1, D: 6, t: [0.12, 1, 0] }), to = (W.to = { yaw: 0.42, pitch: 0.1, D: 6, t: [0.12, 1, 0] }); let raf = 0, last = 0, prev = 0, spin = [0, 0], fade = [-2, -2, 1], w = 1, h = 1, k = 1, gl = null, G = null, prog = null, U = null, VB = null;
    const init = () => {
      gl = cv.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: 'low-power' }); if (!gl) return false;
      const sh = (ty, s) => { const x = gl.createShader(ty); gl.shaderSource(x, s); gl.compileShader(x); return x; }; prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, me.VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, me.FS)); ['p', 'c', 'a', 'b'].forEach((n, i) => gl.bindAttribLocation(prog, i, n)); gl.linkProgram(prog); if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { console.warn('soul', gl.getProgramInfoLog(prog)); return false; }
      gl.useProgram(prog); U = {}; for (const n of 'rqtsfmvjgu') U[n] = gl.getUniformLocation(prog, n); VB = [B.L, B.D].map((x) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, x, gl.STATIC_DRAW); return b; }); for (let i = 0; i < 4; i++) gl.enableVertexAttribArray(i);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_COLOR); gl.clearColor(0, 0, 0, 0); return true; // le luci si sommano senza bruciare in bianco
    };
    if (!init()) { gl = null; G = cv.getContext('2d'); if (!G) { const n = cv.cloneNode(); cv.replaceWith(n); cv = n; G = cv.getContext('2d'); } } W.gpu = !!gl; W.cv = cv;
    const lost = (e) => { e.preventDefault(); gl = null; }, back = () => { init(); go(); }; cv.addEventListener('webglcontextlost', lost); cv.addEventListener('webglcontextrestored', back);
    // dal corpo allo schermo e ritorno: view = coordinate viste dalla camera, rispetto a dove guarda
    const view = (p, o = cam) => { const x = p[0] - o.t[0], y = p[1] - o.t[1], z = p[2] - o.t[2], cy = Math.cos(o.yaw), sy = Math.sin(o.yaw), cp = Math.cos(o.pitch), sp = Math.sin(o.pitch), z1 = z * cy - x * sy; return [x * cy + z * sy, y * cp - z1 * sp, z1 * cp + y * sp]; };
    const world = (v, o) => { const cy = Math.cos(o.yaw), sy = Math.sin(o.yaw), cp = Math.cos(o.pitch), sp = Math.sin(o.pitch), y = v[1] * cp + v[2] * sp, z1 = v[2] * cp - v[1] * sp; return [v[0] * cy - z1 * sy, y, z1 * cy + v[0] * sy]; };
    // posizione in pixel CSS, e quanto è lontano rispetto a dove si guarda (0 = lì)
    W.at = (p) => { const v = view(p), d = cam.D - v[2], f = me.FOV * h / 2 / Math.max(0.01, d); return [w / 2 + v[0] * f, h / 2 + v[1] * f, d > 0.04 ? (d - cam.D) / cam.D : 9]; };
    // la sagoma del cervello sullo schermo: il punto (x, y) è dentro? Con la camera già dentro, sempre sì
    const rim = P.skin.filter((_, i, S) => i % Math.max(1, S.length / 90 | 0) === 0);
    W.inside = (x, y) => {
      const Q = []; for (const p of rim) { const a = W.at(p); if (a[2] > 8) return true; Q.push(a); } Q.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      const X = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]), half = (L) => { const H = []; for (const q of L) { while (H.length > 1 && X(H[H.length - 2], H[H.length - 1], q) <= 0) H.pop(); H.push(q); } return H; };
      return [half(Q), half(Q.reverse())].every((H) => H.every((q, i) => !i || X(H[i - 1], q, [x, y]) >= 0));
    };
    const limit = () => { to.D = clamp(to.D, me.MIN, W.D0 * 1.35); to.pitch = clamp(to.pitch, -1.45, 1.45); for (let i = 0; i < 3; i++) to.t[i] = clamp(to.t[i], [-1.2, -1, -1][i], [1.2, 3.2, 1][i]); };
    const paint2d = () => { // senza scheda video: un filamento ogni tanto, stessi colori
      const cw = cv.width, ch = cv.height, s = cw / w; G.globalCompositeOperation = 'source-over'; G.clearRect(0, 0, cw, ch); G.globalCompositeOperation = 'lighter'; const near = (lv) => (lv < 1 ? 1 : lv < 2 ? cam.D < 2.6 : cam.D < 1.2), N = me.N, grey = (o) => { const p = X0[o + 8] >= 10 ? clamp((3.35 - X0[o + 1]) / 2.9, 0, 1) * 0.5 : 0.5 + 0.25 * Math.min(2, Math.hypot(X0[o] - 0.33, X0[o + 1] - 0.36, X0[o + 2])), l = p < W.v[0] ? W.v[1] : W.v[2]; G.globalAlpha *= 0.4 + 0.6 * l; return [3, 4, 5].map((j) => (l ? X0[o + j] * 255 : 60 + (X0[o + 3] + X0[o + 4] + X0[o + 5]) * 32) | 0); }, dim = (z) => (W.focus < -1 ? 1 : (W.focus > 9 ? Math.abs(z - W.focus) < 0.09 : z === W.focus) ? 1.2 : 0.25), A = B.L; let X0 = A;
      for (let i = 0; i < A.length; i += N * 2 * 5) { if (!near(A[i + 10])) continue; const a = W.at([A[i], A[i + 1], A[i + 2]]), b = W.at([A[i + N], A[i + N + 1], A[i + N + 2]]); if (a[2] > 8 || b[2] > 8) continue; G.globalAlpha = Math.min(1, A[i + 9] * 2 * dim(A[i + 8])); G.strokeStyle = `rgb(${grey(i)})`; G.beginPath(); G.moveTo(a[0] * s, a[1] * s); G.lineTo(b[0] * s, b[1] * s); G.stroke(); }
      const X = (X0 = B.D); for (let i = 0; i < X.length; i += N) { const big = X[i + 11] > 4; if (!near(X[i + 10]) || (!big && (i / N) % 3)) continue; const a = W.at([X[i], X[i + 1], X[i + 2]]); if (a[2] > 8) continue; const r = X[i + 11] * s * (big ? 0.5 : 1); G.globalAlpha = Math.min(1, X[i + 9] * dim(X[i + 8])); const col = grey(i); if (big) G.drawImage(Soul.halo(col), a[0] * s - r, a[1] * s - r, r * 2, r * 2); else { G.fillStyle = `rgb(${col})`; G.fillRect(a[0] * s, a[1] * s, r, r); } }
    };
    const paint = (now) => {
      const T = still ? 3 : now / 1000 * P.slow, beat = still ? 0 : W.beat || 0; if (!gl) { if (G) paint2d(); return; }
      gl.viewport(0, 0, cv.width, cv.height); gl.disable(gl.SCISSOR_TEST); gl.clear(gl.COLOR_BUFFER_BIT); gl.uniform4f(U.r, Math.cos(cam.yaw), Math.sin(cam.yaw), Math.cos(cam.pitch), Math.sin(cam.pitch)); gl.uniform4f(U.q, cam.D, me.FOV, w / h, k); gl.uniform3f(U.t, ...cam.t); gl.uniform4f(U.s, T, W.focus, beat, W.lum || 1); gl.uniform3f(U.f, W.D0, Math.min(1, h / 640), 0); gl.uniform3f(U.v, ...W.v); gl.uniform2f(U.j, fade[0], fade[2]); gl.uniform4f(U.u, ...full);
      for (const g of W.wv ? [0, 1] : [0]) for (const i of [0, 1]) { gl.uniform1f(U.g, g); if (W.wv && !g) { gl.enable(gl.SCISSOR_TEST); gl.scissor(...room); } else gl.disable(gl.SCISSOR_TEST); gl.bindBuffer(gl.ARRAY_BUFFER, VB[i]); const s = me.N * 4; gl.vertexAttribPointer(0, 3, gl.FLOAT, false, s, 0); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, s, 12); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, s, 24); gl.vertexAttribPointer(3, 2, gl.FLOAT, false, s, 40); gl.uniform1f(U.m, i); gl.drawArrays(i ? gl.POINTS : gl.LINES, 0, (i ? B.D : B.L).length / me.N); }
    };
    // un fotogramma: mentre la si muove a pieno ritmo, da ferma 30 al secondo (gli impulsi corrono, la camera no)
    const frame = (now) => {
      raf = 0; if (!W.alive) return; wave(now); const calm = still || (!W.k && !W.wv); const dt = Math.min(50, now - (last || now)); last = now;
      // da un punto all'altro la luce passa morbida: fade = [da dove, verso dove, quanto manca all'arrivo 0…1]
      if (W.focus !== fade[1]) fade = [fade[2] < 0.5 && W.focus !== fade[0] ? fade[0] : fade[1], W.focus, W.focus === fade[0] ? 1 - fade[2] : 0]; const soft = fade[2] < 1; fade[2] = still ? 1 : Math.min(1, fade[2] + dt / 200); if (!W.hold && (spin[0] || spin[1])) { to.yaw += spin[0] * dt; to.pitch += spin[1] * dt; const f = Math.exp(-dt / 260); spin = spin.map((x) => (Math.abs(x * f) < 2e-5 ? 0 : x * f)); limit(); }
      const e = still ? 1 : 1 - Math.exp(-dt / 70); let mv = 0; for (const n of ['yaw', 'pitch', 'D']) { const d = (to[n] - cam[n]) * e; cam[n] += d; mv += Math.abs(d); } for (let i = 0; i < 3; i++) { const d = (to.t[i] - cam.t[i]) * e; cam.t[i] += d; mv += Math.abs(d); } W.moving = mv > 1e-4 || !!spin[0];
      if (W.moving || soft || W.wv || now - prev > (gl ? 31 : 90) || calm) { prev = now; if (!still) try { const b = Soul.pulse(now); W.beat = Soul.live ? (1 - b) ** 3 : 0; } catch (x) { W.beat = 0; } paint(now); if (each) each(W); } if (!calm || W.moving || fade[2] < 1) raf = requestAnimationFrame(frame);
    }, go = (W.go = () => { if (!raf && W.alive) { if (still) last = 0; raf = requestAnimationFrame(frame); } });
    W.size = (a, b) => { const was = W.D0; w = a; h = b; k = Math.min(gl ? 1.5 : 1, devicePixelRatio || 1); cv.width = Math.round(a * k); cv.height = Math.round(b * k); const low = b < 480, half = low ? 1.24 : 2.12; W.home = low ? [0.05, 0.12, 0] : [0.12, 0.98, 0]; W.D0 = half * me.FOV * Math.max(1, 1.15 / (a / b) * (low ? 1 : 0.62)); if (W.wv) wide(true); if (!W.turned) W.reset(true); else to.D *= W.D0 / was; go(); };
    W.reset = (now) => { spin = [0, 0]; W.turned = false; Object.assign(to, { yaw: 0.42, pitch: 0.1, D: W.D0, t: [...W.home] }); cam.yaw = Math.atan2(Math.sin(cam.yaw), Math.cos(cam.yaw)); if (now) Object.assign(cam, to, { t: [...to.t] }); go(); };
    W.turn = (dx, dy) => { W.turned = true; const s = 3.4 / Math.min(w, h); to.yaw += dx * s; to.pitch -= dy * s; W.hand = [dx * s, -dy * s]; limit(); go(); };
    W.fling = (ms) => { spin = ms < 60 && W.hand ? W.hand.map((x) => clamp(x / 16, -0.004, 0.004)) : [0, 0]; W.hand = null; go(); }; W.stop = () => { spin = [0, 0]; };
    W.pan = (dx, dy) => { W.turned = true; const f = to.D / (me.FOV * h / 2), s = world([-dx * f, -dy * f, 0], to); to.t = to.t.map((x, i) => x + s[i]); limit(); go(); };
    // f > 1 = entra verso (x, y) in pixel, alla profondità del nodo più vicino; f < 1 = esce, tornando piano al centro
    W.zoom = (f, x = w / 2, y = h / 2, node) => {
      W.turned = true; const D = to.D, N = clamp(D / f, me.MIN, W.D0 * 1.35), g = 1 - N / D; if (f > 1) { let z = 0, best = 150; for (const p of node ? [node] : W.nodes || []) { const [a, b] = W.at(p), d = Math.hypot(a - x, b - y); if (node || d < best) { best = d; z = view(p, to)[2]; } } const s = node ? view(node, to) : [(x - w / 2) * (D - z) / (me.FOV * h / 2), (y - h / 2) * (D - z) / (me.FOV * h / 2), z], m = world([s[0] * g, s[1] * g, s[2] * Math.min(1, g * 2.5)], to); to.t = to.t.map((q, i) => q + m[i]); }
      else if (N > D) { const e = clamp((N - D) / Math.max(0.01, W.D0 - D), 0, 1); to.t = to.t.map((q, i) => q + (W.home[i] - q) * e); } to.D = N; limit(); go();
    };
    W.close = () => { W.alive = false; cancelAnimationFrame(raf); cv.removeEventListener('webglcontextlost', lost); cv.removeEventListener('webglcontextrestored', back); const x = gl && gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); gl = null; };
    W.lum = 0.35 + 0.65 * ripe; return W;
  },
};
