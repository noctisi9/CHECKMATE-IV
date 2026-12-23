'use strict';
/* Intro, mode select, campaign (stage+war ladder), war setup (army builder),
   sound, animation, navigation and match flow. */
let snd = true, anim = true, ac;
const CTLN = ['Human', 'Beginner', 'Easy', 'Medium', 'Hard', 'Expert', 'Grandmaster I', 'Grandmaster II', 'Grandmaster III', 'King'];
const BOARDS = [8, 10, 12, 14];
// ASSUMPTION: war scenarios are presets of army size + composition (pawns = the rest). Tune freely.
const WARS = [
  {name: 'WWI', sub: 'Trench war', size: 100, c: {R: 12, B: 4, N: 4}},
  {name: 'WWII', sub: 'Blitzkrieg', size: 100, c: {R: 25, B: 20, N: 15}},
  {name: 'WWIII', sub: 'Total war', size: 200, c: {R: 50, B: 60, N: 30}},
  {name: 'Ancient', sub: 'Phalanx', size: 60, c: {R: 4, B: 2, N: 12}},
  {name: 'Skirmish', sub: '24 units', size: 24, c: {R: 2, B: 2, N: 2}},
  {name: 'Classic', sub: '16 units', size: 16, c: {R: 2, B: 2, N: 2}}
];
// The Challenger campaign ladder: 9 difficulty stages x 5 war scenarios each = 45 battles,
// unlocked strictly in order (ASSUMPTION: "defeat one to open the next" — ties for which exact
// condition unlocks a stage were resolved as "clear all 5 wars of the previous stage").
const CAMPAIGN_WARS = ['Classic', 'Skirmish', 'Ancient', 'WWII', 'WWI'];
const STAGE_ART = ['white_pawn', 'white_knight', 'white_bishop', 'white_rook', 'white_queen', 'black_queen', 'black_queen', 'black_queen', 'black_king'];
const WAR_ART = {Classic: ['white_pawn', 'black_pawn'], Skirmish: ['white_knight', 'black_knight'], Ancient: ['white_bishop'], WWII: ['white_rook'], WWI: ['white_pawn', 'white_pawn']};
const rec = s => { const want = Math.max(8, Math.round(2 + Math.sqrt(s) * 1.25)); return BOARDS.find(b => b >= want) || BOARDS[BOARDS.length - 1]; };
const fit = (c, size) => { let used = 0; const o = {}; for (const k of 'RBN') { o[k] = Math.max(0, Math.min(c[k], size - 2 - used)); used += o[k]; } o.P = size - 2 - used; return o; };
const rndComp = s => { const f = (a, b) => Math.round((s - 2) * (a + Math.random() * b)); return fit({R: f(.05, .25), B: f(.03, .2), N: f(.05, .2)}, s); };
const SET = {size: 100, board: rec(100), war: 0, mode: 'hc', campaign: false, stageIdx: 0, warIdx: 0, humanSide: 0, comp: [fit(WARS[0].c, 100), fit(WARS[0].c, 100)], ctl: [0, 3]};

/* ---- persistence: campaign progress + dev bypass + the boss's cross-match memory ---- */
const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
};
let PROGRESS = LS.get('cm_progress', 0);          // furthest unlocked campaign node (stage*5 + war)
const nodeIdx = (stage, war) => stage * 5 + war;
const nodeOpen = (stage, war) => nodeIdx(stage, war) <= PROGRESS;

/* Human-move pattern memory — persists in localStorage across matches AND sessions, forever
   (this is deliberate: the King boss is meant to get harder to beat the more you've played it). */
let HISTRAW = LS.get('cm_hist', {});              // {N: {sq:[[k,v]],vec:[[k,v]],piece:[[k,v]]}}
function histFor(n) { if (!HISTRAW[n]) HISTRAW[n] = {sq: [], vec: [], piece: []}; return HISTRAW[n]; }
function recordHuman(r, c, tr, tc, t) {
  const h = histFor(N), sq = new Map(h.sq), vec = new Map(h.vec), piece = new Map(h.piece);
  const k = tr * N + tc; sq.set(k, (sq.get(k) || 0) + 1);
  const vk = t + '|' + Math.sign(tr - r) + '|' + Math.sign(tc - c); vec.set(vk, (vec.get(vk) || 0) + 1);
  piece.set(t, (piece.get(t) || 0) + 1);
  h.sq = [...sq]; h.vec = [...vec]; h.piece = [...piece];
  LS.set('cm_hist', HISTRAW);
}
function topVec(t) {
  const h = histFor(N); let best = null, bn = 0;
  for (const [k, n] of h.vec) if (k.split('|')[0] === t && n > bn) { bn = n; best = k; }
  if (!best) return null;
  const [, dr, dc] = best.split('|').map(Number); return [dr, dc];
}
function hotType() {
  const h = histFor(N); let best = null, bn = 0;
  for (const [t, n] of h.piece) if (n > bn) { bn = n; best = t; }
  return best;
}
function predictedSquares() {
  const h = histFor(N); if (!h.sq.length) return null;
  const freq = [...h.sq].sort((a, b) => b[1] - a[1]).slice(0, 8).map(e => [e[0], 1]);
  const proj = [];
  for (let i = 0; i < board.length; i++) {
    const p = board[i]; if (!p || p.o !== 0) continue;
    const v = topVec(p.t); if (!v) continue;
    const r = (i / N | 0) + v[0], c = (i % N) + v[1];
    if (r >= 0 && c >= 0 && r < N && c < N) proj.push([r * N + c, 2]);
  }
  return freq.concat(proj);
}

function tone(f, d = .12, type = 'sine', v = .15, t0 = 0) {
  if (!snd) return;
  ac = ac || new (window.AudioContext || window.webkitAudioContext)();
  const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + t0;
  o.type = type; o.frequency.value = f;
  g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.001, t + d);
  o.connect(g).connect(ac.destination); o.start(t); o.stop(t + d);
}

/* ---- navigation: a simple back-stack so every screen can have a working Back button ---- */
let NAV = ['intro'];
function show(id) {
  if (id !== 'game') aiStop();
  document.querySelectorAll('.screen').forEach(e => e.classList.toggle('on', e.id === id));
  $('#game').classList.toggle('on', id === 'game');
  document.body.classList.toggle('rail', id !== 'intro');
  $('#navback').style.display = id === 'intro' ? 'none' : 'flex';
  $('#banner').hidden = true;
}
function goTo(id) { NAV.push(id); show(id); }
function goBack() { if (NAV.length > 1) { NAV.pop(); show(NAV[NAV.length - 1]); } }
function toSetup() { NAV = SET.campaign ? ['intro', 'mode', 'stages', 'wars', 'menu'] : ['intro', 'mode', 'menu']; draw(); show('menu'); }
$('#navback').onclick = goBack;

/* ---- Deployment (ASSUMPTION): back row = K, Q and Rook/Bishop/Knight stacks; front row = pawns. ---- */
function deploy(o, cp) {
  const k = Math.max(1, Math.floor((N - 2) / 3)), back = o ? 0 : N - 1, front = o ? 1 : N - 2;
  const split = (tot, parts) => Array.from({length: parts}, (_, i) => Math.floor(tot / parts) + (i < tot % parts ? 1 : 0));
  const sz = {}; for (const t of 'RBN') sz[t] = cp[t] ? split(cp[t], Math.min(cp[t], k)) : [];
  const seq = [];
  for (let i = 0; i < k; i++) for (const t of 'RBN') if (i < sz[t].length) seq.push({t, n: sz[t][i]});
  seq.splice(seq.length >> 1, 0, {t: 'Q', n: 1}, {t: 'K', n: 1});
  const off = (N - seq.length) >> 1;
  seq.forEach((s, i) => board[key(back, off + i)] = {t: s.t, o, n: s.n});
  const ps = cp.P ? split(cp.P, Math.min(cp.P, N)) : [], po = (N - ps.length) >> 1;
  ps.forEach((n, i) => board[key(front, po + i)] = {t: 'P', o, n});
}
setup = function () {
  cs = Math.max(20, Math.min(72, Math.floor(Math.min(680, window.innerWidth - 24) / N)));
  board = Array(N * N).fill(null);
  deploy(0, SET.comp[0]); deploy(1, SET.comp[1]);
  turn = 0; cmds = 0; sel = null; pick = 1; moves = []; over = null; SIG = []; pendingPromo = null;
  render();
};
function reallyStart() {
  aiStop(); CTL[0] = SET.ctl[0]; CTL[1] = SET.ctl[1];
  N = SET.board; goTo('game'); setup();
}
function beginBattle() {
  const cpuIdx = SET.humanSide === 0 ? 1 : 0;
  if (SET.mode === 'hc' && SET.ctl[cpuIdx] === 9) $('#bossgate').hidden = false; else reallyStart();
}

/* ---- mode select ---- */
$('#mode').addEventListener('click', e => {
  const b = e.target.closest('.modecard'); if (!b) return;
  tone(500, .05);
  SET.mode = b.dataset.mode; SET.campaign = false;
  if (SET.mode === 'hc') { drawStages(); goTo('stages'); }
  else { SET.ctl = {cc: [4, 4], hh: [0, 0]}[SET.mode]; draw(); goTo('menu'); }
});

/* ---- Challenger: difficulty ladder ---- */
function drawStages() {
  const boxes = STAGE_ART.map((art, i) => {
    const open = nodeOpen(i, 0), lvl = i + 1, cleared = nodeIdx(i, 4) < PROGRESS;
    return `<button class="campbox ${art.includes('king') ? 'king' : ''} ${open ? '' : 'locked'} ${cleared ? 'cleared' : ''}" ${open ? `data-stage="${i}"` : ''}>
      <span class="cb-art"><svg viewBox="0 0 90 90"><use href="#${art}"/></svg></span>
      <b>${CTLN[lvl]}</b>
      ${open ? `<span class="dots">${'●'.repeat(lvl)}${'○'.repeat(9 - lvl)}</span>` : '<span class="lock">🔒</span>'}
    </button>`;
  }).join('');
  $('#stages-inner').innerHTML = `<h2 class="logo sm">Choose your difficulty</h2>
  <p>Clear every war in a stage to unlock the next.</p>
  <div class="campgrid stagegrid">${boxes}</div>`;
}
$('#stages').addEventListener('click', e => {
  const b = e.target.closest('[data-stage]'); if (!b) return;
  tone(500, .05);
  SET.stageIdx = +b.dataset.stage; SET.humanSide = 0; SET.ctl = [0, SET.stageIdx + 1];
  drawWars(); goTo('wars');
});

/* ---- Challenger: war ladder within the chosen difficulty ---- */
function drawWars() {
  const boxes = CAMPAIGN_WARS.map((name, j) => {
    const open = nodeOpen(SET.stageIdx, j), w = WARS.find(x => x.name === name);
    const art = WAR_ART[name];
    return `<button class="campbox ${open ? '' : 'locked'}" ${open ? `data-war="${j}"` : ''}>
      <span class="cb-art">${art.map(a => `<svg viewBox="0 0 90 90"><use href="#${a}"/></svg>`).join('')}</span>
      <b>${name}</b><span>${w.sub}</span>
      ${open ? '' : '<span class="lock">🔒</span>'}
    </button>`;
  }).join('');
  $('#wars-inner').innerHTML = `<h2 class="logo sm">${CTLN[SET.stageIdx + 1]} — choose your war</h2>
  <div class="campgrid wargrid">${boxes}</div>`;
}
$('#wars').addEventListener('click', e => {
  const b = e.target.closest('[data-war]'); if (!b) return;
  tone(500, .05);
  SET.warIdx = +b.dataset.war;
  const w = WARS.find(x => x.name === CAMPAIGN_WARS[SET.warIdx]);
  SET.war = WARS.indexOf(w); SET.size = w.size; SET.board = rec(w.size);
  SET.comp = [fit(w.c, w.size), fit(w.c, w.size)];
  SET.campaign = true; SET.humanSide = 0; SET.ctl = [0, SET.stageIdx + 1];
  draw(); goTo('menu');
});

/* ---- war setup / army builder ---- */
const pw = c => c.R * PW.R + c.B * PW.B + c.N * PW.N + c.P * PW.P + PW.Q + PW.K;
const isHuman = o => SET.mode === 'hh' || (SET.mode === 'hc' && o === SET.humanSide);
const card = o => {
  const c = SET.comp[o], t = SET.size - 2, human = isHuman(o);
  if (!human && SET.campaign) {   // the campaign's CPU side is fixed — shown, not editable
    return `<div class="card readonly"><h3>${SIDE[o]}</h3>
    <div class="mand">${CTLN[SET.ctl[o]]}</div>
    <div class="mand">King ×1 · Queen ×1</div>
    <div>Rook ×${c.R} · Bishop ×${c.B} · Knight ×${c.N} · Pawn ×${c.P}</div>
    <div>Army power ${pw(c)}</div></div>`;
  }
  const ctlUI = human
    ? `<div class="mand">Human player</div>`
    : `<select data-ctl="${o}">${CTLN.slice(1).map((n, i) => { const lv = i + 1; return `<option value="${lv}" ${SET.ctl[o] === lv ? 'selected' : ''}>${n}</option>`; }).join('')}</select>`;
  return `<div class="card"><h3>${SIDE[o]}</h3>${ctlUI}
  <div class="mand">King ×1 · Queen ×1 (mandatory)</div>
  ${'RBN'.split('').map(k => `<label>${NAME[k]}<input type="range" data-o="${o}" data-k="${k}" min="0" max="${t}" value="${c[k]}"><b id="v${o}${k}">${c[k]}</b></label>`).join('')}
  <div>Pawns (the rest) <b id="v${o}P">${c.P}</b></div>
  <div>Army power <b id="vW${o}">${pw(c)}</b></div>
  <div class="row"><button data-mir="${o}">Mirror</button><button data-rnd="${o}">Random</button></div></div>`;
};
function draw() {
  if (SET.campaign) {
    const w = WARS.find(x => x.name === CAMPAIGN_WARS[SET.warIdx]);
    $('#setup').innerHTML = `<h2 class="logo sm">${CTLN[SET.stageIdx + 1]} — ${w.name}</h2>
    <p>${w.sub} · ${SET.size} units per army · ${SET.board}×${SET.board} board</p>
    <div class="row"><span>Play as</span><div class="chips">
      <button data-side="0" class="${SET.humanSide === 0 ? 'on' : ''}"><b>White</b></button>
      <button data-side="1" class="${SET.humanSide === 1 ? 'on' : ''}"><b>Black</b></button>
    </div></div>
    <div class="cards">${card(0)}${card(1)}</div>
    <button id="start" class="big">Begin battle</button>`;
    return;
  }
  $('#setup').innerHTML = `<h2 class="logo sm">Prepare for war</h2>
  <div class="chips">${WARS.map((w, i) => `<button data-war2="${i}" class="${i === SET.war ? 'on' : ''}"><b>${w.name}</b><span>${w.sub}</span></button>`).join('')}</div>
  <div class="row"><label>Units per army <input id="size" type="number" min="10" value="${SET.size}"></label></div>
  <div class="row"><span>Board size</span><div class="chips">${BOARDS.map(b => `<button data-board="${b}" class="${SET.board === b ? 'on' : ''}"><b>${b}×${b}</b></button>`).join('')}</div></div>
  <div class="cards">${card(0)}${card(1)}</div>
  <button id="start" class="big">Begin battle</button>`;
}
const SU = $('#setup');
SU.addEventListener('input', e => {
  const t = e.target, o = +t.dataset.o, k = t.dataset.k; if (!k) return;
  const c = SET.comp[o], oth = 'RBN'.replace(k, '').split('').reduce((s, x) => s + c[x], 0);
  c[k] = Math.min(+t.value, SET.size - 2 - oth); t.value = c[k]; c.P = SET.size - 2 - oth - c[k]; SET.war = -1;
  $('#v' + o + k).textContent = c[k]; $('#v' + o + 'P').textContent = c.P; $('#vW' + o).textContent = pw(c);
});
SU.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'size') {
    // no upper limit: a very big safety ceiling only guards against a mistyped number, not real play
    const s = Math.max(10, Math.min(100000, +t.value | 0 || 100)), f = (s - 2) / (SET.size - 2);
    SET.comp = SET.comp.map(c => fit({R: Math.round(c.R * f), B: Math.round(c.B * f), N: Math.round(c.N * f)}, s));
    SET.size = s; SET.board = rec(s); SET.war = -1; draw();
  } else if (t.dataset.ctl !== undefined) SET.ctl[+t.dataset.ctl] = +t.value;
});
SU.addEventListener('click', e => {
  const b = e.target.closest('button'), d = b && b.dataset; if (!b) return;
  tone(500, .05);
  if (d.side !== undefined) {
    SET.humanSide = +d.side;
    SET.ctl = SET.humanSide === 0 ? [0, SET.stageIdx + 1] : [SET.stageIdx + 1, 0];
    draw();
  }
  else if (d.war2 !== undefined) { const w = WARS[+d.war2]; SET.war = +d.war2; SET.size = w.size; SET.board = rec(w.size); SET.comp = [fit(w.c, w.size), fit(w.c, w.size)]; draw(); }
  else if (d.board !== undefined) { SET.board = +d.board; draw(); }
  else if (d.mir !== undefined) { SET.comp[+d.mir] = {...SET.comp[1 - d.mir]}; draw(); }
  else if (d.rnd !== undefined) { SET.comp[+d.rnd] = rndComp(SET.size); draw(); }
  else if (b.id === 'start') beginBattle();
});

/* ---- gameplay feedback: move/capture animation+sound, promotion, campaign unlock, end banner ---- */
const _play = play;
play = function (tr, tc) {
  const [r, c] = sel;
  if (CTL[turn] === 0) recordHuman(r, c, tr, tc, board[key(r, c)].t);
  const a = $(`.sq[data-r="${r}"][data-c="${c}"]`).getBoundingClientRect();
  const t = board[key(tr, tc)], wasCap = t && t.o !== turn;
  const mv = turn;
  _play(tr, tc);
  const b = $(`.sq[data-r="${tr}"][data-c="${tc}"]`), g = b.querySelector('.g'), r2 = b.getBoundingClientRect();
  const held = wasCap && board[key(tr, tc)] && board[key(tr, tc)].o !== mv;
  if (anim && held) { const og = $(`.sq[data-r="${r}"][data-c="${c}"] .g`); if (og) og.animate([{transform: 'none'}, {transform: `translate(${(r2.left - a.left) * .45}px,${(r2.top - a.top) * .45}px) scale(1.2)`}, {transform: 'none'}], {duration: 320}); }
  else if (g && anim) g.animate([{transform: `translate(${a.left - r2.left}px,${a.top - r2.top}px) scale(1.15)`}, {transform: 'none'}], {duration: 260, easing: 'cubic-bezier(.3,.7,.3,1)'});
  if (wasCap) { b.classList.add('hit'); tone(150, .2, 'square', .2); tone(90, .25, 'sawtooth', .15, .05); } else tone(420, .08, 'triangle');
  if (pendingPromo) { tone(550, .15, 'triangle'); return; }
  finishPlay();
};
const _choosePromotion = choosePromotion;
choosePromotion = function (type) { _choosePromotion(type); tone(700, .2, 'triangle'); finishPlay(); };
function finishPlay() {
  if (over) {
    [523, 659, 784, 1047].forEach((f, i) => tone(f, .5, 'triangle', .18, i * .12));
    let unlocked = false;
    if (SET.campaign && /wins by checkmate/.test(over) && over.startsWith(SIDE[SET.humanSide])) {
      const n = nodeIdx(SET.stageIdx, SET.warIdx);
      if (n === PROGRESS) { PROGRESS = n + 1; LS.set('cm_progress', PROGRESS); unlocked = true; }
    }
    $('#banner h2').textContent = /^Draw/.test(over) ? 'Draw' : 'Checkmate';
    $('#banner p').textContent = over + (unlocked ? ' — next battle unlocked!' : '');
    setTimeout(() => $('#banner').hidden = false, 700);
  } else if ($('#status').className === 'check') { tone(660, .15, 'square', .1); tone(880, .25, 'square', .12, .15); }
}
$('#enter').onclick = () => { tone(392, .15, 'triangle'); goTo('mode'); };
$('#bmenu').onclick = toSetup;
$('#again').onclick = $('#reset').onclick = () => { aiStop(); $('#banner').hidden = true; setup(); };
$('#bossgo').onclick = () => { tone(110, .6, 'sawtooth', .2); $('#bossgate').hidden = true; reallyStart(); };
$('#bossback').onclick = () => { $('#bossgate').hidden = true; };
$('#howbtn').onclick = () => $('#how').showModal();
$('#sndbtn').onclick = () => { snd = !snd; $('#sndbtn').classList.toggle('off', !snd); $('#sndbtn use').setAttribute('href', snd ? '#ico-sound' : '#ico-mute'); };
$('#animbtn').onclick = () => { anim = !anim; document.body.classList.toggle('noanim', !anim); $('#animbtn').classList.toggle('off', !anim); $('#animbtn use').setAttribute('href', anim ? '#ico-play' : '#ico-pause'); };
draw();
show('intro');
