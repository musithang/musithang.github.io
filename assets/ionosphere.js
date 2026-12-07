const figure = document.querySelector("[data-ionosphere]");

if (figure) {
  setupPlayer(figure).catch(() => {
    figure.dataset.unavailable = "";
    figure.querySelector("[data-caption]").textContent += " The interactive chart could not be loaded.";
  });
}

async function setupPlayer(panel) {
  const response = await fetch(new URL("../research/data/ionosphere-capture.json", import.meta.url));
  if (!response.ok) throw new Error("Capture could not be loaded");
  const capture = await response.json();
  const canvas = panel.querySelector("canvas");
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas is unavailable");

  const root = document.documentElement;
  const slider = panel.querySelector("[data-slider]");
  const selector = panel.querySelector("[data-view]");
  const timeOutput = panel.querySelector("[data-time]");
  const readings = [...panel.querySelectorAll("[data-reading]")];
  const differenceOutput = panel.querySelector("[data-difference]");
  const description = panel.querySelector("[data-view-description]");
  const caption = panel.querySelector("[data-caption]");
  const recordedCaption = caption.textContent;
  const announcement = panel.querySelector("[data-announcement]");
  const dawnKey = panel.querySelector("[data-dawn-key]");
  const missingKey = panel.querySelector("[data-missing-key]");
  const timedLinks = [...document.querySelectorAll("[data-sample-link]")].map(link => ({ link, base: link.href }));
  const timeFormatter = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", hour: "2-digit", minute: "2-digit", second: "2-digit" });
  const dawnAt = 300;
  const duration = 600;
  const recorded = capture.rows.map(row => ({
    utcMs: row.utcMs,
    seconds: (row.utcMs - capture.rows[0].utcMs) / 1000,
    lines: row.lines.map(line => line.value ?? null),
  }));
  const model = Array.from({ length: 121 }, (_, index) => {
    const seconds = index * 5;
    const shared = .22 + seconds * .00053 + .06 * Math.sin(seconds / 90);
    const pulse = (onset, amplitude, decay) => {
      const elapsed = Math.max(0, seconds - onset);
      return amplitude * (1 - Math.exp(-elapsed / 23)) * Math.exp(-elapsed / decay);
    };
    return {
      seconds,
      lines: [
        { hz: shared + pulse(dawnAt + 50, .19, 110) + .022 * Math.sin(seconds / 32) },
        { hz: shared * (10_000_000 / 9_996_000) + pulse(dawnAt, .51, 96) + .018 * Math.sin(seconds / 25) },
      ],
    };
  });

  const defaultWindow = recorded.findIndex((row, i) => i >= 35 && row.lines[1]);
  const data = { recorded, dawn: model };
  const query = new URLSearchParams(location.search);
  let view = query.get("view") === "dawn" ? "dawn" : "recorded";
  let index = query.has("window") ? Number(query.get("window")) : defaultIndex();
  let dimensions;

  function defaultIndex() {
    return view === "dawn" ? 65 : Math.max(0, defaultWindow);
  }

  function signedHz(hz) {
    return (hz < 0 ? "−" : "+") + Math.abs(hz).toFixed(3) + " Hz";
  }

  function elapsed(seconds) {
    const rounded = Math.round(seconds);
    return Math.floor(rounded / 60) + "m " + String(rounded % 60).padStart(2, "0") + "s";
  }

  function valueText(reading) {
    return reading ? signedHz(reading.hz) : "Refused";
  }

  function difference(row) {
    return row.lines.every(Boolean) ? row.lines[1].hz - row.lines[0].hz : null;
  }

  function updateReadings({ announce = false } = {}) {
    const row = data[view][index];
    const label = view === "recorded" ? timeFormatter.format(row.utcMs) + " UTC" : elapsed(row.seconds);
    const delta = difference(row);
    timeOutput.textContent = label;
    slider.setAttribute("aria-valuetext", label);
    readings.forEach(output => { output.textContent = valueText(row.lines[Number(output.dataset.reading)]); });
    differenceOutput.textContent = delta === null ? "Unavailable" : signedHz(delta);
    if (announce) announcement.textContent = label + ". 10 MHz: " + valueText(row.lines[1]) +
      ". 9.996 MHz: " + valueText(row.lines[0]) + ". Difference: " + differenceOutput.textContent + ".";
    for (const { link, base } of timedLinks) {
      const url = new URL(base);
      url.searchParams.set("view", view);
      url.searchParams.set("window", index);
      link.href = url.href;
    }
  }

  function setIndex(next, announce = false) {
    index = Number.isFinite(next) ? Math.min(data[view].length - 1, Math.max(0, Math.round(next))) : defaultIndex();
    slider.value = index;
    updateReadings({ announce });
    draw();
  }

  function showView() {
    const dawn = view === "dawn";
    selector.value = view;
    slider.max = data[view].length - 1;
    description.textContent = dawn
      ? "Teaching simulation · two paths with a shared oscillator drift"
      : "Recorded capture · 26 November 2026 · Airspy HF+";
    caption.textContent = dawn
      ? "The dawn marker is a model input. The bottom trace subtracts the 9.996 MHz offset from the 10 MHz offset. This suppresses the oscillator drift that both curves share."
      : recordedCaption;
    dawnKey.hidden = !dawn;
    missingKey.hidden = dawn;
    setIndex(index, false);
  }

  function saveLocation() {
    const url = new URL(location.href);
    url.searchParams.set("view", view);
    url.searchParams.set("window", index);
    history.replaceState(null, "", url);
  }

  function resize() {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height) return;
    const scale = Math.min(2, devicePixelRatio || 1);
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    context.setTransform(scale, 0, 0, scale, 0, 0);
    dimensions = { width, height, left: width < 410 ? 46 : 54, right: width - 18 };
    draw();
  }

  function trace(values, x, y, color, dashed = false) {
    context.beginPath();
    let previous = false;
    for (const point of values) {
      if (point.value === null) {
        previous = false;
        continue;
      }
      const px = x(point.seconds);
      const py = y(point.value);
      if (previous) context.lineTo(px, py);
      else context.moveTo(px, py);
      previous = true;
    }
    context.setLineDash(dashed ? [4, 3] : []);
    context.strokeStyle = color;
    context.stroke();
    context.setLineDash([]);
  }

  function draw() {
    if (!dimensions) return;
    const { width, height, left, right } = dimensions;
    const rows = data[view];
    const dawn = view === "dawn";
    const top = 33;
    const bottom = height * (dawn ? .64 : .74);
    const lowerTop = bottom + 19;
    const lowerBottom = height - 33;
    const x = seconds => left + seconds / duration * (right - left);
    const y = hz => top + (1 - hz) / 1.5 * (bottom - top);
    const dy = hz => lowerTop + (.6 - hz) / .8 * (lowerBottom - lowerTop);
    const styles = getComputedStyle(root);
    const background = styles.getPropertyValue("--bg");
    const text = styles.getPropertyValue("--text");
    const muted = styles.getPropertyValue("--muted");
    const rule = styles.getPropertyValue("--rule");
    const line = styles.getPropertyValue("--line");
    const amber = styles.getPropertyValue("--accent");
    context.fillStyle = background;
    context.fillRect(0, 0, width, height);
    context.lineWidth = 1;
    context.font = "10px JetBrains Mono, monospace";

    function horizontal(yPos, label, color = line) {
      context.beginPath();
      context.moveTo(left, yPos);
      context.lineTo(right, yPos);
      context.strokeStyle = color;
      context.stroke();
      context.fillStyle = muted;
      context.textAlign = "right";
      context.fillText(label, left - 6, yPos + 3);
    }

    context.fillStyle = muted;
    context.textAlign = "left";
    context.fillText("Offset (Hz)", left, 16);
    for (const [level, label] of [[1, "+1.0"], [.5, "+0.5"], [0, "0"], [-.5, "−0.5"]]) {
      horizontal(y(level), label, level === 0 ? rule : line);
    }
    if (dawn) {
      horizontal(dy(.6), "Δ Hz", rule);
      horizontal(dy(0), "0");
      horizontal(lowerBottom, "", rule);
    } else {
      horizontal(lowerTop + 1, "10 MHz");
      horizontal(lowerBottom - 2, "9.996");
    }

    const rulerSteps = width < 410 ? 2 : 5;
    for (let step = 0; step <= rulerSteps; step++) {
      const seconds = step * duration / rulerSteps;
      context.beginPath();
      context.moveTo(x(seconds), top);
      context.lineTo(x(seconds), lowerBottom);
      context.strokeStyle = line;
      context.stroke();
      context.fillStyle = muted;
      context.textAlign = step === 0 ? "left" : step === rulerSteps ? "right" : "center";
      context.fillText(seconds === 0 ? "0" : seconds / 60 + " min", x(seconds), height - 12);
    }

    const selected = rows[index];
    const marker = x(selected.seconds);
    const windowWidth = capture.windowSeconds / duration * (right - left);
    context.fillStyle = line;
    const windowStart = Math.max(left, marker - windowWidth / 2);
    const windowEnd = Math.min(right, marker + windowWidth / 2);
    context.fillRect(windowStart, top, windowEnd - windowStart, lowerBottom - top);

    if (dawn) {
      const beginning = x(dawnAt);
      context.beginPath();
      context.setLineDash([2, 4]);
      context.moveTo(beginning, top);
      context.lineTo(beginning, lowerBottom);
      context.strokeStyle = amber;
      context.stroke();
      context.setLineDash([]);
      context.fillStyle = amber;
      context.textAlign = "left";
      context.fillText("Dawn", beginning + 5, 16);
    }

    const linePoints = carrier => rows.map(row => ({ seconds: row.seconds, value: row.lines[carrier]?.hz ?? null }));
    trace(linePoints(0), x, y, muted, true);
    trace(linePoints(1), x, y, text);

    if (dawn) {
      trace(rows.map(row => ({ seconds: row.seconds, value: difference(row) })), x, dy, amber);
    } else {
      context.fillStyle = text;
      for (const row of rows) {
        if (row.lines[1]) context.fillRect(x(row.seconds) - 1, y(row.lines[1].hz) - 1, 2, 2);
      }
      for (const [carrier, railY] of [[1, lowerTop + 1], [0, lowerBottom - 2]]) {
        for (const row of rows) {
          context.fillStyle = row.lines[carrier] ? text : muted;
          const tick = row.lines[carrier] ? 8 : 3;
          context.fillRect(x(row.seconds), railY - tick / 2, 1, tick);
        }
      }
    }

    context.strokeStyle = amber;
    context.beginPath();
    context.moveTo(marker, top);
    context.lineTo(marker, lowerBottom);
    context.stroke();
    for (const row of selected.lines) {
      if (!row) continue;
      context.beginPath();
      context.arc(marker, y(row.hz), 3.2, 0, Math.PI * 2);
      context.fillStyle = amber;
      context.fill();
    }
  }

  function tuneAtPointer(event) {
    const { left, right } = dimensions;
    const bounds = canvas.getBoundingClientRect();
    const relative = Math.min(1, Math.max(0, (event.clientX - bounds.left - left) / (right - left)));
    const seconds = relative * duration;
    const rows = data[view];
    const nearest = rows.reduce((best, row, i) =>
      Math.abs(row.seconds - seconds) < Math.abs(rows[best].seconds - seconds) ? i : best, 0);
    if (nearest !== index) setIndex(nearest);
  }

  panel.querySelectorAll("[data-controls]").forEach(control => { control.hidden = false; });
  panel.querySelector(".chart-surface").hidden = false;
  showView();
  new ResizeObserver(resize).observe(canvas);
  new MutationObserver(draw).observe(root, { attributeFilter: ["data-theme"] });
  document.fonts.ready.then(draw);
  selector.addEventListener("change", () => {
    view = selector.value;
    index = defaultIndex();
    showView();
    updateReadings({ announce: true });
    saveLocation();
  });
  slider.addEventListener("input", () => setIndex(Number(slider.value)));
  slider.addEventListener("change", () => {
    updateReadings({ announce: true });
    saveLocation();
  });
  canvas.addEventListener("pointerdown", event => {
    if (!dimensions || !event.isPrimary || event.button !== 0) return;
    canvas.setPointerCapture(event.pointerId);
    tuneAtPointer(event);
  });
  canvas.addEventListener("pointermove", event => {
    if (canvas.hasPointerCapture(event.pointerId)) tuneAtPointer(event);
  });
  canvas.addEventListener("pointerup", event => {
    if (canvas.hasPointerCapture(event.pointerId)) saveLocation();
  });
}
