const root = document.documentElement;
const scope = document.getElementById("scope");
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
const axisHeight = 25;
const frameInterval = 48;
const signals = [
  [.105, .006, .32], [.125, .012, .72], [.155, .008, .27],
  [.349, .014, .31], [.375, .007, .90], [.402, .014, .31],
  [.590, .010, .34], [.625, .023, .67], [.660, .010, .29],
  [.860, .006, .32], [.875, .010, .81], [.904, .011, .37],
];

let selectedIndex = 0;
let motionChoice;
let frame;
let lastFrame = 0;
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

function positions(width) {
  return signals.map(([center, spread, amplitude]) =>
    Float32Array.from({ length: width }, (_, x) => {
      const distance = (x / width - center) / spread;
      return amplitude * Math.exp(-.5 * distance ** 2);
    })
  );
}

function addWaterfallRow(y, at) {
  const pulse = signals.map((_, index) =>
    .49 + Math.sin(at * (1.3 + .26 * (index % 4)) + index) * .19 + Math.cos(at * 5 - index) * .11
  );
  for (let x = 0; x < row.width; x++) {
    let signal = 0;
    for (let index = 0; index < band.length; index++) signal += band[index][x] * pulse[index];
    const power = Math.min(1, signal + noise() ** 3 * .28);
    for (let channel = 0; channel < 3; channel++) {
      const background = palette.waterfallBackground[channel];
      const color = palette.ash[channel] + (palette.foreground[channel] - palette.ash[channel]) * power;
      row.data[x * 4 + channel] = background + (color - background) * power;
    }
    row.data[x * 4 + 3] = 255;
  }
  waterfallContext.putImageData(row, 0, y);
}

function draw() {
  if (!band) return;
  const { width, height } = canvas;
  context.fillStyle = palette.background;
  context.fillRect(0, 0, width, height);
  context.drawImage(waterfall, 0, split);
  context.beginPath();
  for (let column = 1; column < 16; column++) {
    const x = Math.floor(column * width / 16) + .5;
    context.moveTo(x, 0);
    context.lineTo(x, split);
  }
  for (let rowIndex = 1; rowIndex <= 6; rowIndex++) {
    const y = Math.floor(rowIndex * split / 6) + .5;
    context.moveTo(0, y);
    context.lineTo(width, y);
  }
  context.strokeStyle = palette.grid;
  context.stroke();

  const path = new Path2D();
  const levels = signals.map((_, index) => .87 + Math.sin(time * (1.5 + .21 * (index % 4)) + index) * .12);
  const channelX = Math.floor(width * (selectedIndex + .5) / stations.length);
  let crest;
  for (let x = 0; x < width; x++) {
    let power = 0;
    for (let index = 0; index < band.length; index++) power += band[index][x] * levels[index];
    const floor = Math.sin(x / width * 75 + time * 1.8) * .021 + noise() * .095;
    const y = split * (.88 - power * .74 - floor);
    if (x === 0) path.moveTo(x, y);
    else path.lineTo(x, y);
    if (x === channelX) crest = y;
  }
  const area = new Path2D(path);
  area.lineTo(width - 1, split);
  area.lineTo(0, split);
  area.closePath();
  context.fillStyle = palette.fill;
  context.fill(area);
  context.strokeStyle = palette.trace;
  context.stroke(path);
  scope.style.setProperty("--cursor-peak", crest / (height - axisHeight) * 100 + "%");
}

function resetPlot() {
  const width = Math.min(1440, Math.round(scope.clientWidth));
  const height = Math.min(1400, Math.round(scope.clientHeight));
  if (width < 2 || height < 90) return;
  canvas.width = width;
  canvas.height = height;
  split = Math.round((height - axisHeight) * .66);
  waterfall.width = width;
  waterfall.height = height - split - axisHeight;
  band = positions(width);
  row = waterfallContext.createImageData(width, 1);

  const styles = getComputedStyle(root);
  const light = root.dataset.theme === "light";
  const background = styles.getPropertyValue(light ? "--paper" : "--midnight").trim();
  const trace = styles.getPropertyValue(light ? "--coal" : "--phosphor").trim();
  const fill = context.createLinearGradient(0, 0, 0, split);
  fill.addColorStop(0, trace + "49");
  fill.addColorStop(1, trace + "05");
  palette = {
    background, trace, fill,
    grid: styles.getPropertyValue("--line"),
    waterfallBackground: rgb(background),
    ash: rgb(styles.getPropertyValue("--ash").trim()),
    foreground: rgb(trace),
  };
  for (let y = 0; y < waterfall.height; y++) addWaterfallRow(y, time - y * .065);
  draw();
}

function animate(timestamp) {
  if (band && timestamp - lastFrame >= frameInterval) {
    lastFrame = timestamp;
    time += .065;
    waterfallContext.drawImage(waterfall, 0, 1);
    addWaterfallRow(0, time);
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
  offsetReadout.textContent = offset;
  openStation.href = station.href;
  openStation.firstElementChild.textContent = "Open " + label.toLowerCase();
  draw();
}

function tuneAtPointer(event) {
  const bounds = scope.getBoundingClientRect();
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
  resetPlot();
  updateMotion();

  new ResizeObserver(resetPlot).observe(scope);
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
