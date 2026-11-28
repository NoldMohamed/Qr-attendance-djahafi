/* إدارة حضور المطعم المدرسي — ثانوية مالك بن نبي
   الإصدار 2.0 — واجهة معاد بناؤها، وبدون رفع أي بيانات شخصية للتلاميذ إلى السحابة. */
(function () {
  "use strict";
  const CFG = window.APP_CONFIG;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const pad2 = n => String(n).padStart(2, "0"), pad3 = n => String(n).padStart(3, "0");
  const LATIN = s => String(s ?? "").replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/[۰-۹]/g, d => "۰۱۲۳۴۵۶۷۸۹".indexOf(d));
  const normName = s => LATIN(s).replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/\s+/g, " ").trim().toLowerCase();
  const ymd = d => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  const todayStr = () => ymd(new Date());
  const hhmm = () => new Date().toTimeString().slice(0, 5);
  const fmtDate = (s, o) => new Date(s + "T12:00:00").toLocaleDateString("ar-DZ-u-nu-latn", o);
  const icon = (id, cls = "") => `<svg class="ic ${cls}"><use href="#${id}"/></svg>`;

  /* ---------- التخزين المحلي (نفس المفاتيح القديمة للحفاظ على بيانات الأجهزة الحالية) ---------- */
  const rawGet = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const rawSet = (k, v) => { try { localStorage.setItem(k, v); return true; } catch (e) { toast("تعذّر الحفظ: مساحة التخزين ممتلئة أو التصفح الخفي مفعّل"); return false; } };
  const rawDel = k => { try { localStorage.removeItem(k); } catch (e) { /* لا شيء */ } };
  const store = {
    get(k, d = null) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { return rawSet(k, JSON.stringify(v)); },
    keys(prefix) { const out = []; try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith(prefix)) out.push(k); } } catch (e) { /* لا شيء */ } return out; }
  };

  /* ---------- تنبيه سريع / نوافذ ---------- */
  function toast(msg, action) {
    const t = $("#toast");
    t.innerHTML = `<span>${esc(msg)}</span>`;
    t.classList.toggle("act", !!action);
    if (action) { const b = document.createElement("button"); b.type = "button"; b.textContent = action.label; b.onclick = () => { t.classList.remove("on"); action.fn(); }; t.appendChild(b); }
    t.classList.add("on"); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove("on"), action ? 5000 : 2400);
  }
  const sheetEl = $("#sheet");
  const sheet = {
    open(title, html, mount) {
      $("#sheetTitle").textContent = title;
      const old = $("#sheetBody"), b = old.cloneNode(false); b.id = "sheetBody"; old.replaceWith(b); /* عنصر جديد: يمسح كل المستمعات القديمة */
      b.innerHTML = html; if (!sheetEl.open) sheetEl.showModal(); b.scrollTop = 0; if (mount) mount(b);
    },
    close() { if (sheetEl.open) sheetEl.close(); }
  };
  $("#sheetX").onclick = () => sheet.close();
  sheetEl.addEventListener("click", e => { if (e.target === sheetEl) sheet.close(); });

  function ask({ title, msg, ok = "تأكيد", danger = false }) {
    return new Promise(res => {
      const cf = $("#confirm"); let done = false;
      $("#cfTitle").textContent = title; $("#cfMsg").textContent = msg;
      const yes = $("#cfYes"); yes.textContent = ok; yes.className = "btn " + (danger ? "danger" : "primary");
      const fin = v => { if (done) return; done = true; if (cf.open) cf.close(); res(v); };
      yes.onclick = () => fin(true); $("#cfNo").onclick = () => fin(false); cf.onclose = () => fin(false);
      cf.showModal();
    });
  }

  /* ---------- القائمة (التلاميذ) ---------- */
  let roster = null, byId = {};
  const reindex = () => {
    byId = {}; roster.S.forEach(s => byId[s[0]] = s);
    roster.ns = Math.max(roster.ns || 1, 1, ...roster.S.map(s => s[0] + 1), ...roster.T.map(t => t.s[0] + 1));
  };
  const setRoster = r => { roster = { C: r.C, S: r.S, T: r.T || [], ns: r.ns || 1 }; reindex(); };
  const saveRoster = () => store.set("roster", { C: roster.C, S: roster.S, T: roster.T, ns: roster.ns });

  /* ---------- الحضور ---------- */
  let date = todayStr(), att = {};
  const attKey = d => "att:" + d;
  /* meta: لكل تلميذ [الوقت، طابع التعديل بالمللي ثانية، محذوف؟] — لدمج الأجهزة وحفظ عمليات التراجع */
  let meta = {};
  const metaKey = d => "m:" + d;
  function reconcileFor(a, m) {
    const now = Date.now();
    Object.keys(a).forEach(id => { const x = m[id]; if (!x || x[2] || x[0] !== a[id]) m[id] = [a[id], now, 0]; });
    Object.keys(m).forEach(id => { if (!m[id][2] && !a[id]) m[id] = [m[id][0], now, 1]; });
    return m;
  }
  const loadAtt = () => { att = store.get(attKey(date), {}) || {}; meta = reconcileFor(att, store.get(metaKey(date), {}) || {}); if (Object.keys(meta).length) store.set(metaKey(date), meta); };
  const saveAtt = () => {
    reconcileFor(att, meta);
    Object.keys(att).length ? store.set(attKey(date), att) : rawDel(attKey(date));
    Object.keys(meta).length ? store.set(metaKey(date), meta) : rawDel(metaKey(date));
  };
  const partition = () => { const P = [], A = []; roster.S.forEach(s => (att[s[0]] ? P : A).push(s)); return { P, A }; };
  const classStats = () => roster.C.map((c, i) => { const l = roster.S.filter(s => s[3] === i), p = l.filter(s => att[s[0]]).length; return { i, c, n: l.length, p, a: l.length - p }; }).filter(x => x.n);
  const pct = (p, n) => n ? Math.round(100 * p / n) : 0;

  /* المشرفون: نفس تنسيق المفاتيح القديمة */
  let supName = (rawGet("sup_name") || "").trim();
  const supList = d => (rawGet("sup:" + d) || "").split("، ").filter(Boolean);
  const addSup = d => { if (!supName) return; const l = supList(d); if (!l.includes(supName)) { l.push(supName); rawSet("sup:" + d, l.join("، ")); } };
  const supFor = d => { const l = supList(d); return l.length ? l.join("، ") : supName; };

  /* ---------- صوت واهتزاز ---------- */
  let actx = null;
  function unlockAudio() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      if (!actx || actx.state === "closed") actx = new AC();
      if (actx.state === "suspended") actx.resume();
    } catch (e) { /* لا شيء */ }
  }
  function beep(freq, dur, delay = 0) {
    try {
      unlockAudio(); if (!actx) return;
      const t0 = actx.currentTime + delay, o = actx.createOscillator(), g = actx.createGain();
      o.frequency.value = freq; o.connect(g); g.connect(actx.destination);
      g.gain.setValueAtTime(0.22, t0); g.gain.exponentialRampToValueAtTime(0.01, t0 + dur);
      o.start(t0); o.stop(t0 + dur);
    } catch (e) { /* لا شيء */ }
  }
  const feedback = k => {
    if (k === "ok") { beep(880, .09, 0); beep(1175, .14, .09); }
    else if (k === "dup") { beep(370, .12, 0); beep(310, .18, .14); }
    else { beep(200, .15, 0); beep(150, .24, .16); }
    try { navigator.vibrate && navigator.vibrate({ ok: 60, dup: [40, 40, 40], bad: 220 }[k]); } catch (e) { /* لا شيء */ }
  };

  /* ---------- تسجيل الحضور ---------- */
  function register(id) {
    const s = byId[id];
    if (!s) { feedback("bad"); return { k: "bad", h: "بطاقة غير صالحة", p: id > 0 ? `الرقم ${id} غير مسجَّل في قائمة التلاميذ النصف داخليين.` : "الرمز المقروء لا يطابق أي بطاقة من بطاقات المطعم." }; }
    const nm = `${s[1]} ${s[2]}`.trim(), sub = `${roster.C[s[3]]} • الرقم ${pad3(id)}`;
    if (att[id]) { feedback("dup"); return { k: "dup", id, h: nm, p: `${sub} — مسجَّل مسبقًا الساعة ${att[id]}` }; }
    att[id] = hhmm(); saveAtt(); addSup(date); markPending(date); feedback("ok");
    return { k: "ok", id, h: nm, p: `${sub} — تم تسجيل الحضور الساعة ${att[id]}` };
  }
  function unregister(id) {
    if (!att[id]) return;
    delete att[id]; saveAtt(); markPending(date); $("#res").innerHTML = ""; renderPcCard(null); renderAll(); toast("تم إلغاء التسجيل");
  }
  const resHTML = r => `<div class="res ${r.k}"><span class="ri">${icon({ ok: "i-check", dup: "i-alert", bad: "i-x" }[r.k])}</span><div class="rt"><b>${esc(r.h)}</b><small>${esc(r.p)}</small></div>${r.k === "ok" ? `<button type="button" data-undo="${r.id}">${icon("i-undo")}تراجع</button>` : ""}</div>`;

  function renderPcCard(r) {
    const el = $("#pcCard"); if (!el) return;
    if (!r) {
      el.className = "pc-card";
      el.innerHTML = `<div class="pc-idle">${icon("i-scan")}<h3>جاهز لقراءة البطاقات (قارئ QR / إدخال يدوي)</h3><p>مرّر بطاقة التلميذ أمام قارئ الباركود، أو اضغط «تسجيل يدوي» أدناه.</p></div>`;
      return;
    }
    el.className = "pc-card " + r.k;
    const bt = r.k === "ok" ? "تم تسجيل الحضور ✓" : r.k === "dup" ? "مسجَّل مسبقًا !" : "بطاقة غير صالحة ✕";
    const s = r.id ? byId[r.id] : null;
    if (!s) {
      el.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center"><span class="pc-badge">${bt}</span></div><h3 style="margin:12px 0 4px;font-size:20px">${esc(r.h)}</h3><p class="muted" style="margin:0">${esc(r.p)}</p>`;
      return;
    }
    const ini = (s[1][0] || "") + (s[2][0] || "");
    el.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><span class="pc-badge">${bt}</span><div style="display:flex;align-items:center;gap:8px"><span class="muted">رقم ${pad3(s[0])}</span>${r.k === "ok" ? `<button type="button" class="btn ghost" style="min-height:32px;padding:4px 10px;color:var(--no)" data-undo="${r.id}">${icon("i-undo")}تراجع</button>` : ""}</div></div>
      <div class="pc-stu"><div class="pc-av">${esc(ini)}</div><div><div class="pc-name">${esc(s[1] + " " + s[2])}</div><div class="pc-sub">${esc(roster.C[s[3]])}</div></div></div>
      <div class="pc-meta"><div class="pc-kv"><span>القسم</span><b>${esc(roster.C[s[3]])}</b></div><div class="pc-kv"><span>ساعة الدخول</span><b>${esc(att[s[0]] || "—")}</b></div><div class="pc-kv"><span>تاريخ الازدياد</span><b><bdi>${esc(s[4] || "غير مسجّل")}</bdi></b></div><div class="pc-kv"><span>مكان الازدياد</span><b>${esc(s[5] || "غير مسجّل")}</b></div></div>`;
  }
  renderPcCard(null);

  function showResult(r) {
    const vp = $("#viewport"); vp.classList.remove("is-ok", "is-dup", "is-bad"); vp.classList.add("is-" + r.k);
    clearTimeout(showResult.a); showResult.a = setTimeout(() => vp.classList.remove("is-ok", "is-dup", "is-bad"), 2000);
    renderPcCard(r); $("#res").innerHTML = resHTML(r); clearTimeout(showResult.b); showResult.b = setTimeout(() => { $("#res").innerHTML = ""; }, 4500);
    renderAll();
  }
  const LATIN_ID = raw => { const n = LATIN(String(raw)).trim(); const m = n.match(/(?:id|serial|num|card)\s*[=:]\s*(\d+)/i) || (/^\d+$/.test(n) ? [n, n] : n.match(/\d+/)); return m ? parseInt(m[1] || m[0], 10) : -1; };
  let lastCode = "", lastAt = 0;
  function onCode(raw) {
    const now = Date.now(); if (raw === lastCode && now - lastAt < 3000) return;
    lastCode = raw; lastAt = now; showResult(register(LATIN_ID(raw)));
  }

  document.addEventListener("click", e => { const u = e.target.closest("[data-undo]"); if (u) unregister(+u.dataset.undo); });

  /* ---------- الكاميرا والمسح ---------- */
  let stream = null, facing = "environment", loop = 0, detector = null, scanning = false, torchOn = false;
  const camError = e => ({ NotAllowedError: "لم يتم منح إذن الكاميرا (فعّله من إعدادات المتصفح للموقع)", NotFoundError: "لا توجد كاميرا متاحة على هذا الجهاز", NotReadableError: "الكاميرا مستخدمة من تطبيق آخر", OverconstrainedError: "إعدادات الكاميرا غير مدعومة", SecurityError: "المتصفح يمنع الكاميرا في هذا العرض" }[e && e.name] || (e && e.name) || "خطأ غير متوقع");
  async function makeDetector() {
    if ("BarcodeDetector" in window) { try { const f = BarcodeDetector.getSupportedFormats ? await BarcodeDetector.getSupportedFormats() : null; if (!f || f.includes("qr_code")) return new BarcodeDetector({ formats: ["qr_code"] }); } catch (e) { /* ننتقل لـ jsQR */ } }
    return null;
  }
  async function loadJsQR() {
    if (window.jsQR) return window.jsQR;
    for (const src of CFG.qrLib) {
      try {
        await new Promise((ok, no) => { const s = document.createElement("script"); s.src = src; if (/^https?:/.test(src)) s.crossOrigin = "anonymous"; s.onload = ok; s.onerror = () => { s.remove(); no(); }; document.head.appendChild(s); });
        if (typeof window.jsQR === "function") return window.jsQR;
      } catch (e) { /* المصدر التالي */ }
    }
    throw new Error("NO_QR_LIB");
  }
  const QR_HELP = "تعذّر تحميل مكوّن قراءة QR على هذا المتصفح. استخدم «من صورة» أو «تسجيل يدوي»، أو ضع الملف assets/vendor/jsQR.js (راجع دليل الإعداد).";
  async function startCam() {
    unlockAudio();
    if (scanning) return;
    const msg = $("#camMsg");
    if (!window.isSecureContext || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { msg.textContent = "المتصفح يمنع الكاميرا في هذا العرض. افتح التطبيق عبر رابط HTTPS (مثل رابط Netlify)."; return; }
    msg.textContent = "جارٍ تشغيل الكاميرا…"; $("#camStart").disabled = true;
    try {
      detector = await makeDetector();
      if (!detector) { try { await loadJsQR(); } catch (e) { msg.textContent = QR_HELP; $("#camStart").disabled = false; return; } }
      try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false }); }
      catch (e) { if (e && (e.name === "OverconstrainedError" || e.name === "NotFoundError")) stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false }); else throw e; }
      const v = document.createElement("video"); v.autoplay = true; v.muted = true; v.playsInline = true; v.setAttribute("playsinline", ""); v.srcObject = stream;
      if (facing === "user") v.style.transform = "scaleX(-1)";
      $("#reader").replaceChildren(v); await v.play();
      scanning = true; $("#viewport").classList.add("live"); $("#vpTools").hidden = false;
      const track = stream.getVideoTracks()[0], caps = (track.getCapabilities && track.getCapabilities()) || {};
      torchOn = false; $("#camTorch").hidden = !caps.torch; $("#camTorch").classList.remove("on");
      msg.textContent = "ضع رمز QR داخل الإطار ليتم التعرّف عليه تلقائيًا";
      scanLoop(v);
    } catch (e) { stopCam(); msg.textContent = "تعذّر تشغيل الكاميرا: " + camError(e) + ". يمكنك استخدام «من صورة» أو «تسجيل يدوي»."; }
    $("#camStart").disabled = false;
  }
  function scanLoop(v) {
    const cvs = document.createElement("canvas"), ctx = cvs.getContext("2d", { willReadFrequently: true }); let busy = false;
    loop = setInterval(async () => {
      if (!scanning || busy || v.readyState < 2 || !v.videoWidth) return; busy = true;
      try {
        if (detector) { const r = await detector.detect(v); if (r.length) onCode(r[0].rawValue); }
        else {
          const sc = Math.min(1, 640 / v.videoWidth); cvs.width = (v.videoWidth * sc) | 0; cvs.height = (v.videoHeight * sc) | 0;
          ctx.drawImage(v, 0, 0, cvs.width, cvs.height); const d = ctx.getImageData(0, 0, cvs.width, cvs.height);
          const r = window.jsQR(d.data, d.width, d.height, { inversionAttempts: "dontInvert" }); if (r && r.data) onCode(r.data);
        }
      } catch (e) { /* إطار غير صالح */ }
      busy = false;
    }, detector ? 200 : 170);
  }
  function stopCam() { $("#viewport").classList.remove("cam-on"); if ($(".scanner")) $(".scanner").classList.remove("cam-active");
    scanning = false; clearInterval(loop); loop = 0;
    if (stream) { try { stream.getTracks().forEach(t => t.stop()); } catch (e) { /* لا شيء */ } stream = null; }
    $("#reader").replaceChildren(); $("#viewport").classList.remove("live"); $("#vpTools").hidden = true; $("#camMsg").textContent = "";
  }
  $("#camStart").onclick = startCam; if ($("#camDeskBtn")) $("#camDeskBtn").onclick = () => { $("#viewport").classList.add("cam-on"); $(".scanner").classList.add("cam-active"); startCam(); }; $("#camStop").onclick = stopCam;
  $("#camFlip").onclick = async () => { facing = facing === "environment" ? "user" : "environment"; stopCam(); await startCam(); };
  $("#camTorch").onclick = async () => {
    try { const t = stream.getVideoTracks()[0]; torchOn = !torchOn; await t.applyConstraints({ advanced: [{ torch: torchOn }] }); $("#camTorch").classList.toggle("on", torchOn); } catch (e) { torchOn = false; toast("المصباح غير متاح على هذا الجهاز"); }
  };
  document.addEventListener("visibilitychange", () => { if (document.hidden && scanning) stopCam(); });

  async function decodeImage(file) {
    let bmp; try { bmp = await createImageBitmap(file); } catch (e) { return null; }
    try {
      const det = await makeDetector();
      if (det) { try { const r = await det.detect(bmp); if (r.length) return r[0].rawValue; } catch (e) { /* نجرّب jsQR */ } }
      if (!window.jsQR) { try { await loadJsQR(); } catch (e) { return null; } }
      const c = document.createElement("canvas"), x = c.getContext("2d", { willReadFrequently: true });
      for (const maxW of [1000, 1600, 500]) {
        const sc = Math.min(1, maxW / bmp.width); c.width = Math.max(1, (bmp.width * sc) | 0); c.height = Math.max(1, (bmp.height * sc) | 0);
        x.drawImage(bmp, 0, 0, c.width, c.height); const d = x.getImageData(0, 0, c.width, c.height);
        const r = window.jsQR(d.data, d.width, d.height, { inversionAttempts: "attemptBoth" }); if (r && r.data) return r.data;
      }
      return null;
    } finally { try { bmp.close(); } catch (e) { /* لا شيء */ } }
  }
  $("#fileShot").onchange = async e => {
    const f = e.target.files[0]; e.target.value = ""; if (!f) return;
    stopCam(); toast("جارٍ قراءة الصورة…");
    const raw = await decodeImage(f);
    if (raw == null) showResult({ k: "bad", h: "لم يُقرأ الرمز", p: "أعد التصوير عن قرب وبإضاءة جيدة، أو استخدم التسجيل اليدوي." });
    else { lastCode = ""; onCode(raw); }
  };

  /* قارئ الباركود الخارجي (USB/بلوتوث) يعمل كلوحة مفاتيح */
  let wedge = "", wedgeAt = 0;
  document.addEventListener("keydown", e => {
    if (e.ctrlKey || e.altKey || e.metaKey || view !== "today" || document.querySelector("dialog[open]") || /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
    const now = Date.now();
    if (e.key === "Enter") { if (wedge && now - wedgeAt < 80) { const c = wedge; wedge = ""; lastCode = ""; onCode(c); e.preventDefault(); } wedge = ""; return; }
    if (e.key.length === 1) { if (now - wedgeAt > 120) wedge = ""; wedgeAt = now; wedge += e.key; }
  });

  /* التسجيل اليدوي */
  function manualSheet() {
    sheet.open("تسجيل يدوي", `<p class="muted" style="margin-bottom:10px">أدخل رقم البطاقة، أو ابحث باسم التلميذ ثم اختره من القائمة.</p>
      <label class="field"><input id="manIn" type="search" placeholder="رقم البطاقة أو اسم التلميذ" autocomplete="off"></label>
      <div id="manSug" class="sug list"></div><div id="manRes" style="margin-top:12px"></div>`, b => {
      const inp = $("#manIn", b), sug = $("#manSug", b), out = $("#manRes", b);
      const doReg = id => { const r = register(id); out.innerHTML = resHTML(r); inp.value = ""; sug.innerHTML = ""; renderAll(); inp.focus(); };
      const find = q => { const n = normName(q); return n ? roster.S.filter(s => normName(`${s[1]} ${s[2]}`).includes(n)).slice(0, 6) : []; };
      inp.oninput = () => {
        const t = LATIN(inp.value.trim());
        sug.innerHTML = /^\d*$/.test(t) ? "" : (find(t).map(s => `<button type="button" class="item" data-reg="${s[0]}"><span class="avatar">${pad3(s[0])}</span><div class="meta"><b>${esc(s[1] + " " + s[2])}</b><small>${esc(roster.C[s[3]])}</small></div></button>`).join("") || '<div class="empty">لا توجد نتائج مطابقة.</div>');
      };
      sug.onclick = e => { const x = e.target.closest("[data-reg]"); if (x) doReg(+x.dataset.reg); };
      inp.onkeydown = e => { if (e.key !== "Enter") return; const t = LATIN(inp.value.trim()); if (!t) return; if (/^\d+$/.test(t)) doReg(parseInt(t, 10)); else { const f = find(t); f.length === 1 ? doReg(f[0][0]) : inp.oninput(); } };
      b.addEventListener("click", e => { if (e.target.closest("[data-undo]")) out.innerHTML = ""; });
      setTimeout(() => inp.focus(), 80);
    });
  }
  $("#btnManual").onclick = manualSheet;

  /* ---------- العرض (الواجهة) ---------- */
  let view = "today";
  const state = { updated: false, installEvt: null };
  const TITLES = { today: "تسجيل الحضور", students: "التلاميذ", reports: "التقارير", settings: "الإعدادات" };
  /* القائمة الجانبية على الهاتف */
  const navEl = $("#mainNav"), scrim = $("#scrim"), menuBtn = $("#menuBtn");
  function setMenu(open) {
    document.body.classList.toggle("menu-open", open); scrim.hidden = !open;
    menuBtn.setAttribute("aria-expanded", String(open)); if (open) $(".tab.on", navEl).focus(); else if (navEl.contains(document.activeElement)) menuBtn.focus();
  }
  menuBtn.onclick = () => setMenu(!document.body.classList.contains("menu-open"));
  scrim.onclick = () => setMenu(false);
  document.addEventListener("keydown", e => { if (e.key === "Escape" && document.body.classList.contains("menu-open")) setMenu(false); });
  const mq860 = window.matchMedia("(min-width:860px)"); (mq860.addEventListener || mq860.addListener).call(mq860, "change", e => { if (e.matches) setMenu(false); });
  function go(v, push = true) {
    setMenu(false);
    if (repDay && (v !== "reports" || (view === "reports" && push))) closeDay();
    if (v !== "today") stopCam();
    view = v; document.body.classList.toggle("on-today", v === "today");
    $$(".view").forEach(x => x.hidden = x.id !== "v-" + v);
    $$(".tab").forEach(t => { const on = t.dataset.view === v; t.classList.toggle("on", on); on ? t.setAttribute("aria-current", "page") : t.removeAttribute("aria-current"); });
    $("#title").textContent = TITLES[v]; $("#datebar").hidden = v !== "today";
    if (push && history.state !== v) { try { history.pushState(v, "", "#" + v); } catch (e) { /* لا شيء */ } }
    window.scrollTo(0, 0); renderAll();
  }
  $$(".tab").forEach(t => t.onclick = () => go(t.dataset.view));
  window.addEventListener("popstate", e => go(TITLES[e.state] ? e.state : "today", false));

  function renderSummary(el) {
    const { P } = partition(), n = roster.S.length, p = P.length, c = pct(p, n);
    if (!el.firstChild) el.innerHTML = `<section class="summary" aria-label="ملخص الحضور"><div class="ring"><svg viewBox="0 0 100 100" aria-hidden="true"><circle class="trk" cx="50" cy="50" r="42"/><circle class="val" cx="50" cy="50" r="42"/></svg><div class="txt"><b></b><span>نسبة الحضور</span></div></div><dl class="counts"><div class="p"><dt>حاضر</dt><dd></dd></div><div class="a"><dt>غائب</dt><dd></dd></div><div><dt>المجموع</dt><dd></dd></div></dl></section>`;
    $(".val", el).style.strokeDashoffset = String(263.9 * (1 - c / 100)); $(".txt b", el).textContent = c + "%";
    const dd = $$("dd", el); dd[0].textContent = p; dd[1].textContent = n - p; dd[2].textContent = n;
  }
  const recentIds = () => Object.keys(att).map(Number).filter(i => byId[i]).sort((a, b) => att[b].localeCompare(att[a]) || b - a);
  function recentHTML(limit) {
    const ids = recentIds();
    return ids.length ? ids.slice(0, limit).map(id => { const s = byId[id]; return `<div class="item"><span class="avatar ok">${pad3(id)}</span><div class="meta"><b>${esc(s[1] + " " + s[2])}</b><small>${esc(roster.C[s[3]])} • ${att[id]}</small></div><button type="button" class="mini-btn" data-undo="${id}" aria-label="إلغاء تسجيل ${esc(s[1])}">${icon("i-undo")}</button></div>`; }).join("") : '<div class="empty">لا توجد تسجيلات في هذا التاريخ بعد.</div>';
  }
  function recentSheet() {
    sheet.open(`آخر التسجيلات (${recentIds().length})`, `<div class="list">${recentHTML(60)}</div>`, b => {
      b.addEventListener("click", e => { if (e.target.closest("[data-undo]")) setTimeout(() => { $("#sheetTitle").textContent = `آخر التسجيلات (${recentIds().length})`; b.firstChild.innerHTML = recentHTML(60); }, 0); });
    });
  }
  $("#btnRecent").onclick = recentSheet;
  function renderRecent() {
    const ids = recentIds();
    $("#recentCount").textContent = ids.length ? `${ids.length} حاضر` : "";
    $("#recent").innerHTML = ids.length ? ids.slice(0, 8).map(id => { const s = byId[id]; return `<div class="item"><span class="avatar ok">${pad3(id)}</span><div class="meta"><b>${esc(s[1] + " " + s[2])}</b><small>${esc(roster.C[s[3]])} • ${att[id]}</small></div><button type="button" class="mini-btn" data-undo="${id}" aria-label="إلغاء تسجيل ${esc(s[1])}">${icon("i-undo")}</button></div>`; }).join("") : '<div class="empty">لا توجد تسجيلات في هذا التاريخ بعد.</div>';
  }
  function renderDate() {
    const t = todayStr(), isToday = date === t;
    $("#dLabel").innerHTML = esc(fmtDate(date, date.slice(0, 4) === t.slice(0, 4) ? { weekday: "long", day: "numeric", month: "long" } : { weekday: "long", day: "numeric", month: "long", year: "numeric" })) + (isToday ? " <small>(اليوم)</small>" : "");
    $("#dInput").value = date; $("#dInput").max = t; $("#dNext").disabled = date >= t;
  }
  function setDate(d) { if (!d || d > todayStr()) d = todayStr(); date = d; loadAtt(); $("#res").innerHTML = ""; renderAll(); pullDay(date).then(c => c && renderAll()).catch(() => { /* لاحقًا */ }); }
  const shiftDay = n => { const d = new Date(date + "T12:00:00"); d.setDate(d.getDate() + n); setDate(ymd(d)); };
  $("#dPrev").onclick = () => shiftDay(-1); $("#dNext").onclick = () => shiftDay(1); $("#dInput").onchange = e => setDate(e.target.value);

  function renderNotices() {
    const n = [], t = todayStr(), days = store.keys("att:").length;
    if (state.updated) n.push({ k: "info", i: "i-download", t: "تم تحديث التطبيق إلى إصدار أحدث.", b: "إعادة التحميل", a: "reload" });
    if (view === "today" && date !== t) n.push({ k: "warn", i: "i-alert", t: "أنت تسجّل في تاريخ غير تاريخ اليوم.", b: "العودة إلى اليوم", a: "today" });
    if (view === "today" && !supName && !rawGet("sup_asked")) n.push({ k: "info", i: "i-user", t: "حدّد اسم المشرف ليُدرج تلقائيًا في التقارير.", b: "تحديد", a: "sup", x: "sup_asked" });
    if (view === "today" && state.installEvt && !rawGet("inst_dismiss")) n.push({ k: "info", i: "i-smartphone", t: "ثبّت التطبيق للفتح السريع والعمل دون إنترنت.", b: "تثبيت", a: "install", x: "inst_dismiss" });
    const lb = rawGet("last_backup"), stale = lb ? (Date.now() - Date.parse(lb)) / 864e5 > 14 : days >= 3;
    if (view === "today" && days >= 3 && stale && !rawGet("bk_snooze:" + t)) n.push({ k: "info", i: "i-download", t: lb ? "مرّ أكثر من أسبوعين على آخر نسخة احتياطية." : "لم تُنشئ نسخة احتياطية بعد.", b: "نسخ احتياطي", a: "backup", x: "bk_snooze:" + t });
    $("#notices").innerHTML = n.slice(0, 2).map((x, i) => `<div class="notice ${x.k}">${icon(x.i)}<span class="grow">${esc(x.t)}</span><button type="button" data-act="${x.a}">${esc(x.b)}</button>${x.x ? `<button type="button" data-x="${x.x}" aria-label="إخفاء">×</button>` : ""}</div>`).join("");
  }
  $("#notices").onclick = e => {
    const x = e.target.closest("[data-x]"); if (x) { rawSet(x.dataset.x, "1"); return renderNotices(); }
    const a = e.target.closest("[data-act]"); if (!a) return;
    ({ reload: () => location.reload(), today: () => setDate(todayStr()), sup: supSheet, install: doInstall, backup: doBackup })[a.dataset.act]();
  };

  /* التلاميذ */
  const filtered = () => { const q = normName($("#q").value), c = $("#fc").value; return roster.S.filter(s => (c === "" || String(s[3]) === c) && (!q || normName(`${s[1]} ${s[2]} ${pad3(s[0])} ${s[0]}`).includes(q))); };
  function fillClasses() {
    const sel = $("#fc"), cur = sel.value;
    sel.innerHTML = '<option value="">كل الأقسام</option>' + roster.C.map((c, i) => roster.S.some(s => s[3] === i) ? `<option value="${i}">${esc(c)}</option>` : "").join("");
    sel.value = [...sel.options].some(o => o.value === cur) ? cur : "";
  }
  function renderStudents() {
    const l = filtered();
    $("#cnt").textContent = `عدد التلاميذ: ${l.length}` + (l.length < roster.S.length ? ` من أصل ${roster.S.length}` : "");
    $("#list").innerHTML = l.map(s => `<button type="button" class="item" data-edit="${s[0]}"><span class="avatar">${pad3(s[0])}</span><div class="meta"><b>${esc(s[1] + " " + s[2])}</b><small>${esc(roster.C[s[3]])}${s[4] ? " • " + esc(s[4]) : ""}</small></div>${icon("i-chev-l", "chev")}</button>`).join("") || '<div class="empty">لا توجد نتائج مطابقة.</div>';
  }
  $("#q").oninput = renderStudents; $("#fc").onchange = renderStudents;
  $("#list").onclick = e => { const b = e.target.closest("[data-edit]"); if (b) studentSheet(+b.dataset.edit); };
  $("#add").onclick = () => studentSheet(null);

  function studentSheet(id) {
    const s = id ? byId[id] : null;
    const opts = roster.C.map((c, i) => `<option value="${i}">${esc(c)}</option>`).join("") + '<option value="n">+ قسم جديد…</option>';
    sheet.open(s ? `تعديل التلميذ — الرقم ${pad3(id)}` : `إضافة تلميذ — الرقم ${pad3(roster.ns)}`, `
      <label class="field"><span>اللقب</span><input id="sfL" type="text" value="${esc(s ? s[1] : "")}" autocomplete="off"></label>
      <label class="field"><span>الاسم</span><input id="sfF" type="text" value="${esc(s ? s[2] : "")}" autocomplete="off"></label>
      <label class="field"><span>القسم</span><select id="sfC">${opts}</select><input id="sfN" type="text" placeholder="اسم القسم الجديد" hidden style="margin-top:8px"></label>
      <label class="field"><span>تاريخ الازدياد</span><input id="sfD" type="date" value="${esc(s ? s[4] : "")}"></label>
      <div class="row-actions"><button type="button" class="btn primary" id="sfOk">حفظ</button>${s ? '<button type="button" class="btn danger-ghost end" id="sfDel">حذف التلميذ</button>' : ""}</div>`, b => {
      const sel = $("#sfC", b); sel.value = s ? s[3] : ($("#fc").value || 0);
      sel.onchange = () => { $("#sfN", b).hidden = sel.value !== "n"; };
      $("#sfOk", b).onclick = () => {
        const last = $("#sfL", b).value.trim(), first = $("#sfF", b).value.trim();
        if (!last || !first) return toast("يُرجى إدخال اللقب والاسم");
        let ci = sel.value;
        if (ci === "n") { const nn = $("#sfN", b).value.trim(); if (!nn) return toast("يُرجى إدخال اسم القسم"); ci = roster.C.indexOf(nn); if (ci < 0) { roster.C.push(nn); ci = roster.C.length - 1; } } else ci = +ci;
        const dob = $("#sfD", b).value;
        if (s) { s[1] = last; s[2] = first; s[3] = ci; s[4] = dob; } else { const ns = [roster.ns, last, first, ci, dob, ""]; roster.S.push(ns); byId[ns[0]] = ns; roster.ns++; }
        saveRoster(); fillClasses(); sheet.close(); renderAll(); markAllPendingForToday(); toast(s ? "تم حفظ التعديلات" : "تمت إضافة التلميذ");
      };
      if (s) $("#sfDel", b).onclick = () => { sheet.close(); trashStudent(id); };
    });
  }
  function trashStudent(id) {
    const s = byId[id]; if (!s) return;
    roster.T.unshift({ s, at: `${todayStr()} ${hhmm()}` }); roster.S = roster.S.filter(x => x[0] !== id); delete byId[id];
    saveRoster(); fillClasses(); renderAll(); markAllPendingForToday();
    toast("نُقل التلميذ إلى سلة المحذوفات", { label: "تراجع", fn: () => { const t = roster.T.shift(); roster.S.push(t.s); roster.S.sort((a, b) => a[0] - b[0]); byId[t.s[0]] = t.s; saveRoster(); fillClasses(); renderAll(); markAllPendingForToday(); } });
  }
  function purgeAttendance(ids) {
    store.keys("att:").forEach(k => { const m = store.get(k, {}); let ch = false; ids.forEach(i => { if (m[i]) { delete m[i]; ch = true; } }); if (ch) { Object.keys(m).length ? store.set(k, m) : rawDel(k); } });
    loadAtt();
  }
  function trashSheet() {
    const draw = () => roster.T.length ? roster.T.map((t, i) => `<div class="item"><span class="avatar">${pad3(t.s[0])}</span><div class="meta"><b>${esc(t.s[1] + " " + t.s[2])}</b><small>${esc(roster.C[t.s[3]])} • حُذف في ${esc(t.at)}</small></div><button type="button" class="btn tonal" style="min-height:38px;padding:0 12px" data-r="${i}">استعادة</button><button type="button" class="mini-btn" data-p="${i}" aria-label="حذف نهائي">${icon("i-trash")}</button></div>`).join("") : '<div class="empty">سلة المحذوفات فارغة.</div>';
    sheet.open("سلة المحذوفات", `<p class="muted" style="margin-bottom:6px">يبقى التلاميذ المحذوفون هنا إلى أن تحذفهم نهائيًا، ويمكنك استعادتهم في أي وقت.</p><div id="trList" class="list">${draw()}</div>${roster.T.length ? '<div class="row-actions"><button type="button" class="btn danger-ghost" id="trAll">إفراغ السلة نهائيًا</button></div>' : ""}`, b => {
      const refresh = () => { sheet.close(); trashSheet(); };
      b.onclick = async e => {
        const r = e.target.closest("[data-r]"), p = e.target.closest("[data-p]");
        if (r) { const t = roster.T.splice(+r.dataset.r, 1)[0]; roster.S.push(t.s); roster.S.sort((a, c) => a[0] - c[0]); byId[t.s[0]] = t.s; saveRoster(); fillClasses(); renderAll(); markAllPendingForToday(); refresh(); toast("تمت استعادة التلميذ"); }
        else if (p) { const t = roster.T[+p.dataset.p]; if (!await ask({ title: "حذف نهائي؟", msg: `سيُحذف «${t.s[1]} ${t.s[2]}» نهائيًا مع سجلات حضوره. لا يمكن التراجع عن هذا الإجراء.`, ok: "حذف نهائي", danger: true })) return; roster.T.splice(+p.dataset.p, 1); purgeAttendance([t.s[0]]); saveRoster(); renderAll(); refresh(); }
        else if (e.target.closest("#trAll")) { if (!await ask({ title: "إفراغ السلة؟", msg: `سيتم حذف ${roster.T.length} تلميذ نهائيًا مع سجلات حضورهم.`, ok: "إفراغ", danger: true })) return; purgeAttendance(roster.T.map(t => t.s[0])); roster.T = []; saveRoster(); renderAll(); refresh(); }
      };
    });
  }
  function studentsMore() {
    sheet.open("خيارات قائمة التلاميذ", `
      <button type="button" class="opt" data-m="import"><span class="cell-ic">${icon("i-upload")}</span><span class="cell-t"><b>استيراد من Excel / CSV</b><small>يستبدل القائمة الحالية بقائمة من ملف</small></span></button>
      <button type="button" class="opt" data-m="export"><span class="cell-ic">${icon("i-download")}</span><span class="cell-t"><b>تصدير قائمة التلاميذ</b><small>Excel أو Word أو PDF أو طباعة</small></span></button>
      <button type="button" class="opt" data-m="trash"><span class="cell-ic">${icon("i-trash")}</span><span class="cell-t"><b>سلة المحذوفات</b><small>استعادة التلاميذ المحذوفين</small></span>${roster.T.length ? `<span class="badge">${roster.T.length}</span>` : ""}</button>`, b => {
      b.onclick = e => { const o = e.target.closest("[data-m]"); if (!o) return; sheet.close(); ({ import: () => $("#fileImport").click(), export: () => exportSheet("roster"), trash: trashSheet })[o.dataset.m](); };
    });
  }
  $("#btnStudentsMore").onclick = studentsMore;

  /* التقارير */
  /* التقارير: قائمة الأيام ثم تفاصيل اليوم المختار */
  let repDay = null, repHold = null, repAll = false;
  const REP_N = 5;
  function closeDay() { repDay = null; if (repHold) { const h = repHold; repHold = null; if (h !== date) setDate(h); } }
  function openDay(d) { if (!repHold) repHold = date; repDay = d; if (d !== date) setDate(d); window.scrollTo(0, 0); renderAll(); }
  const dayStatus = d => !cloudReady() ? null : cloud.pending[d] ? { k: "wr", t: "بانتظار الرفع" } : rawGet("synced:" + d) ? { k: "ok", t: "تم الرفع" } : null;
  function renderReports() {
    $("#repList").hidden = !!repDay; $("#repDetail").hidden = !repDay;
    $("#title").textContent = repDay ? "تفاصيل التقرير" : TITLES.reports;
    renderCloudPanel();
    if (repDay) {
      const long = fmtDate(repDay, { weekday: "long", day: "numeric", month: "long", year: "numeric" }), st = dayStatus(repDay), sp = supFor(repDay);
      $("#subtitle").textContent = "تقرير يوم واحد"; $("#repHead").textContent = long;
      $("#repMeta").textContent = [sp ? "المشرف: " + sp : "", st ? st.t : ""].filter(Boolean).join(" • ");
      renderSummary($("#sumReports"));
      if ($("#byClass")) $("#byClass").innerHTML = classStats().map(x => `<div class="crow"><div class="ct"><span>${esc(x.c)}</span><span>${x.p} / ${x.n}</span></div><div class="bar"><i style="width:${pct(x.p, x.n)}%"></i></div></div>`).join("") || '<div class="empty">لا توجد أقسام.</div>';
      return;
    }
    $("#subtitle").textContent = "الأيام المحفوظة على هذا الجهاز";
    const n = roster.S.length, days = store.keys("att:").map(k => k.slice(4)).sort().reverse().map(d => { const m = store.get(attKey(d), {}); return { d, p: Object.keys(m).filter(i => byId[i]).length }; }).filter(x => x.p);
    const shown = repAll ? days : days.slice(0, REP_N);
    $("#daysCount").textContent = days.length ? `${days.length} يوم` : "";
    $("#days").innerHTML = shown.length ? shown.map(x => { const st = dayStatus(x.d), c = pct(x.p, n); return `<button type="button" class="daycard" data-day="${x.d}"><div class="dc-top"><b>${esc(fmtDate(x.d, { weekday: "long", day: "numeric", month: "long", year: "numeric" }))}</b>${st ? `<span class="dc-st ${st.k}">${st.t}</span>` : ""}</div><div class="dc-mid"><span>حضر ${x.p} من ${n}</span><span>${c}%</span></div><div class="bar"><i style="width:${c}%"></i></div></button>`; }).join("") : '<div class="empty panel">لا توجد تقارير بعد. تُحفظ تلقائيًا عند تسجيل أول حضور في يوم.</div>';
    const more = $("#daysMore"); more.hidden = days.length <= REP_N; more.textContent = repAll ? "عرض الأحدث فقط" : `عرض كل التقارير (${days.length})`;
  }
  $("#days").onclick = e => { const b = e.target.closest("[data-day]"); if (b) openDay(b.dataset.day); };
  $("#daysMore").onclick = () => { repAll = !repAll; renderReports(); };
  $("#repBack").onclick = () => { closeDay(); renderAll(); window.scrollTo(0, 0); };
  $("#btnOpenScan").onclick = () => { const d = repDay; repDay = null; repHold = null; go("today"); setDate(d); };
  $("#btnExport").onclick = () => exportSheet("report");
  const NAMES = { all: "جميع التلاميذ", p: "الحاضرون", a: "الغائبون" };
  function reportSpec(scope, withClass) {
    const { P, A } = partition(), n = roster.S.length, list = scope === "p" ? P : scope === "a" ? A : roster.S;
    const dt = fmtDate(date, { weekday: "long", year: "numeric", month: "long", day: "numeric" });
    const spec = { file: `تقرير_المطعم_${NAMES[scope]}_${date}`, title: (scope === "p" ? "قائمة الحضور ليوم " : scope === "a" ? "قائمة الغياب ليوم " : "قائمة الحضور والغياب ليوم ") + dt, tables: [] };
    spec.stats = [{ l: "الإجمالي", v: n }, { l: "الحاضرون", v: P.length }, { l: "الغائبون", v: A.length }, { l: "نسبة الحضور", v: pct(P.length, n) + "%" }];
    if (withClass) spec.tables.push({ title: "الحضور حسب القسم", summary: true, cols: [{ h: "القسم", w: 5, a: "s" }, { h: "العدد", w: 1.6 }, { h: "الحاضرون", w: 1.6 }, { h: "الغائبون", w: 1.6 }], rows: [...classStats().map(x => [x.c, x.n, x.p, x.a]), ["الإجمالي", n, P.length, A.length]] });
    spec.tables.push({ title: `${NAMES[scope]} (${list.length})`, sheet: NAMES[scope], cols: [{ h: "الرقم", w: .9, x: 8 }, { h: "اللقب", w: 1.7, x: 18 }, { h: "الاسم", w: 1.7, x: 18 }, { h: "القسم", w: 3.2, x: 34 }, { h: "الحالة", w: 1, x: 10 }, { h: "الوقت", w: 1, x: 11 }, { h: "ملاحظات", w: 1.8, x: 26 }], rows: list.map(s => [pad3(s[0]), s[1], s[2], roster.C[s[3]], att[s[0]] ? "حاضر" : "غائب", att[s[0]] || "", ""]) });
    const sp = supFor(date); spec.sign = { left: sp ? "المشرف: " + sp : "المشرف", right: CFG.school.signature };
    return spec;
  }
  function rosterSpec(list, label) {
    return { file: "قائمة_التلاميذ_النصف_داخليين", title: "قائمة التلاميذ النصف داخليين" + (label ? " — " + label : "") + ` (${list.length})`, tables: [{ sheet: "التلاميذ", cols: [{ h: "رقم التسلسل", w: 1, x: 12 }, { h: "رقم التلميذ", w: 1.1, x: 12 }, { h: "اللقب والاسم", w: 3, x: 28, a: "s" }, { h: "القسم", w: 3.2, x: 34, a: "s" }, { h: "تاريخ الازدياد", w: 1.5, x: 15 }, { h: "مكان الازدياد", w: 1.8, x: 18 }], rows: list.map((s, i) => [i + 1, pad3(s[0]), `${s[1]} ${s[2]}`.trim(), roster.C[s[3]], s[4] || "", s[5] || ""]) }], sign: { right: CFG.school.signature } };
  }
  const FMT = [["xlsx", "i-xlsx", "Excel", "جدول قابل للتعديل (.xlsx)"], ["docx", "i-docx", "Word", "وثيقة جاهزة للتعديل (.docx)"], ["pdf", "i-pdf", "PDF", "ملف للمشاركة والأرشفة"], ["print", "i-printer", "طباعة", "إرسال مباشر إلى الطابعة"]];
  function exportSheet(mode) {
    const hasFilter = mode === "roster" && ($("#fc").value !== "" || $("#q").value.trim());
    const opts = mode === "report" ? `
      <div class="sec-t">محتوى التقرير</div>
      <div class="seg full" role="radiogroup" id="exScope"><button type="button" role="radio" data-v="all" aria-checked="true">الجميع</button><button type="button" role="radio" data-v="p" aria-checked="false">الحاضرون</button><button type="button" role="radio" data-v="a" aria-checked="false">الغائبون</button></div>
      <label class="check"><input type="checkbox" id="exCls"> إضافة جدول الحضور حسب القسم</label>` : (hasFilter ? `
      <div class="sec-t">نطاق القائمة</div>
      <div class="seg full" role="radiogroup" id="exScope"><button type="button" role="radio" data-v="all" aria-checked="true">كل التلاميذ (${roster.S.length})</button><button type="button" role="radio" data-v="f" aria-checked="false">حسب التصفية (${filtered().length})</button></div>` : "");
    sheet.open(mode === "report" ? "تصدير التقرير" : "تصدير قائمة التلاميذ", `${opts}<div class="sec-t">اختر الصيغة</div>${FMT.map(f => `<button type="button" class="opt" data-fmt="${f[0]}"><span class="cell-ic">${icon(f[1])}</span><span class="cell-t"><b>${f[2]}</b><small>${f[3]}</small></span>${icon("i-chev-l", "chev")}</button>`).join("")}`, b => {
      const sc = $("#exScope", b); if (sc) sc.onclick = e => { const x = e.target.closest("[data-v]"); if (x) $$("button", sc).forEach(y => y.setAttribute("aria-checked", y === x)); };
      b.onclick = async e => {
        const o = e.target.closest("[data-fmt]"); if (!o) return;
        const scope = sc ? $("[aria-checked=true]", sc).dataset.v : "all";
        let spec;
        if (mode === "report") spec = reportSpec(scope, $("#exCls", b).checked);
        else { const c = $("#fc").value; spec = scope === "f" ? rosterSpec(filtered(), c !== "" ? roster.C[c] : "") : rosterSpec(roster.S, ""); }
        await runExport(o.dataset.fmt, spec);
      };
    });
  }
  /* تصدير الحضور حسب القسم (نسبة كل قسم) دون قائمة التلاميذ */
  function classSpec() {
    const { P, A } = partition(), n = roster.S.length, dt = fmtDate(date, { weekday: "long", year: "numeric", month: "long", day: "numeric" });
    const spec = { file: `الحضور_حسب_القسم_${date}`, title: "الحضور حسب القسم ليوم " + dt, tables: [] };
    spec.stats = [{ l: "الإجمالي", v: n }, { l: "الحاضرون", v: P.length }, { l: "الغائبون", v: A.length }, { l: "نسبة الحضور", v: pct(P.length, n) + "%" }];
    spec.tables.push({ title: "نسبة الحضور لكل قسم", sheet: "الحضور حسب القسم", cols: [{ h: "القسم", w: 4.5, x: 34, a: "s" }, { h: "العدد", w: 1.2, x: 10 }, { h: "الحاضرون", w: 1.4, x: 12 }, { h: "الغائبون", w: 1.4, x: 12 }, { h: "نسبة الحضور", w: 1.6, x: 14 }], rows: [...classStats().map(x => [x.c, x.n, x.p, x.a, pct(x.p, x.n) + "%"]), ["الإجمالي", n, P.length, A.length, pct(P.length, n) + "%"]] });
    const sp = supFor(date); spec.sign = { left: sp ? "المشرف: " + sp : "المشرف", right: CFG.school.signature };
    return spec;
  }
  function exportClassSheet() {
    sheet.open("تصدير الحضور حسب القسم", `<p class="muted" style="margin-bottom:6px">جدول بنسبة الحضور لكل قسم، دون قائمة التلاميذ.</p><div class="sec-t">اختر الصيغة</div>${FMT.map(f => `<button type="button" class="opt" data-fmt="${f[0]}"><span class="cell-ic">${icon(f[1])}</span><span class="cell-t"><b>${f[2]}</b><small>${f[3]}</small></span>${icon("i-chev-l", "chev")}</button>`).join("")}`, b => {
      b.onclick = async e => { const o = e.target.closest("[data-fmt]"); if (o) await runExport(o.dataset.fmt, classSpec()); };
    });
  }
  $("#btnExportClass").onclick = exportClassSheet;

  /* حذف تقرير يوم: من هذا الجهاز نهائيًا، ومن السحابة إن كانت المزامنة مفعّلة */
  $("#btnDelDay").onclick = async () => {
    const d = repDay; if (!d) return;
    const cnt = Object.keys(store.get(attKey(d), {}) || {}).length, lbl = fmtDate(d, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
    if (!await ask({ title: "حذف هذا التقرير؟", msg: `سيُحذف تقرير ${lbl} (${cnt} حاضر) من هذا الجهاز نهائيًا${cloudReady() ? "، ومن الإدارة (السحابة) أيضًا" : ""}. لا يمكن التراجع. قد يبقى نسخة على الأجهزة الأخرى حتى تحذفه منها.`, ok: "حذف التقرير", danger: true })) return;
    [attKey(d), metaKey(d), "sup:" + d, "synced:" + d].forEach(rawDel);
    delete cloud.pending[d]; savePending();
    if (d === date) { att = {}; meta = {}; $("#res").innerHTML = ""; }
    let msg = "تم حذف التقرير";
    if (cloudReady()) {
      const q = store.get("del_pending", []) || []; if (!q.includes(d)) { q.push(d); store.set("del_pending", q); }
      const r = await flushDeletes().catch(() => "wait");
      msg = r === "ok" ? "تم حذف التقرير من الجهاز ومن السحابة" : r.startsWith("fail") ? "حُذف من الجهاز، لكن تعذّر الحذف من السحابة — حدّث قواعد Firebase (database.rules.json)" : "حُذف من الجهاز، وسيُحذف من السحابة عند توفر الإنترنت";
    }
    closeDay(); renderAll(); window.scrollTo(0, 0); toast(msg);
  };
  async function runExport(fmt, spec) {
    try {
      if (fmt === "print") { sheet.close(); return Exporter.printDoc(spec); }
      toast(fmt === "pdf" ? "جارٍ إعداد ملف PDF…" : "جارٍ إعداد الملف…");
      const blob = fmt === "xlsx" ? Exporter.xlsx(spec) : fmt === "docx" ? Exporter.docx(spec) : await Exporter.pdf(spec);
      Exporter.save(blob, `${spec.file}.${fmt}`); sheet.close(); toast("بدأ تنزيل الملف");
    } catch (e) { toast("تعذّر إنشاء الملف. يُرجى المحاولة مرة أخرى."); }
  }

  /* ---------- المزامنة السحابية (أعداد فقط — لا بيانات شخصية) ---------- */
  const cloud = { cfg: { on: true, auto: true, url: "", org: "" }, pending: {}, busy: false, last: "", err: "" };
  function loadCloud() {
    const c = store.get("cloud_cfg", null) || {};
    cloud.cfg = { on: true, auto: c.auto === true, url: String(c.url || CFG.cloud.url || "").trim().replace(/\/+$/, ""), org: String(c.org || CFG.cloud.org || "").trim() };
    cloud.pending = store.get("sync_pending2", {}) || {}; rawDel("sync_pending");
  }
  const cloudReady = () => cloud.cfg.on && /^https:\/\//.test(cloud.cfg.url) && cloud.cfg.org;
  const cloudUrl = p => `${cloud.cfg.url}/canteen/${encodeURIComponent(cloud.cfg.org)}/summary${p}`;
  const savePending = () => store.set("sync_pending2", cloud.pending);
  function markPending(d) {
    if (!cloudReady()) return;
    cloud.pending[d] = 1; savePending(); renderSync();
    clearTimeout(markPending.t); if (cloud.cfg.auto && navigator.onLine) markPending.t = setTimeout(() => syncNow(true), 3500);
  }
  const markAllPendingForToday = () => markPending(date);
  function summaryFor(d) {
    const a = d === date ? att : store.get(attKey(d), {}), classes = {}; let p = 0;
    roster.S.forEach(s => { const k = "c" + s[3]; const c = classes[k] || (classes[k] = { c: roster.C[s[3]], n: 0, p: 0 }); c.n++; if (a[s[0]]) { c.p++; p++; } });
    const n = roster.S.length;
    const supStr = (supFor(d) || "المشرف").slice(0, 80);
    return { date: d, total: n, present: p, absent: n - p, rate: pct(p, n), classes, sup: supStr, updatedAt: new Date().toISOString() };
  }
  /* ---------- مزامنة سجل الحضور: رقم التلميذ + وقت الحضور + التاريخ فقط (بدون أسماء) ---------- */
  const devId = (() => { let d = rawGet("dev_id"); if (!d) { d = [...crypto.getRandomValues(new Uint8Array(8))].map(x => (x % 36).toString(36)).join(""); rawSet("dev_id", d); } return d; })();
  const attUrl = p => `${cloud.cfg.url}/canteen/${encodeURIComponent(cloud.cfg.org)}/att${p}`;
  const metaOf = d => d === date ? reconcileFor(att, meta) : reconcileFor(store.get(attKey(d), {}) || {}, store.get(metaKey(d), {}) || {});
  async function pushAtt(d) {
    const m = {}; Object.entries(metaOf(d)).forEach(([id, x]) => { m[id] = { t: x[0], u: x[1], x: x[2] ? 1 : 0 }; });
    if (!Object.keys(m).length) return;
    const r = await fetch(attUrl(`/${d}/${devId}.json`), { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ at: Date.now(), m }) });
    if (!r.ok) throw new Error("HTTP_" + r.status);
  }
  async function pullDay(d) {
    if (!cloudReady() || !navigator.onLine) return false;
    if ((store.get("del_pending", []) || []).includes(d)) return false;
    const r = await fetch(attUrl(`/${d}.json`)); if (!r.ok) throw new Error("HTTP_" + r.status);
    const data = (await r.json()) || {}, local = metaOf(d); let changed = false;
    for (const o of Object.values(data)) {
      for (const [id, v] of Object.entries((o && o.m) || {})) {
        if (!v || typeof v.t !== "string" || typeof v.u !== "number") continue;
        const rm = [v.t, v.u, v.x ? 1 : 0], lm = local[id];
        if (!lm || rm[1] > lm[1]) { local[id] = rm; changed = true; }
      }
    }
    if (changed) {
      const a = {}; Object.entries(local).forEach(([id, m]) => { if (!m[2]) a[id] = m[0]; });
      if (d === date) { att = a; meta = local; }
      Object.keys(a).length ? store.set(attKey(d), a) : rawDel(attKey(d)); store.set(metaKey(d), local);
    }
    return changed;
  }
  /* حذف تقرير يوم من السحابة (الملخص + سجل الحضور). إن تعذّر الاتصال يبقى الحذف في الانتظار. */
  async function cloudDeleteDay(d) {
    for (const u of [cloudUrl(`/${d}.json`), attUrl(`/${d}.json`)]) { const r = await fetch(u, { method: "DELETE" }); if (!r.ok) throw new Error("HTTP_" + r.status); }
  }
  async function flushDeletes() {
    let q = store.get("del_pending", []) || []; if (!q.length) return "none";
    if (!cloudReady() || !navigator.onLine) return "wait";
    let bad = "";
    for (const d of [...q]) { try { await cloudDeleteDay(d); q = q.filter(x => x !== d); } catch (e) { bad = String(e.message || "").replace("HTTP_", ""); } }
    store.set("del_pending", q); return bad ? "fail:" + bad : "ok";
  }
  async function syncNow(silent) {
    if (cloud.busy) return;
    if (!cloudReady()) { if (!silent) toast("المزامنة غير مفعّلة. فعّلها من الإعدادات."); return; }
    if (!navigator.onLine) { if (!silent) toast("لا يوجد اتصال بالإنترنت حالياً"); return renderSync(); }
    const dates = Object.keys(cloud.pending); if (!dates.length) dates.push(date);
    cloud.busy = true; cloud.err = ""; renderSync();
    try {
      await flushDeletes().catch(() => { /* لاحقًا */ });
      let pulled = false;
      for (const d of dates) {
        try { if (await pullDay(d) && d === date) pulled = true; } catch (e) { /* نكمل الرفع */ }
        try {
          const gs = await fetch(cloudUrl(`/${d}.json`));
          if (gs.ok) { const rs = await gs.json(); if (rs && rs.sup) { String(rs.sup).split("، ").filter(x => x && x !== "المشرف").forEach(nm => { const l = supList(d); if (!l.includes(nm)) { l.push(nm); rawSet("sup:" + d, l.join("، ")); } }); } }
        } catch (e) { /* نكمل الرفع */ }
        const r = await fetch(cloudUrl(`/${d}.json`), { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(summaryFor(d)) });
        if (!r.ok) throw new Error("HTTP_" + r.status);
        try { await pushAtt(d); } catch (e) { cloud.err = "تعذّر رفع سجل الحضور — تحقّق من قواعد Firebase"; }
        delete cloud.pending[d]; savePending(); rawSet("synced:" + d, "1");
      }
      if (pulled) renderAll();
      cloud.last = hhmm(); cloud.lastCount = Object.keys(att).length;
      try { store.set("last_up", { d: date, t: cloud.last, c: cloud.lastCount }); } catch (e) {}
      if (!silent && !cloud.err) toast(`تم رفع آخر حضور (${cloud.lastCount} تلميذ) الساعة ${cloud.last} ✓`);
    } catch (e) { cloud.err = "تعذّر الرفع — تحقّق من الرابط وقواعد Firebase"; if (!silent) toast(cloud.err); }
    cloud.busy = false; renderSync(); if (view === "reports") renderCloudPanel();
  }
  setInterval(async () => { if (document.hidden || !roster || !cloudReady() || !cloud.cfg.auto || !navigator.onLine || cloud.busy) return; try { if (await pullDay(date)) renderAll(); } catch (e) { /* لاحقًا */ } }, 20000);
  function renderSync() {
    const p = $("#syncPill"), n = Object.keys(cloud.pending).length; let cls = "", txt = "غير مفعّلة";
    if (cloudReady()) {
      if (cloud.busy) { cls = "wr"; txt = "جارٍ الرفع…"; }
      else if (!navigator.onLine) { cls = "no"; txt = n ? `بلا اتصال • ${n} بانتظار الرفع` : "بلا اتصال"; }
      else if (cloud.err) { cls = "no"; txt = "تعذّر الرفع"; }
      else if (n) { cls = "wr"; txt = `بانتظار الرفع (${n})`; }
      else { cls = "ok"; txt = "متزامن"; }
    }
    p.className = "pill " + cls; $("#syncTxt").textContent = txt;
    /* شريط المزامنة في شاشة المسح */
    const bar = $("#syncbar"), btn = $("#sbBtn"), ready = cloudReady();
    bar.className = "syncbar " + cls;
    const lu = store.get("last_up", null);
    const upInfo = lu && lu.d === date ? `تم رفع آخر حضور (${lu.c} تلميذ) الساعة ${lu.t}` : (cloud.last ? `آخر رفع ${cloud.last}` : (cloud.cfg.auto ? txt : "جاهز للرفع اليدوي"));
    $("#sbTxt").textContent = ready ? (cls === "ok" || !cloud.cfg.auto ? upInfo : txt) : "المزامنة غير مفعّلة";
    $("#sbIc").innerHTML = `<use href="#${ready && cls !== "no" ? "i-cloud" : "i-cloud-off"}"/>`;
    btn.disabled = ready && cloud.busy;
    btn.className = "btn " + (!ready || n ? "primary" : "tonal");
    $("#sbLbl").textContent = !ready ? "إعداد المزامنة" : cloud.busy ? "جارٍ الرفع…" : n ? "رفع التقرير" : "رفع الحضور";
  }
  function syncClick() { if (!cloudReady()) return cloudSheet(); cloud.pending[date] = 1; savePending(); syncNow(false); }
  $("#sbBtn").onclick = syncClick;
  function renderCloudPanel() {
    const el = $("#cloudBody");
    if (!cloudReady()) { el.innerHTML = `<div class="cloud-stat">${icon("i-cloud-off")}<span>المزامنة غير مفعّلة</span></div><button type="button" class="btn tonal block" id="cldCfg">${icon("i-settings")}إعداد المزامنة</button>`; $("#cldCfg").onclick = cloudSheet; return; }
    const n = Object.keys(cloud.pending).length, st = cloud.busy ? "جارٍ الرفع…" : cloud.err ? cloud.err : !navigator.onLine ? "بلا اتصال بالإنترنت" : n ? `بانتظار رفع ${n} يوم` : "آخر ملخص مرفوع" + (cloud.last ? " الساعة " + cloud.last : "") + " ✓";
    el.innerHTML = `<div class="cloud-stat">${icon(navigator.onLine && !cloud.err ? "i-cloud" : "i-cloud-off")}<span>${esc(st)}</span></div><div class="cloud-btns"><button type="button" class="btn primary" id="cldPullAll">${icon("i-download")}جلب الكل</button><button type="button" class="btn tonal" id="cldList">${icon("i-chart")}تقارير الإدارة</button></div>`;
    $("#cldPullAll").onclick = pullAllFromCloud; $("#cldList").onclick = cloudList;
  }

  async function pullAllFromCloud() {
    if (!cloudReady()) return cloudSheet();
    if (!navigator.onLine) return toast("لا يوجد اتصال بالإنترنت");
    const btn = $("#cldPullAll"); if (btn) { btn.disabled = true; btn.dataset.old = btn.textContent; btn.textContent = "جارٍ الجلب…"; }
    try {
      const r = await fetch(cloudUrl(".json?orderBy=%22%24key%22&limitToLast=60"));
      if (!r.ok) throw new Error("HTTP_" + r.status);
      const data = (await r.json()) || {}, keys = Object.keys(data);
      let updated = 0;
      for (const k of keys) {
        const x = data[k] || {};
        if (x.sup && x.sup !== "المشرف") rawSet("sup:" + k, x.sup);
        try { if (await pullDay(k)) updated++; rawSet("synced:" + k, "1"); } catch (e) { /* نكمل */ }
      }
      renderAll();
      toast(updated ? `تم جلب وتحديث ${updated} تقرير من السحابة` : (keys.length ? "جميع التقارير محدّثة بالفعل ✓" : "لا توجد تقارير في السحابة بعد"));
    } catch (e) { toast("تعذّر جلب التقارير — تحقّق من الاتصال وقواعد Firebase"); }
    if (btn) { btn.disabled = false; btn.textContent = btn.dataset.old || "جلب الكل"; }
  }


  async function cloudList() {
    if (!cloudReady()) return cloudSheet();
    if (!navigator.onLine) return toast("لا يوجد اتصال بالإنترنت");
    sheet.open("تقارير الإدارة", '<p class="muted">جارٍ جلب الملخصات المرفوعة…</p>', async b => {
      try {
        const r = await fetch(cloudUrl('.json?orderBy=%22%24key%22&limitToLast=30')); if (!r.ok) throw new Error("HTTP_" + r.status);
        const data = (await r.json()) || {}, keys = Object.keys(data).sort().reverse();
        if (!keys.length) { b.innerHTML = '<div class="empty">لا توجد ملخصات مرفوعة بعد.</div>'; return; }
        b.innerHTML = `<div class="list">${keys.map(k => { const x = data[k] || {}; return `<button type="button" class="item" data-cd="${esc(k)}"><span class="avatar">${icon("i-calendar")}</span><div class="meta"><b>${esc(fmtDate(k, { weekday: "long", day: "numeric", month: "long" }))}</b><small>حضر ${esc(x.present ?? 0)} من ${esc(x.total ?? 0)} (${esc(x.rate ?? 0)}%) • ${esc(x.sup || "")}</small></div>${icon("i-chev-l", "chev")}</button>`; }).join("")}</div>`;
        b.onclick = e => { const o = e.target.closest("[data-cd]"); if (o) cloudDetail(o.dataset.cd, data[o.dataset.cd] || {}); };
      } catch (e) { b.innerHTML = '<div class="empty">تعذّر الاتصال بـ Firebase. تحقّق من الرابط وقواعد القراءة.</div>'; }
    });
  }
  function cloudDetail(k, x) {
    const cl = Object.values(x.classes || {}).sort((a, b) => String(a.c).localeCompare(String(b.c), "ar"));
    sheet.open(fmtDate(k, { weekday: "long", day: "numeric", month: "long" }), `<div class="kv"><div><b>${esc(x.present ?? 0)}</b><span>حاضر</span></div><div><b>${esc(x.absent ?? 0)}</b><span>غائب</span></div><div><b>${esc(x.rate ?? 0)}%</b><span>نسبة الحضور</span></div></div><p class="muted small">المشرف: ${esc(x.sup || "—")}${x.updatedAt ? " • آخر تحديث " + esc(new Date(x.updatedAt).toLocaleTimeString("ar-DZ-u-nu-latn", { hour: "2-digit", minute: "2-digit" })) : ""}</p><div class="byclass" style="margin-top:8px">${cl.map(c => `<div class="crow"><div class="ct"><span>${esc(c.c)}</span><span>${esc(c.p)} / ${esc(c.n)}</span></div><div class="bar"><i style="width:${pct(c.p, c.n)}%"></i></div></div>`).join("")}</div><div class="row-actions"><button type="button" class="btn primary" id="cdOpen">جلب وفتح للتصدير</button><button type="button" class="btn ghost" id="cdBack">رجوع</button></div>`, b => {
      $("#cdBack", b).onclick = cloudList;
      $("#cdOpen", b).onclick = async () => {
        if (x.sup && x.sup !== "المشرف") rawSet("sup:" + k, x.sup);
        try { await pullDay(k); } catch (e) { /* نفتح المحلي */ }
        sheet.close(); openDay(k); toast("تم فتح تقرير " + k);
      };
    });
  }
  function cloudSheet() {
    const c = cloud.cfg;
    sheet.open("المزامنة مع الإدارة", `
      <div class="cell static note" style="border-radius:14px;margin-bottom:14px"><span class="cell-ic ok">${icon("i-shield")}</span><span class="cell-t"><small>يُرفع الرقم التسلسلي للتلميذ ووقت الحضور وتاريخه وأعداد الأقسام فقط. الأسماء وتواريخ الميلاد لا تُرفع أبدًا، وتُبنى الأسماء في التقرير من القائمة المحلية على كل جهاز.</small></span></div>
      <label class="check"><input type="checkbox" id="clAuto"${c.auto ? " checked" : ""}> رفع تلقائي في الخلفية (وإلا يبقى الرفع يدوياً بزر «رفع الحضور»)</label>
      <label class="field" style="margin-top:8px"><span>رابط قاعدة البيانات (Firebase Realtime Database)</span><input id="clUrl" type="text" dir="ltr" value="${esc(c.url)}" placeholder="https://your-project-default-rtdb.firebaseio.com"></label>
      <label class="field"><span>رمز المؤسسة (مسار الحفظ)</span><input id="clOrg" type="text" dir="ltr" value="${esc(c.org)}" placeholder="malek_bennabi_2026"></label>
      <div class="row-actions"><button type="button" class="btn primary" id="clSave">حفظ واختبار الاتصال</button></div>`, b => {
      $("#clSave", b).onclick = async () => {
        const url = $("#clUrl", b).value.trim().replace(/\/+$/, ""), org = $("#clOrg", b).value.trim().replace(/[^A-Za-z0-9_-]/g, "");
        if (url && !/^https:\/\//.test(url)) return toast("يجب أن يبدأ رابط Firebase بـ https://");
        cloud.cfg = { on: true, auto: $("#clAuto", b).checked, url, org: org || cloud.cfg.org }; store.set("cloud_cfg", cloud.cfg);
        if (!cloudReady()) { sheet.close(); renderAll(); return toast("تم حفظ الإعدادات"); }
        try {
          const r = await fetch(cloudUrl("/_ping.json"), { method: "GET" });
          if (r.status === 401 || r.status === 403) throw new Error("RULES");
          sheet.close(); cloud.err = ""; toast("تم الحفظ والاتصال بنجاح"); markPending(date);
        } catch (e) { sheet.close(); toast("تم الحفظ، لكن تعذّر الاتصال — تحقّق من الرابط وقواعد Firebase"); }
        renderAll();
      };
    });
  }
  window.addEventListener("online", () => { renderSync(); if (cloud.cfg.auto && Object.keys(cloud.pending).length) syncNow(true); });
  window.addEventListener("offline", renderSync);
  $("#syncPill").onclick = () => { go("reports"); setTimeout(() => { const p = $("#cloudPanel"); p && p.scrollIntoView({ behavior: "smooth", block: "center" }); }, 60); };
  $("#setCloud").onclick = cloudSheet;

  /* ---------- الإعدادات ---------- */
  function supSheet() {
    sheet.open("اسم المشرف", `<p class="muted" style="margin-bottom:12px">يُدرج الاسم تلقائياً في تقارير الحضور اليومية التي تسجّلها. يمكنك تعديله في أي وقت.</p><label class="field"><span>الاسم واللقب</span><input id="supIn" type="text" value="${esc(supName)}" placeholder="مثال: أحمد بن علي"></label><div class="row-actions"><button type="button" class="btn primary" id="supSave">حفظ الاسم</button></div>`, b => {
      const save = () => { const t = $("#supIn", b).value.trim(); if (!t) return toast("يُرجى كتابة الاسم أولاً"); supName = t; rawSet("sup_name", t); rawSet("sup_asked", "1"); sheet.close(); renderAll(); toast("تم حفظ اسم المشرف"); };
      $("#supSave", b).onclick = save; $("#supIn", b).onkeydown = e => { if (e.key === "Enter") save(); };
      setTimeout(() => $("#supIn", b).focus(), 80);
    });
  }
  $("#setSup").onclick = supSheet;
  function applyTheme() {
    const t = rawGet("theme"), root = document.documentElement;
    if (t === "dark" || t === "light") root.dataset.theme = t; else delete root.dataset.theme;
    const dark = t === "dark" || (t !== "light" && matchMedia("(prefers-color-scheme:dark)").matches);
    const m = $('meta[name="theme-color"]'); if (m) m.content = dark ? "#0b1519" : "#0b4a5a";
    $$("[data-theme]", $(".seg")).forEach(b => b.setAttribute("aria-checked", String(b.dataset.theme === (t === "dark" || t === "light" ? t : "auto"))));
  }
  $(".seg").onclick = e => { const b = e.target.closest("[data-theme]"); if (!b) return; b.dataset.theme === "auto" ? rawDel("theme") : rawSet("theme", b.dataset.theme); applyTheme(); };
  matchMedia("(prefers-color-scheme:dark)").addEventListener && matchMedia("(prefers-color-scheme:dark)").addEventListener("change", applyTheme);
  function renderSettings() {
    $("#setSupVal").textContent = supName || "غير محدد";
    $("#setCloudVal").textContent = !cloudReady() ? "غير مربوط" : cloud.cfg.auto ? "رفع تلقائي في الخلفية" : "رفع يدوي بزر «رفع الحضور»";
    const lb = rawGet("last_backup"); $("#setBackupVal").textContent = lb ? "آخر نسخة: " + new Date(lb).toLocaleDateString("ar-DZ-u-nu-latn", { day: "numeric", month: "long", year: "numeric" }) : "لم تُنشأ نسخة بعد";
    $("#setInstall").hidden = isStandalone() || !(state.installEvt || /iphone|ipad|ipod|android/i.test(navigator.userAgent)); $("#ver").textContent = CFG.version;
  }
  const isStandalone = () => matchMedia("(display-mode:standalone)").matches || navigator.standalone === true;

  /* نسخ احتياطي */
  async function doBackup() {
    const attendance = {}; store.keys("att:").forEach(k => attendance[k] = store.get(k, {}));
    const data = { version: 2, exportedAt: new Date().toISOString(), roster: { C: roster.C, S: roster.S, T: roster.T, ns: roster.ns }, attendance };
    Exporter.save(new Blob([JSON.stringify(data)], { type: "application/json" }), `نسخة_احتياطية_المطعم_${todayStr()}.json`);
    rawSet("last_backup", data.exportedAt); renderAll(); toast("تم إنشاء النسخة الاحتياطية");
  }
  $("#setBackup").onclick = doBackup; $("#setRestore").onclick = () => $("#fileBackup").click();
  $("#fileBackup").onchange = async e => {
    const f = e.target.files[0]; e.target.value = ""; if (!f) return;
    let d; try { d = JSON.parse(await f.text()); if (!(d && d.roster && Array.isArray(d.roster.C) && Array.isArray(d.roster.S))) throw 0; } catch (x) { return toast("ملف النسخة الاحتياطية غير صالح"); }
    const days = Object.keys(d.attendance || {}).length;
    sheet.open("استعادة نسخة احتياطية", `<p class="muted" style="margin-bottom:12px">تحتوي النسخة على ${d.roster.S.length} تلميذ و${days} يوم حضور. اختر طريقة الاستعادة:</p>
      <button type="button" class="opt" data-bk="merge"><span class="cell-ic">${icon("i-users")}</span><span class="cell-t"><b>دمج الحضور فقط</b><small>يُبقي القائمة الحالية ويضيف تسجيلات النسخة (مفيد عند استعمال أكثر من جهاز)</small></span></button>
      <button type="button" class="opt danger" data-bk="replace"><span class="cell-ic" style="background:var(--no-soft);color:var(--no)">${icon("i-restore")}</span><span class="cell-t"><b>استبدال كل شيء</b><small>القائمة وسجلات الحضور تُستبدل بمحتوى النسخة</small></span></button>`, b => {
      b.onclick = async ev => {
        const o = ev.target.closest("[data-bk]"); if (!o) return;
        if (o.dataset.bk === "replace") {
          if (!await ask({ title: "استبدال كل البيانات؟", msg: "سيتم استبدال القائمة وسجلات الحضور الحالية بمحتوى النسخة الاحتياطية.", ok: "استبدال", danger: true })) return;
          store.keys("att:").forEach(rawDel); setRoster(d.roster); saveRoster();
        } else {
          Object.entries(d.attendance || {}).forEach(([k, m]) => { if (!k.startsWith("att:") || !m || typeof m !== "object") return; const cur = store.get(k, {}); Object.entries(m).forEach(([id, t]) => { if (!cur[id] || String(t) < String(cur[id])) cur[id] = t; }); store.set(k, cur); });
        }
        Object.entries(o.dataset.bk === "replace" ? (d.attendance || {}) : {}).forEach(([k, m]) => { if (k.startsWith("att:")) store.set(k, m); });
        sheet.close(); fillClasses(); loadAtt(); renderAll(); toast("تمت استعادة النسخة الاحتياطية");
      };
    });
  };

  /* خطر: مسح اليوم / القائمة الأصلية */

  $("#setRestoreList").onclick = async () => {
    if (!await ask({ title: "استعادة القائمة الأصلية؟", msg: "سيتم تجاهل كل الإضافات والتعديلات وحالات الحذف، واستعادة القائمة الأصلية للتلاميذ.", ok: "استعادة", danger: true })) return;
    const orig = store.get("roster_orig", null) || window.ROSTER_PLAIN;
    if (orig) { setRoster({ C: orig.C, S: orig.S, T: [], ns: 1 }); saveRoster(); fillClasses(); renderAll(); return toast("تمت استعادة القائمة الأصلية"); }
    sheet.open("رمز المؤسسة", `<p class="muted" style="margin-bottom:12px">أدخل رمز المؤسسة لفك تشفير القائمة الأصلية.</p><label class="field"><input id="rsPass" type="password" dir="ltr" autocapitalize="characters" placeholder="XXXXX-XXXXX"></label><p class="field-err" id="rsErr" hidden></p><div class="row-actions"><button type="button" class="btn primary" id="rsGo">استعادة</button></div>`, b => {
      $("#rsGo", b).onclick = async () => {
        try { const r = await decryptRoster($("#rsPass", b).value); store.set("roster_orig", { C: r.C, S: r.S }); setRoster({ C: r.C, S: r.S, T: [], ns: 1 }); saveRoster(); sheet.close(); fillClasses(); renderAll(); toast("تمت استعادة القائمة الأصلية"); }
        catch (e) { const er = $("#rsErr", b); er.textContent = "الرمز غير صحيح."; er.hidden = false; }
      };
    });
  };

  /* حول التطبيق + التثبيت */
  $("#setAbout").onclick = () => sheet.open("حول التطبيق والدعم", `
    <div class="hero"><div class="mark big" style="margin-bottom:0">${icon("i-book")}</div><h3>نظام إدارة حضور المطعم المدرسي</h3><p>إعداد وتطوير: الأستاذ محمد جحافي</p><small>Mohammed DJAHAFI • الإصدار ${esc(CFG.version)}</small></div>
    <a class="link-card" href="mailto:mohameddjahafi20@gmail.com"><span class="cell-ic">${icon("i-mail")}</span><span class="cell-t"><b>البريد الإلكتروني للدعم والاقتراحات</b><small>mohameddjahafi20@gmail.com</small></span></a>
    <a class="link-card" href="https://web.facebook.com/dm.cs.academy" target="_blank" rel="noopener"><span class="cell-ic">${icon("i-link")}</span><span class="cell-t"><b>صفحة فيسبوك — CS Academy</b><small>facebook.com/dm.cs.academy</small></span></a>
    <div class="cell static note" style="border-radius:14px"><span class="cell-ic ok">${icon("i-shield")}</span><span class="cell-t"><small>هذا التطبيق مجاني وموجّه لخدمة وتيسير مهام إدارة المطعم المدرسي في الثانويات. قائمة التلاميذ (الأسماء) محفوظة على جهازك فقط. ما يُرفع إلى السحابة: الرقم التسلسلي ووقت الحضور وأعداد الأقسام.</small></span></div>`);
  async function doInstall() {
    if (state.installEvt) { state.installEvt.prompt(); try { await state.installEvt.userChoice; } catch (e) { /* لا شيء */ } state.installEvt = null; renderAll(); return; }
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent), inapp = /FBAN|FBAV|Instagram|WhatsApp|Telegram|Line\//i.test(navigator.userAgent);
    sheet.open("تثبيت التطبيق", `<p style="margin-bottom:10px">ثبّت التطبيق على هاتفك أو حاسوبك للفتح السريع والعمل دون إنترنت.</p><p class="muted" style="padding:12px;background:var(--surface2);border-radius:14px;line-height:1.8">${inapp ? "أنت تفتح الرابط داخل متصفح تطبيق (مثل واتساب أو فيسبوك) يمنع التثبيت. اضغط القائمة (⋮) واختر «الفتح في Chrome»." : ios ? "على آيفون/آيباد (Safari): اضغط زر المشاركة أسفل الشاشة ثم اختر «إضافة إلى الشاشة الرئيسية»." : "من قائمة Chrome (⋮ في الأعلى) اختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية»."}</p>`);
  }
  $("#setInstall").onclick = doInstall;
  window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); state.installEvt = e; renderAll(); });
  window.addEventListener("appinstalled", () => { state.installEvt = null; renderAll(); toast("تم تثبيت التطبيق بنجاح"); });

  /* ---------- الاستيراد من Excel / CSV ---------- */
  function normDob(t) {
    t = LATIN(t || "").trim(); if (!t) return "";
    if (/^\d{5}$/.test(t)) { const d = new Date(Date.UTC(1899, 11, 30) + (+t) * 864e5); if (!isNaN(d)) return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`; }
    let m = t.match(/^(\d{4})[\/-](\d{1,2})[\/-](\d{1,2})/); if (m) return `${m[1]}-${pad2(m[2])}-${pad2(m[3])}`;
    m = t.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})/); return m ? `${m[3]}-${pad2(m[2])}-${pad2(m[1])}` : t;
  }
  function detectRoster(rows) {
    if (rows.length < 2) return null;
    const head = rows[0].map(h => normName(h || "")), find = names => head.findIndex(h => h && names.some(n => h.includes(normName(n))));
    let iId = find(["رقم التلميذ", "الرقم", "id"]), iLast = find(["اللقب"]), iFirst = find(["الاسم"]), iFull = find(["اللقب والاسم", "الاسم واللقب"]), iCls = find(["القسم"]), iDob = find(["تاريخ الازدياد", "تاريخ الميلاد"]), iPob = find(["مكان الازدياد", "مكان الميلاد"]);
    if (iLast === iFull && iFull >= 0) iLast = -1; if (iFirst === iFull && iFull >= 0) iFirst = -1;
    if (iFull < 0 && iLast < 0 && iFirst < 0) { if (head.length >= 6) { iId = 1; iFull = 2; iCls = 3; iDob = 4; iPob = 5; } else if (head.length >= 4) { iId = 0; iLast = 1; iFirst = 2; iCls = 3; iDob = 4; iPob = 5; } }
    const C = [], S = [], used = new Set(); let next = 1;
    for (let r = 1; r < rows.length; r++) {
      const row = rows[r]; if (!row || !row.some(Boolean)) continue;
      let last = "", first = "";
      if (iLast >= 0 && iFirst >= 0) { last = (row[iLast] || "").trim(); first = (row[iFirst] || "").trim(); }
      else if (iFull >= 0) { const w = (row[iFull] || "").trim().split(/\s+/); first = w.length > 1 ? w.pop() : ""; last = w.join(" "); }
      if (!last && !first) continue;
      let id = iId >= 0 ? parseInt(LATIN(row[iId] || ""), 10) : 0;
      if (!(id > 0) || used.has(id)) { while (used.has(next)) next++; id = next; } used.add(id);
      const cls = (iCls >= 0 ? (row[iCls] || "").trim() : "") || "بدون قسم"; let ci = C.indexOf(cls); if (ci < 0) { C.push(cls); ci = C.length - 1; }
      S.push([id, last || first, last ? first : "", ci, iDob >= 0 ? normDob(row[iDob]) : "", iPob >= 0 ? (row[iPob] || "").trim() : ""]);
    }
    return S.length ? { C, S } : null;
  }
  async function importRoster(file) {
    try {
      const r = detectRoster(await Exporter.readTable(file));
      if (!r) { toast("لم يُعثر على بيانات تلاميذ صالحة في الملف"); return false; }
      if (roster && !await ask({ title: "استبدال قائمة التلاميذ؟", msg: `تمت قراءة ${r.S.length} تلميذًا في ${r.C.length} قسمًا. سيتم استبدال القائمة الحالية.`, ok: "استبدال", danger: true })) return false;
      setRoster({ C: r.C, S: r.S, T: [], ns: 1 }); saveRoster(); toast(`تم استيراد ${r.S.length} تلميذًا بنجاح`); return true;
    } catch (e) { toast(e && e.message === "NO_DS" ? "المتصفح قديم لقراءة XLSX المضغوط؛ احفظ الملف بصيغة CSV ثم استورده." : "تعذّر قراءة الملف — تأكّد من صيغة XLSX أو CSV"); return false; }
  }
  $("#fileImport").onchange = async e => {
    const f = e.target.files[0]; e.target.value = ""; if (!f) return;
    const wasLocked = !roster;
    if (await importRoster(f)) { if (wasLocked) start(); else { fillClasses(); renderAll(); } }
  };

  /* ---------- شاشة القفل (قائمة مشفّرة) ---------- */
  const normPass = s => LATIN(s).toUpperCase().replace(/[^A-Z0-9]/g, "");
  async function decryptRoster(pass) {
    const E = window.ROSTER_ENC; if (!E) throw new Error("NO_ENC");
    const b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
    const k0 = await crypto.subtle.importKey("raw", new TextEncoder().encode(normPass(pass)), "PBKDF2", false, ["deriveKey"]);
    const key = await crypto.subtle.deriveKey({ name: "PBKDF2", salt: b64(E.salt), iterations: E.it, hash: "SHA-256" }, k0, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
    return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: b64(E.iv) }, key, b64(E.ct))));
  }
  function showLock() { $("#app").hidden = true; $("#lock").hidden = false; }
  $("#lockForm").onsubmit = async e => {
    e.preventDefault(); const err = $("#lockErr"), btn = $("#lockGo"); err.hidden = true;
    if (!window.crypto || !crypto.subtle) { err.textContent = "هذا المتصفح لا يدعم التشفير. افتح التطبيق عبر رابط HTTPS أو استورد القائمة من ملف Excel."; err.hidden = false; return; }
    btn.disabled = true; btn.textContent = "جارٍ فتح القائمة…";
    try { const r = await decryptRoster($("#lockPass").value); store.set("roster_orig", { C: r.C, S: r.S }); setRoster({ C: r.C, S: r.S, T: [], ns: 1 }); saveRoster(); $("#lockPass").value = ""; start(); }
    catch (x) { err.textContent = "رمز المؤسسة غير صحيح. تأكّد من الأحرف الإنجليزية والأرقام."; err.hidden = false; }
    btn.disabled = false; btn.textContent = "فتح القائمة";
  };
  $("#lockImport").onclick = () => $("#fileImport").click();

  /* ---------- رسم الواجهة ---------- */
  function renderAll() {
    if (!roster) return;
    renderDate(); renderNotices(); renderSync(); applyThemeUI();
    $("#subtitle").textContent = view === "students" ? `${roster.S.length} تلميذ نصف داخلي` : view === "settings" ? "ثانوية مالك بن نبي — بوقادير" : view === "reports" ? "الأيام المحفوظة" : "ثانوية مالك بن نبي — بوقادير";
    if (view === "today") { renderSummary($("#sumToday")); renderRecent(); }
    else if (view === "students") renderStudents();
    else if (view === "reports") renderReports();
    else if (view === "settings") renderSettings();
  }
  const applyThemeUI = () => { /* الحالة المرئية للمظهر تُحدَّث في applyTheme */ };

  function loadFonts() {
    const l = document.createElement("link"); l.rel = "stylesheet"; l.href = "https://fonts.googleapis.com/css2?family=Cairo:wght@500;700;800&display=swap"; document.head.appendChild(l);
  }
  function registerSW() {
    if (!("serviceWorker" in navigator)) return;
    const had = !!navigator.serviceWorker.controller;
    let reloaded = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (!had || reloaded) return;
      state.updated = true; renderNotices();
      if (!sheetEl.open && !$("#confirm").open && !camStream) {
        reloaded = true;
        toast("تم تحديث التطبيق — جارٍ التفعيل…");
        setTimeout(() => location.reload(), 700);
      }
    });
    navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then(reg => {
      const chk = () => { if (navigator.onLine) reg.update().catch(() => {}); };
      setTimeout(chk, 1500);
      window.addEventListener("online", chk);
      document.addEventListener("visibilitychange", () => { if (!document.hidden) chk(); });
    }).catch(() => { /* لا شيء */ });
  }

  let started = false;
  function start() {
    $("#lock").hidden = true; $("#app").hidden = false;
    loadCloud(); loadAtt(); fillClasses();
    const v = (location.hash || "").slice(1); go(TITLES[v] ? v : "today", false);
    try { history.replaceState(view, "", "#" + view); } catch (e) { /* لا شيء */ }
    if (!started) { started = true; registerSW(); try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch (e) { /* لا شيء */ } }
    if (cloudReady() && navigator.onLine && cloud.cfg.auto) { if (Object.keys(cloud.pending).length) syncNow(true); else pullDay(date).then(c => c && renderAll()).catch(() => { /* لاحقًا */ }); }
    if (!supName && !rawGet("sup_asked")) { setTimeout(() => { if (!sheetEl.open && !$("#confirm").open) { rawSet("sup_asked", "1"); supSheet(); } }, 500); }
  }

  /* ---------- الإقلاع ---------- */
  applyTheme(); loadFonts();
  const saved = store.get("roster", null);
  if (saved && Array.isArray(saved.S) && Array.isArray(saved.C)) { setRoster(saved); start(); }
  else if (window.ROSTER_PLAIN && Array.isArray(window.ROSTER_PLAIN.S)) { setRoster({ C: window.ROSTER_PLAIN.C, S: window.ROSTER_PLAIN.S, T: [], ns: 1 }); saveRoster(); start(); }
  else showLock();
})();
