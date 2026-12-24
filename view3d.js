'use strict';
/* Optional 3D view. Reads game state from game.js; never changes rules. */
let mode3d = false, R, S, cam, ctl, LT, ray, sqG, pcG, mkG, built = 0, looping = false;
let sqM = {}, groups = {}, tweens = [];
const px = c => c - (N - 1) / 2, pz = r => r - (N - 1) / 2;
const MAT = [0xf1e8d4, 0x2a2320].map((color, i) => new THREE.MeshStandardMaterial({color, roughness: i ? .3 : .35, metalness: i ? .15 : .05}));
const GEO = {};
const BASE = [[0,0],[.36,0],[.38,.05],[.34,.1],[.28,.14]];
const PROF = {
  P: [[.16,.2],[.12,.4],[.2,.44],[.22,.52],[.18,.62],[.08,.68],[0,.7]],
  R: [[.22,.2],[.19,.55],[.28,.6],[.28,.88],[.22,.88],[.22,.8],[0,.8]],
  B: [[.16,.22],[.1,.4],[.2,.5],[.2,.7],[.12,.9],[.05,.98],[.06,1.02],[0,1.05]],
  Q: [[.2,.2],[.12,.5],[.2,.7],[.3,.98],[.22,1.02],[.14,1.06],[0,1.08]],
  K: [[.2,.2],[.13,.5],[.22,.75],[.26,.95],[.16,1],[.1,1.05],[0,1.05]],
  N: [[0,.14]]
};
const HORSE = [[-.2,.12],[-.2,.35],[-.1,.55],[-.22,.62],[-.2,.8],[-.08,.9],[0,1],[.06,.88],[.32,.66],[.34,.58],[.22,.52],[.1,.48],[.2,.3],[.24,.12]];
const lathe = (k, pts) => GEO[k] || (GEO[k] = new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), 32));
function horse() {
  if (GEO.h) return GEO.h;
  const s = new THREE.Shape(); HORSE.forEach(([x, y], i) => i ? s.lineTo(x, y) : s.moveTo(x, y));
  const g = new THREE.ExtrudeGeometry(s, {depth: .22, bevelEnabled: true, bevelSize: .03, bevelThickness: .03, bevelSegments: 2});
  g.translate(0, 0, -.11); return GEO.h = g;
}
function make(t, o) {
  const g = new THREE.Group();
  const add = (geom, x = 0, y = 0, z = 0) => { const k = new THREE.Mesh(geom, MAT[o]); k.position.set(x, y, z); k.castShadow = true; g.add(k); return k; };
  add(lathe(t, BASE.concat(PROF[t])));
  if (t === 'N') add(horse()).rotation.y = o ? -Math.PI / 2 : Math.PI / 2;
  if (t === 'Q') add(new THREE.SphereGeometry(.09, 16, 12), 0, 1.13);
  if (t === 'K') { add(new THREE.BoxGeometry(.08, .3, .08), 0, 1.2); add(new THREE.BoxGeometry(.24, .07, .07), 0, 1.25); }
  g.scale.setScalar(.85); return g;
}

function init() {
  if (R) return;
  const host = $('#board3d');
  R = new THREE.WebGLRenderer({antialias: true});
  R.shadowMap.enabled = true; R.setPixelRatio(Math.min(devicePixelRatio, 2));
  host.appendChild(R.domElement);
  S = new THREE.Scene(); S.background = new THREE.Color(0x1d1a17);
  cam = new THREE.PerspectiveCamera(40, 1, .1, 300);
  ctl = new THREE.OrbitControls(cam, R.domElement);
  ctl.maxPolarAngle = 1.35; ctl.enableDamping = true;
  S.add(new THREE.HemisphereLight(0xfff2dd, 0x3a2c20, .75));
  LT = new THREE.DirectionalLight(0xffffff, .9); LT.castShadow = true; LT.shadow.mapSize.set(2048, 2048); S.add(LT);
  sqG = new THREE.Group(); pcG = new THREE.Group(); mkG = new THREE.Group(); S.add(sqG, pcG, mkG);
  ray = new THREE.Raycaster();
  let d0;
  R.domElement.addEventListener('pointerdown', e => d0 = [e.clientX, e.clientY]);
  R.domElement.addEventListener('pointerup', e => {
    if (!d0 || Math.hypot(e.clientX - d0[0], e.clientY - d0[1]) > 6) return;
    const b = R.domElement.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2((e.clientX - b.left) / b.width * 2 - 1, -(e.clientY - b.top) / b.height * 2 + 1), cam);
    for (const h of ray.intersectObjects([mkG, pcG, sqG], true)) {
      let o = h.object; while (o && o.userData.r === undefined) o = o.parent;
      if (o) return click(o.userData.r, o.userData.c);
    }
  });
  new ResizeObserver(resize3d).observe(host);
}
function resize3d() {
  const h = $('#board3d'), w = h.clientWidth, ht = h.clientHeight;
  if (!R || !w || !ht) return;
  R.setSize(w, ht); cam.aspect = w / ht; cam.updateProjectionMatrix();
}
function buildBoard() {
  built = N; sqG.clear(); sqM = {};
  const fr = new THREE.Mesh(new THREE.BoxGeometry(N + .8, .3, N + .8), new THREE.MeshStandardMaterial({color: 0x3b2e22, roughness: .6}));
  fr.position.y = -.25; fr.receiveShadow = true; sqG.add(fr);
  const bg = new THREE.BoxGeometry(1, .2, 1);
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
    const m = new THREE.Mesh(bg, new THREE.MeshStandardMaterial({roughness: .6}));
    m.position.set(px(c), -.1, pz(r)); m.receiveShadow = true; m.userData = {r, c};
    sqG.add(m); sqM[key(r, c)] = m;
  }
  LT.position.set(N * .6, N * 1.4, N * .8);
  Object.assign(LT.shadow.camera, {left: -N, right: N, top: N, bottom: -N, far: N * 4}); LT.shadow.camera.updateProjectionMatrix();
  cam.position.set(0, N * .85, N * .8); ctl.target.set(0, 0, 0); ctl.update();
}
function sync3d() {
  if (!R) return;
  if (built !== N) buildBoard();
  const ck = !over && inCheck(board, turn) ? kingPos(board, turn) : null;
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) sqM[key(r, c)].material.color.setHex((r + c) % 2 ? 0xa97c50 : 0xecd9b8);
  if (ck) sqM[key(ck[0], ck[1])].material.color.setHex(0xe5533c);
  if (sel) sqM[key(sel[0], sel[1])].material.color.setHex(0xd8b85a);
  pcG.clear(); mkG.clear(); groups = {};
  board.forEach((q, i) => {
    if (!q) return;
    const r = Math.floor(i / N), c = i % N, s = sel && sel[0] === r && sel[1] === c;
    const g = new THREE.Group(); g.position.set(px(c), 0, pz(r)); g.userData = {r, c};
    const p = make(q.t, q.o); if (s) p.position.y = .15; g.add(p);
    if (s && q.n > 1) for (let k = 1; k < Math.min(q.n, 4); k++) { const gh = make(q.t, q.o); gh.position.set(-.3 * k, 0, -.12 * k); g.add(gh); }
    pcG.add(g); groups[i] = g;
  });
  moves.forEach(([r, c]) => {
    const cap = board[key(r, c)];
    const m = new THREE.Mesh(cap ? new THREE.RingGeometry(.34, .44, 32) : new THREE.CircleGeometry(.16, 24),
      new THREE.MeshBasicMaterial({color: cap ? 0xb3392b : 0x2c7a4b, transparent: true, opacity: .85}));
    m.rotation.x = -Math.PI / 2; m.position.set(px(c), .03, pz(r)); m.userData = {r, c}; mkG.add(m);
  });
}
function anim3d(f, t) {
  const g = groups[key(t[0], t[1])]; if (!g || !anim) return;
  const a = new THREE.Vector3(px(f[1]), 0, pz(f[0]));
  tweens.push({g, a, b: g.position.clone(), t0: performance.now(), d: 320}); g.position.copy(a);
}
function hop3d(f) {                                   // partial attack: attackers stay and hop in place
  const g = groups[key(f[0], f[1])]; if (!g || !anim) return;
  tweens.push({g, a: g.position.clone(), b: g.position.clone(), t0: performance.now(), d: 320});
}
function loop() {
  if (!mode3d) { looping = false; return; }
  requestAnimationFrame(loop);
  const now = performance.now();
  tweens = tweens.filter(w => {
    const k = Math.min(1, (now - w.t0) / w.d), e = k * k * (3 - 2 * k);
    w.g.position.lerpVectors(w.a, w.b, e); w.g.position.y = Math.sin(k * Math.PI) * .6;
    return k < 1;
  });
  ctl.update(); R.render(S, cam);
}

const _render = render;
render = function () { _render(); if (mode3d) sync3d(); };
const _play3 = play;
play = function (tr, tc) {
  const f = sel && [...sel], mv = turn;
  _play3(tr, tc);
  const q = board[key(tr, tc)];
  if (mode3d && f) { if (q && q.o === mv) anim3d(f, [tr, tc]); else hop3d(f); }
};
$('#v3d').onclick = e => {
  try { init(); } catch (err) { alert('3D view needs WebGL, which is not available here.'); return; }
  mode3d = !mode3d;
  document.body.classList.toggle('m3d', mode3d);
  e.target.textContent = mode3d ? '2D view' : '3D view';
  if (mode3d) { resize3d(); sync3d(); if (!looping) { looping = true; loop(); } }
};
