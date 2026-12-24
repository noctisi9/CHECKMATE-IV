import 'dart:math';

class Piece {
  final String t;
  final int o, n;
  const Piece(this.t, this.o, this.n);
}

typedef Board = List<Piece?>;
class Move {
  final int i, j, m;
  const Move(this.i, this.j, this.m);
}

const power = {'P': 1, 'N': 3, 'B': 4, 'R': 5, 'Q': 9, 'K': 3};
const names = {'K': 'King', 'Q': 'Queen', 'R': 'Rook', 'B': 'Bishop', 'N': 'Knight', 'P': 'Pawn'};
const _ortho = [(1, 0), (-1, 0), (0, 1), (0, -1)];
const _diag = [(1, 1), (1, -1), (-1, 1), (-1, -1)];
const _jump = [(1, 2), (2, 1), (-1, 2), (-2, 1), (1, -2), (2, -1), (-1, -2), (-2, -1)];

int sizeOf(Board b) => sqrt(b.length).round();

Board newBoard(int n, int stack) {
  final Board b = List.filled(n * n, null);
  const back = ['R', 'B', 'N', 'Q', 'K', 'N', 'B', 'R'];
  final off = (n - 8) >> 1;
  for (final o in [0, 1]) {
    for (var i = 0; i < 8; i++) {
      final t = back[i];
      b[(o == 1 ? 0 : n - 1) * n + i + off] = Piece(t, o, t == 'K' || t == 'Q' ? 1 : stack);
    }
    for (var c = 0; c < n; c++) {
      b[(o == 1 ? 1 : n - 2) * n + c] = Piece('P', o, stack);
    }
  }
  return b;
}

List<int> targets(Board b, int i, int m) {
  final n = sizeOf(b), p = b[i]!, r = i ~/ n, c = i % n;
  final out = <int>[];
  bool on(int rr, int cc) => rr >= 0 && cc >= 0 && rr < n && cc < n;
  bool beats(Piece q) => q.t == 'K' || power[p.t]! * m >= power[q.t]!;
  bool add(int rr, int cc) {
    if (!on(rr, cc)) return false;
    final q = b[rr * n + cc];
    if (q == null) {
      out.add(rr * n + cc);
      return true;
    }
    if (q.o == p.o) {
      if (q.t == p.t && p.t != 'K' && p.t != 'Q') out.add(rr * n + cc);
    } else if (beats(q)) {
      out.add(rr * n + cc);
    }
    return false;
  }

  void slide(List<(int, int)> dirs) {
    for (final (dr, dc) in dirs) {
      var rr = r + dr, cc = c + dc;
      while (add(rr, cc)) {
        rr += dr;
        cc += dc;
      }
    }
  }

  switch (p.t) {
    case 'R':
      slide(_ortho);
    case 'B':
      slide(_diag);
    case 'Q':
      slide([..._ortho, ..._diag]);
    case 'K':
      for (final (dr, dc) in [..._ortho, ..._diag]) {
        add(r + dr, c + dc);
      }
    case 'N':
      for (final (dr, dc) in _jump) {
        add(r + dr, c + dc);
      }
    case 'P':
      final d = p.o == 1 ? 1 : -1, start = p.o == 1 ? 1 : n - 2, f = r + d;
      if (f < 0 || f >= n) break;
      for (final dc in [-1, 1]) {
        if (!on(f, c + dc)) continue;
        final q = b[f * n + c + dc];
        if (q != null && q.o != p.o && beats(q)) out.add(f * n + c + dc);
      }
      if (b[f * n + c] == null) {
        out.add(f * n + c);
        if (r == start && b[(f + d) * n + c] == null) out.add((f + d) * n + c);
      }
  }
  return out;
}

Board apply(Board b, Move mv) {
  final x = List<Piece?>.of(b);
  final p = x[mv.i]!;
  var d = x[mv.j];
  if (d != null && d.o != p.o) {
    final k = d.t == 'K' ? 1 : min(d.n, power[p.t]! * mv.m ~/ power[d.t]!);
    if (k < d.n) {
      x[mv.j] = Piece(d.t, d.o, d.n - k);
      return x;
    }
    d = null;
  }
  x[mv.i] = p.n == mv.m ? null : Piece(p.t, p.o, p.n - mv.m);
  x[mv.j] = Piece(p.t, p.o, mv.m + (d?.n ?? 0));
  return x;
}

bool inCheck(Board b, int o) {
  final n = sizeOf(b), k = b.indexWhere((q) => q != null && q.t == 'K' && q.o == o);
  if (k < 0) return true;
  final r = k ~/ n, c = k % n, e = 1 - o, pr = r - (e == 1 ? 1 : -1);
  bool at(int rr, int cc, String ts) {
    if (rr < 0 || cc < 0 || rr >= n || cc >= n) return false;
    final q = b[rr * n + cc];
    return q != null && q.o == e && ts.contains(q.t);
  }

  if (at(pr, c - 1, 'P') || at(pr, c + 1, 'P')) return true;
  if (_jump.any((d) => at(r + d.$1, c + d.$2, 'N'))) return true;
  for (final (dirs, ts) in [(_ortho, 'RQ'), (_diag, 'BQ')]) {
    for (final (dr, dc) in dirs) {
      if (at(r + dr, c + dc, 'K')) return true;
      var rr = r + dr, cc = c + dc;
      while (rr >= 0 && cc >= 0 && rr < n && cc < n) {
        if (b[rr * n + cc] != null) {
          if (at(rr, cc, ts)) return true;
          break;
        }
        rr += dr;
        cc += dc;
      }
    }
  }
  return false;
}

List<int> legal(Board b, int i, int m) =>
    targets(b, i, m).where((j) => !inCheck(apply(b, Move(i, j, m)), b[i]!.o)).toList();

List<Move> allMoves(Board b, int o) {
  final out = <Move>[];
  for (var i = 0; i < b.length; i++) {
    final p = b[i];
    if (p == null || p.o != o) continue;
    for (final m in {1, (p.n + 1) ~/ 2, p.n}) {
      for (final j in targets(b, i, m)) {
        out.add(Move(i, j, m));
      }
    }
  }
  return out;
}

bool hasMove(Board b, int o) {
  for (var i = 0; i < b.length; i++) {
    final p = b[i];
    if (p == null || p.o != o) continue;
    for (var m = 1; m <= p.n; m++) {
      if (legal(b, i, m).isNotEmpty) return true;
    }
  }
  return false;
}

int _eval(Board b, int o) {
  final n = sizeOf(b);
  var s = 0;
  for (var i = 0; i < b.length; i++) {
    final p = b[i];
    if (p == null || p.t == 'K') continue;
    var v = power[p.t]! * 100 * p.n;
    if (p.t == 'P') v += p.n * (p.o == 1 ? i ~/ n : n - 1 - i ~/ n) * 6;
    s += p.o == o ? v : -v;
  }
  return s;
}

int _gain(Board b, Move m) {
  final d = b[m.j];
  return d != null && d.o != b[m.i]!.o ? power[d.t]! * 100 + d.n : 0;
}

int _search(Board b, int o, int depth, int a, int beta, Stopwatch w, int limit) {
  if (depth == 0 || w.elapsedMilliseconds > limit) return _eval(b, o);
  final moves = allMoves(b, o)..sort((x, y) => _gain(b, y) - _gain(b, x));
  var any = false;
  for (final m in moves) {
    final x = apply(b, m);
    if (inCheck(x, o)) continue;
    any = true;
    final s = -_search(x, 1 - o, depth - 1, -beta, -a, w, limit);
    if (s > a) a = s;
    if (a >= beta) break;
  }
  if (!any) return inCheck(b, o) ? -100000 - depth : 0;
  return a;
}

/// Level 1 = Easy, 2 = Medium, 3 = Hard.
Move? aiMove((Board, int, int) job) {
  final (b, o, level) = job;
  final roots = allMoves(b, o).where((m) => !inCheck(apply(b, m), o)).toList()..shuffle();
  if (roots.isEmpty) return null;
  roots.sort((x, y) => _gain(b, y) - _gain(b, x));
  final w = Stopwatch()..start(), limit = level * 1200;
  var best = roots.first, top = -1000000;
  for (final m in roots) {
    final s = -_search(apply(b, m), 1 - o, level - 1, -1000000, -top, w, limit);
    if (s > top) {
      top = s;
      best = m;
    }
    if (w.elapsedMilliseconds > limit) break;
  }
  return best;
}
