// WebAudio procedural synthesizer for STARWARD SURVEY.
// Zero external audio assets; safe no-op when AudioContext is unavailable or muted (M key).

export function createAudio() {
  let ctx = null;
  let muted = false;
  let thrustOsc = null;
  let thrustGain = null;
  let lastScanPing = 0;

  function ensureContext() {
    if (muted) return null;
    if (ctx) {
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      return ctx;
    }
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return null;
    try {
      ctx = new AudioCtor();
      return ctx;
    } catch {
      return null;
    }
  }

  function playTone(freq, endFreq, duration, type = 'sine', volume = 0.12, delay = 0) {
    const ac = ensureContext();
    if (!ac || muted) return;
    const t0 = ac.currentTime + delay;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + duration);
    }
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(volume, t0 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(gain);
    gain.connect(ac.destination);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  function setThrust(active) {
    if (muted || !active) {
      if (thrustGain && ctx) {
        thrustGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.06);
      }
      return;
    }
    const ac = ensureContext();
    if (!ac) return;
    if (!thrustOsc) {
      thrustOsc = ac.createOscillator();
      thrustGain = ac.createGain();
      const filter = ac.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 180;
      thrustOsc.type = 'sawtooth';
      thrustOsc.frequency.value = 56;
      thrustGain.gain.value = 0.0001;
      thrustOsc.connect(filter);
      filter.connect(thrustGain);
      thrustGain.connect(ac.destination);
      thrustOsc.start();
    }
    thrustGain.gain.setTargetAtTime(0.035, ac.currentTime, 0.05);
  }

  function playScanTick(nowSec) {
    if (nowSec - lastScanPing < 0.16) return;
    lastScanPing = nowSec;
    playTone(620, 880, 0.09, 'triangle', 0.06);
  }

  function playDiscovery(rarity) {
    if (rarity === 'legendary') {
      playTone(523.25, 523.25, 0.24, 'triangle', 0.13, 0);
      playTone(659.25, 659.25, 0.24, 'triangle', 0.13, 0.08);
      playTone(783.99, 783.99, 0.28, 'triangle', 0.14, 0.16);
      playTone(1046.5, 1046.5, 0.42, 'sine', 0.15, 0.24);
    } else if (rarity === 'rare') {
      playTone(440, 440, 0.18, 'triangle', 0.12, 0);
      playTone(659.25, 659.25, 0.22, 'triangle', 0.13, 0.09);
      playTone(880, 880, 0.34, 'sine', 0.13, 0.18);
    } else {
      playTone(440, 660, 0.18, 'sine', 0.11, 0);
      playTone(660, 880, 0.22, 'sine', 0.1, 0.09);
    }
  }

  function playJump() {
    playTone(180, 740, 0.35, 'sawtooth', 0.09, 0);
    playTone(320, 120, 0.4, 'sine', 0.11, 0.12);
  }

  function playHit() {
    playTone(150, 48, 0.22, 'sawtooth', 0.14, 0);
  }

  function playClick() {
    playTone(520, 680, 0.07, 'sine', 0.07, 0);
  }

  function toggleMute() {
    muted = !muted;
    if (muted) setThrust(false);
    return muted;
  }

  return {
    isMuted: () => muted,
    toggleMute,
    setThrust,
    playScanTick,
    playDiscovery,
    playJump,
    playHit,
    playClick,
  };
}
