/**
 * 🦆 CAZADOR DE PATOS ANTIGRAVEDAD
 * Developed for Chrome/Edge with MediaPipe Hands
 */

// --- CONFIGURATION ---
const CONFIG = {
    camera: { width: 640, height: 480 },
    game: {
        maxDucks: 3,
        gravity: -0.1, // Antigravity!
        colors: ['#FFEB3B', '#4DD0E1', '#E040FB'], // Duck colors per variety
        shotRadius: 50,
        reloadTime: 1000
    },
    levels: [
        { id: 1, speed: 2, spawnRate: 2000, color: '#FFEB3B' }, // Slow
        { id: 2, speed: 4, spawnRate: 1500, color: '#4DD0E1' }, // Medium
        { id: 3, speed: 7, spawnRate: 1000, color: '#E040FB' }  // Fast
    ]
};

// --- STATE ---
const state = {
    score: 0,
    level: 1,
    ducksCaught: 0,
    isPlaying: false,
    handPosition: { x: 0.5, y: 0.5 }, // Normalized 0-1
    isFist: false,
    lastFist: false,
    ducks: [],
    particles: [],
    lastShot: 0,
    crosshairAngle: 0
};

// --- DOM ELEMENTS ---
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
const videoElement = document.getElementById('input_video');
const uiScore = document.getElementById('score');
const uiLevel = document.getElementById('level');
const uiDucks = document.getElementById('ducks-count');
const uiStatus = document.getElementById('status-display');
const btnStart = document.getElementById('btn-start');
const btnNext = document.getElementById('btn-next-level');

// --- AUDIO SYSTEM (Synthesized) ---
const audioCtx = new (window.AudioContext || window.webkitAudioContext)();

function playSound(type) {
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const osc = audioCtx.createOscillator();
    const gainNode = audioCtx.createGain();
    osc.connect(gainNode);
    gainNode.connect(audioCtx.destination);

    const now = audioCtx.currentTime;

    if (type === 'shoot') {
        osc.type = 'square';
        osc.frequency.setValueAtTime(150, now);
        osc.frequency.exponentialRampToValueAtTime(0.01, now + 0.1);
        gainNode.gain.setValueAtTime(0.5, now);
        gainNode.gain.exponentialRampToValueAtTime(0.01, now + 0.1);
        osc.start(now);
        osc.stop(now + 0.1);
    } else if (type === 'hit') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(800, now);
        osc.frequency.linearRampToValueAtTime(1200, now + 0.1);
        gainNode.gain.setValueAtTime(0.3, now);
        gainNode.gain.linearRampToValueAtTime(0.01, now + 0.2);
        osc.start(now);
        osc.stop(now + 0.2);
    } else if (type === 'quack') {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(300, now);
        osc.frequency.linearRampToValueAtTime(200, now + 0.1);
        gainNode.gain.setValueAtTime(0.1, now);
        gainNode.gain.linearRampToValueAtTime(0, now + 0.2);
        osc.start(now);
        osc.stop(now + 0.2);
    }
}

// --- MEDIAPIPE HANDS SETUP ---
const hands = new Hands({
    locateFile: (file) => {
        return `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`;
    }
});

hands.setOptions({
    maxNumHands: 1,
    modelComplexity: 1,
    minDetectionConfidence: 0.7,
    minTrackingConfidence: 0.6
});

hands.onResults(onResults);

function onResults(results) {
    if (results.multiHandLandmarks && results.multiHandLandmarks.length > 0) {
        const landmarks = results.multiHandLandmarks[0];

        // 1. Get position from Index Finger Tip (Landmark 8) for precision
        // or Wrist (0) for general hand. Let's use Index Tip (8)
        state.handPosition.x = 1 - landmarks[8].x; // Mirror X
        state.handPosition.y = landmarks[8].y;

        // 2. Detect GESTURE (Fist vs Open)
        // Simple logic: Is Index Tip (8) below Index PIP (6)?
        // And consistent for other fingers?
        // Let's use a simpler check: Distance between Wrist(0) and Middle Tip(12).
        // If small -> Fist. If large -> Open.

        const wrist = landmarks[0];
        const tip = landmarks[12];
        const distance = Math.sqrt(Math.pow(wrist.x - tip.x, 2) + Math.pow(wrist.y - tip.y, 2));

        // Threshold needs tuning, usually around 0.2-0.3 for normalized coords
        const isFist = distance < 0.2; // Adjust if needed
        state.isFist = isFist;

        uiStatus.innerText = isFist ? "DISPARO ✊" : "APUNTANDO 🖐️";
        uiStatus.style.color = isFist ? "#FF5722" : "#4CAF50";

    } else {
        uiStatus.innerText = "Buscando mano...";
        uiStatus.style.color = "#fff";
    }
}

// Camera Setup
const camera = new Camera(videoElement, {
    onFrame: async () => {
        await hands.send({ image: videoElement });
    },
    width: CONFIG.camera.width,
    height: CONFIG.camera.height
});

// --- GAME LOGIC ---

class Duck {
    constructor(lvl) {
        this.reset(lvl);
    }

    reset(lvl) {
        const settings = CONFIG.levels[lvl - 1];
        this.size = 60;
        this.x = Math.random() * (canvas.width - this.size);
        this.y = canvas.height + 100; // Start below screen (Antigravity!)
        this.speedY = -(Math.random() * 2 + settings.speed);
        this.speedX = (Math.random() - 0.5) * settings.speed * 2;
        this.color = settings.color;
        this.active = true;
        this.wobble = Math.random() * Math.PI * 2;
        playSound('quack');
    }

    update() {
        if (!this.active) return;

        this.y += this.speedY; // Antigravity Up
        this.x += this.speedX + Math.sin(this.wobble) * 2;
        this.wobble += 0.1;

        // Bounce off walls
        if (this.x < 0 || this.x > canvas.width - this.size) this.speedX *= -1;

        // Reset if goes off top
        if (this.y < -100) {
            this.reset(state.level);
            // Penalty? No, just infinite spawn for now as per "Casual" vibe
        }
    }

    draw(ctx) {
        if (!this.active) return;

        ctx.save();
        ctx.translate(this.x, this.y);

        // Flip if moving left
        if (this.speedX < 0) ctx.scale(-1, 1);

        // Simple Duck Shape
        ctx.fillStyle = this.color;
        // Body
        ctx.beginPath();
        ctx.ellipse(0, 0, 30, 20, 0, 0, Math.PI * 2);
        ctx.fill();
        // Head
        ctx.beginPath();
        ctx.arc(20, -15, 15, 0, Math.PI * 2);
        ctx.fill();
        // Beak
        ctx.fillStyle = "#FF9800";
        ctx.beginPath();
        ctx.moveTo(30, -10);
        ctx.lineTo(45, -5);
        ctx.lineTo(30, 0);
        ctx.fill();
        // Wing
        ctx.fillStyle = "rgba(0,0,0,0.1)";
        ctx.beginPath();
        ctx.ellipse(-5, 5, 15, 10, -0.2, 0, Math.PI * 2);
        ctx.fill();
        // Eye
        ctx.fillStyle = "white";
        ctx.beginPath();
        ctx.arc(25, -18, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "black";
        ctx.beginPath();
        ctx.arc(27, -18, 2, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
    }

    checkHit(px, py) {
        if (!this.active) return false;
        // Simple circle collision
        const dx = px - this.x;
        const dy = py - this.y;
        if (Math.sqrt(dx * dx + dy * dy) < 50) {
            this.active = false;
            createExplosion(this.x, this.y, this.color);
            playSound('hit');
            return true;
        }
        return false;
    }
}

class Particle {
    constructor(x, y, color) {
        this.x = x;
        this.y = y;
        this.color = color;
        this.life = 1.0;
        this.vx = (Math.random() - 0.5) * 10;
        this.vy = (Math.random() - 0.5) * 10;
    }
    update() {
        this.x += this.vx;
        this.y += this.vy;
        this.life -= 0.05;
    }
    draw(ctx) {
        ctx.globalAlpha = Math.max(0, this.life);
        ctx.fillStyle = this.color;
        ctx.beginPath();
        ctx.arc(this.x, this.y, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
    }
}

function createExplosion(x, y, color) {
    for (let i = 0; i < 10; i++) {
        state.particles.push(new Particle(x, y, color));
    }
}

// --- MAIN LOOP ---

function initGame() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;

    // Create ducks
    for (let i = 0; i < CONFIG.game.maxDucks; i++) {
        state.ducks.push(new Duck(state.level));
    }

    requestAnimationFrame(gameLoop);
}

function gameLoop() {
    // 1. Clear
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    if (state.isPlaying) {
        // 2. Logic

        // Handle Hand Input
        const cursorX = state.handPosition.x * canvas.width;
        const cursorY = state.handPosition.y * canvas.height;

        // Check Shoot
        if (state.isFist && !state.lastFist) {
            // FIRE!
            playSound('shoot');
            state.crosshairAngle += 45; // Recoil visual

            // Check Hits
            let hit = false;
            state.ducks.forEach(duck => {
                if (duck.checkHit(cursorX, cursorY)) {
                    state.score += 100 * state.level;
                    state.ducksCaught++;
                    hit = true;
                    // Respawn logic
                    setTimeout(() => duck.reset(state.level), 1000);
                }
            });

            // Check Level Progress
            if (state.ducksCaught >= 5 * state.level) { // 5 ducks per level for demo
                levelComplete();
            }
        }
        state.lastFist = state.isFist;

        // Update Ducks
        state.ducks.forEach(duck => duck.update());

        // Update Particles
        state.particles.forEach((p, i) => {
            p.update();
            if (p.life <= 0) state.particles.splice(i, 1);
        });

        // 3. Draw

        // Clouds/Sky decorations could go here

        // Ducks
        state.ducks.forEach(duck => duck.draw(ctx));

        // Particles
        state.particles.forEach(p => p.draw(ctx));

        // Crosshair
        drawCrosshair(cursorX, cursorY);

        // UI Update
        uiScore.innerText = state.score.toString().padStart(4, '0');
        uiDucks.innerText = `${state.ducksCaught}/${5 * state.level}`;
    }

    requestAnimationFrame(gameLoop);
}

function drawCrosshair(x, y) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(state.crosshairAngle * Math.PI / 180);
    // Smooth recoil return
    state.crosshairAngle *= 0.8;

    ctx.strokeStyle = state.isFist ? "#FF5722" : "#fff";
    ctx.lineWidth = 3;

    // Circle
    ctx.beginPath();
    ctx.arc(0, 0, 30, 0, Math.PI * 2);
    ctx.stroke();

    // Cross
    ctx.beginPath();
    ctx.moveTo(-40, 0); ctx.lineTo(40, 0);
    ctx.moveTo(0, -40); ctx.lineTo(0, 40);
    ctx.stroke();

    // Dot
    ctx.fillStyle = "red";
    ctx.beginPath();
    ctx.arc(0, 0, 4, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
}

// --- FLOW CONTROL ---

function startGame() {
    camera.start();
    document.getElementById('tutorial-overlay').classList.add('hidden');
    state.isPlaying = true;
    state.ducksCaught = 0;
    uiLevel.innerText = state.level;
}

function levelComplete() {
    state.isPlaying = false;
    document.getElementById('level-complete-overlay').classList.remove('hidden');
    // Save score
    localStorage.setItem('duckHuntScore', state.score);
}

function nextLevel() {
    state.level++;
    if (state.level > 3) state.level = 1; // Loop or end

    // Increase difficulty logic handled in Duck loop by reading CONFIG

    state.ducksCaught = 0;
    state.ducks.forEach(d => d.reset(state.level));

    document.getElementById('level-complete-overlay').classList.add('hidden');
    state.isPlaying = true;
    uiLevel.innerText = state.level;
}

// Listeners
btnStart.addEventListener('click', () => {
    // Resume audio context if needed
    if (audioCtx.state === 'suspended') audioCtx.resume();
    startGame();
});

btnNext.addEventListener('click', nextLevel);

// Init
window.addEventListener('resize', () => {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
});
initGame();
