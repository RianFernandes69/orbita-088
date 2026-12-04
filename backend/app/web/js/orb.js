/* =========================================================
   ÓRBITA 088 — MISSION CONTROL
   V9.2.1 | Orb Energy Engine
   ========================================================= */

/* ==================== CONFIGURAÇÕES ==================== */

const CONFIG = Object.freeze({
    intensity: 1.65,
    speed: 1.4,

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

let waves = [];
let elapsed = 0;
let lastFrame = null;
let animationId = null;
let starObserver = null;
let starWidth = 0;
let starHeight = 0;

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
    const width = elements.stars.clientWidth;
    const height = elements.stars.clientHeight;

    if (!width || !height) return;

    if (width === starWidth && height === starHeight) return;

    starWidth = width;
    starHeight = height;

    elements.stars.setAttribute('viewBox', `0 0 ${width} ${height}`);
    elements.stars.replaceChildren();

    const count = mobileScreen.matches ? CONFIG.mobileStars : CONFIG.desktopStars;

    const fragment = document.createDocumentFragment();

    for (let i = 0; i < count; i++) {
        const bright = i % 13 === 0;
        const medium = i % 4 === 0;

        const radius = bright ? random(0.9, 1.35) : medium ? random(0.55, 0.9) : random(0.25, 0.55);

        const color = i % 5 === 0 ? '#f3d58a' : i % 7 === 0 ? '#a8c7ff' : '#ffffff';

        const star = createCircle({
            cx: random(0, width),
            cy: random(0, height),
            r: radius,
            fill: color,
            opacity: random(0.25, 0.9)
        });

        const animationClass = bright ? 'star--bright' : ['star--slow', 'star--medium', 'star--fast'][i % 3];

        star.classList.add(animationClass);

        /* Distribui as fases das animações sem estilos inline. */

        if (!reducedMotion.matches && typeof star.animate === 'function') {
            const duration = random(2800, 8500);

            star.classList.remove(animationClass);

            star.animate([{ opacity: random(0.15, 0.45) }, { opacity: bright ? 1 : random(0.65, 0.95) }], {
                duration,
                iterations: Infinity,
                direction: 'alternate',
                easing: 'ease-in-out',
                delay: -random(0, duration)
            });
        }

        fragment.appendChild(star);
    }

    elements.stars.appendChild(fragment);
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
            r: 2.7 * (1 - index / (CONFIG.trailCount + 1)),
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
            'stroke-opacity': 1,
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

function render(time) {
    const angle = (time / CONFIG.orbitDuration) * TWO_PI;

    updatePlanet(time);
    updateSatellite(angle);
    updateTrail(angle);
    updateRing(time);
    updateWaves(time);
    updateParticles(time);
}

/* ==================== MOTOR DE ANIMAÇÃO ==================== */

function animate(timestamp) {
    if (reducedMotion.matches || document.hidden || !elements.scene.isConnected) {
        animationId = null;
        lastFrame = null;
        return;
    }

    if (lastFrame === null) lastFrame = timestamp;

    const delta = Math.min(timestamp - lastFrame, 50);

    elapsed += delta * CONFIG.speed;
    lastFrame = timestamp;

    render(elapsed);

    animationId = requestAnimationFrame(animate);
}

/* ==================== CONTROLE DE EXECUÇÃO ==================== */

function stopAnimation() {
    if (animationId !== null) {
        cancelAnimationFrame(animationId);
    }

    animationId = null;
    lastFrame = null;
}

function startAnimation() {
    if (animationId !== null || reducedMotion.matches || document.hidden) return;

    lastFrame = null;
    animationId = requestAnimationFrame(animate);
}

/* ==================== ACESSIBILIDADE ==================== */

function applyMotionPreference() {
    stopAnimation();

    /* Recria estrelas de acordo com a preferência atual. */

    elements.stars.getAnimations({ subtree: true }).forEach((animation) => animation.cancel());

    starWidth = 0;
    starHeight = 0;

    createStars();

    if (reducedMotion.matches) {
        render(0);

        elements.body.setAttribute('transform', 'translate(0 0)');
        elements.ringLight.setAttribute('opacity', '.35');

        trail.forEach((point) => point.setAttribute('opacity', '0'));
        waves.forEach((wave) => wave.setAttribute('opacity', '.08'));

        return;
    }

    startAnimation();
}

/* ==================== VISIBILIDADE DA PÁGINA ==================== */

function handleVisibility() {
    const animations = elements.stars.getAnimations({
        subtree: true
    });

    if (document.hidden) {
        stopAnimation();
        animations.forEach((animation) => animation.pause());
    } else if (!reducedMotion.matches) {
        animations.forEach((animation) => animation.play());
        startAnimation();
    }
}

/* ==================== INICIALIZAÇÃO ==================== */

function initialize() {
    if (Object.values(elements).some((element) => !element)) {
        console.error('[Mission Control] Não foi possível inicializar o Orb Energy System.');

        return;
    }

    waves = Array.from(elements.waves.children);

    createStars();
    createParticles();
    createTrail();

    render(0);

    if (typeof ResizeObserver === 'function') {
        starObserver = new ResizeObserver(createStars);
        starObserver.observe(elements.stars);
    } else {
        window.addEventListener('resize', createStars);
    }

    reducedMotion.addEventListener('change', applyMotionPreference);

    document.addEventListener('visibilitychange', handleVisibility);

    applyMotionPreference();
}

/* ==================== EXECUÇÃO ==================== */

initialize();
