const canvas = document.getElementById("signal");
const context = canvas.getContext("2d");
const root = document.documentElement;
const scope = document.querySelector(".scope");
const tuner = document.querySelector(".tuner");
const radios = [...tuner.querySelectorAll("input")];
const readout = document.querySelector(".receiver-readout");
const frequency = document.getElementById("frequency");
const title = document.getElementById("channel-title");
const description = document.getElementById("channel-description");
const link = document.getElementById("channel-link");
let cursorPeaks;

const descriptions = {
  projects: "sdrtop and the Monas engine beneath it.",
  research: "Measurements and methods from Monas.",
  demos: "Browser experiments in development.",
  journal: "Notes from the development bench.",
};

// All positions are fractions of the simulated 48 kHz bandwidth.
const signals = [
  { center: .105, width: .006, amplitude: .32 },
  { center: .125, width: .012, amplitude: .72 },
  { center: .155, width: .008, amplitude: .27 },
  { center: .349, width: .014, amplitude: .31 },
  { center: .375, width: .007, amplitude: .90 },
  { center: .402, width: .014, amplitude: .31 },
  { center: .590, width: .010, amplitude: .34 },
  { center: .625, width: .023, amplitude: .67 },
  { center: .660, width: .010, amplitude: .29 },
  { center: .860, width: .006, amplitude: .32 },
  { center: .875, width: .010, amplitude: .81 },
  { center: .904, width: .011, amplitude: .37 },
];

function createNoise(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function peak(x, center, width) {
  return Math.exp(-((x - center) ** 2) / (2 * width ** 2));
}

function rgb(hexColor) {
  const value = Number.parseInt(hexColor.slice(1), 16);
  return [value >> 16, (value >> 8) & 255, value & 255];
}

function radioPosition(radio) {
  return (Number(radio.dataset.offset) + 24) / 48;
}

function formatOffset(offset) {
  const value = Number(offset);
  return (value < 0 ? "−" : "+") + String(Math.abs(value)).padStart(2, "0");
}

function updateReadout(radio) {
  const channelTitle = radio.parentElement.querySelector(".channel-name").textContent;
  frequency.textContent = formatOffset(radio.dataset.offset);
  title.textContent = channelTitle;
  description.textContent = descriptions[radio.value];
  link.href = "#" + radio.value;
  link.firstElementChild.textContent = "Open " + channelTitle.toLowerCase();
  updateCursor(radio);
}

function updateCursor(radio) {
  scope.style.setProperty("--cursor-left", radioPosition(radio) * 100 + "%");
  const peak = cursorPeaks?.get(radio);
  if (peak !== undefined) scope.style.setProperty("--cursor-peak", peak + "%");
}

function drawWaterfall(width, height, split, background, ash, trace) {
  const noise = createNoise(238);
  const waterfall = context.createImageData(width, height - split - 20);
  const strengths = signals.map(signal =>
    Float32Array.from({ length: width }, (_, x) => signal.amplitude * peak(x / width, signal.center, signal.width * .86))
  );

  for (let y = 0; y < waterfall.height; y++) {
    const row = y / waterfall.height;
    const pulse = signals.map((_, index) =>
      .43 + Math.sin(row * (11 + (index % 4) * 5) + index) * .19 + Math.cos(row * 41 - index) * .12
    );
    for (let x = 0; x < width; x++) {
      let signal = 0;
      for (let index = 0; index < strengths.length; index++) {
        signal += strengths[index][x] * pulse[index];
      }
      const grit = noise();
      const intensity = Math.min(1, signal + grit ** 4 * .37 + (y % 4 === 0 ? .035 : 0));
      const position = (y * width + x) * 4;
      for (let channel = 0; channel < 3; channel++) {
        const color = ash[channel] + (trace[channel] - ash[channel]) * intensity;
        waterfall.data[position + channel] = background[channel] + (color - background[channel]) * intensity;
      }
      waterfall.data[position + 3] = 255;
    }
  }

  context.putImageData(waterfall, 0, split);
}

function draw() {
  const width = Math.round(canvas.clientWidth);
  const height = Math.round(canvas.clientHeight);
  if (width === 0 || height < 75) return;
  canvas.width = width;
  canvas.height = height;

  const styles = getComputedStyle(root);
  const light = root.dataset.theme === "light";
  const background = styles.getPropertyValue(light ? "--paper" : "--midnight").trim();
  const trace = styles.getPropertyValue(light ? "--coal" : "--phosphor").trim();
  const ash = styles.getPropertyValue("--ash").trim();
  const line = styles.getPropertyValue("--line");
  const noise = createNoise(41);
  const split = Math.round(height * .61);
  const columns = 16;

  context.fillStyle = background;
  context.fillRect(0, 0, width, height);
  drawWaterfall(width, height, split, rgb(background), rgb(ash), rgb(trace));

  context.strokeStyle = line;
  context.beginPath();
  for (let column = 1; column < columns; column++) {
    const x = Math.floor(column * width / columns) + .5;
    context.moveTo(x, 0);
    context.lineTo(x, split);
  }
  for (let row = 1; row <= 5; row++) {
    const y = Math.floor(row * split / 5) + .5;
    context.moveTo(0, y);
    context.lineTo(width, y);
  }
  context.stroke();

  const path = new Path2D();
  const samples = [];
  for (let x = 0; x <= width; x++) {
    const position = x / width;
    const power = signals.reduce((total, signal) =>
      total + peak(position, signal.center, signal.width) * signal.amplitude, 0);
    const floor = Math.sin(position * 57) * .025 + noise() * .14;
    const y = split * (.9 - power * .72 - floor);
    samples.push(y);
    if (x === 0) path.moveTo(x, y);
    else path.lineTo(x, y);
  }

  const area = new Path2D(path);
  area.lineTo(width, split);
  area.lineTo(0, split);
  area.closePath();
  const fill = context.createLinearGradient(0, 0, 0, split);
  fill.addColorStop(0, trace + "56");
  fill.addColorStop(1, trace + "06");
  context.fillStyle = fill;
  context.fill(area);
  context.strokeStyle = trace;
  context.stroke(path);

  cursorPeaks = new Map(radios.map(radio => [
    radio,
    samples[Math.floor(radioPosition(radio) * width)] / (height - 20) * 100,
  ]));
  updateCursor(radios.find(radio => radio.checked));
}

function tune(radio) {
  radio.checked = true;
  updateReadout(radio);
}

function tuneFromLocation() {
  const matchingChannel = radios.find(radio => "#" + radio.value === location.hash);
  if (matchingChannel) tune(matchingChannel);
}

function tuneAtPointer(event) {
  const bounds = canvas.getBoundingClientRect();
  const position = (event.clientX - bounds.left) / bounds.width;
  const index = Math.max(0, Math.min(radios.length - 1, Math.floor(position * radios.length)));
  if (!radios[index].checked) tune(radios[index]);
}

if (context) {
  tuner.hidden = false;
  readout.hidden = false;
  scope.dataset.tunable = "";
  updateReadout(radios.find(radio => radio.checked));
  tuneFromLocation();
  new ResizeObserver(draw).observe(canvas);
  new MutationObserver(draw).observe(root, { attributeFilter: ["data-theme"] });
  tuner.addEventListener("change", event => tune(event.target));
  window.addEventListener("hashchange", tuneFromLocation);
  canvas.addEventListener("pointerdown", event => {
    if (!event.isPrimary || event.button !== 0) return;
    canvas.setPointerCapture(event.pointerId);
    tuneAtPointer(event);
  });
  canvas.addEventListener("pointermove", event => {
    if (canvas.hasPointerCapture(event.pointerId)) tuneAtPointer(event);
  });
}
