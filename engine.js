/* CramKit engine — offline study-material analysis.
 * Pure functions, no network, no dependencies. Works in the browser
 * and in Node (UMD export) so the same code can be unit-tested.
 */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory();
  } else {
    root.CramKitEngine = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var STOPWORDS = new Set(('a,an,the,and,or,but,if,then,else,when,while,of,at,by,for,with,about,into,through,after,over,between,out,against,during,without,before,under,around,among,within,upon,per,via,is,are,was,were,be,been,being,have,has,had,having,do,does,did,doing,would,should,could,ought,i,you,he,she,it,we,they,them,his,her,its,our,their,this,that,these,those,am,an,are,as,at,be,by,for,from,in,into,of,on,onto,to,too,very,can,cannot,could,may,might,must,shall,should,will,would,not,no,yes,so,such,than,then,there,here,what,which,who,whom,whose,why,how,all,any,both,each,few,more,most,other,some,only,own,same,also,just,like,than,now,one,two,first,second,also,however,therefore,thus,example,note,often,usually,always,never,sometimes,generally,typically,however,although,though,despite,even,still,yet,already,ever,never,always,well,let,lets,us,used,using,use,uses,used,make,makes,made,making,take,takes,took,taking,give,gives,gave,given,get,gets,got,getting,go,goes,went,going,come,comes,came,see,sees,saw,seen,know,knows,knew,known,think,thinks,thought,say,says,said,tell,tells,told,ask,asks,asked,need,needs,needed,want,wants,wanted,find,finds,found,work,works,worked,show,shows,showed,shown,include,includes,included,using,based,called,known,using,used,call,called,name,named,means,mean,refers,refer,defined,define,means,term,terms,concept,concepts,chapter,section,page,figure,table,part,unit,lesson,course,class,student,students,teacher,exam,test,question,answer,problem,problems,homework,assignment,lecture,notes,material,materials,topic,topics,idea,ideas,way,ways,thing,things,etc,eg,ie,vs,et,al,written,write,near,close,place').split(','));

  var ABBREV = ['e.g', 'i.e', 'etc', 'Dr', 'Mr', 'Mrs', 'Ms', 'Prof', 'U.S', 'U.K', 'vs', 'No', 'Fig', 'Eq', 'Sec', 'Ch', 'approx', 'ca'];

  function cleanText(text) {
    return (text || '').replace(/\r\n?/g, '\n').replace(/[ \t]+/g, ' ').trim();
  }

  function splitSentences(text) {
    text = cleanText(text);
    var out = [];
    // Split line by line first so headings never merge with the next sentence.
    text.split('\n').forEach(function (line) {
      line = line.trim();
      if (!line) return;
      var protectedLine = line;
      ABBREV.forEach(function (a, i) {
        protectedLine = protectedLine.split(a + '.').join(a + '§' + i + '§');
      });
      protectedLine = protectedLine.replace(/(\d)\.(\d)/g, '$1§D§$2');
      protectedLine.split(/(?<=[.!?])\s+(?=[A-Z0-9"“\(\[])/).forEach(function (p) {
        var s = p;
        ABBREV.forEach(function (a, i) { s = s.split(a + '§' + i + '§').join(a + '.'); });
        s = s.replace(/§D§/g, '.');
        s = s.trim();
        if (s.length > 1) out.push(s);
      });
    });
    return out;
  }

  function wordsOf(text) {
    return (text.toLowerCase().match(/[a-z][a-z0-9'-]*/g) || []);
  }

  function titleCase(s) {
    return s.replace(/\b\w/g, function (c) { return c.toUpperCase(); });
  }

  /* ---- LaTeX stripping (for keyword extraction only) ----
   * Concept chips must be real topic words, never LaTeX command names
   * ("frac", "pmatrix", "end", "det", "int", ...). Math spans are
   * removed entirely before tokenising; formulas are extracted
   * separately from the raw text and are untouched by this.
   */
  function stripMath(text) {
    var s = text || '';
    s = s.replace(/\$\$[\s\S]*?\$\$/g, ' ');        // display $$...$$
    s = s.replace(/\\\[[\s\S]*?\\\]/g, ' ');        // display \[...\]
    s = s.replace(/\\\([\s\S]*?\\\)/g, ' ');        // inline \(...\)
    s = s.replace(/\$[^$\n]{1,200}\$/g, ' ');       // inline $...$
    s = s.replace(/\\(begin|end)\{[^}]*\}/g, ' ');  // \begin{pmatrix} / \end{...}
    s = s.replace(/\\[a-zA-Z]+/g, ' ');             // stray \frac \sum \int ...
    return s;
  }

  /* ---- keyword / concept extraction ---- */
  function extractKeywords(text, topN) {
    topN = topN || 14;
    text = stripMath(text);
    var counts = {};
    var phrases = {};
    var sentences = splitSentences(text);

    sentences.forEach(function (sent) {
      var ws = wordsOf(sent);
      ws.forEach(function (w) {
        if (w.length > 2 && !STOPWORDS.has(w)) counts[w] = (counts[w] || 0) + 1;
      });
      // bigrams of consecutive content words
      for (var i = 0; i < ws.length - 1; i++) {
        var a = ws[i], b = ws[i + 1];
        if (!STOPWORDS.has(a) && !STOPWORDS.has(b) && a.length > 2 && b.length > 2) {
          var bg = a + ' ' + b;
          phrases[bg] = (phrases[bg] || 0) + 1;
        }
      }
      // Capitalised multi-word phrases in the original sentence
      var caps = sent.match(/\b[A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,2}\b/g) || [];
      caps.forEach(function (c) {
        var key = c.toLowerCase();
        if (!/^(the|a|an|this|that|in|on|for|of)\b/i.test(key)) phrases[key] = (phrases[key] || 0) + 1;
      });
    });

    var scored = [];
    Object.keys(counts).forEach(function (w) {
      scored.push({ term: w, score: counts[w], kind: 'word' });
    });
    Object.keys(phrases).forEach(function (p) {
      if (phrases[p] >= 2) scored.push({ term: titleCase(p), score: phrases[p] * 1.6 + 0.5, kind: 'phrase' });
    });
    scored.sort(function (a, b) { return b.score - a.score || a.term.length - b.term.length; });

    // de-duplicate: drop a single word if it is part of a higher-ranked phrase
    var chosen = [];
    scored.forEach(function (s) {
      if (chosen.length >= topN) return;
      var dup = chosen.some(function (c) {
        return c.term.toLowerCase().indexOf(s.term.toLowerCase()) !== -1 ||
               s.term.toLowerCase().indexOf(c.term.toLowerCase()) !== -1;
      });
      if (!dup) chosen.push(s);
    });
    return chosen.slice(0, topN).map(function (c) { return { term: c.term, count: Math.round(c.score * 10) / 10 }; });
  }

  /* ---- definition extraction ---- */
  function extractDefinitions(sentences) {
    var defs = [];
    var seen = {};
    var patterns = [
      // "Photosynthesis is the process by which ..."
      /^["“]?([A-Z][A-Za-z0-9 \-']{1,40}?)["”]?\s+(is|are|was|were|refers to|means|is defined as|can be defined as|states that|says that|describes|shows that)\s+(.+)$/,
      // "The term X means ..." / "X, known as Y, is ..."
      /^(?:the term|a term|the concept of)\s+["“]?([A-Za-z0-9 \-']{1,40}?)["”]?\s+(means|refers to|is|describes)\s+(.+)$/i,
      // "X: a long explanation"
      /^([A-Z][A-Za-z0-9 \-']{1,40}?):\s+([A-Z].{20,})$/,
      // "X — a long explanation" / "X - a long explanation"
      /^([A-Z][A-Za-z0-9 \-']{1,40}?)\s+[—–-]\s+([A-Z].{20,})$/
    ];
    sentences.forEach(function (sent) {
      if (sent.length < 25 || sent.length > 600) return;
      for (var i = 0; i < patterns.length; i++) {
        var m = sent.match(patterns[i]);
        if (!m) continue;
        var term = m[1].replace(/^(the|a|an)\s+/i, '').trim();
        var def = (m[3] || m[2] || '').trim();
        if (term.length < 2 || term.length > 45) break;
        if (def.length < 15) break;
        if (/^(it|this|that|there|they|he|she|we|you)\b/i.test(term)) break;
        var key = term.toLowerCase();
        if (seen[key]) break;
        seen[key] = true;
        // normalise the term's capitalisation
        term = term.split(' ').map(function (w, idx) {
          return (idx === 0 || w.length > 3) ? w.charAt(0).toUpperCase() + w.slice(1) : w;
        }).join(' ');
        defs.push({ term: term, definition: def.replace(/\s+$/, '').replace(/[.]+$/, '') + '.' });
        break;
      }
    });
    return defs;
  }

  /* ---- formula extraction ---- */
  function extractFormulas(text) {
    var found = [];
    var seen = {};
    function add(f) {
      var s = (f || '').replace(/\s+/g, ' ').trim().replace(/[.,;:\s]+$/, '');
      if (s.length < 3 || s.length > 160) return;
      var k = s.toLowerCase();
      if (!seen[k]) { seen[k] = true; found.push({ formula: s, context: '' }); }
    }
    // LaTeX $...$ spans anywhere
    var latex = text.match(/\$[^$\n]{3,120}\$/g) || [];
    latex.forEach(add);
    var sentences = splitSentences(text);
    var patterns = [
      /\blim\b[^\n=,;]{0,40}?=\s*[^\s,;.!?]{1,40}/,                       // lim x→a f(x) = L
      /\|[^|\n]{2,60}\|\s*[<>]\s*[^,;.!?\n]{1,60}/,                    // |f(x) − L| < ε
      /[A-Za-z][A-Za-z0-9]*\([^)\n]{0,30}\)\s*=\s*[A-Za-z0-9()^+\-*/.]{1,30}/, // f(c) = N
      /\b[A-Za-z]\s*=\s*[A-Za-z0-9()^+\-*/.]{1,30}/,                   // x = 0, E = mc^2
      /\d*\s*(?:[A-Z][a-z]?\d*)+(?:\s*\+\s*\d*\s*(?:[A-Z][a-z]?\d*)+)+\s*→\s*[^\n.!?]{1,80}/ // 6CO2 + 6H2O → C6H12O6 + 6O2
    ];
    sentences.forEach(function (sent) {
      patterns.forEach(function (re) {
        var m = sent.match(re);
        if (m) add(m[0]);
      });
    });
    // Whole short lines that are equations (e.g. a line that is just a formula)
    cleanText(text).split('\n').forEach(function (line) {
      var l = line.trim();
      if (l.length >= 3 && l.length <= 160 && l.indexOf('=') !== -1 &&
          /[=<>+\-*/^√∫∑Δδθλπ→←±×÷]|lim|sin|cos|log|ln|dx|dy|f\(x\)|CO2|H2O|ATP/i.test(l)) {
        add(l);
      }
    });
    return found.slice(0, 12);
  }

  /* ---- summary ---- */
  function summarize(sentences, keywords, defs, n) {
    n = n || 5;
    var kwSet = {};
    keywords.forEach(function (k) { kwSet[k.term.toLowerCase()] = true; });
    var defTerms = defs.map(function (d) { return d.term.toLowerCase(); });
    var scored = sentences.map(function (s, idx) {
      var score = 0;
      var low = s.toLowerCase();
      Object.keys(kwSet).forEach(function (k) {
        var re = new RegExp('\\b' + k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'g');
        var hits = (low.match(re) || []).length;
        score += hits * 2;
      });
      defTerms.forEach(function (t) { if (low.indexOf(t) !== -1) score += 1.5; });
      if (idx < 3) score += 0.5;
      if (/^(in summary|overall|therefore|in conclusion|the key|importantly)\b/i.test(s)) score += 2;
      if (s.length < 40) score -= 2;
      if (s.length > 320) score -= 1;
      return { sentence: s, score: score, idx: idx };
    });
    scored.sort(function (a, b) { return b.score - a.score; });
    return scored.slice(0, n).sort(function (a, b) { return a.idx - b.idx; }).map(function (x) { return x.sentence; });
  }

  /* ---- quiz building ---- */
  function shuffle(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function shortDef(d, maxLen) {
    maxLen = maxLen || 150;
    return d.length > maxLen ? d.slice(0, maxLen - 3).replace(/\s+\S*$/, '') + '...' : d;
  }

  function buildQuiz(definitions, keywords, sentences, count) {
    count = count || 8;
    var questions = [];
    var defs = shuffle(definitions.slice());
    var terms = definitions.map(function (d) { return d.term; });
    var kwTerms = keywords.map(function (k) { return k.term; });
    var pool = terms.concat(kwTerms.filter(function (t) { return terms.indexOf(t) === -1; }));

    function distractors(correct, n, from) {
      var cands = shuffle(from.filter(function (t) { return t.toLowerCase() !== correct.toLowerCase(); }));
      return cands.slice(0, n);
    }

    // Type A: "Which best describes TERM?" — options are definitions
    defs.forEach(function (d, i) {
      if (questions.length >= count) return;
      if (i % 2 === 0) {
        var others = distractors(d.definition, 3, definitions.map(function (x) { return x.definition; }));
        if (others.length < 3) return;
        questions.push({
          type: 'mcq-describe',
          term: d.term,
          question: 'Which of the following best describes "' + d.term + '"?',
          options: shuffle([shortDef(d.definition)].concat(others.map(function (o) { return shortDef(o); }))),
          answer: shortDef(d.definition),
          explanation: d.term + ': ' + d.definition
        });
      } else {
        // Type B: "Which term is defined as: DEF?"
        var otherTerms = distractors(d.term, 3, terms);
        if (otherTerms.length < 3) return;
        questions.push({
          type: 'mcq-term',
          term: d.term,
          question: 'Which term is defined as: "' + shortDef(d.definition, 180) + '"?',
          options: shuffle([d.term].concat(otherTerms)),
          answer: d.term,
          explanation: d.term + ': ' + d.definition
        });
      }
    });

    // Type C: fill in the blank from a definition sentence
    var blankCount = 0;
    sentences.forEach(function (s) {
      if (questions.length >= count || blankCount >= 3) return;
      var hit = null;
      defs.forEach(function (d) {
        if (!hit && s.toLowerCase().indexOf(d.term.toLowerCase()) !== -1 && s.length > 40 && s.length < 280) hit = d;
      });
      if (!hit) return;
      var opts = distractors(hit.term, 3, pool);
      if (opts.length < 3) return;
      var blanked = s.replace(new RegExp(hit.term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), '_____');
      questions.push({
        type: 'fill-blank',
        term: hit.term,
        question: 'Fill in the blank: ' + blanked,
        options: shuffle([hit.term].concat(opts)),
        answer: hit.term,
        explanation: 'The missing term is "' + hit.term + '". ' + hit.definition
      });
      blankCount++;
    });

    // Type D: true / false
    var tfCount = 0;
    shuffle(defs.slice()).forEach(function (d) {
      if (questions.length >= count || tfCount >= 2) return;
      var isTrue = tfCount % 2 === 0;
      var statement;
      if (isTrue) {
        statement = d.term + ' — ' + d.definition;
      } else {
        var swap = distractors(d.term, 1, terms)[0];
        if (!swap) return;
        statement = swap + ' — ' + d.definition;
      }
      questions.push({
        type: 'true-false',
        term: d.term,
        question: 'True or false: ' + statement,
        options: ['True', 'False'],
        answer: isTrue ? 'True' : 'False',
        explanation: isTrue ? 'Correct — ' + d.definition : 'False. The definition belongs to "' + d.term + '", not the term shown.'
      });
      tfCount++;
    });

    return shuffle(questions).slice(0, count);
  }

  /* ---- full pipeline ---- */
  function analyze(text) {
    text = cleanText(text);
    var sentences = splitSentences(text);
    var keywords = extractKeywords(text, 14);
    var definitions = extractDefinitions(sentences);
    var formulas = extractFormulas(text);
    var summary = summarize(sentences, keywords, definitions, 5);
    // key concepts with one example sentence each
    var concepts = keywords.slice(0, 10).map(function (k) {
      var ex = '';
      for (var i = 0; i < sentences.length; i++) {
        if (sentences[i].toLowerCase().indexOf(k.term.toLowerCase()) !== -1) { ex = sentences[i]; break; }
      }
      return { term: k.term, count: k.count, example: ex };
    });
    return {
      wordCount: wordsOf(stripMath(text)).length,
      sentenceCount: sentences.length,
      keywords: keywords,
      concepts: concepts,
      definitions: definitions,
      formulas: formulas,
      summary: summary,
      quiz: buildQuiz(definitions, keywords, sentences, 8)
    };
  }

  return {
    cleanText: cleanText,
    stripMath: stripMath,
    splitSentences: splitSentences,
    extractKeywords: extractKeywords,
    extractDefinitions: extractDefinitions,
    extractFormulas: extractFormulas,
    summarize: summarize,
    buildQuiz: buildQuiz,
    analyze: analyze
  };
});
