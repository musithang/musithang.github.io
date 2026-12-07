const root = document.documentElement;
const scope = document.getElementById("scope");
const chart = scope.querySelector(".scope-chart");
const canvas = document.getElementById("signal");
const context = canvas.getContext("2d");
const stations = [...document.querySelectorAll(".station-list a")];
const openStation = document.getElementById("open-station");
const offsetReadout = document.getElementById("offset");
const motionButton = document.getElementById("motion");
const motionLabel = document.getElementById("motion-label");
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const waterfall = document.createElement("canvas");
const waterfallContext = waterfall.getContext("2d");

const frameInterval = 50;
const historyRows = 10_000 / frameInterval;
const minDb = -120;
const maxDb = -20;

// Profiles approximate received power per bin over a 48 kHz baseband span.
const signals = [
  { center: -18.35, width: .56, db: -43, shape: 1.65, variation: "fm" },
  { center: -17.63, width: .48, db: -46, shape: 1.8, variation: "fm" },
  { center: -18.03, width: .16, db: -54, shape: 2, variation: "am" },
  { center: -6, width: .09, db: -29, shape: 2, variation: "am" },
  { center: -6.41, width: .13, db: -54, shape: 2, variation: "am" },
  { center: -5.59, width: .13, db: -56, shape: 2, variation: "am" },
  { center: 6, width: 1.43, db: -47, shape: 9, variation: "digital" },
  { center: 17.68, width: .14, db: -38, shape: 1.75, variation: "mark" },
  { center: 18.32, width: .14, db: -39, shape: 1.75, variation: "space" },
  { center: 18, width: .32, db: -76, shape: 2, variation: "am" },
  { center: -12.9, width: .085, db: -73, shape: 2, variation: "beacon" },
  { center: -10.32, width: .19, db: -85, shape: 2, variation: "am" },
  { center: 0, width: .055, db: -88, shape: 2, variation: "am" },
  { center: 12.22, width: .11, db: -77, shape: 2, variation: "beacon" },
  { center: 21.37, width: .12, db: -80, shape: 2, variation: "am" },
];

let selectedIndex = 0;
let motionChoice;
let frame;
let lastFrame;
let time = 0;
let band;
let palette;
let split;
let row;
let seed = 41;

function noise() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
}

function rgb(hexColor) {
  const value = Number.parseInt(hexColor.slice(1), 16);
  return [value >> 16, (value >> 8) & 255, value & 255];
}

function powerFromDb(db) {
  return 10 ** (db / 10);
}

function powerEnvelope(frequency, { center, width, db, shape }) {
  const distance = Math.abs(frequency - center) / width;
  return powerFromDb(db) * Math.exp(-.5 * distance ** shape);
}

function prepareBand(width) {
  const frequencies = Float32Array.from({ length: width }, (_, x) => 48 * x / (width - 1) - 24);
  return {
    frequencies,
    profiles: signals.map(signal => frequencies.map(frequency => powerEnvelope(frequency, signal))),
    floor: frequencies.map(frequency =>
      powerFromDb(-100 + 2.6 * Math.sin(frequency * .48) + 1.7 * Math.cos(frequency * 1.23) - 10 * (frequency / 24) ** 8)
    ),
    bins: new Float32Array(width),
    average: new Float32Array(width),
  };
}

function signalLevels(at) {
  const packet = ((at % 2.45) + 2.45) % 2.45;
  const bit = Math.floor(at * 9.5) % 3 === 0;
  const burst = packet < 1.25 || (packet > 1.59 && packet < 1.85);
  return {
    fm: powerFromDb(1.7 * Math.sin(at * 2.1) + 1.3 * Math.cos(at * 3.8)),
    am: powerFromDb(1.4 * Math.cos(at * 2.6)),
    digital: powerFromDb(2 * Math.sin(at * 1.9) - (packet > 2.19 ? 10 : 0)),
    mark: burst && bit ? 1 : burst ? .13 : .00017,
    space: burst && !bit ? 1 : burst ? .13 : .00017,
    beacon: powerFromDb(4.5 * Math.sin(at * 1.9) + 2 * Math.cos(at * 5)),
  };
}

function sampleSpectrum(at, smooth) {
  const levels = signalLevels(at);
  const localLevels = signals.map(signal => levels[signal.variation]);
  let noiseBefore = 1;
  for (let x = 0; x < band.bins.length; x++) {
    const randomPower = .28 - .5 * Math.log(Math.max(.001, noise() * noise()));
    let power = band.floor[x] * (.29 * noiseBefore + .71 * randomPower);
    noiseBefore = randomPower;

    for (let index = 0; index < signals.length; index++) {
      let gain = localLevels[index];
      const profile = band.profiles[index][x];
      if (profile > 1e-10) {
        const frequency = band.frequencies[x];
        if (signals[index].variation === "digital") {
          gain *= .38 + .63 * Math.sin(frequency * 21 - at * 4.7) ** 2 + .34 * Math.cos(frequency * 34 + at * 6) ** 2;
        } else if (signals[index].variation === "fm") {
          gain *= .57 + .34 * Math.sin(frequency * 11 + at * 2.8) ** 2 + .23 * randomPower;
        }
      }
      power += profile * gain;
    }

    band.bins[x] = 10 * Math.log10(power);
    if (smooth) band.average[x] += .12 * (power - band.average[x]);
    else band.average[x] = power;
  }
}

function waterfallColors(stops) {
  const colors = new Uint8ClampedArray(256 * 3);
  for (let step = 0; step < 256; step++) {
    const position = step / 255 * (stops.length - 1);
    const start = Math.min(stops.length - 2, Math.floor(position));
    const fraction = position - start;
    for (let channel = 0; channel < 3; channel++) {
      colors[step * 3 + channel] = stops[start][channel] * (1 - fraction) + stops[start + 1][channel] * fraction;
    }
  }
  return colors;
}

function paintWaterfallRow(y) {
  for (let x = 0; x < row.width; x++) {
    const intensity = Math.min(1, Math.max(0, (band.bins[x] + 108) / 76));
    const colorIndex = Math.round(intensity * 255) * 3;
    const pixel = x * 4;
    row.data[pixel] = palette.waterfall[colorIndex];
    row.data[pixel + 1] = palette.waterfall[colorIndex + 1];
    row.data[pixel + 2] = palette.waterfall[colorIndex + 2];
    row.data[pixel + 3] = 255;
  }
  waterfallContext.putImageData(row, 0, y);
}

function screenY(db) {
  return split * (maxDb - Math.max(minDb, Math.min(maxDb, db))) / (maxDb - minDb);
}

function drawGrid(width, height) {
  context.beginPath();
  for (let column = 0; column <= 16; column++) {
    const x = Math.min(width - 1, Math.floor(column * width / 16)) + .5;
    context.moveTo(x, 0);
    context.lineTo(x, split);
  }
  for (let db = minDb; db <= maxDb; db += 10) {
    const y = Math.round(screenY(db)) + .5;
    context.moveTo(0, y);
    context.lineTo(width, y);
  }
  context.strokeStyle = palette.grid;
  context.stroke();

  context.beginPath();
  for (let db = minDb; db <= maxDb; db += 20) {
    const y = Math.round(screenY(db)) + .5;
    context.moveTo(0, y);
    context.lineTo(width, y);
  }
  context.moveTo(0, height - .5);
  context.lineTo(width, height - .5);
  context.strokeStyle = palette.rule;
  context.stroke();
}

function draw() {
  if (!band) return;
  const { width, height } = canvas;
  context.fillStyle = palette.background;
  context.fillRect(0, 0, width, height);
  context.imageSmoothingEnabled = false;
  context.drawImage(waterfall, 0, split + 1, width, height - split - 1);
  drawGrid(width, height);

  const liveTrace = new Path2D();
  const averageTrace = new Path2D();
  liveTrace.moveTo(0, screenY(band.bins[0]));
  averageTrace.moveTo(0, screenY(10 * Math.log10(band.average[0])));
  for (let x = 1; x < width; x++) {
    liveTrace.lineTo(x, screenY(band.bins[x]));
    averageTrace.lineTo(x, screenY(10 * Math.log10(band.average[x])));
  }

  const area = new Path2D(liveTrace);
  area.lineTo(width - 1, split);
  area.lineTo(0, split);
  area.closePath();
  context.fillStyle = palette.fill;
  context.fill(area);
  context.strokeStyle = palette.average;
  context.stroke(averageTrace);
  context.strokeStyle = palette.trace;
  context.stroke(liveTrace);

  const channelX = Math.round((selectedIndex + .5) / stations.length * (width - 1));
  scope.style.setProperty("--cursor-peak", screenY(band.bins[channelX]) / height * 100 + "%");
}

function resetPlot() {
  const width = Math.min(1440, Math.round(chart.clientWidth));
  const height = Math.min(1400, Math.round(chart.clientHeight));
  if (width < 2 || height < 90) return;
  canvas.width = width;
  canvas.height = height;
  split = Math.round(height * .62);
  chart.style.setProperty("--power-height", split / height * 100 + "%");
  waterfall.width = width;
  waterfall.height = historyRows;
  band = prepareBand(width);
  row = waterfallContext.createImageData(width, 1);

  const styles = getComputedStyle(root);
  const light = root.dataset.theme === "light";
  const background = styles.getPropertyValue(light ? "--paper" : "--midnight").trim();
  const trace = styles.getPropertyValue(light ? "--coal" : "--phosphor").trim();
  const fill = context.createLinearGradient(0, 0, 0, split);
  fill.addColorStop(0, trace + "41");
  fill.addColorStop(1, trace + "03");
  const levels = light
    ? ["#eeebe2", "#dbd8cb", "#aaa497", "#6e6254", "#302921"]
    : ["#101110", "#21231f", "#41433a", "#827e68", "#e0d0a8"];
  palette = {
    background, trace, fill,
    average: trace + "74",
    grid: styles.getPropertyValue("--line"),
    rule: styles.getPropertyValue("--rule"),
    waterfall: waterfallColors(levels.map(rgb)),
  };

  for (let y = historyRows - 1; y >= 0; y--) {
    sampleSpectrum(time - y * frameInterval / 1000, y < historyRows - 1);
    paintWaterfallRow(y);
  }
  draw();
}

function animate(timestamp) {
  lastFrame ??= timestamp;
  if (band && timestamp - lastFrame >= frameInterval) {
    lastFrame = timestamp - (timestamp - lastFrame) % frameInterval;
    time += frameInterval / 1000;
    sampleSpectrum(time, true);
    waterfallContext.drawImage(waterfall, 0, 1);
    paintWaterfallRow(0);
    draw();
  }
  frame = requestAnimationFrame(animate);
}

function updateMotion() {
  const paused = motionChoice ?? reducedMotion.matches;
  motionButton.toggleAttribute("data-paused", paused);
  motionLabel.textContent = paused ? "Play motion" : "Pause motion";
  if (paused || document.hidden) {
    cancelAnimationFrame(frame);
    frame = undefined;
    lastFrame = undefined;
  } else if (frame === undefined) {
    frame = requestAnimationFrame(animate);
  }
}

function tune(index) {
  selectedIndex = Math.max(0, Math.min(stations.length - 1, index));
  const station = stations[selectedIndex];
  const label = station.firstElementChild.textContent;
  const offset = station.lastElementChild.textContent;
  stations.forEach((item, stationIndex) => item.toggleAttribute("data-tuned", stationIndex === selectedIndex));
  scope.setAttribute("aria-valuenow", station.dataset.offset);
  scope.setAttribute("aria-valuetext", label + ", " + offset);
  scope.style.setProperty("--cursor-left", (selectedIndex + .5) / stations.length * 100 + "%");
  scope.dataset.tuneSide = selectedIndex < stations.length / 2 ? "left" : "right";
  offsetReadout.textContent = offset;
  openStation.href = station.href;
  openStation.firstElementChild.textContent = "Open " + label.toLowerCase();
  draw();
}

function tuneAtPointer(event) {
  const bounds = chart.getBoundingClientRect();
  const position = (event.clientX - bounds.left) / bounds.width;
  const next = Math.max(0, Math.min(stations.length - 1, Math.floor(position * stations.length)));
  if (next !== selectedIndex) tune(next);
}

function redirectOldSection() {
  const target = stations.find(station => "#" + station.id === location.hash);
  if (!target) return false;
  location.replace(target.href);
  return true;
}

if (!redirectOldSection() && context && waterfallContext) {
  scope.dataset.tunable = "";
  scope.tabIndex = 0;
  scope.setAttribute("role", "slider");
  scope.setAttribute("aria-label", "Receiver tuning. Use arrow keys to tune, Enter to open");
  scope.setAttribute("aria-valuemin", stations[0].dataset.offset);
  scope.setAttribute("aria-valuemax", stations[stations.length - 1].dataset.offset);
  openStation.hidden = false;
  motionButton.hidden = false;

  tune(0);
  updateMotion();

  new ResizeObserver(resetPlot).observe(chart);
  new MutationObserver(resetPlot).observe(root, { attributeFilter: ["data-theme"] });
  reducedMotion.addEventListener("change", updateMotion);
  document.addEventListener("visibilitychange", updateMotion);
  window.addEventListener("hashchange", redirectOldSection);
  motionButton.addEventListener("click", () => {
    motionChoice = !(motionChoice ?? reducedMotion.matches);
    updateMotion();
  });
  scope.addEventListener("pointerdown", event => {
    if (!event.isPrimary || event.button !== 0) return;
    scope.setPointerCapture(event.pointerId);
    tuneAtPointer(event);
  });
  scope.addEventListener("pointermove", event => {
    if (scope.hasPointerCapture(event.pointerId)) tuneAtPointer(event);
  });
  scope.addEventListener("keydown", event => {
    const destinations = {
      ArrowLeft: selectedIndex - 1,
      ArrowDown: selectedIndex - 1,
      ArrowRight: selectedIndex + 1,
      ArrowUp: selectedIndex + 1,
      Home: 0,
      End: stations.length - 1,
    };
    if (Object.hasOwn(destinations, event.key)) {
      event.preventDefault();
      tune(destinations[event.key]);
    } else if (event.key === "Enter") {
      event.preventDefault();
      location.assign(stations[selectedIndex].href);
    }
  });
}
