import { drugs, germs } from "./data.js";

export const width = 240;
const ink = "#24324a";

// Gram-positive stains purple and Gram-negative pink, as on a real slide.
const stains = {
  pos: ["#7a5bd6", "#a58cf0", "#4c3596"],
  neg: ["#ec6a8c", "#ffa3b8", "#a83559"],
  atyp: ["#5fae7b", "#97d8a8", "#2f7050"],
  ana: ["#b9843c", "#e2b66a", "#744d1a"],
  psa: ["#2fb0a0", "#7fe0cc", "#14695f"],
  virus: ["#8b97a8", "#c3ccd8", "#535e70"],
};

function rect(ctx, x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), w, h);
}

/** A filled pixel disc, drawn row by row so edges stay crisp. */
function disc(ctx, cx, cy, r, color) {
  ctx.fillStyle = color;
  for (let y = -r; y <= r; y++) {
    const half = Math.floor(Math.sqrt((r + 0.4) ** 2 - y * y));
    ctx.fillRect(Math.round(cx) - half, Math.round(cy) + y, half * 2 + 1, 1);
  }
}

// Each shape is a list of [x, y, radius] balls around the center.
const shapes = {
  chain: [
    [-13, 3, 5],
    [-4, -2, 6],
    [6, 2, 6],
    [15, -2, 5],
  ],
  cluster: [
    [-7, -6, 6],
    [6, -7, 6],
    [-9, 5, 6],
    [8, 5, 6],
    [0, 0, 7],
    [0, 10, 5],
  ],
  diplo: [
    [-6, 0, 8],
    [7, 0, 8],
  ],
  rod: [
    [-9, 3, 7],
    [-3, 1, 7],
    [3, -1, 7],
    [9, -3, 7],
  ],
  capsule: [
    [-8, 0, 8],
    [0, 0, 8],
    [8, 0, 8],
  ],
  spore: [
    [-11, 4, 5],
    [-6, 2, 5],
    [-1, 0, 5],
    [9, -4, 8],
  ],
  curve: [
    [-11, 5, 5],
    [-6, -1, 6],
    [1, -4, 7],
    [8, -1, 6],
    [12, 5, 4],
  ],
  spiral: [
    [-15, 3, 4],
    [-9, -3, 4],
    [-3, 3, 5],
    [3, -3, 5],
    [9, 3, 4],
    [15, -3, 4],
  ],
  blob: [
    [0, 0, 10],
    [-7, 4, 6],
    [7, 3, 7],
    [3, -6, 6],
  ],
  virus: [[0, 0, 10]],
  bomb: [[0, 2, 11]],
};

export function drawGerm(
  ctx,
  id,
  x,
  y,
  t = 0,
  { flash = false, hurt = false, angry = false } = {},
) {
  const germ = germs[id];
  const [base, light, dark] = flash
    ? ["#fff", "#fff", "#fff"]
    : stains[germ.stain];
  const balls = shapes[germ.shape].map(([bx, by, r], i) => [
    x + bx,
    y + by + Math.round(Math.sin(t * 6 + i * 1.1) * 1.4),
    r,
  ]);
  if (germ.shape === "virus")
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + t * 0.6;
      const [sx, sy] = [x + Math.cos(a) * 14, y + Math.sin(a) * 14];
      rect(ctx, sx - 1, sy - 1, 3, 3, dark);
      rect(ctx, x + Math.cos(a) * 11, y + Math.sin(a) * 11, 2, 2, dark);
    }
  if (germ.shape === "capsule")
    for (const [bx, by, r] of balls) disc(ctx, bx, by, r + 4, light + "66");
  if (germ.shape === "rod" && !flash) {
    // Flagella
    for (let i = 0; i < 7; i++)
      rect(ctx, x - 16 - i, y + 5 + Math.sin(t * 10 + i) * 2, 1, 1, dark);
  }
  for (const [bx, by, r] of balls) disc(ctx, bx, by, r + 1, ink);
  for (const [bx, by, r] of balls) disc(ctx, bx, by, r, base);
  for (const [bx, by, r] of balls)
    rect(ctx, bx - r / 2, by - r / 2, Math.max(2, r >> 1), 2, light);
  if (germ.tough) {
    // Resistant strains wear a small crown.
    const top = Math.min(...balls.map(([, by, r]) => by - r)) - 4;
    rect(ctx, x - 5, top, 11, 4, "#f5c63c");
    for (const dx of [-5, 0, 5]) rect(ctx, x + dx, top - 2, 1, 2, "#f5c63c");
  }
  if (germ.shape === "bomb") {
    rect(ctx, x - 1, y - 13, 3, 4, ink);
    rect(ctx, x, y - 16, 2, 2, Math.sin(t * 20) > 0 ? "#ffd84d" : "#ff7a3c");
  }
  if (flash) return;
  // Face
  for (const dx of [-5, 3]) {
    rect(ctx, x + dx, y - 2, 4, 5, "#fff");
    rect(ctx, x + dx + 1, y, 2, 3, ink);
  }
  if (angry) {
    rect(ctx, x - 6, y - 4, 4, 1, ink);
    rect(ctx, x - 3, y - 3, 2, 1, ink);
    rect(ctx, x + 4, y - 4, 4, 1, ink);
    rect(ctx, x + 3, y - 3, 2, 1, ink);
  }
  rect(ctx, x - 2, y + 5, 5, hurt ? 2 : 1, ink);
}

const skins = ["#f4cda6", "#eab98d", "#ffdcbc"];
const hairs = ["#2e2a35", "#5b3b2a", "#8a8f99", "#3d3350"];
const shirts = ["#f2b84b", "#6cb6d9", "#e58a8a", "#8cc084", "#b79ae0"];

function person(ctx, x, y, look, mood, host) {
  if (host === "child") y += 6; // Children stand lower in the doorway.
  const skin = mood === "sick" ? "#d5d9a0" : skins[look % 3];
  const hair = hairs[(look >> 2) % 4];
  const shirt = shirts[(look >> 4) % 5];
  rect(ctx, x - 8, y + 9, 17, 13, ink);
  rect(ctx, x - 7, y + 10, 15, 12, shirt);
  rect(ctx, x - 8, y - 8, 17, 18, ink);
  rect(ctx, x - 7, y - 7, 15, 16, skin);
  rect(ctx, x - 7, y - 7, 15, 5, hair);
  if ((look >> 6) % 2) {
    rect(ctx, x - 9, y - 6, 3, 13, hair);
    rect(ctx, x + 7, y - 6, 3, 13, hair);
  }
  if (host === "pregnant") {
    disc(ctx, x + 2, y + 17, 8, ink);
    disc(ctx, x + 2, y + 17, 7, shirt);
    rect(ctx, x, y + 15, 2, 2, "#ff8d9c");
    rect(ctx, x + 3, y + 15, 2, 2, "#ff8d9c");
    rect(ctx, x + 1, y + 17, 3, 2, "#ff8d9c");
  } else if (host === "child") {
    rect(ctx, x - 4, y - 11, 9, 3, "#ffcf4a");
    rect(ctx, x, y - 13, 2, 2, "#ff7a59");
  } else if (host === "allergy") {
    rect(ctx, x - 3, y + 11, 7, 8, "#fff");
    rect(ctx, x, y + 12, 2, 4, "#e0344e");
    rect(ctx, x, y + 17, 2, 1, "#e0344e");
  }
  if (mood === "sick") {
    rect(ctx, x - 5, y + 1, 3, 1, ink);
    rect(ctx, x + 3, y + 1, 3, 1, ink);
    rect(ctx, x - 1, y + 5, 3, 2, "#a5524e");
    rect(ctx, x + 6, y - 3, 2, 3, "#6bc3ee");
  } else {
    rect(ctx, x - 4, y, 2, 2, ink);
    rect(ctx, x + 3, y, 2, 2, ink);
    rect(ctx, x - 2, y + 4, 5, 1, "#a5524e");
    rect(ctx, x - 6, y + 3, 2, 1, "#f08f86");
    rect(ctx, x + 5, y + 3, 2, 1, "#f08f86");
  }
}

export function drawDoctor(ctx, x, y, t, mood) {
  const bob = Math.round(Math.sin(t * 3));
  const throwing = mood === "throw";
  y += bob;
  // Coat, scrubs, stethoscope
  rect(ctx, x - 13, y + 10, 27, 20, ink);
  rect(ctx, x - 12, y + 11, 25, 20, "#fdfdf6");
  rect(ctx, x - 4, y + 11, 9, 20, "#3fb6a4");
  rect(ctx, x - 5, y + 11, 2, 9, "#33436b");
  rect(ctx, x + 4, y + 11, 2, 7, "#33436b");
  rect(ctx, x + 3, y + 18, 4, 4, "#c7d2de");
  // Arms
  rect(ctx, x - 17, y + 13, 5, 11, ink);
  rect(ctx, x - 16, y + 14, 4, 9, "#fdfdf6");
  if (throwing) {
    rect(ctx, x + 13, y - 1, 5, 17, ink);
    rect(ctx, x + 13, y + 3, 4, 12, "#fdfdf6");
    rect(ctx, x + 13, y, 4, 4, "#f4cda6");
  } else {
    rect(ctx, x + 13, y + 13, 5, 11, ink);
    rect(ctx, x + 13, y + 14, 4, 9, "#fdfdf6");
  }
  // Head
  rect(ctx, x - 11, y - 12, 23, 23, ink);
  rect(ctx, x - 10, y - 11, 21, 21, mood === "hurt" ? "#f3a59b" : "#f4cda6");
  rect(ctx, x - 10, y - 13, 21, 8, "#2b2a3a");
  rect(ctx, x - 12, y - 10, 3, 8, "#2b2a3a");
  rect(ctx, x + 10, y - 10, 3, 8, "#2b2a3a");
  // Glasses
  for (const dx of [-8, 2]) {
    rect(ctx, x + dx, y - 3, 7, 6, ink);
    rect(ctx, x + dx + 1, y - 2, 5, 4, "#eaf7ff");
    if (mood === "hurt" || mood === "stun") rect(ctx, x + dx + 1, y, 5, 1, ink);
    else rect(ctx, x + dx + 3, y - 2, 2, 3, ink);
  }
  rect(ctx, x - 1, y - 1, 3, 1, ink);
  if (mood === "hurt") rect(ctx, x - 2, y + 5, 5, 3, "#a5524e");
  else if (mood === "stun") rect(ctx, x - 2, y + 6, 5, 1, "#a5524e");
  else {
    rect(ctx, x - 3, y + 5, 7, 1, "#a5524e");
    rect(ctx, x - 2, y + 6, 5, 1, "#a5524e");
  }
}

function capsule(ctx, x, y, color) {
  rect(ctx, x - 4, y - 7, 9, 15, ink);
  rect(ctx, x - 3, y - 6, 7, 7, color);
  rect(ctx, x - 3, y + 1, 7, 6, "#fff6df");
  rect(ctx, x - 2, y - 5, 2, 4, "#ffffff88");
}

const laneX = (lane) => 42 + lane * 78;

/** Where a germ sits on the canvas. Labels use the same numbers. */
export function place(entry, height) {
  const top = 62,
    bottom = height - (height < 260 ? 44 : 62);
  const drift = Math.sin(entry.y * 9 + entry.id) * 6;
  // Everyone leans toward the doctor near the end.
  const pull = Math.max(0, (entry.y - 0.7) / 0.3) ** 2 * 0.6;
  const x = laneX(entry.lane) + drift;
  return [x + (width / 2 - x) * pull, top + (bottom - top) * entry.y];
}

export function createScene(canvas) {
  const ctx = canvas.getContext("2d");
  const shots = [],
    bits = [],
    healed = [];
  let mood = "",
    moodUntil = 0,
    shake = 0;

  function resize() {
    const box = canvas.parentElement.getBoundingClientRect();
    canvas.width = width;
    canvas.height = Math.max(
      180,
      Math.round((width * box.height) / Math.max(1, box.width)),
    );
  }
  new ResizeObserver(resize).observe(canvas.parentElement);
  resize();

  function burst(x, y, color, count) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2,
        v = 20 + Math.random() * 60;
      bits.push({
        x,
        y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v - 20,
        life: 0.5,
        color,
      });
    }
  }

  const doctorAt = () => [width / 2, canvas.height - 34];

  function react(event, t) {
    const [dx, dy] = doctorAt();
    if (event.type === "fire") {
      const list = [
        ...event.kills.map((entry) => [entry, "kill"]),
        ...event.hurts.map((entry) => [entry, "hurt"]),
      ];
      for (const entry of event.refused) list.push([entry, "miss"]);
      if (event.miss && !event.refused.length)
        list.push([event.target, "miss"]);
      for (const [entry, kind] of list) {
        const [x, y] = place(entry, canvas.height);
        shots.push({
          from: [dx + 14, dy - 4],
          to: [x, y],
          start: t,
          kind,
          entry,
          color: drugs[event.drug].color,
        });
      }
      mood = event.miss ? "stun" : "throw";
      moodUntil = t + (event.miss ? 1.6 : 0.25);
      if (event.resisted) shake = 0.4;
    }
    if (event.type === "hurt") {
      mood = "hurt";
      moodUntil = t + 0.7;
      shake = 0.35;
      burst(dx, dy, "#ff6b6b", 14);
    }
  }

  function room(h) {
    rect(ctx, 0, 0, width, h, "#dff1ea");
    rect(ctx, 0, 0, width, 46, "#bfe3dc");
    rect(ctx, 0, 44, width, 3, "#8cc4ba");
    for (let y = 47, row = 0; y < h; y += 20, row++)
      for (let x = row % 2 ? 0 : 20; x < width; x += 40)
        rect(ctx, x, y, 20, 20, "#d3eae2");
    // Doors the patients come through
    for (let lane = 0; lane < 3; lane++) {
      const x = laneX(lane);
      rect(ctx, x - 19, 2, 39, 45, "#6f9f98");
      rect(ctx, x - 17, 4, 35, 43, "#f8efd8");
      rect(ctx, x - 17, 4, 35, 4, "#e3d3ab");
    }
    // Desk
    rect(ctx, 0, h - 14, width, 14, "#a8703f");
    rect(ctx, 0, h - 14, width, 2, "#d79a5f");
    rect(ctx, 24, h - 26, 26, 13, ink);
    rect(ctx, 26, h - 24, 22, 9, "#8fd8f0");
    rect(ctx, 192, h - 24, 7, 11, "#ff7a59");
    rect(ctx, 192, h - 26, 7, 3, "#fff6df");
    rect(ctx, 202, h - 21, 7, 8, "#5b7fe0");
    rect(ctx, 202, h - 23, 7, 3, "#fff6df");
  }

  return {
    react,
    place: (entry) => {
      const [x, y] = place(entry, canvas.height);
      return [(x / width) * 100, (y / canvas.height) * 100];
    },
    clear() {
      shots.length = bits.length = healed.length = 0;
    },
    draw(state, t, dt, still) {
      const h = canvas.height;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      shake = Math.max(0, shake - dt);
      if (shake && !still)
        ctx.translate(
          Math.round(Math.sin(t * 90) * 3),
          Math.round(Math.cos(t * 70) * 2),
        );
      room(h);
      const waiting = state?.field ?? [];
      for (let lane = 0; lane < 3; lane++) {
        const newest = waiting.filter((g) => g.lane === lane).at(-1);
        const happy = healed.find((p) => p.lane === lane);
        if (newest)
          person(ctx, laneX(lane), 25, newest.look, "sick", newest.host);
        else if (happy) {
          const hop = Math.abs(Math.round(Math.sin((t - happy.start) * 9) * 4));
          person(
            ctx,
            laneX(lane),
            25 - (still ? 0 : hop),
            happy.look,
            "well",
            happy.host,
          );
        }
      }
      for (const entry of waiting) {
        const [x, y] = place(entry, h);
        disc(ctx, x, y + 17, 9, "#24324a22");
        if (entry.revealAt) {
          const pulse = still ? 0 : Math.round(Math.sin(t * 8) * 2);
          disc(ctx, x, y, 23 + pulse, "#e0344e33");
          disc(ctx, x, y, 18 + pulse, "#e0344e33");
        }
        drawGerm(
          ctx,
          entry.germ,
          Math.round(x),
          Math.round(y),
          still ? 0 : t + entry.id,
          {
            hurt: entry.hp < 2,
            angry: entry.boost > 1 || entry.y > 0.65,
          },
        );
      }
      const [dx, dy] = doctorAt();
      drawDoctor(ctx, dx, dy, still ? 0 : t, t < moodUntil ? mood : "");
      for (let i = shots.length - 1; i >= 0; i--) {
        const shot = shots[i];
        const p = (t - shot.start) / 0.2;
        const [x, y] = shot.to;
        if (p < 1) {
          // The rules already removed it; keep it visible until the capsule lands.
          if (shot.kind === "kill")
            drawGerm(ctx, shot.entry.germ, Math.round(x), Math.round(y), t);
          capsule(
            ctx,
            shot.from[0] + (x - shot.from[0]) * p,
            shot.from[1] + (y - shot.from[1]) * p,
            shot.color,
          );
        } else {
          shots.splice(i, 1);
          const color = stains[germs[shot.entry.germ].stain][0];
          if (shot.kind === "kill") {
            burst(x, y, color, still ? 4 : 16);
            burst(x, y, "#ffe27a", still ? 2 : 6);
            healed.push({
              lane: shot.entry.lane,
              look: shot.entry.look,
              host: shot.entry.host,
              start: t,
            });
          } else burst(x, y, shot.kind === "hurt" ? color : "#9aa6b5", 6);
        }
      }
      for (let i = healed.length - 1; i >= 0; i--)
        if (t - healed[i].start > 1.1) healed.splice(i, 1);
      for (let i = bits.length - 1; i >= 0; i--) {
        const bit = bits[i];
        bit.life -= dt;
        if (bit.life <= 0) {
          bits.splice(i, 1);
          continue;
        }
        bit.x += bit.vx * dt;
        bit.y += bit.vy * dt;
        bit.vy += 120 * dt;
        rect(ctx, bit.x, bit.y, 3, 3, bit.color);
      }
    },
  };
}

/** A still picture for cards and the book. */
export function germIcon(id) {
  const canvas = document.createElement("canvas");
  canvas.width = 48;
  canvas.height = 40;
  canvas.className = "germ-icon";
  canvas.setAttribute("aria-hidden", "true");
  drawGerm(canvas.getContext("2d"), id, 24, 21);
  return canvas;
}
