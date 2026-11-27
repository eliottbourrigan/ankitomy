// Anatomie 3D : glb Écorché lu à la main, rendu WebGL2 sans bibliothèque.
// Glisser = tourner, molette / pincer = zoom. Sélection : la structure passe en carmin, visible à travers
// le reste (rayons X), et la caméra vient se placer là où elle est le plus visible.
(() => {
  const root = document.getElementById("anatomie");
  if (!root) return;
  const canvas = document.getElementById("ana-canvas"), status = document.getElementById("ana-status");
  const q = document.getElementById("ana-q"), results = document.getElementById("ana-results");
  const bar = document.getElementById("ana-selected"), label = document.getElementById("ana-name");
  const gl = canvas.getContext("webgl2", { antialias: true });
  const fail = msg => { status.textContent = msg; status.classList.add("text-carmine"); };
  if (!gl) return fail("WebGL n'est pas disponible sur ce navigateur.");
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Rendu « dessin animé » : aplats par tissu, 3 bandes de lumière, contour encré (coque inversée).
  const VS = `#version 300 es
  layout(location=0) in vec3 p; layout(location=1) in vec3 n; layout(location=2) in vec4 c;
  uniform mat4 vp; uniform bool hull; uniform vec2 res; uniform float px; out vec3 vp_, vn; out vec4 vc;
  void main() {
    vec3 w = p * 0.0001; vp_ = w; vn = n; vc = c; gl_Position = vp * vec4(w, 1.0);
    if (hull) {   // contour : face arrière poussée de px pixels le long de la normale à l'écran
      vec2 d = (mat3(vp) * n).xy;
      if (dot(d, d) > 1e-8) gl_Position.xy += normalize(d * res) / res * 2.0 * px * gl_Position.w;
    }
  }`;
  const FS = `#version 300 es
  precision highp float;
  in vec3 vp_, vn; in vec4 vc; uniform vec3 eye; uniform int mode, kind; uniform bool hull; out vec4 o;
  const vec3 RED = vec3(0.86, 0.16, 0.26), PAPER = vec3(0.984, 0.984, 0.976), INK = vec3(0.45, 0.25, 0.24);
  const vec3 MUSCLE = vec3(0.95, 0.55, 0.50), TENDON = vec3(0.96, 0.88, 0.76), BONE = vec3(0.97, 0.93, 0.83),
             CART = vec3(0.78, 0.88, 0.93), WHITE = vec3(0.98, 0.97, 0.95);
  void main() {
    if (mode == 4) { o = vec4(0, 0, 0, 1); return; }          // passe de visibilité : le reste
    if (mode == 5) { o = vec4(1, 0, 0, 1); return; }          // passe de visibilité : la sélection
    if (mode == 3) { o = vec4(RED, 0.5); return; }           // rayons X
    if (hull) { o = vec4(mode == 1 ? mix(INK, PAPER, 0.55) : INK, 1.0); return; }
    vec3 N = normalize(vn); if (!gl_FrontFacing) N = -N;
    vec3 V = normalize(eye - vp_), L = normalize(V + vec3(-0.35, 0.9, 0.0));
    float d = dot(N, L), band = d > 0.45 ? 1.0 : d > 0.0 ? 0.84 : 0.7;
    // muscle : rouge pâle, qui blanchit là où le modèle teinte le tendon (vert / rouge élevé)
    vec3 base = kind == 0 ? mix(MUSCLE, TENDON, smoothstep(0.45, 0.8, vc.g / max(vc.r, 0.01)))
              : kind == 1 ? BONE : kind == 2 ? CART : WHITE;
    if (mode == 1) base = mix(vec3(dot(base, vec3(0.3, 0.55, 0.15))), PAPER, 0.5);   // le reste, estompé
    if (mode == 2) base = RED;
    float rim = smoothstep(0.62, 0.85, 1.0 - max(dot(N, V), 0.0)) * 0.12;            // liseré clair
    o = vec4(base * band + rim, 1.0);
  }`;
  const sh = (type, src) => {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  };
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
  gl.linkProgram(prog); gl.useProgram(prog);
  const U = n => gl.getUniformLocation(prog, n), uVP = U("vp"), uEye = U("eye"), uMode = U("mode"), uKind = U("kind"), uHull = U("hull"), uRes = U("res"), uPx = U("px");

  // --- matrices (colonnes) ---
  const persp = (fy, a, n, f) => { const t = 1 / Math.tan(fy / 2); return [t / a, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0]; };
  const sub = (a, b) => a.map((x, i) => x - b[i]), norm = a => { const l = Math.hypot(...a) || 1; return a.map(x => x / l); };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  function look(e, t) {
    const z = norm(sub(e, t)), x = norm(cross([0, 1, 0], z)), y = cross(z, x);
    return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, e), -dot(y, e), -dot(z, e), 1];
  }
  const mul = (a, b) => { const o = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };

  // --- caméra orbitale ---
  const FOV = 0.6;
  const cam = { t: [0, 0.88, 0], az: 0, el: 0.08, d: 3 };
  const home = () => {
    const a = canvas.clientWidth / canvas.clientHeight, h = Math.tan(FOV / 2);
    return { t: [0, 0.88, 0], az: cam.az, el: 0.08, d: Math.max(1.0 / h, 0.5 / (h * a)) };
  };
  const eyeOf = c => [c.t[0] + c.d * Math.cos(c.el) * Math.sin(c.az), c.t[1] + c.d * Math.sin(c.el), c.t[2] + c.d * Math.cos(c.el) * Math.cos(c.az)];
  // shift : décalage vertical de l'image (en NDC), pour garder la structure visible au-dessus de la fiche
  const vpOf = (c, aspect, shift = 0) => {
    const P = persp(FOV, aspect, Math.max(0.01, c.d * 0.02), c.d + 4); P[9] = -shift;
    return mul(P, look(eyeOf(c), c.t));
  };
  const shiftOf = () => {
    const panel = [bar, document.getElementById("ana-card")].find(p => !p.classList.contains("hidden"));
    return !panel || innerWidth >= 768 ? 0 : Math.min(0.9, (canvas.clientHeight - panel.getBoundingClientRect().top) / canvas.clientHeight);
  };

  let meshes = [], byKey = new Map(), sel = [], dirty = true, anim = null;

  function draw(c, w, h, pick) {
    gl.viewport(0, 0, w, h);
    gl.clearColor(...(pick ? [0, 0, 0, 1] : [0.984, 0.984, 0.976, 1]));
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS); gl.disable(gl.BLEND);
    gl.uniformMatrix4fv(uVP, false, vpOf(c, w / h, pick ? 0 : shiftOf())); gl.uniform3fv(uEye, eyeOf(c));
    gl.uniform2f(uRes, w, h); gl.uniform1i(uHull, 0);
    const one = (m, mode) => { gl.uniform1i(uMode, mode); gl.uniform1i(uKind, m.kind); gl.bindVertexArray(m.vao); gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_SHORT, m.io); };
    if (!pick) {   // contour d'abord : faces arrière gonflées, en encre
      gl.enable(gl.CULL_FACE); gl.cullFace(gl.FRONT); gl.uniform1i(uHull, 1);
      gl.uniform1f(uPx, Math.max(0.8, h / 1000));
      for (const m of meshes) if (shown(m)) one(m, sel.length && !sel.includes(m) ? 1 : 0);
      gl.disable(gl.CULL_FACE); gl.uniform1i(uHull, 0);
    }
    for (const m of meshes) if (!sel.includes(m) && shown(m)) one(m, pick ? 4 : sel.length ? 1 : 0);
    if (pick) { for (const m of sel) one(m, 5); return; }
    if (!sel.length) return;
    gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    for (const m of sel) one(m, 3);
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.depthFunc(gl.LEQUAL);
    for (const m of sel) one(m, 2);
  }

  // Meilleur point de vue : rendu minuscule depuis 24 directions, on garde celle où la sélection
  // couvre le plus de pixels (un muscle profond est vu par où il affleure).
  const P = 96, fbo = gl.createFramebuffer(), tex = gl.createTexture(), rb = gl.createRenderbuffer();
  gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, P, P);
  gl.bindRenderbuffer(gl.RENDERBUFFER, rb); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, P, P);
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  const px = new Uint8Array(P * P * 4);
  function bestView(t, d) {
    let best = null, score = -1;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    for (const el of [-0.45, 0.05, 0.5]) for (let i = 0; i < 8; i++) {
      const az = i * Math.PI / 4, c = { t, az, el, d };
      draw(c, P, P, true);
      gl.readPixels(0, 0, P, P, gl.RGBA, gl.UNSIGNED_BYTE, px);
      let n = 0; for (let k = 0; k < px.length; k += 4) n += px[k] > 127;
      const turn = Math.abs(Math.atan2(Math.sin(az - cam.az), Math.cos(az - cam.az)));
      const s = n * (1 - 0.08 * turn / Math.PI) * (el === 0.05 ? 1.05 : 1);  // à égalité : bouger le moins possible
      if (s > score) { score = s; best = c; }
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    // invisible de partout (os sous les muscles) : on regarde depuis le côté du corps où il se trouve
    return score > 0 ? best : { t, az: Math.atan2(t[0], t[2]), el: 0.05, d };
  }

  function fly(to) {
    if (still) { Object.assign(cam, to); dirty = true; return; }
    const from = { ...cam, t: [...cam.t] }, daz = Math.atan2(Math.sin(to.az - cam.az), Math.cos(to.az - cam.az));
    anim = { from, to, daz, t0: performance.now() };
  }

  // Couches os / muscles (bascules de l'interface, mémorisées) ; la sélection reste toujours visible.
  const layers = { os: localStorage.getItem("ana-os") !== "0", muscle: localStorage.getItem("ana-muscle") !== "0" };
  const shown = m => layers[m.layer] || sel.includes(m);
  const syncLayers = () => document.querySelectorAll("[data-layer]").forEach(b => b.setAttribute("aria-pressed", layers[b.dataset.layer]));
  document.querySelectorAll("[data-layer]").forEach(b => b.addEventListener("click", () => {
    const k = b.dataset.layer; layers[k] = !layers[k]; localStorage.setItem("ana-" + k, layers[k] ? "1" : "0");
    syncLayers(); dirty = true;
  }));
  syncLayers();
  document.querySelectorAll("[data-open]").forEach(b => b.addEventListener("click", () => document.getElementById(b.dataset.open).showModal()));

  // Met une ou plusieurs structures en surbrillance et y amène la caméra.
  function focus(keys) {
    sel = keys.map(k => byKey.get(k)).filter(Boolean);
    if (!sel.length) return;
    const lo = [0, 1, 2].map(i => Math.min(...sel.map(m => m.lo[i]))), hi = [0, 1, 2].map(i => Math.max(...sel.map(m => m.hi[i])));
    const t = lo.map((x, i) => (x + hi[i]) / 2), r = Math.hypot(...sub(hi, lo)) / 2;
    const a = canvas.clientWidth / canvas.clientHeight, fit = Math.sin(FOV / 2) * Math.min(1, a);
    fly(bestView(t, Math.max(0.8, (r / fit) * 1.3))); dirty = true;
  }
  const fiche = (key, target) => htmx.ajax("GET", "/fiche?key=" + encodeURIComponent(key), { target, swap: "innerHTML" }).then(() => { dirty = true; });
  const show = (el, on, display = "flex") => { el.classList.toggle("hidden", !on); el.classList.toggle(display, on); };

  // --- mode libre : recherche puis fiche ---
  function select(keys, text) {
    label.textContent = text; show(bar, true);
    fiche(keys[0], "#ana-fiche");
    focus(keys);
  }
  function clear() {
    sel = []; show(bar, false); document.getElementById("ana-fiche").replaceChildren(); fly(home()); dirty = true;
  }

  // --- apprendre : cartes à répétition espacée (boîtes de Leitner), progression dans localStorage ---
  // Le jeu commence par les 5 plus grosses structures ; quand toutes sont connues (boîte ≥ 2), les 5 suivantes s'ajoutent.
  const CARDS = JSON.parse(document.getElementById("ana-cards").textContent);
  const MIN = 60e3, DAY = 864e5, STEP = [0, MIN, 10 * MIN, DAY, 3 * DAY, 7 * DAY, 21 * DAY, 60 * DAY];
  const card = document.getElementById("ana-card"), question = document.getElementById("ana-question");
  const answer = document.getElementById("ana-answer"), reveal = document.getElementById("ana-reveal");
  const grades = [...card.querySelectorAll("[data-grade]")], cardFiche = document.getElementById("ana-card-fiche");
  const fresh = () => ({ n: 5, c: {} });
  let srs = (() => { try { return JSON.parse(localStorage.getItem("ana-srs")) || fresh(); } catch { return fresh(); } })();
  let cur = null;
  const save = () => localStorage.setItem("ana-srs", JSON.stringify(srs));
  const state = c => srs.c[c.id] || { box: 0, due: 0 };
  const known = c => state(c).box >= 2;
  function next() {
    while (srs.n < CARDS.length && CARDS.slice(0, srs.n).every(known)) srs.n = Math.min(CARDS.length, srs.n + 5);
    const pool = CARDS.slice(0, srs.n), now = Date.now(), others = pool.filter(c => c !== cur);
    const due = others.filter(c => state(c).due <= now);
    const from = due.length ? due : others.length ? others : pool;   // rien d'échu : on prend le plus proche
    return from.reduce((a, c) => (state(c).due < state(a).due ? c : a));
  }
  function ask() {
    cur = next(); save();
    document.getElementById("ana-known").textContent = CARDS.filter(known).length;
    question.textContent = cur.q; answer.textContent = cur.name; answer.classList.add("hidden");
    cardFiche.replaceChildren(); reveal.classList.remove("hidden"); grades.forEach(b => b.classList.add("hidden"));
    show(card, true); focus(cur.keys);
  }
  function showAnswer() {
    if (!cur || reveal.classList.contains("hidden")) return;
    answer.classList.remove("hidden"); reveal.classList.add("hidden"); grades.forEach(b => b.classList.remove("hidden"));
    fiche(cur.keys[0], "#ana-card-fiche");
  }
  function grade(g) {   // 0 pas du tout, 1 pas bien, 2 bien
    if (!cur || !reveal.classList.contains("hidden")) return;
    const box = [0, Math.max(1, state(cur).box - 1), state(cur).box + 1][g];
    srs.c[cur.id] = { box: Math.min(box, STEP.length - 1), due: Date.now() + STEP[Math.min(box, STEP.length - 1)] };
    ask();
  }
  reveal.addEventListener("click", showAnswer);
  grades.forEach(b => b.addEventListener("click", () => grade(+b.dataset.grade)));
  addEventListener("keydown", e => {
    if (mode !== "learn" || e.target.closest("input, dialog")) return;
    if (e.key === " " || e.key === "Enter") { e.preventDefault(); showAnswer(); }
    if (["1", "2", "3"].includes(e.key)) grade(+e.key - 1);
  });
  document.getElementById("ana-reset").addEventListener("click", () => {
    if (!confirm("Effacer toute ta progression ?")) return;
    srs = fresh(); cur = null; save();
    if (mode === "learn" && meshes.length) ask();
  });

  // --- modes ---
  let mode = localStorage.getItem("ana-mode") === "free" ? "free" : "learn";
  function setMode(m) {
    mode = m; localStorage.setItem("ana-mode", m);
    document.querySelectorAll("[data-mode]").forEach(b => b.setAttribute("aria-current", b.dataset.mode === m));
    show(document.getElementById("ana-free"), m === "free", "block");
    show(document.getElementById("ana-progress"), m === "learn");
    show(bar, false); show(card, false); sel = []; dirty = true;
    if (!meshes.length) return;   // le modèle n'est pas encore chargé : load() rappellera setMode
    if (m === "learn") ask(); else fly(home());
  }
  document.querySelectorAll("[data-mode]").forEach(b => b.addEventListener("click", () => setMode(b.dataset.mode)));
  setMode(mode);

  // --- interactions ---
  const pts = new Map(); let pinch = 0;
  canvas.addEventListener("pointerdown", e => { canvas.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); anim = null; q.blur(); });
  canvas.addEventListener("pointermove", e => {
    if (!pts.has(e.pointerId)) return;
    const [x0, y0] = pts.get(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pts.size === 1) {
      cam.az -= (e.clientX - x0) * 0.008;
      cam.el = Math.max(-1.45, Math.min(1.45, cam.el + (e.clientY - y0) * 0.008));
    } else {
      const [a, b] = [...pts.values()], g = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (pinch) cam.d = Math.max(0.1, Math.min(8, cam.d * pinch / g));
      pinch = g;
    }
    dirty = true;
  });
  const up = e => { pts.delete(e.pointerId); pinch = 0; };
  canvas.addEventListener("pointerup", up); canvas.addEventListener("pointercancel", up);
  canvas.addEventListener("wheel", e => { e.preventDefault(); anim = null; cam.d = Math.max(0.1, Math.min(8, cam.d * Math.exp(e.deltaY * 0.0015))); dirty = true; }, { passive: false });

  results.addEventListener("click", e => {
    const b = e.target.closest(".ana-hit");
    if (!b) return;
    select([b.dataset.key], b.dataset.label);
    results.replaceChildren(); q.blur();
  });
  document.getElementById("ana-clear").addEventListener("click", clear);
  q.addEventListener("focus", () => { if (q.value.trim()) htmx.trigger(q, "search"); });
  q.addEventListener("keydown", e => {
    if (e.key === "Enter") results.querySelector(".ana-hit")?.click();
    if (e.key === "Escape") { q.value = ""; results.replaceChildren(); }
  });

  // --- boucle ---
  const ease = x => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
  function frame(now) {
    const dpr = Math.min(devicePixelRatio || 1, 2), w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; dirty = true; }
    if (anim) {
      const k = ease(Math.min(1, (now - anim.t0) / 900)), { from, to } = anim;
      cam.az = from.az + anim.daz * k; cam.el = from.el + (to.el - from.el) * k;
      cam.d = from.d * Math.pow(to.d / from.d, k); cam.t = from.t.map((x, i) => x + (to.t[i] - x) * k);
      if (k === 1) anim = null;
      dirty = true;
    }
    if (dirty && meshes.length) { draw(cam, w, h, false); dirty = false; }
    requestAnimationFrame(frame);
  }

  // --- chargement du glb (positions int16, normales int8, couleurs uint8, indices uint16) ---
  async function load(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(res.status);
    const total = +res.headers.get("content-length") || 0, reader = res.body.getReader(), parts = [];
    let got = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value); got += value.length;
      if (total) status.textContent = `Chargement du modèle… ${Math.round(got / total * 100)} %`;
    }
    const buf = new Uint8Array(got); let o = 0;
    for (const p of parts) { buf.set(p, o); o += p.length; }
    const dv = new DataView(buf.buffer), jl = dv.getUint32(12, true);
    const g = JSON.parse(new TextDecoder().decode(buf.subarray(20, 20 + jl))), bin = buf.subarray(28 + jl);
    const vb = gl.createBuffer(), ib = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, bin, gl.STATIC_DRAW);
    const attr = (loc, acc, size, type, normalized) => {
      const a = g.accessors[acc], v = g.bufferViews[a.bufferView];
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, type, normalized, v.byteStride || 0, v.byteOffset + (a.byteOffset || 0));
    };
    for (const n of g.nodes) {
      if (n.mesh == null) continue;
      const pr = g.meshes[n.mesh].primitives[0], A = pr.attributes, pa = g.accessors[A.POSITION], ia = g.accessors[pr.indices];
      const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, vb);
      attr(0, A.POSITION, 3, gl.SHORT, false); attr(1, A.NORMAL, 3, gl.BYTE, true); attr(2, A.COLOR_0, 4, gl.UNSIGNED_BYTE, true);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
      const m = { key: n.extras.name, layer: n.extras.layer === "skeleton" ? "os" : "muscle", kind: { bone: 1, cartilage: 2, tooth: 3, eye: 3 }[n.extras.tissue] ?? 0, vao, count: ia.count, io: g.bufferViews[ia.bufferView].byteOffset + (ia.byteOffset || 0),
                  lo: pa.min.map(x => x * 1e-4), hi: pa.max.map(x => x * 1e-4) };
      meshes.push(m); byKey.set(m.key, m);
    }
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, bin, gl.STATIC_DRAW);
  }

  load(root.dataset.model).then(() => {
    status.remove(); Object.assign(cam, home()); dirty = true; setMode(mode);
  }).catch(() => fail("Impossible de charger le modèle. Recharge la page."));
  requestAnimationFrame(frame);
})();
