import { initPipes } from "./pipes.js";

const root = document.documentElement;
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;

initPipes(document.querySelector("[data-hero]"));

const launch = document.querySelector("[data-play]");
const replay = document.querySelector("[data-play-again]");
replay.addEventListener("click", () => {
  launch.click();
  document.querySelector(".pipes").addEventListener("close", () => {
    replay.focus({ preventScroll: true });
  }, { once: true });
});

const menu = document.querySelector(".menu");
const nav = document.querySelector(".bar__nav");
function setMenu(open) {
  menu.setAttribute("aria-expanded", String(open));
  nav.classList.toggle("is-open", open);
}
menu.addEventListener("click", () => setMenu(!nav.classList.contains("is-open")));
document.addEventListener("click", e => {
  if (!menu.contains(e.target)) setMenu(false);
});
document.addEventListener("focusin", e => {
  if (!e.target.closest("[data-bar]")) setMenu(false);
});
document.addEventListener("keydown", e => {
  if (e.key === "Escape" && nav.classList.contains("is-open")) {
    setMenu(false);
    menu.focus();
  }
});

// Case studies and project image viewer use native modal focus and Escape.
for (const button of document.querySelectorAll("[data-open]")) {
  button.addEventListener("click", () => {
    const panel = document.getElementById(button.dataset.open);
    panel.showModal();
    panel.scrollTop = 0;
  });
}

const viewer = document.querySelector(".viewer");
for (const frame of document.querySelectorAll(".fig__frame")) {
  const title = frame.closest(".job").querySelector("h3").textContent;
  frame.setAttribute("aria-label", "Enlarge preview of " + title);
  frame.addEventListener("click", () => {
    viewer.querySelector("h3").textContent = title;
    const media = frame.firstElementChild.cloneNode(true);
    media.loading = "eager";
    viewer.querySelector(".viewer__media").replaceChildren(media);
    viewer.showModal();
  });
}
for (const button of document.querySelectorAll("[data-close]")) {
  const panel = button.closest("dialog");
  button.addEventListener("click", () => panel.close());
  panel.addEventListener("click", e => {
    if (e.target !== panel) return;
    const r = panel.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
      panel.close();
  });
}

// Each diagram controls only the details associated with its own steps.
for (const group of document.querySelectorAll(".stack__rail, .flow")) {
  const nodes = group.querySelectorAll("button");
  for (const button of nodes) {
    button.addEventListener("click", () => {
      for (const node of nodes) {
        node.setAttribute("aria-pressed", String(node === button));
        document.getElementById(node.getAttribute("aria-controls")).hidden = node !== button;
      }
    });
  }
}

const copy = document.querySelector("[data-copy]");
let reset;
copy.addEventListener("click", async () => {
  const mail = document.querySelector(".mail a");
  try {
    await navigator.clipboard.writeText(mail.textContent);
    copy.textContent = "Copied!";
  } catch {
    const range = document.createRange();
    range.selectNodeContents(mail);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    copy.textContent = "Email selected";
  }
  clearTimeout(reset);
  reset = setTimeout(() => { copy.textContent = "Copy email"; }, 2500);
});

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
  const probe = bar ? bar.offsetHeight + 2 : 0;
  let current = "";
  for (const zone of zones) {
    const rect = zone.getBoundingClientRect();
    if (rect.top <= probe && rect.bottom > probe) root.dataset.zone = zone.dataset.zone;
    if (zone.id && rect.top <= window.innerHeight * 0.4) current = zone.id;
  }
  if (window.scrollY + window.innerHeight >= root.scrollHeight - 2) current = "contact";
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
