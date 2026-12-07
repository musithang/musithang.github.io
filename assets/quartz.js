const figure = document.querySelector("[data-quartz]");

if (figure) {
  setupHistogram(figure).catch(() => {
    figure.querySelector("#quartz-caption").textContent += " The chart could not be loaded. The recorded counts are available in the linked JSON.";
  });
}

async function setupHistogram(panel) {
  const response = await fetch(new URL("../research/data/quartz-offsets.json", import.meta.url));
  if (!response.ok) throw new Error("Recorded bins could not be loaded");
  const capture = await response.json();

  const chart = panel.querySelector(".quartz-chart");
  const observed = chart.querySelector("[data-observed]");
  const corrected = chart.querySelector("[data-corrected]");
  const slider = panel.querySelector("[data-quartz-bias]");
  const extent = panel.querySelector("[data-quartz-extent]");
  const biasValue = panel.querySelector("[data-bias-value]");
  const correctedMedian = panel.querySelector("[data-corrected-median]");
  const visibility = panel.querySelector("[data-quartz-visibility]");
  const announcement = panel.querySelector("[data-quartz-announcement]");
  const maximumCount = Math.ceil(Math.max(...capture.bins.map(bin => bin.count)) / 3) * 3;
  const half = new Intl.NumberFormat("en", { maximumFractionDigits: 1 });
  const decimal = new Intl.NumberFormat("en", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const query = new URLSearchParams(location.search);
  const requestedBias = Number(query.get("bias"));
  const limit = Number(slider.max);

  slider.value = Number.isFinite(requestedBias)
    ? Math.max(-limit, Math.min(limit, Math.round(requestedBias * 2) / 2))
    : 0;
  extent.value = query.get("extent") === "full" ? "full" : "detail";

  function signed(number, formatter = half) {
    return (number < 0 ? "−" : number > 0 ? "+" : "") + formatter.format(Math.abs(number));
  }

  const table = panel.querySelector("[data-quartz-rows]");
  for (const { lowerPpm, count } of capture.bins) {
    const row = table.insertRow();
    row.insertCell().textContent = signed(lowerPpm) + " to " + signed(lowerPpm + capture.binWidthPpm);
    row.insertCell().textContent = count;
  }

  panel.querySelector("[data-observed-median]").textContent = signed(capture.medianPpm, decimal) + " ppm";
  panel.querySelector("[data-quartz-iqr]").textContent = decimal.format(capture.iqrPpm) + " ppm";
  panel.querySelectorAll("[data-quartz-control]").forEach(element => { element.hidden = false; });
  chart.hidden = false;

  function draw(canvas, bias, isCorrected) {
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas is unavailable");
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height) return;
    const pixelRatio = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(width * pixelRatio);
    canvas.height = Math.round(height * pixelRatio);
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);

    const full = extent.value === "full";
    const low = full ? -54 : -18;
    const high = 14;
    const left = 37;
    const right = width - 18;
    const top = 7;
    const bottom = height - 23;
    const x = ppm => left + (ppm - low) / (high - low) * (right - left);
    const y = count => bottom - count / maximumCount * (bottom - top);
    const styles = getComputedStyle(document.documentElement);
    const line = styles.getPropertyValue("--line");
    const text = styles.getPropertyValue("--text");
    const muted = styles.getPropertyValue("--muted");
    const amber = styles.getPropertyValue("--accent");
    const fill = isCorrected
      ? "color-mix(in srgb, " + amber + " 75%, transparent)"
      : "color-mix(in srgb, " + text + " 70%, transparent)";

    function rule(x1, y1, x2, y2, color) {
      context.beginPath();
      context.moveTo(x1, y1);
      context.lineTo(x2, y2);
      context.strokeStyle = color;
      context.stroke();
    }

    context.font = "10px JetBrains Mono, monospace";
    context.fillStyle = muted;
    context.textAlign = "right";
    for (const count of [0, maximumCount / 2, maximumCount]) {
      rule(left, y(count), right, y(count), line);
      context.fillText(count, left - 6, y(count) + 3);
    }

    const ticks = full
      ? width < 430 ? [-50, -30, -10, 0, 10] : [-50, -40, -30, -20, -10, 0, 10]
      : [-16, -8, 0, 8, 12];
    context.textAlign = "center";
    for (const tick of ticks) {
      rule(x(tick), top, x(tick), bottom, line);
      context.fillText(signed(tick), x(tick), height - 7);
    }

    context.fillStyle = fill;
    for (const { lowerPpm, count } of capture.bins) {
      const start = lowerPpm - bias;
      const end = start + capture.binWidthPpm;
      if (end <= low || start >= high) continue;
      const barLeft = x(Math.max(low, start)) + 1;
      const barRight = x(Math.min(high, end)) - 1;
      context.fillRect(barLeft, y(count), Math.max(1, barRight - barLeft), bottom - y(count));
    }

    context.setLineDash([2, 4]);
    rule(x(0), top, x(0), bottom, muted);
    context.setLineDash([]);
    const medianX = x(capture.medianPpm - bias);
    rule(medianX, top, medianX, bottom, isCorrected ? amber : text);
    context.fillStyle = isCorrected ? amber : text;
    context.fillRect(medianX - 2, top, 4, 4);
  }

  function render() {
    const bias = Number(slider.value);
    const label = signed(bias) + " ppm";
    biasValue.textContent = label;
    slider.setAttribute("aria-valuetext", label);
    correctedMedian.textContent = signed(capture.medianPpm - bias, decimal) + " ppm";
    visibility.textContent = extent.value === "full"
      ? "Both charts show all " + capture.sampleCount + " readings."
      : "Detail leaves one low outlier outside the frame. Full range shows all " + capture.sampleCount + " readings.";
    draw(observed, 0, false);
    draw(corrected, bias, true);
  }

  function storeSettings() {
    const url = new URL(location.href);
    url.searchParams.set("bias", slider.value);
    url.searchParams.set("extent", extent.value);
    history.replaceState(null, "", url);
    announcement.textContent = "Corrected median " + correctedMedian.textContent + ". " + visibility.textContent;
  }

  slider.addEventListener("input", render);
  slider.addEventListener("change", storeSettings);
  extent.addEventListener("change", () => {
    render();
    storeSettings();
  });
  new ResizeObserver(render).observe(chart);
  new MutationObserver(render).observe(document.documentElement, { attributeFilter: ["data-theme"] });
  document.fonts.ready.then(render);
  render();
}
