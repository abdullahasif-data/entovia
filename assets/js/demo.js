"use strict";
const SV = "?v=2"; // bump when sample files change: old copies stay in browser caches for 30 days
const GENUS = ["Aedes", "Anopheles", "Culex"];
const SITE_NAMES = ["tire", "bottle", "pot", "drain", "coconut", "water"];
const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const GCOL = g => css("--" + g.toLowerCase());
const SITE_COL = ["#7b61ff", "#16a34a", "#f97316", "#0ea5e9", "#a16207", "#2563eb"];
const T_PHOTO = 0.76, T_AUDIO = 0.72, UNSURE = 0.5, DET_CONF = 0.30, SITE_CONF = 0.30, W_AUDIO = 0.25;
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const pct = v => (100 * v).toFixed(0) + "%";
let SAMPLES = null, lastPhoto = null, lastAudio = null;

/* ---------- loading with real byte progress ---------- */
const MODELS = {
  detector: { files: ["models/detector.onnx"], mb: 13.0 },
  classifier: { files: ["models/classifier.onnx"], mb: 20.7 },
  breeding: { files: ["models/breeding.onnx"], mb: 12.8 },
  audio: { files: ["models/audio.onnx"], mb: 5.1 },
};
const sessions = {}, loading = {};
let got = 0, want = 0;
function setStatus(text, frac, cls) {
  $("statusText").textContent = text;
  $("statusBar").style.width = (frac == null ? 0 : Math.min(100, frac * 100)) + "%";
  $("statusBar").parentElement.hidden = frac == null;
  $("status").className = "status " + (cls || "");
}
async function fetchBytes(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(url + " returned " + r.status);
  const reader = r.body.getReader(), parts = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value); n += value.length; got += value.length;
    setStatus(`Downloading models ${(got / 1e6).toFixed(1)} of ${want.toFixed(1)} MB`, got / 1e6 / want);
  }
  const out = new Uint8Array(n); let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
function model(name) {
  if (sessions[name]) return Promise.resolve(sessions[name]);
  if (!loading[name]) {
    want += MODELS[name].mb;
    loading[name] = (async () => {
      const parts = await Promise.all(MODELS[name].files.map(fetchBytes));
      let buf = parts[0];
      if (parts.length > 1) { buf = new Uint8Array(parts.reduce((a, p) => a + p.length, 0)); let o = 0; for (const p of parts) { buf.set(p, o); o += p.length; } }
      sessions[name] = await ort.InferenceSession.create(buf, { executionProviders: ["wasm"], graphOptimizationLevel: "all" });
      if (Object.keys(sessions).length === Object.keys(MODELS).length) setStatus("Ready. Running offline in this tab", null, "ready");
      return sessions[name];
    })().catch(e => { setStatus("Could not load the models: " + e.message, null, "err"); delete loading[name]; want -= MODELS[name].mb; throw e; });
  }
  return loading[name];
}

/* ---------- image helpers ---------- */
async function bitmapFrom(blob) {
  try { return await createImageBitmap(blob, { imageOrientation: "from-image", colorSpaceConversion: "none", premultiplyAlpha: "none" }); }
  catch (e) { return await createImageBitmap(blob); }
}
function canvasOf(w, h) { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; }
const PIX = new WeakMap();
function pixels(bmp) { // raw RGBA of the whole photo, once per photo
  if (!PIX.has(bmp)) { const ctx = canvasOf(bmp.width, bmp.height).getContext("2d", { willReadFrequently: true }); ctx.drawImage(bmp, 0, 0); PIX.set(bmp, ctx.getImageData(0, 0, bmp.width, bmp.height).data); }
  return PIX.get(bmp);
}
/* OpenCV INTER_LINEAR (what Ultralytics letterbox uses): 2 taps, 11-bit fixed-point weights. Returns RGB bytes. */
function resizeCV(src, W, H, dw, dh) {
  const tap = (n, dn) => { const s = n / dn, i0 = new Int32Array(dn), i1 = new Int32Array(dn), a0 = new Int32Array(dn), a1 = new Int32Array(dn);
    for (let d = 0; d < dn; d++) { let f = (d + 0.5) * s - 0.5, i = Math.floor(f); f -= i;
      if (i < 0) { i = 0; f = 0; } if (i >= n - 1) { i = n - 1; f = 0; }
      i0[d] = i; i1[d] = Math.min(i + 1, n - 1); a0[d] = Math.round((1 - f) * 2048); a1[d] = Math.round(f * 2048); }
    return [i0, i1, a0, a1]; };
  const [x0, x1, ax0, ax1] = tap(W, dw), [y0, y1, ay0, ay1] = tap(H, dh), out = new Uint8Array(dw * dh * 3);
  const row = (y, buf) => { for (let d = 0; d < dw; d++) for (let c = 0; c < 3; c++) buf[d * 3 + c] = src[(y * W + x0[d]) * 4 + c] * ax0[d] + src[(y * W + x1[d]) * 4 + c] * ax1[d]; };
  const r0 = new Int32Array(dw * 3), r1 = new Int32Array(dw * 3);
  for (let d = 0; d < dh; d++) { // cv::VResizeLinear for 8-bit: ((b0*(S0>>4))>>16) + ((b1*(S1>>4))>>16) + 2 >> 2
    row(y0[d], r0); row(y1[d], r1); const b0 = ay0[d], b1 = ay1[d];
    for (let k = 0; k < dw * 3; k++) out[d * dw * 3 + k] = Math.min(255, (Math.floor(b0 * (r0[k] >> 4) / 65536) + Math.floor(b1 * (r1[k] >> 4) / 65536) + 2) >> 2);
  }
  return out;
}
/* PIL BILINEAR with antialias (what torchvision Resize does on a PIL image): triangle filter, 22-bit weights, horizontal pass first */
function resizePIL(src, W, rect, dw, dh) {
  const [sx, sy, sw, sh] = rect, P = 22;
  const coeffs = (n, dn, off) => { const scale = n / dn, fs = Math.max(scale, 1), sup = fs, list = [];
    for (let d = 0; d < dn; d++) { const c = (d + 0.5) * scale; const lo = Math.max(Math.trunc(c - sup + 0.5), 0), hi = Math.min(Math.trunc(c + sup + 0.5), n);
      const w = []; let tot = 0; for (let i = lo; i < hi; i++) { const t = Math.abs((i - c + 0.5) / fs), v = t < 1 ? 1 - t : 0; w.push(v); tot += v; }
      list.push([lo + off, w.map(v => { v = tot ? v / tot : 0; return v < 0 ? Math.trunc(-0.5 + v * (1 << P)) : Math.trunc(0.5 + v * (1 << P)); })]); }
    return list; };
  const cx = coeffs(sw, dw, sx), cy = coeffs(sh, dh, sy), half = 1 << (P - 1), clip = v => v < 0 ? 0 : v > 255 ? 255 : v;
  const y0 = cy[0][0], y1 = cy[dh - 1][0] + cy[dh - 1][1].length, tmp = new Uint8Array((y1 - y0) * dw * 3);
  for (let y = y0; y < y1; y++) for (let d = 0; d < dw; d++) { const [lo, w] = cx[d];
    for (let c = 0; c < 3; c++) { let s = half; for (let k = 0; k < w.length; k++) s += src[(y * W + lo + k) * 4 + c] * w[k]; tmp[((y - y0) * dw + d) * 3 + c] = clip(Math.floor(s / (1 << P))); } }
  const out = new Uint8Array(dw * dh * 3);
  for (let d = 0; d < dh; d++) { const [lo, w] = cy[d];
    for (let x = 0; x < dw * 3; x++) { let s = half; for (let k = 0; k < w.length; k++) s += tmp[(lo - y0 + k) * dw * 3 + x] * w[k]; out[d * dw * 3 + x] = clip(Math.floor(s / (1 << P))); } }
  return out;
}
function softmax(z, T = 1) { const m = Math.max(...z.map(v => v / T)); const e = z.map(v => Math.exp(v / T - m)); const s = e.reduce((a, b) => a + b, 0); return e.map(v => v / s); }

/* YOLOv8: letterbox to S x S (grey 114), decode [1, 4+nc, N], per-class NMS IoU 0.5 (Ultralytics 8.4 predict default) */
async function yolo(sess, bmp, S, conf) {
  const r = Math.min(S / bmp.width, S / bmp.height), nw = Math.round(bmp.width * r), nh = Math.round(bmp.height * r);
  const left = Math.round((S - nw) / 2 - 0.1), top = Math.round((S - nh) / 2 - 0.1);
  const src = pixels(bmp), rs = (nw === bmp.width && nh === bmp.height) ? null : resizeCV(src, bmp.width, bmp.height, nw, nh);
  const n = S * S, x = new Float32Array(3 * n).fill(114 / 255);
  for (let yy = 0; yy < nh; yy++) for (let xx = 0; xx < nw; xx++) { const o = (yy + top) * S + xx + left;
    for (let c = 0; c < 3; c++) x[c * n + o] = (rs ? rs[(yy * nw + xx) * 3 + c] : src[(yy * nw + xx) * 4 + c]) / 255; }
  const t = new ort.Tensor("float32", x, [1, 3, S, S]);
  const out = (await sess.run({ [sess.inputNames[0]]: t }))[sess.outputNames[0]];
  const [, rows, N] = out.dims, d = out.data, nc = rows - 4, cand = [];
  for (let i = 0; i < N; i++) {
    let best = 0, k = 0;
    for (let j = 0; j < nc; j++) { const s = d[(4 + j) * N + i]; if (s > best) { best = s; k = j; } }
    if (best < conf) continue;
    const cx = d[i], cy = d[N + i], w = d[2 * N + i], h = d[3 * N + i];
    cand.push({ score: best, cls: k, x1: cx - w / 2, y1: cy - h / 2, x2: cx + w / 2, y2: cy + h / 2 });
  }
  cand.sort((a, b) => b.score - a.score);
  const keep = [];
  const iou = (a, b) => { const w = Math.max(0, Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1)), h = Math.max(0, Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1)); const i = w * h; return i / ((a.x2 - a.x1) * (a.y2 - a.y1) + (b.x2 - b.x1) * (b.y2 - b.y1) - i + 1e-9); };
  for (const b of cand) { if (keep.length >= 300) break; if (keep.every(k => k.cls !== b.cls || iou(k, b) <= 0.5)) keep.push(b); }
  const W = bmp.width, H = bmp.height, cl = (v, m) => Math.max(0, Math.min(m, v));
  return keep.map(b => ({ score: b.score, cls: b.cls,
    box: [cl((b.x1 - left) / r, W) / W, cl((b.y1 - top) / r, H) / H, cl((b.x2 - left) / r, W) / W, cl((b.y2 - top) / r, H) / H] }));
}

/* same square crop as ml/classifier/data.py crop_box (margin 0.15), then squash to 224 */
function cropBox(bmp, xyxyn, margin = 0.15) {
  const [x1, y1, x2, y2] = [xyxyn[0] * bmp.width, xyxyn[1] * bmp.height, xyxyn[2] * bmp.width, xyxyn[3] * bmp.height];
  const cx = (x1 + x2) / 2, cy = (y1 + y2) / 2, half = Math.max(x2 - x1, y2 - y1) * (0.5 + margin);
  const a = Math.trunc(Math.max(0, cx - half)), b = Math.trunc(Math.max(0, cy - half));
  const c = Math.trunc(Math.min(bmp.width, cx + half + 1)), d = Math.trunc(Math.min(bmp.height, cy + half + 1));
  return [a, b, c - a, d - b];
}
async function classify(sess, bmp, rect) {
  const rs = resizePIL(pixels(bmp), bmp.width, rect || [0, 0, bmp.width, bmp.height], 224, 224), n = 224 * 224, x = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) x[c * n + i] = rs[i * 3 + c] / 255;
  const out = await sess.run({ [sess.inputNames[0]]: new ort.Tensor("float32", x, [1, 3, 224, 224]) });
  const p = softmax(Array.from(out[sess.outputNames[0]].data), T_PHOTO);
  const k = p.indexOf(Math.max(...p));
  return { genus: p[k] >= UNSURE ? GENUS[k] : "unsure", conf: p[k], probs: p };
}

function drawBoxes(canvas, bmp, items, colorOf, labelOf) {
  canvas.width = bmp.width; canvas.height = bmp.height;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(bmp, 0, 0);
  const lw = Math.max(2, bmp.width / 300), fs = Math.max(13, bmp.width / 45);
  ctx.font = `600 ${fs}px "IBM Plex Sans", system-ui, sans-serif`; ctx.textBaseline = "top";
  items.forEach((o, i) => {
    const [x1, y1, x2, y2] = [o.box[0] * bmp.width, o.box[1] * bmp.height, o.box[2] * bmp.width, o.box[3] * bmp.height];
    const col = colorOf(o);
    ctx.lineWidth = lw; ctx.strokeStyle = col; ctx.strokeRect(x1, y1, x2 - x1, y2 - y1);
    const t = labelOf(o, i), tw = ctx.measureText(t).width + 8, ty = y1 - fs - 6 >= 0 ? y1 - fs - 6 : y1;
    ctx.fillStyle = col; ctx.fillRect(x1, ty, tw, fs + 6);
    ctx.fillStyle = "#111"; ctx.fillText(t, x1 + 4, ty + 3);
  });
}
function busy(id, on, text) { $(id).hidden = !on; if (text) $(id).textContent = text; }
function creditHTML(s) {
  if (!s) return "";
  return `<dl class="kv"><dt>Label</dt><dd>${esc(s.truth)}</dd><dt>From</dt><dd>${esc(s.set)}</dd><dt>Credit</dt><dd>${esc(s.credit)}</dd></dl>`;
}

/* ---------- photo tab ---------- */
let photoToken = 0;
async function runPhoto(blob, sample) {
  const tok = ++photoToken;
  busy("photoBusy", true, sessions.detector && sessions.classifier ? "Finding mosquitoes…" : "Loading models (34 MB, once)…");
  try {
    const [det, cls] = await Promise.all([model("detector"), model("classifier")]);
    const bmp = await bitmapFrom(blob);
    busy("photoBusy", true, "Finding mosquitoes…");
    const t0 = performance.now();
    const boxes = await yolo(det, bmp, 960, DET_CONF);
    const items = [];
    for (const b of boxes) items.push({ ...b, ...(await classify(cls, bmp, cropBox(bmp, b.box))) });
    const whole = await classify(cls, bmp, null);
    const ms = performance.now() - t0;
    if (tok !== photoToken) return;
    lastPhoto = { whole, name: sample ? sample.file : "your photo" };
    drawBoxes($("photoCanvas"), bmp, items, o => GCOL(o.genus), (o, i) => `${i + 1} ${o.genus} ${pct(o.conf)}`);
    const count = {}; items.forEach(o => count[o.genus] = (count[o.genus] || 0) + 1);
    const chips = Object.entries(count).map(([g, n]) => `<span class="chip" style="--c:${GCOL(g)}"><i></i>${n} ${g}</span>`).join("");
    const rows = items.map((o, i) => `<tr><td>${i + 1}</td><td><span class="chip" style="--c:${GCOL(o.genus)}"><i></i>${o.genus}</span></td><td class="num">${pct(o.conf)}</td><td class="num">${o.probs.map(pct).join(" / ")}</td><td class="num">${pct(o.score)}</td></tr>`).join("");
    $("photoOut").className = "";
    $("photoOut").innerHTML = `
      <div class="headline"><span class="big">${items.length} mosquito${items.length === 1 ? "" : "es"}</span><div class="chips">${chips}</div></div>
      ${items.length ? `<div class="tablebox"><table><thead><tr><th>#</th><th>Genus</th><th class="num">Sure</th><th class="num">Aedes / Anoph. / Culex</th><th class="num">Box score</th></tr></thead><tbody>${rows}</tbody></table></div>` :
        `<p class="note">No mosquito boxed at score ${DET_CONF.toFixed(2)}. On the field test the detector misses about 1 photo in 7, so read the whole-photo answer below.</p>`}
      <dl class="kv" style="margin-top:12px"><dt>Whole photo</dt><dd><span class="chip" style="--c:${GCOL(whole.genus)}"><i></i>${whole.genus} ${pct(whole.conf)}</span> <span class="muted">this is how the 88.7% was measured (one mosquito per photo)</span></dd>
      <dt>Time</dt><dd class="mono">${ms.toFixed(0)} ms on this device</dd></dl>
      <p class="muted" style="margin:10px 0 0">Below 50% sure the answer is "unsure". Genus per box is a crop of the box, as in the app pipeline.</p>
      ${creditHTML(sample)}`;
  } catch (e) { $("photoOut").innerHTML = `<p class="note">${esc(e.message)}</p>`; console.error(e); }
  finally { if (tok === photoToken) busy("photoBusy", false); }
}

/* ---------- breeding tab ---------- */
let siteToken = 0;
async function runSite(blob, sample) {
  const tok = ++siteToken;
  busy("siteBusy", true, sessions.breeding ? "Looking for breeding sites…" : "Loading model (13 MB, once)…");
  try {
    const sess = await model("breeding"), bmp = await bitmapFrom(blob);
    busy("siteBusy", true, "Looking for breeding sites…");
    const t0 = performance.now(), items = await yolo(sess, bmp, 640, SITE_CONF), ms = performance.now() - t0;
    if (tok !== siteToken) return;
    drawBoxes($("siteCanvas"), bmp, items, o => SITE_COL[o.cls], o => `${SITE_NAMES[o.cls]} ${pct(o.score)}`);
    const count = {}; items.forEach(o => count[o.cls] = (count[o.cls] || 0) + 1);
    const chips = Object.entries(count).map(([k, n]) => `<span class="chip" style="--c:${SITE_COL[k]}"><i></i>${n} ${SITE_NAMES[k]}</span>`).join("");
    $("siteOut").className = "";
    $("siteOut").innerHTML = `
      <div class="headline"><span class="big">${items.length ? items.length + " possible breeding site" + (items.length === 1 ? "" : "s") : "No breeding site found"}</span><div class="chips">${chips}</div></div>
      <dl class="kv" style="margin-top:12px"><dt>Shown</dt><dd>boxes scoring ${SITE_CONF.toFixed(2)} or more (a demo setting; mAP is measured over all scores)</dd>
      <dt>Classes</dt><dd>tire, bottle, pot, drain, coconut shell, standing water</dd><dt>Time</dt><dd class="mono">${ms.toFixed(0)} ms on this device</dd></dl>
      ${creditHTML(sample)}`;
  } catch (e) { $("siteOut").innerHTML = `<p class="note">${esc(e.message)}</p>`; console.error(e); }
  finally { if (tok === siteToken) busy("siteBusy", false); }
}

/* ---------- sound tab: 8 kHz, 2 s windows, 1 s hop, z-normalised (ml/audio/export.py) ---------- */
const L = 16000, MAX_S = 60;
async function decode8k(buf) {
  const ctx = new OfflineAudioContext(1, 1, 8000);
  const ab = await ctx.decodeAudioData(buf);
  const n = Math.min(ab.length, 8000 * MAX_S), x = new Float32Array(n);
  for (let c = 0; c < ab.numberOfChannels; c++) { const ch = ab.getChannelData(c); for (let i = 0; i < n; i++) x[i] += ch[i] / ab.numberOfChannels; }
  return { x, seconds: ab.duration };
}
function windows(x) {
  if (x.length < L) { // numpy "symmetric" padding at the end
    const y = new Float32Array(L); y.set(x); let j = x.length - 1, dir = -1;
    for (let i = x.length; i < L; i++) { y[i] = x[j]; j += dir; if (j < 0) { j = 0; dir = 1; } else if (j >= x.length) { j = x.length - 1; dir = -1; } }
    x = y;
  }
  const starts = []; for (let s = 0; s + L <= x.length; s += L / 2) starts.push(s);
  const out = new Float32Array(starts.length * L);
  starts.forEach((s, k) => {
    let m = 0; for (let i = 0; i < L; i++) m += x[s + i]; m /= L;
    let v = 0; for (let i = 0; i < L; i++) v += (x[s + i] - m) ** 2; const sd = Math.sqrt(v / L) + 1e-6;
    for (let i = 0; i < L; i++) out[k * L + i] = (x[s + i] - m) / sd;
  });
  return { data: out, n: starts.length };
}
let soundToken = 0;
async function runSound(blob, sample) {
  const tok = ++soundToken;
  $("player").src = URL.createObjectURL(blob);
  $("soundOut").className = "muted"; $("soundOut").textContent = sessions.audio ? "Listening…" : "Loading model (5 MB, once)…";
  try {
    const sess = await model("audio");
    const { x, seconds } = await decode8k(await blob.arrayBuffer());
    const t0 = performance.now(), w = windows(x);
    const out = await sess.run({ [sess.inputNames[0]]: new ort.Tensor("float32", w.data, [w.n, L]) });
    const z = out[sess.outputNames[0]].data, P = [];
    for (let k = 0; k < w.n; k++) P.push(softmax(Array.from(z.slice(4 * k, 4 * k + 4))));
    const ms = performance.now() - t0;
    if (tok !== soundToken) return;
    const mos = P.filter(p => p.indexOf(Math.max(...p)) < 3);
    let genus = null, share = 0;
    if (mos.length) { const g = [0, 1, 2].map(j => mos.reduce((a, p) => a + p[j], 0) / mos.length); const s = g[0] + g[1] + g[2]; const k = g.indexOf(Math.max(...g)); genus = GENUS[k]; share = g[k] / s; }
    const mean = [0, 1, 2, 3].map(j => P.reduce((a, p) => a + p[j], 0) / P.length);
    lastAudio = { mean, name: sample ? sample.file : "your recording" };
    const cols = [GCOL("Aedes"), GCOL("Anopheles"), GCOL("Culex"), css("--line")];
    const strip = P.map((p, k) => `<div class="win" title="${k}-${k + 2} s: ${["Aedes", "Anopheles", "Culex", "none"].map((c, j) => c + " " + pct(p[j])).join(", ")}">${p.map((v, j) => `<i style="height:${(100 * v).toFixed(1)}%;background:${cols[j]}"></i>`).join("")}</div>`).join("");
    $("soundOut").className = "";
    $("soundOut").innerHTML = `
      <div class="headline"><span class="big">${mos.length ? "Mosquito heard" : "No mosquito heard"}</span>
      <span class="muted">in ${mos.length} of ${w.n} two-second windows</span></div>
      ${genus ? `<dl class="kv" style="margin-top:10px"><dt>Genus guess</dt><dd><span class="chip" style="--c:${GCOL(genus)}"><i></i>${genus} ${pct(share)}</span></dd></dl>
      <p class="note">Genus from sound is only reliable on recording setups seen in training (balanced accuracy 0.889). On new phones it drops to 0.584, so treat it as a hint and trust the photo.</p>` : ""}
      <h3 style="margin:14px 0 6px">Each window</h3><div class="windows">${strip}</div>
      <div class="legend" style="margin-top:6px"><span style="--c:${cols[0]}">Aedes</span><span style="--c:${cols[1]}">Anopheles</span><span style="--c:${cols[2]}">Culex</span><span style="--c:${cols[3]}">no mosquito</span></div>
      <dl class="kv" style="margin-top:12px"><dt>Length</dt><dd class="mono">${seconds.toFixed(1)} s${seconds > MAX_S ? ` (first ${MAX_S} s used)` : ""}</dd><dt>Time</dt><dd class="mono">${ms.toFixed(0)} ms on this device</dd></dl>
      ${creditHTML(sample)}`;
    showFusion();
  } catch (e) { $("soundOut").innerHTML = `<p class="note">Could not read this recording: ${esc(e.message)}</p>`; console.error(e); }
}

/* Phase 5 rule, weight chosen for new microphones: log p = log p_photo + 0.25 * (1 - p_none) * log p_audio */
function showFusion() {
  if (!lastPhoto || !lastAudio) { $("fuseOut").innerHTML = lastAudio ? `<p class="muted">Run a photo too and this panel combines the two the way the app will.</p>` : ""; return; }
  const a = lastAudio.mean, s = a[0] + a[1] + a[2];
  const pa = softmax([0, 1, 2].map(j => Math.log(a[j] / s + 1e-9)), T_AUDIO), present = 1 - a[3];
  const f = [0, 1, 2].map(j => Math.log(lastPhoto.whole.probs[j] + 1e-9) + W_AUDIO * present * Math.log(pa[j] + 1e-9));
  const k = f.indexOf(Math.max(...f));
  $("fuseOut").innerHTML = `<div style="border-top:1px solid var(--line);padding-top:12px">
    <h3 style="margin-bottom:6px">Photo + sound</h3>
    <dl class="kv"><dt>Photo</dt><dd>${esc(lastPhoto.name)}: ${lastPhoto.whole.probs.map((v, j) => GENUS[j] + " " + pct(v)).join(", ")}</dd>
    <dt>Sound</dt><dd>${esc(lastAudio.name)}: ${pa.map((v, j) => GENUS[j] + " " + pct(v)).join(", ")}</dd>
    <dt>Combined</dt><dd><span class="chip" style="--c:${GCOL(GENUS[k])}"><i></i>${GENUS[k]}</span></dd></dl>
    <p class="muted" style="margin:8px 0 0">Sound gets a small weight (0.25) because it fails on new phones. On simulated pairs this changes F1 by +2.5 points on known setups and -0.1 on new phones. Here the photo and the sound are from different insects; in the app they come from the same one.</p></div>`;
}

/* ---------- samples, pickers, tabs ---------- */
function wireDrop(dropId, inputId, run) {
  const drop = $(dropId), input = $(inputId);
  input.addEventListener("change", () => { if (input.files[0]) { clearPressed(drop.parentElement); run(input.files[0], null); } input.value = ""; });
  ["dragenter", "dragover"].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.add("over"); }));
  ["dragleave", "drop"].forEach(t => drop.addEventListener(t, () => drop.classList.remove("over")));
  drop.addEventListener("drop", e => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) { clearPressed(drop.parentElement); run(f, null); } });
}
function clearPressed(root) { root.querySelectorAll("[aria-pressed]").forEach(b => b.setAttribute("aria-pressed", "false")); }
async function runSample(btn, s, run, ev) {
  clearPressed(btn.parentElement); btn.setAttribute("aria-pressed", "true");
  if (ev && ev.isTrusted && matchMedia("(max-width: 820px)").matches) btn.closest(".grid").querySelector(".bench").scrollIntoView({ behavior: "smooth", block: "start" });
  const r = await fetch("samples/" + s.file + SV); run(await r.blob(), s);
}
function thumbs(listId, items, run) {
  const box = $(listId);
  items.forEach(s => {
    const b = document.createElement("button");
    b.className = "thumb"; b.type = "button"; b.setAttribute("aria-pressed", "false");
    const short = s.truth.replace(/ \(.*\)$/, "").replace(/^(\d+) by hand count$/, (m, n) => n + (n === "1" ? " mosquito" : " mosquitoes"));
    b.innerHTML = `<img src="samples/${s.file}${SV}" alt="${esc(s.truth)}" loading="lazy"><span>${esc(short)}</span>`;
    b.title = `${s.truth}. ${s.credit}`;
    b.addEventListener("click", e => runSample(b, s, run, e));
    box.appendChild(b);
  });
}
const started = {};
function showTab(name) {
  if (!["photo", "sites", "sound"].includes(name)) name = "photo";
  document.querySelectorAll("[data-panel]").forEach(p => p.hidden = p.dataset.panel !== name);
  document.querySelectorAll("nav.tabs a").forEach(a => { if (a.dataset.tab === name) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
  if (!SAMPLES || started[name]) return;
  started[name] = true; // open each tab on a worked example
  const first = { photo: "#photoThumbs .thumb", sites: "#siteThumbs .thumb", sound: "#clipList .clip" }[name];
  const pick = name === "photo" ? document.querySelectorAll(first)[6] : document.querySelector(first);
  if (pick) pick.click();
}
async function init() {
  if (!window.ort) { setStatus("The AI engine did not load. Check the internet connection and reload.", null, "err"); return; }
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmPaths = { "ort-wasm-simd.wasm": new URL("vendor/ort/ort-wasm-simd.wasm", document.baseURI).href };
  setStatus("Downloading models…", 0);
  SAMPLES = await (await fetch("samples/samples.json" + SV)).json();
  thumbs("photoThumbs", SAMPLES.photo, runPhoto);
  thumbs("siteThumbs", SAMPLES.breeding, runSite);
  const list = $("clipList");
  SAMPLES.audio.forEach(s => {
    const b = document.createElement("button");
    b.className = "clip"; b.type = "button"; b.setAttribute("aria-pressed", "false");
    b.innerHTML = `<span><b>${esc(s.truth)}</b><em>${esc(s.set)}</em></span>`;
    b.addEventListener("click", e => runSample(b, s, runSound, e));
    list.appendChild(b);
  });
  wireDrop("photoDrop", "photoFile", runPhoto);
  wireDrop("siteDrop", "siteFile", runSite);
  wireDrop("soundDrop", "soundFile", runSound);
  showTab(location.hash.slice(1));
  // fetch the other models in the background so later tabs are instant
  model("detector").then(() => model("classifier")).then(() => model("breeding")).then(() => model("audio")).catch(() => {});
}
window.addEventListener("hashchange", () => showTab(location.hash.slice(1)));
init().catch(e => { setStatus("Start-up failed: " + e.message, null, "err"); console.error(e); });
