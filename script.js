const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

const scoreEl = document.getElementById('score');
const speedEl = document.getElementById('speed');
const coinsEl = document.getElementById('coins');

let W = 0, H = 0, dpr = 1;

function resize() {
  dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
  W = window.innerWidth;
  H = window.innerHeight;
  canvas.width = Math.floor(W * dpr);
  canvas.height = Math.floor(H * dpr);
  canvas.style.width = W + 'px';
  canvas.style.height = H + 'px';
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();

const world = {
  width: 3600,
  height: 3600,
  roadWidth: 130,
  buildings: [],
  trees: [],
  coins: []
};

function rand(min, max) {
  return Math.random() * (max - min) + min;
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function distance(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy);
}

function makeWorld() {
  world.buildings = [];
  world.trees = [];
  world.coins = [];

  // شهر ساده با خیابان‌های متقاطع
  const grid = 280;
  for (let y = 0; y < world.height; y += grid) {
    for (let x = 0; x < world.width; x += grid) {
      const isRoad = (x % 560 < world.roadWidth) || (y % 560 < world.roadWidth);
      if (!isRoad && Math.random() < 0.75) {
        const bw = rand(70, 180);
        const bh = rand(70, 180);
        const bx = x + rand(20, grid - bw - 20);
        const by = y + rand(20, grid - bh - 20);
        world.buildings.push({
          x: bx, y: by, w: bw, h: bh,
          color: `hsl(${rand(200, 240)}, 18%, ${rand(26, 42)}%)`
        });
      } else if (Math.random() < 0.35) {
        world.trees.push({ x: x + rand(25, grid - 25), y: y + rand(25, grid - 25), r: rand(10, 18) });
      }
    }
  }

  for (let i = 0; i < 80; i++) {
    world.coins.push({
      x: rand(120, world.width - 120),
      y: rand(120, world.height - 120),
      r: 12,
      taken: false
    });
  }
}
makeWorld();

const input = {
  up: false, down: false, left: false, right: false, brake: false
};

window.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowUp' || e.key.toLowerCase() === 'w') input.up = true;
  if (e.key === 'ArrowDown' || e.key.toLowerCase() === 's') input.down = true;
  if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'a') input.left = true;
  if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'd') input.right = true;
  if (e.code === 'Space') input.brake = true;
});

window.addEventListener('keyup', (e) => {
  if (e.key === 'ArrowUp' || e.key.toLowerCase() === 'w') input.up = false;
  if (e.key === 'ArrowDown' || e.key.toLowerCase() === 's') input.down = false;
  if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'a') input.left = false;
  if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'd') input.right = false;
  if (e.code === 'Space') input.brake = false;
});

const car = {
  x: world.width / 2,
  y: world.height / 2,
  vx: 0,
  vy: 0,
  angle: -Math.PI / 2,
  width: 42,
  height: 24,
  color: '#ff3b30',
  score: 0,
  coins: 0
};

const keys = {
  w: false
};

function getRoadAt(x, y) {
  const gx = x % 560;
  const gy = y % 560;
  const road = world.roadWidth;
  return gx < road || gy < road;
}

function collidesRectCircle(rect, circle) {
  const closestX = clamp(circle.x, rect.x, rect.x + rect.w);
  const closestY = clamp(circle.y, rect.y, rect.y + rect.h);
  const dx = circle.x - closestX;
  const dy = circle.y - closestY;
  return dx * dx + dy * dy < circle.r * circle.r;
}

function isBlocked(x, y, radius = 18) {
  const circle = { x, y, r: radius };
  for (const b of world.buildings) {
    if (collidesRectCircle(b, circle)) return true;
  }
  return false;
}

function update(dt) {
  let accel = 0;
  if (input.up) accel += 1;
  if (input.down) accel -= 0.7;

  const steer = (input.left ? -1 : 0) + (input.right ? 1 : 0);
  const speed = Math.hypot(car.vx, car.vy);
  const turnRate = 2.8;
  const friction = input.brake ? 0.86 : 0.97;

  if (speed > 0.1) {
    const steerPower = turnRate * (0.25 + Math.min(speed / 300, 1));
    car.angle += steer * steerPower * dt;
  } else if (steer !== 0) {
    car.angle += steer * 1.5 * dt;
  }

  const thrust = 420;
  car.vx += Math.cos(car.angle) * accel * thrust * dt;
  car.vy += Math.sin(car.angle) * accel * thrust * dt;

  car.vx *= Math.pow(friction, dt * 60);
  car.vy *= Math.pow(friction, dt * 60);

  const maxSpeed = 360;
  const currentSpeed = Math.hypot(car.vx, car.vy);
  if (currentSpeed > maxSpeed) {
    const s = maxSpeed / currentSpeed;
    car.vx *= s;
    car.vy *= s;
  }

  let nx = car.x + car.vx * dt;
  let ny = car.y + car.vy * dt;

  if (!isBlocked(nx, car.y)) {
    car.x = nx;
  } else {
    car.vx *= -0.2;
  }
  if (!isBlocked(car.x, ny)) {
    car.y = ny;
  } else {
    car.vy *= -0.2;
  }

  car.x = clamp(car.x, 40, world.width - 40);
  car.y = clamp(car.y, 40, world.height - 40);

  for (const coin of world.coins) {
    if (coin.taken) continue;
    if (distance(car, coin) < 30) {
      coin.taken = true;
      car.score += 10;
      car.coins += 1;
    }
  }

  car.score += Math.floor((Math.hypot(car.vx, car.vy) / 100) * dt * 2);

  scoreEl.textContent = car.score;
  speedEl.textContent = Math.round(Math.hypot(car.vx, car.vy));
  coinsEl.textContent = car.coins;
}

function drawBackground(camX, camY) {
  ctx.fillStyle = '#7ec8ff';
  ctx.fillRect(0, 0, W, H);

  // زمین
  const tile = 80;
  const startX = Math.floor((camX - W / 2) / tile) * tile;
  const startY = Math.floor((camY - H / 2) / tile) * tile;
  for (let y = startY; y < startY + H + tile * 2; y += tile) {
    for (let x = startX; x < startX + W + tile * 2; x += tile) {
      const worldX = x;
      const worldY = y;
      const isRoad = getRoadAt(worldX + tile / 2, worldY + tile / 2);
      ctx.fillStyle = isRoad ? '#2f343b' : ((Math.floor(worldX / tile) + Math.floor(worldY / tile)) % 2 ? '#4f9d46' : '#45923d');
      ctx.fillRect(x - camX + W / 2, y - camY + H / 2, tile, tile);
    }
  }

  // جاده‌ها
  ctx.fillStyle = '#383b40';
  for (let x = 0; x < world.width; x += 560) {
    ctx.fillRect(x - world.roadWidth / 2 - camX + W / 2, -camY + H / 2, world.roadWidth, world.height);
  }
  for (let y = 0; y < world.height; y += 560) {
    ctx.fillRect(-camX + W / 2, y - world.roadWidth / 2 - camY + H / 2, world.width, world.roadWidth);
  }

  // خط‌های جاده
  ctx.strokeStyle = '#f1d34a';
  ctx.lineWidth = 4;
  ctx.setLineDash([22, 18]);
  for (let x = 0; x < world.width; x += 560) {
    ctx.beginPath();
    ctx.moveTo(x + world.roadWidth / 2 - camX + W / 2, -camY + H / 2);
    ctx.lineTo(x + world.roadWidth / 2 - camX + W / 2, world.height - camY + H / 2);
    ctx.stroke();
  }
  for (let y = 0; y < world.height; y += 560) {
    ctx.beginPath();
    ctx.moveTo(-camX + W / 2, y + world.roadWidth / 2 - camY + H / 2);
    ctx.lineTo(world.width - camX + W / 2, y + world.roadWidth / 2 - camY + H / 2);
    ctx.stroke();
  }
  ctx.setLineDash([]);
}

function drawWorld(camX, camY) {
  drawBackground(camX, camY);

  // درخت‌ها
  for (const t of world.trees) {
    const x = t.x - camX + W / 2;
    const y = t.y - camY + H / 2;
    ctx.beginPath();
    ctx.fillStyle = '#7a4f2a';
    ctx.fillRect(x - 4, y - 2, 8, 18);
    ctx.beginPath();
    ctx.fillStyle = '#2c8a35';
    ctx.arc(x, y - 3, t.r + 6, 0, Math.PI * 2);
    ctx.fill();
  }

  // ساختمان‌ها
  for (const b of world.buildings) {
    const x = b.x - camX + W / 2;
    const y = b.y - camY + H / 2;
    ctx.fillStyle = b.color;
    ctx.fillRect(x, y, b.w, b.h);
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.strokeRect(x, y, b.w, b.h);
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    for (let yy = 8; yy < b.h - 8; yy += 16) {
      for (let xx = 8; xx < b.w - 8; xx += 18) {
        ctx.fillRect(x + xx, y + yy, 8, 8);
      }
    }
  }

  // سکه‌ها
  for (const c of world.coins) {
    if (c.taken) continue;
    const x = c.x - camX + W / 2;
    const y = c.y - camY + H / 2;
    const glow = ctx.createRadialGradient(x, y, 2, x, y, 18);
    glow.addColorStop(0, 'rgba(255, 215, 0, 0.95)');
    glow.addColorStop(1, 'rgba(255, 215, 0, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, y, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffd54a';
    ctx.beginPath();
    ctx.arc(x, y, 10, 0, Math.PI * 2);
    ctx.fill();
  }

  // ماشین
  const cx = car.x - camX + W / 2;
  const cy = car.y - camY + H / 2;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(car.angle);

  // سایه
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.fillRect(-car.width / 2 + 4, -car.height / 2 + 5, car.width, car.height);

  // بدنه
  const bodyGrad = ctx.createLinearGradient(-car.width / 2, 0, car.width / 2, 0);
  bodyGrad.addColorStop(0, '#bb1f19');
  bodyGrad.addColorStop(1, '#ff5a4f');
  ctx.fillStyle = bodyGrad;
  roundRect(ctx, -car.width / 2, -car.height / 2, car.width, car.height, 8);
  ctx.fill();

  // شیشه
  ctx.fillStyle = '#87d7ff';
  roundRect(ctx, -6, -car.height / 2 + 4, 18, car.height - 8, 5);
  ctx.fill();

  // چراغ‌ها
  ctx.fillStyle = '#fff7b2';
  ctx.fillRect(car.width / 2 - 3, -car.height / 2 + 3, 4, 5);
  ctx.fillRect(car.width / 2 - 3, car.height / 2 - 8, 4, 5);

  ctx.restore();

  // مینیمپ ساده
  const mw = 190, mh = 130;
  const mx = W - mw - 18;
  const my = 18;
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  roundRect(ctx, mx, my, mw, mh, 14);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.15)';
  ctx.strokeRect(mx, my, mw, mh);

  const sx = mw / world.width;
  const sy = mh / world.height;
  for (const b of world.buildings.slice(0, 350)) {
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(mx + b.x * sx, my + b.y * sy, Math.max(1, b.w * sx), Math.max(1, b.h * sy));
  }
  for (const c of world.coins) {
    if (c.taken) continue;
    ctx.fillStyle = '#ffd54a';
    ctx.fillRect(mx + c.x * sx, my + c.y * sy, 2, 2);
  }
  ctx.fillStyle = '#ff3b30';
  ctx.beginPath();
  ctx.arc(mx + car.x * sx, my + car.y * sy, 3.5, 0, Math.PI * 2);
  ctx.fill();
}

function roundRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

let last = performance.now();

function loop(now) {
  const dt = Math.min(0.033, (now - last) / 1000);
  last = now;
  update(dt);

  const camX = car.x;
  const camY = car.y;

  drawWorld(camX, camY);

  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
