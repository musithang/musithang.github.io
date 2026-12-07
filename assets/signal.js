function createNoise(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function peak(x, center, width) {
  return Math.exp(-((x - center) ** 2) / (2 * width ** 2));
}

function grid(context, width, height, stepX, stepY, color) {
  context.beginPath();
  context.strokeStyle = color;
  for (let x = stepX; x < width; x += stepX) {
    context.moveTo(x + 0.5, 0);
    context.lineTo(x + 0.5, height);
  }
  for (let y = stepY; y < height; y += stepY) {
    context.moveTo(0, y + 0.5);
    context.lineTo(width, y + 0.5);
  }
  context.stroke();
}

function drawSpectrum(canvas) {
  const context = canvas.getContext("2d");
  const { width, height } = canvas;
  const noise = createNoise(49);
  const split = 207;
  const carriers = [
    [0.19, 0.014, 0.42],
    [0.32, 0.023, 0.24],
    [0.50, 0.017, 1],
    [0.63, 0.013, 0.43],
    [0.77, 0.023, 0.56],
    [0.86, 0.009, 0.19],
  ];

  const background = context.createLinearGradient(0, 0, width, split);
  background.addColorStop(0, "#1c2719");
  background.addColorStop(1, "#101711");
  context.fillStyle = background;
  context.fillRect(0, 0, width, split);
  grid(context, width, split, 37.5, 34, "#9eba7d26");

  const trace = new Path2D();
  for (let x = 0; x <= width; x++) {
    const power = carriers.reduce((total, [center, spread, amplitude]) =>
      total + amplitude * peak(x / width, center, spread), 0);
    const y = 179 - power * 145 - noise() * 18 - Math.sin(x * 0.085) * 4;
    if (x === 0) trace.moveTo(x, y);
    else trace.lineTo(x, y);
  }

  const area = new Path2D(trace);
  area.lineTo(width, split);
  area.lineTo(0, split);
  area.closePath();
  const fill = context.createLinearGradient(0, 20, 0, split);
  fill.addColorStop(0, "#d5fb7580");
  fill.addColorStop(1, "#9dd35805");
  context.fillStyle = fill;
  context.fill(area);
  context.strokeStyle = "#ddff86";
  context.lineWidth = 1.15;
  context.stroke(trace);

  context.beginPath();
  context.setLineDash([4, 5]);
  context.moveTo(width / 2 + 0.5, 0);
  context.lineTo(width / 2 + 0.5, split);
  context.strokeStyle = "#e3ffac83";
  context.stroke();
  context.setLineDash([]);

  const waterfall = context.createImageData(width, height - split);
  for (let y = 0; y < waterfall.height; y++) {
    for (let x = 0; x < width; x++) {
      const power = carriers.reduce((total, [center, spread, amplitude], index) => {
        const drift = Math.sin(y / (16 + index * 2) + index) * 0.007;
        const pulse = 0.68 + Math.sin(y * 0.22 + index * 1.6) * 0.17;
        return total + amplitude * pulse * peak(x / width, center + drift, spread);
      }, 0);
      const grit = noise();
      const intensity = Math.min(1, power + grit ** 3 * 0.35 + (y % 3 === 0 ? 0.08 : 0));
      const position = (y * width + x) * 4;
      waterfall.data[position] = 15 + intensity ** 2 * 205;
      waterfall.data[position + 1] = 27 + intensity * 190;
      waterfall.data[position + 2] = 37 + intensity * 35 + grit * 11;
      waterfall.data[position + 3] = 255;
    }
  }
  context.putImageData(waterfall, 0, split);
  context.fillStyle = "#b9d88b60";
  context.fillRect(0, split, width, 1);
}

function drawRadio(canvas) {
  const context = canvas.getContext("2d");
  const { width, height } = canvas;
  const background = context.createRadialGradient(400, 130, 0, 400, 130, 405);
  background.addColorStop(0, "#344b28");
  background.addColorStop(1, "#182019");
  context.fillStyle = background;
  context.fillRect(0, 0, width, height);
  grid(context, width, height, 24, 24, "#a9c79025");

  for (let row = 0; row < 17; row++) {
    const baseline = 35 + row * 9;
    context.beginPath();
    for (let x = 0; x <= width; x += 2) {
      const amplitude = 5 + peak(x, 362, 73) * 36 + peak(x, 194, 27) * 13;
      const wave = Math.sin(x / 16 - row * 0.40) + 0.33 * Math.sin(x / 5 + row * 0.29);
      const y = baseline + amplitude * wave * (0.50 + row / 45);
      if (x === 0) context.moveTo(x, y);
      else context.lineTo(x, y);
    }
    context.strokeStyle = `rgba(202, 244, 110, ${0.17 + row * 0.021})`;
    context.stroke();
  }
}

function drawMonas(canvas) {
  const context = canvas.getContext("2d");
  const { width, height } = canvas;
  const noise = createNoise(83);
  const background = context.createRadialGradient(300, 103, 0, 300, 103, 320);
  background.addColorStop(0, "#42375c");
  background.addColorStop(1, "#201f30");
  context.fillStyle = background;
  context.fillRect(0, 0, width, height);

  for (let y = 11; y < height; y += 14) {
    for (let x = 11; x < width; x += 14) {
      context.fillStyle = `rgba(221, 201, 255, ${0.10 + noise() * 0.20})`;
      context.fillRect(x, y, 1.4, 1.4);
    }
  }

  context.save();
  context.translate(width / 2, height / 2);
  for (let orbit = 0; orbit < 11; orbit++) {
    context.beginPath();
    context.ellipse(0, 0, 61 + orbit * 7.7, 24 + orbit * 3.2, orbit * Math.PI / 11, 0, Math.PI * 2);
    context.strokeStyle = `rgba(223, 199, 255, ${0.72 - orbit * 0.045})`;
    context.stroke();
  }
  context.fillStyle = "#f2dbff";
  context.shadowBlur = 15;
  context.shadowColor = "#e6aaff";
  context.beginPath();
  context.arc(0, 0, 4, 0, Math.PI * 2);
  context.fill();
  context.restore();
}

drawSpectrum(document.getElementById("signal"));
drawRadio(document.getElementById("sdr-art"));
drawMonas(document.getElementById("monas-art"));
