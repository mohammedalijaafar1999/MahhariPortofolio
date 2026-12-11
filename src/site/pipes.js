// The hero drawing. On its own it lays pipes around the text, in the manner of
// the old Windows pipes screensaver. Press "Play the pipes" and it becomes a
// game: steer one pipe, collect commits, and pass six stages without crashing.

const DIRS = [
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
  { x: 0, y: -1 },
];

// The same six stages as the Experience section.
const STAGES = ["source", "prototype", "validate", "build", "integrate", "deploy"];
const COMMITS_PER_STAGE = 4;

const COLOR = {
  chalk: "#eef2ff",
  mid: "#b4c1f7",
  dim: "#7f95f0",
  signal: "#ffd23f",
  core: "#1532b4",
  ghost: "#5672ea",
  red: "#ff5d47",
};

const AUTO_STEP_MS = 62;
const AUTO_FILL = 0.3;

const rand = (n) => Math.floor(Math.random() * n);
const pick = (list) => list[rand(list.length)];

export function initPipes(hero) {
  const canvas = hero.querySelector("[data-canvas]");
  const ctx = canvas.getContext("2d");
  const content = hero.querySelector("[data-hero-content]");
  const playButton = hero.querySelector("[data-play]");
  const hud = hero.querySelector("[data-hud]");
  const hudStage = hero.querySelector("[data-hud-stage]");
  const hudCommits = hero.querySelector("[data-hud-commits]");
  const hudHelp = hero.querySelector("[data-hud-help]");
  const toast = hero.querySelector("[data-toast]");
  const endcard = hero.querySelector("[data-endcard]");
  const endKicker = hero.querySelector("[data-end-kicker]");
  const endTitle = hero.querySelector("[data-end-title]");
  const endText = hero.querySelector("[data-end-text]");
  const retryButton = hero.querySelector("[data-retry]");
  const root = document.documentElement;

  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const coarse = matchMedia("(pointer: coarse)").matches;

  let w = 0;
  let h = 0;
  let dpr = 1;
  let cell = 34;
  let cols = 0;
  let rows = 0;
  let ox = 0;
  let oy = 0;
  let grid = new Uint8Array(0);
  let freeTotal = 1;
  let used = 0;

  let mode = "auto"; // auto | ready | play | over
  let pipes = [];
  let live = [];
  let autoState = "run"; // run | hold | fade
  let autoTimer = 0;
  let acc = 0;
  let game = null;

  let visible = true;
  let frame = 0;
  let last = 0;
  let clock = 0;
  let toastTimer = 0;

  // ---------- Grid ----------

  const index = (x, y) => y * cols + x;
  const inside = (x, y) => x >= 0 && y >= 0 && x < cols && y < rows;
  const isFree = (x, y) => inside(x, y) && grid[index(x, y)] === 0;

  function occupy(x, y) {
    grid[index(x, y)] = 2;
    used += 1;
  }

  function measure() {
    const rect = hero.getBoundingClientRect();
    w = rect.width;
    h = rect.height;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(w * dpr));
    canvas.height = Math.max(1, Math.round(h * dpr));
    cell = w < 520 ? 26 : w < 1000 ? 30 : w < 1900 ? 34 : 40;
    cols = Math.max(1, Math.floor(w / cell));
    rows = Math.max(1, Math.floor(h / cell));
    ox = Math.round((w - cols * cell) / 2);
    oy = Math.round((h - rows * cell) / 2);
    hero.style.setProperty("--cell", `${cell}px`);
    hero.style.setProperty("--ox", `${ox}px`);
    hero.style.setProperty("--oy", `${oy}px`);
    grid = new Uint8Array(cols * rows);
  }

  // Mark the cells under a rectangle (in hero coordinates) as closed to pipes.
  function block(left, top, right, bottom) {
    const pad = cell * 0.3;
    const x0 = Math.max(0, Math.floor((left - pad - ox) / cell));
    const x1 = Math.min(cols - 1, Math.floor((right + pad - ox) / cell));
    const y0 = Math.max(0, Math.floor((top - pad - oy) / cell));
    const y1 = Math.min(rows - 1, Math.floor((bottom + pad - oy) / cell));
    for (let y = y0; y <= y1; y += 1) {
      for (let x = x0; x <= x1; x += 1) grid[index(x, y)] = 1;
    }
  }

  function markBlocks() {
    grid.fill(0);
    used = 0;
    const base = hero.getBoundingClientRect();
    const strip = (el) => {
      if (!el) return;
      const r = el.getBoundingClientRect();
      if (r.height) block(0, 0, w, r.height);
    };

    if (mode === "auto") {
      strip(document.querySelector("[data-bar]"));
      hero.querySelectorAll("[data-block]").forEach((el) => {
        const title = el.dataset.block === "title";
        for (const r of el.getClientRects()) {
          if (!r.width || !r.height) continue;
          // Inline boxes are taller than the capitals they hold.
          const trimTop = title ? r.height * 0.12 : 0;
          const trimBottom = title ? r.height * 0.16 : 0;
          block(
            r.left - base.left,
            r.top - base.top + trimTop,
            r.right - base.left,
            r.bottom - base.top - trimBottom,
          );
        }
      });
    } else {
      strip(hud);
    }

    let free = 0;
    for (let i = 0; i < grid.length; i += 1) if (grid[i] === 0) free += 1;
    freeTotal = Math.max(1, free);
  }

  // ---------- Screensaver ----------

  function pipeColor() {
    const roll = Math.random();
    if (roll < 0.14) return COLOR.signal;
    if (roll < 0.5) return COLOR.chalk;
    if (roll < 0.8) return COLOR.mid;
    return COLOR.dim;
  }

  function spawn() {
    for (let tries = 0; tries < 80; tries += 1) {
      const x = rand(cols);
      const y = rand(rows);
      if (!isFree(x, y)) continue;
      const open = [0, 1, 2, 3].filter((d) => isFree(x + DIRS[d].x, y + DIRS[d].y));
      if (!open.length) continue;
      const pipe = {
        pts: [{ x, y }],
        dir: pick(open),
        next: null,
        max: 10 + rand(36),
        color: pipeColor(),
        sinceTurn: 0,
        done: false,
        first: true,
      };
      occupy(x, y);
      plan(pipe);
      pipes.push(pipe);
      return pipe;
    }
    return null;
  }

  // Choose the cell a pipe moves into next, or finish the pipe.
  function plan(pipe) {
    const head = pipe.pts[pipe.pts.length - 1];
    const can = (d) => isFree(head.x + DIRS[d].x, head.y + DIRS[d].y);
    let dir = -1;

    if (pipe.pts.length < pipe.max) {
      if (pipe.first) {
        pipe.first = false;
        dir = pipe.dir;
      } else {
        const turns = [(pipe.dir + 1) % 4, (pipe.dir + 3) % 4].filter(can);
        const wantsTurn = pipe.sinceTurn >= 2 && Math.random() < 0.28;
        if (can(pipe.dir) && !(wantsTurn && turns.length)) dir = pipe.dir;
        else if (turns.length) dir = pick(turns);
      }
    }

    if (dir < 0) {
      pipe.next = null;
      pipe.done = true;
      return;
    }
    pipe.sinceTurn = dir === pipe.dir ? pipe.sinceTurn + 1 : 0;
    pipe.dir = dir;
    pipe.next = { x: head.x + DIRS[dir].x, y: head.y + DIRS[dir].y };
    occupy(pipe.next.x, pipe.next.y);
  }

  function stepAuto() {
    for (const pipe of live) {
      if (pipe.next) {
        pipe.pts.push(pipe.next);
        plan(pipe);
      }
    }
    live = live.filter((pipe) => !pipe.done);

    const wanted = cols * rows > 700 ? 2 : 1;
    while (live.length < wanted) {
      const full = used / freeTotal > AUTO_FILL;
      const pipe = full ? null : spawn();
      if (!pipe) {
        if (!live.length) {
          autoState = "hold";
          autoTimer = 2200;
        }
        break;
      }
      live.push(pipe);
    }
  }

  function resetAuto(prefill) {
    markBlocks();
    pipes = [];
    live = [];
    acc = 0;
    autoState = "run";
    // Start part-drawn so the first frame is never an empty sheet. With
    // reduced motion the drawing is finished at once and then left alone.
    const target = still ? AUTO_FILL : prefill ? 0.14 : 0;
    let guard = 0;
    while (autoState === "run" && used / freeTotal < target && guard < 4000) {
      stepAuto();
      guard += 1;
    }
    if (still) {
      while (live.length && guard < 6000) {
        stepAuto();
        guard += 1;
      }
    }
  }

  // ---------- Game ----------

  function setHud() {
    hudStage.textContent = `${game.stage + 1} of ${STAGES.length} · ${STAGES[game.stage]}`;
    hudCommits.textContent = `${game.commits} of ${COMMITS_PER_STAGE}`;
  }

  function say(text) {
    toast.textContent = text;
    toast.classList.add("is-on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("is-on"), 1700);
  }

  function placeCommit() {
    const head = game.pipe.pts[game.pipe.pts.length - 1];
    let best = null;
    for (let tries = 0; tries < 200; tries += 1) {
      const x = 1 + rand(Math.max(1, cols - 2));
      const y = 1 + rand(Math.max(1, rows - 2));
      if (!isFree(x, y)) continue;
      best = { x, y };
      if (Math.abs(x - head.x) + Math.abs(y - head.y) >= 5) break;
    }
    // On a nearly full sheet, take any cell that is still open.
    for (let i = 0; !best && i < grid.length; i += 1) {
      if (grid[i] === 0) best = { x: i % cols, y: Math.floor(i / cols) };
    }
    game.commit = best;
  }

  function newRun() {
    markBlocks();
    pipes = [];
    live = [];
    acc = 0;
    clock = 0;
    let y = Math.floor(rows / 2);
    while (y < rows - 1 && !isFree(2, y)) y += 1;
    const start = { x: Math.min(2, cols - 1), y };
    const pipe = { pts: [start], next: null, color: COLOR.chalk, player: true };
    occupy(start.x, start.y);
    pipes.push(pipe);
    game = {
      pipe,
      dir: 0,
      queue: [],
      stage: 0,
      commits: 0,
      total: 0,
      commit: null,
      doomed: false,
      crashed: false,
      stepMs: 150,
    };
    placeCommit();
    setHud();
    hudHelp.textContent = coarse
      ? "Swipe to start and to steer."
      : "Press an arrow key to start. Arrow keys or WASD steer, Esc leaves.";
    endcard.hidden = true;
    toast.classList.remove("is-on");
    mode = "ready";
  }

  function startGame() {
    if (mode !== "auto") return;
    mode = "ready";
    canvas.classList.remove("is-fading");
    hero.classList.add("is-playing");
    root.dataset.playing = "";
    content.inert = true;
    hud.hidden = false;
    // Play on exactly one screen, whatever the hero's own height is.
    hero.style.height = "100svh";
    hero.style.minHeight = "0";
    window.scrollTo({ top: 0, behavior: "instant" });
    measure();
    newRun();
    hero.setAttribute("tabindex", "-1");
    hero.focus({ preventScroll: true });
    wake();
  }

  function exitGame(restoreFocus = true) {
    if (mode === "auto") return;
    mode = "auto";
    game = null;
    hero.classList.remove("is-playing");
    delete root.dataset.playing;
    content.inert = false;
    hud.hidden = true;
    endcard.hidden = true;
    toast.classList.remove("is-on");
    hero.style.height = "";
    hero.style.minHeight = "";
    measure();
    resetAuto(true);
    if (restoreFocus) playButton.focus({ preventScroll: true });
    if (still) draw(1);
    wake();
  }

  function finish(won) {
    mode = "over";
    const stage = Math.min(game.stage, STAGES.length - 1);
    const commits = `${game.total} ${game.total === 1 ? "commit" : "commits"}`;
    endcard.dataset.result = won ? "passed" : "failed";
    if (won) {
      endKicker.textContent = "All six stages passed";
      endTitle.textContent = "Shipped";
      endText.textContent = `${commits} delivered without a failed run. The same six stages are my experience, further down the page.`;
    } else {
      endKicker.textContent = "Run failed";
      endTitle.textContent = "Pipeline failed";
      endText.textContent = `Stopped at stage ${stage + 1} of ${STAGES.length}, ${STAGES[stage]}, with ${commits} delivered.`;
    }
    endcard.hidden = false;
    retryButton.focus({ preventScroll: true });
  }

  function passStage() {
    const done = game.pipe;
    const head = done.pts[done.pts.length - 1];
    // The finished stage stays on the sheet as a faint line you can cross.
    done.ghost = true;
    for (const p of done.pts) grid[index(p.x, p.y)] = 0;
    say(`${STAGES[game.stage]} passed`);
    game.stage += 1;
    game.commits = 0;
    if (game.stage >= STAGES.length) {
      game.commit = null;
      hudCommits.textContent = `${COMMITS_PER_STAGE} of ${COMMITS_PER_STAGE}`;
      finish(true);
      return;
    }
    const pipe = { pts: [{ ...head }], next: null, color: COLOR.chalk, player: true };
    grid[index(head.x, head.y)] = 2;
    pipes.push(pipe);
    game.pipe = pipe;
    game.stepMs = 150 - game.stage * 12;
    placeCommit();
    setHud();
  }

  // Decide where the player's pipe goes next. A blocked cell means a crash,
  // shown a moment later when the head has visibly run into it.
  function planPlayer() {
    while (game.queue.length) {
      const dir = game.queue.shift();
      if (dir !== (game.dir + 2) % 4 || game.pipe.pts.length === 1) {
        game.dir = dir;
        break;
      }
    }
    const head = game.pipe.pts[game.pipe.pts.length - 1];
    const next = { x: head.x + DIRS[game.dir].x, y: head.y + DIRS[game.dir].y };
    game.pipe.next = next;
    game.doomed = !isFree(next.x, next.y);
    if (!game.doomed) grid[index(next.x, next.y)] = 2;
  }

  function stepGame() {
    const pipe = game.pipe;
    pipe.pts.push(pipe.next);
    const head = pipe.next;
    pipe.next = null;
    if (game.commit && head.x === game.commit.x && head.y === game.commit.y) {
      game.commits += 1;
      game.total += 1;
      if (game.commits >= COMMITS_PER_STAGE) {
        passStage();
        if (mode !== "play") return;
      } else {
        placeCommit();
        setHud();
      }
    }
    planPlayer();
  }

  function steer(dir) {
    if (mode === "ready") {
      const head = game.pipe.pts[0];
      if (!isFree(head.x + DIRS[dir].x, head.y + DIRS[dir].y)) return;
      game.dir = dir;
      mode = "play";
      hudHelp.textContent = coarse
        ? "Swipe to steer."
        : "Arrow keys or WASD to steer. Esc to leave.";
      planPlayer();
      return;
    }
    if (mode === "play" && game.queue.length < 2) game.queue.push(dir);
  }

  // ---------- Drawing ----------

  const px = (p) => ({ x: ox + (p.x + 0.5) * cell, y: oy + (p.y + 0.5) * cell });

  function trace(pts) {
    const radius = cell * 0.5;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length - 1; i += 1) {
      const a = pts[i - 1];
      const b = pts[i];
      const c = pts[i + 1];
      const straight =
        (Math.abs(a.x - b.x) < 0.01 && Math.abs(b.x - c.x) < 0.01) ||
        (Math.abs(a.y - b.y) < 0.01 && Math.abs(b.y - c.y) < 0.01);
      if (straight) {
        ctx.lineTo(b.x, b.y);
      } else {
        const reach = Math.abs(c.x - b.x) + Math.abs(c.y - b.y);
        ctx.arcTo(b.x, b.y, c.x, c.y, Math.min(radius, reach));
      }
    }
    const end = pts[pts.length - 1];
    ctx.lineTo(end.x, end.y);
  }

  function ball(point, color, radius) {
    ctx.beginPath();
    ctx.arc(point.x, point.y, radius, 0, Math.PI * 2);
    ctx.fillStyle = COLOR.core;
    ctx.fill();
    ctx.lineWidth = Math.max(1.5, cell * 0.055);
    ctx.strokeStyle = color;
    ctx.stroke();
  }

  function drawPipe(pipe, f) {
    const pts = pipe.pts.map(px);
    if (pipe.next) {
      const a = pts[pts.length - 1];
      const b = px(pipe.next);
      pts.push({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f });
    }
    const width = cell * 0.44;
    const line = Math.max(1.5, cell * 0.055);

    if (pipe.ghost) {
      if (pts.length < 2) return;
      trace(pts);
      ctx.lineWidth = line;
      ctx.strokeStyle = COLOR.ghost;
      ctx.stroke();
      return;
    }

    if (pts.length > 1) {
      trace(pts);
      ctx.lineWidth = width;
      ctx.strokeStyle = pipe.color;
      ctx.stroke();
      ctx.lineWidth = width - line * 2;
      ctx.strokeStyle = COLOR.core;
      ctx.stroke();
    }

    ball(pts[0], pipe.color, cell * 0.33);
    if (pipe.player) return;
    if (pipe.done) ball(pts[pts.length - 1], pipe.color, cell * 0.33);
    else if (pts.length > 1) {
      // The moving end of a pipe that is still being laid.
      const end = pts[pts.length - 1];
      ctx.beginPath();
      ctx.arc(end.x, end.y, width * 0.5, 0, Math.PI * 2);
      ctx.fillStyle = pipe.color;
      ctx.fill();
    }
  }

  function drawGame(f) {
    if (game.commit) {
      const c = px(game.commit);
      const size = cell * (0.27 + 0.04 * Math.sin(clock / 180));
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = COLOR.signal;
      ctx.fillRect(-size, -size, size * 2, size * 2);
      ctx.restore();
    }
    const pipe = game.pipe;
    let head = px(pipe.pts[pipe.pts.length - 1]);
    if (pipe.next) {
      const b = px(pipe.next);
      head = { x: head.x + (b.x - head.x) * f, y: head.y + (b.y - head.y) * f };
    }
    const pulse = mode === "ready" ? 0.06 * Math.sin(clock / 160) : 0;
    ctx.beginPath();
    ctx.arc(head.x, head.y, cell * (0.3 + pulse), 0, Math.PI * 2);
    ctx.fillStyle = game.crashed ? COLOR.red : COLOR.signal;
    ctx.fill();
  }

  function draw(f) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const pipe of pipes) if (pipe.ghost) drawPipe(pipe, 1);
    for (const pipe of pipes) if (!pipe.ghost) drawPipe(pipe, pipe.next ? f : 1);
    if (game) drawGame(f);
  }

  // ---------- Loop ----------

  function tick(now) {
    frame = 0;
    const dt = Math.min(100, now - (last || now));
    last = now;
    clock += dt;
    let f = 1;

    if (mode === "auto") {
      if (autoState === "run") {
        acc += dt;
        while (acc >= AUTO_STEP_MS && autoState === "run") {
          acc -= AUTO_STEP_MS;
          stepAuto();
        }
        f = Math.min(1, acc / AUTO_STEP_MS);
      } else {
        autoTimer -= dt;
        if (autoTimer <= 0 && autoState === "hold") {
          autoState = "fade";
          autoTimer = 750;
          canvas.classList.add("is-fading");
        } else if (autoTimer <= 0) {
          resetAuto(false);
          canvas.classList.remove("is-fading");
        }
      }
    } else if (mode === "play") {
      acc += dt;
      if (game.doomed) {
        f = Math.min(0.42, acc / game.stepMs);
        if (f >= 0.42) {
          game.crashed = true;
          game.pipe.next = null;
          finish(false);
          f = 1;
        }
      } else {
        while (acc >= game.stepMs && mode === "play" && !game.doomed) {
          acc -= game.stepMs;
          stepGame();
        }
        f = mode === "play" ? Math.min(1, acc / game.stepMs) : 1;
        if (game.doomed) f = Math.min(0.42, f);
      }
    }

    draw(f);
    if (shouldRun()) frame = requestAnimationFrame(tick);
  }

  const shouldRun = () =>
    visible && !document.hidden && !(still && mode === "auto");

  // Start the loop again after a pause. Clearing `last` makes the first
  // frame count as no time passed.
  function wake() {
    if (frame || !shouldRun()) return;
    last = 0;
    frame = requestAnimationFrame(tick);
  }

  function refresh() {
    if (mode === "auto") {
      measure();
      resetAuto(true);
      draw(1);
    } else {
      measure();
      newRun();
      draw(1);
    }
    wake();
  }

  // ---------- Input ----------

  const KEYS = {
    ArrowRight: 0,
    ArrowDown: 1,
    ArrowLeft: 2,
    ArrowUp: 3,
    d: 0,
    s: 1,
    a: 2,
    w: 3,
  };

  window.addEventListener("keydown", (event) => {
    if (mode === "auto" || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key === "Escape") {
      event.preventDefault();
      exitGame();
      return;
    }
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    if (key in KEYS) {
      event.preventDefault();
      if (mode !== "over") steer(KEYS[key]);
      return;
    }
    const onButton = document.activeElement instanceof HTMLButtonElement;
    if ((key === " " || key === "Enter") && !onButton) {
      event.preventDefault();
      if (mode === "over") newRun();
    }
  });

  let swipe = null;
  hero.addEventListener("pointerdown", (event) => {
    if (mode === "auto" || event.target.closest("button, a")) return;
    swipe = { x: event.clientX, y: event.clientY };
  });
  hero.addEventListener("pointermove", (event) => {
    if (!swipe || mode === "auto") return;
    const dx = event.clientX - swipe.x;
    const dy = event.clientY - swipe.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 22) return;
    if (Math.abs(dx) > Math.abs(dy)) steer(dx > 0 ? 0 : 2);
    else steer(dy > 0 ? 1 : 3);
    swipe = { x: event.clientX, y: event.clientY };
  });
  const endSwipe = () => {
    swipe = null;
  };
  hero.addEventListener("pointerup", endSwipe);
  hero.addEventListener("pointercancel", endSwipe);

  playButton.addEventListener("click", startGame);
  retryButton.addEventListener("click", () => {
    newRun();
    hero.focus({ preventScroll: true });
    wake();
  });
  hero.querySelectorAll("[data-exit]").forEach((button) => {
    button.addEventListener("click", () => exitGame());
  });

  // ---------- Lifecycle ----------

  let sized = false;
  new ResizeObserver(() => {
    const rect = hero.getBoundingClientRect();
    if (sized && Math.abs(rect.width - w) < 1 && Math.abs(rect.height - h) < 1) return;
    sized = true;
    refresh();
  }).observe(hero);

  new IntersectionObserver(
    ([entry]) => {
      visible = entry.isIntersecting;
      if (!visible && mode !== "auto") exitGame(false);
      if (visible) wake();
    },
    { threshold: 0.05 },
  ).observe(hero);

  document.addEventListener("visibilitychange", wake);

  // Read-only view of the game for automated checks, in development only.
  if (import.meta.env.DEV) {
    window.__pipes = () => ({ mode, cols, rows, grid, game });
  }

  return { refresh };
}
