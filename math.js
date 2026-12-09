/* CramKit math — a small offline LaTeX renderer (no dependencies).
 *
 * Why hand-rolled, not KaTeX: the VM's shell has no network egress
 * (npm/curl all fail behind the proxy), and the only working channel,
 * the text fetcher, truncates the final line of katex.min.js — the line
 * that holds the public API (render/renderToString) — so KaTeX cannot
 * be vendored cleanly. This module typesets the LaTeX students actually
 * write in notes (fractions, roots, scripts, sums, integrals, Greek,
 * matrices, common functions) as plain HTML/CSS, using the system serif
 * face, so it works fully offline with zero fonts to ship.
 *
 * API (UMD, like engine.js):
 *   renderMathInText(text) -> HTML string. Escapes the text, then
 *     replaces $...$ (inline) and $$...$$ (display) spans with typeset
 *     math. A span that fails to parse is left as raw escaped text —
 *     never blank, never a crash.
 *   renderMath(tex, displayMode) -> HTML string, or null when the
 *     LaTeX is invalid (caller falls back to the raw text).
 *   containsMath(text) -> true when at least one math span is present.
 *
 * Deliberately NOT supported (falls back to raw text): \over / \atop,
 * exotic environments, and commands outside the tables below. A raw
 * fallback is honest: the student still sees exactly what they wrote.
 */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory();
  } else {
    root.CramKitMath = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  /* ---- command tables ---- */

  /* Greek: [glyph, italic?] — lowercase Greek is italic in math,
     uppercase Greek is upright. */
  var GREEK = {
    alpha: ['\u03b1', 1], beta: ['\u03b2', 1], gamma: ['\u03b3', 1],
    delta: ['\u03b4', 1], epsilon: ['\u03b5', 1], varepsilon: ['\u03f5', 1],
    zeta: ['\u03b6', 1], eta: ['\u03b7', 1], theta: ['\u03b8', 1],
    vartheta: ['\u03d1', 1], iota: ['\u03b9', 1], kappa: ['\u03ba', 1],
    varkappa: ['\u03f0', 1], lambda: ['\u03bb', 1], mu: ['\u03bc', 1],
    nu: ['\u03bd', 1], xi: ['\u03be', 1], pi: ['\u03c0', 1],
    varpi: ['\u03d6', 1], rho: ['\u03c1', 1], varrho: ['\u03f1', 1],
    sigma: ['\u03c3', 1], varsigma: ['\u03c2', 1], tau: ['\u03c4', 1],
    upsilon: ['\u03c5', 1], phi: ['\u03c6', 1], varphi: ['\u03d5', 1],
    chi: ['\u03c7', 1], psi: ['\u03c8', 1], omega: ['\u03c9', 1],
    digamma: ['\u03dd', 1],
    Gamma: ['\u0393', 0], Delta: ['\u0394', 0], Theta: ['\u0398', 0],
    Lambda: ['\u039b', 0], Xi: ['\u039e', 0], Pi: ['\u03a0', 0],
    Sigma: ['\u03a3', 0], Upsilon: ['\u03a5', 0], Phi: ['\u03a6', 0],
    Psi: ['\u03a8', 0], Omega: ['\u03a9', 0]
  };

  /* Symbols: command -> [glyph, spacing class].
     bin = binary operator, rel = relation, ord = ordinary, open/close
     = delimiter, punct = punctuation. */
  var SYMBOLS = {
    times: ['\u00d7', 'bin'], cdot: ['\u22c5', 'bin'], cdots: ['\u22ef', 'ord'],
    div: ['\u00f7', 'bin'], pm: ['\u00b1', 'bin'], mp: ['\u2213', 'bin'],
    ast: ['\u2217', 'bin'], star: ['\u22c6', 'bin'], circ: ['\u2218', 'bin'],
    bullet: ['\u2022', 'bin'], oplus: ['\u2295', 'bin'], ominus: ['\u2296', 'bin'],
    otimes: ['\u2297', 'bin'], oslash: ['\u2298', 'bin'], odot: ['\u2299', 'bin'],
    dagger: ['\u2020', 'ord'], ddagger: ['\u2021', 'ord'],
    cap: ['\u2229', 'bin'], cup: ['\u222a', 'bin'], wedge: ['\u2227', 'bin'],
    vee: ['\u2228', 'bin'], setminus: ['\u2216', 'bin'],
    wr: ['\u2240', 'bin'], diamond: ['\u22c4', 'ord'], Diamond: ['\u22c4', 'ord'],
    bigtriangleup: ['\u25b3', 'ord'], bigtriangledown: ['\u25bd', 'ord'],
    triangle: ['\u25b3', 'ord'],
    leq: ['\u2264', 'rel'], le: ['\u2264', 'rel'], geq: ['\u2265', 'rel'],
    ge: ['\u2265', 'rel'], neq: ['\u2260', 'rel'], ne: ['\u2260', 'rel'],
    approx: ['\u2248', 'rel'], approxeq: ['\u224a', 'rel'],
    equiv: ['\u2261', 'rel'], sim: ['\u223c', 'rel'], simeq: ['\u2243', 'rel'],
    cong: ['\u2245', 'rel'], propto: ['\u221d', 'rel'], ll: ['\u226a', 'rel'],
    gg: ['\u226b', 'rel'], prec: ['\u227a', 'rel'], succ: ['\u227b', 'rel'],
    preceq: ['\u2aaf', 'rel'], succeq: ['\u2ab0', 'rel'],
    subset: ['\u2282', 'rel'], supset: ['\u2283', 'rel'],
    subseteq: ['\u2286', 'rel'], supseteq: ['\u2287', 'rel'],
    in: ['\u2208', 'rel'], ni: ['\u220b', 'rel'], notin: ['\u2209', 'rel'],
    perp: ['\u22a5', 'rel'], parallel: ['\u2225', 'rel'],
    mid: ['\u2223', 'rel'], nmid: ['\u2224', 'rel'],
    models: ['\u22a8', 'rel'], vdash: ['\u22a2', 'rel'], dashv: ['\u22a3', 'rel'],
    asymp: ['\u224d', 'rel'], bowtie: ['\u22c8', 'rel'], doteq: ['\u2250', 'rel'],
    lesssim: ['\u2272', 'rel'], greatersim: ['\u2273', 'rel'],
    trianglelefteq: ['\u22b4', 'rel'], trianglerighteq: ['\u22b5', 'rel'],
    infty: ['\u221e', 'ord'], partial: ['\u2202', 'ord'], nabla: ['\u2207', 'ord'],
    emptyset: ['\u2205', 'ord'], varnothing: ['\u2205', 'ord'],
    forall: ['\u2200', 'ord'], exists: ['\u2203', 'ord'], nexists: ['\u2204', 'ord'],
    neg: ['\u00ac', 'ord'], lnot: ['\u00ac', 'ord'],
    aleph: ['\u2135', 'ord'], hbar: ['\u210f', 'ord'], ell: ['\u2113', 'ord'],
    Re: ['\u211c', 'ord'], Im: ['\u2111', 'ord'], wp: ['\u2118', 'ord'],
    mho: ['\u2127', 'ord'], prime: ['\u2032', 'ord'], surd: ['\u221a', 'ord'],
    top: ['\u22a4', 'ord'], bot: ['\u22a5', 'ord'],
    angle: ['\u2220', 'ord'], square: ['\u25a1', 'ord'], Box: ['\u25a1', 'ord'],
    heartsuit: ['\u2665', 'ord'], spadesuit: ['\u2660', 'ord'],
    clubsuit: ['\u2663', 'ord'], diamondsuit: ['\u2666', 'ord'],
    ldots: ['\u2026', 'ord'], vdots: ['\u22ee', 'ord'], ddots: ['\u22f1', 'ord'],
    colon: [':', 'rel'], flat: ['\u266d', 'ord'], natural: ['\u266e', 'ord'],
    sharp: ['\u266f', 'ord'], checkmark: ['\u2713', 'ord'],
    to: ['\u2192', 'rel'], gets: ['\u2190', 'rel'],
    rightarrow: ['\u2192', 'rel'], leftarrow: ['\u2190', 'rel'],
    Rightarrow: ['\u21d2', 'rel'], Leftarrow: ['\u21d0', 'rel'],
    Leftrightarrow: ['\u21d4', 'rel'], leftrightarrow: ['\u2194', 'rel'],
    uparrow: ['\u2191', 'rel'], downarrow: ['\u2193', 'rel'],
    Uparrow: ['\u21d1', 'rel'], Downarrow: ['\u21d3', 'rel'],
    Updownarrow: ['\u21d5', 'rel'], updownarrow: ['\u2195', 'rel'],
    mapsto: ['\u21a6', 'rel'], longmapsto: ['\u27fc', 'rel'],
    longrightarrow: ['\u27f6', 'rel'], longleftarrow: ['\u27f5', 'rel'],
    Longrightarrow: ['\u27f9', 'rel'], Longleftarrow: ['\u27f8', 'rel'],
    Longleftrightarrow: ['\u27fa', 'rel'],
    nearrow: ['\u2197', 'rel'], searrow: ['\u2198', 'rel'],
    swarrow: ['\u2199', 'rel'], nwarrow: ['\u2196', 'rel'],
    hookrightarrow: ['\u21aa', 'rel'], hookleftarrow: ['\u21a9', 'rel'],
    rightleftharpoons: ['\u21cc', 'rel'],
    iff: ['\u27fa', 'rel'], implies: ['\u27f9', 'rel'], impliedby: ['\u27f8', 'rel'],
    lbrace: ['{', 'open'], rbrace: ['}', 'close'],
    lbrack: ['[', 'open'], rbrack: [']', 'close'],
    langle: ['\u27e8', 'open'], rangle: ['\u27e9', 'close'],
    lfloor: ['\u230a', 'open'], rfloor: ['\u230b', 'close'],
    lceil: ['\u2308', 'open'], rceil: ['\u2309', 'close'],
    lvert: ['|', 'open'], rvert: ['|', 'close'],
    lVert: ['\u2016', 'open'], rVert: ['\u2016', 'close'],
    lgroup: ['(', 'open'], rgroup: [')', 'close']
  };

  /* Upright function names (rendered upright, never italic). */
  var FUNCTIONS = {
    sin: 1, cos: 1, tan: 1, sec: 1, csc: 1, cot: 1,
    arcsin: 1, arccos: 1, arctan: 1, sinh: 1, cosh: 1, tanh: 1, coth: 1,
    log: 1, ln: 1, lg: 1, exp: 1, det: 1, gcd: 1, deg: 1, arg: 1,
    ker: 1, dim: 1, hom: 1, Pr: 1, lim: 1, liminf: 1, limsup: 1,
    sup: 1, inf: 1, max: 1, min: 1
  };
  /* Of the functions, these take their subscript underneath in display mode. */
  var LIMIT_FUNCS = { lim: 1, liminf: 1, limsup: 1, sup: 1, inf: 1, max: 1, min: 1 };

  /* Big operators: command -> glyph. Limits go above/below in display
     mode, to the side inline. */
  var BIGOPS = {
    sum: '\u2211', prod: '\u220f', coprod: '\u2210',
    int: '\u222b', iint: '\u222c', iiint: '\u222d', oint: '\u222e',
    bigcup: '\u22c3', bigcap: '\u22c2', bigoplus: '\u2a01',
    bigotimes: '\u2a02', biguplus: '\u2a04',
    bigvee: '\u22c1', bigwedge: '\u22c0'
  };

  /* Single-atom accents: command -> combining character (appended to a
     simple atom) or null when the accent needs the stacked layout. */
  var ACCENTS = {
    vec: '\u20d7', hat: '\u0302', bar: '\u0305', dot: '\u0307',
    ddot: '\u0308', tilde: '\u0303', acute: '\u0301', grave: '\u0300',
    breve: '\u0306', check: '\u030c', mathring: '\u030a'
  };
  /* Wide accents: command -> [glyph shown above the content, below?]. */
  var WIDE_ACCENTS = {
    widehat: '\u02c6', widetilde: '\u02dc',
    overrightarrow: '\u27f6', overleftarrow: '\u27f5',
    overbrace: '\u23de', underbrace: '\u23df'
  };

  /* Unicode characters that may appear directly in math (the notes
     already use ε, δ, →, ≤): glyph -> spacing class. */
  var UNICODE_CLASS = {};
  (function () {
    var k;
    for (k in GREEK) UNICODE_CLASS[GREEK[k][0]] = GREEK[k][1] ? 'var' : 'sym';
    for (k in SYMBOLS) UNICODE_CLASS[SYMBOLS[k][0]] = SYMBOLS[k][1];
    for (k in BIGOPS) UNICODE_CLASS[BIGOPS[k]] = 'bigop';
    var extra = {
      '\u2032': 'ord', '\u221a': 'sqrt', '\u03b5': 'var', '\u03b4': 'var',
      '\u00b0': 'ord', '\u2030': 'ord', '\u00a7': 'ord'
    };
    for (k in extra) UNICODE_CLASS[k] = extra[k];
  })();

  /* Matrix-like environments: [left bracket, right bracket] ('.' = none). */
  var MATRIX_ENVS = {
    matrix: ['.', '.'], pmatrix: ['(', ')'], bmatrix: ['[', ']'],
    vmatrix: ['|', '|'], Vmatrix: ['\u2016', '\u2016'],
    smallmatrix: ['.', '.'], array: ['.', '.']
  };
  var ALIGNED_ENVS = { aligned: 1, align: 1, 'align*': 1, eqnarray: 1 };
  var GATHERED_ENVS = { gathered: 1, gather: 1, 'gather*': 1 };

  /* \mathbb letters: double-struck where Unicode has one. */
  var BLACKBOARD = {
    R: '\u211d', N: '\u2115', Z: '\u2124', Q: '\u211a', C: '\u2102',
    H: '\u210d', P: '\u2119', I: '\u2111', E: '\u1d53c', F: '\u1d53d'
  };
  /* \mathcal capitals: script where Unicode has one. */
  var SCRIPT = {
    A: '\ud835\udc9c', B: '\u212c', C: '\ud835\udc9e', D: '\ud835\udc9f',
    E: '\u2130', F: '\u2131', G: '\ud835\udca2', H: '\u210b',
    I: '\u2110', J: '\ud835\udca5', K: '\ud835\udca6', L: '\u2112',
    M: '\u2133', N: '\ud835\udca9', O: '\ud835\udcaa', P: '\ud835\udcab',
    Q: '\ud835\udcac', R: '\u211b', S: '\ud835\udcae', T: '\ud835\udcaf',
    U: '\ud835\udcb0', V: '\ud835\udcb1', W: '\ud835\udcb2', X: '\ud835\udcb3',
    Y: '\ud835\udcb4', Z: '\ud835\udcb5'
  };

  /* ---- tokenizer ---- */
  /* Token: {t, v, raw}
     t: 'lbrace' | 'rbrace' | 'lbrack' | 'rbrack' | 'sup' | 'sub' |
        'amp' | 'space' | 'break' | 'cmd' | 'char'
     v: command name (cmd), or the character (char). */
  function tokenize(src) {
    var tokens = [];
    var i = 0;
    while (i < src.length) {
      var ch = src[i];
      if (ch === '{') { tokens.push({ t: 'lbrace', raw: '{' }); i++; }
      else if (ch === '}') { tokens.push({ t: 'rbrace', raw: '}' }); i++; }
      else if (ch === '[') { tokens.push({ t: 'lbrack', raw: '[' }); i++; }
      else if (ch === ']') { tokens.push({ t: 'rbrack', raw: ']' }); i++; }
      else if (ch === '^') { tokens.push({ t: 'sup', raw: '^' }); i++; }
      else if (ch === '_') { tokens.push({ t: 'sub', raw: '_' }); i++; }
      else if (ch === '&') { tokens.push({ t: 'amp', raw: '&' }); i++; }
      else if (ch === '$') { throw new Error('Unexpected $ inside math'); }
      else if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') {
        var j = i;
        while (j < src.length && /[ \t\n\r]/.test(src[j])) j++;
        tokens.push({ t: 'space', raw: src.slice(i, j) });
        i = j;
      } else if (ch === '\\') {
        var nxt = src[i + 1];
        if (nxt === undefined) { throw new Error('Trailing \\ in math'); }
        if (/[a-zA-Z]/.test(nxt)) {
          var k = i + 1;
          while (k < src.length && /[a-zA-Z]/.test(src[k])) k++;
          var name = src.slice(i + 1, k);
          tokens.push({ t: 'cmd', v: name, raw: '\\' + name });
          i = k;
        } else if (nxt === '\n') {
          tokens.push({ t: 'break', raw: '\\\n' });
          i += 2;
        } else if (nxt === '\r') {
          tokens.push({ t: 'break', raw: '\\\r' });
          i += 2;
          if (src[i] === '\n') i++;
        } else {
          /* \\ (line break) or \<single char> command, e.g. \{ \% \, */
          if (nxt === '\\') { tokens.push({ t: 'break', raw: '\\\\' }); }
          else { tokens.push({ t: 'cmd', v: nxt, raw: '\\' + nxt }); }
          i += 2;
        }
      } else {
        tokens.push({ t: 'char', v: ch, raw: ch });
        i++;
      }
    }
    return tokens;
  }

  /* ---- parser ----
     A parser walks a token array with a shared index. parseSeq stops at
     the caller's stop set and returns {nodes, stoppedBy}. */
  function makeParser(tokens, display) {
    var p = {
      tokens: tokens,
      i: 0,
      display: !!display,
      pendingDelimSize: 0   /* set by \big etc., consumed by the next delimiter */
    };

    p.peek = function () { return p.tokens[p.i]; };
    p.next = function () { return p.tokens[p.i++]; };

    /* Parse a braced group: consumes '{' ... '}'. Returns
       {nodes, source} where source is the raw text inside the braces. */
    p.parseGroup = function () {
      var tok = p.next();
      if (!tok || tok.t !== 'lbrace') throw new Error('Expected {');
      var start = p.i;
      var seq = p.parseSeq({ rbrace: true });
      var end = p.i;
      var close = p.next();
      if (!close || close.t !== 'rbrace') throw new Error('Unbalanced {');
      var source = p.tokens.slice(start, end).map(function (t) { return t.raw; }).join('');
      return { nodes: seq.nodes, source: source };
    };

    /* Parse a [...] bracket group (e.g. the index of \sqrt[3]{x}).
       Returns {nodes}. */
    p.parseBracket = function () {
      var tok = p.next();
      if (!tok || tok.t !== 'lbrack') throw new Error('Expected [');
      var depth = 0;
      var body = [];
      while (p.i < p.tokens.length) {
        var t = p.next();
        if (t.t === 'lbrace') depth++;
        else if (t.t === 'rbrace') depth--;
        else if (t.t === 'rbrack' && depth === 0) {
          var sub = makeParser(body, p.display);
          return { nodes: sub.parseSeq({}).nodes };
        }
        body.push(t);
      }
      throw new Error('Unbalanced [');
    };

    /* Parse one atom: a group, a single character, or a command (with
       its own arguments). Spaces before the atom are skipped. */
    p.parseAtom = function () {
      var tok;
      while ((tok = p.peek()) && tok.t === 'space') p.next();
      tok = p.peek();
      if (!tok) throw new Error('Unexpected end of math');
      if (tok.t === 'lbrace') {
        var g = p.parseGroup();
        return { kind: 'group', nodes: g.nodes, source: g.source };
      }
      if (tok.t === 'char') {
        p.next();
        return charNode(tok.v);
      }
      if (tok.t === 'cmd') {
        p.next();
        return p.parseCommand(tok.v);
      }
      throw new Error('Expected an atom, got ' + (tok.t || '?'));
    };

    /* Wrap a parsed atom in a text run node when it is a plain char. */
    function charNode(ch) {
      if (/[a-zA-Z]/.test(ch)) return { kind: 'run', text: ch, cls: 'var' };
      if (/[0-9]/.test(ch)) return { kind: 'run', text: ch, cls: 'num' };
      var cls = UNICODE_CLASS[ch];
      if (cls === 'bigop') return { kind: 'bigop', op: ch, display: p.display };
      if (cls === 'sqrt') return p.parseSqrt(null);
      if (cls) return { kind: 'run', text: ch, cls: cls };
      if (ch === '(' || ch === '[') return { kind: 'run', text: ch, cls: 'open' };
      if (ch === ')' || ch === ']') return { kind: 'run', text: ch, cls: 'close' };
      if (ch === '+' || ch === '-' || ch === '*' || ch === '/') return { kind: 'run', text: ch, cls: 'bin' };
      if (ch === '=' || ch === '<' || ch === '>') return { kind: 'run', text: ch, cls: 'rel' };
      if (ch === '!' || ch === '?' || ch === '.' || ch === ',' || ch === ';' || ch === ':') return { kind: 'run', text: ch, cls: 'punct' };
      if (ch === '|') return { kind: 'run', text: ch, cls: 'open' };
      if (ch === '{') return { kind: 'run', text: ch, cls: 'open' };
      if (ch === '}') return { kind: 'run', text: ch, cls: 'close' };
      return { kind: 'run', text: ch, cls: 'ord' };
    }

    /* \sqrt with an optional [index] already consumed, or null. */
    p.parseSqrt = function (index) {
      var body = p.parseAtom();
      return { kind: 'sqrt', index: index, body: body };
    };

    /* Parse the delimiter after \left / \right / \big: a single char or
       a delimiter command. Returns {glyph, cls} or null for '.' (none). */
    p.parseDelimiter = function () {
      var tok = p.peek();
      if (!tok) throw new Error('Missing delimiter');
      if (tok.t === 'lbrack') { p.next(); return { glyph: '[', cls: 'open' }; }
      if (tok.t === 'rbrack') { p.next(); return { glyph: ']', cls: 'close' }; }
      if (tok.t === 'char') {
        p.next();
        var c = tok.v;
        if (c === '.') return null;
        if (c === '(' || c === '[') return { glyph: c, cls: 'open' };
        if (c === ')' || c === ']') return { glyph: c, cls: 'close' };
        if (c === '{') return { glyph: '{', cls: 'open' };
        if (c === '}') return { glyph: '}', cls: 'close' };
        if (c === '|') return { glyph: '|', cls: 'ord' };
        if (c === '/') return { glyph: '/', cls: 'ord' };
        if (c === '<') return { glyph: '\u27e8', cls: 'open' };
        if (c === '>') return { glyph: '\u27e9', cls: 'close' };
        if (c === '\\') return { glyph: '\\', cls: 'ord' };
        throw new Error('Not a delimiter: ' + c);
      }
      if (tok.t === 'cmd') {
        if (tok.v === '{') { p.next(); return { glyph: '{', cls: 'open' }; }
        if (tok.v === '}') { p.next(); return { glyph: '}', cls: 'close' }; }
        var sym = SYMBOLS[tok.v];
        if (sym && (sym[1] === 'open' || sym[1] === 'close' || sym[1] === 'ord')) {
          p.next();
          return { glyph: sym[0], cls: sym[1] };
        }
        if (tok.v === '|') { p.next(); return { glyph: '\u2016', cls: 'ord' }; }
        throw new Error('Not a delimiter: \\' + tok.v);
      }
      throw new Error('Not a delimiter');
    };

    /* Attach a ^ / _ script (or a prime) to the last node in `nodes`. */
    function attachScript(nodes, kind) {
      if (!nodes.length) throw new Error('Script with nothing before it');
      var atom = p.parseAtom();
      var last = nodes[nodes.length - 1];
      if (last.kind === 'script') {
        if (kind === 'sup') {
          if (last.sup) throw new Error('Double superscript');
          last.sup = atom;
        } else {
          if (last.sub) throw new Error('Double subscript');
          last.sub = atom;
        }
      } else {
        var s = { kind: 'script', base: last, sup: null, sub: null };
        if (kind === 'sup') s.sup = atom; else s.sub = atom;
        nodes[nodes.length - 1] = s;
      }
    }

    /* The main sequence parser. `stop` may set rbrace, right, end,
       amp, brk. Returns {nodes, stoppedBy}. */
    p.parseSeq = function (stop) {
      stop = stop || {};
      var nodes = [];
      var text = '';
      var textCls = null;
      function flush() {
        if (text) { nodes.push({ kind: 'run', text: text, cls: textCls }); text = ''; textCls = null; }
      }
      function pushText(ch, cls) {
        if (textCls === cls) { text += ch; }
        else { flush(); text = ch; textCls = cls; }
      }
      function pushNode(n) { flush(); nodes.push(n); p.pendingDelimSize = 0; }

      while (p.i < p.tokens.length) {
        var tok = p.peek();
        if (tok.t === 'rbrace') {
          if (stop.rbrace) break;
          throw new Error('Unbalanced }');
        }
        if (tok.t === 'cmd' && tok.v === 'right') {
          if (stop.right) break;
          throw new Error('\\right without \\left');
        }
        if (tok.t === 'cmd' && tok.v === 'end') {
          if (stop.end) break;
          throw new Error('Unexpected \\end');
        }
        if (tok.t === 'amp') {
          if (stop.amp) break;
          p.next();
          pushText('&', 'ord');
          continue;
        }
        if (tok.t === 'break') {
          if (stop.brk) break;
          p.next();
          flush();
          nodes.push({ kind: 'break' });
          continue;
        }
        if (tok.t === 'space') {
          p.next();
          flush();
          nodes.push({ kind: 'space' });
          continue;
        }
        if (tok.t === 'sup' || tok.t === 'sub') {
          p.next();
          flush();
          attachScript(nodes, tok.t === 'sup' ? 'sup' : 'sub');
          continue;
        }
        if (tok.t === 'lbrace') {
          var g = p.parseGroup();
          pushNode({ kind: 'group', nodes: g.nodes, source: g.source });
          continue;
        }
        if (tok.t === 'lbrack' || tok.t === 'rbrack') {
          p.next();
          pushText(tok.t === 'lbrack' ? '[' : ']', tok.t === 'lbrack' ? 'open' : 'close');
          continue;
        }
        if (tok.t === 'char') {
          p.next();
          var ch = tok.v;
          if (ch === "'") {
            flush();
            nodes.push({ kind: 'prime' });
            continue;
          }
          var cls = UNICODE_CLASS[ch];
          if (cls === 'bigop') { pushNode({ kind: 'bigop', op: ch, display: p.display }); continue; }
          if (cls === 'sqrt') {
            var idx = null;
            if (p.peek() && p.peek().t === 'lbrack') idx = p.parseBracket().nodes;
            pushNode(p.parseSqrt(idx));
            continue;
          }
          if (cls) { pushText(ch, cls); continue; }
          if (/[a-zA-Z]/.test(ch)) { pushText(ch, 'var'); continue; }
          if (/[0-9]/.test(ch)) { pushText(ch, 'num'); continue; }
          if (ch === '(' || ch === '[') { pushText(ch, 'open'); continue; }
          if (ch === ')' || ch === ']') { pushText(ch, 'close'); continue; }
          if (ch === '+' || ch === '-' || ch === '*' || ch === '/') { pushText(ch, 'bin'); continue; }
          if (ch === '=' || ch === '<' || ch === '>') { pushText(ch, 'rel'); continue; }
          if (ch === '!' || ch === '?' || ch === '.' || ch === ',' || ch === ';' || ch === ':') { pushText(ch, 'punct'); continue; }
          if (ch === '|') { pushText(ch, 'open'); continue; }
          pushText(ch, 'ord');
          continue;
        }
        if (tok.t === 'cmd') {
          p.next();
          var node = p.parseCommand(tok.v);
          if (node) {
            /* parseCommand may return an array (coloured rest) or null
               (a no-op like \displaystyle). */
            if (Array.isArray(node)) { flush(); node.forEach(function (n) { nodes.push(n); }); }
            else pushNode(node);
          }
          continue;
        }
        throw new Error('Cannot parse token ' + tok.t);
      }
      flush();
      return { nodes: nodes };
    };

    /* Parse one command (the '\' and name were already consumed).
       Returns a node, an array of nodes (for \color, which swallows
       the rest of the sequence), or null for a no-op. */
    p.parseCommand = function (name) {
      var g, atom, atom2, idx, body;
      /* No-ops and style switches. */
      if (name === 'displaystyle') { p.display = true; return null; }
      if (name === 'textstyle' || name === 'scriptstyle' || name === 'scriptscriptstyle') { p.display = false; return null; }
      if (name === 'limits' || name === 'nolimits' || name === 'mathstrut' ||
          name === 'strut' || name === 'hline' || name === 'displaystyle') { return null; }
      if (name === '!' || name === '/') return null; /* \! negative space, \/ italic correction */
      if (name === ',' || name === ';' || name === ':') {
        return { kind: 'spacew', w: name === ',' ? 'thin' : name === ';' ? 'thick' : 'med' };
      }
      if (name === ' ') return { kind: 'space' };
      if (name === 'quad') return { kind: 'spacew', w: 'quad' };
      if (name === 'qquad') return { kind: 'spacew', w: 'qquad' };
      if (name === 'kern' || name === 'mkern' || name === 'hskip' || name === 'mskip' || name === 'hspace') {
        /* A dimension argument: a group, or a run like 1em / -2pt. */
        var t0 = p.peek();
        if (t0 && t0.t === 'lbrace') { p.parseGroup(); }
        else {
          while (p.i < p.tokens.length) {
            var t1 = p.peek();
            if (t1.t === 'char' && /[0-9a-zA-Z.+-]/.test(t1.v)) { p.next(); }
            else if (t1.t === 'space') { p.next(); }
            else break;
          }
        }
        return null;
      }
      /* One-character commands that stand for a literal character. */
      if (name === '%' || name === '$' || name === '#' || name === '&' || name === '_') {
        return { kind: 'run', text: name, cls: 'ord' };
      }
      if (name === '{') return { kind: 'run', text: '{', cls: 'open' };
      if (name === '}') return { kind: 'run', text: '}', cls: 'close' };
      if (name === '|') return { kind: 'run', text: '\u2016', cls: 'ord' };

      if (GREEK[name]) {
        var gr = GREEK[name];
        return { kind: 'run', text: gr[0], cls: gr[1] ? 'var' : 'sym' };
      }
      if (SYMBOLS[name]) {
        var sy = SYMBOLS[name];
        return { kind: 'run', text: sy[0], cls: sy[1] };
      }
      if (FUNCTIONS[name]) {
        return { kind: 'func', name: name, limit: !!LIMIT_FUNCS[name], display: p.display };
      }
      if (BIGOPS[name]) {
        return { kind: 'bigop', op: BIGOPS[name], display: p.display };
      }
      if (name === 'frac' || name === 'dfrac' || name === 'tfrac' ||
          name === 'binom' || name === 'dbinom' || name === 'tbinom') {
        atom = p.parseAtom();
        atom2 = p.parseAtom();
        return {
          kind: name.indexOf('binom') !== -1 ? 'binom' : 'frac',
          num: atom, den: atom2,
          display: name === 'dfrac' || name === 'dbinom' ? true : name === 'tfrac' || name === 'tbinom' ? false : p.display
        };
      }
      if (name === 'sqrt') {
        idx = null;
        if (p.peek() && p.peek().t === 'lbrack') idx = p.parseBracket().nodes;
        return p.parseSqrt(idx);
      }
      if (name === 'text' || name === 'operatorname') {
        g = p.parseGroup();
        return { kind: 'text', text: g.source };
      }
      if (name === 'mathrm' || name === 'mathbf' || name === 'mathit' ||
          name === 'mathbb' || name === 'mathcal' || name === 'mathfrak' ||
          name === 'mathsf' || name === 'mathtt') {
        g = p.parseGroup();
        return { kind: 'font', font: name, nodes: g.nodes, source: g.source };
      }
      if (name === 'overline' || name === 'underline' || name === 'boxed' ||
          name === 'cancel' || name === 'bcancel') {
        atom = p.parseAtom();
        return { kind: 'over', mode: name, body: atom };
      }
      if (name === 'overbrace' || name === 'underbrace' ||
          name === 'widehat' || name === 'widetilde' ||
          name === 'overrightarrow' || name === 'overleftarrow') {
        atom = p.parseAtom();
        return { kind: 'wide', mode: name, body: atom };
      }
      if (ACCENTS[name]) {
        atom = p.parseAtom();
        return { kind: 'accent', mark: ACCENTS[name], body: atom };
      }
      if (name === 'xrightarrow' || name === 'xleftarrow' ||
          name === 'xRightarrow' || name === 'xLeftarrow') {
        g = p.parseGroup();
        return { kind: 'xarrow', dir: name.indexOf('left') !== -1 ? 'left' : 'right', label: g.nodes };
      }
      if (name === 'left') {
        var left = p.parseDelimiter();
        var inner = p.parseSeq({ right: true });
        var rtok = p.next();
        if (!rtok || rtok.t !== 'cmd' || rtok.v !== 'right') throw new Error('Missing \\right');
        var right = p.parseDelimiter();
        var size = p.pendingDelimSize || 0;
        p.pendingDelimSize = 0;
        return { kind: 'delim', left: left, inner: inner.nodes, right: right, size: size };
      }
      if (name === 'big' || name === 'Big' || name === 'bigg' || name === 'Bigg' ||
          name === 'bigl' || name === 'bigr' || name === 'Bigl' || name === 'Bigr' ||
          name === 'biggl' || name === 'biggr' || name === 'Biggl' || name === 'Biggr') {
        p.pendingDelimSize = name.indexOf('Bigg') === 0 ? 1.7 : name.indexOf('bigg') === 0 ? 1.5 : name.indexOf('Big') === 0 ? 1.3 : 1.15;
        /* The size applies to the next delimiter; parse it now. */
        var d = p.parseDelimiter();
        var sz = p.pendingDelimSize;
        p.pendingDelimSize = 0;
        return { kind: 'delimsize', delim: d, size: sz };
      }
      if (name === 'color') {
        g = p.parseGroup();
        /* \color applies to the rest of the current group. */
        var rest = p.parseSeq({ rbrace: true, right: true, end: true, amp: true, brk: true });
        return [{ kind: 'color', color: g.source.trim(), nodes: rest.nodes }];
      }
      if (name === 'textcolor') {
        g = p.parseGroup();
        atom = p.parseAtom();
        return { kind: 'color', color: g.source.trim(), nodes: [atom] };
      }
      if (name === 'href') {
        p.parseGroup(); /* url — not rendered as a link in a cram sheet */
        g = p.parseGroup();
        return { kind: 'text', text: g.source };
      }
      if (name === 'url') {
        g = p.parseGroup();
        return { kind: 'text', text: g.source };
      }
      if (name === 'phantom' || name === 'hphantom' || name === 'vphantom') {
        atom = p.parseAtom();
        return { kind: 'phantom', body: atom };
      }
      if (name === 'pmod') {
        g = p.parseGroup();
        return { kind: 'text', text: '(mod ' + g.source + ')' };
      }
      if (name === 'bmod') return { kind: 'func', name: 'mod', limit: false, display: p.display };
      if (name === 'mod') return { kind: 'func', name: 'mod', limit: false, display: p.display };
      if (name === 'begin') return p.parseEnv();
      if (name === 'end') throw new Error('Unexpected \\end');
      if (name === 'right') throw new Error('\\right without \\left');
      throw new Error('Unknown command \\' + name);
    };

    /* \begin{env} ... \end{env}. Consumes the whole environment and
       returns a matrix / cases / aligned node. */
    p.parseEnv = function () {
      var g = p.parseGroup();
      var env = g.source.trim();
      var isArray = env === 'array';
      if (isArray) {
        /* Column spec, e.g. {cc} or {|c|c|}: parsed and ignored. */
        p.parseGroup();
      }
      if (!MATRIX_ENVS[env] && env !== 'cases' && !ALIGNED_ENVS[env] && !GATHERED_ENVS[env]) {
        throw new Error('Unsupported environment ' + env);
      }
      /* Collect the body tokens up to the matching \end{env}. */
      var body = [];
      var depth = 1;
      var foundEnd = false;
      while (p.i < p.tokens.length) {
        var tok = p.peek();
        if (tok.t === 'cmd' && tok.v === 'begin') {
          depth++;
          body.push(p.next());
          continue;
        }
        if (tok.t === 'cmd' && tok.v === 'end') {
          /* Peek at the env name that follows. */
          p.next();
          var nm = null;
          if (p.peek() && p.peek().t === 'lbrace') {
            nm = p.parseGroup().source.trim();
          }
          if (depth === 1 && nm === env) { foundEnd = true; break; } /* matching end: stop */
          depth--;
          /* Not the matching end: put the tokens back into the body. */
          body.push({ t: 'cmd', v: 'end', raw: '\\end' });
          if (nm !== null) {
            body.push({ t: 'lbrace', raw: '{' });
            nm.split('').forEach(function (c) { body.push({ t: 'char', v: c, raw: c }); });
            body.push({ t: 'rbrace', raw: '}' });
          }
          continue;
        }
        body.push(p.next());
      }
      if (p.i >= p.tokens.length && !foundEnd) throw new Error('Missing \\end{' + env + '}');
      /* Split the body into rows (on \\) and cells (on &) at depth 0. */
      var rows = [];
      var row = [];
      var cell = [];
      var d = 0;
      body.forEach(function (t) {
        if (t.t === 'lbrace') d++;
        else if (t.t === 'rbrace') d--;
        if (d === 0 && t.t === 'break') { row.push(cell); rows.push(row); row = []; cell = []; }
        else if (d === 0 && t.t === 'amp') { row.push(cell); cell = []; }
        else cell.push(t);
      });
      row.push(cell);
      rows.push(row);
      function parseCell(cellTokens) {
        var sub = makeParser(cellTokens, p.display);
        return sub.parseSeq({}).nodes;
      }
      var parsedRows = rows.map(function (r) {
        return r.map(function (c) { return parseCell(c); });
      });
      /* Drop a trailing empty row (a final \\ leaves one). */
      while (parsedRows.length > 1) {
        var last = parsedRows[parsedRows.length - 1];
        var empty = last.every(function (c) { return c.length === 0; });
        if (empty) parsedRows.pop(); else break;
      }
      if (env === 'cases') return { kind: 'cases', rows: parsedRows };
      if (ALIGNED_ENVS[env]) return { kind: 'aligned', rows: parsedRows };
      if (GATHERED_ENVS[env]) return { kind: 'gathered', rows: parsedRows };
      return { kind: 'matrix', env: env, brackets: MATRIX_ENVS[env], rows: parsedRows };
    };

    return p;
  }

  /* ---- rendering: node -> HTML ---- */

  function nodesHTML(nodes, display) {
    return nodes.map(function (n) { return nodeHTML(n, display); }).join('');
  }

  function hasTall(nodes) {
    /* Does this subtree contain anything taller than a line (frac,
       sqrt, matrix, cases, aligned, display bigop)? Used to size
       \left( ... \right) delimiters. */
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i];
      if (!n) continue;
      if (n.kind === 'frac' || n.kind === 'binom' || n.kind === 'sqrt' ||
          n.kind === 'matrix' || n.kind === 'cases' || n.kind === 'aligned' ||
          n.kind === 'gathered' || n.kind === 'wide') return true;
      if (n.kind === 'script' || n.kind === 'bigop') {
        if (n.kind === 'bigop' && n.display) return true;
        if (hasTall([n.base]) || (n.sup && hasTall([n.sup])) || (n.sub && hasTall([n.sub]))) return true;
      }
      if (n.kind === 'group' && hasTall(n.nodes)) return true;
      if (n.kind === 'delim' && hasTall(n.inner)) return true;
      if (n.kind === 'over' && hasTall([n.body])) return true;
      if (n.kind === 'accent' && hasTall([n.body])) return true;
      if (n.kind === 'font' && hasTall(n.nodes)) return true;
      if (n.kind === 'color' && hasTall(n.nodes)) return true;
      if (n.kind === 'phantom' && hasTall([n.body])) return true;
    }
    return false;
  }

  function scriptsHTML(baseHTML, sup, sub, display) {
    /* Side scripts: a base with a stacked sup/sub column. */
    if (!sup && !sub) return baseHTML;
    var inner = '';
    if (sup) inner += '<span class="mx-sup">' + nodeHTML(sup, display) + '</span>';
    if (sub) inner += '<span class="mx-sub">' + nodeHTML(sub, display) + '</span>';
    var cls = 'mx-supsub' + (!sup ? ' mx-supsub--sub' : !sub ? ' mx-supsub--sup' : '');
    return '<span class="mx-scripted">' + baseHTML + '<span class="' + cls + '">' + inner + '</span></span>';
  }

  function nodeHTML(n, display) {
    switch (n.kind) {
      case 'run': {
        var cls = n.cls === 'var' ? 'mx-var' : n.cls === 'num' ? 'mx-num' :
          n.cls === 'bin' ? 'mx-bin' : n.cls === 'rel' ? 'mx-rel' :
          n.cls === 'open' ? 'mx-open' : n.cls === 'close' ? 'mx-close' :
          n.cls === 'punct' ? 'mx-punct' : n.cls === 'sym' ? 'mx-sym' : 'mx-ord';
        return '<span class="' + cls + '">' + esc(n.text) + '</span>';
      }
      case 'space': return ' ';
      case 'spacew': {
        var w = n.w === 'thin' ? '.18em' : n.w === 'med' ? '.28em' :
          n.w === 'thick' ? '.45em' : n.w === 'quad' ? '.9em' : '1.8em';
        return '<span class="mx-sp" style="width:' + w + '"></span>';
      }
      case 'break': return display ? '<br>' : ' ';
      case 'prime': return '<sup class="mx-prime">\u2032</sup>';
      case 'group': return nodesHTML(n.nodes, display);
      case 'text': return '<span class="mx-text">' + esc(n.text) + '</span>';
      case 'font': return fontHTML(n, display);
      case 'frac': {
        var dc = n.display ? ' mx-frac--display' : '';
        return '<span class="mx-frac' + dc + '"><span class="mx-frac-num">' + nodeHTML(n.num, display) +
          '</span><span class="mx-frac-den">' + nodeHTML(n.den, display) + '</span></span>';
      }
      case 'binom': {
        return '<span class="mx-binom"><span class="mx-open">(</span><span class="mx-frac"><span class="mx-frac-num">' +
          nodeHTML(n.num, display) + '</span><span class="mx-frac-den mx-frac-den--plain">' + nodeHTML(n.den, display) +
          '</span></span><span class="mx-close">)</span></span>';
      }
      case 'sqrt': {
        var idx = n.index ? '<span class="mx-root-index">' + nodesHTML(n.index, display) + '</span>' : '';
        return '<span class="mx-sqrt">' + idx + '<span class="mx-rad">\u221a</span><span class="mx-radicand">' +
          nodeHTML(n.body, display) + '</span></span>';
      }
      case 'func': {
        return '<span class="mx-fn">' + esc(n.name) + '</span>';
      }
      case 'bigop': {
        return '<span class="mx-bigop">' + esc(n.op) + '</span>';
      }
      case 'script': {
        var base = n.base;
        if (base.kind === 'bigop' && base.display && (n.sup || n.sub)) {
          var lim = '';
          if (n.sup) lim += '<span class="mx-lim">' + nodeHTML(n.sup, display) + '</span>';
          lim += '<span class="mx-bigop">' + esc(base.op) + '</span>';
          if (n.sub) lim += '<span class="mx-lim">' + nodeHTML(n.sub, display) + '</span>';
          return '<span class="mx-bigop-d">' + lim + '</span>';
        }
        if (base.kind === 'func' && base.limit && base.display && n.sub && !n.sup) {
          return '<span class="mx-limfunc"><span class="mx-fn">' + esc(base.name) + '</span>' +
            '<span class="mx-lim">' + nodeHTML(n.sub, display) + '</span></span>';
        }
        return scriptsHTML(nodeHTML(base, display), n.sup, n.sub, display);
      }
      case 'delim': {
        var tall = hasTall(n.inner);
        var size = n.size || (tall ? 1.9 : 1.25);
        var l = n.left ? '<span class="mx-delim" style="font-size:' + size + 'em">' + esc(n.left.glyph) + '</span>' : '';
        var r = n.right ? '<span class="mx-delim" style="font-size:' + size + 'em">' + esc(n.right.glyph) + '</span>' : '';
        return '<span class="mx-delimwrap">' + l + '<span class="mx-delim-inner">' + nodesHTML(n.inner, display) + '</span>' + r + '</span>';
      }
      case 'delimsize': {
        if (!n.delim) return '';
        return '<span class="mx-delim" style="font-size:' + n.size + 'em">' + esc(n.delim.glyph) + '</span>';
      }
      case 'matrix': return matrixHTML(n, display);
      case 'cases': {
        var rows = n.rows.map(function (r) {
          return '<span class="mx-cases-row">' + r.map(function (c) {
            return '<span class="mx-cell">' + nodesHTML(c, display) + '</span>';
          }).join('<span class="mx-cell-gap"></span>') + '</span>';
        }).join('');
        return '<span class="mx-cases"><span class="mx-cases-brace">{</span><span class="mx-cases-rows">' + rows + '</span></span>';
      }
      case 'aligned':
      case 'gathered': {
        var cols = 0;
        n.rows.forEach(function (r) { cols = Math.max(cols, r.length); });
        var cells = '';
        n.rows.forEach(function (r) {
          r.forEach(function (c) {
            cells += '<span class="mx-cell' + (n.kind === 'gathered' ? ' mx-cell--center' : '') + '">' + nodesHTML(c, display) + '</span>';
          });
          for (var i = r.length; i < cols; i++) cells += '<span class="mx-cell"></span>';
        });
        return '<span class="mx-grid" style="grid-template-columns:repeat(' + Math.max(cols, 1) + ',auto)">' + cells + '</span>';
      }
      case 'accent': {
        /* Simple atom: append the combining mark to its text. */
        var body = n.body;
        if (body.kind === 'run' && body.text.length <= 2) {
          return '<span class="mx-var">' + esc(body.text + n.mark) + '</span>';
        }
        var glyph = { '\u20d7': '\u2192', '\u0302': '\u02c6', '\u0305': '\u00af', '\u0307': '\u02d9',
          '\u0308': '\u00a8', '\u0303': '\u02dc', '\u0301': '\u00b4', '\u0300': '`',
          '\u0306': '\u02d8', '\u030c': '\u02c7', '\u030a': '\u02da' }[n.mark] || '\u02c6';
        return '<span class="mx-accent"><span class="mx-accent-glyph">' + glyph + '</span>' + nodeHTML(body, display) + '</span>';
      }
      case 'wide': {
        var g2 = WIDE_ACCENTS[n.mode];
        if (n.mode === 'underbrace') {
          return '<span class="mx-underbrace"><span>' + nodeHTML(n.body, display) + '</span><span class="mx-wide-glyph">' + g2 + '</span></span>';
        }
        return '<span class="mx-overbrace"><span class="mx-wide-glyph">' + g2 + '</span><span>' + nodeHTML(n.body, display) + '</span></span>';
      }
      case 'over': {
        var oc = n.mode === 'overline' ? 'mx-over' : n.mode === 'underline' ? 'mx-under' :
          n.mode === 'boxed' ? 'mx-boxed' : 'mx-cancel';
        return '<span class="' + oc + '">' + nodeHTML(n.body, display) + '</span>';
      }
      case 'color': {
        var col = n.color;
        var safe = /^[a-zA-Z]+$/.test(col) || /^#[0-9a-fA-F]{3,8}$/.test(col) ? col : '';
        return safe
          ? '<span style="color:' + esc(safe) + '">' + nodesHTML(n.nodes, display) + '</span>'
          : nodesHTML(n.nodes, display);
      }
      case 'phantom': {
        return '<span class="mx-phantom">' + nodeHTML(n.body, display) + '</span>';
      }
      case 'xarrow': {
        var ag = n.dir === 'left' ? '\u27f5' : '\u27f6';
        return '<span class="mx-xarrow"><span class="mx-xarrow-label">' + nodesHTML(n.label, display) +
          '</span><span class="mx-xarrow-glyph">' + ag + '</span></span>';
      }
      default:
        return '';
    }
  }

  function fontHTML(n, display) {
    /* \mathbb / \mathcal map single letters to Unicode; the rest render
       the group's nodes with a font class. */
    if (n.font === 'mathbb' || n.font === 'mathcal') {
      var map = n.font === 'mathbb' ? BLACKBOARD : SCRIPT;
      var out = '';
      var src = n.source || '';
      var used = false;
      for (var i = 0; i < src.length; i++) {
        var ch = src[i];
        if (map[ch]) { out += map[ch]; used = true; }
        else if (/[a-zA-Z]/.test(ch)) { out += ch; used = true; }
        else if (/[0-9]/.test(ch)) { out += ch; used = true; }
      }
      if (used) return '<span class="mx-ord">' + esc(out) + '</span>';
    }
    var cls = n.font === 'mathbf' ? 'mx-bold' : n.font === 'mathrm' ? 'mx-text' :
      n.font === 'mathit' ? 'mx-var' : n.font === 'mathtt' ? 'mx-mono' : 'mx-var';
    return '<span class="' + cls + '">' + nodesHTML(n.nodes, display) + '</span>';
  }

  function matrixHTML(n, display) {
    var cols = 0;
    n.rows.forEach(function (r) { cols = Math.max(cols, r.length); });
    var cells = '';
    n.rows.forEach(function (r) {
      r.forEach(function (c) {
        cells += '<span class="mx-cell">' + nodesHTML(c, display) + '</span>';
      });
      for (var i = r.length; i < cols; i++) cells += '<span class="mx-cell"></span>';
    });
    var lb = n.brackets[0];
    var rb = n.brackets[1];
    var left = '', right = '';
    if (lb === '(' || lb === '[') {
      left = '<span class="mx-bracket mx-bracket--' + (lb === '(' ? 'round' : 'square') + ' mx-bracket--left"></span>';
      right = '<span class="mx-bracket mx-bracket--' + (rb === ')' ? 'round' : 'square') + ' mx-bracket--right"></span>';
    } else if (lb === '|' || lb === '\u2016') {
      left = '<span class="mx-bracket mx-bracket--bar"></span>';
      right = '<span class="mx-bracket mx-bracket--bar"></span>';
    }
    var small = n.env === 'smallmatrix' ? ' mx-matrix--small' : '';
    return '<span class="mx-matrix' + small + '">' + left +
      '<span class="mx-grid" style="grid-template-columns:repeat(' + Math.max(cols, 1) + ',auto)">' + cells + '</span>' + right + '</span>';
  }

  /* ---- public API ---- */

  /* Render one math string (without the $ delimiters). Returns the
     HTML string, or null when the LaTeX is invalid. */
  function renderMath(tex, displayMode) {
    var src = String(tex == null ? '' : tex);
    if (!src.trim()) return null;
    try {
      var tokens = tokenize(src);
      var parser = makeParser(tokens, displayMode);
      var seq = parser.parseSeq({});
      if (parser.i < tokens.length) throw new Error('Trailing tokens in math');
      var inner = nodesHTML(seq.nodes, !!displayMode);
      if (displayMode) return '<span class="mx-display">' + inner + '</span>';
      return '<span class="mx">' + inner + '</span>';
    } catch (e) {
      return null;
    }
  }

  /* Does this $...$ content look like math, not money or prose?
     Guards "$5 and $10" (no math characters, plain words with spaces)
     while accepting "$x$", "$E = mc^2$" and "$a b$". */
  function looksLikeMath(s) {
    var t = s.trim();
    if (!t) return false;
    if (/[\\^_{}=+\-*/<>\[\]()|]/.test(t)) return true;
    if (/[\u221a\u222b\u2211\u220f\u03c0\u221e\u2192\u2190\u2264\u2265\u2260\u00b1\u00d7\u00f7\u22c5\u03b5\u03b4\u03b8\u03bb\u03b1-\u03c9\u0391-\u03a9\u2202\u2207\u2208\u2209\u2282\u222a\u2229\u2205\u2200\u2203\u00ac\u2227\u2228]/.test(t)) return true;
    if (!/\s/.test(t)) return true; /* a single token: x, 5, E=mc^2 (has = anyway) */
    if (/^([a-zA-Z]\s+)+[a-zA-Z]$/.test(t)) return true; /* "a b", "x y z" */
    return false;
  }

  /* Escape the text, replacing $...$ and $$...$$ spans with typeset
     math. A span that fails to parse is left as raw escaped text. */
  function renderMathInText(text) {
    var s = String(text == null ? '' : text);
    var out = '';
    var i = 0;
    while (i < s.length) {
      var d = s.indexOf('$$', i);
      var m = s.indexOf('$', i);
      if (d === -1 && m === -1) { out += esc(s.slice(i)); break; }
      var isDisplay = d !== -1 && (m === -1 || d <= m);
      if (isDisplay) {
        var close = s.indexOf('$$', d + 2);
        if (close === -1) { out += esc(s.slice(i)); break; }
        var inner = s.slice(d + 2, close);
        out += esc(s.slice(i, d));
        if (inner.trim() === '') { out += esc(s.slice(d, close + 2)); }
        else {
          var html = renderMath(inner, true);
          out += html !== null ? html : esc(s.slice(d, close + 2));
        }
        i = close + 2;
      } else {
        var nl = s.indexOf('\n', m + 1);
        var close2 = s.indexOf('$', m + 1);
        if (close2 === -1 || (nl !== -1 && close2 > nl)) {
          out += esc(s.slice(i, m + 1));
          i = m + 1;
          continue;
        }
        var inner2 = s.slice(m + 1, close2);
        if (inner2.trim() === '' || !looksLikeMath(inner2)) {
          out += esc(s.slice(i, m + 1));
          i = m + 1;
          continue;
        }
        out += esc(s.slice(i, m));
        var html2 = renderMath(inner2, false);
        out += html2 !== null ? html2 : esc(s.slice(m, close2 + 1));
        i = close2 + 1;
      }
    }
    return out;
  }

  /* True when the text contains at least one math span. */
  function containsMath(text) {
    var s = String(text == null ? '' : text);
    var i = 0;
    while (i < s.length) {
      var d = s.indexOf('$$', i);
      var m = s.indexOf('$', i);
      if (d === -1 && m === -1) return false;
      var isDisplay = d !== -1 && (m === -1 || d <= m);
      if (isDisplay) {
        var close = s.indexOf('$$', d + 2);
        if (close === -1) return false;
        if (s.slice(d + 2, close).trim() !== '') return true;
        i = close + 2;
      } else {
        var nl = s.indexOf('\n', m + 1);
        var close2 = s.indexOf('$', m + 1);
        if (close2 === -1 || (nl !== -1 && close2 > nl)) return false;
        var inner2 = s.slice(m + 1, close2);
        if (inner2.trim() !== '' && looksLikeMath(inner2)) return true;
        i = m + 1;
      }
    }
    return false;
  }

  return {
    renderMath: renderMath,
    renderMathInText: renderMathInText,
    containsMath: containsMath,
    looksLikeMath: looksLikeMath
  };
});
