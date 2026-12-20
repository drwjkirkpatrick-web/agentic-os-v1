/* AOSAudio — procedural LCARS chirps + a small generative ambient engine.
   No audio files: oscillators, noise buffers, filters and LFOs only.
   Audio goes through one master gain → analyser → destination. */
(function (global) {
  'use strict';
  let ctx = null, master = null, analyser = null, noiseBuf = null;
  const engine = { playing: false, current: null, parts: [], timers: [], vol: 0.7, muted: false };

  const TRACKS = [
    { id: 'ambient', name: 'LCARS AMBIENCE', desc: 'Slow detuned pads — the bridge at rest.' },
    { id: 'warp', name: 'WARP DRIVE', desc: 'Low plasma hum with a slow pulse.' },
    { id: 'subspace', name: 'SUBSPACE STATIC', desc: 'Band-passed noise sweeping like a sensor band.' },
    { id: 'chime', name: 'BRIDGE CHIME', desc: 'Soft pentatonic bell tones over a low drone.' },
    { id: 'alert', name: 'RED ALERT LOOP', desc: 'Two-tone klaxon pulse — use sparingly.' }
  ];

  function prefs() { try { return global.AOSStore.get('prefs', {}) || {}; } catch (e) { return {}; } }

  function ensure() {
    if (!ctx) {
      const AC = global.AudioContext || global.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.7;
      analyser = ctx.createAnalyser();
      analyser.fftSize = 256; analyser.smoothingTimeConstant = 0.78;
      master.connect(analyser);
      analyser.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') { ctx.resume().catch(function () {}); }
    applyVol();
    return ctx;
  }
  function applyVol() {
    if (!master) return;
    const p = prefs();
    const raw = p.volume == null ? 0.7 : Number(p.volume);
    const v = Math.max(0, Math.min(1, raw > 1 ? raw / 100 : raw));   /* prefs.volume may be 0–100 */
    const mute = p.muted === true;
    master.gain.value = mute ? 0 : v;
  }
  function getNoise(c) {
    if (!noiseBuf) {
      noiseBuf = c.createBuffer(1, c.sampleRate * 3, c.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    return noiseBuf;
  }

  function tone(freq, dur, type, gain, t0, dest) {
    const c = ensure(); if (!c) return;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type || 'sine';
    const t = (t0 == null ? c.currentTime : t0);
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * 0.6), t + dur);
    g.gain.setValueAtTime(gain == null ? 0.06 : gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest || master);
    o.start(t); o.stop(t + dur + 0.02);
    return { o, g };
  }

  function beep(freq, dur, type) { if (!ensure()) return; tone(freq || 1600, dur || 0.05, type || 'sine', 0.07); }
  function click() { beep(1900, 0.022, 'square'); }
  function confirm() { beep(2200, 0.04, 'sine'); setTimeout(function () { beep(2900, 0.03, 'sine'); }, 55); }
  function alert() { beep(900, 0.09, 'sawtooth'); }
  function tick() { tone(1200, 0.014, 'square', 0.025); }
  function klaxon(dur) {
    const c = ensure(); if (!c) return;
    dur = dur || 0.8;
    const o = c.createOscillator(), g = c.createGain();
    o.type = 'sawtooth';
    const t = c.currentTime;
    o.frequency.setValueAtTime(600, t);
    o.frequency.linearRampToValueAtTime(900, t + dur / 2);
    o.frequency.linearRampToValueAtTime(600, t + dur);
    g.gain.setValueAtTime(0.045, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
  }

  /* ── ambient engine ─────────────────────────────────────────────────────── */
  function addOsc(c, { type, freq, detune, gain, dest, lfoRate, lfoDepth, lfoTarget }) {
    const o = c.createOscillator(), g = c.createGain();
    o.type = type || 'sine'; o.frequency.value = freq;
    if (detune) o.detune.value = detune;
    g.gain.value = gain == null ? 0.05 : gain;
    o.connect(g); g.connect(dest || master);
    o.start();
    if (lfoRate) {
      const l = c.createOscillator(), lg = c.createGain();
      l.type = 'sine'; l.frequency.value = lfoRate;
      lg.gain.value = lfoDepth == null ? 0.02 : lfoDepth;
      l.connect(lg);
      if (lfoTarget === 'freq') lg.connect(o.frequency); else lg.connect(g.gain);
      l.start();
      engine.parts.push(function () { try { l.stop(); } catch (e) {} });
    }
    engine.parts.push(function () { try { o.stop(); } catch (e) {} });
    return { o, g };
  }
  function addNoise(c, { freq, q, gain, lfoRate, lfoDepth }) {
    const src = c.createBufferSource(); src.buffer = getNoise(c); src.loop = true;
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq || 600; f.Q.value = q || 1.2;
    const g = c.createGain(); g.gain.value = gain == null ? 0.03 : gain;
    src.connect(f); f.connect(g); g.connect(master); src.start();
    if (lfoRate) {
      const l = c.createOscillator(), lg = c.createGain();
      l.type = 'sine'; l.frequency.value = lfoRate; lg.gain.value = lfoDepth == null ? (freq || 600) * 0.4 : lfoDepth;
      l.connect(lg); lg.connect(f.frequency); l.start();
      engine.parts.push(function () { try { l.stop(); } catch (e) {} });
    }
    engine.parts.push(function () { try { src.stop(); } catch (e) {} });
    return { src, f, g };
  }
  function startTrack(id) {
    const c = ensure(); if (!c) return false;
    engine.parts.forEach(function (stop) { try { stop(); } catch (e) {} });
    engine.parts = [];
    engine.timers.forEach(function (t) { clearInterval(t); });
    engine.timers = [];

    const pad = c.createBiquadFilter(); pad.type = 'lowpass'; pad.frequency.value = 420; pad.Q.value = 0.6; pad.connect(master);

    if (id === 'ambient') {
      addOsc(c, { type: 'triangle', freq: 73.42, gain: 0.07, dest: pad });
      addOsc(c, { type: 'sine', freq: 110, detune: -7, gain: 0.05, dest: pad });
      addOsc(c, { type: 'sine', freq: 146.83, detune: 6, gain: 0.035, dest: pad });
      addOsc(c, { type: 'sine', freq: 220.0, gain: 0.02, dest: pad, lfoRate: 0.09, lfoDepth: 0.015 });
      addOsc(c, { type: 'sine', freq: 329.63, gain: 0.012, dest: pad, lfoRate: 0.13, lfoDepth: 0.01 });
      addNoise(c, { freq: 520, q: 0.8, gain: 0.008, lfoRate: 0.04, lfoDepth: 180 });
    } else if (id === 'warp') {
      addOsc(c, { type: 'sawtooth', freq: 55, gain: 0.06, dest: pad });
      addOsc(c, { type: 'square', freq: 110, detune: 4, gain: 0.02, dest: pad, lfoRate: 0.55, lfoDepth: 0.015 });
      addOsc(c, { type: 'sine', freq: 27.5, gain: 0.09, dest: pad, lfoRate: 0.2, lfoDepth: 0.03 });
      addNoise(c, { freq: 240, q: 2, gain: 0.012, lfoRate: 0.55, lfoDepth: 90 });
    } else if (id === 'subspace') {
      addNoise(c, { freq: 900, q: 3, gain: 0.05, lfoRate: 0.07, lfoDepth: 520 });
      addOsc(c, { type: 'sine', freq: 440, gain: 0.008, dest: master, lfoRate: 0.11, lfoDepth: 0.006 });
    } else if (id === 'chime') {
      addOsc(c, { type: 'triangle', freq: 65.41, gain: 0.06, dest: pad });
      addOsc(c, { type: 'sine', freq: 98, gain: 0.03, dest: pad, lfoRate: 0.08, lfoDepth: 0.015 });
      const notes = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];
      let n = 0;
      function bell() {
        const f = notes[(n++ * 3 + (Math.random() < 0.3 ? 1 : 0)) % notes.length];
        const t = c.currentTime;
        const o = c.createOscillator(), g = c.createGain();
        o.type = 'sine'; o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.05, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 2.6);
        o.connect(g); g.connect(master); o.start(t); o.stop(t + 2.8);
      }
      bell();
      engine.timers.push(setInterval(bell, 2600));
    } else if (id === 'alert') {
      addOsc(c, { type: 'sine', freq: 55, gain: 0.05, dest: pad });
      let hi = false;
      function honk() {
        const o = c.createOscillator(), g = c.createGain();
        o.type = 'sawtooth'; const t = c.currentTime;
        const f0 = hi ? 780 : 560; hi = !hi;
        o.frequency.setValueAtTime(f0, t);
        o.frequency.linearRampToValueAtTime(hi ? 560 : 780, t + 0.42);
        g.gain.setValueAtTime(0.055, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
        o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.52);
      }
      honk();
      engine.timers.push(setInterval(honk, 900));
    } else {
      return false;
    }
    engine.playing = true; engine.current = id;
    return true;
  }
  function stopTrack() {
    engine.parts.forEach(function (stop) { try { stop(); } catch (e) {} });
    engine.parts = [];
    engine.timers.forEach(function (t) { clearInterval(t); });
    engine.timers = [];
    engine.playing = false; engine.current = null;
  }

  global.AOSStore && global.AOSStore.on && global.AOSStore.on('prefs:change', applyVol);

  global.AOSAudio = {
    beep, click, confirm, alert, tick, klaxon,
    tracks: TRACKS,
    engine: {
      start: startTrack, stop: stopTrack,
      isPlaying: function () { return engine.playing; },
      current: function () { return engine.current; },
      toggle: function (id) { if (engine.playing && engine.current === id) { stopTrack(); return false; } return startTrack(id || 'ambient'); }
    },
    analyser: function () { return analyser; },
    refreshVolume: applyVol
  };
})(window);
