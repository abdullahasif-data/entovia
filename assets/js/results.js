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
  const colours = [...GENUS_NAMES.map(genusColour), "var(--line)"];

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

// ---------- Fusion tab ----------

// Show the chosen photo and recording, and which of the two is still missing
function showFusionFiles(photo, sound) {
  byId("fusionPhotoStep").textContent = photo ? "1. Photo ✓" : "1. Photo";
  byId("fusionSoundStep").textContent = sound ? "2. Sound ✓" : "2. Sound";
  byId("fusionStage").hidden = !photo;
  byId("fusionPlayer").hidden = !sound;
  if (photo) byId("fusionImage").src = URL.createObjectURL(photo);
  if (sound) byId("fusionPlayer").src = URL.createObjectURL(sound);
  byId("fusionOut").className = "muted";
  byId("fusionOut").textContent = "Working…";
}

// One table row: name, then the chance of each genus; the largest one is coloured
function fusionRow(name, chances) {
  const best = indexOfMax(chances);
  const cells = chances.map((chance, i) => `<td>${i === best ? chip(genusColour(GENUS_NAMES[i]), percent(chance)) : percent(chance)}</td>`);
  return `<tr><td>${name}</td>${cells.join("")}</tr>`;
}

// photoAnswer or soundAnswer is null while the visitor has given only one of the two
function showFusionResult(photoAnswer, soundAnswer, pair) {
  byId("fusionOut").className = "";
  if (!photoAnswer || !soundAnswer) {
    const missing = photoAnswer ? "Now add a sound: choose a recording or open the microphone." : "Now add a photo: choose one or open the camera.";
    byId("fusionOut").innerHTML = `<p class="big">One more step</p><p>${missing}</p>`;
    return;
  }

  const combined = combinePhotoAndSound(photoAnswer.chances, soundAnswer.average);
  const photoGenus = GENUS_NAMES[indexOfMax(photoAnswer.chances)];
  const soundGenus = GENUS_NAMES[indexOfMax(combined.soundChances)];
  let explanation = "The photo and the sound agree.";
  if (soundAnswer.mosquitoWindows === 0) explanation = "No mosquito was heard, so the sound hardly counts and the photo decides.";
  else if (photoGenus !== soundGenus && combined.genus === photoGenus) explanation = "The photo and the sound disagree. The photo wins, because it counts more.";
  else if (photoGenus !== soundGenus) explanation = `The photo alone says ${photoGenus}, but it is not sure. The sound changed the answer.`;

  byId("fusionOut").innerHTML = `
    <div class="headline">
      <span class="big">${combined.genus}</span>
      <span class="muted">photo and sound together</span>
    </div>
    <p>${explanation}</p>
    <div class="tablebox"><table>
      <thead><tr><th></th><th>Aedes</th><th>Anopheles</th><th>Culex</th></tr></thead>
      <tbody>
        ${fusionRow("Photo", photoAnswer.chances)}
        ${fusionRow("Sound", combined.soundChances)}
        ${fusionRow("<b>Together</b>", combined.chances)}
      </tbody>
    </table></div>
    <p class="muted">Use a photo of one mosquito and a recording of the same one. Fusion always names one of the three genera, even when there is no mosquito in the photo.</p>
    ${pair ? `<p class="note">In this test pair the photo and the recording come from two different insects. No public dataset has both from the same one.</p>` : ""}
    ${sampleInfo(pair)}`;
}
