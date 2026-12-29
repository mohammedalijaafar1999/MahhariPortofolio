// Every four commits unlock a career milestone and create a rollback point.
const STAGES = [
  ["Source", "Bahrain Polytechnic", "I studied programming at Bahrain Polytechnic and earned my IT degree in 2022."],
  ["Prototype", "E3Gamez.com", "I built a PC parts shop and connected it to a parcel delivery service in Bahrain."],
  ["Validate", "Arab Insurance Group", "During my internship, I learned how insurance works so I could help extend the ARIMA software."],
  ["Build", "Golden Eagle Technologies", "I led Unity projects for international clients and built a voice and text chat asset for WebGL."],
  ["Integrate", "Mazad", "I maintained the app and website, working on the backend and infrastructure to keep both fast under load."],
  ["Deploy", "Successfully deployed Mohammed to production.", "At Gulf Air Group, I work on CI/CD standards, website migrations and AWS resilience."],
];
const PER_STAGE = 4;
const TOTAL = STAGES.length * PER_STAGE;
const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const KEYS = new Map([
  ["ArrowRight", 0], ["ArrowDown", 1], ["ArrowLeft", 2], ["ArrowUp", 3],
  ["d", 0], ["s", 1], ["a", 2], ["w", 3],
]);
const pick = list => list[Math.floor(Math.random() * list.length)];
const next = ({ x, y }, dir) => ({ x: x + DIRS[dir][0], y: y + DIRS[dir][1] });
const same = (a, b) => a.x === b.x && a.y === b.y;

export function initPipes(hero) {
  const find = key => hero.querySelector(`[data-${key}]`);
  const canvas = find("canvas");
  const ctx = canvas.getContext("2d");
  const play = find("play");
  const hud = find("hud");
  const stage = find("hud-stage");
  const commits = find("hud-commits");
  const help = find("hud-help");
  const toast = find("toast");
  const card = find("endcard");
  const kicker = find("end-kicker");
  const title = find("end-title");
  const text = find("end-text");
  const retry = find("retry");

  // A modal keeps keyboard focus in the game and restores the previous scroll
  // position and focus on exit, even when the player launches it on mobile.
  const dialog = document.createElement("dialog");
  dialog.className = "pipes";
  dialog.setAttribute("aria-label", "Play the pipes");
  const board = document.createElement("div");
  board.className = "pipes__board";
  board.tabIndex = -1;
  board.setAttribute("role", "group");
  board.setAttribute("aria-label", "Collect four yellow diamonds per stage. Avoid the walls and your pipe.");
  board.append(canvas);
  const pause = document.createElement("button");
  pause.type = "button";
  pause.textContent = "Pause";
  hud.querySelector("[data-exit]").before(pause);
  const instructions = document.createElement("div");
  instructions.className = "pipes__instructions";
  instructions.innerHTML = '<p><strong>Steer the circle to 4 diamonds.</strong> Avoid the walls and your pipe.</p>';
  instructions.append(help);
  const stats = document.createElement("dl");
  stats.className = "pipes__stats";
  stats.innerHTML = "<div><dt>Commits</dt><dd></dd></div><div><dt>Rollbacks</dt><dd></dd></div><div><dt>Play time</dt><dd></dd></div>";
  text.after(stats);
  const share = document.createElement("button");
  share.className = "btn";
  share.type = "button";
  retry.after(share);
  card.append(toast);
  title.id = "pipes-title";
  text.id = "pipes-description";
  retry.setAttribute("aria-describedby", "pipes-title pipes-description");
  card.setAttribute("aria-labelledby", title.id);
  card.setAttribute("role", "group");
  commits.setAttribute("aria-live", "polite");
  dialog.append(hud, board, instructions, card);
  document.body.append(dialog);
  hud.hidden = false;

  let mode = "closed"; // ready | play | paused | failed | passed | won | closed
  let level, collected, rollbacks, elapsed, stepMs;
  let cols, rows, cell, ox, oy, width, height, dpr;
  let path, target, dir, turns, frame, last, acc, swipe;

  function refresh() {
    if (!dialog.open || !path) return;
    const rect = board.getBoundingClientRect();
    width = rect.width;
    height = rect.height;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    // Keep the logical board unchanged during rotation, even mid-turn.
    cell = Math.min((width - 4) / cols, (height - 4) / rows);
    ox = (width - cell * cols) / 2;
    oy = (height - cell * rows) / 2;
    draw();
  }

  function ready() {
    mode = "ready";
    hud.inert = false;
    pause.disabled = true;
    card.hidden = true;
    collected = 0;
    acc = 0;
    turns = [];
    dir = 0;
    stepMs = 215 - 14 * level;
    stage.textContent = `${level + 1}/${STAGES.length} · ${STAGES[level][0]}`;
    commits.textContent = `0/${PER_STAGE}`;
    help.textContent = "Start with arrow keys, WASD, a swipe or a tap.";
    const { width: w, height: h } = board.getBoundingClientRect();
    const pitch = Math.max(w / 26, h / 22, Math.min(w, h) / 15);
    cols = Math.max(10, Math.round(w / pitch));
    rows = Math.max(8, Math.round(h / pitch));
    const y = Math.floor(rows / 2);
    path = [{ x: Math.floor(cols / 4), y }];
    target = { x: Math.floor(cols * 0.65), y };
    refresh();
    board.focus({ preventScroll: true });
  }

  function newRun() {
    elapsed = rollbacks = level = 0;
    ready();
  }

  function showCard(result, label, heading, copy, action) {
    mode = result;
    cancelAnimationFrame(frame);
    card.dataset.result = result;
    kicker.textContent = label;
    title.textContent = heading;
    text.textContent = copy;
    retry.textContent = action;
    const seconds = Math.floor(elapsed / 1000);
    const values = [
      `${level * PER_STAGE + collected}/${TOTAL}`,
      rollbacks,
      `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`,
    ];
    stats.querySelectorAll("dd").forEach((dd, i) => (dd.textContent = values[i]));
    share.hidden = mode === "paused";
    share.textContent = navigator.share ? "Share score" : "Copy score";
    toast.textContent = "";
    hud.inert = true;
    card.hidden = false;
    card.scrollTop = 0;
    retry.focus({ preventScroll: true });
  }

  function pauseGame() {
    if (mode !== "play") return;
    showCard("paused", stage.textContent, "Paused", "Your pipe will continue from here when you resume.", "Resume");
  }

  function resume() {
    mode = "play";
    card.hidden = true;
    hud.inert = false;
    help.textContent = "Steer with arrows, WASD, swipes or taps. Esc exits.";
    pause.disabled = false;
    board.focus({ preventScroll: true });
    last = performance.now();
    frame = requestAnimationFrame(tick);
  }

  retry.addEventListener("click", () => {
    if (mode === "paused") return resume();
    if (mode === "won") return newRun();
    if (mode === "passed") level += 1;
    if (mode === "failed") rollbacks += 1;
    ready();
  });

  share.addEventListener("click", async () => {
    const count = level * PER_STAGE + collected;
    const score = `I delivered ${count}/${TOTAL} commits in Play the pipes with ${rollbacks} rollback${rollbacks === 1 ? "" : "s"}! https://mahhari.com/`;
    try {
      if (navigator.share) {
        await navigator.share({ title: "Play the pipes", text: score });
        return;
      }
      await navigator.clipboard.writeText(score);
      toast.textContent = "Score copied.";
    } catch (error) {
      if (error.name !== "AbortError") toast.textContent = score;
    }
  });

  // Only target cells reachable from the pipe head. A loop can otherwise
  // isolate a free cell on the other side of an impassable stretch of pipe.
  function placeCommit() {
    const id = p => p.y * cols + p.x;
    const seen = new Set(path.map(id));
    const head = path.at(-1);
    const open = [head];
    const preferred = [];
    for (const point of open) {
      for (let d = 0; d < 4; d++) {
        const p = next(point, d);
        if (!inside(p) || seen.has(id(p))) continue;
        seen.add(id(p));
        open.push(p);
        const distance = Math.abs(head.x - p.x) + Math.abs(head.y - p.y);
        if (distance >= 4 && distance <= 12 &&
            p.x >= 2 && p.x < cols - 2 && p.y >= 2 && p.y < rows - 2) {
          preferred.push(p);
        }
      }
    }
    return preferred.length ? pick(preferred) : pick(open.slice(1));
  }

  const inside = p => p.x >= 0 && p.y >= 0 && p.x < cols && p.y < rows;

  function fail(reason) {
    showCard("failed", `Stage ${level + 1} · ${STAGES[level][0]}`, "Pipeline failed",
      `${reason} Roll back to the start of this stage.${level ? " Completed stages are safe." : ""}`,
      "Roll back");
  }

  function step() {
    const point = next(path.at(-1), dir);
    if (!inside(point)) return fail("You hit the wall.");
    if (path.some(p => same(p, point))) return fail("You crossed your pipe.");
    path.push(point);
    if (same(point, target)) {
      collected++;
      commits.textContent = `${collected}/${PER_STAGE}`;
      if (collected === PER_STAGE) {
        target = null;
        const won = level === STAGES.length - 1;
        const [name, milestone, copy] = STAGES[level];
        showCard(won ? "won" : "passed", `Stage ${level + 1} passed · ${name}`,
          milestone, copy, won ? "Play again" : `Start stage ${level + 2}`);
        return;
      }
      target = placeCommit();
      if (!target) return fail("Your pipe is boxed in.");
    }
    // The head is already moving between cells. Turn at the next grid point.
    if (turns.length) dir = turns.shift();
  }

  function steer(direction) {
    if (mode === "ready") {
      dir = direction;
      resume();
    } else if (mode === "play" && turns.length < 2) {
      const previous = turns.at(-1) ?? dir;
      // Buffer rapid corner turns, but never reverse into the last cell.
      if (direction % 2 !== previous % 2) turns.push(direction);
    }
  }

  function tick(now) {
    if (mode !== "play") return;
    const dt = Math.max(0, Math.min(100, now - last));
    last = now;
    elapsed += dt;
    acc += dt;
    if (acc >= stepMs) {
      acc -= stepMs;
      step();
    }
    draw();
    if (mode === "play") frame = requestAnimationFrame(tick);
  }

  // Render the pipe as two rounded strokes on the blueprint grid.
  const px = p => ({ x: ox + (p.x + 0.5) * cell, y: oy + (p.y + 0.5) * cell });
  function draw() {
    if (cell <= 0) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.beginPath();
    for (let i = 1; i < cols; i++) {
      ctx.moveTo(ox + i * cell, oy);
      ctx.lineTo(ox + i * cell, height - oy);
    }
    for (let i = 1; i < rows; i++) {
      ctx.moveTo(ox, oy + i * cell);
      ctx.lineTo(width - ox, oy + i * cell);
    }
    ctx.lineWidth = 1;
    ctx.strokeStyle = "#ffffff23";
    ctx.stroke();
    ctx.strokeStyle = "#ffffffac";
    ctx.strokeRect(ox, oy, cols * cell, rows * cell);

    const pts = path.map(px);
    const head = pts.at(-1);
    if (mode === "ready") {
      const diamond = px(target);
      ctx.save();
      ctx.setLineDash([cell * 0.15, cell * 0.25]);
      ctx.lineWidth = cell * 0.05;
      ctx.strokeStyle = "#ffffffa0";
      ctx.beginPath();
      ctx.moveTo(head.x + cell * 0.55, head.y);
      ctx.lineTo(diamond.x - cell * 0.55, diamond.y);
      ctx.stroke();
      ctx.restore();
    }
    if (mode === "play" || mode === "paused") {
      const f = acc / stepMs;
      pts.push({ x: head.x + DIRS[dir][0] * cell * f, y: head.y + DIRS[dir][1] * cell * f });
    }
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length - 1; i++) {
      const p = pts[i];
      const q = pts[i + 1];
      ctx.arcTo(p.x, p.y, q.x, q.y, Math.min(cell * 0.45, Math.hypot(q.x - p.x, q.y - p.y)));
    }
    const end = pts.at(-1);
    ctx.lineTo(end.x, end.y);
    ctx.lineWidth = cell * 0.46;
    ctx.strokeStyle = "#eef2ff";
    ctx.stroke();
    ctx.lineWidth = cell * 0.34;
    ctx.strokeStyle = "#1532b4";
    ctx.stroke();
    for (const p of [pts[0], end]) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, cell * 0.32, 0, Math.PI * 2);
      ctx.fillStyle = p !== end ? "#1532b4" : mode === "failed" ? "#ff755e" : "#ffd23f";
      ctx.fill();
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = cell * 0.055;
      ctx.stroke();
    }
    if (target) {
      const p = px(target);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = "#ffd23f";
      ctx.fillRect(-cell * 0.27, -cell * 0.27, cell * 0.54, cell * 0.54);
      ctx.restore();
    }
  }

  // Input is scoped to the dialog. Escape and focus restoration use the
  // browser's native modal behavior.
  dialog.addEventListener("keydown", event => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    if (key === "Tab" && mode === "play") return pauseGame();
    if (KEYS.has(key) && card.hidden) {
      event.preventDefault();
      if (!event.repeat) steer(KEYS.get(key));
    } else if (key === "p" || (key === " " && event.target === board)) {
      event.preventDefault();
      if (!event.repeat) mode === "paused" ? resume() : pauseGame();
    }
  });

  const directionOf = (dx, dy) => Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 0 : 2) : (dy > 0 ? 1 : 3);
  board.addEventListener("pointerdown", event => {
    if (!event.isPrimary || event.button !== 0 || !card.hidden) return;
    board.setPointerCapture(event.pointerId);
    swipe = { x: event.clientX, y: event.clientY, moved: false };
  });
  board.addEventListener("pointermove", event => {
    if (!swipe || !event.isPrimary) return;
    const dx = event.clientX - swipe.x;
    const dy = event.clientY - swipe.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 18) return;
    steer(directionOf(dx, dy));
    swipe = { x: event.clientX, y: event.clientY, moved: true };
  });
  board.addEventListener("pointerup", event => {
    if (!swipe || !event.isPrimary) return;
    if (!swipe.moved) {
      const rect = board.getBoundingClientRect();
      const head = px(path.at(-1));
      steer(directionOf(event.clientX - rect.left - head.x, event.clientY - rect.top - head.y));
    }
    swipe = null;
  });
  board.addEventListener("pointercancel", () => { swipe = null; });
  pause.addEventListener("click", pauseGame);
  play.addEventListener("click", () => {
    document.documentElement.dataset.playing = "";
    dialog.showModal();
    newRun();
  });
  dialog.querySelectorAll("[data-exit]").forEach(button => {
    button.addEventListener("click", () => dialog.close());
  });
  dialog.addEventListener("close", () => {
    mode = "closed";
    cancelAnimationFrame(frame);
    swipe = path = null;
    delete document.documentElement.dataset.playing;
    play.focus({ preventScroll: true });
  });
  window.addEventListener("blur", pauseGame);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) pauseGame();
  });
  new ResizeObserver(refresh).observe(board);
}
