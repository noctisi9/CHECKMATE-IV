import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_svg/flutter_svg.dart';
import 'rules.dart';

void main() => runApp(MaterialApp(
      title: 'CHECKMATE',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(brightness: Brightness.dark, colorSchemeSeed: const Color(0xFF3D7F8F)),
      home: const Menu(),
    ));

Widget art(String t, int o) =>
    SvgPicture.asset('assets/pieces/${o == 0 ? 'white' : 'black'}_${names[t]!.toLowerCase()}.svg');

class Menu extends StatefulWidget {
  const Menu({super.key});
  @override
  State<Menu> createState() => _MenuState();
}

class _MenuState extends State<Menu> {
  int size = 10, stack = 3, level = 2;

  Widget pick(String label, Map<int, String> items, int value, void Function(int) set) => Padding(
        padding: const EdgeInsets.all(8),
        child: Column(children: [
          Text(label),
          const SizedBox(height: 6),
          SegmentedButton<int>(
            segments: [for (final e in items.entries) ButtonSegment(value: e.key, label: Text(e.value))],
            selected: {value},
            onSelectionChanged: (s) => setState(() => set(s.first)),
          ),
        ]),
      );

  @override
  Widget build(BuildContext context) => Scaffold(
        body: SafeArea(
          child: Center(
            child: SingleChildScrollView(
              child: Column(children: [
                const Text('CHECKMATE', style: TextStyle(fontSize: 40, fontWeight: FontWeight.w900, letterSpacing: 4)),
                const SizedBox(height: 24),
                pick('Board', {8: '8×8', 10: '10×10', 12: '12×12', 14: '14×14'}, size, (v) => size = v),
                pick('Stack size', {1: '1', 2: '2', 3: '3', 5: '5'}, stack, (v) => stack = v),
                pick('Opponent', {0: '2 players', 1: 'Easy', 2: 'Medium', 3: 'Hard'}, level, (v) => level = v),
                const SizedBox(height: 16),
                FilledButton(
                  onPressed: () => Navigator.push(
                      context, MaterialPageRoute(builder: (_) => Game(size, stack, level))),
                  child: const Text('Start battle'),
                ),
              ]),
            ),
          ),
        ),
      );
}

class Game extends StatefulWidget {
  final int size, stack, level;
  const Game(this.size, this.stack, this.level, {super.key});
  @override
  State<Game> createState() => _GameState();
}

class _GameState extends State<Game> {
  late Board board = newBoard(widget.size, widget.stack);
  int turn = 0, count = 1;
  int? sel;
  List<int> moves = [];
  String? over;
  bool busy = false;

  void select(int i, int m) => setState(() {
        sel = i;
        count = m;
        moves = legal(board, i, m);
      });

  Future<void> tap(int i) async {
    if (over != null || busy) return;
    if (sel != null && moves.contains(i)) return play(Move(sel!, i, count));
    if (board[i]?.o == turn) return select(i, 1);
    setState(() {
      sel = null;
      moves = [];
    });
  }

  Future<void> play(Move mv) async {
    busy = true;
    final mover = board[mv.i]!, n = widget.size;
    final next = apply(board, mv);
    final cpu = widget.level > 0 && turn == 1;
    setState(() {
      board = next;
      sel = null;
      moves = [];
    });
    final land = next[mv.j];
    if (mover.t == 'P' && land?.t == 'P' && land?.o == turn && mv.j ~/ n == (turn == 0 ? 0 : n - 1)) {
      final t = cpu ? 'Q' : await promote(turn);
      if (!mounted) return;
      next[mv.j] = Piece(t, land!.o, land.n);
    }
    setState(() {
      turn = 1 - turn;
      if (!hasMove(board, turn)) {
        over = inCheck(board, turn) ? '${turn == 0 ? 'Black' : 'White'} wins by checkmate' : 'Draw by stalemate';
      }
    });
    if (over == null && widget.level > 0 && turn == 1) {
      final m = await compute(aiMove, (board, 1, widget.level));
      if (mounted && m != null) await play(m);
      return;
    }
    busy = false;
  }

  Future<String> promote(int o) async =>
      await showDialog<String>(
        context: context,
        barrierDismissible: false,
        builder: (c) => SimpleDialog(title: const Text('Promote to'), children: [
          for (final t in ['Q', 'R', 'B', 'N'])
            SimpleDialogOption(
              onPressed: () => Navigator.pop(c, t),
              child: Row(children: [SizedBox(width: 40, height: 40, child: art(t, o)), Text(names[t]!)]),
            ),
        ]),
      ) ??
      'Q';

  Widget square(int i) {
    final n = widget.size, p = board[i];
    var color = (i ~/ n + i % n) % 2 == 0 ? const Color(0xFFD9D3C3) : const Color(0xFF5B7C86);
    if (i == sel) color = const Color(0xFFE0B64B);
    if (moves.contains(i)) color = Color.lerp(color, p == null ? Colors.green : Colors.red, 0.55)!;
    if (p?.t == 'K' && p?.o == turn && inCheck(board, turn)) color = Colors.redAccent;
    return GestureDetector(
      onTap: () => tap(i),
      child: ColoredBox(
        color: color,
        child: p == null
            ? null
            : Stack(fit: StackFit.expand, children: [
                Padding(padding: const EdgeInsets.all(2), child: art(p.t, p.o)),
                if (i == sel)
                  Align(
                      alignment: Alignment.bottomRight,
                      child: Text('×${p.n}', style: const TextStyle(color: Colors.black, fontSize: 11, fontWeight: FontWeight.bold))),
              ]),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final p = sel == null ? null : board[sel!];
    final side = turn == 0 ? 'White' : 'Black';
    return Scaffold(
      appBar: AppBar(
          title: Text(over ?? (widget.level > 0 && turn == 1 ? 'CPU is thinking…' : inCheck(board, turn) ? '$side is in check' : '$side to move'))),
      body: SafeArea(
        child: Column(children: [
          Expanded(
            child: InteractiveViewer(
              maxScale: 3,
              child: Center(
                child: AspectRatio(
                  aspectRatio: 1,
                  child: GridView.count(
                    physics: const NeverScrollableScrollPhysics(),
                    crossAxisCount: widget.size,
                    children: [for (var i = 0; i < board.length; i++) square(i)],
                  ),
                ),
              ),
            ),
          ),
          SizedBox(
            height: 96,
            child: p == null
                ? null
                : Column(children: [
                    Text('${names[p.t]} ×${p.n} · power ${power[p.t]! * count}'),
                    Wrap(spacing: 6, children: [
                      for (var k = 1; k <= p.n && k <= 16; k++)
                        ChoiceChip(label: Text('$k'), selected: k == count, onSelected: (_) => select(sel!, k)),
                    ]),
                  ]),
          ),
        ]),
      ),
    );
  }
}
