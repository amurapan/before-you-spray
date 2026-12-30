// The day view: one hour drives the sky, the bees, the sun and the strip under it.
import { beesInTheAir, createScene, skyCss } from "./lib/scene.js";

const toHour = (hhmm) => Number(hhmm.slice(0, 2)) + Number(hhmm.slice(3, 5)) / 60;
const clock = (h) => { const m = Math.round(h * 60) % 1440; return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; };
const pct = (h) => `${((h / 24) * 100).toFixed(3)}%`;

export function skyStrip() {
  return `linear-gradient(90deg, ${Array.from({ length: 49 }, (_, i) => `${skyCss(Math.min(23.99, i / 2))} ${pct(i / 2)}`).join(", ")})`;
}

export class DayView {
  constructor() {
    const q = (s) => document.querySelector(s);
    this.hero = q("#field-scene");
    if (!this.hero) return;
    this.still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.range = q("#day-range");
    this.line = q("#sky-line");
    this.time = q("#day-time");
    this.sprayBtn = q("#btn-spray");
    this.hour = this.target = 14;
    this.sprayStart = null;
    this.views = [
      { canvas: this.hero, scene: createScene(this.hero, { bees: 110 }), hero: true },
      { canvas: q("#day-scene"), scene: createScene(q("#day-scene"), { bees: 46, horizon: 0.62, sunX: [0.55, 1.14] }) },
    ];
    for (const v of this.views) {
      new ResizeObserver(() => { v.scene.resize(v.canvas.clientWidth, v.canvas.clientHeight); this.draw(performance.now()); }).observe(v.canvas);
      new IntersectionObserver(([e]) => { v.on = e.isIntersecting; this.wake(); }).observe(v.canvas);
    }
    document.documentElement.style.setProperty("--day", skyStrip());
    this.range.addEventListener("input", () => this.goTo(Number(this.range.value) / 60, true));
    this.sprayBtn.addEventListener("click", () => this.spray());
    // The sun itself can be dragged.
    const drag = (e) => this.goTo(Math.min(23.9, Math.max(0, this.views[0].scene.hourAt(e.clientX - this.hero.getBoundingClientRect().left))), true);
    this.hero.addEventListener("pointerdown", (e) => {
      const b = this.hero.getBoundingClientRect(), s = this.views[0].scene.sunPos(this.hour);
      if (!s.up || Math.hypot(e.clientX - b.left - s.x, e.clientY - b.top - s.y) > Math.max(56, b.height * 0.09)) return;
      this.hero.setPointerCapture(e.pointerId); this.dragging = true;
    });
    this.hero.addEventListener("pointermove", (e) => {
      if (this.dragging) return drag(e);
      const b = this.hero.getBoundingClientRect(), s = this.views[0].scene.sunPos(this.hour);
      this.hero.style.cursor = s.up && Math.hypot(e.clientX - b.left - s.x, e.clientY - b.top - s.y) < Math.max(56, b.height * 0.09) ? "grab" : "";
    });
    for (const n of ["pointerup", "pointercancel"]) this.hero.addEventListener(n, () => { this.dragging = false; });
    document.addEventListener("visibilitychange", () => this.wake());
    this.words();
  }

  goTo(hour, now = false) {
    if (!this.hero) return;
    this.target = Math.min(23.99, Math.max(0, hour));
    if (now || this.still) this.hour = this.target;
    this.sprayStart = null;
    this.words(); this.wake();
  }

  spray() {
    this.sprayStart = performance.now();
    const busy = beesInTheAir(this.target) > 0.12;
    this.line.textContent = busy ? "Every bee in its way was working. That is why you ask first." : "Hardly a bee in the air. You still ask: the hives have owners, and each owner has a rule.";
    if (this.still) this.draw(performance.now());
    this.wake();
  }

  words() {
    const h = this.target, a = beesInTheAir(h);
    this.range.value = String(Math.round(h * 60));
    this.range.setAttribute("aria-valuetext", clock(h));
    this.time.textContent = clock(h);
    this.time.style.left = pct(h);
    this.line.textContent = a > 0.6 ? "The air is full of bees. Drag the sun and watch them go home." : a > 0.05 ? (h < 12 ? "The first bees are out." : "They are on their way home.") : h < 12 ? "Before sunrise the air is quiet." : "After dark the air is quiet.";
  }

  wake() {
    if (this.running || !this.hero) return;
    this.running = true;
    requestAnimationFrame((n) => this.tick(n));
  }

  tick(n) {
    const gap = this.target - this.hour;
    if (Math.abs(gap) > 0.004) this.hour += gap * 0.045; else this.hour = this.target;
    this.draw(n);
    const busy = this.views.some((v) => v.on) && !document.hidden && (!this.still || gap);
    if (busy) requestAnimationFrame((m) => this.tick(m)); else this.running = false;
  }

  draw(n) {
    let spray = this.sprayStart === null ? null : (n - this.sprayStart) / 5200;
    if (this.still && spray !== null) spray = 0.6;
    if (spray > 1) spray = 1; // the bees do not come back by themselves
    for (const v of this.views) if (v.on !== false) v.scene.render({ hour: this.hour, t: this.still ? 3 : n / 1000, spray: v.hero ? spray : null });
  }

  /** Put the answer into the sky, and everyone's hours under it. */
  show(app) {
    if (!this.hero) return;
    const r = app.lastResult, body = document.querySelector("#ribbon-body");
    if (!r || !body) return;
    const el = (tag, cls, text) => { const x = document.createElement(tag); if (cls) x.className = cls; if (text !== undefined) x.textContent = text; return x; };
    const lane = (name, parts, color) => {
      const row = el("div", "lane"), track = el("div", "lane-track");
      if (color) row.style.setProperty("--lane", color);
      for (const p of parts) {
        const short = p.to - p.from < 4.5, b = el("span", `lane-bar ${p.kind || ""}`, short ? "" : p.text);
        b.style.left = pct(p.from); b.style.width = pct(p.to - p.from);
        track.append(b);
        if (!short || !p.text) continue;
        const label = el("span", "lane-label", p.text);
        if (p.to > 18) label.style.right = pct(24 - p.from); else label.style.left = pct(p.to);
        track.append(label);
      }
      row.append(el("span", "lane-name", name), track);
      return row;
    };
    const span = (w) => ({ from: toHour(w.startLocal), to: w.endLocal === "00:00" || w.endLocal === "24:00" ? 24 : toHour(w.endLocal) });
    const rows = app.config.partners.map((p) => {
      const st = app.partnerState[p.id], a = st.answer, whole = { from: 0, to: 24 };
      if (st.decision === "awaiting") return lane(p.shortName, [{ ...whole, kind: "is-open", text: "not asked yet" }], p.color);
      if (!a || a.status === "unknown") return lane(p.shortName, [{ ...whole, kind: "is-open", text: "no answer, so not a yes" }], p.color);
      if (a.status === "not_affected") return lane(p.shortName, [{ ...whole, kind: "is-free", text: "field is outside the notice zone" }], p.color);
      if (a.status === "no_window") return lane(p.shortName, [{ ...whole, kind: "is-none", text: "no time on this day" }], p.color);
      return lane(p.shortName, a.windows.map((w) => ({ ...(w.durationMin >= 1435 ? whole : span(w)), text: w.durationMin >= 1435 ? "any hour" : `${w.startLocal}–${w.endLocal}` })), p.color);
    });
    const you = r.limits;
    rows.push(lane("You", [{ from: you.notBefore ? toHour(you.notBefore) : 0, to: you.finishBy ? toHour(you.finishBy) : 24, text: you.finishBy ? `done by ${you.finishBy}` : you.notBefore ? `from ${you.notBefore}` : "any hour" }]));
    const calm = [];
    r.timeline.forEach((s, i) => { if (s.weatherOk) { const h = toHour(s.localHour), last = calm.at(-1); if (last && last.to === h) last.to = h + 1; else calm.push({ from: h, to: h + 1 }); } });
    const longest = calm.reduce((a, c) => (!a || c.to - c.from > a.to - a.from ? c : a), null);
    rows.push(lane("Wind", r.weatherOk ? calm.map((c) => ({ ...c, text: c === longest ? `under ${app.plan.thresholds.maxWindKmh} km/h` : "" })) : [{ from: 0, to: 24, kind: "is-open", text: "no forecast yet" }]));
    const marks = el("div", "lane-marks");
    const wish = el("span", "wish", `wish ${r.desiredStartLocal}`); wish.style.left = pct(toHour(r.desiredStartLocal)); marks.append(wish);
    for (const w of r.commonWindows) { const s = span(w), m = el("span", "fit"); m.style.left = pct(s.from); m.style.width = pct(s.to - s.from); marks.append(m); }
    body.replaceChildren(...rows, marks);
    const key = `${r.overallStatus}|${r.nearestWindow?.startLocal}|${r.desiredStartLocal}|${r.date}`;
    if (key !== this.lastKey) {
      this.lastKey = key;
      const w = r.nearestWindow && span(r.nearestWindow);
      if (r.overallStatus === "reschedule") this.goTo((w.from + Math.min(w.to, w.from + 1.7)) / 2);
      else this.goTo(toHour(r.desiredStartLocal));
    }
  }
}
