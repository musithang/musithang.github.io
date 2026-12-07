const replay = document.querySelector("[data-quartz-replay]");

if (replay) {
  initializeReplay(replay).catch(() => {
    replay.querySelector("[data-replay-caption]").textContent += " The player could not load. The replay counts are available in the linked JSON.";
  });
}

async function initializeReplay(panel) {
  const response = await fetch(new URL("../research/data/quartz-replay.json", import.meta.url));
  if (!response.ok) throw new Error("Could not load the replay counts");
  const { snapshots } = await response.json();

  const chart = panel.querySelector(".replay-chart");
  const canvas = chart.querySelector("canvas");
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas is unavailable");
  const slider = panel.querySelector("[data-replay-slider]");
  const playButton = panel.querySelector("[data-replay-play]");
  const speed = panel.querySelector("[data-replay-speed]");
  const time = panel.querySelector("[data-replay-time]");
  const count = panel.querySelector("[data-replay-total]");
  const bandOutputs = [...panel.querySelectorAll("[data-replay-band]")];
  const last = snapshots.length - 1;
  const endTime = snapshots[last][0];
  const total = row => row[1] + row[2] + row[3];
  const maxCount = Math.ceil(Math.max(...snapshots.map(total)) / 10) * 10;
  let index = 0;
  let timer;

  function timeLabel(seconds) {
    const whole = Math.floor(seconds);
    return Math.floor(whole / 60) + ":" + String(whole % 60).padStart(2, "0");
  }

  function draw() {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height) return;
    const scale = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    context.setTransform(scale, 0, 0, scale, 0, 0);
    const styles = getComputedStyle(document.documentElement);
    const line = styles.getPropertyValue("--line");
    const muted = styles.getPropertyValue("--muted");
    const ash = styles.getPropertyValue("--ash");
    const accent = styles.getPropertyValue("--accent");
    const background = styles.getPropertyValue("--bg");
    const bandColors = [ash, accent, muted];
    const left = 43;
    const right = width - 18;
    const top = 27;
    const bottom = height - 23;
    const duration = Math.ceil(endTime / 60) * 60;
    const x = seconds => left + seconds / duration * (right - left);
    const y = readings => bottom - readings / maxCount * (bottom - top);
    context.font = "10px JetBrains Mono, monospace";

    function rule(x1, y1, x2, y2, color) {
      context.beginPath();
      context.moveTo(x1, y1);
      context.lineTo(x2, y2);
      context.strokeStyle = color;
      context.stroke();
    }

    context.fillStyle = muted;
    context.fillText("Offset readings", left, 15);
    context.textAlign = "right";
    for (let value = 0; value <= maxCount; value += 10) {
      const row = y(value);
      rule(left, row, right, row, line);
      context.fillText(value, left - 6, row + 3);
    }

    for (let minute = 0; minute <= duration / 60; minute += 5) {
      const tick = x(minute * 60);
      rule(tick, top, tick, bottom, line);
      context.textAlign = minute === 0 ? "left" : minute * 60 === duration ? "right" : "center";
      context.fillText(minute + " min", tick, height - 6);
    }

    for (const [step, frame] of snapshots.entries()) {
      const start = x(frame[0]);
      const end = x(snapshots[step + 1]?.[0] ?? duration);
      let baseline = 0;
      const bands = frame.slice(1);
      for (const [band, readings] of bands.entries()) {
        const ceiling = baseline + readings;
        const alpha = band === 1 ? .67 : .60;
        context.fillStyle = "color-mix(in srgb, " + bandColors[band] + " " + alpha * 100 + "%, transparent)";
        context.fillRect(start, y(ceiling), Math.max(0, end - start - 1), y(baseline) - y(ceiling));
        baseline = ceiling;
      }
    }

    const [elapsed] = snapshots[index];
    const marker = x(elapsed);
    context.fillStyle = "color-mix(in srgb, " + background + " 42%, transparent)";
    context.fillRect(marker, top, right - marker, bottom - top);
    rule(marker, top, marker, bottom, accent);
    context.fillStyle = accent;
    context.fillRect(marker - 2, top, 5, 5);
  }

  function showFrame(next) {
    index = Math.min(last, Math.max(0, next));
    const frame = snapshots[index];
    slider.value = index;
    const elapsed = timeLabel(frame[0]);
    time.textContent = elapsed + " / " + timeLabel(endTime);
    slider.setAttribute("aria-valuetext", elapsed + ", " + total(frame) + " readings");
    for (const [band, output] of bandOutputs.entries()) output.textContent = frame[band + 1];
    count.textContent = total(frame);
    draw();
  }

  function pause() {
    clearTimeout(timer);
    timer = undefined;
    playButton.textContent = index === last ? "Replay" : "Play";
  }

  function playNext() {
    if (index === last) {
      pause();
      return;
    }
    const interval = (snapshots[index + 1][0] - snapshots[index][0]) * 1000 / Number(speed.value);
    timer = setTimeout(() => {
      showFrame(index + 1);
      playNext();
    }, interval);
  }

  slider.max = last;
  panel.querySelectorAll("[data-replay-controls]").forEach(element => { element.hidden = false; });
  chart.hidden = false;

  playButton.addEventListener("click", () => {
    if (timer !== undefined) {
      pause();
      return;
    }
    if (index === last) showFrame(0);
    playButton.textContent = "Pause";
    playNext();
  });
  speed.addEventListener("change", () => {
    if (timer === undefined) return;
    clearTimeout(timer);
    playNext();
  });
  slider.addEventListener("input", () => {
    showFrame(Number(slider.value));
    pause();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) pause();
  });
  new ResizeObserver(draw).observe(chart);
  new MutationObserver(draw).observe(document.documentElement, { attributeFilter: ["data-theme"] });
  document.fonts.ready.then(draw);
  showFrame(0);
}
