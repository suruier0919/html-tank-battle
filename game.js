const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

const TILE_SIZE = 40;
const COLS = canvas.width / TILE_SIZE;
const ROWS = canvas.height / TILE_SIZE;

const TILE = {
    EMPTY: 0,
    BRICK: 1,
    STEEL: 2,
    GRASS: 3
};

const DIRECTION = {
    UP: 0,
    RIGHT: 1,
    DOWN: 2,
    LEFT: 3
};

const DIR_VECTORS = [
    { x: 0, y: -1 },
    { x: 1, y: 0 },
    { x: 0, y: 1 },
    { x: -1, y: 0 }
];

let gameLoopId;
let lastTime = 0;
let gameState = 'playing'; // playing, gameover, victory

const keys = {};

const player = {
    x: 0,
    y: 0,
    width: 34,
    height: 34,
    speed: 120,
    direction: DIRECTION.UP,
    color: '#ffd700',
    lives: 3,
    canShoot: true,
    shootCooldown: 0.35,
    shootTimer: 0,
    moveTimer: 0,
    invincible: 0
};

let enemies = [];
let bullets = [];
let particles = [];
let map = [];
let score = 0;
let level = 1;
let enemySpawnTimer = 0;
let enemySpawnInterval = 3;
let maxEnemies = 3;
let enemiesKilled = 0;
let enemiesToKill = 10;

const levelMaps = [
    [
        "####################",
        "#..................#",
        "#.##.###..###.##...#",
        "#.#..............#..#",
        "#.....####..####....#",
        "#..#............#...#",
        "#..#.##########.#...#",
        "#...................#",
        "#..####..##..####...#",
        "#...................#",
        "#..#............#...#",
        "#..#.##########.#...#",
        "#.....####..####....#",
        "#.#..............#..#",
        "#.##.###..###.##...#",
        "#..................#",
        "####################"
    ]
];

function createMap(levelIndex) {
    map = [];
    const layout = levelMaps[(levelIndex - 1) % levelMaps.length];
    for (let r = 0; r < ROWS; r++) {
        const row = [];
        for (let c = 0; c < COLS; c++) {
            const ch = layout[r] ? layout[r][c] : '.';
            if (ch === '#') row.push(TILE.BRICK);
            else if (ch === '@') row.push(TILE.STEEL);
            else if (ch === '*') row.push(TILE.GRASS);
            else row.push(TILE.EMPTY);
        }
        map.push(row);
    }
}

function resetPlayer() {
    player.x = TILE_SIZE * 1 + 3;
    player.y = TILE_SIZE * (ROWS - 2) + 3;
    player.direction = DIRECTION.UP;
    player.shootTimer = 0;
    player.invincible = 1.5;
}

function spawnEnemy() {
    if (enemies.length >= maxEnemies) return;

    const spawnPoints = [
        { x: TILE_SIZE * (COLS - 2) + 3, y: TILE_SIZE + 3 },
        { x: TILE_SIZE * (COLS - 2) + 3, y: TILE_SIZE * 2 + 3 },
        { x: TILE_SIZE * (COLS - 3) + 3, y: TILE_SIZE + 3 }
    ];

    const point = spawnPoints[Math.floor(Math.random() * spawnPoints.length)];

    const enemy = {
        x: point.x,
        y: point.y,
        width: 34,
        height: 34,
        speed: 70 + level * 5,
        direction: DIRECTION.LEFT,
        color: '#ff4d4d',
        canShoot: true,
        shootCooldown: 1.2 - level * 0.05,
        shootTimer: Math.random() * 1,
        moveTimer: 0,
        changeDirTimer: 0,
        type: Math.random() > 0.7 ? 'fast' : 'normal'
    };

    if (enemy.type === 'fast') {
        enemy.speed = 100 + level * 8;
        enemy.color = '#ff884d';
    }

    enemies.push(enemy);
}

function initGame() {
    score = 0;
    level = 1;
    player.lives = 3;
    startLevel();
}

function startLevel() {
    createMap(level);
    resetPlayer();
    enemies = [];
    bullets = [];
    particles = [];
    enemiesKilled = 0;
    enemiesToKill = 8 + level * 2;
    maxEnemies = Math.min(2 + level, 5);
    enemySpawnInterval = Math.max(1.5, 3 - level * 0.2);
    enemySpawnTimer = 0;
    gameState = 'playing';
    updateUI();
    hideMessage();
}

function updateUI() {
    document.getElementById('lives').textContent = player.lives;
    document.getElementById('score').textContent = score;
    document.getElementById('level').textContent = level;
}

function showMessage(text, subtext = '') {
    const msg = document.getElementById('message');
    msg.innerHTML = `<div>${text}</div>${subtext ? `<div style="font-size:1rem;margin-top:10px;color:#aaa">${subtext}</div>` : ''}`;
    msg.classList.remove('hidden');
}

function hideMessage() {
    document.getElementById('message').classList.add('hidden');
}

function rectIntersect(r1, r2) {
    return !(r2.x > r1.x + r1.width ||
             r2.x + r2.width < r1.x ||
             r2.y > r1.y + r1.height ||
             r2.y + r2.height < r1.y);
}

function getTileAtPixel(x, y) {
    const c = Math.floor(x / TILE_SIZE);
    const r = Math.floor(y / TILE_SIZE);
    if (r < 0 || r >= ROWS || c < 0 || c >= COLS) return TILE.STEEL;
    return map[r][c];
}

function canMove(rect) {
    if (rect.x < 0 || rect.x + rect.width > canvas.width ||
        rect.y < 0 || rect.y + rect.height > canvas.height) {
        return false;
    }

    const corners = [
        { x: rect.x, y: rect.y },
        { x: rect.x + rect.width, y: rect.y },
        { x: rect.x, y: rect.y + rect.height },
        { x: rect.x + rect.width, y: rect.y + rect.height }
    ];

    for (const p of corners) {
        const tile = getTileAtPixel(p.x, p.y);
        if (tile === TILE.BRICK || tile === TILE.STEEL) return false;
    }

    return true;
}

function moveTank(tank, dt) {
    const vec = DIR_VECTORS[tank.direction];
    const newRect = {
        x: tank.x + vec.x * tank.speed * dt,
        y: tank.y + vec.y * tank.speed * dt,
        width: tank.width,
        height: tank.height
    };

    if (canMove(newRect)) {
        tank.x = newRect.x;
        tank.y = newRect.y;
        return true;
    }
    return false;
}

function alignToTile(tank) {
    const size = tank.width;
    const offset = (TILE_SIZE - size) / 2;
    const c = Math.round((tank.x - offset) / TILE_SIZE);
    const r = Math.round((tank.y - offset) / TILE_SIZE);
    return {
        x: c * TILE_SIZE + offset,
        y: r * TILE_SIZE + offset
    };
}

function shoot(tank, isPlayer) {
    const size = 6;
    const offset = (tank.width - size) / 2;
    const vec = DIR_VECTORS[tank.direction];
    const speed = isPlayer ? 280 : 220;
    const spawnOffset = tank.width / 2 + 4;

    bullets.push({
        x: tank.x + offset + vec.x * spawnOffset,
        y: tank.y + offset + vec.y * spawnOffset,
        width: size,
        height: size,
        vx: vec.x * speed,
        vy: vec.y * speed,
        isPlayer: isPlayer,
        color: isPlayer ? '#00ff88' : '#ff6666'
    });
}

function createExplosion(x, y, color, count = 12) {
    for (let i = 0; i < count; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 30 + Math.random() * 80;
        particles.push({
            x: x,
            y: y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            life: 0.3 + Math.random() * 0.3,
            color: color,
            size: 2 + Math.random() * 3
        });
    }
}

function update(dt) {
    if (gameState !== 'playing') return;

    // Player shoot cooldown
    if (player.shootTimer > 0) player.shootTimer -= dt;
    if (player.invincible > 0) player.invincible -= dt;

    // Player movement
    let moved = false;
    if (keys['w'] || keys['arrowup']) {
        player.direction = DIRECTION.UP;
        moved = moveTank(player, dt);
    } else if (keys['s'] || keys['arrowdown']) {
        player.direction = DIRECTION.DOWN;
        moved = moveTank(player, dt);
    } else if (keys['a'] || keys['arrowleft']) {
        player.direction = DIRECTION.LEFT;
        moved = moveTank(player, dt);
    } else if (keys['d'] || keys['arrowright']) {
        player.direction = DIRECTION.RIGHT;
        moved = moveTank(player, dt);
    }

    // Player shoot
    if ((keys[' '] || keys['j']) && player.shootTimer <= 0) {
        shoot(player, true);
        player.shootTimer = player.shootCooldown;
    }

    // Enemy spawn
    enemySpawnTimer -= dt;
    if (enemySpawnTimer <= 0 && enemies.length < maxEnemies && enemiesKilled + enemies.length < enemiesToKill) {
        spawnEnemy();
        enemySpawnTimer = enemySpawnInterval;
    }

    // Enemy AI
    enemies.forEach(enemy => {
        enemy.shootTimer -= dt;
        enemy.changeDirTimer -= dt;

        if (enemy.changeDirTimer <= 0) {
            // Try to move towards player sometimes
            if (Math.random() > 0.4) {
                const dx = player.x - enemy.x;
                const dy = player.y - enemy.y;
                if (Math.abs(dx) > Math.abs(dy)) {
                    enemy.direction = dx > 0 ? DIRECTION.RIGHT : DIRECTION.LEFT;
                } else {
                    enemy.direction = dy > 0 ? DIRECTION.DOWN : DIRECTION.UP;
                }
            } else {
                enemy.direction = Math.floor(Math.random() * 4);
            }
            enemy.changeDirTimer = 0.8 + Math.random() * 1.2;
        }

        if (!moveTank(enemy, dt)) {
            enemy.direction = Math.floor(Math.random() * 4);
        }

        if (enemy.shootTimer <= 0) {
            shoot(enemy, false);
            enemy.shootTimer = enemy.shootCooldown;
        }
    });

    // Bullets
    for (let i = bullets.length - 1; i >= 0; i--) {
        const b = bullets[i];
        b.x += b.vx * dt;
        b.y += b.vy * dt;

        // Out of bounds
        if (b.x < 0 || b.x > canvas.width || b.y < 0 || b.y > canvas.height) {
            bullets.splice(i, 1);
            continue;
        }

        // Wall collision
        const corners = [
            { x: b.x, y: b.y },
            { x: b.x + b.width, y: b.y },
            { x: b.x, y: b.y + b.height },
            { x: b.x + b.width, y: b.y + b.height }
        ];

        let hitWall = false;
        for (const p of corners) {
            const c = Math.floor(p.x / TILE_SIZE);
            const r = Math.floor(p.y / TILE_SIZE);
            if (r >= 0 && r < ROWS && c >= 0 && c < COLS) {
                const tile = map[r][c];
                if (tile === TILE.BRICK) {
                    map[r][c] = TILE.EMPTY;
                    createExplosion(c * TILE_SIZE + TILE_SIZE / 2, r * TILE_SIZE + TILE_SIZE / 2, '#d4a373', 8);
                    hitWall = true;
                    break;
                } else if (tile === TILE.STEEL) {
                    createExplosion(b.x, b.y, '#888', 4);
                    hitWall = true;
                    break;
                }
            }
        }

        if (hitWall) {
            bullets.splice(i, 1);
            continue;
        }

        // Tank collision
        const bulletRect = { x: b.x, y: b.y, width: b.width, height: b.height };

        if (b.isPlayer) {
            for (let j = enemies.length - 1; j >= 0; j--) {
                const e = enemies[j];
                const enemyRect = { x: e.x, y: e.y, width: e.width, height: e.height };
                if (rectIntersect(bulletRect, enemyRect)) {
                    createExplosion(e.x + e.width / 2, e.y + e.height / 2, e.color, 20);
                    enemies.splice(j, 1);
                    bullets.splice(i, 1);
                    score += e.type === 'fast' ? 30 : 20;
                    enemiesKilled++;
                    updateUI();
                    break;
                }
            }
        } else {
            if (player.invincible <= 0) {
                const playerRect = { x: player.x, y: player.y, width: player.width, height: player.height };
                if (rectIntersect(bulletRect, playerRect)) {
                    createExplosion(player.x + player.width / 2, player.y + player.height / 2, player.color, 25);
                    bullets.splice(i, 1);
                    player.lives--;
                    updateUI();
                    if (player.lives <= 0) {
                        gameState = 'gameover';
                        showMessage('💥 游戏结束', `最终得分: ${score} &nbsp;|&nbsp; 按 R 重新开始`);
                    } else {
                        resetPlayer();
                    }
                }
            }
        }
    }

    // Particles
    for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.life -= dt;
        if (p.life <= 0) particles.splice(i, 1);
    }

    // Level complete
    if (enemiesKilled >= enemiesToKill && enemies.length === 0) {
        level++;
        showMessage(`🎉 第 ${level - 1} 关完成!`, '准备进入下一关...');
        setTimeout(() => {
            startLevel();
        }, 1500);
    }
}

function drawTank(tank, isPlayer) {
    const cx = tank.x + tank.width / 2;
    const cy = tank.y + tank.height / 2;
    const half = tank.width / 2;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(tank.direction * Math.PI / 2);

    // Body
    ctx.fillStyle = tank.color;
    ctx.fillRect(-half + 2, -half + 2, tank.width - 4, tank.height - 4);

    // Tracks
    ctx.fillStyle = isPlayer ? '#333' : '#2a2a2a';
    ctx.fillRect(-half, -half, 6, tank.height);
    ctx.fillRect(half - 6, -half, 6, tank.height);

    // Turret
    ctx.fillStyle = isPlayer ? '#555' : '#444';
    ctx.beginPath();
    ctx.arc(0, 0, 8, 0, Math.PI * 2);
    ctx.fill();

    // Barrel
    ctx.fillStyle = isPlayer ? '#777' : '#666';
    ctx.fillRect(0, -3, half - 2, 6);

    ctx.restore();

    // Invincible blink
    if (isPlayer && player.invincible > 0 && Math.floor(player.invincible * 10) % 2 === 0) {
        ctx.globalAlpha = 0.5;
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(cx, cy, half + 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
    }
}

function draw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Map
    for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
            const tile = map[r][c];
            const x = c * TILE_SIZE;
            const y = r * TILE_SIZE;
            if (tile === TILE.BRICK) {
                ctx.fillStyle = '#d4a373';
                ctx.fillRect(x + 1, y + 1, TILE_SIZE - 2, TILE_SIZE - 2);
                ctx.strokeStyle = '#b08968';
                ctx.strokeRect(x + 1, y + 1, TILE_SIZE - 2, TILE_SIZE - 2);
            } else if (tile === TILE.STEEL) {
                ctx.fillStyle = '#888';
                ctx.fillRect(x + 1, y + 1, TILE_SIZE - 2, TILE_SIZE - 2);
                ctx.strokeStyle = '#666';
                ctx.strokeRect(x + 1, y + 1, TILE_SIZE - 2, TILE_SIZE - 2);
            } else if (tile === TILE.GRASS) {
                ctx.fillStyle = 'rgba(0, 255, 0, 0.2)';
                ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
            }
        }
    }

    // Tanks
    enemies.forEach(e => drawTank(e, false));
    drawTank(player, true);

    // Bullets
    bullets.forEach(b => {
        ctx.fillStyle = b.color;
        ctx.shadowColor = b.color;
        ctx.shadowBlur = 8;
        ctx.fillRect(b.x, b.y, b.width, b.height);
        ctx.shadowBlur = 0;
    });

    // Particles
    particles.forEach(p => {
        ctx.globalAlpha = p.life / 0.6;
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x, p.y, p.size, p.size);
    });
    ctx.globalAlpha = 1;
}

function gameLoop(timestamp) {
    const dt = Math.min((timestamp - lastTime) / 1000, 0.05);
    lastTime = timestamp;

    update(dt);
    draw();

    gameLoopId = requestAnimationFrame(gameLoop);
}

window.addEventListener('keydown', e => {
    keys[e.key.toLowerCase()] = true;

    if (e.key.toLowerCase() === 'r') {
        if (gameState === 'gameover' || gameState === 'victory') {
            initGame();
        }
    }
});

window.addEventListener('keyup', e => {
    keys[e.key.toLowerCase()] = false;
});

initGame();
lastTime = performance.now();
gameLoopId = requestAnimationFrame(gameLoop);
