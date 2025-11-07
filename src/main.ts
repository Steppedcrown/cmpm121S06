import "./style.css";

// Minimal canvas platformer that uses the existing .center-line element as the ground.
document.body.innerHTML = `
  <div class="center-line" role="separator" aria-orientation="horizontal"></div>
`;

// --- Set up canvas ---
const canvas = document.createElement("canvas");
canvas.id = "gameCanvas";
document.body.appendChild(canvas);
const ctx = canvas.getContext("2d")!;

function resizeCanvas() {
  const dpr = (globalThis as unknown as Window).devicePixelRatio || 1;
  canvas.style.width = (globalThis as unknown as Window).innerWidth + "px";
  canvas.style.height = (globalThis as unknown as Window).innerHeight + "px";
  canvas.width = Math.round((globalThis as unknown as Window).innerWidth * dpr);
  canvas.height = Math.round(
    (globalThis as unknown as Window).innerHeight * dpr,
  );
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
globalThis.addEventListener("resize", resizeCanvas);
resizeCanvas();

function getGroundY() {
  const el = document.querySelector(".center-line") as HTMLElement | null;
  if (!el) return (globalThis as unknown as Window).innerHeight / 2;
  const r = el.getBoundingClientRect();
  return r.top + r.height / 2;
}

// --- Game objects ---
const player = {
  x: 100,
  y: 0,
  w: 34,
  h: 48,
  vx: 0,
  vy: 0,
  onGround: false,
  jumpsLeft: 2,
};

function makePlatforms() {
  const g = getGroundY();
  return [
    { x: 300, y: g - 120, w: 140, h: 14 },
    { x: 520, y: g - 200, w: 110, h: 14 },
    { x: 760, y: g - 80, w: 90, h: 14 },
  ];
}

let platforms = makePlatforms();

// --- Collectibles & particles ---
type Coin = {
  x: number;
  y: number; // animated y
  baseY: number; // base position to bob around
  r: number;
  collected: boolean;
  respawnTimer: number; // seconds until respawn when collected
};

function makeCoins(plats: { x: number; y: number; w: number; h: number }[]) {
  const coins: Coin[] = [];
  for (const p of plats) {
    coins.push({
      x: p.x + p.w / 2,
      baseY: p.y - 18,
      y: p.y - 18,
      r: 10,
      collected: false,
      respawnTimer: 0,
    });
  }
  // one coin on the ground a bit to the right
  const g = getGroundY();
  coins.push({
    x: 180,
    baseY: g - 32,
    y: g - 32,
    r: 10,
    collected: false,
    respawnTimer: 0,
  });
  return coins;
}

let coins = makeCoins(platforms);

let score = 0;

type Particle = { x: number; y: number; vx: number; vy: number; life: number };
const particles: Particle[] = [];

function spawnParticles(x: number, y: number, count = 12) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const s = 80 + Math.random() * 140;
    particles.push({
      x,
      y,
      vx: Math.cos(a) * s,
      vy: Math.sin(a) * s,
      life: 0.6 + Math.random() * 0.6,
    });
  }
}

let gameTime = 0;

// Start player on the ground
player.y = getGroundY() - player.h - 2;

// --- Controls ---
const keys: Record<string, boolean> = {};
globalThis.addEventListener("keydown", (e) => {
  keys[e.code] = true;
  // space/arrowUp to jump should not scroll the page
  if (e.code === "Space") e.preventDefault();

  // handle jump on keydown (edge-triggered). Use e.repeat to avoid
  // holding the key causing multiple jump events from OS-level repeat.
  const isJump = e.code === "Space" || e.code === "ArrowUp" ||
    e.code === "KeyW";
  if (isJump && !e.repeat && player.jumpsLeft > 0) {
    player.vy = -JUMP_SPEED;
    player.onGround = false;
    player.jumpsLeft -= 1;
  }
});
globalThis.addEventListener("keyup", (e) => (keys[e.code] = false));

// --- Physics params ---
const GRAVITY = 2200; // px / s^2
const MOVE_SPEED = 260; // px / s
const JUMP_SPEED = 680; // px / s

// --- Collision helpers ---
function overlapHoriz(a: number, aw: number, b: number, bw: number) {
  return a < b + bw && a + aw > b;
}

// --- Game loop ---
let lastTime = performance.now();
function update(dt: number) {
  gameTime += dt;
  // update platforms relative to line (handles resize)
  platforms = makePlatforms();
  // keep coins in sync with platforms (simple strategy: if number of platforms changes, recreate coins)
  if (coins.length !== platforms.length + 1) {
    coins = makeCoins(platforms);
  }

  // horizontal input
  let dir = 0;
  if (keys.ArrowLeft || keys.KeyA) dir -= 1;
  if (keys.ArrowRight || keys.KeyD) dir += 1;

  player.vx = dir * MOVE_SPEED;

  // apply gravity
  player.vy += GRAVITY * dt;

  // apply motion
  player.x += player.vx * dt;
  player.y += player.vy * dt;

  // simple world bounds (wrap horizontally)
  if (player.x + player.w < 0) {
    player.x = (globalThis as unknown as Window).innerWidth;
  }
  if (player.x > (globalThis as unknown as Window).innerWidth) {
    player.x = -player.w;
  }

  // platform collisions (only check from above)
  player.onGround = false;
  for (const p of platforms) {
    const prevBottom = player.y + player.h - player.vy * dt;
    const newBottom = player.y + player.h;
    if (
      prevBottom <= p.y &&
      newBottom >= p.y &&
      overlapHoriz(player.x, player.w, p.x, p.w)
    ) {
      player.y = p.y - player.h;
      player.vy = 0;
      player.onGround = true;
      player.jumpsLeft = 2;
    }
  }

  // ground (the line) collision
  const g = getGroundY();
  if (player.y + player.h >= g) {
    player.y = g - player.h;
    player.vy = 0;
    player.onGround = true;
    player.jumpsLeft = 2;
  }

  // --- coins update: bobbing, respawn timers, collection ---
  for (const c of coins) {
    if (c.collected) {
      c.respawnTimer -= dt;
      if (c.respawnTimer <= 0) c.collected = false;
      continue;
    }
    // bobbing animation
    c.y = c.baseY + Math.sin(gameTime * 3 + c.x * 0.01) * 6;

    // collision: rect-circle overlap
    const cx = c.x;
    const cy = c.y;
    const rx = player.x;
    const ry = player.y;
    const rw = player.w;
    const rh = player.h;
    // find closest point
    const closestX = Math.max(rx, Math.min(cx, rx + rw));
    const closestY = Math.max(ry, Math.min(cy, ry + rh));
    const dx = cx - closestX;
    const dy = cy - closestY;
    if (dx * dx + dy * dy <= c.r * c.r) {
      // collected
      c.collected = true;
      c.respawnTimer = 3 + Math.random() * 2;
      score += 1;
      spawnParticles(c.x, c.y);
    }
  }

  // --- particles update ---
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.vy += 800 * dt; // gravity on particles
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt;
    if (p.life <= 0) particles.splice(i, 1);
  }
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // draw platforms
  ctx.fillStyle = "#6b8cff";
  for (const p of platforms) {
    ctx.fillRect(p.x, p.y, p.w, p.h);
  }

  // draw player
  ctx.fillStyle = "#ff7b7b";
  ctx.fillRect(player.x, player.y, player.w, player.h);
  ctx.strokeStyle = "#882f2f";
  ctx.lineWidth = 2;
  ctx.strokeRect(player.x, player.y, player.w, player.h);

  // draw coins
  for (const c of coins) {
    if (c.collected) continue;
    // coin body
    ctx.beginPath();
    ctx.fillStyle = "#ffd24a";
    ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
    ctx.fill();
    // rim
    ctx.strokeStyle = "#b88600";
    ctx.lineWidth = 2;
    ctx.stroke();
    // small highlight
    ctx.beginPath();
    ctx.fillStyle = "rgba(255,255,255,0.6)";
    ctx.ellipse(
      c.x - c.r * 0.35,
      c.y - c.r * 0.35,
      c.r * 0.35,
      c.r * 0.2,
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }

  // draw particles
  for (const p of particles) {
    const t = Math.max(0, Math.min(1, p.life));
    ctx.fillStyle = `rgba(255,150,60,${t})`;
    ctx.fillRect(p.x - 2, p.y - 2, 4, 4);
  }

  // small HUD
  ctx.fillStyle = "#222";
  ctx.font = "14px system-ui, -apple-system, Segoe UI, Roboto, Arial";
  ctx.fillText("Use ← → or A/D to move, Space/W/↑ to jump", 12, 22);
  // score
  const scoreText = `Score: ${score}`;
  ctx.textBaseline = "top";
  const sw = ctx.measureText(scoreText).width;
  ctx.fillText(
    scoreText,
    (globalThis as unknown as Window).innerWidth - sw - 12,
    12,
  );
}

function frame(now: number) {
  const dt = Math.min(0.033, (now - lastTime) / 1000); // cap dt at ~33ms
  lastTime = now;
  update(dt);
  draw();
  requestAnimationFrame(frame);
}

requestAnimationFrame((t) => {
  lastTime = t;
  requestAnimationFrame(frame);
});
