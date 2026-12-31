// Click sound and tap ripple for every control. In-app sounds are synthesized, so they need no audio files.
import { getPlatformItem, isNativeApp, setPlatformItem } from './platformStorage.js';

const TARGETS = 'button, input[type="checkbox"], input[type="radio"], summary, a.goal-button, a.goal-toggle';
let audio;

export const isSoundOn = () => getPlatformItem('tracker_sound') !== 'off';
export const setSoundOn = (on) => { setPlatformItem('tracker_sound', on ? 'on' : 'off').catch(() => {}); };

const context = () => {
  const Context = window.AudioContext || window.webkitAudioContext;
  if (!Context) return null;
  audio = audio || new Context();
  if (audio.state === 'suspended') audio.resume();
  return audio;
};

// A short glass tap: a clear tone plus a faint, higher overtone that fades first.
const ping = (frequency, delay = 0, loudness = 0.05, ring = 0.16) => {
  const output = context();
  if (!output) return;
  const start = output.currentTime + delay;
  [[1, loudness, ring], [2.76, loudness * 0.35, ring * 0.45]].forEach(([ratio, peak, length]) => {
    const tone = output.createOscillator();
    const volume = output.createGain();
    tone.type = 'sine';
    tone.frequency.value = frequency * ratio;
    volume.gain.setValueAtTime(0.0001, start);
    volume.gain.exponentialRampToValueAtTime(peak, start + 0.004);
    volume.gain.exponentialRampToValueAtTime(0.0001, start + length);
    tone.connect(volume).connect(output.destination);
    tone.start(start);
    tone.stop(start + length + 0.02);
  });
};

const tick = () => ping(2093 * (0.98 + Math.random() * 0.04));

// Three rising notes, one for each layer of the crystal.
export const chime = () => {
  if (!isSoundOn()) return;
  [1568, 2093, 2637].forEach((note, index) => ping(note, index * 0.09, 0.045));
};

// A tone that slides upward, for the sweeping parts of the intro.
const glide = (from, to, delay, length, loudness) => {
  const output = context();
  const start = output.currentTime + delay;
  const tone = output.createOscillator();
  const volume = output.createGain();
  tone.type = 'triangle';
  tone.frequency.setValueAtTime(from, start);
  tone.frequency.exponentialRampToValueAtTime(to, start + length);
  volume.gain.setValueAtTime(0.0001, start);
  volume.gain.exponentialRampToValueAtTime(loudness, start + length * 0.7);
  volume.gain.exponentialRampToValueAtTime(0.0001, start + length);
  tone.connect(volume).connect(output.destination);
  tone.start(start);
  tone.stop(start + length + 0.02);
};

// Follows the intro animation: stripes, chevrons, three crystal layers, flash.
// `elapsed` is how many seconds of the animation have already played.
export const startupSound = (elapsed = 0) => {
  if (!isSoundOn()) return;
  const output = context();
  // Browsers block sound before the first tap; skip rather than play it late.
  if (!output || (!isNativeApp() && output.state !== 'running')) return;
  const at = (time, play) => { if (time >= elapsed) play(time - elapsed); };
  at(0, (d) => glide(196, 392, d, 0.45, 0.025));
  at(0.5, (d) => glide(392, 1175, d, 0.55, 0.03));
  [1047, 1568, 2093].forEach((note, i) => at(1.05 + i * 0.18, (d) => ping(note, d, 0.06, 0.45)));
  at(1.85, (d) => [2637, 3136].forEach((note) => ping(note, d, 0.03, 0.55)));
};

const ripple = (x, y) => {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const ring = document.createElement('span');
  ring.className = 'tap-ripple';
  ring.setAttribute('aria-hidden', 'true');
  ring.style.left = `${x}px`;
  ring.style.top = `${y}px`;
  document.body.appendChild(ring);
  setTimeout(() => ring.remove(), 450);
};

export const startFeedback = () => {
  document.addEventListener('click', (event) => {
    const control = event.target.closest?.(TARGETS);
    if (!control || control.disabled) return;
    // Read the setting after React has handled the click, so turning sound off is silent.
    setTimeout(() => { if (isSoundOn()) tick(); }, 0);
    if (event.clientX || event.clientY) ripple(event.clientX, event.clientY);
  }, true);
};
