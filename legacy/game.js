'use strict';
/* CHECKMATE prototype — hot-seat, offline.
   Rules not yet designed are isolated and marked ASSUMPTION so they are easy to change. */
let N = 10, STACK = 3;                // board size / stack size, set from the menu
const COMMANDS_PER_TURN = 1;          // ASSUMPTION: turn structure undecided, 1 command per turn
const GLYPH = {K:'♚',Q:'♛',R:'♜',B:'♝',N:'♞',P:'♟'};
const NAME = {K:'King',Q:'Queen',R:'Rook',B:'Bishop',N:'Knight',P:'Pawn'};
const SIDE = ['White','Black'];
// Combat values in pawn units (Bishop = 4 pawns). A group's power = pieces x value. ASSUMPTION: Knight 3, King 3.
const PW = {P: 1, N: 3, B: 4, R: 5, Q: 9, K: 3};
const $ = s => document.querySelector(s);
const key = (r, c) => r * N + c;

let board, turn, cmds, sel, pick, moves, over, cs = 56, SIG = [], pendingPromo = null;
const sigOf = b => b.map(q => q ? q.t + q.o + q.n : '.').join('');

function setup() {
  board = Array(N * N).fill(null);
  const back = ['R','B','N','Q','K','N','B','R'];
  const cnt = {R:STACK,B:STACK,N:STACK,Q:1,K:1,P:STACK}, off = (N - 8) >> 1;  // ASSUMPTION: deployment preset
  for (const o of [0, 1]) {
    const br = o ? 0 : N - 1, pr = o ? 1 : N - 2;
    back.forEach((t, i) => board[key(br, i + off)] = {t, o, n: cnt[t]});
    for (let c = 0; c < N; c++) board[key(pr, c)] = {t:'P', o, n: cnt.P};
  }
  turn = 0; cmds = 0; sel = null; pick = 1; moves = []; over = null; SIG = []; pendingPromo = null;
  render();
}

/* Pseudo-legal destinations for m pieces moving from (r,c). atk=true: squares attacked (for check). */
function targets(b, r, c, m, atk) {
  const p = b[key(r, c)], out = [];
  const add = (rr, cc) => {
    if (rr < 0 || cc < 0 || rr >= N || cc >= N) return false;
    const q = b[key(rr, cc)];
    if (!q) { out.push([rr, cc]); return true; }
    if (q.o === p.o) {                         // friendly: only same-type non-royal stacks merge
      if (!atk && q.t === p.t && p.t !== 'K' && p.t !== 'Q') out.push([rr, cc]);
      return false;
    }
    if (q.t === 'K' || PW[p.t] * m >= PW[q.t]) out.push([rr, cc]);   // attack: power must reach at least one defender
    return false;
  };
  const slide = dirs => dirs.forEach(([dr, dc]) => { let rr = r + dr, cc = c + dc; while (add(rr, cc)) { rr += dr; cc += dc; } });
  const ortho = [[1,0],[-1,0],[0,1],[0,-1]], diag = [[1,1],[1,-1],[-1,1],[-1,-1]];
  switch (p.t) {
    case 'R': slide(ortho); break;
    case 'B': slide(diag); break;
    case 'Q': slide(ortho.concat(diag)); break;
    case 'K': ortho.concat(diag).forEach(([dr, dc]) => add(r + dr, c + dc)); break;
    case 'N': [[1,2],[2,1],[-1,2],[-2,1],[1,-2],[2,-1],[-1,-2],[-2,-1]].forEach(([dr, dc]) => add(r + dr, c + dc)); break;
    case 'P': {
      const d = p.o ? 1 : -1, st = p.o ? 1 : N - 2, f = r + d;   // promotion is handled after the move lands (see play())
      if (f < 0 || f >= N) break;
      for (const dc of [-1, 1]) {
        const q = b[key(f, c + dc)];
        if (c + dc >= 0 && c + dc < N && q && q.o !== p.o && (q.t === 'K' || PW[p.t] * m >= PW[q.t])) out.push([f, c + dc]);
      }
      if (!atk && !b[key(f, c)]) {
        out.push([f, c]);
        if (r === st && !b[key(f + d, c)]) out.push([f + d, c]);
      }
    }
  }
  return out;
}

function apply(b, r, c, tr, tc, m) {
  const x = b.map(q => q && {...q}), p = x[key(r, c)], tk = key(tr, tc);
  let d = x[tk];
  if (d && d.o !== p.o) {                          // attack: kill defenders worth up to the group's power
    const k = d.t === 'K' ? 1 : Math.min(d.n, Math.floor(PW[p.t] * m / PW[d.t]));
    if (k < d.n) { d.n -= k; return x; }           // survivors remain, attackers hold position
    x[tk] = d = null;                              // square cleared: attackers move in
  }
  p.n -= m;
  const moved = {t: p.t, o: p.o, n: m};
  if (p.n === 0) x[key(r, c)] = null;
  x[tk] = d && d.o === p.o ? {...d, n: d.n + m} : moved;
  return x;
}

function kingPos(b, o) { const i = b.findIndex(q => q && q.t === 'K' && q.o === o); return i < 0 ? null : [Math.floor(i / N), i % N]; }

/* Is square (r,c) attacked by the enemy of o? Ray/knight/pawn/king lookups, no move generation. */
function attacked(b, r, c, o) {
  const e = 1 - o, de = e ? 1 : -1;
  const at = (rr, cc, ts) => { if (rr < 0 || cc < 0 || rr >= N || cc >= N) return false; const q = b[rr * N + cc]; return !!q && q.o === e && ts.indexOf(q.t) >= 0; };
  if (at(r - de, c - 1, 'P') || at(r - de, c + 1, 'P')) return true;
  for (const [dr, dc] of [[1,2],[2,1],[-1,2],[-2,1],[1,-2],[2,-1],[-1,-2],[-2,-1]]) if (at(r + dr, c + dc, 'N')) return true;
  const D = [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
  for (let k = 0; k < 8; k++) {
    const dr = D[k][0], dc = D[k][1], ts = k < 4 ? 'RQ' : 'BQ';
    if (at(r + dr, c + dc, 'K')) return true;
    let rr = r + dr, cc = c + dc;
    while (rr >= 0 && cc >= 0 && rr < N && cc < N) {
      const q = b[rr * N + cc];
      if (q) { if (q.o === e && ts.indexOf(q.t) >= 0) return true; break; }
      rr += dr; cc += dc;
    }
  }
  return false;
}

function inCheck(b, o) { const k = kingPos(b, o); return !k || attacked(b, k[0], k[1], o); }

const legal = (b, r, c, m) => targets(b, r, c, m).filter(([tr, tc]) => !inCheck(apply(b, r, c, tr, tc, m), b[key(r, c)].o));

function hasMove(b, o) {
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
    const q = b[key(r, c)];
    if (q && q.o === o) for (let m = 1; m <= q.n; m++) if (legal(b, r, c, m).length) return true;
  }
  return false;
}

function play(tr, tc) {
  const [r, c] = sel;
  const mp = board[key(r, c)];
  board = apply(board, r, c, tr, tc, pick);
  sel = null; moves = []; pick = 1;
  const landed = board[key(tr, tc)], promoRow = mp.o === 0 ? 0 : N - 1;
  if (mp.t === 'P' && landed && landed.o === mp.o && landed.t === 'P' && tr === promoRow) {
    pendingPromo = {r: tr, c: tc, o: mp.o};
    if (typeof isCpu === 'function' && isCpu(mp.o)) return choosePromotion('Q');  // AI always takes the Queen
    return render();                                    // human: pause for the promotion picker
  }
  finishTurn();
}
function choosePromotion(type) {
  const p = board[key(pendingPromo.r, pendingPromo.c)];
  p.t = type;
  pendingPromo = null;
  finishTurn();
}
function finishTurn() {
  if (++cmds >= COMMANDS_PER_TURN) { turn = 1 - turn; cmds = 0; }
  if (cmds === 0) {
    const chk = inCheck(board, turn), any = hasMove(board, turn);
    if (chk && !any) over = SIDE[1 - turn] + ' wins by checkmate';
    else if (!any) over = 'Draw by stalemate';
  }
  SIG.push(sigOf(board) + turn);
  if (SIG.length > 40) SIG.shift();
  render();
}

function choose(r, c) {
  const q = board[key(r, c)];
  sel = [r, c];
  pick = Math.min(pick, q.n);
  moves = legal(board, r, c, pick);
}

function click(r, c) {
  if (over || (typeof isCpu === 'function' && isCpu(turn))) return;
  if (sel && moves.some(([a, z]) => a === r && z === c)) return play(r, c);
  const q = board[key(r, c)];
  if (q && q.o === turn) { pick = 1; choose(r, c); } else { sel = null; moves = []; }
  render();
}

const PFULL = {P: 'pawn', R: 'rook', N: 'knight', B: 'bishop', Q: 'queen', K: 'king'};
const PVB = {   // square viewBox centered on each piece's true ink bbox (parsed directly from the path
                // data, verified pixel-symmetric). Symbols are <g>, not <symbol> — see checkmate.md: a
                // <symbol>'s own viewBox created a second, conflicting viewport that skewed centering.
  white_pawn: '5.34 5.41 70.22 70.22', white_rook: '5.24 6.24 71.42 71.42', white_knight: '3.20 5.70 72.61 72.61',
  white_bishop: '-0.98 -2.40 82.86 82.86', white_queen: '-1.37 -1.95 81.81 81.81', white_king: '2.32 -0.11 78.31 78.31',
  black_pawn: '6.53 -1.53 68.01 68.01', black_rook: '5.24 6.24 71.42 71.42', black_knight: '5.41 -3.09 70.22 70.22',
  black_bishop: '1.93 -4.57 77.10 77.10', black_queen: '-1.37 -8.95 81.81 81.81', black_king: '5.20 -3.87 72.61 72.61'
};
const svg = (t, o, c, i = 0) => { const id = (o ? 'black_' : 'white_') + PFULL[t]; return `<svg class="${c}" style="--i:${i}" viewBox="${PVB[id]}"><use href="#${id}"/></svg>`; };

const part = q => q.o !== turn && q.t !== 'K' && sel && PW[board[key(sel[0], sel[1])].t] * pick < PW[q.t] * q.n;

function render() {
  const el = $('#board');
  el.style.setProperty('--n', N);
  document.documentElement.style.setProperty('--cs', cs + 'px');
  const ck = !over && inCheck(board, turn) ? kingPos(board, turn) : null;
  let html = '';
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
    const q = board[key(r, c)], s = sel && sel[0] === r && sel[1] === c;
    const mv = moves.some(([a, z]) => a === r && z === c);
    const cls = ['sq', (r + c) % 2 ? 'd' : 'l', s ? 'sel' : '', mv ? (q ? (part(q) ? 'cap part' : 'cap') : 'mv') : '', ck && ck[0] === r && ck[1] === c ? 'chk' : ''].join(' ');
    html += `<div class="${cls}" data-r="${r}" data-c="${c}">`
      + (c === 0 ? `<span class="co">${N - r}</span>` : '')
      + (q ? `<span class="g ${q.o ? 'b' : 'w'}">${s && q.n > 1 ? Array.from({length: Math.min(q.n, 4) - 1}, (_, i) => svg(q.t, q.o, 'gh', i + 1)).join('') : ''}${svg(q.t, q.o, 'pc')}</span>` : '')
      + (q && s ? `<span class="q">×${q.n}</span>` : '')      // quantity stays hidden until selected
      + `</div>`;
  }
  el.innerHTML = html;

  const st = $('#status');
  st.className = over ? 'end' : ck ? 'check' : '';
  st.textContent = over ? over : (ck ? `${SIDE[turn]} is in check` : `${SIDE[turn]} to move`);

  for (const o of [0, 1]) {
    const cnt = {}; let tot = 0;
    board.forEach(q => { if (q && q.o === o) { cnt[q.t] = (cnt[q.t] || 0) + q.n; tot += q.n; } });
    const d = $('#army' + o);
    d.className = 'army' + (turn === o && !over ? ' active' : '');
    d.textContent = `${SIDE[o]} army ${tot}: ` + 'KQRBNP'.split('').filter(t => cnt[t]).map(t => `${NAME[t]} ×${cnt[t]}`).join(', ');
  }

  const pn = $('#panel');
  if (sel) {
    const q = board[key(sel[0], sel[1])];
    let h = `<span>${NAME[q.t]} ×${q.n} — power ${PW[q.t] * pick}, move</span>`;
    for (let i = 1; i <= q.n; i++) h += `<button data-k="${i}" class="${i === pick ? 'on' : ''}">${i}</button>`;
    pn.innerHTML = h; pn.hidden = false;
  } else pn.hidden = true;

  const pm = $('#promo');
  if (pendingPromo) {
    const o = pendingPromo.o;
    pm.innerHTML = `<span>Promote to</span>` + ['Q', 'R', 'B', 'N'].map(t =>
      `<button data-promo="${t}">${svg(t, o, 'pc')}<b>${NAME[t]}</b></button>`).join('');
    pm.hidden = false;
  } else pm.hidden = true;
}

$('#board').addEventListener('click', e => {
  const s = e.target.closest('.sq'); if (s) click(+s.dataset.r, +s.dataset.c);
});
$('#panel').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || !sel) return;
  pick = +b.dataset.k; choose(sel[0], sel[1]); render();
});
$('#promo').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || !pendingPromo) return;
  choosePromotion(b.dataset.promo);
});
const zoom = d => { cs = Math.max(24, Math.min(110, cs + d)); render(); };
$('#zin').onclick = () => zoom(8);
$('#zout').onclick = () => zoom(-8);
$('#reset').onclick = setup;
$('#boardwrap').addEventListener('wheel', e => { if (e.ctrlKey) { e.preventDefault(); zoom(e.deltaY < 0 ? 4 : -4); } }, {passive: false});
document.addEventListener('keydown', e => { if (e.key === 'Escape') { sel = null; moves = []; render(); } });
setup();
