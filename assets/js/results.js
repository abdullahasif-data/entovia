// RESULTS: the text, tables and boxes the visitor sees after a model has answered.
// To change the wording of a result, change it here.

// A coloured label, for example a Culex-coloured square followed by "6 Culex"
function chip(colour, text) {
  return '<span class="chip" style="--c:' + colour + '"><i></i>' + text + "</span>";
}

// Count equal things: ["Culex", "Aedes", "Culex"] -> { Culex: 2, Aedes: 1 }
function countEach(list) {
  const counts = {};
  for (const item of list) {
    if (counts[item] === undefined) {
      counts[item] = 0;
    }
    counts[item] += 1;
  }
  return counts;
}

// "mosquito" + 1 -> "1 mosquito", "mosquito" + 3 -> "3 mosquitoes"
function plural(count, word, words) {
  if (count === 1) {
    return count + " " + word;
  }
  return count + " " + words;
}

// The true answer and the photographer, shown under our own samples only
function sampleInfo(sample) {
  if (!sample) {
    return "";
  }
  return '<dl class="kv">' +
    "<dt>Label</dt><dd>" + escapeHtml(sample.truth) + "</dd>" +
    "<dt>From</dt><dd>" + escapeHtml(sample.set) + "</dd>" +
    "<dt>Credit</dt><dd>" + escapeHtml(sample.credit) + "</dd>" +
    "</dl>";
}

function showError(outputId, message) {
  byId(outputId).innerHTML = '<p class="note">' + escapeHtml(message) + "</p>";
}

// A short grey message in a result box, for example "Click Analyze"
function showMessage(outputId, text) {
  byId(outputId).className = "muted";
  byId(outputId).textContent = text;
}

// Draw the photo, then a box and a label for every item: { box, colour, label }. An empty list draws only the photo.
function drawBoxes(canvas, photo, items) {
  canvas.width = photo.width;
  canvas.height = photo.height;
  const pen = canvas.getContext("2d");
  pen.drawImage(photo.bitmap, 0, 0);
  const textSize = Math.max(13, photo.width / 45);
  pen.lineWidth = Math.max(2, photo.width / 300);
  pen.font = "600 " + textSize + 'px "IBM Plex Sans", system-ui, sans-serif';
  pen.textBaseline = "top";
  for (const item of items) {
    const left = item.box[0] * photo.width;
    const top = item.box[1] * photo.height;
    const right = item.box[2] * photo.width;
    const bottom = item.box[3] * photo.height;
    pen.strokeStyle = item.colour;
    pen.strokeRect(left, top, right - left, bottom - top);
    // the label sits above the box, or inside it when there is no room above
    const labelHeight = textSize + 6;
    let labelTop = top - labelHeight;
    if (top < labelHeight) {
      labelTop = top;
    }
    pen.fillStyle = item.colour;
    pen.fillRect(left, labelTop, pen.measureText(item.label).width + 8, labelHeight);
    pen.fillStyle = "#111";
    pen.fillText(item.label, left + 4, labelTop + 3);
  }
}

// ---------- Mosquito photo tab ----------
function showPhotoResult(photo, mosquitoes, whole, milliseconds, sample) {
  // 1. the boxes on the photo
  const items = [];
  for (let i = 0; i < mosquitoes.length; i++) {
    const m = mosquitoes[i];
    items.push({ box: m.box, colour: genusColour(m.genus), label: (i + 1) + " " + m.genus + " " + percent(m.confidence) });
  }
  drawBoxes(byId("photoCanvas"), photo, items);

  // 2. one chip per genus, for example "2 Culex"
  const genera = [];
  for (const m of mosquitoes) {
    genera.push(m.genus);
  }
  const counts = countEach(genera);
  let chips = "";
  for (const genus in counts) {
    chips += chip(genusColour(genus), counts[genus] + " " + genus);
  }

  // 3. a table with one row per mosquito, or a note when nothing was found
  let details = "";
  if (mosquitoes.length > 0) {
    let tableRows = "";
    for (let i = 0; i < mosquitoes.length; i++) {
      const m = mosquitoes[i];
      const allChances = percent(m.chances[0]) + " / " + percent(m.chances[1]) + " / " + percent(m.chances[2]);
      tableRows += "<tr>" +
        "<td>" + (i + 1) + "</td>" +
        "<td>" + chip(genusColour(m.genus), m.genus) + "</td>" +
        '<td class="num">' + percent(m.confidence) + "</td>" +
        '<td class="num">' + allChances + "</td>" +
        '<td class="num">' + percent(m.score) + "</td>" +
        "</tr>";
    }
    details = '<div class="tablebox"><table>' +
      '<thead><tr><th>#</th><th>Genus</th><th class="num">Sure</th><th class="num">Aedes / Anoph. / Culex</th><th class="num">Box score</th></tr></thead>' +
      "<tbody>" + tableRows + "</tbody>" +
      "</table></div>";
  } else {
    details = '<p class="note">No mosquito boxed at score ' + MOSQUITO_BOX_LIMIT.toFixed(2) +
      ". On the field test the detector misses about 1 photo in 7, so read the whole-photo answer below.</p>";
  }

  byId("photoOut").className = "";
  byId("photoOut").innerHTML =
    '<div class="headline"><span class="big">' + plural(mosquitoes.length, "mosquito", "mosquitoes") + "</span>" +
    '<div class="chips">' + chips + "</div></div>" +
    details +
    '<dl class="kv">' +
    "<dt>Whole photo</dt><dd>" + chip(genusColour(whole.genus), whole.genus + " " + percent(whole.confidence)) +
    ' <span class="muted">this is how the 88.7% was measured (one mosquito per photo)</span></dd>' +
    '<dt>Time</dt><dd class="mono">' + milliseconds.toFixed(0) + " ms on this device</dd>" +
    "</dl>" +
    '<p class="muted">Below 50% sure the answer is "unsure". Genus per box is a crop of the box, as in the app pipeline.</p>' +
    sampleInfo(sample);
}

// ---------- Breeding sites tab ----------
function showSiteResult(photo, sites, milliseconds, sample) {
  const items = [];
  const kinds = [];
  for (const site of sites) {
    items.push({ box: site.box, colour: SITE_COLOURS[site.kind], label: SITE_NAMES[site.kind] + " " + percent(site.score) });
    kinds.push(site.kind);
  }
  drawBoxes(byId("siteCanvas"), photo, items);

  const counts = countEach(kinds);
  let chips = "";
  for (const kind in counts) {
    chips += chip(SITE_COLOURS[kind], counts[kind] + " " + SITE_NAMES[kind]);
  }
  let title = plural(sites.length, "possible breeding site", "possible breeding sites");
  if (sites.length === 0) {
    title = "No breeding site found";
  }

  byId("siteOut").className = "";
  byId("siteOut").innerHTML =
    '<div class="headline"><span class="big">' + title + '</span><div class="chips">' + chips + "</div></div>" +
    '<dl class="kv">' +
    "<dt>Shown</dt><dd>boxes scoring " + SITE_BOX_LIMIT.toFixed(2) + " or more (a demo setting; mAP is measured over all scores)</dd>" +
    "<dt>Classes</dt><dd>tire, bottle, pot, drain, coconut shell, standing water</dd>" +
    '<dt>Time</dt><dd class="mono">' + milliseconds.toFixed(0) + " ms on this device</dd>" +
    "</dl>" +
    sampleInfo(sample);
}

// ---------- Wingbeat sound tab ----------
function showSoundResult(heard, seconds, milliseconds, sample) {
  const names = ["Aedes", "Anopheles", "Culex", "none"];
  const colours = [genusColour("Aedes"), genusColour("Anopheles"), genusColour("Culex"), "var(--line)"];

  // One small stacked bar per 2-second window
  let bars = "";
  for (let w = 0; w < heard.windows.length; w++) {
    const chances = heard.windows[w];
    let tooltip = w + "-" + (w + 2) + " s: ";
    let parts = "";
    for (let i = 0; i < 4; i++) {
      if (i > 0) {
        tooltip += ", ";
      }
      tooltip += names[i] + " " + percent(chances[i]);
      parts += '<i style="height:' + (100 * chances[i]).toFixed(1) + "%;background:" + colours[i] + '"></i>';
    }
    bars += '<div class="win" title="' + tooltip + '">' + parts + "</div>";
  }

  let genusGuess = "";
  if (heard.genus !== null) {
    genusGuess = '<dl class="kv"><dt>Genus guess</dt><dd>' + chip(genusColour(heard.genus), heard.genus + " " + percent(heard.confidence)) + "</dd></dl>" +
      '<p class="note">Genus from sound is only reliable on recording setups seen in training (balanced accuracy 0.889). ' +
      "On new phones it drops to 0.584, so treat it as a hint and trust the photo.</p>";
  }
  let title = "No mosquito heard";
  if (heard.mosquitoWindows > 0) {
    title = "Mosquito heard";
  }
  let length = seconds.toFixed(1) + " s";
  if (seconds > MAX_SECONDS) {
    length += " (first " + MAX_SECONDS + " s used)";
  }

  byId("soundOut").className = "";
  byId("soundOut").innerHTML =
    '<div class="headline"><span class="big">' + title + "</span>" +
    '<span class="muted">in ' + heard.mosquitoWindows + " of " + heard.windows.length + " two-second windows</span></div>" +
    genusGuess +
    "<h3>Each window</h3>" +
    '<div class="windows">' + bars + "</div>" +
    '<div class="legend">' +
    '<span style="--c:' + colours[0] + '">Aedes</span><span style="--c:' + colours[1] + '">Anopheles</span>' +
    '<span style="--c:' + colours[2] + '">Culex</span><span style="--c:' + colours[3] + '">no mosquito</span>' +
    "</div>" +
    '<dl class="kv">' +
    '<dt>Length</dt><dd class="mono">' + length + "</dd>" +
    '<dt>Time</dt><dd class="mono">' + milliseconds.toFixed(0) + " ms on this device</dd>" +
    "</dl>" +
    sampleInfo(sample);
}

// ---------- Fusion tab ----------

// Show the chosen photo and recording, and which of the two is still missing
function showFusionChoice(photo, sound) {
  byId("fusionPhotoStep").textContent = photo ? "1. Photo ✓" : "1. Photo";
  byId("fusionSoundStep").textContent = sound ? "2. Sound ✓" : "2. Sound";
  byId("fusionStage").hidden = !photo;
  byId("fusionPlayer").hidden = !sound;
  if (photo) {
    byId("fusionImage").src = URL.createObjectURL(photo);
  }
  if (sound) {
    byId("fusionPlayer").src = URL.createObjectURL(sound);
  }
  if (photo && sound) {
    showMessage("fusionOut", "Photo and sound chosen. Click Analyze.");
  } else if (photo) {
    showMessage("fusionOut", "Now add a sound: choose a recording or open the microphone.");
  } else if (sound) {
    showMessage("fusionOut", "Now add a photo: choose one or open the camera.");
  }
}

// One table row: name, then the chance of each genus; the largest one is coloured
function fusionRow(name, chances) {
  const best = indexOfMax(chances);
  let cells = "";
  for (let i = 0; i < chances.length; i++) {
    if (i === best) {
      cells += "<td>" + chip(genusColour(GENUS_NAMES[i]), percent(chances[i])) + "</td>";
    } else {
      cells += "<td>" + percent(chances[i]) + "</td>";
    }
  }
  return "<tr><td>" + name + "</td>" + cells + "</tr>";
}

function showFusionResult(photoAnswer, soundAnswer, pair) {
  const combined = combinePhotoAndSound(photoAnswer.chances, soundAnswer.average);
  const photoGenus = GENUS_NAMES[indexOfMax(photoAnswer.chances)];
  const soundGenus = GENUS_NAMES[indexOfMax(combined.soundChances)];

  let explanation = "The photo and the sound agree.";
  if (soundAnswer.mosquitoWindows === 0) {
    explanation = "No mosquito was heard, so the sound hardly counts and the photo decides.";
  } else if (photoGenus !== soundGenus && combined.genus === photoGenus) {
    explanation = "The photo and the sound disagree. The photo wins, because it counts more.";
  } else if (photoGenus !== soundGenus) {
    explanation = "The photo alone says " + photoGenus + ", but it is not sure. The sound changed the answer.";
  }

  let pairNote = "";
  if (pair) {
    pairNote = '<p class="note">In this test pair the photo and the recording come from two different insects. No public dataset has both from the same one.</p>';
  }

  byId("fusionOut").className = "";
  byId("fusionOut").innerHTML =
    '<div class="headline"><span class="big">' + combined.genus + '</span><span class="muted">photo and sound together</span></div>' +
    "<p>" + explanation + "</p>" +
    '<div class="tablebox"><table>' +
    "<thead><tr><th></th><th>Aedes</th><th>Anopheles</th><th>Culex</th></tr></thead>" +
    "<tbody>" +
    fusionRow("Photo", photoAnswer.chances) +
    fusionRow("Sound", combined.soundChances) +
    fusionRow("<b>Together</b>", combined.chances) +
    "</tbody></table></div>" +
    '<p class="muted">Use a photo of one mosquito and a recording of the same one. Fusion always names one of the three genera, even when there is no mosquito in the photo.</p>' +
    pairNote +
    sampleInfo(pair);
}
