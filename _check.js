
(function() {
    // ==================== CONSTANTS ====================
    const CELL = 40;
    const COLS = 13, ROWS = 13;
    const GAME_W = COLS * CELL, GAME_H = ROWS * CELL;
    const HUD_W = 150;
    const CANVAS_W = GAME_W + HUD_W, CANVAS_H = GAME_H;

    const TILE_EMPTY = 0, TILE_BRICK = 1, TILE_STEEL = 2;
    const DIR_UP = 0, DIR_RIGHT = 1, DIR_DOWN = 2, DIR_LEFT = 3;

    const TANK_SIZE = 32, TANK_HALF = TANK_SIZE / 2;
    const TANK_SPEED = 130;
    const BULLET_SPEED = 340;
    const BULLET_R = 4;
    const SHOOT_CD = 0.42;
    const INVULN_TIME = 2.0;
    const MAX_ENEMIES = 4;
    const BASE_ENEMIES = 10;
    const ENEMY_INC = 5;
    const SPAWN_INT = 3.5;
    const WAVE_PAUSE = 2.0;

    const SPAWN_POINTS = [
        { col: 0, row: 0 }, { col: 6, row: 0 }, { col: 12, row: 0 }
    ];

    const MAP_TEMPLATE = [
        [0,0,0,0,0,0,0,0,0,0,0,0,0],
        [0,1,0,0,1,0,0,0,1,0,0,1,0],
        [0,1,0,0,1,0,2,0,1,0,0,1,0],
        [0,0,0,1,0,0,0,0,0,1,0,0,0],
        [0,0,1,0,0,1,0,1,0,0,1,0,0],
        [0,0,1,0,0,0,0,0,0,0,1,0,0],
        [0,0,0,0,1,0,2,0,1,0,0,0,0],
        [0,0,0,0,1,0,0,0,1,0,0,0,0],
        [0,0,1,0,0,0,0,0,0,0,1,0,0],
        [0,0,1,0,0,1,0,1,0,0,1,0,0],
        [0,0,0,1,0,0,0,0,0,1,0,0,0],
        [0,1,0,0,1,0,0,0,1,0,0,1,0],
        [0,0,0,0,1,0,0,0,1,0,0,0,0],
    ];


    // ==================== BACKGROUND MUSIC ====================
    let audioCtx = null;
    let musicGain = null;
    let musicPlaying = false;

    function initAudio() {
        if (audioCtx) return;
        audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        musicGain = audioCtx.createGain();
        musicGain.gain.value = 0.08;
        musicGain.connect(audioCtx.destination);
    }

    function playNote(freq, startTime, duration, vol) {
        var osc = audioCtx.createOscillator();
        var g = audioCtx.createGain();
        osc.type = 'triangle';
        osc.frequency.value = freq;
        g.gain.setValueAtTime(0, startTime);
        g.gain.linearRampToValueAtTime(vol, startTime + 0.02);
        g.gain.linearRampToValueAtTime(0, startTime + duration);
        osc.connect(g);
        g.connect(musicGain);
        osc.start(startTime);
        osc.stop(startTime + duration + 0.05);
    }

    // Pentatonic melody: C4 D4 E4 G4 A4 C5
    var melody = [
        262, 294, 330, 392, 440, 523, 440, 392, 330, 294,
        330, 392, 440, 523, 440, 392, 330, 294, 262, 294,
        330, 294, 262, 294, 330, 392, 330, 294, 262, 262,
        330, 392, 440, 523, 587, 523, 440, 392, 330, 294
    ];
    var noteLen = 0.22;

    function playMelodyLoop() {
        if (!musicPlaying || !audioCtx) return;
        var now = audioCtx.currentTime;
        for (var i = 0; i < melody.length; i++) {
            playNote(melody[i], now + i * noteLen, noteLen * 0.85, 0.7);
        }
        var totalDur = melody.length * noteLen;
        setTimeout(playMelodyLoop, totalDur * 1000 - 100);
    }

    // Bass drone
    var bassNotes = [131, 131, 165, 165, 131, 131, 165, 165];
    var bassLen = melody.length * noteLen / bassNotes.length;

    function playBassLoop() {
        if (!musicPlaying || !audioCtx) return;
        var now = audioCtx.currentTime;
        for (var i = 0; i < bassNotes.length; i++) {
            playNote(bassNotes[i], now + i * bassLen, bassLen * 0.95, 0.5);
        }
        var totalDur = bassNotes.length * bassLen;
        setTimeout(playBassLoop, totalDur * 1000 - 100);
    }

    function startMusic() {
        initAudio();
        if (!musicPlaying) {
            musicPlaying = true;
            playMelodyLoop();
            playBassLoop();
        }
    }

    function stopMusic() {
        musicPlaying = false;
    }

    // ==================== CANVAS SETUP ====================
    const canvas = document.getElementById('game');
    const ctx = canvas.getContext('2d');
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = CANVAS_W * dpr;
    canvas.height = CANVAS_H * dpr;
    canvas.style.width = CANVAS_W + 'px';
    canvas.style.height = CANVAS_H + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;

    // ==================== GAME STATE ====================
    let map, player, enemies, bullets, particles, keys;
    let score, lives, wave, enemiesRemaining, enemiesSpawned, spawnTimer, waveTimer;
    let gameState, lastTime;

    // ==================== HELPERS ====================
    function rand(min, max) { return min + Math.random() * (max - min); }
    function randInt(min, max) { return Math.floor(rand(min, max + 1)); }

    function tileAt(px, py) {
        var col = Math.floor(px / CELL), row = Math.floor(py / CELL);
        if (col < 0 || col >= COLS || row < 0 || row >= ROWS) return TILE_STEEL;
        return map[row][col];
    }

    function tankHitsWall(tx, ty) {
        var l = tx - TANK_HALF, r = tx + TANK_HALF;
        var t = ty - TANK_HALF, b = ty + TANK_HALF;
        return tileAt(l, t) !== TILE_EMPTY || tileAt(r, t) !== TILE_EMPTY ||
               tileAt(l, b) !== TILE_EMPTY || tileAt(r, b) !== TILE_EMPTY;
    }

    function tankHitsTank(tx, ty, skip) {
        var all = enemies.slice();
        if (player && player !== skip) all.push(player);
        for (var i = 0; i < all.length; i++) {
            if (all[i] === skip) continue;
            if (Math.abs(tx - all[i].x) < TANK_SIZE && Math.abs(ty - all[i].y) < TANK_SIZE) return true;
        }
        return false;
    }

    function spawnClear(col, row) {
        var cx = col * CELL + CELL / 2, cy = row * CELL + CELL / 2;
        if (tankHitsWall(cx, cy) || tankHitsTank(cx, cy, null)) return false;
        return true;
    }

    function bulletHitsTank(bx, by, tank) {
        return Math.abs(bx - tank.x) < TANK_HALF + BULLET_R &&
               Math.abs(by - tank.y) < TANK_HALF + BULLET_R;
    }

    // ==================== FACTORIES ====================
    function makeTank(col, row, dir, isPlayer) {
        return {
            x: col * CELL + CELL / 2, y: row * CELL + CELL / 2, dir: dir,
            isPlayer: isPlayer, alive: true,
            bodyC: isPlayer ? '#388E3C' : '#B71C1C',
            treadC: isPlayer ? '#1B5E20' : '#7F0000',
            turretC: isPlayer ? '#4CAF50' : '#E53935',
            barrelC: isPlayer ? '#1B5E20' : '#4A0000',
            shootCd: 0, dirTimer: rand(0.8, 2.5), invuln: isPlayer ? 0 : 0,
        };
    }

    function makeBullet(tank) {
        var bx = tank.x, by = tank.y, off = TANK_HALF + BULLET_R + 2;
        switch (tank.dir) {
            case DIR_UP: by -= off; break;
            case DIR_DOWN: by += off; break;
            case DIR_LEFT: bx -= off; break;
            case DIR_RIGHT: bx += off; break;
        }
        return { x: bx, y: by, dir: tank.dir, fromPlayer: tank.isPlayer, alive: true };
    }

    // ==================== PARTICLES ====================
    function spawnParticles(x, y, n) {
        for (var i = 0; i < n; i++) {
            var a = rand(0, Math.PI * 2), s = rand(50, 220);
            particles.push({
                x: x, y: y, vx: Math.cos(a) * s, vy: Math.sin(a) * s,
                life: rand(0.3, 0.7), maxL: 0,
                color: ['#FF6B35','#FFD700','#FF4500','#FFA500','#FFE082'][randInt(0,4)],
                size: rand(2, 6),
            });
            particles[particles.length - 1].maxL = particles[particles.length - 1].life;
        }
    }

    function updateParticles(dt) {
        for (var i = 0; i < particles.length; i++) {
            var p = particles[i];
            p.x += p.vx * dt; p.y += p.vy * dt;
            p.vx *= 0.97; p.vy *= 0.97;
            p.life -= dt;
        }
        particles = particles.filter(function(p) { return p.life > 0; });
    }

    function drawParticles() {
        for (var i = 0; i < particles.length; i++) {
            var p = particles[i], a = p.life / p.maxL;
            ctx.globalAlpha = a;
            ctx.fillStyle = p.color;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size * a, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.globalAlpha = 1;
    }

    // ==================== GAME INIT ====================
    function resetGame() {
        map = MAP_TEMPLATE.map(function(r) { return r.slice(); });
        player = makeTank(6, 12, DIR_UP, true);
        enemies = [];
        bullets = [];
        particles = [];
        keys = {};
        score = 0;
        lives = 3;
        wave = 1;
        enemiesRemaining = BASE_ENEMIES;
        enemiesSpawned = 0;
        spawnTimer = 1.2;
        waveTimer = 0;
        gameState = 'playing';
        startMusic();
    }

    function startWave() {
        wave++;
        enemiesRemaining = BASE_ENEMIES + (wave - 1) * ENEMY_INC;
        enemiesSpawned = 0;
        spawnTimer = 1.0;
        waveTimer = WAVE_PAUSE;
        bullets = bullets.filter(function(b) { return b.fromPlayer; });
    }

    function spawnEnemy() {
        var pts = SPAWN_POINTS.slice().sort(function() { return Math.random() - 0.5; });
        for (var i = 0; i < pts.length; i++) {
            if (spawnClear(pts[i].col, pts[i].row)) {
                enemies.push(makeTank(pts[i].col, pts[i].row, DIR_DOWN, false));
                enemiesSpawned++;
                return;
            }
        }
    }

    function killEnemy(enemy) {
        spawnParticles(enemy.x, enemy.y, 14);
        score += 100;
        enemiesRemaining--;
        enemy.alive = false;
    }

    function hitPlayer() {
        if (player.invuln > 0) return;
        spawnParticles(player.x, player.y, 10);
        lives--;
        if (lives <= 0) {
            player.alive = false;
            stopMusic();
            gameState = 'gameover';
        } else {
            player.invuln = INVULN_TIME;
            player.x = 6 * CELL + CELL / 2;
            player.y = 12 * CELL + CELL / 2;
            player.dir = DIR_UP;
        }
    }

    // ==================== AI ====================
    function moveTank(tank, dt) {
        var s = TANK_SPEED * dt, nx = tank.x, ny = tank.y;
        switch (tank.dir) {
            case DIR_UP: ny -= s; break;
            case DIR_DOWN: ny += s; break;
            case DIR_LEFT: nx -= s; break;
            case DIR_RIGHT: nx += s; break;
        }
        nx = Math.max(TANK_HALF, Math.min(GAME_W - TANK_HALF, nx));
        ny = Math.max(TANK_HALF, Math.min(GAME_H - TANK_HALF, ny));
        var blocked = tankHitsWall(nx, ny);
        if (!tank.isPlayer) blocked = blocked || tankHitsTank(nx, ny, tank);
        if (!blocked) {
            tank.x = nx; tank.y = ny; return true;
        }
        return false;
    }

    function shootTank(tank) {
        if (tank.shootCd > 0) return;
        tank.shootCd = SHOOT_CD;
        bullets.push(makeBullet(tank));
    }

    function updateAI(enemy, dt) {
        // Direction
        enemy.dirTimer -= dt;
        if (enemy.dirTimer <= 0) {
            enemy.dirTimer = rand(0.6, 2.2);
            if (player && player.alive && Math.random() < 0.55) {
                var dx = player.x - enemy.x, dy = player.y - enemy.y;
                enemy.dir = Math.abs(dx) > Math.abs(dy)
                    ? (dx > 0 ? DIR_RIGHT : DIR_LEFT)
                    : (dy > 0 ? DIR_DOWN : DIR_UP);
            } else if (Math.random() < 0.4) {
                enemy.dir = DIR_DOWN;
            } else {
                enemy.dir = randInt(0, 3);
            }
        }
        if (!moveTank(enemy, dt)) {
            var dirs = [DIR_UP, DIR_RIGHT, DIR_DOWN, DIR_LEFT].filter(function(d) { return d !== enemy.dir; });
            enemy.dir = dirs[randInt(0, dirs.length - 1)];
            enemy.dirTimer = rand(0.2, 0.7);
        }
        // Shoot
        enemy.shootCd -= dt;
        if (enemy.shootCd <= 0 && player && player.alive) {
            enemy.shootCd = rand(0.7, 2.0);
            var dx = player.x - enemy.x, dy = player.y - enemy.y, th = TANK_SIZE * 1.2;
            var aligned = (enemy.dir === DIR_UP && dy < 0 && Math.abs(dx) < th) ||
                          (enemy.dir === DIR_DOWN && dy > 0 && Math.abs(dx) < th) ||
                          (enemy.dir === DIR_LEFT && dx < 0 && Math.abs(dy) < th) ||
                          (enemy.dir === DIR_RIGHT && dx > 0 && Math.abs(dy) < th);
            if (aligned && Math.random() < 0.65) shootTank(enemy);
        }
    }

    // ==================== UPDATE ====================
    function update(dt) {
        if (dt > 0.1) dt = 0.1;
        if (gameState !== 'playing') return;

        // Wave timer
        if (waveTimer > 0) { waveTimer -= dt; }

        // Spawn enemies
        var totalWave = BASE_ENEMIES + (wave - 1) * ENEMY_INC;
        if (waveTimer <= 0 && enemies.length < MAX_ENEMIES && enemiesSpawned < totalWave) {
            spawnTimer -= dt;
            if (spawnTimer <= 0) {
                spawnEnemy();
                spawnTimer = Math.max(2.0, SPAWN_INT - wave * 0.25);
            }
        }

        // Player
        if (player && player.alive) {
            player.shootCd = Math.max(0, player.shootCd - dt);
            player.invuln = Math.max(0, player.invuln - dt);
            if (keys['ArrowUp'] || keys['KeyW']) { player.dir = DIR_UP; moveTank(player, dt); }
            else if (keys['ArrowDown'] || keys['KeyS']) { player.dir = DIR_DOWN; moveTank(player, dt); }
            else if (keys['ArrowLeft'] || keys['KeyA']) { player.dir = DIR_LEFT; moveTank(player, dt); }
            else if (keys['ArrowRight'] || keys['KeyD']) { player.dir = DIR_RIGHT; moveTank(player, dt); }
            if (keys['Space'] || keys['KeyJ']) shootTank(player);
        }

        // Enemies
        for (var i = 0; i < enemies.length; i++) updateAI(enemies[i], dt);

        // Player-enemy collision (touching = game over)
        if (player && player.alive && player.invuln <= 0) {
            for (var i = 0; i < enemies.length; i++) {
                if (!enemies[i].alive) continue;
                if (Math.abs(player.x - enemies[i].x) < TANK_SIZE && Math.abs(player.y - enemies[i].y) < TANK_SIZE) {
                    spawnParticles(player.x, player.y, 14);
                    spawnParticles(enemies[i].x, enemies[i].y, 14);
                    player.alive = false;
                    enemies[i].alive = false;
                    lives = 0;
            stopMusic();
                    gameState = 'gameover';
                    break;
                }
            }
        }

        // Bullets
        for (var i = 0; i < bullets.length; i++) {
            var b = bullets[i], s = BULLET_SPEED * dt;
            switch (b.dir) {
                case DIR_UP: b.y -= s; break;
                case DIR_DOWN: b.y += s; break;
                case DIR_LEFT: b.x -= s; break;
                case DIR_RIGHT: b.x += s; break;
            }
        }

        // Bullet collisions
        for (var i = 0; i < bullets.length; i++) {
            var b = bullets[i];
            if (!b.alive) continue;
            // Out of bounds
            if (b.x < 0 || b.x >= GAME_W || b.y < 0 || b.y >= GAME_H) { b.alive = false; continue; }
            // Walls
            var t = tileAt(b.x, b.y);
            if (t === TILE_STEEL) { b.alive = false; spawnParticles(b.x, b.y, 4); continue; }
            if (t === TILE_BRICK) {
                b.alive = false;
                map[Math.floor(b.y / CELL)][Math.floor(b.x / CELL)] = TILE_EMPTY;
                spawnParticles(b.x, b.y, 6);
                continue;
            }
            // Tanks
            if (b.fromPlayer) {
                for (var j = 0; j < enemies.length; j++) {
                    if (!enemies[j].alive) continue;
                    if (bulletHitsTank(b.x, b.y, enemies[j])) { b.alive = false; killEnemy(enemies[j]); break; }
                }
            } else {
                if (player && player.alive && bulletHitsTank(b.x, b.y, player)) { b.alive = false; hitPlayer(); }
            }
        }

        bullets = bullets.filter(function(b) { return b.alive; });
        enemies = enemies.filter(function(e) { return e.alive; });

        // Wave complete
        if (enemiesRemaining <= 0 && enemies.length === 0 && waveTimer <= 0) startWave();

        updateParticles(dt);
    }

    // ==================== RENDER ====================
    function drawMap() {
        for (var row = 0; row < ROWS; row++) {
            for (var col = 0; col < COLS; col++) {
                var x = col * CELL, y = row * CELL, tile = map[row][col];
                ctx.fillStyle = '#151525';
                ctx.fillRect(x, y, CELL, CELL);
                if (tile === TILE_BRICK) {
                    ctx.fillStyle = '#b5651d';
                    ctx.fillRect(x, y, CELL, CELL);
                    ctx.strokeStyle = '#8b4513'; ctx.lineWidth = 1;
                    for (var i = 1; i < 4; i++) {
                        ctx.beginPath(); ctx.moveTo(x, y + i * 10); ctx.lineTo(x + CELL, y + i * 10); ctx.stroke();
                    }
                    ctx.beginPath(); ctx.moveTo(x + CELL/2, y); ctx.lineTo(x + CELL/2, y + 10); ctx.stroke();
                    ctx.beginPath(); ctx.moveTo(x + CELL*0.25, y + 20); ctx.lineTo(x + CELL*0.25, y + 30); ctx.stroke();
                    ctx.beginPath(); ctx.moveTo(x + CELL*0.75, y + 20); ctx.lineTo(x + CELL*0.75, y + 30); ctx.stroke();
                } else if (tile === TILE_STEEL) {
                    ctx.fillStyle = '#8899a0';
                    ctx.fillRect(x, y, CELL, CELL);
                    ctx.fillStyle = '#6b7b82';
                    ctx.fillRect(x + 2, y + 2, CELL - 4, CELL - 4);
                    ctx.fillStyle = '#bcc7cc';
                    ctx.fillRect(x + CELL/2 - 3, y + CELL/2 - 3, 6, 6);
                }
                ctx.strokeStyle = '#1a1a30'; ctx.lineWidth = 0.5;
                ctx.strokeRect(x, y, CELL, CELL);
            }
        }
    }

    function drawTank(tank) {
        if (tank.invuln > 0 && tank.isPlayer) {
            if (Math.sin(tank.invuln * 18) < 0) return; // flash
        }
        ctx.save();
        ctx.translate(tank.x, tank.y);
        ctx.rotate([0, Math.PI/2, Math.PI, -Math.PI/2][tank.dir]);

        var h = TANK_HALF;
        // Treads
        ctx.fillStyle = tank.treadC;
        ctx.fillRect(-h, -h + 3, 7, TANK_SIZE - 6);
        ctx.fillRect(h - 7, -h + 3, 7, TANK_SIZE - 6);
        ctx.strokeStyle = '#000'; ctx.lineWidth = 1;
        for (var i = -h + 6; i < h; i += 6) {
            ctx.beginPath(); ctx.moveTo(-h + 1, i); ctx.lineTo(-h + 6, i); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(h - 6, i); ctx.lineTo(h - 1, i); ctx.stroke();
        }
        // Body
        ctx.fillStyle = tank.bodyC;
        ctx.fillRect(-h + 7, -h, TANK_SIZE - 14, TANK_SIZE);
        // Turret
        ctx.fillStyle = tank.turretC;
        ctx.beginPath(); ctx.arc(0, 0, h * 0.5, 0, Math.PI * 2); ctx.fill();
        // Barrel
        ctx.fillStyle = tank.barrelC;
        ctx.fillRect(-3, -h - 6, 6, h + 6);
        ctx.fillStyle = tank.turretC;
        ctx.fillRect(-4, -h - 6, 8, 4);

        ctx.restore();
    }

    function drawBullet(b) {
        ctx.fillStyle = b.fromPlayer ? '#FFEB3B' : '#FF5252';
        ctx.beginPath(); ctx.arc(b.x, b.y, BULLET_R, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = b.fromPlayer ? 'rgba(255,235,59,0.35)' : 'rgba(255,82,82,0.35)';
        ctx.beginPath(); ctx.arc(b.x, b.y, BULLET_R + 3, 0, Math.PI * 2); ctx.fill();
    }

    function drawHUD() {
        var x = GAME_W;
        ctx.fillStyle = '#0d0d1a'; ctx.fillRect(x, 0, HUD_W, CANVAS_H);
        ctx.strokeStyle = '#2a2a40'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, CANVAS_H); ctx.stroke();
        ctx.textAlign = 'center';

        var items = [
            { y: 38, label: 'SCORE', val: score, color: '#FFD700' },
            { y: 95, label: 'LIVES', val: lives, color: '#4CAF50' },
            { y: 155, label: 'WAVE', val: wave, color: '#E0E0E0' },
            { y: 215, label: 'ENEMIES', val: enemiesRemaining + enemies.length, color: '#E53935' },
        ];
        for (var i = 0; i < items.length; i++) {
            var it = items[i];
            ctx.fillStyle = '#666'; ctx.font = '11px "Courier New", monospace';
            ctx.fillText(it.label, x + HUD_W/2, it.y);
            ctx.fillStyle = it.color; ctx.font = 'bold 22px "Courier New", monospace';
            ctx.fillText(String(it.val), x + HUD_W/2, it.y + 26);
        }

        // Controls
        ctx.fillStyle = '#444'; ctx.font = '9px "Courier New", monospace';
        var cy = CANVAS_H - 105;
        ctx.fillText('CONTROLS', x + HUD_W/2, cy);
        ctx.fillText('WASD / Arrows', x + HUD_W/2, cy + 16);
        ctx.fillText('Move', x + HUD_W/2, cy + 28);
        ctx.fillText('Space / J', x + HUD_W/2, cy + 48);
        ctx.fillText('Shoot', x + HUD_W/2, cy + 60);
    }

    function drawOverlay(msg, sub, blinkText) {
        ctx.fillStyle = 'rgba(0,0,0,0.78)'; ctx.fillRect(0, 0, GAME_W, GAME_H);
        ctx.textAlign = 'center';
        ctx.fillStyle = '#FFD700';
        ctx.font = 'bold 34px SimHei, "Courier New", monospace';
        ctx.fillText(msg, GAME_W/2, GAME_H/2 - 15);
        ctx.fillStyle = '#aaa'; ctx.font = '15px "Courier New", monospace';
        ctx.fillText(sub, GAME_W/2, GAME_H/2 + 20);
        if (blinkText && Math.sin(Date.now() / 500) > 0) {
            ctx.fillStyle = '#fff'; ctx.font = '13px "Courier New", monospace';
            ctx.fillText(blinkText, GAME_W/2, GAME_H/2 + 55);
        }
    }

    function drawWaveBanner() {
        if (waveTimer <= 0) return;
        var a = Math.min(1, waveTimer / 1.0) * (waveTimer > WAVE_PAUSE - 0.5 ? (waveTimer - (WAVE_PAUSE - 0.5)) / 0.5 : 1);
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(255,255,255,' + a.toFixed(2) + ')';
        ctx.font = 'bold 28px SimHei, "Courier New", monospace';
        ctx.fillText('WAVE ' + wave, GAME_W/2, GAME_H/2);
    }

    function render() {
        ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
        ctx.fillStyle = '#0a0a12'; ctx.fillRect(0, 0, GAME_W, GAME_H);
        drawMap();
        drawParticles();

        for (var i = 0; i < bullets.length; i++) drawBullet(bullets[i]);

        // Sort tanks by Y for depth
        var tanks = enemies.slice();
        if (player && player.alive) tanks.push(player);
        tanks.sort(function(a, b) { return a.y - b.y; });
        for (var i = 0; i < tanks.length; i++) {
            if (tanks[i].alive) drawTank(tanks[i]);
        }

        drawHUD();
        drawWaveBanner();

        if (gameState === 'start') {
            drawOverlay('坦克大战', 'TANK BATTLE', 'Press ENTER to Start');
        } else if (gameState === 'gameover') {
            drawOverlay('游戏结束', 'Score: ' + score + '  |  Wave: ' + wave, 'Press R to Restart');
        }
    }

    // ==================== INPUT ====================
    window.addEventListener('keydown', function(e) {
        keys[e.code] = true;
        if (gameState === 'start' && e.code === 'Enter') resetGame();
        if (gameState === 'gameover' && e.code === 'KeyR') resetGame();
        if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].indexOf(e.code) >= 0) e.preventDefault();
    });
    window.addEventListener('keyup', function(e) { keys[e.code] = false; });

    // ==================== LOOP ====================
    function gameLoop(ts) {
        if (lastTime === 0) lastTime = ts;
        var dt = (ts - lastTime) / 1000;
        lastTime = ts;
        update(dt);
        render();
        requestAnimationFrame(gameLoop);
    }

    // ==================== START ====================
    resetGame();
    gameState = 'start';
    lastTime = 0;
    requestAnimationFrame(gameLoop);
})();
