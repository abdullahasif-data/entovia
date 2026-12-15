// IMAGE: everything the photo models need. Open a photo, resize it, find boxes, name the genus.
//
// Why we resize by hand: the browser's own resize gives slightly different pixels from Python, and that can
// change an answer. resizeLikeOpenCV and resizeLikePillow copy the two Python libraries exactly, so the
// website and the Python code agree on every sample.

// Open a photo file. Returns the picture, its size and its raw pixels (red, green, blue, alpha per pixel).
async function openPhoto(file) {
  let bitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image", colorSpaceConversion: "none", premultiplyAlpha: "none" });
  } catch (error) {
    bitmap = await createImageBitmap(file); // older browsers do not know these options
  }
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const pen = canvas.getContext("2d", { willReadFrequently: true });
  pen.drawImage(bitmap, 0, 0);
  const pixels = pen.getImageData(0, 0, bitmap.width, bitmap.height).data;
  return { bitmap: bitmap, width: bitmap.width, height: bitmap.height, pixels: pixels };
}

// ---------- resizing ----------

// For every new pixel: which two old pixels it lies between, and how much of each to take (2048 = all of it)
function openCVNeighbours(oldSize, newSize) {
  const list = [];
  for (let i = 0; i < newSize; i++) {
    const position = (i + 0.5) * (oldSize / newSize) - 0.5;
    let first = Math.floor(position);
    let share = position - first;
    if (first < 0) {
      first = 0;
      share = 0;
    }
    if (first >= oldSize - 1) {
      first = oldSize - 1;
      share = 0;
    }
    list.push({
      first: first,
      second: Math.min(first + 1, oldSize - 1),
      firstWeight: Math.round((1 - share) * 2048),
      secondWeight: Math.round(share * 2048),
    });
  }
  return list;
}

// One row of the photo, made narrower: mixes two neighbouring pixels for every new pixel
function blendRow(photo, y, columns, newWidth, output) {
  for (let x = 0; x < newWidth; x++) {
    const column = columns[x];
    const left = (y * photo.width + column.first) * 4;
    const right = (y * photo.width + column.second) * 4;
    for (let colour = 0; colour < 3; colour++) {
      output[x * 3 + colour] = photo.pixels[left + colour] * column.firstWeight + photo.pixels[right + colour] * column.secondWeight;
    }
  }
}

// Used before the detectors. Returns red, green, blue per pixel.
function resizeLikeOpenCV(photo, newWidth, newHeight) {
  const columns = openCVNeighbours(photo.width, newWidth);
  const rows = openCVNeighbours(photo.height, newHeight);
  const result = new Uint8Array(newWidth * newHeight * 3);
  const upper = new Int32Array(newWidth * 3);
  const lower = new Int32Array(newWidth * 3);

  for (let y = 0; y < newHeight; y++) {
    const row = rows[y];
    blendRow(photo, row.first, columns, newWidth, upper);
    blendRow(photo, row.second, columns, newWidth, lower);
    for (let i = 0; i < newWidth * 3; i++) {
      // OpenCV's own whole-number rounding
      const top = Math.floor(row.firstWeight * (upper[i] >> 4) / 65536);
      const bottom = Math.floor(row.secondWeight * (lower[i] >> 4) / 65536);
      result[y * newWidth * 3 + i] = Math.min(255, (top + bottom + 2) >> 2);
    }
  }
  return result;
}

// For every new pixel: where its old pixels start, and the weight of each. Close pixels count more.
const PILLOW_ONE = 1 << 22; // Pillow stores weights as whole numbers; this is its "1.0"
function pillowWeights(oldSize, newSize, offset) {
  const scale = oldSize / newSize;
  const reach = Math.max(scale, 1);
  const list = [];
  for (let i = 0; i < newSize; i++) {
    const centre = (i + 0.5) * scale;
    const start = Math.max(Math.trunc(centre - reach + 0.5), 0);
    const end = Math.min(Math.trunc(centre + reach + 0.5), oldSize);
    const weights = [];
    for (let old = start; old < end; old++) {
      weights.push(Math.max(0, 1 - Math.abs((old - centre + 0.5) / reach)));
    }
    const total = sumOf(weights);
    const wholeWeights = [];
    for (let k = 0; k < weights.length; k++) {
      wholeWeights.push(Math.trunc(0.5 + weights[k] / total * PILLOW_ONE));
    }
    list.push({ start: start + offset, weights: wholeWeights });
  }
  return list;
}

function pillowRound(sum) {
  return Math.max(0, Math.min(255, Math.floor(sum / PILLOW_ONE)));
}

// Used before the classifier: cut out `area` and resize it. Returns red, green, blue per pixel.
function resizeLikePillow(photo, area, newWidth, newHeight) {
  const columns = pillowWeights(area.width, newWidth, area.x);
  const rows = pillowWeights(area.height, newHeight, area.y);
  const half = PILLOW_ONE / 2;

  // Step 1: make every row narrower
  const firstRow = rows[0].start;
  const lastRow = rows[newHeight - 1].start + rows[newHeight - 1].weights.length;
  const narrow = new Uint8Array((lastRow - firstRow) * newWidth * 3);
  for (let y = firstRow; y < lastRow; y++) {
    for (let x = 0; x < newWidth; x++) {
      const start = columns[x].start;
      const weights = columns[x].weights;
      for (let colour = 0; colour < 3; colour++) {
        let sum = half;
        for (let k = 0; k < weights.length; k++) {
          sum += photo.pixels[(y * photo.width + start + k) * 4 + colour] * weights[k];
        }
        narrow[((y - firstRow) * newWidth + x) * 3 + colour] = pillowRound(sum);
      }
    }
  }

  // Step 2: make every column shorter
  const result = new Uint8Array(newWidth * newHeight * 3);
  for (let y = 0; y < newHeight; y++) {
    const start = rows[y].start;
    const weights = rows[y].weights;
    for (let i = 0; i < newWidth * 3; i++) {
      let sum = half;
      for (let k = 0; k < weights.length; k++) {
        sum += narrow[(start - firstRow + k) * newWidth * 3 + i] * weights[k];
      }
      result[y * newWidth * 3 + i] = pillowRound(sum);
    }
  }
  return result;
}

// ---------- the detectors (YOLOv8): find boxes ----------

// Shrink the photo to fit a square and fill the rest with grey, as YOLO does in training ("letterbox")
function makeDetectorInput(photo, size) {
  const scale = Math.min(size / photo.width, size / photo.height);
  const width = Math.round(photo.width * scale);
  const height = Math.round(photo.height * scale);
  const left = Math.round((size - width) / 2 - 0.1);
  const top = Math.round((size - height) / 2 - 0.1);
  const small = resizeLikeOpenCV(photo, width, height);

  // The model wants all reds, then all greens, then all blues, each from 0 to 1
  const numbers = new Float32Array(3 * size * size).fill(114 / 255);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const place = (y + top) * size + (x + left);
      for (let colour = 0; colour < 3; colour++) {
        numbers[colour * size * size + place] = small[(y * width + x) * 3 + colour] / 255;
      }
    }
  }
  return { numbers: numbers, scale: scale, left: left, top: top };
}

// How much two boxes overlap: 0 = not at all, 1 = the same box
function overlap(a, b) {
  const width = Math.max(0, Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1));
  const height = Math.max(0, Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1));
  const shared = width * height;
  const areaA = (a.x2 - a.x1) * (a.y2 - a.y1);
  const areaB = (b.x2 - b.x1) * (b.y2 - b.y1);
  return shared / (areaA + areaB - shared + 1e-9);
}

// The detector often boxes one object several times. Keep only the best box of each ("non-maximum suppression").
function removeDuplicates(boxes) {
  boxes.sort(function (a, b) {
    return b.score - a.score; // best score first
  });
  const kept = [];
  for (const box of boxes) {
    let isCopy = false;
    for (const other of kept) {
      if (other.kind === box.kind && overlap(other, box) > 0.5) {
        isCopy = true;
      }
    }
    if (!isCopy && kept.length < 300) {
      kept.push(box);
    }
  }
  return kept;
}

// A position in the model's square -> a fraction (0 to 1) of the photo. Undoes the shrinking and the grey border.
function toPhoto(value, border, scale, length) {
  const inPhoto = (value - border) / scale;
  return Math.max(0, Math.min(length, inPhoto)) / length;
}

// Returns a list of { score, kind, box: [left, top, right, bottom] } with the corners as fractions of the photo (0 to 1)
async function findBoxes(model, photo, size, limit) {
  const input = makeDetectorInput(photo, size);
  const output = await runModel(model, input.numbers, [1, 3, size, size]);

  // The output is a table: one column per possible box. Rows: centre x, centre y, width, height, then a score per kind.
  const rowCount = output.dims[1];
  const columnCount = output.dims[2];
  const table = output.data;
  const found = [];
  for (let i = 0; i < columnCount; i++) {
    // the kind with the highest score
    let score = 0;
    let kind = 0;
    for (let k = 0; k < rowCount - 4; k++) {
      const value = table[(4 + k) * columnCount + i];
      if (value > score) {
        score = value;
        kind = k;
      }
    }
    if (score < limit) {
      continue;
    }
    const x = table[0 * columnCount + i];
    const y = table[1 * columnCount + i];
    const width = table[2 * columnCount + i];
    const height = table[3 * columnCount + i];
    found.push({ score: score, kind: kind, x1: x - width / 2, y1: y - height / 2, x2: x + width / 2, y2: y + height / 2 });
  }

  const result = [];
  for (const b of removeDuplicates(found)) {
    result.push({
      score: b.score,
      kind: b.kind,
      box: [
        toPhoto(b.x1, input.left, input.scale, photo.width),
        toPhoto(b.y1, input.top, input.scale, photo.height),
        toPhoto(b.x2, input.left, input.scale, photo.width),
        toPhoto(b.y2, input.top, input.scale, photo.height),
      ],
    });
  }
  return result;
}

// ---------- the genus classifier (MobileViT-S) ----------

// A square around one box, 15% bigger on each side so legs and wings stay in. Same as crop_box in ml/classifier/data.py.
function squareAround(photo, box) {
  const x1 = box[0] * photo.width;
  const y1 = box[1] * photo.height;
  const x2 = box[2] * photo.width;
  const y2 = box[3] * photo.height;
  const centreX = (x1 + x2) / 2;
  const centreY = (y1 + y2) / 2;
  const half = Math.max(x2 - x1, y2 - y1) * (0.5 + 0.15);
  const left = Math.trunc(Math.max(0, centreX - half));
  const top = Math.trunc(Math.max(0, centreY - half));
  const right = Math.trunc(Math.min(photo.width, centreX + half + 1));
  const bottom = Math.trunc(Math.min(photo.height, centreY + half + 1));
  return { x: left, y: top, width: right - left, height: bottom - top };
}

// Name the genus in one area of the photo (or in the whole photo when no area is given)
async function nameGenus(model, photo, area) {
  if (area === undefined) {
    area = { x: 0, y: 0, width: photo.width, height: photo.height };
  }
  const size = CLASSIFIER_SIZE;
  const small = resizeLikePillow(photo, area, size, size);
  const numbers = new Float32Array(3 * size * size);
  for (let i = 0; i < size * size; i++) {
    for (let colour = 0; colour < 3; colour++) {
      numbers[colour * size * size + i] = small[i * 3 + colour] / 255;
    }
  }
  const output = await runModel(model, numbers, [1, 3, size, size]);
  const chances = softmax(Array.from(output.data), PHOTO_TEMPERATURE);
  const best = indexOfMax(chances);
  let genus = GENUS_NAMES[best];
  if (chances[best] < UNSURE_LIMIT) {
    genus = "unsure";
  }
  return { genus: genus, confidence: chances[best], chances: chances };
}
