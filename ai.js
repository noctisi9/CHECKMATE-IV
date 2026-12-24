'use strict';
/* CPU opponent: alpha-beta search over group moves (one piece or a group), runs in a Web Worker when possible.
   Levels: 1 Beginner (random) · 2 Easy · 3 Medium · 4 Hard · 5 Expert ·
   6/7/8 Grandmaster I/II/III · 9 King (Noctis IV, the boss). */
const CTL = [0, 0];                                   // controller per side: 0 human, 1..9 CPU level
const BOSS_LV = 9;
function isCpu(t) { return CTL[t] > 0; }
const VAL = {P: 100, N: 300, B: 400, R: 500, Q: 900, K: 0}, MATE = 100000;
let KP = [-1, -1], NODES = 0, DEAD = 0, ABORT = false, KILL = [], PRED = null, HOT = null;

function aiEval(b, o) {                               // material + advancement + pressure on the enemy King (+ pattern memory for the boss)
  let s = 0, kO = -1, kE = -1;
  for (let i = 0; i < b.length; i++) { const p = b[i]; if (p && p.t === 'K') { if (p.o === o) kO = i; else kE = i; } }
  const W = N, kr = kO / W | 0, kc = kO % W, er = kE / W | 0, ec = kE % W;
  for (let i = 0; i < b.length; i++) {
    const p = b[i]; if (!p) continue;
    const r = i / W | 0, c = i % W, mine = p.o === o;
    let v = VAL[p.t] * p.n;
    if (p.t === 'P') v += p.n * (p.o ? r : W - 1 - r) * 6;
    else if (p.t !== 'K') {
      const d = mine ? Math.max(Math.abs(r - er), Math.abs(c - ec)) : Math.max(Math.abs(r - kr), Math.abs(c - kc));
      v += p.n * Math.max(0, W - d) * (p.t === 'N' ? 2 : 1.5);
    }
    if (mine && PRED && PRED.has(i)) v += 45 * p.n * PRED.get(i);   // boss: contest squares the human tends to (or is about to) move to
    if (!mine && HOT && p.t === HOT) v *= 1.2;                      // boss: lean harder into threatening the human's go-to piece type
    s += mine ? v : -v;
  }
  return s;
}
function aiGen(b, o) {                                // candidate group moves; a group only attacks what its power can kill
  const out = [];
  for (let i = 0; i < b.length; i++) {
    const p = b[i]; if (!p || p.o !== o) continue;
    const r = i / N | 0, c = i % N;
    for (const [tr, tc] of targets(b, r, c, p.n)) {
      const j = tr * N + tc, d = b[j], cap = d && d.o !== o;
      const ms = cap ? [...new Set([Math.ceil(PW[d.t] / PW[p.t]), Math.ceil(PW[d.t] * d.n / PW[p.t]), p.n])].filter(x => x >= 1 && x <= p.n) : (p.n > 2 ? [1, (p.n + 1) >> 1, p.n] : p.n === 2 ? [1, 2] : [1]);
      for (const m of ms) out.push({i, j, m, s: cap ? 1e5 + VAL[d.t] * d.n * 10 - VAL[p.t] * m / 10 : (p.t === 'P' ? 5 : 0) - (d ? 50 : 0)});
    }
  }
  return out;
}
function aiMake(b, mv) {
  const s = b[mv.i], d = b[mv.j], u = {s, sn: s.n, d, dn: d ? d.n : 0, part: false};
  if (d && d.o !== s.o) {
    const k = d.t === 'K' ? 1 : Math.min(d.n, Math.floor(PW[s.t] * mv.m / PW[d.t]));
    if (k < d.n) { d.n -= k; u.part = true; return u; }   // partial kill: attackers stay
    b[mv.j] = null;
  }
  const dd = b[mv.j];
  s.n -= mv.m;
  if (s.n === 0) b[mv.i] = null;
  if (dd && dd.o === s.o) dd.n += mv.m; else b[mv.j] = {t: s.t, o: s.o, n: mv.m};
  return u;
}
function aiUndo(b, mv, u) { b[mv.i] = u.s; u.s.n = u.sn; b[mv.j] = u.d; if (u.d) u.d.n = u.dn; }
// sigOf comes from game.js (shared global); the worker gets its own copy via aiWorkerSrc below.
const cap = (mv, lim) => { mv.sort((x, y) => y.s - x.s); if (mv.length > lim) mv.length = lim; return mv; };  // bound branching on big armies

function quiesce(b, o, a, be, q) {
  const st = aiEval(b, o);
  if (q >= 4) return st;
  if (st >= be) return be;
  if (st > a) a = st;
  const mv = aiGen(b, o).filter(m => m.s >= 5e4).sort((x, y) => y.s - x.s);
  for (const m of mv) {
    const wk = b[m.i].t === 'K', u = aiMake(b, m); if (wk && !u.part) KP[o] = m.j;
    const bad = attacked(b, KP[o] / N | 0, KP[o] % N, o);
    const sc = bad ? -Infinity : -quiesce(b, 1 - o, -be, -a, q + 1);
    aiUndo(b, m, u); if (wk) KP[o] = m.i;
    if (ABORT) return 0;
    if (sc >= be) return be;
    if (sc > a) a = sc;
  }
  return a;
}
function nega(b, o, d, a, be, ply) {
  if ((++NODES & 1023) === 0 && Date.now() > DEAD) ABORT = true;
  if (ABORT) return 0;
  const inC = attacked(b, KP[o] / N | 0, KP[o] % N, o);
  if (inC && d < 1 && ply < 12) d = 1;                // check extension
  if (d <= 0) return quiesce(b, o, a, be, 0);
  const big = b.length > 160 ? 18 : b.length > 80 ? 28 : 999;   // branching cap: big boards search fewer, deeper
  const mv = cap(aiGen(b, o), big), kl = KILL[ply];
  if (kl) for (let x = 0; x < mv.length; x++) if (mv[x].i === kl.i && mv[x].j === kl.j) { const t = mv.splice(x, 1)[0]; mv.unshift(t); break; }
  let best = -MATE, any = false;
  for (const m of mv) {
    const wk = b[m.i].t === 'K', u = aiMake(b, m); if (wk && !u.part) KP[o] = m.j;
    if (attacked(b, KP[o] / N | 0, KP[o] % N, o)) { aiUndo(b, m, u); if (wk) KP[o] = m.i; continue; }
    any = true;
    const sc = -nega(b, 1 - o, d - 1, -be, -a, ply + 1);
    aiUndo(b, m, u); if (wk) KP[o] = m.i;
    if (ABORT) return 0;
    if (sc > best) best = sc;
    if (sc > a) a = sc;
    if (a >= be) { KILL[ply] = {i: m.i, j: m.j}; break; }
  }
  if (!any) return inC ? -MATE + ply : 0;             // checkmate (sooner is better) or stalemate
  return best;
}
function aiSearch(b, o, lv, pred, sig, hot) {
  // [max depth, ms budget, noise] — tuned for speed: capped branching + killer-move ordering let these reach real depth fast
  const LV = {
    2: [2, 180, 35], 3: [3, 500, 15], 4: [4, 1000, 8], 5: [6, 1800, 5],
    6: [10, 2500, 3], 7: [13, 3200, 2], 8: [16, 4000, 1], 9: [20, 3000, 1]
  };
  PRED = pred && pred.length ? new Map(pred) : null;
  HOT = hot || null;
  const sigSet = new Set(sig || []);
  KP = [-1, -1]; KILL = []; for (let i = 0; i < b.length; i++) if (b[i] && b[i].t === 'K') KP[b[i].o] = i;
  const roots = [];
  for (const m of aiGen(b, o)) {
    const wk = b[m.i].t === 'K', u = aiMake(b, m); if (wk) KP[o] = m.j;
    const bad = attacked(b, KP[o] / N | 0, KP[o] % N, o);
    if (!bad) { m.resultSig = sigOf(b) + (1 - o); m.rep = sigSet.has(m.resultSig); }
    aiUndo(b, m, u); if (wk) KP[o] = m.i;
    if (!bad) roots.push(m);
  }
  if (!roots.length) return null;
  if (lv <= 1) { const r = roots[Math.random() * roots.length | 0]; return {i: r.i, j: r.j, m: r.m}; }
  roots.sort((x, y) => y.s - x.s);
  const [D, T, noise] = LV[lv];
  if (roots.length > 60) roots.length = 60;           // keep the engine responsive on massive armies
  DEAD = Date.now() + T; ABORT = false; NODES = 0;
  let best = roots[0];
  for (let d = 1; d <= D; d++) {
    let bs = -Infinity, bm = null, a = -MATE - 1;
    for (const m of roots) {
      const wk = b[m.i].t === 'K', u = aiMake(b, m); if (wk && !u.part) KP[o] = m.j;
      const sc = -nega(b, 1 - o, d - 1, -MATE - 1, -a, 1) + Math.random() * noise - (m.rep ? 1200 : 0);
      aiUndo(b, m, u); if (wk) KP[o] = m.i;
      if (ABORT) break;
      m.sc = sc; if (sc > bs) { bs = sc; bm = m; } if (sc > a) a = sc;
    }
    if (ABORT || !bm) break;                          // unfinished depth is discarded
    best = bm; roots.sort((x, y) => y.sc - x.sc);
    if (bs > MATE - 200) break;                       // forced mate found
  }
  return {i: best.i, j: best.j, m: best.m};
}

let aiWorker = null, aiToken = 0, aiBusy = false;
const aiWorkerSrc = () => 'var N=10,KP=[-1,-1],NODES=0,DEAD=0,ABORT=false,KILL=[],PRED=null,HOT=null,key=function(r,c){return r*N+c};var VAL=' + JSON.stringify(VAL) + ',MATE=' + MATE + ',PW=' + JSON.stringify(PW) + ';\n'
  + [targets, attacked, aiEval, aiGen, aiMake, aiUndo, sigOf, cap, quiesce, nega, aiSearch].map(f => f.toString()).join('\n')
  + '\nonmessage=function(e){var d=e.data;N=d.N;postMessage(aiSearch(d.b,d.o,d.lv,d.pred,d.sig,d.hot));};';
function aiStop() { aiToken++; aiBusy = false; if (aiWorker) { aiWorker.terminate(); aiWorker = null; } }
const BOSSNAME = 'Noctis IV';
function aiTurn() {
  if (over || !isCpu(turn) || aiBusy || !$('#game').classList.contains('on')) return;
  aiBusy = true;
  const tok = ++aiToken, t = turn, lv = CTL[t], snap = board.map(q => q && {t: q.t, o: q.o, n: q.n});
  const sig = SIG.slice(-24);
  const pred = lv === BOSS_LV && typeof predictedSquares === 'function' ? predictedSquares() : null;
  const hot = lv === BOSS_LV && typeof hotType === 'function' ? hotType() : null;
  $('#status').textContent = `${SIDE[t]} · ${lv === BOSS_LV ? BOSSNAME : 'CPU ' + lv} is calculating…`;
  const finish = m => {
    if (tok !== aiToken) return;
    aiBusy = false; if (!m) return;
    sel = [m.i / N | 0, m.i % N]; pick = m.m; play(m.j / N | 0, m.j % N);
  };
  setTimeout(() => {
    if (tok !== aiToken) return;
    const local = () => finish(aiSearch(snap, t, Math.min(lv, 3), pred, sig, hot));
    try {
      aiWorker = aiWorker || new Worker(URL.createObjectURL(new Blob([aiWorkerSrc()], {type: 'text/javascript'})));
      aiWorker.onmessage = e => finish(e.data);
      aiWorker.onerror = () => { aiWorker = null; local(); };
      aiWorker.postMessage({b: snap, o: t, lv, N, pred, sig, hot});
    } catch (e) { local(); }
  }, 150);
}
const _rd = render;
render = function () { _rd(); setTimeout(aiTurn, 0); };
