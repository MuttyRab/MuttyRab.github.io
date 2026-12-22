/* GUI Hub Message Records: reads message exports in the browser and lays them out as one numbered PDF + CSV index.
   Nothing is uploaded. Every message in a source is kept in its original order; text is never edited. */
(function () {
  'use strict';
  var CDN = 'https://cdn.jsdelivr.net/npm/';
  var LIB = { pdf: CDN + 'pdf-lib@1.17.1/dist/pdf-lib.min.js', fontkit: CDN + '@pdf-lib/fontkit@1.1.1/dist/fontkit.umd.min.js', zip: CDN + 'jszip@3.10.1/dist/jszip.min.js', sql: CDN + 'sql.js@1.10.3/dist/sql-wasm.js', wasm: CDN + 'sql.js@1.10.3/dist/sql-wasm.wasm', mail: CDN + 'postal-mime@4.2.1/+esm', reg: CDN + '@expo-google-fonts/noto-sans@0.2.3/NotoSans_400Regular.ttf', bold: CDN + '@expo-google-fonts/noto-sans@0.2.3/NotoSans_700Bold.ttf' };
  var loaded = {};
  function script(u) { return loaded[u] || (loaded[u] = new Promise(function (ok, no) { var t = document.createElement('script'); t.src = u; t.onload = ok; t.onerror = function () { delete loaded[u]; no(new Error('Could not load a part of this page. Check your connection and try again.')); }; document.head.appendChild(t); })); }
  async function bytes(u) { var r = await fetch(u); if (!r.ok) throw new Error('Could not load the PDF font. Check your connection and try again.'); return r.arrayBuffer(); }
  async function sha256(buf) { var h = await crypto.subtle.digest('SHA-256', buf); return Array.from(new Uint8Array(h)).map(function (b) { return ('0' + b.toString(16)).slice(-2); }).join(''); }
  var base = function (p) { return String(p).replace(/^.*[\\/]/, ''); };
  var pad = function (n, w) { n = String(n); while (n.length < w) n = '0' + n; return n; };
  function stamp(ts) { var d = new Date(ts); return isNaN(d) ? '' : d.getFullYear() + '-' + pad(d.getMonth() + 1, 2) + '-' + pad(d.getDate(), 2) + ' ' + pad(d.getHours(), 2) + ':' + pad(d.getMinutes(), 2) + ':' + pad(d.getSeconds(), 2); }
  var dayOf = function (ts) { return stamp(ts).slice(0, 10); };

  /* ---------- WhatsApp ---------- */
  var DT = '(\\d{1,4}[./-]\\d{1,2}[./-]\\d{1,4}),? (\\d{1,2}[:.]\\d{2}(?:[:.]\\d{2})?(?:\\s?[APap]\\.?\\s?[Mm]\\.?)?)';
  var IOS = new RegExp('^\\[' + DT + '\\] ([^:]{1,80}?): ([\\s\\S]*)$'), AND = new RegExp('^' + DT + ' [-–] ([^:]{1,80}?): ([\\s\\S]*)$'), SYS = new RegExp('^(?:\\[' + DT + '\\] |' + DT + ' [-–] )([\\s\\S]*)$');
  /* 03/04/25 can be 3 April or March 4. Look at every date in the chat; only call it sure when one reading is impossible. */
  function dateOrder(dates) {
    var a = 0, b = 0, y = false;
    dates.forEach(function (d) { var p = d.split(/[./-]/).map(Number); if (String(d.split(/[./-]/)[0]).length === 4) y = true; else { if (p[0] > 12) a++; if (p[1] > 12) b++; } });
    return y ? { order: 'ymd', sure: true } : a && !b ? { order: 'dmy', sure: true } : b && !a ? { order: 'mdy', sure: true } : { order: 'dmy', sure: false };
  }
  function parseDate(d, t, order) {
    var p = d.split(/[./-]/).map(Number), y, m, da; if (order === 'ymd') { y = p[0]; m = p[1]; da = p[2]; } else if (order === 'mdy') { m = p[0]; da = p[1]; y = p[2]; } else { da = p[0]; m = p[1]; y = p[2]; }
    if (y < 100) y += 2000; var q = t.match(/(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?/), h = +q[1], ap = t.match(/([ap])\.?\s?m/i); if (ap) { h = h % 12; if (/p/i.test(ap[1])) h += 12; }
    return m > 12 || da > 31 ? NaN : new Date(y, m - 1, da, h, +q[2], +(q[3] || 0)).getTime();
  }
  function whatsapp(txt, media, name) {
    var clean = txt.replace(/[\u200e\u200f\u202a-\u202e\ufeff]/g, '').replace(/[\u202f\u00a0]/g, ' '), msgs = [], cur = null;
    clean.split(/\r?\n/).forEach(function (l) {
      var m = l.match(IOS) || l.match(AND); if (m) { cur = { d: m[1], t: m[2], who: m[3].trim(), text: m[4], att: [] }; msgs.push(cur); return; }
      var s = l.match(SYS); if (s) { cur = { d: s[1] || s[3], t: s[2] || s[4], who: '', text: s[5], att: [] }; msgs.push(cur); return; }
      if (cur) cur.text += '\n' + l;
    });
    if (!msgs.length) return null;
    var o = dateOrder(msgs.map(function (m) { return m.d; }));
    msgs.forEach(function (m) {
      m.text = m.text.replace(/\s+$/, ''); m.when = m.d + ' ' + m.t; m.raw = [m.d, m.t];
      var a = m.text.match(/<attached: ([^>]+)>/), b = !a && m.text.match(/^(\S[^\n]*?\.\w{2,4})\s*\((?:file attached|archivo adjunto|arquivo anexado|fichier joint|Datei angehängt|file allegato|bestand bijgevoegd)\)/i), f = (a || b || [])[1];
      if (f) { f = f.trim(); m.att.push({ name: f, get: media[base(f)] || null }); m.text = m.text.replace((a || b)[0], '').trim(); }
    });
    return { kind: 'WhatsApp export', name: name, msgs: msgs, order: o.order, sure: o.sure, setOrder: function (x) { this.order = x; this.msgs.forEach(function (m) { m.ts = parseDate(m.raw[0], m.raw[1], x); }); return this; }, notes: ['Dates and times are printed exactly as WhatsApp exported them.'] }.setOrder(o.order);
  }

  /* ---------- iMessage / SMS database (chat.db, sms.db) ---------- */
  var td = new TextDecoder();
  function fromBody(b) { /* text inside an NSAttributedString typedstream */
    if (!b || !b.length) return ''; var i = -1, k; for (k = 0; k < b.length - 8; k++) if (b[k] === 78 && b[k + 1] === 83 && b[k + 2] === 83 && b[k + 3] === 116 && b[k + 4] === 114 && b[k + 5] === 105 && b[k + 6] === 110 && b[k + 7] === 103) { i = k + 8; break; }
    if (i < 0) return ''; var e = Math.min(b.length, i + 12); while (i < e && b[i] !== 43) i++; if (i >= e) return ''; i++; var n = b[i++];
    if (n === 0x81) { n = b[i] | (b[i + 1] << 8); i += 2; } else if (n === 0x82) { n = b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24); i += 4; } return td.decode(b.slice(i, i + n));
  }
  async function imessage(buf, fname) {
    await script(LIB.sql); var SQL = await initSqlJs({ locateFile: function () { return LIB.wasm; } });
    buf = buf.slice(0); var wal = buf[18] === 2 || buf[19] === 2; if (wal) { buf[18] = 1; buf[19] = 1; } /* our copy only: sql.js cannot open a write-ahead-log database */
    var db = new SQL.Database(buf); function q(s) { var r = db.exec(s); if (!r.length) return []; return r[0].values.map(function (v) { var o = {}; r[0].columns.forEach(function (k, i) { o[k] = v[i]; }); return o; }); }
    var cols = {}; q('PRAGMA table_info(message)').forEach(function (r) { cols[r.name] = 1; }); if (!cols.text) throw new Error(fname + ' has no messages in it. Pick chat.db (Mac) or the 3d0d7e5f… file from an unencrypted iPhone backup.');
    var dn = q('PRAGMA table_info(chat)').some(function (r) { return r.name === 'display_name'; }), att = {}, out = [];
    try { q('SELECT j.message_id mid, a.transfer_name tn, a.filename fn FROM message_attachment_join j JOIN attachment a ON a.ROWID=j.attachment_id').forEach(function (r) { (att[r.mid] = att[r.mid] || []).push({ name: base(r.tn || r.fn || 'attachment'), get: null }); }); } catch (e) { /* older databases have no attachment tables */ }
    q('SELECT ROWID id, chat_identifier ci' + (dn ? ', display_name dn' : '') + ' FROM chat').forEach(function (c) {
      var hs = q('SELECT h.id hid FROM chat_handle_join j JOIN handle h ON h.ROWID=j.handle_id WHERE j.chat_id=' + (+c.id)).map(function (r) { return r.hid; }), react = 0, blank = 0, msgs = [];
      q('SELECT m.ROWID mid, m.text t, ' + (cols.attributedBody ? 'm.attributedBody' : 'NULL') + ' ab, m.date d, m.is_from_me me, h.id hid' + (cols.associated_message_type ? ', m.associated_message_type amt' : '') + ' FROM chat_message_join j JOIN message m ON m.ROWID=j.message_id LEFT JOIN handle h ON h.ROWID=m.handle_id WHERE j.chat_id=' + (+c.id) + ' ORDER BY m.date, m.ROWID').forEach(function (r) {
        if (r.amt && r.amt >= 1000) { react++; return; } var t = (r.t || fromBody(r.ab) || '').replace(/\ufffc/g, '').trim(), a = att[r.mid] || [], d = +r.d || 0; if (d > 1e11) d /= 1e9; var ts = (d + 978307200) * 1000;
        if (!t && !a.length) { blank++; t = '[no readable text in the database for this message]'; } msgs.push({ who: r.me ? 'Me' : (r.hid || c.ci), text: t, ts: ts, when: stamp(ts), att: a });
      });
      if (msgs.length) out.push({ kind: 'iMessage / SMS database', name: c.dn || (hs.length > 1 ? hs.join(', ') : c.ci) || 'Chat ' + c.id, msgs: msgs, sure: true, notes: ['“Me” is the owner of the device. Times are shown in this computer’s time zone (' + Intl.DateTimeFormat().resolvedOptions().timeZone + ').'].concat(react ? [react + ' reaction' + (react > 1 ? 's' : '') + ' (likes, hearts and similar) not listed.'] : [], blank ? [blank + ' message' + (blank > 1 ? 's have' : ' has') + ' no readable text in the database and ' + (blank > 1 ? 'are' : 'is') + ' marked as such.'] : [], wal ? ['Mac databases keep the newest messages in a separate chat.db-wal file, which is not read here. Restart the Mac before copying chat.db, and check that the last message below is the one you expect.'] : []) });
    }); db.close(); return out;
  }

  /* ---------- Android: SMS Backup & Restore XML ---------- */
  function b64(s) { var x = atob(s.replace(/\s+/g, '')), u = new Uint8Array(x.length); for (var i = 0; i < x.length; i++) u[i] = x.charCodeAt(i); return u; }
  function smsXml(txt, fname) {
    /* The app writes emoji as two numeric surrogates, which strict XML refuses. */
    txt = txt.replace(/&#(5[5-6]\d{3});&#(5[6-7]\d{3});/g, function (m, a, b) { a = +a; b = +b; return a >= 0xD800 && a < 0xDC00 && b >= 0xDC00 && b < 0xE000 ? String.fromCharCode(a, b) : m; });
    var x = new DOMParser().parseFromString(txt, 'text/xml'); if (x.querySelector('parsererror') || !x.querySelector('smses')) throw new Error(fname + ' is not an SMS Backup & Restore file.');
    var by = {}, zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    x.querySelectorAll('smses > sms, smses > mms').forEach(function (e) {
      var g = function (k) { var v = e.getAttribute(k); return v && v !== 'null' ? v : ''; }, addr = g('address'), nm = g('contact_name').replace(/^\(Unknown\)$/i, ''), label = nm ? nm + ' (' + addr + ')' : addr, ts = +g('date'), mms = e.tagName === 'mms', me = (mms ? g('msg_box') : g('type')) !== '1', text = g('body'), att = [], from = label;
      if (mms) { text = ''; e.querySelectorAll('part').forEach(function (p) { var ct = p.getAttribute('ct') || '', data = p.getAttribute('data'), n = p.getAttribute('cl') || p.getAttribute('name') || p.getAttribute('fn') || ct; if (ct === 'text/plain') text += (text ? '\n' : '') + (p.getAttribute('text') || ''); else if (ct !== 'application/smil') att.push({ name: n && n !== 'null' ? n : ct, mime: ct, get: data ? { async: async function () { return b64(data); } } : null }); });
        if (addr.indexOf('~') > 0) { var s = Array.from(e.querySelectorAll('addr')).filter(function (a) { return a.getAttribute('type') === '137'; })[0]; if (s) from = s.getAttribute('address'); } }
      (by[label || 'Unknown'] = by[label || 'Unknown'] || []).push({ who: me ? 'Me' : from || 'Unknown', text: text, ts: ts, when: stamp(ts), att: att });
    });
    return Object.keys(by).map(function (k) { return { kind: 'Android SMS/MMS backup', name: k, sure: true, msgs: by[k].map(function (m, i) { m.i = i; return m; }).sort(function (a, b) { return a.ts - b.ts || a.i - b.i; }), notes: ['“Me” is the owner of the phone. Times are shown in this computer’s time zone (' + zone + ').'] }; });
  }

  /* ---------- Email ---------- */
  function plain(h) { var d = new DOMParser().parseFromString(String(h).replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<(br|\/p|\/div|\/tr|\/li|\/h[1-6])[^>]*>/gi, '$&\n'), 'text/html'); return (d.body && d.body.textContent || '').replace(/\u00a0/g, ' ').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim(); }
  var ppl = function (a) { return (a || []).map(function (x) { return x.name ? x.name + ' <' + (x.address || '') + '>' : (x.address || ''); }).join(', '); };
  async function mailMsg(raw) {
    var PM = (await import(LIB.mail)).default, e = await new PM().parse(raw), ts = e.date ? Date.parse(e.date) : NaN, hd = ((e.headers || []).filter(function (h) { return h.key === 'date'; })[0] || {}).value;
    return { who: ppl(e.from ? [e.from] : []) || 'Unknown sender', head: [['To', ppl(e.to)], ['Cc', ppl(e.cc)], ['Subject', e.subject || '(no subject)']].filter(function (r) { return r[1]; }), text: e.text && e.text.trim() ? e.text.trim() : plain(e.html || ''), ts: ts, when: hd || (isNaN(ts) ? 'no date' : stamp(ts)),
      att: (e.attachments || []).map(function (a) { return { name: a.filename || a.mimeType || 'attachment', mime: a.mimeType, get: { async: async function () { return typeof a.content === 'string' ? new TextEncoder().encode(a.content) : new Uint8Array(a.content); } } }; }) };
  }
  var MAILNOTE = ['Dates are printed as written in each email’s own Date header. Email layout is reduced to its text; keep the original files for full headers.'];

  /* ---------- Read any supported file → { source, chats[] } ---------- */
  async function read(file, status) {
    status('Reading ' + file.name + '…'); var buf = new Uint8Array(await file.arrayBuffer()), src = { file: file.name, size: file.size, sha: await sha256(buf) }, n = file.name, chats, head = td.decode(buf.slice(0, 400));
    if (head.indexOf('SQLite format 3') === 0) chats = await imessage(buf, n);
    else if (buf[0] === 80 && buf[1] === 75) {
      await script(LIB.zip); var z = await JSZip.loadAsync(buf), all = Object.keys(z.files).filter(function (k) { return !z.files[k].dir && !/__MACOSX/.test(k); }), media = {}, c = null; all.forEach(function (k) { media[base(k)] = z.files[k]; });
      var txts = all.filter(function (k) { return /\.txt$/i.test(k); }).sort(function (a, b) { return (/_chat\.txt$|whatsapp/i.test(b) ? 1 : 0) - (/_chat\.txt$|whatsapp/i.test(a) ? 1 : 0); });
      for (var i = 0; i < txts.length && !c; i++) c = whatsapp(await z.files[txts[i]].async('string'), media, /_chat\.txt$/i.test(txts[i]) ? n.replace(/\.zip$/i, '') : base(txts[i]).replace(/\.txt$/i, ''));
      if (!c) throw new Error(n + ' has no WhatsApp chat in it. Export the chat from WhatsApp again and pick that ZIP.'); chats = [c];
    } else if (/<smses/.test(head) || /\.xml$/i.test(n)) chats = smsXml(td.decode(buf), n);
    else if (/\.(mbox|mbx)$/i.test(n) || /^From \S+/.test(head)) {
      /* split on bytes, so each email keeps its own character set */
      var cut = [0], ms = [], i2; for (i2 = 0; i2 < buf.length - 6; i2++) if (buf[i2] === 10 && buf[i2 + 1] === 70 && buf[i2 + 2] === 114 && buf[i2 + 3] === 111 && buf[i2 + 4] === 109 && buf[i2 + 5] === 32) cut.push(i2 + 1); cut.push(buf.length);
      for (var k = 0; k < cut.length - 1; k++) { var nl = buf.indexOf(10, cut[k]) + 1; if (!nl || nl >= cut[k + 1]) continue; if (k % 25 === 0) status('Reading email ' + (k + 1) + ' of ' + (cut.length - 1) + '…'); var mm = await mailMsg(buf.slice(nl, cut[k + 1])); mm.text = mm.text.replace(/^>(>*From )/gm, '$1'); ms.push(mm); }
      chats = [{ kind: 'Mailbox (MBOX)', name: n, sure: true, msgs: ms, notes: MAILNOTE }];
    } else if (/\.eml$/i.test(n) || /^(received|return-path|from|date|mime-version|delivered-to|subject|message-id|x-[\w-]+):/im.test(head)) chats = [{ kind: 'Email (EML)', name: n, sure: true, msgs: [await mailMsg(buf)], notes: MAILNOTE }];
    else { var w = whatsapp(td.decode(buf), {}, n.replace(/\.txt$/i, '')); if (!w) throw new Error(n + ' is not a type this page can read. Use a WhatsApp export (.zip or .txt), chat.db or sms.db, an SMS Backup & Restore .xml, or .eml/.mbox email.'); chats = [w]; }
    chats = chats.filter(function (x) { return x.msgs.length; }); if (!chats.length) throw new Error(n + ' has no messages in it.'); chats.forEach(function (x) { x.src = src; }); return { source: src, chats: chats };
  }

  /* ---------- Which messages go in ---------- */
  function select(chats, o) {
    var undated = 0, secs = chats.map(function (c) { return { chat: c, msgs: c.msgs.filter(function (m) { if (!o.from && !o.to) return true; if (isNaN(m.ts)) { undated++; return true; } var d = dayOf(m.ts); return (!o.from || d >= o.from) && (!o.to || d <= o.to); }) }; });
    return { secs: secs.filter(function (s) { return s.msgs.length; }), total: chats.reduce(function (n, c) { return n + c.msgs.length; }, 0), count: secs.reduce(function (n, s) { return n + s.msgs.length; }, 0), undated: undated };
  }

  /* ---------- PDF + CSV ---------- */
  async function build(chats, o, status) {
    status('Loading the PDF engine…'); await Promise.all([script(LIB.pdf), script(LIB.fontkit)]);
    var P = PDFLib, sel = select(chats, o), limit = o.limit || Infinity, preview = sel.count > limit; if (!sel.count) throw new Error('No messages fall in those dates.');
    var fr = await Promise.all([bytes(LIB.reg), bytes(LIB.bold)]), d = await P.PDFDocument.create(); d.registerFontkit(fontkit);
    var R = await d.embedFont(fr[0], { subset: false }), B = await d.embedFont(fr[1], { subset: false }), fk = fontkit.create(new Uint8Array(fr[0]));
    var W = o.paper === 'a4' ? 595.28 : 612, H = o.paper === 'a4' ? 841.89 : 792, M = 54, TOP = H - 60, BOT = 62, pg, y, ink = P.rgb(.07, .08, .1), grey = P.rgb(.36, .39, .45), hair = P.rgb(.82, .84, .87), cx = document.createElement('canvas').getContext('2d'), okCh = {}, pics = {}, made = new Date();
    function np() { pg = d.addPage([W, H]); y = TOP; }
    function covered(s) { for (var c of s) { var k = c.codePointAt(0); if (okCh[k] === undefined) okCh[k] = k < 32 || fk.hasGlyphForCodePoint(k); if (!okCh[k]) return false; } return true; }
    /* Complex scripts and emoji: the browser draws that line as a picture, so nothing is dropped or replaced. */
    var cssFont = function (f, s) { return (f === B ? '700 ' : '400 ') + s + 'px "Noto Sans",system-ui,-apple-system,"Segoe UI",Arial,sans-serif'; };
    function width(s, f, z) { if (covered(s)) return f.widthOfTextAtSize(s, z); cx.font = cssFont(f, z); return cx.measureText(s).width; }
    function wrap(t, f, z, mw) {
      var out = []; String(t).replace(/\t/g, '    ').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '').split('\n').forEach(function (par) {
        var line = ''; par.split(/(\s+)/).forEach(function (w) { if (width(line + w, f, z) > mw && line.trim()) { out.push(line.replace(/\s+$/, '')); line = w.replace(/^\s+/, ''); } else line += w;
          while (width(line, f, z) > mw) { var cs = Array.from(line), lo = 1, hi = cs.length; while (lo < hi) { var mid = (lo + hi + 1) >> 1; if (width(cs.slice(0, mid).join(''), f, z) <= mw) lo = mid; else hi = mid - 1; } out.push(cs.slice(0, lo).join('')); line = cs.slice(lo).join(''); if (cs.length <= 1) break; } }); out.push(line); }); return out;
    }
    async function put(s, x, yy, z, f, col) {
      if (!s) return; if (covered(s)) { pg.drawText(s, { x: x, y: yy, size: z, font: f, color: col || ink }); return; }
      var key = (f === B) + '|' + z + '|' + s, p = pics[key]; if (!p) { var S = 3, w = Math.ceil(width(s, f, z)) + 4, h = Math.ceil(z * 1.7), cv = document.createElement('canvas'); cv.width = w * S; cv.height = h * S; var g = cv.getContext('2d'); g.scale(S, S); g.font = cssFont(f, z); g.fillStyle = '#12141a'; g.textBaseline = 'alphabetic'; g.fillText(s, 1, z * 1.2); p = pics[key] = { im: await d.embedPng(await (await new Promise(function (r) { cv.toBlob(r, 'image/png'); })).arrayBuffer()), w: w, h: h }; }
      pg.drawImage(p.im, { x: x - 1, y: yy - (p.h - z * 1.2), width: p.w, height: p.h });
    }
    async function block(t, x, z, f, mw, col, lead) { for (var l of wrap(t, f, z, mw)) { if (y - z * lead < BOT) np(); y -= z * lead; await put(l, x, y, z, f, col); } }
    async function photo(a) {
      var u = await a.get.async('uint8array'), n = a.name + ' ' + (a.mime || ''); if (u[0] === 0xff && u[1] === 0xd8 || u[0] === 0x89 || /webp|gif|bmp/i.test(n)) {
        /* via canvas: honours the camera's rotation and keeps the PDF a sensible size */
        var bm = await createImageBitmap(new Blob([u]), { imageOrientation: 'from-image' }), s = Math.min(1, 1400 / Math.max(bm.width, bm.height)), cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(bm.width * s)); cv.height = Math.max(1, Math.round(bm.height * s)); var g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(bm, 0, 0, cv.width, cv.height); bm.close();
        return d.embedJpg(await (await new Promise(function (r) { cv.toBlob(r, 'image/jpeg', .85); })).arrayBuffer());
      } return null;
    }
    /* Messages first (page 2 on); the cover is filled in last because it reports what actually happened. */
    var cover = d.addPage([W, H]), rows = [], no = 0, photos = 0, missing = 0, people = {}, bad = 0, seen = [];
    for (var si = 0; si < sel.secs.length && no < limit; si++) {
      var sec = sel.secs[si], c = sec.chat; if (seen.indexOf(c.src) < 0) seen.push(c.src); np(); var tag = String.fromCharCode(65 + seen.indexOf(c.src) % 26);
      await block(c.name, M, 15, B, W - 2 * M, ink, 1.3); y -= 2; await block(c.kind + ' · source ' + tag + ' · ' + sec.msgs.length.toLocaleString('en-US') + ' message' + (sec.msgs.length === 1 ? '' : 's') + (preview ? ' (preview shows the first ' + limit + ')' : ''), M, 9, R, W - 2 * M, grey, 1.4); y -= 8; pg.drawLine({ start: { x: M, y: y }, end: { x: W - M, y: y }, thickness: .8, color: hair }); y -= 4;
      for (var m of sec.msgs) {
        if (no >= limit) break; no++; if (no % 100 === 1) { status('Laying out message ' + no.toLocaleString('en-US') + ' of ' + Math.min(limit, sel.count).toLocaleString('en-US') + '…'); await new Promise(function (r) { setTimeout(r); }); }
        var x = M + 46, mw = W - M - x; if (y < BOT + 46) np(); y -= 20; var startPage = d.getPageCount(); await put('#' + no, M, y, 8.5, B, grey);
        var wl = width(m.when, R, 8.5), whoL = wrap(m.who || 'System notice', B, 9.5, mw - wl - 12); await put(whoL[0], x, y, 9.5, B); await put(m.when, W - M - wl, y, 8.5, R, grey); for (var wi = 1; wi < whoL.length; wi++) { y -= 12.5; await put(whoL[wi], x, y, 9.5, B); }
        if (m.who) people[m.who] = (people[m.who] || 0) + 1; for (var h of m.head || []) await block(h[0] + ': ' + h[1], x, 8.5, R, mw, grey, 1.4);
        if (m.text) { y -= 1; await block(m.text, x, 10, R, mw, m.who ? ink : grey, 1.42); }
        for (var a of m.att) {
          var im = null, note = ''; if (!a.get) { if (c.kind !== 'iMessage / SMS database') { missing++; note = ' (file not in the export)'; } } else { try { im = await photo(a); } catch (e) { bad++; note = ' (picture could not be opened)'; } }
          await block('Attachment: ' + a.name + note, x, 8.5, R, mw, grey, 1.5); a.note = note; if (im) { var s = Math.min(1, 250 / im.width, 300 / im.height), iw = im.width * s, ih = im.height * s; if (y - ih - 6 < BOT) np(); y -= ih + 6; pg.drawImage(im, { x: x, y: y, width: iw, height: ih }); photos++; y -= 4; }
        }
        rows.push([no, startPage, tag, c.name, m.when, isNaN(m.ts) ? '' : stamp(m.ts), m.who || 'System notice', (m.head || []).filter(function (r) { return r[0] === 'Subject'; }).map(function (r) { return r[1]; })[0] || '', m.text, m.att.map(function (q) { return q.name + (q.note || ''); }).join('; ')]);
        y -= 7; if (y > BOT) pg.drawLine({ start: { x: x, y: y }, end: { x: W - M, y: y }, thickness: .4, color: hair });
      }
    }
    var bodyPages = d.getPageCount(); status('Writing the cover page…'); pg = cover; y = H - 84; var lx = M, vx = M + 118, vw = W - M - vx;
    async function row(k, v) { if (!v) return; if (y < BOT + 30) { pg = d.insertPage(d.getPages().indexOf(pg) + 1, [W, H]); y = TOP; } var y0 = y - 15; var ls = wrap(v, R, 10, vw); await put(k, lx, y0, 9.5, B, grey); for (var l of ls) { if (y < BOT + 15) { pg = d.insertPage(d.getPages().indexOf(pg) + 1, [W, H]); y = TOP; } y -= 15; await put(l, vx, y, 10, R); } y -= 5; }
    await block(o.title || 'Message record', M, 23, B, W - 2 * M, ink, 1.25); y -= 12; pg.drawLine({ start: { x: M, y: y }, end: { x: W - M, y: y }, thickness: 1.4, color: ink }); y -= 12;
    await row('Reference', o.ref); await row('Prepared by', o.by); await row('Made on', stamp(made) + ' (' + Intl.DateTimeFormat().resolvedOptions().timeZone + ')');
    await row('Messages', (preview ? 'PREVIEW: first ' + limit + ' of ' : '') + sel.count.toLocaleString('en-US') + (sel.count < sel.total ? ' selected, of ' + sel.total.toLocaleString('en-US') + ' in the chosen conversations' : ', every message in the chosen conversations'));
    await row('Date filter', o.from || o.to ? (o.from || 'start') + ' to ' + (o.to || 'end') + (sel.undated ? ' (' + sel.undated + ' without a readable date kept in)' : '') : 'None');
    var ps = Object.keys(people); await row('Senders', ps.slice(0, 20).map(function (p) { return p + ': ' + people[p]; }).join('\n') + (ps.length > 20 ? '\nand ' + (ps.length - 20) + ' more' : ''));
    await row('Pictures', photos + ' placed with their message' + (bad ? '; ' + bad + ' could not be opened' : '') + (missing ? '; ' + missing + ' attachment' + (missing > 1 ? 's' : '') + ' named in the chat but not in the export' : '')); y -= 6;
    for (var s2 = 0; s2 < seen.length; s2++) await row('Source ' + String.fromCharCode(65 + s2 % 26), seen[s2].file + '\n' + seen[s2].size.toLocaleString('en-US') + ' bytes\nSHA-256 ' + seen[s2].sha);
    y -= 4; var notes = []; sel.secs.forEach(function (s) { (s.chat.notes || []).forEach(function (n) { if (notes.indexOf(n) < 0) notes.push(n); }); if (s.chat.sure === false && (o.from || o.to)) notes.push('Dates in “' + s.chat.name + '” fit both day-first and month-first; they were read as ' + (s.chat.order === 'mdy' ? 'month first' : 'day first') + ', as chosen by the person who made this record.'); });
    await row('Notes', notes.concat(['This document is a formatted copy of the files listed above, made with GUI Hub Message Records (guihub.cc/records). It is not a certification that those files are complete or unaltered. Keep the original files.']).join('\n'));
    var pages = d.getPages(), n = pages.length, shift = n - bodyPages, prefix = String(o.prefix === undefined ? 'REC-' : o.prefix).replace(/[^\w .-]/g, ''), start = Math.max(1, Math.floor(+o.start) || 1);
    rows.forEach(function (r) { r[1] = prefix + pad(start + r[1] + shift - 1, 6); });
    pages.forEach(function (p, i) { pg = p; var t = prefix + pad(start + i, 6), f = 'Page ' + (i + 1) + ' of ' + n; [[f, M, R, grey], [t, W - M - width(t, B, 9), B, ink]].forEach(function (q) { p.drawText(q[0], { x: q[1], y: 32, size: 9, font: q[2], color: q[3] }); }); if (preview) { var w = 'Preview: first ' + limit + ' of ' + sel.count.toLocaleString('en-US') + ' messages'; p.drawText(w, { x: (W - R.widthOfTextAtSize(w, 9)) / 2, y: 32, size: 9, font: R, color: grey }); } });
    return { d: d, rows: rows, prefix: prefix, start: start, preview: preview, sel: sel, photos: photos, missing: missing, pages: n, made: made };
  }
  /* Spreadsheet index. A leading = + - @ would run as a formula in Excel, so those cells get an apostrophe. */
  function csv(r) {
    var q = function (v) { v = String(v); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return /[",\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    return new Blob(['\ufeff' + [['Message no.', 'Page stamp', 'Source', 'Conversation', 'Date as exported', 'Date (sortable)', 'Sender', 'Subject', 'Message', 'Attachments']].concat(r.rows).map(function (x) { return x.map(q).join(','); }).join('\r\n') + '\r\n'], { type: 'text/csv' });
  }
  window.GHRecords = { csv: csv, read: read, select: select, build: build, stamp: stamp, dayOf: dayOf };
})();
