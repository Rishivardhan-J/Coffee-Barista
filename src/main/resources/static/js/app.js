// Coffee Barista UI. Model output is only ever inserted via textContent (never innerHTML).
const $ = (s, r = document) => r.querySelector(s);
const SVG = "http://www.w3.org/2000/svg";
/** Lucide icon from the self-hosted sprite (icons/sprite.svg). */
function icon(name, cls = "") {
  const s = document.createElementNS(SVG, "svg"); s.setAttribute("class", ("icon " + cls).trim()); s.setAttribute("aria-hidden", "true");
  const u = document.createElementNS(SVG, "use"); u.setAttribute("href", `icons/sprite.svg#i-${name}`); s.append(u); return s;
}
const MOODS = [["SLEEPY", "bed", "Sleepy"], ["HAPPY", "smile", "Happy"], ["STRESSED", "annoyed", "Stressed"], ["BORED", "meh", "Bored"],
  ["ENERGETIC", "zap", "Energetic"], ["FOCUSED", "brain", "Focus"], ["SAD", "cloud-rain", "Blue"], ["ROMANTIC", "heart", "Romantic"]];
const GROUPS = {
  temperature: ["temps", [["HOT", "Hot", "flame"], ["ICED", "Iced", "snowflake"], ["ANY", "Either", "sparkles"]], "ANY"],
  strength: ["strengths", [["MILD", "Mild"], ["BALANCED", "Balanced"], ["STRONG", "Strong"], ["ANY", "You pick"]], "ANY"],
  milk: ["milks", [["DAIRY", "Dairy", "milk"], ["OAT", "Oat", "wheat"], ["NONE", "Black"], ["ANY", "You pick"]], "ANY"],
  sweetness: ["sweets", [["NONE", "None"], ["LIGHT", "Light"], ["SWEET", "Sweet"], ["ANY", "You pick"]], "ANY"],
};
const STATUS = ["Grinding fresh beans…", "Dodging Silk Board traffic…", "Frothing milk like it's Koramangala on a Friday…",
  "Asking the filter kaapi uncle for permission…", "Debugging the espresso machine…", "Adding a pinch of Bengaluru madness…"];
const store = {
  get(k, d) { try { const v = localStorage.getItem("cb." + k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem("cb." + k, JSON.stringify(v)); } catch { /* storage unavailable */ } },
};

function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "class") n.className = v; else if (k === "text") n.textContent = v; else if (k.startsWith("on")) n.addEventListener(k.slice(2), v); else n.setAttribute(k, v);
  }
  kids.flat().forEach((c) => c != null && n.append(c));
  return n;
}

/* ---------------- Form construction ---------------- */
function radio(name, value, labelNode, cls, checked) {
  const i = el("input", { type: "radio", name, value }); i.checked = checked;
  return el("label", { class: cls }, i, el("span", {}, ...labelNode));
}
$("#moods").append(...MOODS.map(([v, ic, t], i) => radio("mood", v, [icon(ic, "mood-icon"), t], "mood", i === 0)));
for (const [name, [id, opts, def]] of Object.entries(GROUPS)) {
  $("#" + id).append(...opts.map(([v, t, ic]) => radio(name, v, [ic ? icon(ic) : null, t], "seg", v === def)));
}
const val = (name) => document.querySelector(`input[name="${name}"]:checked`)?.value;
const note = $("#note"), counter = $("#counter");
note.addEventListener("input", () => { counter.textContent = `${note.value.length} / 160`; counter.classList.toggle("warn", note.value.length > 150); });

/* ---------------- Theming (two 3D themes) ---------------- */
const root = document.documentElement;
const THEMES = ["latte3d", "night3d"];
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
let scene = null, sceneLoading = null;

/** Slide a pill indicator under the active option of a segmented control / tab list. */
function movePill(group) {
  const pill = group.querySelector(".pill"), act = group.querySelector('[aria-pressed="true"], [aria-selected="true"]');
  if (!pill || !act || !act.offsetWidth) return;
  pill.style.width = act.offsetWidth + "px"; pill.style.height = act.offsetHeight + "px";
  pill.style.transform = `translate(${act.offsetLeft}px, ${act.offsetTop}px)`;
  requestAnimationFrame(() => pill.classList.add("ready")); // no animation on first placement
}
const pillGroups = () => document.querySelectorAll(".theme-switch, .tabs");
const refreshPills = () => pillGroups().forEach(movePill);
const ro = new ResizeObserver(refreshPills); pillGroups().forEach((g) => ro.observe(g));
document.fonts?.ready.then(refreshPills);

function syncThemeUI() {
  const t = root.dataset.theme;
  document.querySelectorAll("[data-theme-btn]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.themeBtn === t)));
  movePill($(".theme-switch"));
}
async function ensureScene(t) {
  if (scene) { scene.setVariant(t); return; }
  if (!sceneLoading) {
    sceneLoading = import("./scene3d.js").then((m) => { scene = m.createScene($("#scene"), root.dataset.theme); if (location.search.includes("debug")) window.__scene = scene; })
      .catch(() => { toast("3D unavailable here, showing a simple backdrop."); })
      .finally(() => { sceneLoading = null; });
  }
  await sceneLoading;
}
function applyTheme(t) {
  if (!THEMES.includes(t)) t = THEMES[0];
  root.dataset.theme = t; store.set("theme", t); syncThemeUI(); ensureScene(t);
}
document.querySelectorAll("[data-theme-btn]").forEach((b) => b.addEventListener("click", () => applyTheme(b.dataset.themeBtn)));
applyTheme(root.dataset.theme);

/* ---------------- Toast ---------------- */
let toastT;
function toast(msg, ok = false) { const t = $("#toast"); t.replaceChildren(...(ok ? [icon("check")] : []), msg); t.classList.add("show"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("show"), 2400); }

/* ---------------- Brewing ---------------- */
let swapId = 0;
/** Replace the output area with a short exit/enter transition. Resolves true if this swap is still current. */
function swap(node) {
  const id = ++swapId, old = out.firstElementChild;
  const go = () => { if (id !== swapId) return false; out.replaceChildren(node); node.classList.add("enter"); return true; };
  if (old && !reduceMotion) { old.classList.add("leaving"); return new Promise((res) => setTimeout(() => res(go()), 130)); }
  return Promise.resolve(go());
}
const out = $("#output"), brewBtn = $("#brew"), surpriseBtn = $("#surprise");
let busy = false, current = null, statusTimer;

function order() {
  return { mood: val("mood"), temperature: val("temperature"), strength: val("strength"), milk: val("milk"), sweetness: val("sweetness"), note: note.value.trim() };
}
function setBusy(b) {
  busy = b; brewBtn.disabled = surpriseBtn.disabled = b; brewBtn.setAttribute("aria-busy", String(b));
  brewBtn.replaceChildren(icon("coffee"), el("span", { text: b ? "Brewing…" : "Brew my coffee" })); scene?.setBrewing(b);
}
function showLoading() {
  let i = 0; const line = el("div", { class: "status-line", text: STATUS[0] });
  const card = el("div", { class: "card loading", role: "status" }, el("div", { class: "mug", "aria-hidden": "true" }, el("i")), line,
    ...[85, 70, 55].map((w) => el("div", { class: "skeleton", style: `width:${w}%`, "aria-hidden": "true" })));
  swap(card).then((ok) => ok && card.scrollIntoView({ behavior: "smooth", block: "center" }));
  clearInterval(statusTimer); statusTimer = setInterval(() => { line.textContent = STATUS[++i % STATUS.length]; }, 2200);
}

/* ---- Cinematic brewing stage: 3D show in the background scene + a glass HUD ---- */
const PHASES = [["bean", "Grind"], ["coffee", "Pour"], ["sparkles", "Finish"], ["check", "Serve"]];
function phaseLine(i) {
  const latte = root.dataset.theme === "latte3d";
  return ["Grinding fresh beans…", "Pulling a perfect pour…", latte ? "Steaming milk, drawing latte art…" : "Letting the crema settle…", "Serving your cup…"][i];
}
function openStage(o, surprise, onCancel) {
  root.classList.add("stage");
  const line = el("div", { class: "hud-line", text: surprise ? "Spinning the mood wheel…" : phaseLine(0) });
  const bar = el("i");
  const steps = PHASES.map(([ic, t]) => el("li", {}, icon(ic), el("span", { text: t })));
  const skip = el("div", { class: "hud-skip", text: "Tap anywhere to serve now" });
  const cancel = el("button", { class: "btn hud-cancel", type: "button", onclick: () => onCancel() }, icon("refresh-cw"), "Cancel");
  const hud = el("div", { class: "brew-hud", role: "status", "aria-live": "polite" },
    el("ol", { class: "hud-steps" }, steps), line, el("div", { class: "hud-bar", "aria-hidden": "true" }, bar), skip, cancel);
  document.body.append(hud); requestAnimationFrame(() => hud.classList.add("show")); cancel.focus({ preventScroll: true });
  let ready = false, jokes = null, i = 0, rouletteT;
  if (surprise) { // decelerating mood roulette that lands on the randomly chosen mood
    const names = MOODS.map((m) => m[2]), land = MOODS.find((m) => m[0] === o.mood)?.[2] || names[0];
    let n = 0, delay = 60; const total = 16;
    const tick = () => { n++; line.textContent = n >= total ? `Tonight's mood: ${land}` : names[n % names.length]; line.classList.toggle("land", n >= total);
      if (n < total) { delay *= 1.17; rouletteT = setTimeout(tick, delay); } };
    rouletteT = setTimeout(tick, delay);
  }
  const onKey = (e) => { if (e.key === "Escape") onCancel(); };
  const onTap = (e) => { if (ready && !e.target.closest(".hud-cancel")) scene?.skipBrew(); };
  addEventListener("keydown", onKey); addEventListener("pointerdown", onTap);
  return {
    step(k) {
      if (k < 0) { steps.forEach((s) => s.classList.remove("on")); line.textContent = "Oops, that one spilled…"; clearInterval(jokes); return; }
      steps.forEach((s, j) => { s.classList.toggle("done", j < k); s.classList.toggle("on", j === k); });
      bar.style.width = `${((k + 1) / PHASES.length) * 100}%`;
      if (!(surprise && k === 0)) line.textContent = phaseLine(k);
      clearInterval(jokes);
      if (k === 2) jokes = setInterval(() => { line.textContent = STATUS[++i % STATUS.length]; }, 2400);
    },
    ready() { ready = true; hud.classList.add("ready"); },
    close() {
      clearInterval(jokes); clearTimeout(rouletteT); removeEventListener("keydown", onKey); removeEventListener("pointerdown", onTap);
      hud.classList.remove("show"); setTimeout(() => hud.remove(), 400); root.classList.remove("stage");
    },
  };
}

async function brew(o = order(), { surprise = false } = {}) {
  if (busy) return;
  const ctl = new AbortController();
  let stage = null, cancelled = false;
  if (scene && !reduceMotion && scene.brewState === "idle") {
    const cancel = () => { cancelled = true; ctl.abort(); scene.cancelBrew(); stage?.close(); toast("Order cancelled"); brewBtn.focus({ preventScroll: true }); };
    stage = openStage(o, surprise, cancel);
    if (!scene.startBrew({ surprise, onPhase: (k) => stage?.step(k) })) { stage.close(); stage = null; }
    else stage.step(0);
  }
  setBusy(true); if (!stage) showLoading();
  const to = setTimeout(() => ctl.abort(), 45000);
  try {
    const res = await fetch("/api/brew", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(o), signal: ctl.signal });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message || "The barista is having a moment. Please try again.");
    current = { id: Date.now(), order: o, rec: data };
    if (stage) { stage.ready(); await scene.finishBrew(true); if (cancelled) return; stage.close(); }
    remember(current); renderRecipe(current);
  } catch (e) {
    if (cancelled) return;
    if (stage) { await scene.finishBrew(false); if (cancelled) return; stage.close(); }
    renderError(e.name === "AbortError" ? "The barista took too long. Please try again." : (e instanceof TypeError ? "Can't reach the server. Is it running?" : e.message), o);
  } finally { clearTimeout(to); clearInterval(statusTimer); setBusy(false); }
}

/* ---------------- Rendering ---------------- */
function renderError(msg, o) {
  swap(el("div", { class: "card error", role: "alert" }, el("h2", {}, icon("triangle-alert"), "Barista on a chai break"), el("p", { text: msg }),
    el("button", { class: "btn", type: "button", onclick: () => brew(o) }, icon("refresh-cw"), "Try again")));
}
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : "");
function recipeText(r) {
  return [`${r.name}`, r.tagline, "", "Ingredients:", ...(r.ingredients || []).map((i) => `- ${i.amount} ${i.item}`), "", "Steps:",
    ...(r.steps || []).map((s, i) => `${i + 1}. ${s}`), "", `Pro tip: ${r.proTip}`].join("\n");
}
function renderRecipe(entry) {
  const r = entry.rec, lvl = Math.max(1, Math.min(5, Number(r.caffeineLevel) || 3));
  const iced = /ice|cold/i.test(r.temperature || "");
  const fav = el("button", { class: "btn", type: "button", "aria-pressed": "false" });
  const syncFav = () => { const on = isFav(entry.id); fav.className = "btn" + (on ? " saved" : ""); fav.replaceChildren(icon("heart", on ? "filled" : ""), on ? "Saved" : "Save"); fav.setAttribute("aria-pressed", String(on)); };
  fav.onclick = () => { toggleFav(entry); syncFav(); };
  syncFav();
  const card = el("article", { class: "card recipe", tabindex: "-1" },
    el("h2", { text: r.name }), el("p", { class: "tagline", text: r.tagline }),
    el("div", { class: "chips" },
      el("span", { class: "chip" }, icon(iced ? "snowflake" : "flame"), iced ? "Iced" : "Hot"),
      el("span", { class: "chip", title: `Caffeine ${lvl}/5` }, icon("coffee"), "Caffeine ", el("span", { class: "beans", role: "img", "aria-label": `${lvl} out of 5` }, ...[1, 2, 3, 4, 5].map((n) => icon("bean", n <= lvl ? "on" : "off")))),
      el("span", { class: "chip" }, icon("timer"), `${r.prepMinutes || "?"} min`), el("span", { class: "chip" }, icon("gauge"), cap(r.difficulty))),
    el("h3", { text: "Ingredients" }),
    el("ul", { class: "ingredients" }, (r.ingredients || []).map((i) => el("li", {}, el("label", {}, el("input", { type: "checkbox" }), el("span", { class: "nm", text: i.item }), el("span", { class: "amt", text: i.amount }))))),
    el("h3", { text: "Why it fits your mood" }), el("div", { class: "callout", text: r.whyItMatches }),
    el("h3", { text: "Method" }), el("ol", { class: "steps" }, (r.steps || []).map((s) => el("li", {}, el("span", { text: s })))),
    el("h3", { text: "Pro tip" }), el("div", { class: "callout tip" }, icon("lightbulb"), el("span", { text: r.proTip })),
    el("div", { class: "quip", text: "“" + r.baristaQuip + "”" }),
    el("div", { class: "recipe-actions" }, fav,
      el("button", { class: "btn", type: "button", onclick: () => copy(recipeText(r)) }, icon("copy"), "Copy"),
      el("button", { class: "btn", type: "button", onclick: () => share(r) }, icon("share-2"), "Share"),
      el("button", { class: "btn", type: "button", onclick: () => brew(entry.order) }, icon("refresh-cw"), "Brew another")));
  swap(card).then((ok) => { if (ok) { card.scrollIntoView({ behavior: "smooth", block: "start" }); card.focus({ preventScroll: true }); } });
  renderHistory();
}
async function copy(text) { try { await navigator.clipboard.writeText(text); toast("Recipe copied", true); } catch { toast("Couldn't copy, select the text manually."); } }
async function share(r) {
  const text = recipeText(r);
  if (navigator.share) { try { await navigator.share({ title: r.name, text }); return; } catch (e) { if (e.name === "AbortError") return; } }
  copy(text);
}

/* ---------------- History & favourites ---------------- */
let tab = "recent";
const recents = () => store.get("recent", []), favs = () => store.get("favs", []);
const isFav = (id) => favs().some((f) => f.id === id);
function remember(e) { store.set("recent", [e, ...recents().filter((x) => x.id !== e.id)].slice(0, 6)); }
function toggleFav(e) { store.set("favs", isFav(e.id) ? favs().filter((f) => f.id !== e.id) : [e, ...favs()].slice(0, 30)); renderHistory(); }
function renderHistory(animate = false) {
  const list = tab === "recent" ? recents() : favs(), box = $("#history");
  box.hidden = !recents().length && !favs().length;
  document.querySelectorAll("[data-tab]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === tab)));
  if (!box.hidden) movePill($(".tabs"));
  const ul = $("#hist-list");
  if (animate && !reduceMotion) { ul.classList.remove("swap"); void ul.offsetWidth; ul.classList.add("swap"); }
  ul.replaceChildren(...(list.length ? list.map((e) => el("li", {}, el("button", { type: "button", onclick: () => { current = e; renderRecipe(e); } },
    el("span", { text: e.rec.name }), el("small", { text: cap((e.order.mood || "").toLowerCase()) })))) : [el("li", { class: "empty", text: tab === "recent" ? "No brews yet." : "Tap Save on a recipe to keep it here." })]));
}
document.querySelectorAll("[data-tab]").forEach((b) => b.addEventListener("click", () => { tab = b.dataset.tab; renderHistory(true); }));
renderHistory();

/* ---------------- Events ---------------- */
$("#order").addEventListener("submit", (e) => { e.preventDefault(); brew(); });
$("#surprise").addEventListener("click", () => {
  const r = MOODS[Math.floor(Math.random() * MOODS.length)][0];
  document.querySelector(`input[name="mood"][value="${r}"]`).checked = true; brew(order(), { surprise: true });
});
addEventListener("keydown", (e) => { if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); brew(); } });
