import "@fontsource/roboto-slab/500.css";
import "@fontsource/open-sans/400.css";
import "@fontsource/open-sans/600.css";
import "@fontsource/jetbrains-mono/400.css";

// Star positions inside the constellation box, in %. Keep in sync with the
// --x / --y values in style.css.
const NODES = {
    about: [16, 22],
    stack: [58, 14],
    work: [64, 60],
    contact: [14, 66],
    home: [90, 86],
};
const EDGES = [
    ["about", "stack"],
    ["stack", "work"],
    ["work", "contact"],
    ["contact", "about"],
    ["work", "home"],
];
const STAR_NAMES = {
    about: "Alpheratz",
    stack: "Scheat",
    work: "Markab",
    contact: "Algenib",
    home: "Enif",
};

const TRAVEL_MS = 1200; // --travel in style.css
const LEAVE_MS = 380;
const ZOOM = 1.5; // largest --zoom in style.css, for crisp lines

const sky = document.getElementById("sky");
const starsCanvas = document.getElementById("stars");
const linesCanvas = document.getElementById("lines");
const zone = document.getElementById("zone");
const status = document.getElementById("status");
const panels = [...document.querySelectorAll("[data-panel]")];
const starLinks = [...document.querySelectorAll(".star")];

const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const accent =
    getComputedStyle(document.documentElement)
        .getPropertyValue("--ac")
        .trim() || "#5eead4";

let active = "home";
let swapTimer = 0;

/* ---------- Navigation ---------- */

function idFromHash() {
    const id = window.location.hash.slice(1);
    return id in NODES ? id : "home";
}

function showPanel(id) {
    panels.forEach((panel) => {
        panel.hidden = panel.dataset.panel !== id;
    });
    zone.classList.remove("is-leaving");
}

function go(id, instant = false) {
    if (id === active && !instant) return;
    active = id;
    const far = id !== "home";

    // Camera: the constellation zooms until the chosen star sits in focus.
    sky.style.setProperty("--sx", NODES[id][0]);
    sky.style.setProperty("--sy", NODES[id][1]);
    sky.style.setProperty("--go", far ? 1 : 0);
    sky.classList.toggle("is-far", far);

    starLinks.forEach((star) => {
        const on = star.dataset.star === id;
        star.classList.toggle("is-active", on);
        if (on) star.setAttribute("aria-current", "true");
        else star.removeAttribute("aria-current");
    });
    status.textContent = far ? `in orbit · ${STAR_NAMES[id]}` : "5 stars";

    // Content: the old card fades out as the trip starts, the new one is
    // mounted shortly after so its entrance ends when the camera lands.
    window.clearTimeout(swapTimer);
    if (instant || still) {
        showPanel(id);
    } else {
        zone.classList.add("is-leaving");
        swapTimer = window.setTimeout(() => showPanel(id), LEAVE_MS);
    }
}

document.addEventListener("click", (event) => {
    const link = event.target.closest("[data-star]");
    if (!link) return;
    event.preventDefault();
    const id = link.dataset.star;
    if (id === active) return;
    const url =
        id === "home"
            ? window.location.pathname + window.location.search
            : `#${id}`;
    window.history.pushState(null, "", url);
    go(id);
});

window.addEventListener("popstate", () => go(idFromHash()));

document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && active !== "home") {
        window.history.pushState(
            null,
            "",
            window.location.pathname + window.location.search
        );
        go("home");
    }
});

/* ---------- Contact ---------- */

// The address is assembled here so it never appears whole in the HTML that
// address harvesters read.
const emailLink = document.getElementById("email");
if (emailLink) {
    const address = ["contact", "martindiaz.dev"].join("@");
    emailLink.href = `mailto:${address}`;
    emailLink.textContent = address;
}

/* ---------- Sky ---------- */

const backdrop = Array.from({ length: 190 }, () => ({
    x: Math.random(),
    y: Math.random(),
    r: 0.4 + Math.random() * 1.1,
    phase: Math.random() * Math.PI * 2,
    depth: 0.3 + Math.random(),
}));

// Same curve as --travel-ease, cubic-bezier(.7, 0, .2, 1), so the backdrop
// and the CSS camera leave and land together.
function travelEase(p) {
    let lo = 0;
    let hi = 1;
    let s = p;
    for (let i = 0; i < 16; i += 1) {
        s = (lo + hi) / 2;
        const x = 2.1 * (1 - s) * (1 - s) * s + 0.6 * (1 - s) * s * s + s ** 3;
        if (x < p) lo = s;
        else hi = s;
    }
    return 3 * (1 - s) * s * s + s ** 3;
}

function fit(canvas, ratio) {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (
        canvas.width !== Math.round(w * ratio) ||
        canvas.height !== Math.round(h * ratio)
    ) {
        canvas.width = Math.round(w * ratio);
        canvas.height = Math.round(h * ratio);
    }
    const ctx = canvas.getContext("2d");
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, w, h);
    return [ctx, w, h];
}

const pointer = { x: 0, y: 0, easedX: 0, easedY: 0 };
const drift = {
    seen: null,
    start: 0,
    fromX: 0,
    fromY: 0,
    toX: 0,
    toY: 0,
    x: 0,
    y: 0,
    lastX: 0,
    lastY: 0,
};
let firstFrame = 0;

sky.addEventListener("pointermove", (event) => {
    const rect = sky.getBoundingClientRect();
    pointer.x = (event.clientX - rect.left) / rect.width - 0.5;
    pointer.y = (event.clientY - rect.top) / rect.height - 0.5;
});

function drawBackdrop(time, ratio) {
    const [ctx, w, h] = fit(starsCanvas, ratio);
    const far = active !== "home";
    const node = NODES[active];

    if (drift.seen !== active) {
        drift.seen = active;
        drift.fromX = drift.x;
        drift.fromY = drift.y;
        drift.toX = far ? ((50 - node[0]) / 100) * w * 0.4 : 0;
        drift.toY = far ? ((50 - node[1]) / 100) * h * 0.4 : 0;
        drift.start = time;
    }
    const k = still
        ? 1
        : travelEase(Math.min(1, (time - drift.start) / TRAVEL_MS));
    drift.x = drift.fromX + (drift.toX - drift.fromX) * k;
    drift.y = drift.fromY + (drift.toY - drift.fromY) * k;
    pointer.easedX += (pointer.x - pointer.easedX) * 0.06;
    pointer.easedY += (pointer.y - pointer.easedY) * 0.06;

    const offsetX = drift.x - pointer.easedX * 30;
    const offsetY = drift.y - pointer.easedY * 30;
    const vx = offsetX - drift.lastX;
    const vy = offsetY - drift.lastY;
    drift.lastX = offsetX;
    drift.lastY = offsetY;
    const streaking = !still && Math.abs(vx) + Math.abs(vy) > 0.6;

    ctx.strokeStyle = "#cbd5e1";
    ctx.fillStyle = "#cbd5e1";
    ctx.lineCap = "round";
    backdrop.forEach((star) => {
        const x = (((star.x * w + offsetX * star.depth) % w) + w) % w;
        const y = (((star.y * h + offsetY * star.depth) % h) + h) % h;
        ctx.globalAlpha =
            0.25 +
            0.45 *
                (0.5 +
                    0.5 * Math.sin(time * 0.0012 * star.depth + star.phase));
        ctx.beginPath();
        if (streaking) {
            ctx.lineWidth = star.r * 1.6;
            ctx.moveTo(x, y);
            ctx.lineTo(x - vx * star.depth * 4, y - vy * star.depth * 4);
            ctx.stroke();
        } else {
            ctx.arc(x, y, star.r, 0, Math.PI * 2);
            ctx.fill();
        }
    });
}

function drawLines(time, ratio) {
    const [ctx, w, h] = fit(linesCanvas, ratio * ZOOM);
    const at = (id) => [(NODES[id][0] / 100) * w, (NODES[id][1] / 100) * h];
    const elapsed = time - firstFrame;
    const traced = still ? 1 : Math.min(1, Math.max(0, (elapsed - 900) / 2200));

    EDGES.forEach(([from, to], i) => {
        const a = at(from);
        const b = at(to);
        const p = Math.min(1, Math.max(0, traced * EDGES.length - i));
        if (p <= 0) return;

        const hot = from === active || to === active;
        ctx.globalAlpha = hot ? 0.9 : 0.4;
        ctx.strokeStyle = hot ? accent : "#94a3b8";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(a[0] + (b[0] - a[0]) * p, a[1] + (b[1] - a[1]) * p);
        ctx.stroke();

        // A small packet of light travelling along each edge
        if (traced >= 1 && !still) {
            const q = (time * 0.00022 + i * 0.23) % 1;
            ctx.globalAlpha = Math.sin(q * Math.PI);
            ctx.fillStyle = accent;
            ctx.beginPath();
            ctx.arc(
                a[0] + (b[0] - a[0]) * q,
                a[1] + (b[1] - a[1]) * q,
                2,
                0,
                Math.PI * 2
            );
            ctx.fill();
        }
    });
}

function frame(time) {
    if (!firstFrame) firstFrame = time;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    drawBackdrop(time, ratio);
    drawLines(time, ratio);
    window.requestAnimationFrame(frame);
}

go(idFromHash(), true);
window.requestAnimationFrame(frame);
