// RESULTS: the text, tables and boxes the visitor sees after a model has answered.
// To change the wording of a result, change it here.

// A coloured label, for example a Culex-coloured square followed by "6 Culex"
function chip(colour, text) {
  return `<span class="chip" style="--c:${colour}"><i></i>${text}</span>`;
}

// Count equal things: ["Culex", "Aedes", "Culex"] -> [["Culex", 2], ["Aedes", 1]]
function countEach(list) {
  const counts = {};
  for (const item of list) counts[item] = (counts[item] || 0) + 1;
  return Object.entries(counts);
}

// The true answer and the photographer, shown under our own samples only
function sampleInfo(sample) {
  if (!sample) return "";
  return `<dl class="kv">
    <dt>Label</dt><dd>${escapeHtml(sample.truth)}</dd>
    <dt>From</dt><dd>${escapeHtml(sample.set)}</dd>
    <dt>Credit</dt><dd>${escapeHtml(sample.credit)}</dd>
  </dl>`;
}

function showError(outputId, message) {
  byId(outputId).innerHTML = `<p class="note">${escapeHtml(message)}</p>`;
}

// Draw the photo, then a box and a label for every item: { box, colour, label }
function drawBoxes(canvas, photo, items) {
  canvas.width = photo.width;
  canvas.height = photo.height;
  const pen = canvas.getContext("2d");
  pen.drawImage(photo.bitmap, 0, 0);
  const textSize = Math.max(13, photo.width / 45);
  pen.lineWidth = Math.max(2, photo.width / 300);
  pen.font = `600 ${textSize}px "IBM Plex Sans", system-ui, sans-serif`;
  pen.textBaseline = "top";
  for (const { box, colour, label } of items) {
    const left = box[0] * photo.width, top = box[1] * photo.height;
    const right = box[2] * photo.width, bottom = box[3] * photo.height;
    pen.strokeStyle = colour;
    pen.strokeRect(left, top, right - left, bottom - top);
    const labelHeight = textSize + 6;
    const labelTop = top >= labelHeight ? top - labelHeight : top; // inside the box when there is no room above it
    pen.fillStyle = colour;
    pen.fillRect(left, labelTop, pen.measureText(label).width + 8, labelHeight);
    pen.fillStyle = "#111";
    pen.fillText(label, left + 4, labelTop + 3);
  }
}

// ---------- Mosquito photo tab ----------
function showPhotoResult(photo, mosquitoes, whole, milliseconds, sample) {
  drawBoxes(byId("photoCanvas"), photo, mosquitoes.map((m, i) => ({
    box: m.box,
    colour: genusColour(m.genus),
    label: `${i + 1} ${m.genus} ${percent(m.confidence)}`,
  })));

  const chips = countEach(mosquitoes.map(m => m.genus)).map(([genus, n]) => chip(genusColour(genus), `${n} ${genus}`)).join("");
  const tableRows = mosquitoes.map((m, i) => `<tr>
      <td>${i + 1}</td>
      <td>${chip(genusColour(m.genus), m.genus)}</td>
      <td class="num">${percent(m.confidence)}</td>
      <td class="num">${m.chances.map(percent).join(" / ")}</td>
      <td class="num">${percent(m.score)}</td>
    </tr>`).join("");
  const table = `<div class="tablebox"><table>
      <thead><tr><th>#</th><th>Genus</th><th class="num">Sure</th><th class="num">Aedes / Anoph. / Culex</th><th class="num">Box score</th></tr></thead>
      <tbody>${tableRows}</tbody>
    </table></div>`;
  const nothingFound = `<p class="note">No mosquito boxed at score ${MOSQUITO_BOX_LIMIT.toFixed(2)}. On the field test the detector misses about 1 photo in 7, so read the whole-photo answer below.</p>`;

  byId("photoOut").className = "";
  byId("photoOut").innerHTML = `
    <div class="headline">
      <span class="big">${mosquitoes.length} mosquito${mosquitoes.length === 1 ? "" : "es"}</span>
      <div class="chips">${chips}</div>
    </div>
    ${mosquitoes.length > 0 ? table : nothingFound}
    <dl class="kv">
      <dt>Whole photo</dt>
      <dd>${chip(genusColour(whole.genus), `${whole.genus} ${percent(whole.confidence)}`)}
        <span class="muted">this is how the 88.7% was measured (one mosquito per photo)</span></dd>
      <dt>Time</dt><dd class="mono">${milliseconds.toFixed(0)} ms on this device</dd>
    </dl>
    <p class="muted">Below 50% sure the answer is "unsure". Genus per box is a crop of the box, as in the app pipeline.</p>
    ${sampleInfo(sample)}`;
}

// ---------- Breeding sites tab ----------
function showSiteResult(photo, sites, milliseconds, sample) {
  drawBoxes(byId("siteCanvas"), photo, sites.map(site => ({
    box: site.box,
    colour: SITE_COLOURS[site.kind],
    label: `${SITE_NAMES[site.kind]} ${percent(site.score)}`,
  })));

  const chips = countEach(sites.map(site => site.kind)).map(([kind, n]) => chip(SITE_COLOURS[kind], `${n} ${SITE_NAMES[kind]}`)).join("");
  const title = sites.length === 0 ? "No breeding site found" : `${sites.length} possible breeding site${sites.length === 1 ? "" : "s"}`;

  byId("siteOut").className = "";
  byId("siteOut").innerHTML = `
    <div class="headline"><span class="big">${title}</span><div class="chips">${chips}</div></div>
    <dl class="kv">
      <dt>Shown</dt><dd>boxes scoring ${SITE_BOX_LIMIT.toFixed(2)} or more (a demo setting; mAP is measured over all scores)</dd>
      <dt>Classes</dt><dd>tire, bottle, pot, drain, coconut shell, standing water</dd>
      <dt>Time</dt><dd class="mono">${milliseconds.toFixed(0)} ms on this device</dd>
    </dl>
    ${sampleInfo(sample)}`;
}

// ---------- Wingbeat sound tab ----------
function showSoundResult(heard, seconds, milliseconds, sample) {
  const names = [...GENUS_NAMES, "none"];
  const colours = [...GENUS_NAMES.map(genusColour), cssColour("line")];

  // One small stacked bar per window
  const bars = heard.windows.map((chances, w) => {
    const tooltip = `${w}-${w + 2} s: ` + chances.map((chance, i) => `${names[i]} ${percent(chance)}`).join(", ");
    const parts = chances.map((chance, i) => `<i style="height:${(100 * chance).toFixed(1)}%;background:${colours[i]}"></i>`).join("");
    return `<div class="win" title="${tooltip}">${parts}</div>`;
  }).join("");

  const genusGuess = heard.genus === null ? "" : `
    <dl class="kv"><dt>Genus guess</dt><dd>${chip(genusColour(heard.genus), `${heard.genus} ${percent(heard.confidence)}`)}</dd></dl>
    <p class="note">Genus from sound is only reliable on recording setups seen in training (balanced accuracy 0.889). On new phones it drops to 0.584, so treat it as a hint and trust the photo.</p>`;

  byId("soundOut").className = "";
  byId("soundOut").innerHTML = `
    <div class="headline">
      <span class="big">${heard.mosquitoWindows > 0 ? "Mosquito heard" : "No mosquito heard"}</span>
      <span class="muted">in ${heard.mosquitoWindows} of ${heard.windows.length} two-second windows</span>
    </div>
    ${genusGuess}
    <h3>Each window</h3>
    <div class="windows">${bars}</div>
    <div class="legend">
      <span style="--c:${colours[0]}">Aedes</span><span style="--c:${colours[1]}">Anopheles</span><span style="--c:${colours[2]}">Culex</span><span style="--c:${colours[3]}">no mosquito</span>
    </div>
    <dl class="kv">
      <dt>Length</dt><dd class="mono">${seconds.toFixed(1)} s${seconds > MAX_SECONDS ? ` (first ${MAX_SECONDS} s used)` : ""}</dd>
      <dt>Time</dt><dd class="mono">${milliseconds.toFixed(0)} ms on this device</dd>
    </dl>
    ${sampleInfo(sample)}`;
}

// ---------- Photo + sound panel (under the sound result) ----------
function showCombinedResult(lastPhoto, lastSound) {
  if (!lastPhoto) {
    byId("fuseOut").innerHTML = `<p class="muted">Run a photo too and this panel combines the two the way the app will.</p>`;
    return;
  }
  const combined = combinePhotoAndSound(lastPhoto.chances, lastSound.average);
  const list = chances => chances.map((chance, i) => `${GENUS_NAMES[i]} ${percent(chance)}`).join(", ");
  byId("fuseOut").innerHTML = `<div class="combined">
    <h3>Photo + sound</h3>
    <dl class="kv">
      <dt>Photo</dt><dd>${escapeHtml(lastPhoto.name)}: ${list(lastPhoto.chances)}</dd>
      <dt>Sound</dt><dd>${escapeHtml(lastSound.name)}: ${list(combined.soundChances)}</dd>
      <dt>Combined</dt><dd>${chip(genusColour(combined.genus), combined.genus)}</dd>
    </dl>
    <p class="muted">Sound gets a small weight (0.25) because it fails on new phones. On simulated pairs this changes F1 by +2.5 points on known setups and -0.1 on new phones. Here the photo and the sound are from different insects; in the app they come from the same one.</p>
  </div>`;
}
