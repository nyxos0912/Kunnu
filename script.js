/* ==========================================================================
   Happy Birthday · 29 December
   Pure Vanilla JavaScript — zero frameworks, zero dependencies
   ========================================================================== */

(function () {
  "use strict";

  /* ------------------------------------------------------------------------
     EASY CUSTOMIZATION
     You can also edit the placeholders directly inside index.html:
       - Group photo: src="./assets/group-photo.jpg"
       - Final URL placeholder: [FINAL_SURPRISE_URL]
     ------------------------------------------------------------------------ */
  var PHOTO_PLACEHOLDER_TOKEN = "[GROUP_PHOTO_1]";
  var URL_PLACEHOLDER_TOKEN = "[FINAL_SURPRISE_URL]";

  var prefersReducedMotion =
    window.matchMedia &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ------------------------------------------------------------------------
     DOM Elements
     ------------------------------------------------------------------------ */
  var body = document.body;
  var canvas = document.getElementById("ambient-canvas");
  var pageWelcome = document.getElementById("page-welcome");
  var pageCelebration = document.getElementById("page-celebration");
  var btnBegin = document.getElementById("btn-begin");
  var btnBack = document.getElementById("btn-back");
  var btnSound = document.getElementById("btn-sound");
  var soundLabel = document.getElementById("sound-label");

  var groupPhoto = document.getElementById("group-photo");
  var photoPlaceholder = document.getElementById("photo-placeholder");

  var cakeBlock = document.getElementById("cake-block");
  var cakeStage = document.getElementById("cake-stage");
  var cakeActions = document.getElementById("cake-actions");
  var btnBlow = document.getElementById("btn-blow");
  var btnCut = document.getElementById("btn-cut");
  var cutWrap = document.getElementById("cut-wrap");
  var btnRelight = document.getElementById("btn-relight");
  var candles = Array.prototype.slice.call(document.querySelectorAll(".candle"));

  var wishReveal = document.getElementById("wish-reveal");
  var wishTitle = document.getElementById("wish-title");
  var wishCopy = document.getElementById("wish-copy");
  var surpriseWrap = document.getElementById("surprise-wrap");
  var btnSurprise = document.getElementById("btn-surprise");
  var surpriseNotice = document.getElementById("surprise-notice");

  /* Interaction state */
  var candlesBlown = false;
  var cakeCut = false;
  var sequenceTimers = [];
  var isTransitioning = false;

  /* ------------------------------------------------------------------------
     1. Soothing Acoustic Nylon-String Guitar Engine (Web Audio API)
        Uses cached Karplus-Strong plucked-string buffers + warm body EQ
        + gentle stereo room reverb. Zero external audio files required!
     ------------------------------------------------------------------------ */
  var audioCtx = null;
  var masterGain = null;
  var dryGain = null;
  var reverbNode = null;
  var guitarPlaying = false;
  var userMutedGuitar = false;
  var loopTimer = null;
  var noteBufferCache = {};
  var barIndex = 0;

  /* Soothing warm Gmaj7 -> Em9 -> Cmaj7 -> D6sus4 fingerpicking progression (MIDI notes) */
  var GUITAR_PROGRESSION = [
    // Gmaj7: G2, D3, B3, F#4, D4, B3
    [43, 50, 59, 66, 62, 59, 50, 59],
    // Em9: E2, B2, G3, F#4, D4, B3
    [40, 47, 55, 66, 62, 59, 55, 47],
    // Cmaj7: C3, G3, E4, B4, G4, E4
    [48, 55, 64, 71, 67, 64, 55, 64],
    // D6sus4 / Dadd9: D3, A3, E4, F#4, B3, A3
    [50, 57, 64, 66, 59, 57, 62, 57],
  ];

  function midiToFreq(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  function createWarmRoomImpulse(ctx, seconds, decay) {
    var length = Math.floor(ctx.sampleRate * seconds);
    var impulse = ctx.createBuffer(2, length, ctx.sampleRate);
    for (var ch = 0; ch < 2; ch++) {
      var data = impulse.getChannelData(ch);
      var prev = 0;
      for (var i = 0; i < length; i++) {
        var env = Math.pow(1 - i / length, decay);
        var white = (Math.random() * 2 - 1) * env;
        /* Low-pass smooth the reverb tail so it sounds velvety, never hissy */
        prev = prev * 0.72 + white * 0.28;
        data[i] = prev;
      }
    }
    return impulse;
  }

  function ensureAudioContext() {
    if (!audioCtx) {
      var AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      audioCtx = new AudioCtx();

      /* Master gentle volume bus */
      masterGain = audioCtx.createGain();
      masterGain.gain.value = 0.0001;

      /* Warm wooden acoustic body EQ */
      var bodyLow = audioCtx.createBiquadFilter();
      bodyLow.type = "lowshelf";
      bodyLow.frequency.value = 210;
      bodyLow.gain.value = 3.2;

      var gentleRoll = audioCtx.createBiquadFilter();
      gentleRoll.type = "lowpass";
      gentleRoll.frequency.value = 2800;
      gentleRoll.Q.value = 0.65;

      /* Dry + lush soft room reverb split */
      dryGain = audioCtx.createGain();
      dryGain.gain.value = 0.78;

      var wetGain = audioCtx.createGain();
      wetGain.gain.value = 0.44;

      reverbNode = audioCtx.createConvolver();
      reverbNode.buffer = createWarmRoomImpulse(audioCtx, 2.7, 2.8);

      bodyLow.connect(gentleRoll);
      gentleRoll.connect(dryGain);
      gentleRoll.connect(reverbNode);
      dryGain.connect(masterGain);
      reverbNode.connect(wetGain);
      wetGain.connect(masterGain);
      masterGain.connect(audioCtx.destination);

      /* Keep reference for per-note routing */
      masterGain._inputNode = bodyLow;
    }

    if (audioCtx.state === "suspended") {
      audioCtx.resume().catch(function () {});
    }
    return audioCtx;
  }

  /* Warm Karplus-Strong nylon-string pluck generator (cached per MIDI note) */
  function getPluckBuffer(midi) {
    if (noteBufferCache[midi]) return noteBufferCache[midi];
    if (!audioCtx) return null;

    var sr = audioCtx.sampleRate;
    var freq = midiToFreq(midi);
    var duration = midi < 50 ? 3.8 : 2.9;
    var totalSamples = Math.floor(sr * duration);
    var buffer = audioCtx.createBuffer(1, totalSamples, sr);
    var output = buffer.getChannelData(0);

    var delayLen = Math.max(2, Math.round(sr / freq));
    var ring = new Float32Array(delayLen);

    /* Soft finger-plucked excitation (smoothed pink-ish impulse) */
    var smooth = 0;
    for (var k = 0; k < delayLen; k++) {
      var raw = Math.random() * 2 - 1;
      smooth = smooth * 0.62 + raw * 0.38;
      ring[k] = smooth;
    }

    /* Lower damping for warm nylon-string sweetness */
    var damping = midi < 50 ? 0.9968 : 0.9956;
    var idx = 0;
    var attackSamples = Math.floor(sr * 0.012);

    for (var i = 0; i < totalSamples; i++) {
      var nextIdx = (idx + 1) % delayLen;
      var sample = 0.5 * (ring[idx] + ring[nextIdx]) * damping;
      ring[idx] = sample;
      /* Soft pluck attack envelope so there is zero click */
      var env = i < attackSamples ? i / attackSamples : 1;
      /* Gentle fade on the last 12% of the tail */
      if (i > totalSamples * 0.88) {
        env *= 1 - (i - totalSamples * 0.88) / (totalSamples * 0.12);
      }
      output[i] = sample * env * 0.72;
      idx = nextIdx;
    }

    noteBufferCache[midi] = buffer;
    return buffer;
  }

  function playGuitarNote(midi, whenOffset, velocity, panValue) {
    if (!audioCtx || !masterGain || !masterGain._inputNode) return;
    var buf = getPluckBuffer(midi);
    if (!buf) return;

    var src = audioCtx.createBufferSource();
    src.buffer = buf;

    var noteGain = audioCtx.createGain();
    var now = audioCtx.currentTime + (whenOffset || 0);
    var vol = Math.min(0.45, Math.max(0.05, velocity || 0.2));
    noteGain.gain.setValueAtTime(vol, now);

    if (audioCtx.createStereoPanner) {
      var panner = audioCtx.createStereoPanner();
      panner.pan.setValueAtTime(panValue || 0, now);
      src.connect(noteGain);
      noteGain.connect(panner);
      panner.connect(masterGain._inputNode);
    } else {
      src.connect(noteGain);
      noteGain.connect(masterGain._inputNode);
    }

    src.start(now);
  }

  function playWarmStrum(midiChord, baseVolume) {
    var ctx = ensureAudioContext();
    if (!ctx || !masterGain) return;
    var now = ctx.currentTime;
    if (masterGain.gain.value < 0.05 && !userMutedGuitar) {
      masterGain.gain.cancelScheduledValues(now);
      masterGain.gain.setTargetAtTime(0.62, now, 0.08);
    }
    if (userMutedGuitar) return;

    midiChord.forEach(function (note, idx) {
      var delay = idx * 0.058 + Math.random() * 0.014;
      var vel = (baseVolume || 0.24) * (1 - idx * 0.055);
      var pan = -0.25 + (idx / Math.max(1, midiChord.length - 1)) * 0.5;
      playGuitarNote(note, delay, vel, pan);
    });
  }

  /* Soft celebratory party popper sound (crisp muffled pop + fluttering paper shimmer) */
  function playPopperSound() {
    if (userMutedGuitar) return;
    var ctx = ensureAudioContext();
    if (!ctx || !masterGain) return;

    var now = ctx.currentTime;

    /* 1. Soft hollow cardboard "pop" thump */
    var osc = ctx.createOscillator();
    var oscGain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(195, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.11);
    oscGain.gain.setValueAtTime(0.32, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(oscGain);
    oscGain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.15);

    /* 2. Crisp short confetti burst crackle */
    var burstLen = Math.floor(ctx.sampleRate * 0.18);
    var burstBuf = ctx.createBuffer(1, burstLen, ctx.sampleRate);
    var ch = burstBuf.getChannelData(0);
    for (var i = 0; i < burstLen; i++) {
      var env = Math.pow(1 - i / burstLen, 2.6);
      ch[i] = (Math.random() * 2 - 1) * env;
    }

    var noise = ctx.createBufferSource();
    noise.buffer = burstBuf;
    var band = ctx.createBiquadFilter();
    band.type = "bandpass";
    band.frequency.setValueAtTime(1650, now);
    band.Q.value = 0.85;

    var noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.36, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

    noise.connect(band);
    band.connect(noiseGain);
    noiseGain.connect(ctx.destination);
    noise.start(now);

    /* 3. Second twin popper tiny offset */
    var osc2 = ctx.createOscillator();
    var osc2Gain = ctx.createGain();
    osc2.type = "triangle";
    osc2.frequency.setValueAtTime(220, now + 0.14);
    osc2.frequency.exponentialRampToValueAtTime(58, now + 0.25);
    osc2Gain.gain.setValueAtTime(0.24, now + 0.14);
    osc2Gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc2.connect(osc2Gain);
    osc2Gain.connect(ctx.destination);
    osc2.start(now + 0.14);
    osc2.stop(now + 0.29);

    var noise2 = ctx.createBufferSource();
    noise2.buffer = burstBuf;
    var band2 = ctx.createBiquadFilter();
    band2.type = "bandpass";
    band2.frequency.setValueAtTime(1900, now + 0.14);
    band2.Q.value = 0.9;
    var n2Gain = ctx.createGain();
    n2Gain.gain.setValueAtTime(0.28, now + 0.14);
    n2Gain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
    noise2.connect(band2);
    band2.connect(n2Gain);
    n2Gain.connect(ctx.destination);
    noise2.start(now + 0.14);
  }

  function scheduleNextBar() {
    if (!guitarPlaying || !audioCtx) return;

    var pattern = GUITAR_PROGRESSION[barIndex % GUITAR_PROGRESSION.length];
    barIndex += 1;

    var beatSec = 0.56; // unhurried, relaxing ~107 eighth-note pulse
    var barDurationMs = Math.round(pattern.length * beatSec * 1000);

    pattern.forEach(function (note, idx) {
      var humanOffset = (Math.random() - 0.5) * 0.025;
      var timeOffset = Math.max(0, idx * beatSec + humanOffset);
      /* Gentle dynamic contour: bass notes slightly warmer, top melody breathes softly */
      var velocity = idx === 0 ? 0.26 : idx === 3 ? 0.22 : 0.165 + Math.random() * 0.03;
      var pan = idx % 2 === 0 ? -0.14 : 0.16;
      playGuitarNote(note, timeOffset, velocity, pan);
    });

    loopTimer = window.setTimeout(scheduleNextBar, barDurationMs);
  }

  function updateSoundButtonUI() {
    if (!btnSound) return;
    btnSound.classList.toggle("is-playing", guitarPlaying);
    btnSound.setAttribute("aria-pressed", guitarPlaying ? "true" : "false");
    btnSound.setAttribute(
      "aria-label",
      guitarPlaying ? "Mute guitar music" : "Turn guitar music on"
    );
    if (soundLabel) {
      soundLabel.textContent = guitarPlaying ? "Guitar on" : "Guitar off";
    }
  }

  function startGuitar() {
    if (guitarPlaying) return;
    var ctx = ensureAudioContext();
    if (!ctx || !masterGain) return;

    userMutedGuitar = false;
    guitarPlaying = true;
    var now = ctx.currentTime;
    masterGain.gain.cancelScheduledValues(now);
    masterGain.gain.setTargetAtTime(0.62, now, 0.35);

    updateSoundButtonUI();
    scheduleNextBar();
  }

  function stopGuitar(isExplicitMute) {
    if (isExplicitMute) userMutedGuitar = true;
    guitarPlaying = false;
    if (loopTimer) {
      window.clearTimeout(loopTimer);
      loopTimer = null;
    }
    if (audioCtx && masterGain) {
      var now = audioCtx.currentTime;
      masterGain.gain.cancelScheduledValues(now);
      masterGain.gain.setTargetAtTime(0.0001, now, 0.22);
    }
    updateSoundButtonUI();
  }

  if (btnSound) {
    btnSound.addEventListener("click", function () {
      if (guitarPlaying) {
        stopGuitar(true);
      } else {
        startGuitar();
      }
    });
  }

  /* ------------------------------------------------------------------------
     2. Ambient Canvas: Floating Stars, Sparkles & Twin Bursting Party Poppers
     ------------------------------------------------------------------------ */
  var stars = [];
  var burstParticles = [];
  var confettiPieces = [];
  var popperFlashes = [];
  var ctx2d = canvas ? canvas.getContext("2d") : null;
  var viewW = window.innerWidth;
  var viewH = window.innerHeight;
  var rafId = null;

  function resizeCanvas() {
    if (!canvas || !ctx2d) return;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    viewW = window.innerWidth;
    viewH = window.innerHeight;
    canvas.width = Math.round(viewW * dpr);
    canvas.height = Math.round(viewH * dpr);
    canvas.style.width = viewW + "px";
    canvas.style.height = viewH + "px";
    ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function createStars() {
    var count = viewW < 640 ? 34 : 58;
    stars = [];
    for (var i = 0; i < count; i++) {
      var isWarm = Math.random() < 0.65;
      stars.push({
        x: Math.random() * viewW,
        y: Math.random() * viewH,
        radius: 0.7 + Math.random() * 1.6,
        alphaBase: 0.14 + Math.random() * 0.42,
        phase: Math.random() * Math.PI * 2,
        twinkleSpeed: 0.008 + Math.random() * 0.016,
        driftY: -(0.06 + Math.random() * 0.16),
        driftX: (Math.random() - 0.5) * 0.08,
        hue: isWarm ? "244, 208, 148" : "238, 224, 232",
        isSparkle: Math.random() < 0.16,
      });
    }
  }

  function spawnWishSparkles() {
    if (!cakeStage || prefersReducedMotion) return;
    var rect = cakeStage.getBoundingClientRect();
    var originX = rect.left + rect.width * 0.5;
    var originY = rect.top + rect.height * 0.34;
    var colors = ["248, 214, 150", "255, 238, 202", "232, 166, 168", "245, 194, 118"];

    for (var i = 0; i < 28; i++) {
      var angle = -Math.PI + Math.random() * Math.PI;
      var speed = 0.8 + Math.random() * 2.4;
      burstParticles.push({
        x: originX + (Math.random() - 0.5) * 76,
        y: originY + (Math.random() - 0.5) * 14,
        vx: Math.cos(angle) * speed * (0.65 + Math.random() * 0.6),
        vy: Math.sin(angle) * speed - (0.7 + Math.random() * 1.1),
        radius: 1 + Math.random() * 2.1,
        life: 0,
        maxLife: 85 + Math.random() * 55,
        color: colors[Math.floor(Math.random() * colors.length)],
        isStar: Math.random() < 0.45,
      });
    }
  }

  /* Twin celebratory party poppers launching confetti ribbons & foil from left + right */
  function firePartyPopperCannon(fromLeft, pieceCount) {
    if (prefersReducedMotion) return;

    var originX = fromLeft ? Math.max(18, viewW * 0.08) : Math.min(viewW - 18, viewW * 0.92);
    var originY = Math.min(viewH * 0.72, viewH - 70);

    /* Subtle warm pop flash ring at cannon mouth */
    popperFlashes.push({
      x: originX,
      y: originY,
      radius: 6,
      maxRadius: 68,
      life: 0,
      maxLife: 24,
    });

    var palette = [
      "#f2c87b", // warm gold foil
      "#fae0aa", // champagne
      "#e29396", // dusty rose
      "#f7efe5", // warm ivory
      "#d47d82", // berry blush
      "#e6b15c", // amber gold
      "#c9a7c7", // soft twilight lavender
    ];

    for (var i = 0; i < pieceCount; i++) {
      var baseAngle = fromLeft ? -Math.PI * 0.34 : -Math.PI * 0.66;
      var spread = (Math.random() - 0.5) * 0.95;
      var angle = baseAngle + spread;
      var speed = (viewW < 640 ? 6.5 : 8.5) + Math.random() * (viewW < 640 ? 7.5 : 9.5);

      var shapes = ["rect", "ribbon", "circle"];
      var shape = shapes[Math.floor(Math.random() * shapes.length)];

      confettiPieces.push({
        x: originX,
        y: originY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        w: shape === "ribbon" ? 4 + Math.random() * 2.5 : 6 + Math.random() * 5,
        h: shape === "ribbon" ? 16 + Math.random() * 10 : 5 + Math.random() * 4,
        color: palette[Math.floor(Math.random() * palette.length)],
        shape: shape,
        rotation: Math.random() * Math.PI * 2,
        rotSpeed: (Math.random() - 0.5) * 0.24,
        tilt: Math.random() * Math.PI * 2,
        tiltSpeed: 0.08 + Math.random() * 0.14,
        wobblePhase: Math.random() * Math.PI * 2,
        drag: 0.978 + Math.random() * 0.012,
        gravity: 0.16 + Math.random() * 0.08,
        life: 0,
        maxLife: 195 + Math.random() * 95,
      });
    }
  }

  function burstPartyPoppers() {
    playPopperSound();
    firePartyPopperCannon(true, viewW < 640 ? 52 : 68);
    firePartyPopperCannon(false, viewW < 640 ? 52 : 68);

    /* Joyful second volley right after for extra celebratory fullness */
    sequenceTimers.push(
      window.setTimeout(function () {
        firePartyPopperCannon(true, viewW < 640 ? 28 : 40);
        firePartyPopperCannon(false, viewW < 640 ? 28 : 40);
      }, 260)
    );
  }

  function drawFourPointStar(x, y, size, color, alpha) {
    ctx2d.save();
    ctx2d.translate(x, y);
    ctx2d.fillStyle = "rgba(" + color + "," + alpha.toFixed(3) + ")";
    ctx2d.beginPath();
    ctx2d.moveTo(0, -size);
    ctx2d.quadraticCurveTo(size * 0.16, -size * 0.16, size, 0);
    ctx2d.quadraticCurveTo(size * 0.16, size * 0.16, 0, size);
    ctx2d.quadraticCurveTo(-size * 0.16, size * 0.16, -size, 0);
    ctx2d.quadraticCurveTo(-size * 0.16, -size * 0.16, 0, -size);
    ctx2d.closePath();
    ctx2d.fill();
    ctx2d.restore();
  }

  function renderFrame() {
    if (!ctx2d) return;
    ctx2d.clearRect(0, 0, viewW, viewH);

    /* Subtle floating stars & dust particles */
    for (var i = 0; i < stars.length; i++) {
      var s = stars[i];
      if (!prefersReducedMotion) {
        s.phase += s.twinkleSpeed;
        s.y += s.driftY;
        s.x += s.driftX;

        if (s.y < -8) {
          s.y = viewH + 8;
          s.x = Math.random() * viewW;
        }
        if (s.x < -8) s.x = viewW + 8;
        if (s.x > viewW + 8) s.x = -8;
      }

      var twinkle = 0.55 + 0.45 * Math.sin(s.phase);
      var alpha = s.alphaBase * twinkle;

      if (s.isSparkle) {
        drawFourPointStar(s.x, s.y, s.radius * 3.1, s.hue, alpha);
      } else {
        ctx2d.beginPath();
        ctx2d.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
        ctx2d.fillStyle = "rgba(" + s.hue + "," + alpha.toFixed(3) + ")";
        ctx2d.fill();
      }
    }

    /* Gentle celebratory wish sparkles after blowing out the candles */
    for (var j = burstParticles.length - 1; j >= 0; j--) {
      var p = burstParticles[j];
      p.life += 1;
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.018;
      p.vx *= 0.992;

      var progress = p.life / p.maxLife;
      if (progress >= 1) {
        burstParticles.splice(j, 1);
        continue;
      }

      var pAlpha = Math.sin(progress * Math.PI) * 0.92;
      if (p.isStar) {
        drawFourPointStar(p.x, p.y, p.radius * 2.6, p.color, pAlpha);
      } else {
        ctx2d.beginPath();
        ctx2d.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx2d.fillStyle = "rgba(" + p.color + "," + pAlpha.toFixed(3) + ")";
        ctx2d.fill();
      }
    }

    /* Brief warm burst flash rings at party popper launch points */
    for (var f = popperFlashes.length - 1; f >= 0; f--) {
      var fl = popperFlashes[f];
      fl.life += 1;
      var fp = fl.life / fl.maxLife;
      if (fp >= 1) {
        popperFlashes.splice(f, 1);
        continue;
      }
      var r = fl.radius + (fl.maxRadius - fl.radius) * Math.sin(fp * Math.PI * 0.5);
      ctx2d.beginPath();
      ctx2d.arc(fl.x, fl.y, r, 0, Math.PI * 2);
      ctx2d.strokeStyle = "rgba(248, 214, 150, " + ((1 - fp) * 0.55).toFixed(3) + ")";
      ctx2d.lineWidth = 3 * (1 - fp);
      ctx2d.stroke();
    }

    /* Fluttering confetti ribbons & foil from party poppers */
    for (var c = confettiPieces.length - 1; c >= 0; c--) {
      var cf = confettiPieces[c];
      cf.life += 1;
      cf.vx *= cf.drag;
      cf.vy = cf.vy * cf.drag + cf.gravity;
      cf.wobblePhase += 0.09;
      cf.x += cf.vx + Math.sin(cf.wobblePhase) * 0.55;
      cf.y += cf.vy;
      cf.rotation += cf.rotSpeed;
      cf.tilt += cf.tiltSpeed;

      var cp = cf.life / cf.maxLife;
      if (cp >= 1 || cf.y > viewH + 40) {
        confettiPieces.splice(c, 1);
        continue;
      }

      var cAlpha = cp < 0.72 ? 0.96 : Math.max(0, (1 - cp) / 0.28);
      var flipScale = 0.3 + 0.7 * Math.abs(Math.cos(cf.tilt));

      ctx2d.save();
      ctx2d.globalAlpha = cAlpha;
      ctx2d.translate(cf.x, cf.y);
      ctx2d.rotate(cf.rotation);
      ctx2d.scale(1, flipScale);
      ctx2d.fillStyle = cf.color;

      if (cf.shape === "circle") {
        ctx2d.beginPath();
        ctx2d.arc(0, 0, cf.w * 0.48, 0, Math.PI * 2);
        ctx2d.fill();
      } else if (cf.shape === "ribbon") {
        ctx2d.fillRect(-cf.w * 0.5, -cf.h * 0.5, cf.w, cf.h);
      } else {
        ctx2d.fillRect(-cf.w * 0.5, -cf.h * 0.5, cf.w, cf.h);
      }
      ctx2d.restore();
    }

    if (
      !prefersReducedMotion ||
      burstParticles.length > 0 ||
      confettiPieces.length > 0 ||
      popperFlashes.length > 0
    ) {
      rafId = window.requestAnimationFrame(renderFrame);
    }
  }

  function initAmbientCanvas() {
    if (!canvas || !ctx2d) return;
    resizeCanvas();
    createStars();
    renderFrame();

    var resizeTimer = null;
    window.addEventListener("resize", function () {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(function () {
        resizeCanvas();
        createStars();
        if (prefersReducedMotion) renderFrame();
      }, 150);
    });

    document.addEventListener("visibilitychange", function () {
      if (document.hidden && rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      } else if (!document.hidden && rafId === null && !prefersReducedMotion) {
        rafId = window.requestAnimationFrame(renderFrame);
      }
    });
  }

  /* ------------------------------------------------------------------------
     3. Smooth Page Transitions (Page 1 <-> Page 2)
     ------------------------------------------------------------------------ */
  function transitionToScreen(fromEl, toEl) {
    if (!fromEl || !toEl || isTransitioning) return;
    isTransitioning = true;

    fromEl.classList.add("is-exiting");
    fromEl.classList.remove("is-active");

    var exitDelay = prefersReducedMotion ? 0 : 420;
    window.setTimeout(function () {
      fromEl.hidden = true;
      fromEl.classList.remove("is-exiting");

      toEl.hidden = false;
      window.scrollTo({ top: 0, behavior: "auto" });

      /* Force reflow so incoming transition always plays reliably on Android */
      void toEl.offsetWidth;

      window.requestAnimationFrame(function () {
        toEl.classList.add("is-active");
        isTransitioning = false;
      });
    }, exitDelay);
  }

  if (btnBegin) {
    btnBegin.addEventListener("click", function () {
      /* Gently start the soothing acoustic guitar on the first user gesture */
      if (!userMutedGuitar) {
        startGuitar();
      }
      transitionToScreen(pageWelcome, pageCelebration);
    });
  }

  if (btnBack) {
    btnBack.addEventListener("click", function () {
      transitionToScreen(pageCelebration, pageWelcome);
    });
  }

  /* ------------------------------------------------------------------------
     4. Group Photo Placeholder Handling (No Broken Image Icon)
     ------------------------------------------------------------------------ */
  function showPhotoPlaceholder() {
    if (groupPhoto) groupPhoto.hidden = true;
    if (photoPlaceholder) photoPlaceholder.hidden = false;
  }

  function showRealPhoto() {
    if (photoPlaceholder) photoPlaceholder.hidden = true;
    if (groupPhoto) groupPhoto.hidden = false;
  }

  function initGroupPhoto() {
    if (!groupPhoto) return;
    var rawSrc = (groupPhoto.getAttribute("src") || "").trim();

    if (!rawSrc || rawSrc.indexOf(PHOTO_PLACEHOLDER_TOKEN) !== -1) {
      showPhotoPlaceholder();
      return;
    }

    groupPhoto.addEventListener("load", showRealPhoto);
    groupPhoto.addEventListener("error", showPhotoPlaceholder);

    if (groupPhoto.complete) {
      if (groupPhoto.naturalWidth > 0) {
        showRealPhoto();
      } else {
        showPhotoPlaceholder();
      }
    }
  }

  /* ------------------------------------------------------------------------
     5. Interactive Birthday Cake: Blow Candles -> Cut Cake -> Poppers! -> Surprise
     ------------------------------------------------------------------------ */
  function clearSequenceTimers() {
    while (sequenceTimers.length > 0) {
      window.clearTimeout(sequenceTimers.pop());
    }
  }

  function blowOutCandles() {
    if (candlesBlown) return;
    candlesBlown = true;
    clearSequenceTimers();

    if (btnBlow) btnBlow.disabled = true;
    if (cakeActions) cakeActions.classList.add("is-hiding");

    /* Sweep naturally across the 5 candles as if blown by one soft breath */
    var order = [2, 1, 3, 0, 4];
    var step = prefersReducedMotion ? 0 : 95;

    order.forEach(function (candleIdx, i) {
      var candle = candles[candleIdx];
      if (!candle) return;

      var puffDelay = i * step;
      var outDelay = puffDelay + (prefersReducedMotion ? 0 : 140);

      sequenceTimers.push(
        window.setTimeout(function () {
          candle.classList.add("is-puffing");
        }, puffDelay)
      );

      sequenceTimers.push(
        window.setTimeout(function () {
          candle.classList.remove("is-puffing");
          candle.classList.add("is-extinguished");
        }, outDelay)
      );
    });

    /* Dim ambient candlelight gently, play soft harmonic shimmer & sparkles */
    sequenceTimers.push(
      window.setTimeout(function () {
        if (cakeBlock) cakeBlock.classList.add("is-blown");
        body.classList.add("is-candles-out");
        spawnWishSparkles();
        /* Soft Gmaj9 chime chord on candle blow-out */
        playWarmStrum([55, 59, 62, 66, 71], 0.16);
      }, prefersReducedMotion ? 0 : 420)
    );

    sequenceTimers.push(
      window.setTimeout(function () {
        if (cakeActions) cakeActions.hidden = true;
      }, prefersReducedMotion ? 0 : 480)
    );

    /* Reveal "Wish made? ✨" message & the "Cut the Cake 🍰" button */
    sequenceTimers.push(
      window.setTimeout(function () {
        if (wishTitle) wishTitle.textContent = "Wish made? ✨";
        if (wishCopy) {
          wishCopy.textContent = "Now let's cut the cake and celebrate properly.";
        }
        if (wishReveal) {
          wishReveal.hidden = false;
          void wishReveal.offsetWidth;
          wishReveal.classList.add("is-visible");
        }
        if (cutWrap) {
          cutWrap.hidden = false;
          void cutWrap.offsetWidth;
          cutWrap.classList.add("is-visible");
        }
      }, prefersReducedMotion ? 0 : 880)
    );
  }

  function cutTheCake() {
    if (!candlesBlown || cakeCut) return;
    cakeCut = true;

    if (btnCut) btnCut.disabled = true;
    if (cutWrap) {
      cutWrap.classList.remove("is-visible");
    }

    /* Trigger smooth brass/walnut knife glide & layered cake slice separation */
    if (cakeBlock) {
      cakeBlock.classList.add("is-cutting", "is-cut");
    }

    sequenceTimers.push(
      window.setTimeout(function () {
        if (cutWrap) cutWrap.hidden = true;
      }, prefersReducedMotion ? 0 : 320)
    );

    /* Burst twin party poppers right as the knife completes the slice! */
    sequenceTimers.push(
      window.setTimeout(function () {
        burstPartyPoppers();
        /* Lush joyful acoustic Gmaj9 chord shimmer */
        playWarmStrum([43, 50, 55, 59, 62, 66, 71, 74], 0.22);

        if (wishTitle) wishTitle.textContent = "Happy Birthday! 🎉";
        if (wishCopy) {
          wishCopy.textContent =
            "I hope this year brings you everything you just wished for—and a few wonderful surprises you didn't even think to ask for.";
        }
      }, prefersReducedMotion ? 0 : 560)
    );

    /* Reveal the Final Surprise button right after the celebratory popper burst */
    sequenceTimers.push(
      window.setTimeout(function () {
        if (surpriseWrap) {
          surpriseWrap.hidden = false;
          void surpriseWrap.offsetWidth;
          surpriseWrap.classList.add("is-visible");
        }
      }, prefersReducedMotion ? 0 : 1220)
    );
  }

  function relightCandles() {
    clearSequenceTimers();
    candlesBlown = false;
    cakeCut = false;

    candles.forEach(function (candle) {
      candle.classList.remove("is-puffing", "is-extinguished");
      void candle.getBoundingClientRect();
    });

    if (cakeBlock) {
      cakeBlock.classList.remove("is-blown", "is-cutting", "is-cut");
    }
    body.classList.remove("is-candles-out");

    if (surpriseNotice) surpriseNotice.hidden = true;

    if (surpriseWrap) {
      surpriseWrap.classList.remove("is-visible");
      surpriseWrap.hidden = true;
    }

    if (cutWrap) {
      cutWrap.classList.remove("is-visible");
      cutWrap.hidden = true;
    }
    if (btnCut) btnCut.disabled = false;

    if (wishReveal) {
      wishReveal.classList.remove("is-visible");
      wishReveal.hidden = true;
    }

    if (cakeActions) {
      cakeActions.hidden = false;
      cakeActions.classList.remove("is-hiding");
    }
    if (btnBlow) {
      btnBlow.disabled = false;
    }
  }

  if (btnBlow) {
    btnBlow.addEventListener("click", blowOutCandles);
  }

  if (btnCut) {
    btnCut.addEventListener("click", cutTheCake);
  }

  /* Also allow tapping the cake directly on touch screens to blow out or cut */
  if (cakeStage) {
    cakeStage.addEventListener("click", function () {
      if (!candlesBlown) {
        blowOutCandles();
      } else if (!cakeCut) {
        cutTheCake();
      }
    });
  }

  if (btnRelight) {
    btnRelight.addEventListener("click", relightCandles);
  }

  /* ------------------------------------------------------------------------
     6. Final Surprise Button (Gracefully Handles Placeholder URL)
     ------------------------------------------------------------------------ */
  if (btnSurprise) {
    btnSurprise.addEventListener("click", function (event) {
      var href = (btnSurprise.getAttribute("href") || "").trim();
      var isPlaceholder =
        !href || href === "#" || href.indexOf(URL_PLACEHOLDER_TOKEN) !== -1;

      if (isPlaceholder) {
        event.preventDefault();
        if (surpriseNotice) {
          surpriseNotice.hidden = false;
        }
      }
    });
  }

  /* ------------------------------------------------------------------------
     Initialize
     ------------------------------------------------------------------------ */
  initAmbientCanvas();
  initGroupPhoto();
  updateSoundButtonUI();
})();
