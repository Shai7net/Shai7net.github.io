/* Forge Studio's page: small physics, a panorama viewer, and a timeline you can really use. No libraries. */
(() => {
'use strict';
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const base = document.documentElement.dataset.base, media = base + 'media/', words = JSON.parse($('#words').textContent);
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, coarse = matchMedia('(pointer: coarse)').matches;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => a + (b - a) * t, ease = t => t * t * (3 - 2 * t);

/* ---------- helpers ---------- */
class Spring {                                  // a value that moves to its target the way a weight on a spring does
  constructor(x, k = 180, c = 22) { this.x = this.to = x; this.v = 0; this.k = k; this.c = c; }
  step(dt) { const n = Math.ceil(dt / .008); for (let i = 0; i < n; i++) { this.v += (this.k * (this.to - this.x) - this.c * this.v) * dt / n; this.x += this.v * dt / n; } return this.x; }
  get still() { return Math.abs(this.v) < .02 && Math.abs(this.to - this.x) < .02; }
}
const loops = new Set(); let last = 0, ticking = false;
function tick(now) { const dt = clamp((now - last) / 1000, .001, .05); last = now; for (const f of loops) if (f(dt, now) === false) loops.delete(f); ticking = loops.size > 0; if (ticking) requestAnimationFrame(tick); }
const run = f => { loops.add(f); if (!ticking) { ticking = true; last = performance.now(); requestAnimationFrame(tick); } };
function onView(el, enter, leave, at = .35) { new IntersectionObserver(es => es.forEach(e => (e.isIntersecting ? enter : leave)?.(e)), { threshold: at }).observe(el); }
function near(el, f) { const o = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { o.disconnect(); f(); } }, { rootMargin: '900px 0px' }); o.observe(el); }
const play = v => v.play()?.catch(() => {});
const load = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
function fit(canvas, max = 2) { const r = canvas.getBoundingClientRect(), d = Math.min(max, devicePixelRatio || 1), w = Math.round(r.width * d), h = Math.round(r.height * d); if (w && (canvas.width !== w || canvas.height !== h)) { canvas.width = w; canvas.height = h; } return d; }
function drag(el, { start, move, end, free }) {   // one way to drag with a mouse, a pen or a finger
  el.addEventListener('pointerdown', e => {
    if (e.button || e.target.closest('button, input') && e.target.closest('button, input') !== el) return;
    if (start?.(e) === false) return; el.setPointerCapture(e.pointerId); let x = e.clientX, y = e.clientY;
    const mv = m => { move(m, m.clientX - x, m.clientY - y); x = m.clientX; y = m.clientY; };
    const up = () => { el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); end?.(); };
    el.addEventListener('pointermove', mv); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  });
}
const stages = {};                               // id -> { rest(), wake() }: what a stage does while the app's screenshot covers it

/* ---------- the timeline at the bottom ---------- */
const dock = $('#dock'), slots = $$('li', dock), parts = $$('[data-clip]'), dockHead = $('.head', dock);
function collect(i, fall = true) {
  const li = slots[i]; if (li.classList.contains('in')) return; li.classList.add('in');
  slots.forEach((s, k) => s.classList.toggle('next', k === slots.findIndex(q => !q.classList.contains('in'))));
  if (calm || !fall) return;
  const y = new Spring(-innerHeight * .45, 150, 13), img = $('img', li); let tilt = (i % 2 ? 1 : -1) * 9; y.to = 0;
  run(dt => { y.step(dt); if (y.x > 0) { y.x = 0; y.v *= -.32; } const t = clamp(-y.x / 200, 0, 1); img.style.transform = y.still ? '' : `translateY(${y.x}px) rotate(${tilt * t}deg)`; return !y.still; });
}
slots[0].classList.add('next');
let away = null;
function follow() {
  const mid = innerHeight * .5, tops = parts.map(p => p.getBoundingClientRect()); let at = 0;
  tops.forEach((r, i) => { if (r.top < mid) at = i + clamp((mid - r.top) / r.height, 0, 1); });
  const a = slots[0].parentNode.getBoundingClientRect(), w = a.width / 8; dockHead.style.transform = `translateX(${a.left + at * w}px)`;
  tops.forEach((r, i) => { if (i && r.top < innerHeight * .55) { if (i === 1 && !hero.landed) hero.quiet(); collect(i); } });
  const gone = $('#edit').getBoundingClientRect().top < innerHeight * .8; if (gone !== away) { away = gone; dock.classList.toggle('away', gone); }
  const f = $('.screen').getBoundingClientRect(); document.body.classList.toggle('dark', f.top < innerHeight * .62 && f.bottom > innerHeight * .3);
}

/* ---------- first screen: a picture you can drop on the timeline ---------- */
const hero = (() => {
  const pic = $('#pic'), frame = $('#frame'), video = $('#pond'), hint = $('#hint');
  const x = new Spring(0, 240, 24), y = new Spring(0, 240, 24), r = new Spring(0, 120, 9), s = new Spring(1, 200, 24);
  let held = null, landing = false, moving = false; const me = { landed: false };
  const home = () => { const f = frame.getBoundingClientRect(); return { cx: f.left + f.width / 2, cy: f.top + f.height / 2, w: f.width }; };
  const slot = () => slots[0].getBoundingClientRect();
  function step(dt) {
    const h = home(), q = slot(), small = q.width / h.w;
    if (held) {
      const close = ease(clamp((held.py - (q.top - innerHeight * .42)) / (innerHeight * .42), 0, 1)); s.to = mix(1, small * 1.5, close);
      x.to = held.px - h.cx - held.gx * s.x; y.to = held.py - h.cy - held.gy * s.x; r.to = clamp(x.v * .012, -16, 16); slots[0].classList.toggle('next', true);
    } else if (landing) { x.to = q.left + q.width / 2 - h.cx; y.to = q.top + q.height / 2 - h.cy; s.to = small; r.to = 0; }
    else { x.to = y.to = 0; s.to = 1; r.to = 0; }
    x.step(dt); y.step(dt); r.step(dt); s.step(dt);
    pic.style.transform = `translate(${x.x}px, ${y.x}px) rotate(${r.x}deg) scale(${s.x})`;
    if (landing && Math.hypot(x.to - x.x, y.to - y.x) < 6 && Math.abs(s.to - s.x) < .02) { land(); return moving = false; }
    if (!held && !landing && x.still && y.still && r.still && s.still) { pic.classList.remove('held'); pic.style.transform = ''; return moving = false; }
  }
  const go = () => { if (!moving) { moving = true; run(step); } };
  function land(now) {
    if (me.landed) return; me.landed = true; pic.hidden = true; hint.classList.add('done'); collect(0, false); frame.classList.add('on'); video.currentTime = 0; if (!calm) play(video);
    if (!calm && !now) { const b = new Spring(9, 420, 13); b.to = 0; run(dt => { b.step(dt); slots[0].style.transform = b.still ? '' : `scale(${1 + b.x / 100}, ${1 - b.x / 40})`; return !b.still; }); }
  }
  me.quiet = () => { if (!landing) land(true); };
  drag(pic, {
    start(e) { if (me.landed || landing || e.pointerType === 'touch') return false; const h = home(); held = { px: e.clientX, py: e.clientY, gx: e.clientX - h.cx - x.x, gy: e.clientY - h.cy - y.x }; pic.classList.add('held'); go(); },
    move(e) { held.px = e.clientX; held.py = e.clientY; },
    end() { const q = slot(); if (held.py > q.top - 90 || held.py + y.v * .12 > q.top) landing = true; held = null; }
  });
  const send = () => { if (me.landed || landing) return; if (calm) return land(true); landing = true; pic.classList.add('held'); x.k = y.k = 70; x.c = y.c = 14; s.k = 70; s.c = 15; r.v = 90; go(); };
  $('#drop').addEventListener('click', send); pic.addEventListener('click', e => { if (coarse) send(); });
  if (!calm) setTimeout(() => { if (!me.landed && !held && !landing) { r.v = -34; y.v = 260; go(); } }, 900);   // a nudge: it is loose
  onView(frame, () => { if (me.landed && !calm) play(video); }, () => video.pause(), .05);
  return me;
})();

/* ---------- he turns round, and his sentence points at him ---------- */
(() => {
  const box = $('#turn .live'), view = Object.fromEntries($$('img', box).map(i => [i.dataset.view, i])), spot = $('.spot', box), says = $$('#sentence button');
  const a = new Spring(0, 90, 15); let touched = false, held = false, timer = 0, k = 0;
  function draw() {
    const d = ((a.x % 360) + 360) % 360, names = ['front', 'side', 'back', 'side2'], turn = d / 90, i = Math.round(turn) % 4, off = turn - Math.round(turn);
    for (const n of names) view[n].style.opacity = 0;
    const show = (n, o, off) => { view[n].style.opacity = o; const squeeze = Math.cos(off * Math.PI * .42); view[n].style.transform = `scaleX(${(n === 'side2' ? -1 : 1) * squeeze})`; };
    show(names[i], 1, off); const t = clamp((Math.abs(off) - .4) / .1, 0, 1); if (t > 0) show(names[(i + (off > 0 ? 1 : 3)) % 4], t * .5, (1 - Math.abs(off)) * -Math.sign(off));
    box.setAttribute('aria-valuenow', Math.round(d)); if (i) spot.style.opacity = 0;
  }
  const go = () => run(dt => { a.step(dt); draw(); return held || !a.still; });
  function point(b) {
    says.forEach(q => q.classList.toggle('now', q === b)); if (!b) { spot.style.opacity = 0; return; }
    a.to = Math.round(a.x / 360) * 360; go(); const [fx, fy] = b.dataset.at.split(',').map(Number), f = view.front, w = f.offsetWidth || f.offsetHeight * .8, h = f.offsetHeight;
    spot.style.left = box.clientWidth / 2 - w / 2 + fx * w + 'px'; spot.style.top = box.clientHeight - h + fy * h + 'px'; spot.style.opacity = 1;
  }
  const stop = () => { touched = true; clearInterval(timer); };
  says.forEach(b => { b.addEventListener('mouseenter', () => { stop(); point(b); }); b.addEventListener('focus', () => { stop(); point(b); }); b.addEventListener('click', () => { stop(); point(b); }); });
  drag(box, { start() { stop(); point(null); held = true; go(); }, move(e, dx) { a.to += dx * .55; }, end() { held = false; a.to = Math.round((a.to + a.v * .1) / 90) * 90; go(); } });
  box.addEventListener('keydown', e => { const d = { ArrowRight: 90, ArrowLeft: -90 }[e.key]; if (d) { e.preventDefault(); stop(); point(null); a.to = Math.round(a.to / 90) * 90 + d; go(); } });
  onView($('#turn'), () => { if (touched || calm) return; clearInterval(timer); point(says[k]); timer = setInterval(() => { k++; if (k % (says.length + 1) === says.length) { point(null); a.to = Math.round(a.x / 360) * 360 + 360; go(); } else point(says[k % (says.length + 1)]); }, 2100); }, () => clearInterval(timer), .5);
})();

/* ---------- a shot you can pull back and forth ---------- */
function scrub(stage, paint) {
  const v = $('video', stage), me = { v, at: 0, held: false, seen: false }; let want = null, resume = 0;
  near(stage, () => { v.src = v.dataset.src; v.preload = 'auto'; v.load(); });
  const seek = () => { if (want === null || v.seeking || !v.duration) return; v.currentTime = want * (v.duration - .05); want = null; };
  v.addEventListener('seeked', seek); v.addEventListener('loadedmetadata', seek);
  const loop = () => { if (!me.seen) return false; if (!me.held && want === null && v.duration) { me.at = v.currentTime / v.duration; paint(me.at); } };
  me.to = t => { me.at = want = clamp(t, 0, 1); v.pause(); paint(me.at); seek(); clearTimeout(resume); };
  me.hold = () => { me.held = true; clearTimeout(resume); }; me.free = () => { me.held = false; if (!calm) resume = setTimeout(() => { if (me.seen && !me.covered) play(v); }, 1200); };
  v.addEventListener('ended', () => { resume = setTimeout(() => { if (me.seen && !me.held && !me.covered) { v.currentTime = 0; play(v); } }, 1600); });
  onView(stage, () => { me.seen = true; run(loop); if (!calm && !me.held && !me.covered) play(v); }, () => { me.seen = false; v.pause(); }, .4);
  stages[stage.id] = { rest() { me.covered = true; v.pause(); }, wake() { me.covered = false; if (!calm) play(v); } };
  return me;
}
(() => {
  const st = $('#door'), r = $('input', st), s = scrub(st, t => { r.value = t * 1000; r.style.setProperty('--at', t * 100 + '%'); });
  r.addEventListener('pointerdown', s.hold); r.addEventListener('input', () => { s.hold(); s.to(r.value / 1000); }); for (const n of ['pointerup', 'change']) r.addEventListener(n, s.free);
  drag($('.live', st), { start: s.hold, move(e, dx) { s.to(s.at + dx / st.clientWidth * 1.1); }, end: s.free });
})();
(() => {
  // The route of this flight, read from the points of the real Map Key window
  const P = [[364, 636], [429, 502], [432, 427], [397, 360], [260, 211], [241, 169], [242, 136]], svg = $('#flight svg'), way = $('.way', svg), gone = $('.gone', svg), cam = $('.cam', svg);
  const g = (i) => P[clamp(i, 0, P.length - 1)]; let d = `M${P[0]}`;
  for (let i = 0; i < P.length - 1; i++) { const a = g(i - 1), b = g(i), c = g(i + 1), e = g(i + 2), l = Math.hypot(c[0] - b[0], c[1] - b[1]), n = q => q / 6 * Math.min(1, l / 60); d += `C${b[0] + n(c[0] - a[0])} ${b[1] + n(c[1] - a[1])} ${c[0] - n(e[0] - b[0])} ${c[1] - n(e[1] - b[1])} ${c}`; }
  way.setAttribute('d', d); gone.setAttribute('d', d); const len = way.getTotalLength(), table = Array.from({ length: 121 }, (_, i) => way.getPointAtLength(len * i / 120));
  let grid = ''; for (let i = 0; i < 9; i++) { grid += `M${88 + i * 69} 60V700M60 ${104 + i * 69}H700`; } $('.grid', svg).innerHTML = `<path d="${grid}"/>`;
  $('.pts', svg).innerHTML = P.map(p => `<circle cx="${p[0]}" cy="${p[1]}" r="6"/>`).join(''); gone.style.strokeDasharray = len;
  const paint = t => { const p = way.getPointAtLength(len * t), q = way.getPointAtLength(Math.min(len, len * t + 2)), o = way.getPointAtLength(Math.max(0, len * t - 2)); gone.style.strokeDashoffset = len * (1 - t); cam.setAttribute('transform', `translate(${p.x} ${p.y}) rotate(${Math.atan2(q.y - o.y, q.x - o.x) * 180 / Math.PI + 90})`); svg.setAttribute('aria-valuenow', Math.round(t * 100)); };
  paint(0); const s = scrub($('#flight'), paint);
  const pull = e => { const m = svg.getScreenCTM().inverse(), x = e.clientX * m.a + m.e, y = e.clientY * m.d + m.f; let best = 0, far = 1e9; table.forEach((p, i) => { const q = Math.hypot(p.x - x, p.y - y) + Math.abs(i / 120 - s.at) * 40; if (q < far) { far = q; best = i; } }); s.to(best / 120); };
  drag(svg, { start(e) { s.hold(); pull(e); }, move: pull, end: s.free });
  svg.addEventListener('keydown', e => { const k = { ArrowUp: .04, ArrowRight: .04, ArrowDown: -.04, ArrowLeft: -.04 }[e.key]; if (k) { e.preventDefault(); s.to(s.at + k); s.free(); } });
})();

/* ---------- three worlds with a gate between them ---------- */
(() => {
  const st = $('#pano'), cv = $('canvas', st), btn = $('.walk', st), small = coarse || innerWidth < 900;
  const W = [{ f: 'desert', yaw: 3.1 }, { f: 'cathedral', yaw: 5.1 }, { f: 'town', yaw: 5.02 }];
  const gl = cv.getContext('webgl', { antialias: false, alpha: false }); let at = 0, yaw = -.34, pitch = -.02, vy = 0, vp = 0, held = false, seen = false, touched = false, walk = 0, ready = false, time = 0, covered = false;
  const fallback = () => { cv.style.backgroundImage = `url(${media}app/worlds.webp)`; btn.hidden = true; }; if (!gl) return fallback();
  const VS = 'attribute vec2 p;varying vec2 v;void main(){v=p;gl_Position=vec4(p,0.,1.);}', FS = `precision highp float;varying vec2 v;uniform sampler2D A,B;uniform float yaw,pitch,asp,tanf,go,ya,yb,time;
    vec3 look(sampler2D t,vec3 d,float o){float u=atan(d.x,d.z)/6.2831853+.5+o/6.2831853;return texture2D(t,vec2(fract(u),.5-asin(clamp(d.y,-1.,1.))/3.1415927)).rgb;}
    float n(vec2 q){return fract(sin(dot(floor(q),vec2(12.99,78.23)))*43758.5);}
    float s(vec2 q){vec2 f=fract(q);f=f*f*(3.-2.*f);return mix(mix(n(q),n(q+vec2(1,0)),f.x),mix(n(q+vec2(0,1)),n(q+vec2(1,1)),f.x),f.y);}
    void main(){vec3 d=normalize(vec3(v.x*tanf*asp,v.y*tanf,1.));float c=cos(pitch),q=sin(pitch);d=vec3(d.x,d.y*c+d.z*q,d.z*c-d.y*q);c=cos(yaw);q=sin(yaw);d=vec3(d.x*c+d.z*q,d.y,d.z*c-d.x*q);
      vec3 col=look(A,d,ya);if(d.z>0.){float t=(4.2-go*4.2)/d.z;vec2 h=d.xy*t;h.y+=1.5;float w=1.32,top=2.6;vec2 e=vec2(abs(h.x)-w,h.y-top);
        float dist=h.y>top?length(vec2(h.x,h.y-top))-w:max(e.x,-h.y);dist+=(s(h*5.+time*.35)-.5)*.16;float m=smoothstep(.05,-.05,dist);
        vec3 b=look(B,d,yb);float edge=exp(-abs(dist)*7.)*(1.-smoothstep(.75,1.,go));col=mix(col,b,m)+vec3(.22,.8,.86)*edge*.75;}
      gl_FragColor=vec4(col,1.);}`;
  const sh = (t, src) => { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(s)); return s; };
  const pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr); if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return fallback(); gl.useProgram(pr);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.bindAttribLocation(pr, 0, 'p'); gl.vertexAttribPointer(gl.getAttribLocation(pr, 'p'), 2, gl.FLOAT, false, 0, 0);
  const U = n => gl.getUniformLocation(pr, n), u = {}; for (const n of ['A', 'B', 'yaw', 'pitch', 'asp', 'tanf', 'go', 'ya', 'yb', 'time']) u[n] = U(n); gl.uniform1i(u.A, 0); gl.uniform1i(u.B, 1);
  async function tex(w) { const im = await load(media + w.f + (small || gl.getParameter(gl.MAX_TEXTURE_SIZE) < 4096 ? '-2k' : '') + '.webp'); w.t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, w.t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, im); for (const [k, q] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, q); }
  function frame(dt) {
    if (!seen || !ready || covered) return false; time += dt;
    if (!held) { yaw += vy * dt; pitch += vp * dt; vy *= Math.exp(-3.2 * dt); vp *= Math.exp(-3.2 * dt); if (!touched && !calm) yaw = -.34 * Math.cos(time * .22); }
    pitch = clamp(pitch, -1.1, 1.1);
    if (walk) { walk = Math.min(1, walk + dt / (calm ? .3 : 2.6)); yaw = mix(yaw, Math.round(yaw / (2 * Math.PI)) * 2 * Math.PI, Math.min(1, dt * 5)); pitch *= Math.exp(-4 * dt); vy = vp = 0; if (walk === 1) { at = (at + 1) % 3; walk = 0; btn.disabled = false; } }
    fit(cv, 1.5); gl.viewport(0, 0, cv.width, cv.height); const a = W[at], b = W[(at + 1) % 3], asp = cv.width / cv.height;
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, a.t); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, b.t);
    const e = walk ? ease(walk) : 0; for (const [n, x] of [['yaw', yaw], ['pitch', pitch], ['asp', asp], ['tanf', asp < 1 ? .95 : .72], ['go', e * .995], ['ya', a.yaw], ['yb', b.yaw], ['time', time]]) gl.uniform1f(u[n], x);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  near(st, async () => { try { await Promise.all(W.map(tex)); ready = true; if (seen) run(frame); } catch (e) { fallback(); } });
  onView(st, () => { seen = true; run(frame); }, () => { seen = false; }, .05);
  drag(cv, { start() { if (walk) return false; touched = held = true; vy = vp = 0; }, move(e, dx, dy) { const k = 1.5 / cv.clientHeight; yaw -= dx * k; pitch += dy * k * (e.pointerType === 'touch' ? 0 : 1); vy = mix(vy, -dx * k * 60, .3); vp = mix(vp, dy * k * 60, .3); }, end() { held = false; } });
  btn.addEventListener('click', () => { if (walk || !ready) return; touched = true; btn.disabled = true; walk = .0001; });
  stages.pano = { rest() { covered = true; }, wake() { covered = false; run(frame); } }; st.look = (y, p) => { touched = true; yaw = y; pitch = p; };
})();

/* ---------- one dance, three layers ---------- */
(() => {
  const st = $('#wipe'), cv = $('canvas', st), c = cv.getContext('2d'), v = $('video', st), lines = $$('.line', st), tags = $$('.tag', st), at = [.34, .67]; let seen = false, touched = false, t = 0, covered = false, stillPic = null;
  // a phone that saves power does not start videos by itself: until this one runs, one frame of it stands here
  near(st, () => { v.src = v.dataset.src; v.preload = 'auto'; v.load(); load(media + 'dance3.webp').then(i => { stillPic = i; }, () => {}); });
  function draw(dt) {
    if (!seen || covered) return false; t += dt; if (!touched && !calm) { at[0] = .34 + Math.sin(t * .55) * .2; at[1] = .67 + Math.sin(t * .55 + .7) * .2; }
    const cut = [0, at[0], at[1], 1]; const from = v.readyState > 1 && v.videoWidth > 2 ? v : stillPic; if (from) for (let i = 0; i < 3; i++) { const x = Math.round(cut[i] * 960), w = Math.round(cut[i + 1] * 960) - x; if (w > 0) { const kx = (from.videoWidth || from.width) / 960, ky = (from.videoHeight || from.height) / 1620; c.drawImage(from, x * kx, i * 540 * ky, w * kx, 540 * ky, x, 0, w, 540); } }
    lines.forEach((l, i) => { l.style.left = at[i] * 100 + '%'; l.setAttribute('aria-valuenow', Math.round(at[i] * 100)); });
    tags.forEach((g, i) => { g.style.left = (cut[i] + cut[i + 1]) * 50 + '%'; g.style.opacity = (cut[i + 1] - cut[i]) * st.clientWidth > g.offsetWidth + 24 ? 1 : 0; });
  }
  onView(st, () => { seen = true; run(draw); if (!covered) play(v); if (calm) setTimeout(() => v.pause(), 60); }, () => { seen = false; v.pause(); }, .2);
  const set = (i, x) => { if (v.paused && !calm && !covered) play(v); touched = true; at[i] = clamp(x, .02, .98); if (i ? at[1] < at[0] + .03 : at[0] > at[1] - .03) at[1 - i] = clamp(at[i] + (i ? -.03 : .03), .0, 1); if (calm) run(draw); };
  lines.forEach((l, i) => { drag(l, { start() { touched = true; }, move(e) { const r = st.getBoundingClientRect(); set(i, (e.clientX - r.left) / r.width); } }); l.addEventListener('keydown', e => { const k = { ArrowLeft: -.03, ArrowRight: .03 }[e.key]; if (k) { e.preventDefault(); set(i, at[i] + k); } }); });
  stages.wipe = { rest() { covered = true; v.pause(); }, wake() { covered = false; run(draw); play(v); } };
})();

/* ---------- every moment of the dance, one behind the other ---------- */
(() => {
  const st = $('#chain'), cv = $('canvas', st), c = cv.getContext('2d'), range = $('.spread input'), N = 32; let sprites = null, gold = null, lake = null, flip = document.documentElement.dir === 'rtl' && innerWidth > 1000 ? -1 : 1, seen = false, held = false, touched = false, t = 0, born = 0, covered = false, vy = 0;
  const yaw = new Spring(0, 40, 11), open = new Spring(0, 26, 9);
  near(st, async () => {
    const [sheet, bg] = await Promise.all([load(media + 'dance.webp'), load(media + 'lake.webp')]); lake = bg;
    const cut = tint => Array.from({ length: N }, (_, i) => { const s = document.createElement('canvas'), g = s.getContext('2d'); s.width = s.height = 480; g.drawImage(sheet, i % 8 * 480, (i >> 3) * 480, 480, 480, 0, 0, 480, 480); if (tint) { g.globalCompositeOperation = 'source-atop'; g.fillStyle = 'rgba(245,185,62,.85)'; g.fillRect(0, 0, 480, 480); } return s; });
    sprites = cut(false); gold = cut(true);
    if (seen) run(draw);
  });
  function draw(dt) {
    if (!seen || !sprites || covered) return false; t += dt; born += dt; const d = fit(cv, 1.5), w = cv.width, h = cv.height, wide = innerWidth > 1000;
    if (!touched) { if (calm) { open.x = open.to = 1; yaw.x = yaw.to = .95; } else { open.to = born > 2.4 ? 1 : 0; yaw.to = born > 3 ? .7 + Math.sin((born - 3) * .32) * .4 : 0; } range.value = open.x * 100; range.style.setProperty('--at', open.x * 100 + '%'); }
    if (!held && Math.abs(vy) > .01) { yaw.to += vy * dt; vy *= Math.exp(-3 * dt); } yaw.to = clamp(yaw.to, -.45, 1.35); yaw.step(dt); open.step(dt);
    const k = Math.max(w / lake.width, h / lake.height) * 1.16; c.drawImage(lake, w / 2 - lake.width * k / 2 - flip * yaw.x * w * .05, h / 2 - lake.height * k / 2, lake.width * k, lake.height * k);
    const size = h * (wide ? .72 : .8), side = Math.sin(clamp(yaw.x, 0, 1.4)) * clamp(open.x, 0, 1), cx = w * (.5 + flip * (wide ? .15 - .02 * side : -.2 * side)), cy = h * (wide ? .52 : .52), gap = size * .085 * clamp(open.x, 0, 1.2), sn = Math.sin(yaw.x), cs = Math.cos(yaw.x), F = size * 2.6, one = Math.floor(t * 11) % (N * 2), now = one < N ? one : N * 2 - 1 - one;
    const list = []; for (let i = 0; i < N; i++) { const z = i * gap; list.push([z * cs, flip * z * sn, i]); } list.sort((a, b) => b[0] - a[0]);
    const thin = clamp(1 - open.x * 6, 0, 1);
    for (const [z, x, i] of list) { const s = F / (F + z); if (s <= 0) continue; if (thin > 0) { if (i !== now && thin > .99) continue; c.globalAlpha = i === now ? 1 : 1 - thin; } const W = size * s * Math.max(.16, cs), H = size * s; const X = cx + x * s - W / 2, Y = cy + size * .5 - H - (1 - s) * size * .16; c.drawImage(sprites[i], X, Y, W, H); const g = (1 - thin) * i / N * .85; if (g > .02) { c.globalAlpha = g; c.drawImage(gold[i], X, Y, W, H); } c.globalAlpha = 1; }
  }
  onView(st, () => { seen = true; run(draw); }, () => { seen = false; }, .25);
  drag(cv, { start() { touched = held = true; if (open.to < .3) open.to = 1; range.value = open.to * 100; range.style.setProperty('--at', open.to * 100 + '%'); }, move(e, dx) { dx *= flip; yaw.to += dx * .0055; vy = mix(vy, dx * .0055 * 60, .3); yaw.k = 160; yaw.c = 22; }, end() { held = false; } });
  range.addEventListener('input', () => { touched = true; open.to = range.value / 100; if (yaw.to < .2 && open.to > .1) yaw.to = .8; range.style.setProperty('--at', range.value + '%'); });
  stages.chain = { rest() { covered = true; }, wake() { covered = false; run(draw); } };
})();

/* ---------- he speaks ---------- */
(() => {
  const st = $('#talk'), v = $('video', st), b = $('.hear', st), lines = $$('.line-said span', st), when = [[.5, 1.45], [1.6, 2.8], [3.4, 4.5], [4.68, 6.5]]; near(st, () => { v.src = v.dataset.src; v.preload = 'metadata'; });
  const say = () => { lines.forEach((l, i) => l.classList.toggle('now', !v.paused && v.currentTime > when[i][0] && v.currentTime < when[i][1])); if (v.paused) return false; };
  b.addEventListener('click', () => { if (v.paused) { quiet(v); v.currentTime = 0; play(v); } else v.pause(); }); v.addEventListener('play', () => { b.textContent = words.s7_stop; run(say); }); v.addEventListener('pause', () => { b.textContent = words.s7_play; say(); });
  onView(st, () => {}, () => v.pause(), .15); stages.talk = { rest() { v.pause(); }, wake() {} };
})();
const loud = []; function quiet(but) { loud.forEach(m => { if (m !== but) m.pause(); }); }

/* ---------- the visitor's own cut ---------- */
(() => {
  const names = ['pond', 'book', 'door', 'flight', 'worlds', 'fire', 'strata', 'moon'], L = 3.25, T = L * 8, box = $('.clips'), head = $('.track .head'), wave = $('.wave'), clock = $('.clock'), btn = $('.play'), told = $('#told'), vids = $$('#desk video');
  const peaks = ';CFCAABYNHCUKMOUTQPDYZO=?BEGKKFTFD=TGHMMJPNF@BA:<=:YVKFWTPIKNPOVMNRJCD?RVPLGDGFOSQPDOROJDKKGHJHTVQORMILQSSSPJNHYYUXRQSSXVYXVVUTWSOTYWVRSTGLHCCC?534WWSHHAUUO<KSSOE74211XUU>4221NFA=WS:3WXG1000000000000000000000';
  let order = names.map((_, i) => i), width = 0, music = null, on = false, shown = -1, up = 0; const place = names.map(() => new Spring(0, 260, 26));
  const el = names.map((n, i) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'clip'; b.style.backgroundImage = `url(${media}cut/${n}.jpg)`; b.innerHTML = '<span></span>'; b.firstChild.textContent = words['clip' + i]; b.setAttribute('aria-label', words['clip' + i]); box.append(b); return b; });
  let moving = false, held = null; const settle = dt => { let go = false; names.forEach((_, i) => { if (held?.i !== i) place[i].to = order.indexOf(i) * width; const s = place[i]; s.step(dt); if (!s.still) go = true; el[i].style.transform = `translateX(${s.x}px)` + (held?.i === i ? ` translateY(-10px) rotate(${clamp(s.v * .006, -9, 9)}deg)` : ''); }); return moving = go || !!held; }, stir = () => { if (!moving) { moving = true; run(settle); } };
  function lay() { width = box.clientWidth / 8; el.forEach((b, i) => { b.style.width = width - 5 + 'px'; place[i].x = place[i].to = order.indexOf(i) * width; b.style.transform = `translateX(${place[i].x}px)`; });
    const d = fit(wave), g = wave.getContext('2d'), w = wave.width, h = wave.height, n = peaks.length; g.clearRect(0, 0, w, h); g.fillStyle = '#8fd0c6'; for (let i = 0; i < n; i++) { const p = (peaks.charCodeAt(i) - 48) / 42 * h * .8 + d; g.fillRect(i * w / n, (h - p) / 2, Math.max(1, w / n * .6), p); } if (!on) mark(0); }
  function mark(t) { head.style.transform = `translateX(${clamp(t / T, 0, 1) * box.clientWidth}px)`; clock.textContent = `0:${String(Math.floor(t)).padStart(2, '0')} / 0:26`; }
  const behind = n => { $('#desk').style.backgroundImage = `url(${media}cut/${n}.jpg)`; };   // seen whenever the video itself cannot be
  function show(k, t = 0) { behind(names[order[k]]); const n = names[order[k]], v = vids[1 - up], old = vids[up]; if (!v.src.endsWith(`/${n}.mp4`)) v.src = `${media}cut/${n}.mp4`; v.currentTime = t; const swap = () => { v.classList.add('up'); old.classList.remove('up'); old.pause(); up = 1 - up; const nx = names[order[k + 1]]; if (nx) { old.src = `${media}cut/${nx}.mp4`; old.preload = 'auto'; old.load(); } }; if (on) play(v); if (v.readyState > 2) swap(); else v.addEventListener('canplay', swap, { once: true }); }
  const loop = () => { if (!on) return false; const t = music.currentTime; mark(t); const k = Math.min(7, Math.floor(t / L)); if (order[k] !== shown) { shown = order[k]; show(k, 0); } };
  function stop(end) { on = false; music?.pause(); vids.forEach(v => v.pause()); btn.textContent = words.ed_play; shown = -1; if (end) mark(0); }
  btn.addEventListener('click', async () => { if (on) return stop(); if (!music) { music = new Audio(media + 'music.m4a'); music.addEventListener('ended', () => stop(true)); music.addEventListener('pause', () => { if (on) stop(); }); loud.push(music); } quiet(music); music.currentTime = 0; on = true; btn.textContent = words.ed_stop; try { await music.play(); } catch (e) { return stop(); } run(loop); });
  const tell = i => { told.textContent = words.ed_moved.replace('{clip}', words['clip' + i]).replace('{n}', order.indexOf(i) + 1); };
  const put = (i, k) => { order = order.filter(q => q !== i); order.splice(k, 0, i); stir(); if (!on) still(); };
  function still() { behind(names[order[0]]); const v = vids[up], n = names[order[0]]; if (!v.src.endsWith(`/${n}.mp4`)) { v.src = `${media}cut/${n}.mp4`; v.preload = 'metadata'; } v.poster = `${media}cut/${n}.jpg`; v.currentTime = .2; vids.forEach(q => q.classList.toggle('up', q === v)); }
  el.forEach((b, i) => {
    drag(b, { start(e) { held = { i, g: e.clientX - place[i].x }; b.classList.add('held'); stir(); }, move(e) { place[i].to = clamp(e.clientX - held.g, -20, width * 7 + 20); const k = clamp(Math.round(place[i].to / width), 0, 7); if (k !== order.indexOf(i)) put(i, k); }, end() { held = null; b.classList.remove('held'); stir(); tell(i); } });
    b.addEventListener('keydown', e => { const k = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (k) { e.preventDefault(); put(i, clamp(order.indexOf(i) + k, 0, 7)); tell(i); } });
  });
  $('.shuffle').addEventListener('click', () => { for (let i = 7; i; i--) { const j = Math.floor(Math.random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; } names.forEach((_, i) => { place[i].v += (Math.random() - .5) * 900; }); stir(); if (!on) still(); });
  new ResizeObserver(lay).observe(box); lay(); near($('#edit'), still); onView($('#desk'), () => {}, () => { if (on) stop(); }, .02); stages.desk = { rest() { if (on) stop(); }, wake() {} };
})();

/* ---------- the film ---------- */
(() => { const v = $('.screen video'), b = $('.screen .btn'); loud.push(v, $('#talk video')); b.addEventListener('click', () => { if (!v.src) v.src = v.dataset.film; quiet(v); v.controls = true; b.hidden = true; play(v); v.focus(); }); v.addEventListener('ended', () => { v.controls = false; v.removeAttribute('src'); v.load(); b.hidden = false; }); })();

/* ---------- the same steps, knotted and in a line ---------- */
(() => {
  const box = $('#tangle'), cv = $('canvas', box), c = cv.getContext('2d'), btn = $('.pull', box), S = 13; let w = 0, h = 0, d = 1, straight = false, u = 0, seen = false, held = null, t = 0;
  const colors = ['#F5B93E', '#48641F', '#0F4B50', '#2B2760', '#8A5A9B'], spots = [[.1, .3], [.67, .16], [.3, .72], [.9, .62], [.45, .24], [.77, .8], [.16, .84], [.56, .55]];
  const narrow = [[.2, 0], [.8, 1], [.68, 2], [.8, 3], [.7, 0], [.32, 3], [.18, 2], [.3, 1]];
  const links = [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [0, 5], [2, 7], [1, 6], [4, 7], [3, 6], [0, 4], [2, 5]];
  const nodes = spots.map((p, i) => ({ x: new Spring(0, 60, 11), y: new Spring(0, 60, 11), name: words['n' + i] })), ropes = links.map(([a, b], i) => ({ a, b, col: colors[i % 5], main: i < 7, p: null }));
  const size = () => { const r = box.getBoundingClientRect(); w = r.width; h = r.height; d = fit(cv); }, pad = () => Math.max(20, w * .044), bw = () => straight || u > .5 ? mix(118, Math.min(150, (w - pad() * 2) / 8 - 8), u) : 118;
  function goal(i) { const k = (w - pad() * 2) / 8, line = innerWidth > 720 ? [pad() + k * (i + .5), h * .42] : [w * (.27 + .46 * (i % 2)), 30 + (i >> 1) * 62]; const s = spots[i], q = narrow[i]; return straight ? line : innerWidth <= 720 ? [clamp(q[0] * w, 64, w - 64), 32 + q[1] * 62 + Math.sin(t * .8 + i * 2) * 5] : [clamp(s[0] * w, 64, w - 64), s[1] * (h - 170) + 14 + Math.sin(t * .8 + i * 2) * 5]; }
  function step(dt) {
    if (!seen) return false; t += dt; u += ((straight ? 1 : 0) - u) * Math.min(1, dt * 4); size(); const W = innerWidth > 720 ? bw() : 118;
    nodes.forEach((n, i) => { if (held?.i === i) { n.x.to = held.x; n.y.to = held.y; n.x.k = n.y.k = 260; } else { [n.x.to, n.y.to] = goal(i); n.x.k = n.y.k = straight ? 90 : 60; } n.x.step(dt); n.y.step(dt); });
    c.setTransform(d, 0, 0, d, 0, 0); c.clearRect(0, 0, w, h); c.lineCap = c.lineJoin = 'round';
    for (const r of ropes) {
      const A = nodes[r.a], B = nodes[r.b], ax = A.x.x + W / 2 - 6, ay = A.y.x, bx = B.x.x - W / 2 + 6, by = B.y.x, D = Math.hypot(bx - ax, by - ay), sag = clamp(h - Math.max(ay, by) - 34, 8, D * .24), slack = mix(1 + 2.67 * (sag / Math.max(D, 60)) ** 2, 1, u), seg = Math.max(D, 60 * (1 - u)) * slack / S;
      if (!r.p) r.p = Array.from({ length: S + 1 }, (_, i) => ({ x: mix(ax, bx, i / S), y: mix(ay, by, i / S), ox: mix(ax, bx, i / S), oy: mix(ay, by, i / S) }));
      for (const p of r.p) { const vx = (p.x - p.ox) * .965, vy = (p.y - p.oy) * .965; p.ox = p.x; p.oy = p.y; p.x += clamp(vx, -40, 40); p.y += clamp(vy, -40, 40) + 1500 * dt * dt * (1 - u); }
      for (let k = 0; k < 9; k++) { r.p[0].x = ax; r.p[0].y = ay; r.p[S].x = bx; r.p[S].y = by; for (let i = 0; i < S; i++) { const p = r.p[i], q = r.p[i + 1], dx = q.x - p.x, dy = q.y - p.y, l = Math.hypot(dx, dy) || 1, f = (l - seg) / l / 2; p.x += dx * f; p.y += dy * f; q.x -= dx * f; q.y -= dy * f; } } r.p[0].x = ax; r.p[0].y = ay; r.p[S].x = bx; r.p[S].y = by;
      c.globalAlpha = r.main ? 1 : clamp(1 - u * 1.6, 0, 1); if (c.globalAlpha <= 0) continue; c.strokeStyle = r.col; c.lineWidth = 5; c.beginPath(); c.moveTo(r.p[0].x, r.p[0].y); for (let i = 1; i < S; i++) c.quadraticCurveTo(r.p[i].x, r.p[i].y, (r.p[i].x + r.p[i + 1].x) / 2, (r.p[i].y + r.p[i + 1].y) / 2); c.lineTo(r.p[S].x, r.p[S].y); c.stroke();
    }
    c.globalAlpha = 1; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `700 ${innerWidth > 720 ? 18 : 17}px Assistant, "Segoe UI", sans-serif`;
    nodes.forEach((n, i) => { const H = 46; c.fillStyle = u > .9 && i === 7 ? '#F5B93E' : '#2B2760'; c.beginPath(); c.roundRect(n.x.x - W / 2, n.y.x - H / 2, W, H, 8); c.fill(); c.fillStyle = u > .9 && i === 7 ? '#1B1840' : '#fff'; c.fillText(n.name, n.x.x, n.y.x + 1); });
    if (calm && !held) return false;
  }
  const settle = () => { u = straight ? 1 : 0; nodes.forEach((n, i) => { [n.x.x, n.y.x] = goal(i); n.x.v = n.y.v = 0; }); for (let i = 0; i < 160; i++) step(.016); }, start = () => calm ? settle() : run(step);
  onView(box, () => { size(); if (!nodes[0].x.x) nodes.forEach((n, i) => { [n.x.x, n.y.x] = goal(i); }); seen = true; start(); }, () => { seen = false; }, .1);
  btn.addEventListener('click', () => { straight = !straight; btn.textContent = straight ? words.why_undo : words.why_do; nodes.forEach(n => { n.x.v += (Math.random() - .5) * 500; n.y.v -= 160; }); start(); });
  const pick = e => { const r = box.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; return [x, y, nodes.findIndex(n => Math.abs(n.x.x - x) < 62 && Math.abs(n.y.x - y) < 28)]; };
  drag(cv, { start(e) { const [x, y, i] = pick(e); if (i < 0) return false; held = { i, x, y }; cv.style.cursor = 'grabbing'; run(step); }, move(e) { const [x, y] = pick(e); held.x = x; held.y = y; }, end() { held = null; cv.style.cursor = ''; if (calm) settle(); } });
  cv.addEventListener('pointermove', e => { if (!held) cv.style.cursor = pick(e)[2] < 0 ? '' : 'grab'; });
})();

/* ---------- small things ---------- */
$$('.see').forEach(b => b.addEventListener('click', () => {   // the same stage, as it looks in the real app
  const st = b.dataset.stage ? $('#' + b.dataset.stage) : $('.stage', b.closest('section')); let im = $('.app', st);
  if (!im) { im = document.createElement('div'); im.className = 'app'; im.dir = 'ltr'; im.tabIndex = 0; const pic = new Image(); pic.alt = words.app_alt; pic.src = `${media}app/${b.dataset.app}.webp`; im.append(pic); im.hidden = true; st.append(im); }
  const open = im.hidden; im.hidden = !open; $('.live', st).style.visibility = open ? 'hidden' : ''; b.textContent = open ? words.app_back : words.app_btn; stages[st.id]?.[open ? 'rest' : 'wake']();
  const r = st.getBoundingClientRect(); if (open && (r.top < 0 || r.bottom > innerHeight)) st.scrollIntoView({ block: 'center', behavior: calm ? 'auto' : 'smooth' });
}));
const bars = $('#bars'); if (!calm) { bars.classList.add('wait'); onView(bars, () => bars.classList.remove('wait'), null, .3); }
$('#copy').addEventListener('click', async e => { const b = e.currentTarget; try { await navigator.clipboard.writeText($('.git code').textContent); b.textContent = words.in_copied; setTimeout(() => { b.textContent = words.in_copy; }, 1800); } catch (x) { getSelection().selectAllChildren($('.git code')); } });
const ver = $('#ver'), stamp = (v, d) => { ver.textContent = words.ver.replace('{v}', v).replace('{d}', new Date(d).toLocaleDateString(document.documentElement.lang === 'he' ? 'he-IL' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' })); };
stamp(ver.dataset.v, ver.dataset.d);
near($('#install'), () => fetch('https://api.github.com/repos/Shai7net/forge-studio/releases/latest').then(r => r.ok ? r.json() : null).then(j => { if (j?.tag_name) stamp(j.tag_name.replace(/^v/, ''), j.published_at); }).catch(() => {}));
let queued = false; const later = () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; follow(); }); } };
addEventListener('scroll', later, { passive: true }); addEventListener('resize', later); follow();
})();
