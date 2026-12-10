(() => {
  'use strict';

  // ================== Instellingen ==================
  // Naam aanpassen? Gebruik ?naam=Jan in de URL, of verander 'Thijs' hieronder.
  const params = new URLSearchParams(location.search);
  const NAAM = ((params.get('naam') || 'Thijs').trim().slice(0, 20)) || 'Thijs';
  const FEEST_SCORE = 40;

  const H = 720;
  const GROUND_Y = H - 90;
  const BASE = GROUND_Y + 6; // waar obstakels en wielen op de sneeuw staan
  const FONT = '"Arial Rounded MT Bold", "Trebuchet MS", "Segoe UI", system-ui, sans-serif';

  const MODES = {
    // Voor kleine kinderen: rustig tempo, lage obstakels, extra sprongen in de lucht, nooit "game over".
    kids: {
      gravity: 1150, jump: -700, airJumps: 2, airJump: -560,
      speed: 210, speedMax: 210, speedUp: 0,
      gapTime: [2.2, 3.4], size: 'klein', gameOver: false, stars: true,
      hitRx: 46, hitRy: 34,
    },
    // Voor de jarige zelf: sneller, hogere obstakels, één sprong, en bij een botsing ben je af.
    papa: {
      gravity: 2300, jump: -920, airJumps: 0, airJump: 0,
      speed: 340, speedMax: 580, speedUp: 6,
      gapTime: [0.95, 1.9], size: 'groot', gameOver: true, stars: false,
      hitRx: 54, hitRy: 40,
    },
  };

  // 'doodle' staat er twee keer in, zodat de hondjes vaker langskomen.
  const SOORTEN = ['sneeuwpop', 'pinguin', 'boom', 'sneeuwbal', 'ijs', 'doodle', 'doodle'];
  const AANMOEDIGING = ['Goed zo!', 'Super!', 'Wauw!', 'Toppie!', 'Knap hoor!', 'Yes!', 'Hop!'];
  const CONFETTI_KLEUREN = ['#e63946', '#ffd23f', '#4cd964', '#3a86ff', '#ff70a6', '#9b5de5'];

  // ================== DOM ==================
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const el = (id) => document.getElementById(id);
  const menuEl = el('menu'), overEl = el('over'), hudEl = el('hud');
  document.querySelectorAll('.naam').forEach((n) => { n.textContent = NAAM; });
  document.title = `${NAAM} wordt 40! ❄️`;

  const carImg = new Image();
  carImg.src = 'assets/car.png';

  // Doodle-hondjes (publiek domein, openclipart.org/detail/315492): een bruine en een beige.
  const DOODLE_IMGS = ['assets/doodle-bruin.svg', 'assets/doodle-beige.svg'].map((src) => {
    const img = new Image();
    img.src = src;
    return img;
  });

  // ================== Helpers ==================
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (list, prev) => {
    let o;
    do { o = list[Math.floor(Math.random() * list.length)]; } while (o === prev && list.length > 1);
    return o;
  };
  function mulberry32(a) {
    return () => {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function rr(x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  function circle(x, y, r) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }
  function ellipse(x, y, rx, ry, rot = 0) {
    ctx.beginPath(); ctx.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), rot, 0, Math.PI * 2); ctx.fill();
  }
  function text(str, x, y, size, fill = '#fff', stroke = '#1d3b63') {
    ctx.font = `900 ${size}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(4, size * 0.2);
    ctx.strokeStyle = stroke;
    ctx.strokeText(str, x, y);
    ctx.fillStyle = fill;
    ctx.fillText(str, x, y);
  }

  // ================== Geluid (WebAudio, geen bestanden nodig) ==================
  let actx = null;
  let muted = localStorage.getItem('papa40-muted') === '1';

  // Achtergrondmuziek. Loopt via WebAudio zodat het volume ook op iPhone/iPad werkt.
  const MUSIC_VOL = 0.35;
  const music = new Audio('assets/music.mp3');
  music.loop = true;
  music.preload = 'auto';
  let musicGain = null, musicWanted = false, duckTimer = 0;

  function ensureAudio() {
    if (!actx) {
      try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { actx = null; }
      if (actx) {
        try {
          musicGain = actx.createGain();
          musicGain.gain.value = MUSIC_VOL;
          actx.createMediaElementSource(music).connect(musicGain).connect(actx.destination);
        } catch (e) { musicGain = null; music.volume = MUSIC_VOL; }
      } else {
        music.volume = MUSIC_VOL;
      }
    }
    if (actx && actx.state === 'suspended') actx.resume();
  }
  function setMusicVolume(v) {
    if (musicGain) musicGain.gain.setTargetAtTime(v, actx.currentTime, 0.15);
    else music.volume = v;
  }
  function syncMusic() {
    if (musicWanted && !muted && !document.hidden) {
      const p = music.play();
      if (p) p.catch(() => {});
    } else {
      music.pause();
    }
  }
  // Muziek even zachter, zodat het feestgeluid bij 40 punten goed te horen is.
  function duckMusic(seconds) {
    setMusicVolume(MUSIC_VOL * 0.25);
    clearTimeout(duckTimer);
    duckTimer = setTimeout(() => setMusicVolume(MUSIC_VOL), seconds * 1000);
  }
  function tone(freq, dur, type = 'sine', vol = 0.15, slideTo = null, delay = 0) {
    if (muted || !actx) return;
    const t0 = actx.currentTime + delay;
    const o = actx.createOscillator();
    const g = actx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(actx.destination);
    o.start(t0);
    o.stop(t0 + dur + 0.05);
  }
  const sfx = {
    jump: () => tone(300, 0.2, 'sine', 0.14, 760),
    jump2: () => tone(500, 0.16, 'sine', 0.12, 1000),
    land: () => tone(140, 0.08, 'sine', 0.08, 90),
    star: () => { tone(988, 0.1, 'triangle', 0.14); tone(1319, 0.2, 'triangle', 0.14, null, 0.08); },
    pass: () => tone(660, 0.08, 'triangle', 0.06),
    bump: () => { tone(220, 0.25, 'square', 0.05, 90); tone(140, 0.3, 'sine', 0.15, 70); },
    crash: () => { tone(300, 0.5, 'sawtooth', 0.08, 50); tone(120, 0.5, 'square', 0.06, 40, 0.05); },
    yay: () => [523, 659, 784].forEach((f, i) => tone(f, 0.16, 'triangle', 0.13, null, i * 0.09)),
    party: () => {
      const notes = [523, 659, 784, 1047, 784, 1047, 1319, 1568];
      notes.forEach((f, i) => tone(f, 0.22, 'triangle', 0.14, null, i * 0.13));
      [1047, 1319, 1568].forEach((f) => tone(f, 0.8, 'sine', 0.08, null, notes.length * 0.13));
    },
  };

  // ================== Wereld ==================
  let W = 1280, scale = 1, dpr = 1;
  let mode = MODES.kids, modeKey = 'kids';
  let state = 'menu'; // menu | ready | play | dying | over
  let t = 0, worldX = 0, speed = 0, score = 0, starsInRow = 0;
  let best = Number(localStorage.getItem('papa40-best')) || 0;
  let obstacles = [], stars = [], particles = [], floaters = [], confetti = [];
  let nextSpawnX = 0, lastSoort = null;
  let celebrated = false, banner = 0, shake = 0, overAt = 0;

  const car = { x: 260, y: 0, vy: 0, angle: 0, w: 165, h: 148, invuln: 0, airJumps: 0, onGround: true, buffer: 0 };
  const groundCarY = () => BASE + 8 - car.h / 2;
  car.y = groundCarY();
  carImg.onload = () => {
    car.h = car.w * carImg.naturalHeight / carImg.naturalWidth;
    if (car.onGround) car.y = groundCarY();
  };

  // Bergen en sneeuwvlokken worden één keer gegenereerd.
  const MOUNTAIN_PERIOD = 1800;
  function makePeaks(seed, minH, maxH) {
    const r = mulberry32(seed), list = [];
    for (let x = 0; x < MOUNTAIN_PERIOD; x += 170 + r() * 150) {
      list.push({ x, w: 280 + r() * 200, h: minH + r() * (maxH - minH) });
    }
    return list;
  }
  const FAR_PEAKS = makePeaks(7, 170, 280);
  const NEAR_PEAKS = makePeaks(42, 110, 200);

  const flakes = Array.from({ length: 90 }, () => ({
    x: Math.random() * 1800, y: Math.random() * H, r: rand(1.5, 4.5), vy: rand(25, 70), ph: Math.random() * 6,
  }));

  // ================== Schermgrootte ==================
  function resize() {
    const vw = window.innerWidth, vh = window.innerHeight;
    W = Math.round(clamp(H * vw / vh, 640, 1800));
    scale = Math.min(vw / W, vh / H);
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.style.width = Math.round(W * scale) + 'px';
    canvas.style.height = Math.round(H * scale) + 'px';
    canvas.width = Math.round(W * scale * dpr);
    canvas.height = Math.round(H * scale * dpr);
    car.x = Math.max(150, W * 0.2);
  }
  window.addEventListener('resize', resize);
  resize();

  // ================== Spelverloop ==================
  function resetWorld() {
    obstacles = []; stars = []; particles = []; floaters = []; confetti = [];
    banner = 0; shake = 0;
    car.y = groundCarY(); car.vy = 0; car.angle = 0; car.invuln = 0; car.onGround = true; car.buffer = 0;
  }

  function showMenu() {
    state = 'menu';
    resetWorld();
    menuEl.classList.remove('hidden');
    overEl.classList.add('hidden');
    hudEl.classList.add('hidden');
    el('bestMenu').textContent = best;
    document.querySelector('#menu .best').classList.toggle('hidden', best <= 0);
  }

  function startGame(key) {
    ensureAudio();
    musicWanted = true;
    syncMusic();
    modeKey = key;
    mode = MODES[key];
    state = 'ready';
    resetWorld();
    score = 0; starsInRow = 0; speed = mode.speed;
    celebrated = false; lastSoort = null;
    menuEl.classList.add('hidden');
    overEl.classList.add('hidden');
    hudEl.classList.remove('hidden');
  }

  function puff(x, y, n, up = 1) {
    for (let i = 0; i < n; i++) {
      particles.push({
        x: x + rand(-25, 25), y, vx: rand(-180, -40), vy: rand(-140, -20) * up,
        r: rand(4, 9), life: 0.55, max: 0.55, color: '#ffffff',
      });
    }
  }

  function jump() {
    ensureAudio();
    if (state === 'ready') {
      state = 'play';
      nextSpawnX = car.x + 720;
    }
    if (state !== 'play') return;
    if (car.onGround) {
      car.vy = mode.jump;
      car.onGround = false;
      car.airJumps = mode.airJumps;
      sfx.jump();
      puff(car.x - 30, BASE, 8);
    } else if (car.airJumps > 0) {
      car.airJumps--;
      car.vy = Math.min(car.vy, mode.airJump);
      sfx.jump2();
      puff(car.x - 40, car.y + car.h * 0.35, 6, -1);
    } else {
      car.buffer = 0.15; // net te vroeg getikt? Dan springen we zodra de wielen de grond raken.
    }
  }

  // Formaat van een obstakel, afhankelijk van de moeilijkheid.
  function maakObstakel(soort, cx) {
    const groot = mode.size === 'groot';
    const o = { soort, cx, seed: Math.random() * 10, rot: 0, passed: false };
    switch (soort) {
      case 'sneeuwpop': o.h = groot ? rand(100, 135) : rand(75, 100); o.w = o.h * 0.75; break;
      case 'pinguin': o.h = groot ? rand(85, 115) : rand(65, 85); o.w = o.h * 0.8; break;
      case 'boom': o.h = groot ? rand(115, 150) : rand(85, 110); o.w = o.h * 0.62; break;
      case 'sneeuwbal': o.r = groot ? rand(38, 50) : rand(30, 38); o.h = o.r * 2; o.w = o.r * 2; break;
      case 'doodle':
        o.h = groot ? rand(85, 115) : rand(65, 88);
        o.w = o.h * 117 / 115;
        o.variant = Math.floor(Math.random() * DOODLE_IMGS.length);
        break;
      default: // ijsblokken
        o.cols = groot ? (Math.random() < 0.5 ? 1 : 2) : 1;
        o.rows = groot ? (Math.random() < 0.5 ? 1 : 2) : 1;
        o.w = o.cols * 52; o.h = o.rows * 52;
    }
    return o;
  }

  function spawn(cx) {
    lastSoort = pick(SOORTEN, lastSoort);
    const o = maakObstakel(lastSoort, cx);
    obstacles.push(o);
    if (mode.stars) {
      // ster boven het obstakel: die pak je door eroverheen te springen
      stars.push({ x: cx, y: BASE - o.h - 120, seed: Math.random() * 10 });
    }
    const gap = rand(mode.gapTime[0], mode.gapTime[1]) * speed;
    if (mode.stars && Math.random() < 0.5) {
      // soms een ster laag tussen de obstakels in: die pak je gewoon door te rijden
      stars.push({ x: cx + gap / 2, y: BASE - 70, seed: Math.random() * 10 });
    }
    return gap;
  }

  function obstacleBox(o) {
    const cx = o.cx;
    switch (o.soort) {
      case 'sneeuwpop': return { x: cx - o.h * 0.2, y: BASE - o.h * 0.82, w: o.h * 0.4, h: o.h * 0.82 };
      case 'pinguin': return { x: cx - o.h * 0.27, y: BASE - o.h * 0.85, w: o.h * 0.54, h: o.h * 0.85 };
      case 'boom': return { x: cx - o.h * 0.17, y: BASE - o.h * 0.72, w: o.h * 0.34, h: o.h * 0.72 };
      case 'sneeuwbal': return { x: cx - o.r * 0.75, y: BASE - o.r * 1.6, w: o.r * 1.5, h: o.r * 1.6 };
      case 'doodle': return { x: cx - o.w * 0.36, y: BASE - o.h * 0.82, w: o.w * 0.72, h: o.h * 0.82 };
      default: return { x: cx - o.w / 2 + 5, y: BASE - o.h + 5, w: o.w - 10, h: o.h - 5 };
    }
  }

  function hits(o) {
    if (Math.abs(o.cx - car.x) > 160) return false;
    const r = obstacleBox(o);
    const cx = car.x, cy = car.y + car.h * 0.12;
    const rx = mode.hitRx, ry = mode.hitRy, k = rx / ry;
    const nx = clamp(cx, r.x, r.x + r.w);
    const ny = clamp(cy, r.y, r.y + r.h);
    const dx = cx - nx, dy = (cy - ny) * k;
    return dx * dx + dy * dy < rx * rx;
  }

  function addScore(isStar, x, y) {
    score += 1;
    if (isStar) {
      sfx.star();
      starsInRow++;
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2;
        particles.push({
          x, y, vx: Math.cos(a) * rand(120, 220), vy: Math.sin(a) * rand(120, 220),
          r: rand(3, 6), life: 0.6, max: 0.6, color: i % 2 ? '#ffd23f' : '#fff6b0',
        });
      }
      floaters.push({ text: '+1', x, y: y - 30, life: 0.9, max: 0.9, size: 34, color: '#ffd23f' });
      if (starsInRow % 4 === 0) {
        floaters.push({ text: pick(AANMOEDIGING), x: car.x + 60, y: car.y - 100, life: 1.3, max: 1.3, size: 44, color: '#4cd964' });
      }
    } else {
      sfx.pass();
    }

    if (score >= FEEST_SCORE && !celebrated) {
      celebrated = true;
      banner = 6;
      sfx.party();
      duckMusic(3.5);
      burstConfetti(260);
    } else if (score % 10 === 0) {
      sfx.yay();
      burstConfetti(60);
      floaters.push({ text: `${score}!`, x: W / 2, y: H * 0.3, life: 1.4, max: 1.4, size: 80, color: '#ffd23f' });
    }
  }

  function burstConfetti(n) {
    for (let i = 0; i < n; i++) {
      confetti.push({
        x: rand(0, W), y: rand(-200, -10), vx: rand(-80, 80), vy: rand(80, 260),
        rot: rand(0, 6), vr: rand(-8, 8), w: rand(8, 14), h: rand(10, 20),
        color: CONFETTI_KLEUREN[i % CONFETTI_KLEUREN.length], life: rand(3, 5),
      });
    }
  }

  function onHit(o) {
    shake = 0.25;
    if (!mode.gameOver) {
      // Kinderen: niet af. Het obstakel valt uiteen in sneeuw en je rijdt gewoon door.
      sfx.bump();
      starsInRow = 0;
      car.invuln = 1.0;
      o.weg = true;
      for (let i = 0; i < 26; i++) {
        particles.push({
          x: o.cx + rand(-o.w / 2, o.w / 2), y: BASE - rand(0, o.h), vx: rand(-160, 200), vy: rand(-380, -80),
          r: rand(5, 11), life: 0.8, max: 0.8, color: i % 3 ? '#ffffff' : '#d6ecfa',
        });
      }
      floaters.push({ text: 'Oeps!', x: car.x + 40, y: car.y - 90, life: 1, max: 1, size: 46, color: '#ff9f1c' });
      return;
    }
    sfx.crash();
    state = 'dying';
    car.vy = -520;
    car.onGround = false;
  }

  function gameOver() {
    state = 'over';
    overAt = t;
    const isBest = score > best;
    if (isBest) {
      best = score;
      localStorage.setItem('papa40-best', String(best));
    }
    setTimeout(() => {
      el('scoreOver').textContent = score;
      el('bestOver').textContent = best;
      el('newBest').classList.toggle('hidden', !isBest || score === 0);
      overEl.classList.remove('hidden');
    }, 650);
  }

  // ================== Update ==================
  function update(dt) {
    t += dt;
    const scroll = state === 'play' ? speed : (state === 'menu' || state === 'ready') ? 90 : 0;
    worldX += scroll * dt;
    if (shake > 0) shake -= dt;
    if (banner > 0) banner -= dt;
    if (car.buffer > 0) car.buffer -= dt;
    if (car.invuln > 0) car.invuln -= dt;

    for (const f of flakes) {
      f.y += f.vy * dt;
      f.x += (Math.sin(t + f.ph) * 20 - scroll * 0.35) * dt;
      if (f.y > H + 10) { f.y = -10; f.x = Math.random() * W; }
      if (f.x < -10) f.x += W + 20;
      if (f.x > W + 10) f.x -= W + 20;
    }

    if (state === 'play' || state === 'dying') {
      if (!car.onGround) {
        car.vy += mode.gravity * dt;
        car.y += car.vy * dt;
        if (car.y < 70) { car.y = 70; car.vy = Math.max(car.vy, 0); }
        if (state === 'dying') {
          car.angle -= 5 * dt;
          if (car.vy > 0 && car.y >= groundCarY()) { car.y = groundCarY(); gameOver(); }
        } else {
          car.angle += (clamp(car.vy / 1400, -0.25, 0.25) - car.angle) * Math.min(1, dt * 10);
          if (car.y >= groundCarY()) {
            car.y = groundCarY();
            car.vy = 0;
            car.onGround = true;
            sfx.land();
            puff(car.x, BASE, 6);
            if (car.buffer > 0) { car.buffer = 0; jump(); }
          }
        }
      } else {
        car.angle += (0 - car.angle) * Math.min(1, dt * 12);
      }
    }

    if (state === 'play') {
      speed = Math.min(mode.speedMax, speed + mode.speedUp * dt);
      const dx = speed * dt;
      nextSpawnX -= dx;
      while (nextSpawnX <= W + 80) nextSpawnX += spawn(nextSpawnX);

      for (const o of obstacles) {
        o.cx -= dx;
        if (o.soort === 'sneeuwbal') o.rot -= dx / o.r;
        if (!o.passed && !o.weg && o.cx + o.w / 2 < car.x - 50) { o.passed = true; addScore(false); }
        if (state === 'play' && !o.weg && car.invuln <= 0 && hits(o)) onHit(o);
      }
      obstacles = obstacles.filter((o) => !o.weg && o.cx > -200);

      for (const s of stars) {
        s.x -= dx;
        const sy = s.y + Math.sin(t * 3 + s.seed) * 8;
        const ddx = s.x - car.x, ddy = sy - (car.y + 5);
        if (!s.taken && ddx * ddx + ddy * ddy < 80 * 80) { s.taken = true; addScore(true, s.x, sy); }
      }
      stars = stars.filter((s) => !s.taken && s.x > -60);
    }

    for (const p of particles) {
      p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 500 * dt;
    }
    particles = particles.filter((p) => p.life > 0);
    for (const f of floaters) { f.life -= dt; f.y -= 40 * dt; }
    floaters = floaters.filter((f) => f.life > 0);
    for (const c of confetti) {
      c.life -= dt; c.x += (c.vx + Math.sin(t * 4 + c.rot) * 40) * dt; c.y += c.vy * dt; c.rot += c.vr * dt;
    }
    confetti = confetti.filter((c) => c.life > 0 && c.y < H + 30);
  }

  // ================== Tekenen: achtergrond ==================
  function drawSky() {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#6fbdf0');
    g.addColorStop(0.55, '#c6e7fb');
    g.addColorStop(1, '#eef8ff');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    const sx = W * 0.82, sy = 110;
    const sg = ctx.createRadialGradient(sx, sy, 20, sx, sy, 120);
    sg.addColorStop(0, 'rgba(255,240,150,0.9)');
    sg.addColorStop(1, 'rgba(255,240,150,0)');
    ctx.fillStyle = sg;
    circle(sx, sy, 120);
    ctx.fillStyle = '#ffe066';
    circle(sx, sy, 46);
  }

  function drawPeaks(list, factor, baseY, color, snow) {
    const off = -((worldX * factor) % MOUNTAIN_PERIOD);
    for (let base = off - MOUNTAIN_PERIOD; base < W + MOUNTAIN_PERIOD; base += MOUNTAIN_PERIOD) {
      for (const p of list) {
        const px = base + p.x;
        if (px + p.w / 2 < 0 || px - p.w / 2 > W) continue;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(px - p.w / 2, baseY);
        ctx.lineTo(px, baseY - p.h);
        ctx.lineTo(px + p.w / 2, baseY);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = snow;
        ctx.beginPath();
        ctx.moveTo(px, baseY - p.h);
        ctx.lineTo(px + p.w * 0.15, baseY - p.h * 0.7);
        ctx.lineTo(px + p.w * 0.06, baseY - p.h * 0.64);
        ctx.lineTo(px - p.w * 0.03, baseY - p.h * 0.73);
        ctx.lineTo(px - p.w * 0.15, baseY - p.h * 0.7);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  function hillY(wx) { return 560 + 16 * Math.sin(wx / 150) + 9 * Math.sin(wx / 61); }

  function drawHills() {
    const off = worldX * 0.45;
    ctx.fillStyle = '#e4f2fc';
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let x = 0; x <= W + 20; x += 20) ctx.lineTo(x, hillY(x + off));
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fill();

    // kleine dennetjes op de heuvels
    const start = Math.floor(off / 110) - 1;
    for (let i = start; i < start + W / 110 + 3; i++) {
      const r = mulberry32(i * 9973)();
      if (r < 0.45) continue;
      const wx = i * 110 + r * 40;
      const x = wx - off;
      const y = hillY(wx) + 6;
      const s = 0.6 + r * 0.6;
      ctx.fillStyle = '#5b9a78';
      ctx.beginPath();
      ctx.moveTo(x, y - 60 * s);
      ctx.lineTo(x + 20 * s, y);
      ctx.lineTo(x - 20 * s, y);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(x, y - 60 * s);
      ctx.lineTo(x + 7 * s, y - 40 * s);
      ctx.lineTo(x - 7 * s, y - 40 * s);
      ctx.closePath();
      ctx.fill();
    }
  }

  function drawGround() {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let x = 0; x <= W + 20; x += 20) ctx.lineTo(x, GROUND_Y + 3 * Math.sin((x + worldX) / 45));
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fill();
    const g = ctx.createLinearGradient(0, GROUND_Y, 0, H);
    g.addColorStop(0, 'rgba(160,205,240,0)');
    g.addColorStop(1, 'rgba(160,205,240,0.7)');
    ctx.fillStyle = g;
    ctx.fillRect(0, GROUND_Y + 10, W, H - GROUND_Y);

    // bandensporen in de sneeuw
    ctx.strokeStyle = 'rgba(160,200,235,0.5)';
    ctx.lineWidth = 3;
    ctx.setLineDash([26, 18]);
    ctx.lineDashOffset = worldX % 44;
    ctx.beginPath();
    ctx.moveTo(0, BASE + 14); ctx.lineTo(W, BASE + 14);
    ctx.moveTo(0, BASE + 26); ctx.lineTo(W, BASE + 26);
    ctx.stroke();
    ctx.setLineDash([]);

    // slalomvlaggetjes vooraan
    const start = Math.floor(worldX / 300) - 1;
    for (let i = start; i < start + W / 300 + 3; i++) {
      const x = i * 300 + 150 - worldX;
      const y = H - 8;
      ctx.strokeStyle = '#666';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - 34); ctx.stroke();
      ctx.fillStyle = i % 2 ? '#e63946' : '#3a86ff';
      ctx.beginPath(); ctx.moveTo(x, y - 34); ctx.lineTo(x + 20, y - 28); ctx.lineTo(x, y - 22); ctx.closePath(); ctx.fill();
    }
  }

  function drawFlakes() {
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    for (const f of flakes) circle(f.x, f.y, f.r);
  }

  // ================== Tekenen: obstakels ==================
  function shadow(cx, w) {
    ctx.fillStyle = 'rgba(30,70,120,0.18)';
    ellipse(cx, BASE + 2, w * 0.55, 7);
  }

  function drawSneeuwpop(o) {
    const cx = o.cx, fh = o.h, base = BASE;
    shadow(cx, o.w);
    const r1 = fh * 0.24, r2 = fh * 0.18, r3 = fh * 0.13;
    const c1 = base - r1, c2 = c1 - (r1 + r2) * 0.8, c3 = c2 - (r2 + r3) * 0.8;
    // takjes-armen (eentje zwaait)
    ctx.strokeStyle = '#7a4a2a';
    ctx.lineWidth = Math.max(3, fh * 0.03);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - r2 * 0.8, c2); ctx.lineTo(cx - r2 * 2, c2 - r2 * 0.9 + Math.sin(t * 6 + o.seed) * 6);
    ctx.moveTo(cx + r2 * 0.8, c2); ctx.lineTo(cx + r2 * 2, c2 - r2 * 0.7);
    ctx.stroke();
    ctx.lineCap = 'butt';
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#c7dcef';
    ctx.lineWidth = 3;
    [[c1, r1], [c2, r2], [c3, r3]].forEach(([cy, r]) => {
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    });
    ctx.fillStyle = '#2b2b2b';
    circle(cx, c2 - r2 * 0.3, fh * 0.018 + 1);
    circle(cx, c2 + r2 * 0.3, fh * 0.018 + 1);
    circle(cx, c1 - r1 * 0.2, fh * 0.018 + 1);
    // sjaal
    ctx.fillStyle = '#e63946';
    rr(cx - r3 * 1.1, c3 + r3 * 0.6, r3 * 2.2, r3 * 0.45, 4); ctx.fill();
    rr(cx + r3 * 0.3, c3 + r3 * 0.8, r3 * 0.45, r3 * 1.1, 3); ctx.fill();
    // gezicht (kijkt naar links, naar de auto)
    ctx.fillStyle = '#2b2b2b';
    circle(cx - r3 * 0.45, c3 - r3 * 0.25, r3 * 0.13 + 1);
    circle(cx + r3 * 0.15, c3 - r3 * 0.25, r3 * 0.13 + 1);
    ctx.fillStyle = '#ff8c1a';
    ctx.beginPath();
    ctx.moveTo(cx - r3 * 0.1, c3 - r3 * 0.05);
    ctx.lineTo(cx - r3 * 1.3, c3 + r3 * 0.08);
    ctx.lineTo(cx - r3 * 0.1, c3 + r3 * 0.22);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#2b2b2b';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(cx - r3 * 0.15, c3 + r3 * 0.2, r3 * 0.4, 0.2 * Math.PI, 0.8 * Math.PI); ctx.stroke();
    // hoed
    const hatB = c3 - r3 * 0.6;
    ctx.fillStyle = '#2b2b2b';
    rr(cx - r3 * 1.1, hatB - r3 * 0.2, r3 * 2.2, r3 * 0.3, 3); ctx.fill();
    rr(cx - r3 * 0.7, hatB - r3 * 1.2, r3 * 1.4, r3 * 1.05, 4); ctx.fill();
    ctx.fillStyle = '#e63946';
    ctx.fillRect(cx - r3 * 0.7, hatB - r3 * 0.45, r3 * 1.4, r3 * 0.22);
  }

  function drawPinguin(o) {
    const cx = o.cx, s = o.h, base = BASE;
    shadow(cx, o.w);
    const bodyH = s * 0.92, bw = s * 0.32, by = base - bodyH / 2;
    const wobble = Math.sin(t * 5 + o.seed) * 0.1;
    ctx.save();
    ctx.translate(cx, base);
    ctx.rotate(wobble);
    ctx.translate(-cx, -base);
    ctx.fillStyle = '#ff9f1c';
    ellipse(cx - bw * 0.45, base - 2, bw * 0.38, s * 0.045);
    ellipse(cx + bw * 0.45, base - 2, bw * 0.38, s * 0.045);
    ctx.fillStyle = '#1f2a36';
    ellipse(cx, by, bw, bodyH / 2);
    ellipse(cx - bw * 0.95, by + bodyH * 0.05, bw * 0.22, bodyH * 0.28, 0.35 + Math.sin(t * 7 + o.seed) * 0.3);
    ellipse(cx + bw * 0.95, by + bodyH * 0.05, bw * 0.22, bodyH * 0.28, -0.35);
    ctx.fillStyle = '#ffffff';
    ellipse(cx - bw * 0.1, by + bodyH * 0.1, bw * 0.68, bodyH * 0.36);
    ellipse(cx - bw * 0.25, by - bodyH * 0.26, bw * 0.5, bodyH * 0.14);
    ctx.fillStyle = '#1f2a36';
    circle(cx - bw * 0.42, by - bodyH * 0.27, s * 0.03 + 1);
    circle(cx + bw * 0.02, by - bodyH * 0.27, s * 0.03 + 1);
    ctx.fillStyle = '#ff9f1c';
    ctx.beginPath();
    ctx.moveTo(cx - bw * 0.15, by - bodyH * 0.2);
    ctx.lineTo(cx - bw * 0.75, by - bodyH * 0.15);
    ctx.lineTo(cx - bw * 0.15, by - bodyH * 0.1);
    ctx.closePath();
    ctx.fill();
    // mutsje
    const top = by - bodyH / 2;
    ctx.fillStyle = '#e63946';
    ctx.beginPath(); ctx.arc(cx, top + bodyH * 0.1, bw * 0.75, Math.PI, 0); ctx.fill();
    ctx.fillStyle = '#ffffff';
    rr(cx - bw * 0.8, top + bodyH * 0.07, bw * 1.6, bodyH * 0.07, 4); ctx.fill();
    circle(cx, top + bodyH * 0.1 - bw * 0.75, s * 0.05 + 2);
    ctx.restore();
  }

  function drawBoom(o) {
    const cx = o.cx, h = o.h, bottom = BASE, top = BASE - h;
    shadow(cx, o.w);
    ctx.fillStyle = '#7a4a2a';
    ctx.fillRect(cx - h * 0.06, bottom - h * 0.2, h * 0.12, h * 0.2);
    const crownH = h * 0.84;
    const tiers = 3;
    const tierH = crownH / tiers;
    for (let i = 0; i < tiers; i++) {
      const ty = top + i * tierH;
      const hw = h * (0.14 + ((i + 1) / tiers) * 0.17);
      const tipY = i === 0 ? ty : ty - tierH * 0.35;
      ctx.fillStyle = i % 2 ? '#2f7d4a' : '#358a52';
      ctx.beginPath();
      ctx.moveTo(cx, tipY);
      ctx.lineTo(cx + hw, ty + tierH + 4);
      ctx.lineTo(cx - hw, ty + tierH + 4);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      for (let s = -1; s <= 1; s += 2) {
        ctx.beginPath();
        ctx.moveTo(cx + s * hw, ty + tierH + 4);
        ctx.lineTo(cx + s * hw * 0.55, ty + tierH - 5);
        ctx.lineTo(cx + s * hw * 0.35, ty + tierH + 4);
        ctx.closePath();
        ctx.fill();
      }
    }
    // kerstballen
    const kleuren = ['#e63946', '#ffd23f', '#3a86ff'];
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = kleuren[i];
      circle(cx + (i - 1) * h * 0.12, top + tierH * (1.1 + i * 0.7), Math.max(3, h * 0.03));
    }
    drawStarShape(cx, top - 2, Math.max(8, h * 0.08), 0, '#ffd23f', '#e0a000');
  }

  function drawSneeuwbal(o) {
    const cx = o.cx, r = o.r, cy = BASE - r;
    shadow(cx, o.w);
    ctx.fillStyle = '#ffffff';
    circle(cx, cy, r);
    ctx.fillStyle = '#dcebf7';
    ctx.beginPath(); ctx.arc(cx, cy, r, -0.2 * Math.PI, 0.8 * Math.PI); ctx.fill();
    ctx.fillStyle = '#ffffff';
    circle(cx - r * 0.08, cy - r * 0.08, r * 0.86);
    // draaiende vlekjes zodat je ziet dat hij rolt
    ctx.fillStyle = '#c7dcef';
    for (let i = 0; i < 4; i++) {
      const a = o.rot + i * Math.PI / 2;
      circle(cx + Math.cos(a) * r * 0.6, cy + Math.sin(a) * r * 0.6, r * 0.1);
    }
    // gezichtje (draait niet mee)
    ctx.fillStyle = '#1d3b63';
    circle(cx - r * 0.35, cy - r * 0.15, r * 0.1);
    circle(cx + r * 0.05, cy - r * 0.15, r * 0.1);
    ctx.strokeStyle = '#1d3b63';
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(cx - r * 0.15, cy + r * 0.1, r * 0.25, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
    ctx.fillStyle = 'rgba(255,120,150,0.45)';
    circle(cx - r * 0.55, cy + r * 0.12, r * 0.12);
  }

  function drawIjs(o) {
    const left = o.cx - o.w / 2;
    shadow(o.cx, o.w);
    for (let row = 0; row < o.rows; row++) {
      for (let col = 0; col < o.cols; col++) {
        const x = left + col * 52, y = BASE - (row + 1) * 52;
        ctx.fillStyle = '#bfe8fb';
        rr(x + 1, y + 1, 50, 50, 8); ctx.fill();
        ctx.strokeStyle = '#7cc7ea';
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.75)';
        rr(x + 8, y + 7, 10, 30, 5); ctx.fill();
        rr(x + 22, y + 7, 18, 7, 3.5); ctx.fill();
      }
    }
    ctx.fillStyle = '#ffffff';
    rr(left - 3, BASE - o.rows * 52 - 6, o.w + 6, 12, 6); ctx.fill();
  }

  function drawDoodle(o) {
    shadow(o.cx, o.w * 0.8);
    const img = DOODLE_IMGS[o.variant];
    // klein huppeltje, alsof het hondje blij staat te wachten
    const hop = Math.abs(Math.sin(t * 5 + o.seed)) * 5;
    const x = o.cx - o.w / 2, y = BASE - o.h * 0.97 - hop;
    if (img.complete && img.naturalWidth) {
      ctx.drawImage(img, x, y, o.w, o.h);
    } else {
      ctx.fillStyle = o.variant ? '#EED9B6' : '#D79F7E';
      ellipse(o.cx, BASE - o.h / 2, o.w / 2, o.h / 2);
    }
  }

  function drawObstacle(o) {
    switch (o.soort) {
      case 'sneeuwpop': drawSneeuwpop(o); break;
      case 'pinguin': drawPinguin(o); break;
      case 'boom': drawBoom(o); break;
      case 'sneeuwbal': drawSneeuwbal(o); break;
      case 'doodle': drawDoodle(o); break;
      default: drawIjs(o);
    }
  }

  function drawStarShape(x, y, r, rot, fill, stroke) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const rad = i % 2 ? r * 0.48 : r;
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
    }
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = Math.max(2, r * 0.14);
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.restore();
  }

  function drawStar(s) {
    const sy = s.y + Math.sin(t * 3 + s.seed) * 8;
    ctx.fillStyle = 'rgba(255,230,120,0.35)';
    circle(s.x, sy, 36 + Math.sin(t * 5) * 4);
    drawStarShape(s.x, sy, 28, Math.sin(t * 2 + s.seed) * 0.25, '#ffd23f', '#e09a00');
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    circle(s.x - 7, sy - 8, 4);
  }

  // ================== Tekenen: auto & effecten ==================
  function drawCar() {
    // schaduw op de grond
    const lift = clamp((groundCarY() - car.y) / 300, 0, 1);
    ctx.fillStyle = `rgba(30,70,120,${0.25 * (1 - lift * 0.6)})`;
    ellipse(car.x, BASE + 4, 70 * (1 - lift * 0.45), 11 * (1 - lift * 0.45));

    if (car.invuln > 0 && Math.floor(car.invuln * 10) % 2 === 0) ctx.globalAlpha = 0.4;
    // klein hobbeltje als de auto over de sneeuw rijdt
    const rumble = car.onGround && (state === 'play' || state === 'ready') ? Math.sin(t * 22) * 1.5 : 0;
    ctx.save();
    ctx.translate(car.x, car.y + rumble);
    ctx.rotate(car.angle);
    if (carImg.complete && carImg.naturalWidth) {
      ctx.drawImage(carImg, -car.w / 2, -car.h / 2, car.w, car.h);
    } else {
      ctx.fillStyle = '#e63946';
      rr(-car.w / 2, -car.h / 4, car.w, car.h / 2, 20); ctx.fill();
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  function drawEffects() {
    for (const p of particles) {
      ctx.globalAlpha = clamp(p.life / p.max, 0, 1);
      ctx.fillStyle = p.color;
      circle(p.x, p.y, p.r);
    }
    ctx.globalAlpha = 1;
    for (const c of confetti) {
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(c.rot);
      ctx.fillStyle = c.color;
      ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h * Math.abs(Math.cos(c.rot * 1.3)));
      ctx.restore();
    }
    for (const f of floaters) {
      const a = clamp(f.life / f.max, 0, 1);
      ctx.globalAlpha = Math.min(1, a * 2);
      const pop = 1 + Math.max(0, (a - 0.8) * 2);
      text(f.text, f.x, f.y, f.size * pop, f.color);
    }
    ctx.globalAlpha = 1;
  }

  function drawHud() {
    if (state === 'play' || state === 'dying' || state === 'over') {
      if (mode.stars) {
        drawStarShape(W / 2 - 52, 58, 30, 0, '#ffd23f', '#e09a00');
        text(String(score), W / 2 + 20, 60, 64);
      } else {
        text(String(score), W / 2, 60, 70);
      }
    }
    if (state === 'ready') {
      const bob = Math.sin(t * 6) * 8;
      text('Tik om te springen!', W / 2, H * 0.22, 54, '#ffffff');
      text('👆', car.x, car.y - car.h * 0.75 + bob, 50, '#ffffff', 'rgba(0,0,0,0)');
    }
  }

  // Feestbanner: getekend áchter de auto, zodat de kinderen hun auto blijven zien.
  function drawBanner() {
    if (banner <= 0) return;
    const appear = clamp((6 - banner) * 4, 0, 1);
    const fade = clamp(banner, 0, 1);
    const s = 0.6 + 0.4 * appear + Math.sin(t * 6) * 0.02;
    ctx.save();
    ctx.globalAlpha = fade;
    ctx.translate(W / 2, H * 0.3);
    ctx.scale(s, s);
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    rr(-340, -95, 680, 190, 40); ctx.fill();
    ctx.strokeStyle = '#ffd23f';
    ctx.lineWidth = 8;
    ctx.stroke();
    text(`🎉 ${NAAM} wordt 40! 🎉`, 0, -30, 52, '#e63946', '#ffffff');
    text('Hiep hiep hoera!', 0, 40, 44, '#3a86ff', '#ffffff');
    ctx.restore();
  }

  function render() {
    ctx.setTransform(scale * dpr, 0, 0, scale * dpr, 0, 0);
    ctx.save();
    if (shake > 0) ctx.translate(rand(-1, 1) * shake * 30, rand(-1, 1) * shake * 30);
    drawSky();
    drawPeaks(FAR_PEAKS, 0.08, 520, '#a8c3e2', '#f4f9ff');
    drawPeaks(NEAR_PEAKS, 0.18, 560, '#8eb0d6', '#ffffff');
    drawHills();
    drawGround();
    drawBanner();
    for (const o of obstacles) drawObstacle(o);
    for (const s of stars) drawStar(s);
    if (state !== 'menu') drawCar();
    drawFlakes();
    drawEffects();
    ctx.restore();
    drawHud();
  }

  // ================== Invoer ==================
  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    jump();
  });

  window.addEventListener('keydown', (e) => {
    const k = e.code;
    if (k !== 'Space' && k !== 'ArrowUp' && k !== 'KeyW' && k !== 'Enter') return;
    e.preventDefault();
    if (e.repeat) return;
    if (state === 'menu') startGame('kids');
    else if (state === 'over') { if (t - overAt > 0.8) startGame(modeKey); }
    else jump();
  });

  const tap = (id, fn) => el(id).addEventListener('click', (e) => { e.stopPropagation(); fn(); });
  tap('btnKids', () => startGame('kids'));
  tap('btnPapa', () => startGame('papa'));
  tap('btnAgain', () => startGame(modeKey));
  tap('btnMenu', showMenu);
  tap('btnHome', showMenu);
  const btnSound = el('btnSound');
  const syncSound = () => { btnSound.textContent = muted ? '🔇' : '🔊'; };
  syncSound();
  tap('btnSound', () => {
    muted = !muted;
    localStorage.setItem('papa40-muted', muted ? '1' : '0');
    syncSound();
    ensureAudio();
    syncMusic();
  });
  // Knoppen niet laten "doortikken" naar het canvas.
  document.querySelectorAll('button').forEach((b) => b.addEventListener('pointerdown', (e) => e.stopPropagation()));

  // ================== Loop ==================
  let lastTime = performance.now();
  document.addEventListener('visibilitychange', () => { lastTime = performance.now(); syncMusic(); });
  function frame(now) {
    const dt = Math.min(0.033, Math.max(0, (now - lastTime) / 1000));
    lastTime = now;
    update(dt);
    render();
    requestAnimationFrame(frame);
  }
  if (params.has('debug')) {
    window.__dbg = { get: () => ({ car, obstacles, score, state, speed }), jump, startGame, music };
  }
  showMenu();
  requestAnimationFrame(frame);
})();
