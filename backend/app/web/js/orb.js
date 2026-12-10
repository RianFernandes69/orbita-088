/* =========================================================
   ÓRBITA 088 — MISSION CONTROL
   V9.2.1 | Orb Energy Engine
   ========================================================= */

/* ==================== CONFIGURAÇÕES ==================== */

const CONFIG = Object.freeze({
    intensity: 1.65,
    speed: 1.3,

    centerX: 150,
    centerY: 130,

    planetRadius: 55,
    orbitRadiusX: 96,
    orbitRadiusY: 26,
    orbitRotation: (-35 * Math.PI) / 180,

    orbitDuration: 5500,
    particleCount: 15,
    trailCount: 9,

    desktopStars: 160,
    mobileStars: 85
});

const SVG_NS = 'http://www.w3.org/2000/svg';
const TWO_PI = Math.PI * 2;

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const mobileScreen = window.matchMedia('(max-width: 768px)');

/* ==================== ELEMENTOS ==================== */

const elements = {
    scene: document.getElementById('mission-orb'),
    stars: document.getElementById('star-field'),
    body: document.getElementById('orb-body'),
    aura: document.getElementById('orb-aura'),
    planet: document.getElementById('orb-planet'),
    edge: document.getElementById('orb-edge-halo'),
    ringLight: document.getElementById('orb-ring-light'),
    scan: document.getElementById('orb-scan'),
    surface: document.getElementById('orb-surface-energy'),
    satellite: document.getElementById('orb-satellite'),
    waves: document.getElementById('orb-waves'),
    particles: document.getElementById('orb-particles'),
    trail: document.getElementById('orb-trail')
};

const particles = [];
const trail = [];
const brand = document.querySelector('.brand-panel');
const authentication = document.querySelector('.auth-panel');
const visible = new Map();
const starContext = elements.stars?.getContext('2d');

let waves = [];
let stars = [];
let elapsed = 0;
let skyElapsed = 0;
let lastFrame = null;
let animationId = null;
let timerId = null;
let nextOrbit = 0;
let nextDetail = 0;
let nextStars = 0;
let editing = false;
let orbitRunning = false;
let skyRunning = false;
let starWidth = 0;
let starHeight = 0;
let starScale = 0;

/* ==================== UTILITÁRIOS ==================== */

function clamp(value, min = 0, max = 1) {
    return Math.min(max, Math.max(min, value));
}

function random(min, max) {
    return min + Math.random() * (max - min);
}

function setAttributes(element, attributes) {
    for (const [name, value] of Object.entries(attributes)) {
        element.setAttribute(name, String(value));
    }
}

function createCircle(attributes = {}) {
    const circle = document.createElementNS(SVG_NS, 'circle');

    setAttributes(circle, attributes);

    return circle;
}

/* ==================== CAMPO ESTELAR ==================== */

function createStars() {
    if (!starContext) return;
    const width = elements.stars.clientWidth;
    const height = elements.stars.clientHeight;
    const scale = Math.min(2, window.devicePixelRatio || 1);
    const count = mobileScreen.matches ? CONFIG.mobileStars : CONFIG.desktopStars;
    if (!width || !height) return;
    if (width === starWidth && height === starHeight && scale === starScale && count === stars.length) return;

    starWidth = width;
    starHeight = height;
    starScale = scale;
    elements.stars.width = Math.ceil(width * scale);
    elements.stars.height = Math.ceil(height * scale);
    starContext.setTransform(scale, 0, 0, scale, 0, 0);
    stars = Array.from({ length: count }, (_, index) => {
        const bright = index % 13 === 0;
        const medium = index % 4 === 0;
        const duration = random(2800, 8500);
        return {
            x: random(0, width),
            y: random(0, height),
            radius: bright ? random(0.9, 1.35) : medium ? random(0.55, 0.9) : random(0.25, 0.55),
            color: index % 5 === 0 ? '#f3d58a' : index % 7 === 0 ? '#a8c7ff' : '#ffffff',
            opacity: random(0.25, 0.9),
            low: random(0.15, 0.45),
            high: bright ? 1 : random(0.65, 0.95),
            duration,
            phase: random(0, duration)
        };
    });
    drawStars();
}

function drawStars() {
    if (!starContext || !stars.length) return;
    const still = reducedMotion.matches;
    starContext.clearRect(0, 0, starWidth, starHeight);
    for (const { x, y, radius, color, opacity, low, high, duration, phase } of stars) {
        // O brilho mantém os períodos e fases independentes no mesmo campo rasterizado.
        const pulse = (1 - Math.cos((Math.PI * (skyElapsed + phase)) / duration)) / 2;
        starContext.globalAlpha = still ? opacity : low + (high - low) * pulse;
        starContext.fillStyle = color;
        starContext.beginPath();
        starContext.arc(x, y, radius, 0, TWO_PI);
        starContext.fill();
    }
}

/* ==================== PARTÍCULAS ORBITAIS ==================== */

function createParticles() {
    elements.particles.replaceChildren();
    particles.length = 0;

    for (let i = 0; i < CONFIG.particleCount; i++) {
        const particle = createCircle({
            r: i % 4 === 0 ? 1.4 : 0.7,
            fill: i % 3 === 0 ? '#fff1bd' : '#ffa347'
        });

        elements.particles.appendChild(particle);

        particles.push({
            element: particle,
            angle: i * 2.4,
            radius: 68 + ((i * 13) % 45),
            duration: 4000 + i * 230,
            phase: i
        });
    }
}

/* ==================== RASTRO DO SATÉLITE ==================== */

function createTrail() {
    elements.trail.replaceChildren();
    trail.length = 0;

    /* Os pontos mais distantes são desenhados primeiro. */

    for (let i = CONFIG.trailCount - 1; i >= 0; i--) {
        const point = createCircle({
            r: 2.7 * (1 - i / (CONFIG.trailCount + 1)),
            fill: i < 3 ? '#f3d58a' : '#ffa347',
            opacity: 0
        });

        elements.trail.appendChild(point);
        trail[i] = point;
    }
}

/* ==================== MATEMÁTICA ORBITAL ==================== */

function getOrbitPosition(angle) {
    const x = CONFIG.orbitRadiusX * Math.cos(angle);
    const y = CONFIG.orbitRadiusY * Math.sin(angle);

    const rotation = CONFIG.orbitRotation;

    const rotatedX = x * Math.cos(rotation) - y * Math.sin(rotation);

    const rotatedY = x * Math.sin(rotation) + y * Math.cos(rotation);

    return {
        x: CONFIG.centerX + rotatedX,
        y: CONFIG.centerY + rotatedY,
        distance: Math.hypot(rotatedX, rotatedY)
    };
}

/* ==================== PROFUNDIDADE TRIDIMENSIONAL ==================== */

function getVisibility(angle, distance) {
    const behindPlanet = Math.sin(angle) < 0;

    if (!behindPlanet) return 1;

    /*
       Na parte posterior da órbita:

       - fora do planeta: totalmente visível;
       - na borda: desaparecimento suave;
       - dentro do disco: completamente oculto.
    */

    const transitionWidth = 10;
    const innerLimit = CONFIG.planetRadius - transitionWidth / 2;

    const visibility = clamp((distance - innerLimit) / transitionWidth);

    /* Suavização da entrada e saída da sombra. */

    return visibility * visibility * (3 - 2 * visibility);
}

/* ==================== MOVIMENTO DO SATÉLITE ==================== */

function updateSatellite(angle) {
    const position = getOrbitPosition(angle);

    const visibility = getVisibility(angle, position.distance);

    setAttributes(elements.satellite, {
        transform: `translate(${position.x} ${position.y})`,
        opacity: visibility
    });
}

/* ==================== MOVIMENTO DO RASTRO ==================== */

function updateTrail(angle) {
    trail.forEach((point, index) => {
        const trailAngle = angle - (index + 1) * 0.055;
        const position = getOrbitPosition(trailAngle);

        const visibility = getVisibility(trailAngle, position.distance);

        const strength = 1 - index / CONFIG.trailCount;

        setAttributes(point, {
            cx: position.x,
            cy: position.y,
            opacity: clamp(strength * 0.5 * visibility * CONFIG.intensity)
        });
    });
}

/* ==================== ILUMINAÇÃO DO PLANETA ==================== */

function updatePlanet(time) {
    const pulse = (Math.sin(time / 800) + 1) / 2;

    const floatY = Math.sin(time / 1100) * 4;

    elements.body.setAttribute('transform', `translate(0 ${floatY})`);

    setAttributes(elements.aura, {
        r: 95 + pulse * 12,
        opacity: clamp((0.4 + pulse * 0.4) * CONFIG.intensity)
    });

    elements.edge.setAttribute('opacity', clamp((0.16 + pulse * 0.19) * CONFIG.intensity));

    setAttributes(elements.scan, {
        cy: CONFIG.centerY + Math.sin(time / 1500) * 45,
        opacity: 0.07 + pulse * 0.1
    });

    elements.surface.setAttribute('opacity', 0.7 + pulse * 0.3);
}

/* ==================== REFLEXO DO ANEL ==================== */

function updateRing(time) {
    const progress = (time / 7000) % 1;
    const pulse = (Math.sin(time / 950) + 1) / 2;

    setAttributes(elements.ringLight, {
        'stroke-dashoffset': -progress * 100,
        opacity: clamp((0.25 + pulse * 0.25) * CONFIG.intensity)
    });
}

/* ==================== ONDAS DE ENERGIA ==================== */

function updateWaves(time) {
    waves.forEach((wave, index) => {
        const progress = (time / 4000 + index / waves.length) % 1;
        const pulse = Math.sin(progress * Math.PI);
        const radius = 57 + progress * 65;

        setAttributes(wave, {
            r: radius,
            opacity: clamp(pulse * 0.55 * CONFIG.intensity),
            'stroke-width': 1.1 - progress * 0.6
        });
    });
}
/* ==================== PARTÍCULAS EM MOVIMENTO ==================== */

function updateParticles(time) {
    particles.forEach((particle) => {
        const angle = particle.angle + time / particle.duration;

        const radius = particle.radius;

        const pulse = (1 + Math.sin(time / 700 + particle.phase)) / 2;

        setAttributes(particle.element, {
            cx: CONFIG.centerX + Math.cos(angle) * radius,
            cy: CONFIG.centerY + Math.sin(angle) * radius,
            opacity: clamp((0.2 + 0.5 * pulse) * CONFIG.intensity)
        });
    });
}

/* ==================== RENDERIZAÇÃO ==================== */

function renderOrbit(time) {
    const angle = (time / CONFIG.orbitDuration) * TWO_PI;
    updatePlanet(time);
    updateSatellite(angle);
    updateTrail(angle);
    updateRing(time);
}

function renderDetails(time) {
    updateWaves(time);
    updateParticles(time);
}

function advance(deadline, now, interval) {
    // Mantém o prazo ancorado mesmo quando um frame é atrasado.
    return deadline + (1 + Math.floor(Math.max(0, now - deadline) / interval)) * interval;
}

function schedule() {
    const deadline = Math.min(
        orbitRunning ? Math.min(nextOrbit, nextDetail) : Infinity,
        skyRunning ? nextStars : Infinity
    );
    if (!Number.isFinite(deadline)) return;
    const delay = deadline - performance.now() - 8;
    if (delay > 1) {
        timerId = setTimeout(() => {
            timerId = null;
            animationId = requestAnimationFrame(animate);
        }, delay);
    } else animationId = requestAnimationFrame(animate);
}

function animate(timestamp) {
    animationId = null;
    if (document.hidden || reducedMotion.matches || !elements.scene.isConnected) return;
    const now = Math.max(timestamp, performance.now());
    const delta = lastFrame === null ? 0 : timestamp - lastFrame;
    lastFrame = timestamp;
    if (orbitRunning) {
        elapsed += delta * CONFIG.speed;
        if (now >= nextOrbit) {
            renderOrbit(elapsed);
            nextOrbit = advance(nextOrbit, now, 1000 / (editing ? 24 : mobileScreen.matches ? 30 : 45));
        }
        if (now >= nextDetail) {
            renderDetails(elapsed);
            nextDetail = advance(nextDetail, now, 1000 / (editing ? 12 : 20));
        }
    }
    if (skyRunning) {
        skyElapsed += delta;
        if (now >= nextStars) {
            drawStars();
            nextStars = advance(nextStars, now, 1000 / (editing ? 8 : 12));
        }
    }
    schedule();
}

function syncMotion() {
    if (timerId !== null) clearTimeout(timerId);
    if (animationId !== null) cancelAnimationFrame(animationId);
    timerId = animationId = lastFrame = null;

    const allowed = !reducedMotion.matches && !document.hidden;
    orbitRunning = allowed && visible.get(elements.scene);
    skyRunning = allowed && visible.get(brand) && Boolean(starContext);
    for (const panel of [brand, elements.scene, authentication]) {
        panel.toggleAttribute('data-motion-paused', !allowed || !visible.get(panel));
    }

    const now = performance.now();
    nextOrbit = nextDetail = nextStars = now;
    schedule();
}

function applyMotionPreference() {
    if (reducedMotion.matches) {
        renderOrbit(0);
        renderDetails(0);
        elements.ringLight.setAttribute('opacity', '.35');
        trail.forEach((point) => point.setAttribute('opacity', '0'));
        waves.forEach((wave) => wave.setAttribute('opacity', '.08'));
    }
    if (!document.hidden && visible.get(brand)) drawStars();
    syncMotion();
}

function initialize() {
    if (Object.values(elements).some((element) => !element) || !brand || !authentication) return;

    waves = Array.from(elements.waves.children);
    waves.forEach((wave) => wave.setAttribute('stroke-opacity', '1'));
    createParticles();
    createTrail();
    renderOrbit(0);
    renderDetails(0);

    for (const panel of [brand, elements.scene, authentication]) {
        const bounds = panel.getBoundingClientRect();
        visible.set(panel, bounds.bottom > 0 && bounds.top < window.innerHeight);
    }
    if ('IntersectionObserver' in window) {
        const observer = new IntersectionObserver((entries) => {
            for (const entry of entries) visible.set(entry.target, entry.isIntersecting);
            syncMotion();
        });
        for (const panel of visible.keys()) observer.observe(panel);
    } else {
        // Na ausência do observador, a pausa por visibilidade da aba continua ativa.
        for (const panel of visible.keys()) visible.set(panel, true);
    }

    createStars();
    if ('ResizeObserver' in window) new ResizeObserver(createStars).observe(elements.stars);
    else window.addEventListener('resize', createStars);
    mobileScreen.addEventListener('change', createStars);
    reducedMotion.addEventListener('change', applyMotionPreference);
    document.addEventListener('visibilitychange', syncMotion);
    authentication.addEventListener('focusin', (event) => {
        editing = event.target.matches('.login-form input');
    });
    authentication.addEventListener('focusout', (event) => {
        editing = Boolean(event.relatedTarget?.matches?.('.login-form input'));
    });
    applyMotionPreference();
}

initialize();
