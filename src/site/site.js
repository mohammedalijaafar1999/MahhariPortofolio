import { initPipes } from "./pipes.js";

const root = document.documentElement;
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;

// ---------- Hero drawing ----------

const hero = document.querySelector("[data-hero]");
if (hero) {
  const pipes = initPipes(hero);
  // The pipes route around the text, so redraw once the real fonts are in.
  document.fonts?.ready.then(() => pipes.refresh());
}

// ---------- Top bar, section marker and the experience pipeline ----------

const bar = document.querySelector("[data-bar]");
const zones = [...document.querySelectorAll("[data-zone]")];
const links = [...document.querySelectorAll(".bar__nav a")];
const pipeline = document.querySelector("[data-pipeline]");
const stages = pipeline ? [...pipeline.querySelectorAll("[data-stage]")] : [];

let built = 0;
if (pipeline && !still) {
  // The page ships fully built. With motion allowed, it builds on scroll.
  stages.forEach((stage) => stage.classList.remove("is-built"));
  pipeline.style.setProperty("--progress", "0");
}

function update() {
  const probe = bar ? bar.offsetHeight / 2 : 0;
  let current = "";
  for (const zone of zones) {
    const rect = zone.getBoundingClientRect();
    if (rect.top <= probe && rect.bottom > probe) root.dataset.zone = zone.dataset.zone;
    if (zone.id && rect.top <= window.innerHeight * 0.4) current = zone.id;
  }
  for (const link of links) {
    if (link.getAttribute("href") === `#${current}`) link.setAttribute("aria-current", "true");
    else link.removeAttribute("aria-current");
  }

  if (pipeline && !still) {
    const rect = pipeline.getBoundingClientRect();
    const line = window.innerHeight * 0.66;
    const progress = Math.min(1, Math.max(0, (line - rect.top) / rect.height));
    // What has been built stays built when you scroll back up.
    if (progress > built) {
      built = progress;
      pipeline.style.setProperty("--progress", built.toFixed(4));
    }
    for (const stage of stages) {
      const reached = stage.offsetTop + 15 <= built * rect.height;
      if (reached) stage.classList.add("is-built");
    }
  }
}

let queued = false;
function onScroll() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    update();
  });
}

window.addEventListener("scroll", onScroll, { passive: true });
window.addEventListener("resize", onScroll);
update();
