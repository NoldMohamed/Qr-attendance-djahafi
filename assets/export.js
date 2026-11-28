/* التصدير والاستيراد: مواصفة وثيقة واحدة تُحوَّل إلى Excel وWord وPDF وطباعة.
   spec = { file, title, stats:[{l,v}], tables:[{title,cols:[{h,w,x,a}],rows,summary}], sign:{left,right} }
   a:"s" = محاذاة لبداية السطر (للأسماء)، غير ذلك = وسط */
(function () {
  "use strict";
  const CFG = window.APP_CONFIG;
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  /* ---------- ZIP (بدون ضغط) ---------- */
  const CRC = (() => { const t = new Uint32Array(256); for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[i] = c >>> 0; } return t; })();
  const crc32 = u8 => { let c = 0xFFFFFFFF; for (let i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  function zip(files, mime) {
    const enc = new TextEncoder(), parts = [], cd = [];
    const u16 = n => [n & 255, (n >>> 8) & 255], u32 = n => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255];
    let off = 0;
    for (const [name, data] of files) {
      const nm = enc.encode(name), body = typeof data === "string" ? enc.encode(data) : data, crc = crc32(body);
      const lh = new Uint8Array([0x50, 0x4b, 3, 4, 20, 0, 0, 8, 0, 0, 0, 0, 0x21, 0, ...u32(crc), ...u32(body.length), ...u32(body.length), ...u16(nm.length), 0, 0]);
      parts.push(lh, nm, body);
      cd.push(new Uint8Array([0x50, 0x4b, 1, 2, 20, 0, 20, 0, 0, 8, 0, 0, 0, 0, 0x21, 0, ...u32(crc), ...u32(body.length), ...u32(body.length), ...u16(nm.length), 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, ...u32(off)]), nm);
      off += lh.length + nm.length + body.length;
    }
    const cdSize = cd.reduce((a, b) => a + b.length, 0);
    const end = new Uint8Array([0x50, 0x4b, 5, 6, 0, 0, 0, 0, ...u16(files.length), ...u16(files.length), ...u32(cdSize), ...u32(off), 0, 0]);
    return new Blob([...parts, ...cd, end], { type: mime });
  }
  const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

  /* ---------- Excel ---------- */
  const colName = n => { let s = ""; for (; n >= 0; n = Math.floor(n / 26) - 1) s = String.fromCharCode(65 + (n % 26)) + s; return s; };
  function sheetXml(rows, styles, widths, filter) {
    const cols = widths ? `<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols>` : "";
    const width = Math.max(1, ...rows.map(r => r.length));
    const data = rows.map((r, ri) => `<row r="${ri + 1}">${r.map((v, ci) => {
      const ref = colName(ci) + (ri + 1), st = styles[ri] ? ` s="${styles[ri]}"` : "";
      return typeof v === "number" && isFinite(v) ? `<c r="${ref}"${st}><v>${v}</v></c>` : `<c r="${ref}" t="inlineStr"${st}><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
    }).join("")}</row>`).join("");
    const pane = filter ? '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>' : "";
    return `${XML}<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView rightToLeft="1" workbookViewId="0">${pane}</sheetView></sheetViews>${cols}<sheetData>${data}</sheetData>${filter ? `<autoFilter ref="A1:${colName(width - 1)}${rows.length}"/>` : ""}<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="portrait" fitToHeight="0"/></worksheet>`;
  }
  function xlsx(spec) {
    const sheets = [], used = new Set();
    const name = (n, i) => { let b = String(n || "ورقة " + (i + 1)).replace(/[\[\]:*?\/\\]/g, " ").trim().slice(0, 28) || "ورقة"; let k = b, j = 2; while (used.has(k)) k = b + " " + j++; used.add(k); return k; };
    const sumTables = spec.tables.filter(t => t.summary), listTables = spec.tables.filter(t => !t.summary);
    if (spec.stats || sumTables.length) {
      const rows = [], st = [];
      const push = (r, s = 0) => { rows.push(r); st.push(s); };
      CFG.school.top.forEach(l => push([l])); CFG.school.side.forEach(l => push([l])); push([]); push([spec.title]); push([]);
      (spec.stats || []).forEach(s => push([s.l, s.v], 2));
      sumTables.forEach(t => { push([]); if (t.title) push([t.title]); push(t.cols.map(c => c.h), 1); t.rows.forEach(r => push(r, 2)); });
      if (spec.sign && spec.sign.left) { push([]); push(["المشرف", spec.sign.left.replace(/^المشرف:\s*/, "")]); }
      sheets.push({ name: name("الملخص", 0), xml: sheetXml(rows, st, [34, 14, 14, 14], false) });
    }
    listTables.forEach((t, i) => {
      const rows = [t.cols.map(c => c.h), ...t.rows], st = rows.map((_, ri) => ri === 0 ? 1 : 2);
      sheets.push({ name: name(t.sheet || t.title, i + 1), xml: sheetXml(rows, st, t.cols.map(c => c.x || 14), true) });
    });
    const ct = XML + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' + sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("") + "</Types>";
    const styles = XML + '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Tahoma"/></font><font><b/><sz val="11"/><name val="Tahoma"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE5E5E5"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FF000000"/></left><right style="thin"><color rgb="FF000000"/></right><top style="thin"><color rgb="FF000000"/></top><bottom style="thin"><color rgb="FF000000"/></bottom><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"><alignment horizontal="center" vertical="center"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1"><alignment vertical="center"/></xf></cellXfs></styleSheet>';
    return zip([
      ["[Content_Types].xml", ct],
      ["_rels/.rels", XML + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
      ["xl/_rels/workbook.xml.rels", XML + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId0" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' + sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("") + "</Relationships>"],
      ["xl/workbook.xml", XML + '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' + sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("") + "</sheets></workbook>"],
      ["xl/styles.xml", styles],
      ...sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, s.xml])
    ], "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  }

  /* ---------- Word ---------- */
  function docx(spec) {
    const run = (t, o = {}) => `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/>${o.b ? "<w:b/><w:bCs/>" : ""}<w:sz w:val="${o.s || 22}"/><w:szCs w:val="${o.s || 22}"/><w:rtl/></w:rPr><w:t xml:space="preserve">${esc(t)}</w:t></w:r>`;
    const para = (t, o = {}) => `<w:p><w:pPr><w:bidi/><w:spacing w:before="${o.sp ?? 40}" w:after="${o.sp ?? 40}"/>${o.j ? `<w:jc w:val="${o.j}"/>` : ""}</w:pPr>${run(t, o)}</w:p>`;
    const table = (head, rows, widths, o = {}) => {
      const total = widths.reduce((a, b) => a + b, 0);
      const borders = ["top", "left", "bottom", "right", "insideH", "insideV"].map(k => `<w:${k} w:val="${o.noBorder ? "none" : "single"}" w:sz="${o.noBorder ? 0 : 8}" w:color="000000"/>`).join("");
      const cell = (t, i, isHead, a) => `<w:tc><w:tcPr><w:tcW w:w="${widths[i]}" w:type="dxa"/>${isHead ? '<w:shd w:val="clear" w:color="auto" w:fill="E5E5E5"/>' : ""}</w:tcPr>${para(String(t), { b: isHead || o.bold, s: o.size || 19, sp: o.pad || 30, j: a === "s" && !isHead ? "" : "center" })}</w:tc>`;
      const all = head ? [head, ...rows] : rows;
      return `<w:tbl><w:tblPr><w:tblW w:w="${total}" w:type="dxa"/><w:bidiVisual/><w:tblBorders>${borders}</w:tblBorders><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>${widths.map(w => `<w:gridCol w:w="${w}"/>`).join("")}</w:tblGrid>${all.map((r, ri) => `<w:tr>${head && ri === 0 ? "<w:trPr><w:tblHeader/></w:trPr>" : ""}${r.map((t, i) => cell(t, i, head && ri === 0, o.aligns && o.aligns[i])).join("")}</w:tr>`).join("")}</w:tbl>`;
    };
    const TOTAL = 10206;
    let body = "";
    CFG.school.top.forEach(l => body += para(l, { b: 1, s: 24, j: "center", sp: 20 }));
    CFG.school.side.forEach(l => body += para(l, { b: 1, s: 22, sp: 20 }));
    body += para(spec.title, { b: 1, s: 32, j: "center", sp: 140 });
    if (spec.stats) body += table(null, [spec.stats.map(s => s.l), spec.stats.map(s => String(s.v))], spec.stats.map(() => Math.floor(TOTAL / spec.stats.length)), { bold: 1, size: 22, pad: 90 }) + para("", { sp: 60 });
    spec.tables.forEach(t => {
      const sum = t.cols.reduce((a, c) => a + c.w, 0), widths = t.cols.map(c => Math.round(c.w / sum * TOTAL));
      if (t.title) body += para(t.title, { b: 1, s: 26, sp: 120 });
      body += table(t.cols.map(c => c.h), t.rows, widths, { aligns: t.cols.map(c => c.a) }) + para("", { sp: 80 });
    });
    if (spec.sign) body += para("", { sp: 100 }) + table(null, [[spec.sign.left || "", spec.sign.right || ""]], [5100, 5100], { noBorder: 1, bold: 1, size: 22, pad: 140 });
    const doc = XML + `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="900" w:right="850" w:bottom="900" w:left="850" w:header="500" w:footer="500"/><w:bidi/></w:sectPr></w:body></w:document>`;
    return zip([
      ["[Content_Types].xml", XML + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'],
      ["_rels/.rels", XML + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'],
      ["word/document.xml", doc]
    ], "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
  }

  /* ---------- PDF (صفحات مرسومة على canvas ثم JPEG داخل PDF) ---------- */
  async function pdf(spec) {
    try { await Promise.all([document.fonts.load("700 20px Cairo"), document.fonts.load("500 16px Cairo")]); } catch (e) { /* الخط الاحتياطي */ }
    const W = 1240, H = 1754, R = 1168, L = 72, CW = R - L, FONT = (px, b) => `${b ? "700 " : "500 "}${px}px Cairo,Tahoma,"Segoe UI",Arial,sans-serif`;
    const pages = [];
    let cv, cx, y;
    const text = (t, x, yy, align, px, b, maxW) => {
      let size = px; cx.font = FONT(size, b); t = String(t);
      if (maxW) { while (cx.measureText(t).width > maxW && size > 11) { size--; cx.font = FONT(size, b); } if (cx.measureText(t).width > maxW) { while (t.length > 1 && cx.measureText(t + "…").width > maxW) t = t.slice(0, -1); t += "…"; } }
      cx.textAlign = align; cx.fillText(t, x, yy);
    };
    const box = (x, yy, w, h, fill, lw = 2) => { if (fill) { cx.fillStyle = fill; cx.fillRect(x, yy, w, h); cx.fillStyle = "#000"; } cx.lineWidth = lw; cx.strokeRect(x, yy, w, h); };
    const flush = () => {
      if (!cv) return;
      cx.lineWidth = 1.5; cx.beginPath(); cx.moveTo(L, 1684); cx.lineTo(R, 1684); cx.stroke();
      text(CFG.school.footer, R, 1708, "right", 15, true); text("صفحة " + (pages.length + 1), L, 1708, "left", 15, true);
      const b64 = cv.toDataURL("image/jpeg", 0.9).split(",")[1], bin = atob(b64), u8 = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      pages.push(u8); cv.width = 0; cv.height = 0; cv = null;
    };
    const newPage = () => {
      flush(); cv = document.createElement("canvas"); cv.width = W; cv.height = H; cx = cv.getContext("2d");
      cx.fillStyle = "#fff"; cx.fillRect(0, 0, W, H); cx.fillStyle = "#000"; cx.strokeStyle = "#000"; cx.direction = "rtl"; cx.textBaseline = "middle"; y = 74;
    };
    const tableRows = (t, startRows) => {
      const sum = t.cols.reduce((a, c) => a + c.w, 0), ws = t.cols.map(c => c.w / sum * CW);
      const head = () => { let x = R; t.cols.forEach((c, i) => { x -= ws[i]; box(x, y, ws[i], 38, "#e5e5e5", 2); text(c.h, x + ws[i] / 2, y + 19, "center", 17, true, ws[i] - 8); }); y += 38; };
      head();
      t.rows.forEach((r, ri) => {
        if (y + 34 > 1660) { newPage(); text((t.title || spec.title) + " — تابع", R, y, "right", 19, true); y += 24; head(); }
        let x = R;
        t.cols.forEach((c, i) => { x -= ws[i]; box(x, y, ws[i], 34, ri % 2 ? "#f6f6f6" : null, 1.5); c.a === "s" ? text(r[i] ?? "", x + ws[i] - 10, y + 17, "right", 16, false, ws[i] - 18) : text(r[i] ?? "", x + ws[i] / 2, y + 17, "center", 16, false, ws[i] - 10); });
        y += 34;
      });
    };
    newPage();
    CFG.school.top.forEach((l, i) => { text(l, 620, y, "center", 21, true); y += i ? 36 : 28; });
    CFG.school.side.forEach(l => { text(l, R, y, "right", 18, true); y += 26; });
    y += 4; box(L, y, CW, 54, "#efefef", 2.5); text(spec.title, 620, y + 27, "center", 25, true, CW - 30); y += 74;
    if (spec.stats) {
      const n = spec.stats.length, gap = 12, w = (CW - gap * (n - 1)) / n;
      spec.stats.forEach((s, i) => { const x = R - (i + 1) * w - gap * i; box(x, y, w, 68, null, 2); text(s.v, x + w / 2, y + 26, "center", 26, true); text(s.l, x + w / 2, y + 52, "center", 16, true, w - 10); });
      y += 90;
    }
    spec.tables.forEach(t => {
      if (t.title) { if (y + 120 > 1660) newPage(); text(t.title, R, y, "right", 20, true); y += 26; }
      if (y + 110 > 1660) newPage();
      if (t.rows.length) tableRows(t); else { text("لا توجد بيانات.", 620, y + 30, "center", 18, false); y += 60; }
      y += 18;
    });
    if (spec.sign) { if (y > 1580) newPage(); text(spec.sign.right || "", 212, y + 40, "center", 19, true); if (spec.sign.left) text(spec.sign.left, 1028, y + 40, "center", 18, true); }
    flush();

    /* كتابة ملف PDF */
    const enc = new TextEncoder(), out = [], offs = [0]; let pos = 0;
    const put = d => { const u = typeof d === "string" ? enc.encode(d) : d; out.push(u); pos += u.length; };
    const obj = (n, parts) => { offs[n] = pos; put(n + " 0 obj\n"); (Array.isArray(parts) ? parts : [parts]).forEach(put); put("\nendobj\n"); };
    put("%PDF-1.4\n"); obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
    obj(2, `<< /Type /Pages /Kids [${pages.map((_, i) => `${3 + 3 * i} 0 R`).join(" ")}] /Count ${pages.length} >>`);
    pages.forEach((u8, i) => {
      const p = 3 + 3 * i, c = p + 1, im = p + 2, content = `q 595.28 0 0 841.89 0 0 cm /Im${i} Do Q`;
      obj(p, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /XObject << /Im${i} ${im} 0 R >> >> /Contents ${c} 0 R >>`);
      obj(c, `<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
      obj(im, [`<< /Type /XObject /Subtype /Image /Width ${W} /Height ${H} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${u8.length} >>\nstream\n`, u8, "\nendstream"]);
    });
    const xref = pos, count = 3 + 3 * pages.length;
    put(`xref\n0 ${count}\n0000000000 65535 f \n`);
    for (let i = 1; i < count; i++) put(String(offs[i]).padStart(10, "0") + " 00000 n \n");
    put(`trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
    return new Blob(out, { type: "application/pdf" });
  }

  /* ---------- طباعة ---------- */
  function printDoc(spec) {
    const tbl = t => {
      const sum = t.cols.reduce((a, c) => a + c.w, 0);
      return (t.title ? `<h3>${esc(t.title)}</h3>` : "") + `<table><colgroup>${t.cols.map(c => `<col style="width:${(c.w / sum * 100).toFixed(2)}%">`).join("")}</colgroup><thead><tr>${t.cols.map(c => `<th>${esc(c.h)}</th>`).join("")}</tr></thead><tbody>${t.rows.map(r => `<tr>${r.map((v, i) => `<td${t.cols[i].a === "s" ? ' class="s"' : ""}>${esc(v)}</td>`).join("")}</tr>`).join("") || `<tr><td colspan="${t.cols.length}">لا توجد بيانات.</td></tr>`}</tbody></table>`;
    };
    const html = `<div class="doc"><div class="h1">${CFG.school.top.map(esc).join("<br>")}</div><div class="h2">${CFG.school.side.map(esc).join("<br>")}</div><div class="ttl"><h2>${esc(spec.title)}</h2></div>` +
      (spec.stats ? `<div class="stats">${spec.stats.map(s => `<div><b>${esc(s.v)}</b>${esc(s.l)}</div>`).join("")}</div>` : "") +
      spec.tables.map(tbl).join("") +
      (spec.sign ? `<div class="sign"><span>${esc(spec.sign.left || "")}</span><span>${esc(spec.sign.right || "")}</span></div>` : "") + "</div>";
    const pa = document.getElementById("pa"), prev = document.title;
    pa.innerHTML = html; document.title = spec.file;
    const done = () => { pa.innerHTML = ""; document.title = prev; window.removeEventListener("afterprint", done); };
    window.addEventListener("afterprint", done);
    setTimeout(() => window.print(), 60);
  }

  function save(blob, filename) {
    const url = URL.createObjectURL(blob), a = document.createElement("a");
    a.href = url; a.download = filename; a.style.display = "none"; document.body.appendChild(a); a.click();
    setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 30000);
  }

  /* ---------- قراءة ملفات Excel / CSV ---------- */
  const colIndex = ref => { let n = 0; for (const ch of ref) { const c = ch.charCodeAt(0); if (c < 65 || c > 90) break; n = n * 26 + (c - 64); } return n - 1; };
  async function unzip(buf) {
    const u8 = new Uint8Array(buf), dv = new DataView(buf), dec = new TextDecoder(), out = {};
    let eocd = -1;
    for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error("BAD_ZIP");
    const n = dv.getUint16(eocd + 10, true); let p = dv.getUint32(eocd + 16, true);
    for (let i = 0; i < n && dv.getUint32(p, true) === 0x02014b50; i++) {
      const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lo = dv.getUint32(p + 42, true);
      const name = dec.decode(u8.subarray(p + 46, p + 46 + nl)), ds = lo + 30 + dv.getUint16(lo + 26, true) + dv.getUint16(lo + 28, true), raw = u8.subarray(ds, ds + csize);
      if (method === 0) out[name] = raw;
      else if (method === 8) { if (typeof DecompressionStream === "undefined") throw new Error("NO_DS"); out[name] = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer()); }
      p += 46 + nl + el + cl;
    }
    return out;
  }
  function parseCsv(txt) {
    txt = txt.replace(/^\uFEFF/, ""); const d = txt.split("\n")[0].includes(";") ? ";" : ",";
    return txt.split(/\r?\n/).filter(l => l.trim()).map(line => { const cells = []; let cur = "", q = false; for (let i = 0; i < line.length; i++) { const ch = line[i]; if (ch === '"') { if (q && line[i + 1] === '"') { cur += '"'; i++; } else q = !q; } else if (ch === d && !q) { cells.push(cur.trim()); cur = ""; } else cur += ch; } cells.push(cur.trim()); return cells; });
  }
  async function readTable(file) {
    if (/\.csv$/i.test(file.name)) return parseCsv(await file.text());
    const files = await unzip(await file.arrayBuffer()), dec = new TextDecoder(), shared = [];
    const ss = Object.keys(files).find(k => /sharedStrings\.xml$/i.test(k));
    if (ss) new DOMParser().parseFromString(dec.decode(files[ss]), "application/xml").querySelectorAll("si").forEach(si => shared.push([...si.querySelectorAll("t")].map(t => t.textContent).join("")));
    const sheet = Object.keys(files).filter(k => /worksheets\/sheet\d+\.xml$/i.test(k)).sort((a, b) => parseInt(a.match(/(\d+)\.xml/)[1]) - parseInt(b.match(/(\d+)\.xml/)[1]))[0];
    if (!sheet) throw new Error("NO_SHEET");
    const rows = [];
    new DOMParser().parseFromString(dec.decode(files[sheet]), "application/xml").querySelectorAll("row").forEach(row => {
      const r = [];
      row.querySelectorAll("c").forEach(c => {
        const ref = c.getAttribute("r") || "", i = ref ? colIndex(ref) : r.length, t = c.getAttribute("t") || "";
        let v = "";
        if (t === "inlineStr") v = [...c.querySelectorAll("t")].map(x => x.textContent).join("");
        else { const ve = c.querySelector("v"); if (ve) { v = ve.textContent; if (t === "s") v = shared[+v] ?? ""; } }
        r[i] = String(v).trim();
      });
      if (r.some(Boolean)) rows.push(r);
    });
    return rows;
  }

  window.Exporter = { xlsx, docx, pdf, printDoc, save, readTable };
})();
