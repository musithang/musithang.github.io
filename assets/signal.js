const canvas = document.getElementById("signal");
const context = canvas.getContext("2d");
const root = document.documentElement;
const carriers = [
  { center: 0.102, width: 0.010, strength: 0.22 },
  { center: 0.207, width: 0.019, strength: 0.53 },
  { center: 0.295, width: 0.010, strength: 0.18 },
  { center: 0.362, width: 0.016, strength: 0.34 },
  { center: 0.500, width: 0.015, strength: 0.94 },
  { center: 0.583, width: 0.008, strength: 0.23 },
  { center: 0.678, width: 0.015, strength: 0.55 },
  { center: 0.766, width: 0.026, strength: 0.39 },
  { center: 0.817, width: 0.009, strength: 0.23 },
  { center: 0.920, width: 0.013, strength: 0.33 },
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

function drawWaterfall(width, height, split, background, ash, trace) {
  const noise = createNoise(238);
  const waterfall = context.createImageData(width, height - split);

  for (let y = 0; y < waterfall.height; y++) {
    const row = y / waterfall.height;
    const columns = carriers.map(({ center, width, strength }, index) => ({
      center: center + Math.sin(row * (6 + index) + index) * 0.004,
      width,
      strength: strength * (0.51 + Math.sin(row * (9 + index) + index) * 0.24),
    }));

    for (let x = 0; x < width; x++) {
      const grit = noise();
      let signal = 0;
      for (const column of columns) {
        signal += column.strength * peak(x / width, column.center, column.width * 1.15);
      }

      const intensity = Math.min(1, signal + grit ** 3 * 0.32);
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
  const width = Math.max(1, Math.round(canvas.clientWidth));
  const height = Math.max(2, Math.round(canvas.clientHeight));
  canvas.width = width;
  canvas.height = height;

  const styles = getComputedStyle(root);
  const light = root.dataset.theme === "light";
  const background = styles.getPropertyValue(light ? "--paper" : "--midnight").trim();
  const trace = styles.getPropertyValue(light ? "--coal" : "--phosphor").trim();
  const amber = styles.getPropertyValue(light ? "--deep-carrier" : "--carrier").trim();
  const ash = styles.getPropertyValue("--ash").trim();
  const line = styles.getPropertyValue("--line");
  const noise = createNoise(41);
  const split = Math.round(height * 0.64);

  context.fillStyle = background;
  context.fillRect(0, 0, width, height);
  drawWaterfall(width, height, split, rgb(background), rgb(ash), rgb(trace));

  context.strokeStyle = line;
  context.beginPath();
  for (let column = 1; column < 16; column++) {
    const x = Math.floor(column * width / 16) + 0.5;
    context.moveTo(x, 0);
    context.lineTo(x, split);
  }
  for (let row = 0; row <= 6; row++) {
    const y = Math.floor(row * split / 6) + 0.5;
    context.moveTo(0, y);
    context.lineTo(width, y);
  }
  context.stroke();

  const path = new Path2D();
  let crest = 0;

  for (let x = 0; x <= width; x++) {
    const position = x / width;
    const power = carriers.reduce((total, carrier) =>
      total + peak(position, carrier.center, carrier.width) * carrier.strength, 0);
    const floor = Math.sin(position * 37) * 0.028 + noise() * 0.14;
    const y = split * (0.9 - power * 0.72 - floor);
    if (x === 0) path.moveTo(x, y);
    else path.lineTo(x, y);
    if (x === Math.floor(width / 2)) crest = y;
  }

  const area = new Path2D(path);
  area.lineTo(width, split);
  area.lineTo(0, split);
  area.closePath();
  const fill = context.createLinearGradient(0, 0, 0, split);
  fill.addColorStop(0, trace + "4a");
  fill.addColorStop(1, trace + "04");
  context.fillStyle = fill;
  context.fill(area);
  context.strokeStyle = trace;
  context.stroke(path);

  const center = Math.floor(width / 2) + 0.5;
  context.strokeStyle = amber + "a8";
  context.setLineDash([3, 5]);
  context.beginPath();
  context.moveTo(center, 0);
  context.lineTo(center, height);
  context.stroke();
  context.setLineDash([]);

  context.fillStyle = amber;
  context.beginPath();
  context.arc(center, crest, 3.5, 0, Math.PI * 2);
  context.fill();
}

new ResizeObserver(draw).observe(canvas);
new MutationObserver(draw).observe(root, { attributeFilter: ["data-theme"] });
