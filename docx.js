/* CramKit .docx — a small dependency-free Word reader (no mammoth).
 *
 * Why hand-rolled, not mammoth.js: the VM's shell has no network
 * egress, and mammoth.browser.min.js is ~600 KB / 3443 lines, far too
 * big to reconstruct through the text fetcher. A .docx file is a ZIP
 * of XML, so this module reads it directly: a tiny ZIP reader (stored
 * + deflate, via the browser's DecompressionStream), the main document
 * located through _rels/.rels, and a hand-written XML parser (so the
 * same code runs in Node tests, where DOMParser does not exist).
 *
 * API (UMD, like engine.js):
 *   extractText(arrayBuffer|Uint8Array) -> Promise<string>
 *     Paragraphs in document order, one per line; tables as one line
 *     per row with cells joined by " | "; list paragraphs get their
 *     marker ("• " for bullets, "1. " / "a. " / "i. " for numbered
 *     lists, resolved through styles.xml + numbering.xml).
 *     Rejects with a plain Error when the file is not a
 *     readable .docx (not a ZIP, no main document, bad XML).
 *
 * Limits: main document only (no headers/footers/footnotes), no
 * numbering text (a numbered list reads as "• " items), no images,
 * no tracked-change or field-code text. Word's .doc (old binary
 * format) is not a ZIP and is rejected with a clear message.
 */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory();
  } else {
    root.CramKitDocx = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ---- little-endian readers ---- */
  function u16(b, o) { return b[o] | (b[o + 1] << 8); }
  function u32(b, o) {
    return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
  }

  /* ---- inflate (deflate-raw) via the platform stream ---- */
  function inflateRaw(bytes) {
    return new Promise(function (resolve, reject) {
      if (typeof DecompressionStream === 'undefined') {
        reject(new Error('This browser cannot inflate .docx files (no DecompressionStream)'));
        return;
      }
      var ds;
      try { ds = new DecompressionStream('deflate-raw'); }
      catch (e) { reject(e); return; }
      var reader = ds.readable.getReader();
      var writer = ds.writable.getWriter();
      var chunks = [];
      var total = 0;
      var settled = false;
      function done(err, out) {
        if (settled) return;
        settled = true;
        try { reader.cancel(); } catch (e) { /* already closed */ }
        try { writer.abort(); } catch (e) { /* already closed */ }
        if (err) reject(err); else resolve(out);
      }
      (function pump() {
        reader.read().then(function (r) {
          if (r.done) {
            var out = new Uint8Array(total);
            var off = 0;
            chunks.forEach(function (c) { out.set(c, off); off += c.length; });
            done(null, out);
          } else {
            chunks.push(r.value);
            total += r.value.length;
            pump();
          }
        }, function (err) { done(err); });
      })();
      writer.write(bytes).then(function () { return writer.close(); }).catch(function (err) { done(err); });
    });
  }

  /* ---- ZIP ---- */
  /* Find the End Of Central Directory record and return the central
     directory {offset, count}. */
  function findCentralDirectory(bytes) {
    var size = bytes.length;
    if (size < 22) throw new Error('Not a .docx file (too small to be a ZIP)');
    var start = Math.max(0, size - 65557);
    for (var i = size - 22; i >= start; i--) {
      if (u32(bytes, i) !== 0x06054b50) continue;
      var commentLen = u16(bytes, i + 20);
      if (i + 22 + commentLen !== size) continue;
      var count = u16(bytes, i + 10);
      var cdSize = u32(bytes, i + 12);
      var cdOffset = u32(bytes, i + 16);
      if (cdOffset === 0xffffffff || cdSize === 0xffffffff || count === 0xffff) {
        throw new Error('ZIP64 .docx files are not supported');
      }
      return { offset: cdOffset, count: count };
    }
    /* A .doc (old binary Word) is not a ZIP at all. */
    if (bytes[0] === 0xd0 && bytes[1] === 0xcf) {
      throw new Error('This is an old .doc file, not .docx — save it as .docx in Word and try again');
    }
    throw new Error('Not a .docx file (no ZIP directory found)');
  }

  /* Read the central directory into a map: name -> entry. */
  function readCentralDirectory(bytes, cd) {
    var entries = {};
    var p = cd.offset;
    for (var n = 0; n < cd.count; n++) {
      if (p + 46 > bytes.length || u32(bytes, p) !== 0x02014b50) {
        throw new Error('Corrupt .docx file (bad ZIP directory)');
      }
      var method = u16(bytes, p + 10);
      var compSize = u32(bytes, p + 20);
      var nameLen = u16(bytes, p + 28);
      var extraLen = u16(bytes, p + 30);
      var commentLen = u16(bytes, p + 32);
      var localOffset = u32(bytes, p + 42);
      var name = utf8Decode(bytes.subarray(p + 46, p + 46 + nameLen));
      if (compSize === 0xffffffff || localOffset === 0xffffffff) {
        throw new Error('ZIP64 .docx files are not supported');
      }
      entries[name] = { name: name, method: method, compSize: compSize, localOffset: localOffset };
      p += 46 + nameLen + extraLen + commentLen;
    }
    return entries;
  }

  function utf8Decode(bytes) {
    if (typeof TextDecoder !== 'undefined') {
      return new TextDecoder('utf-8').decode(bytes);
    }
    /* Fallback for very old environments: ASCII-safe path. */
    var s = '';
    for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return s;
  }

  /* Read one entry's bytes (stored or deflated). */
  function readEntry(bytes, entry) {
    var p = entry.localOffset;
    if (p + 30 > bytes.length || u32(bytes, p) !== 0x04034b50) {
      throw new Error('Corrupt .docx file (bad local file header for ' + entry.name + ')');
    }
    var nameLen = u16(bytes, p + 26);
    var extraLen = u16(bytes, p + 28);
    var dataStart = p + 30 + nameLen + extraLen;
    var dataEnd = dataStart + entry.compSize;
    if (dataEnd > bytes.length) throw new Error('Corrupt .docx file (truncated entry ' + entry.name + ')');
    var data = bytes.subarray(dataStart, dataEnd);
    if (entry.method === 0) return Promise.resolve(new Uint8Array(data));
    if (entry.method === 8) return inflateRaw(data);
    return Promise.reject(new Error('Unsupported compression method ' + entry.method + ' in ' + entry.name));
  }

  /* ---- minimal XML parser ----
     Node: {tag, attrs, children} or {tag:'#text', text}. Throws on
     malformed XML. Handles elements, attributes, self-closing tags,
     comments, processing instructions, CDATA and entity references. */
  function decodeEntities(s) {
    return s.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, function (m, e) {
      if (e === 'amp') return '&';
      if (e === 'lt') return '<';
      if (e === 'gt') return '>';
      if (e === 'quot') return '"';
      if (e === 'apos') return "'";
      if (e.charAt(0) === '#') {
        var code = e.charAt(1) === 'x' || e.charAt(1) === 'X'
          ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return isNaN(code) ? m : String.fromCodePoint(code);
      }
      return m;
    });
  }

  function parseXml(xml) {
    var root = { tag: '#root', attrs: {}, children: [] };
    var stack = [root];
    var i = 0;
    var len = xml.length;
    function top() { return stack[stack.length - 1]; }
    function addText(raw) {
      if (!raw) return;
      top().children.push({ tag: '#text', text: decodeEntities(raw) });
    }
    while (i < len) {
      var lt = xml.indexOf('<', i);
      if (lt === -1) { addText(xml.slice(i)); break; }
      if (lt > i) addText(xml.slice(i, lt));
      if (xml.slice(lt, lt + 4) === '<!--') {
        var ce = xml.indexOf('-->', lt + 4);
        if (ce === -1) throw new Error('Unclosed XML comment');
        i = ce + 3;
        continue;
      }
      if (xml.slice(lt, lt + 9) === '<![CDATA[') {
        var cd = xml.indexOf(']]>', lt + 9);
        if (cd === -1) throw new Error('Unclosed CDATA section');
        top().children.push({ tag: '#text', text: xml.slice(lt + 9, cd) });
        i = cd + 3;
        continue;
      }
      if (xml.slice(lt, lt + 2) === '<?' || xml.slice(lt, lt + 2) === '<!') {
        var gt = xml.indexOf('>', lt + 2);
        if (gt === -1) throw new Error('Unclosed XML declaration');
        i = gt + 1;
        continue;
      }
      if (xml.slice(lt, lt + 2) === '</') {
        var ge = xml.indexOf('>', lt + 2);
        if (ge === -1) throw new Error('Unclosed XML end tag');
        var name = xml.slice(lt + 2, ge).trim();
        if (stack.length <= 1 || top().tag !== name) {
          throw new Error('Mismatched XML end tag: ' + name);
        }
        stack.pop();
        i = ge + 1;
        continue;
      }
      /* Start tag (possibly self-closing). */
      var gt2 = xml.indexOf('>', lt + 1);
      if (gt2 === -1) throw new Error('Unclosed XML start tag');
      var inside = xml.slice(lt + 1, gt2);
      var selfClosing = /\/\s*$/.test(inside);
      if (selfClosing) inside = inside.replace(/\/\s*$/, '');
      var m = inside.match(/^\s*([^\s\/>]+)/);
      if (!m) throw new Error('Bad XML start tag');
      var tag = m[1];
      var attrs = {};
      var attrRe = /([A-Za-z_][\w.:-]*)\s*=\s*("([^"]*)"|'([^']*)')/g;
      var am;
      while ((am = attrRe.exec(inside)) !== null) {
        attrs[am[1]] = decodeEntities(am[3] !== undefined ? am[3] : am[4]);
      }
      var node = { tag: tag, attrs: attrs, children: [] };
      top().children.push(node);
      if (!selfClosing) stack.push(node);
      i = gt2 + 1;
    }
    if (stack.length !== 1) throw new Error('Unclosed XML element: ' + top().tag);
    return root;
  }

  function findFirst(node, tag) {
    if (node.tag === tag) return node;
    var kids = node.children || [];
    for (var i = 0; i < kids.length; i++) {
      var found = findFirst(kids[i], tag);
      if (found) return found;
    }
    return null;
  }
  function child(node, tag) {
    var kids = node.children || [];
    for (var i = 0; i < kids.length; i++) {
      if (kids[i].tag === tag) return kids[i];
    }
    return null;
  }
  function textOf(node) {
    var out = '';
    (node.children || []).forEach(function (c) {
      if (c.tag === '#text') out += c.text;
      else out += textOf(c);
    });
    return out;
  }

  /* ---- Word document -> plain text ---- */
  var SKIP_SUBTREE = { 'w:del': 1, 'w:moveFrom': 1, 'w:moveTo': 1 };
  var SKIP_TEXT = { 'w:instrText': 1, 'w:delText': 1 };

  /* Text of one paragraph: w:t runs in order, tabs, line breaks.
     Hyperlinks, smart tags and insertions are walked through;
     field codes and deleted text are skipped. */
  function paragraphText(p) {
    var parts = [];
    function walk(node) {
      if (SKIP_SUBTREE[node.tag]) return;
      if (node.tag === 'w:t') { parts.push(textOf(node)); return; }
      if (node.tag === 'w:tab') { parts.push('\t'); return; }
      if (node.tag === 'w:br' || node.tag === 'w:cr') { parts.push('\n'); return; }
      if (node.tag === 'w:noBreakHyphen') { parts.push('-'); return; }
      if (SKIP_TEXT[node.tag]) return;
      (node.children || []).forEach(walk);
    }
    walk(p);
    return parts.join('');
  }

  /* ---- list numbering ----
     Word stores a list paragraph's number in two places: the paragraph
     may carry <w:numPr> itself, or (as python-docx and Word's built-in
     "List Bullet" / "List Number" styles do) only a <w:pStyle>, with
     the <w:numPr> living on the style in word/styles.xml. The number
     format lives in word/numbering.xml (numId -> abstractNum -> level
     -> numFmt). buildNumbering resolves all three, so a bullet list
     reads as "• ..." and a numbered list as "1. ...", "2. ...". When
     the format cannot be resolved, a list paragraph still gets "• ".
     When there is no numbering information at all, paragraphs are
     left unmarked. */
  function toLetter(n, upper) {
    var s = '';
    while (n > 0) { var r = (n - 1) % 26; s = String.fromCharCode((upper ? 65 : 97) + r) + s; n = Math.floor((n - 1) / 26); }
    return s || (upper ? 'A' : 'a');
  }
  function toRoman(n) {
    var table = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'],
      [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
    var s = '';
    table.forEach(function (pair) {
      while (n >= pair[0]) { s += pair[1]; n -= pair[0]; }
    });
    return s || 'I';
  }

  function buildNumbering(stylesXml, numberingXml) {
    var counters = {};
    var styleNum = {};   /* styleId -> numId (via its own or a basedOn style) */
    var styleBase = {};  /* styleId -> basedOn styleId */
    var numToAbstract = {};  /* numId -> abstractNumId */
    var abstractLvls = {};   /* abstractNumId -> {ilvl: {fmt, start}} */
    function attrVal(node, name) {
      var v = node.attrs && node.attrs[name];
      return v === undefined ? null : v;
    }
    try {
      if (stylesXml) {
        var styles = parseXml(stylesXml);
        (function walk(node) {
          if (node.tag === 'w:style') {
            var id = attrVal(node, 'w:styleId');
            if (id) {
              var pPr = child(node, 'w:pPr');
              var numPr = pPr && child(pPr, 'w:numPr');
              var numId = numPr && child(numPr, 'w:numId');
              if (numId) styleNum[id] = attrVal(numId, 'w:val');
              var basedOn = child(node, 'w:basedOn');
              if (basedOn) styleBase[id] = attrVal(basedOn, 'w:val');
            }
          }
          (node.children || []).forEach(walk);
        })(styles);
      }
    } catch (e) { /* styles unreadable: lists fall back to the marker */ }
    try {
      if (numberingXml) {
        var numbering = parseXml(numberingXml);
        (function walk2(node) {
          if (node.tag === 'w:num') {
            var numId = attrVal(node, 'w:numId');
            var abs = child(node, 'w:abstractNumId');
            if (numId && abs) numToAbstract[numId] = attrVal(abs, 'w:val');
          }
          if (node.tag === 'w:abstractNum') {
            var absId = attrVal(node, 'w:abstractNumId');
            var lvls = {};
            (node.children || []).forEach(function (lvl) {
              if (lvl.tag !== 'w:lvl') return;
              var ilvl = parseInt(attrVal(lvl, 'w:ilvl') || '0', 10) || 0;
              var fmt = child(lvl, 'w:numFmt');
              var start = child(lvl, 'w:start');
              lvls[ilvl] = {
                fmt: fmt ? attrVal(fmt, 'w:val') : 'bullet',
                start: start ? parseInt(attrVal(start, 'w:val') || '1', 10) || 1 : 1
              };
            });
            if (absId) abstractLvls[absId] = lvls;
          }
          (node.children || []).forEach(walk2);
        })(numbering);
      }
    } catch (e) { /* numbering unreadable: lists fall back to the marker */ }
    function styleNumId(styleId, seen) {
      seen = seen || {};
      if (!styleId || seen[styleId]) return null;
      seen[styleId] = true;
      if (styleNum[styleId] !== undefined) return styleNum[styleId];
      return styleNumId(styleBase[styleId], seen);
    }
    function numFmtFor(numId, ilvl) {
      var absId = numToAbstract[numId];
      if (absId === undefined) return null;
      var lvls = abstractLvls[absId];
      if (!lvls) return null;
      return lvls[ilvl] || lvls[0] || null;
    }
    return {
      markerFor: function (p) {
        var pPr = child(p, 'w:pPr');
        if (!pPr) return '';
        var numId = null;
        var ilvl = 0;
        var numPr = child(pPr, 'w:numPr');
        if (numPr) {
          var nid = child(numPr, 'w:numId');
          if (nid) numId = attrVal(nid, 'w:val');
          var il = child(numPr, 'w:ilvl');
          if (il) ilvl = parseInt(attrVal(il, 'w:val') || '0', 10) || 0;
        }
        if (numId === null) {
          var pStyle = child(pPr, 'w:pStyle');
          if (pStyle) numId = styleNumId(attrVal(pStyle, 'w:val'));
        }
        if (numId === null) return '';
        var fmt = numFmtFor(numId, ilvl);
        if (!fmt) return '\u2022 ';
        if (fmt.fmt === 'bullet') return '\u2022 ';
        var key = numId + ':' + ilvl;
        var n = (counters[key] || (fmt.start || 1) - 1) + 1;
        counters[key] = n;
        if (fmt.fmt === 'decimal') return n + '. ';
        if (fmt.fmt === 'lowerLetter') return toLetter(n, false) + '. ';
        if (fmt.fmt === 'upperLetter') return toLetter(n, true) + '. ';
        if (fmt.fmt === 'lowerRoman') return toRoman(n).toLowerCase() + '. ';
        if (fmt.fmt === 'upperRoman') return toRoman(n) + '. ';
        return '\u2022 ';
      }
    };
  }

  /* Text of one table cell: its paragraphs joined with a space. */
  function cellText(tc) {
    var bits = [];
    (tc.children || []).forEach(function (c) {
      if (c.tag === 'w:p') {
        var t = paragraphText(c).replace(/\s+/g, ' ').trim();
        if (t) bits.push(t);
      } else if (c.tag === 'w:tbl') {
        var sub = tableLines(c);
        if (sub.length) bits.push(sub.join(' / '));
      }
    });
    return bits.join(' ');
  }

  function tableLines(tbl) {
    var lines = [];
    (tbl.children || []).forEach(function (tr) {
      if (tr.tag !== 'w:tr') return;
      var cells = [];
      (tr.children || []).forEach(function (tc) {
        if (tc.tag === 'w:tc') cells.push(cellText(tc));
      });
      var line = cells.join(' | ').replace(/\s+/g, ' ').trim();
      if (line) lines.push(line);
    });
    return lines;
  }

  /* Walk the body in document order, emitting one line per paragraph
     and one line per table row. `numbering` (from buildNumbering) is
     optional; without it, list paragraphs are left unmarked. */
  function documentText(docXml, numbering) {
    var doc = parseXml(docXml);
    var body = findFirst(doc, 'w:body');
    if (!body) throw new Error('No document body found in word/document.xml');
    var lines = [];
    function emit(node) {
      if (node.tag === 'w:p') {
        var t = paragraphText(node).replace(/ {2,}/g, ' ').trim();
        if (!t) return;
        var marker = numbering ? numbering.markerFor(node) : '';
        lines.push(marker + t);
        return;
      }
      if (node.tag === 'w:tbl') {
        tableLines(node).forEach(function (l) { lines.push(l); });
        return;
      }
      if (node.tag === 'w:tr') {
        tableLines({ children: [node] }).forEach(function (l) { lines.push(l); });
        return;
      }
      if (node.tag === 'w:sdt') {
        var content = child(node, 'w:sdtContent');
        if (content) (content.children || []).forEach(emit);
        return;
      }
      (node.children || []).forEach(emit);
    }
    (body.children || []).forEach(emit);
    /* Collapse runs of blank lines (paragraph breaks are kept as
       single line breaks; the engine splits sentences per line). */
    var out = [];
    lines.forEach(function (l) {
      var t = l.replace(/\s*\n\s*/g, '\n').trim();
      if (t) out.push(t);
    });
    return out.join('\n');
  }

  /* Where is the main document? _rels/.rels points at it; fall back
     to the conventional word/document.xml. */
  function mainDocumentPath(entries, bytes) {
    var rels = entries['_rels/.rels'];
    if (!rels) return Promise.resolve('word/document.xml');
    return readEntry(bytes, rels).then(function (data) {
      var xml = utf8Decode(data);
      try {
        var doc = parseXml(xml);
        var found = null;
        (function walk(node) {
          if (found) return;
          if (node.tag === 'Relationship' && node.attrs &&
              /\/officeDocument$/.test(node.attrs.Type || '')) {
            found = node.attrs.Target;
            return;
          }
          (node.children || []).forEach(walk);
        })(doc);
        if (found) {
          var target = found.replace(/^\//, '');
          if (target.indexOf('word/') !== 0 && target.indexOf('/') === -1) target = 'word/' + target;
          return target;
        }
      } catch (e) { /* malformed .rels: fall through to the default */ }
      return 'word/document.xml';
    }).catch(function () { return 'word/document.xml'; });
  }

  function extractText(data) {
    var bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
    var entries;
    try {
      entries = readCentralDirectory(bytes, findCentralDirectory(bytes));
    } catch (e) {
      return Promise.reject(e);
    }
    function readTextEntry(name) {
      var e = entries[name];
      if (!e) return Promise.resolve(null);
      return readEntry(bytes, e).then(utf8Decode).catch(function () { return null; });
    }
    return mainDocumentPath(entries, bytes).then(function (path) {
      var entry = entries[path] || entries['word/document.xml'];
      if (!entry) return Promise.reject(new Error('No Word document found inside this .docx file'));
      return Promise.all([
        readEntry(bytes, entry),
        readTextEntry('word/styles.xml'),
        readTextEntry('word/numbering.xml')
      ]);
    }).then(function (parts) {
      var numbering = buildNumbering(parts[1], parts[2]);
      return documentText(utf8Decode(parts[0]), numbering);
    });
  }

  return {
    extractText: extractText,
    /* Exposed for tests: the XML parser and the document walker. */
    _parseXml: parseXml,
    _documentText: documentText
  };
});
