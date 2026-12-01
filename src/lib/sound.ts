/** Offline Web Audio alert synthesizer with shared AudioContext and gesture unlock. */

interface ToneNote {
  freq: number;
  start: number;
  duration: number;
  gain?: number;
  type?: OscillatorType;
}

let sharedCtx: AudioContext | null = null;
let listenersBound = false;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedCtx || sharedCtx.state === 'closed') {
    sharedCtx = new Ctor();
  }
  bindUnlockListeners();
  return sharedCtx;
}

function bindUnlockListeners() {
  if (listenersBound || typeof window === 'undefined') return;
  listenersBound = true;
  const onGesture = () => {
    if (!sharedCtx || sharedCtx.state === 'closed') return;
    if (sharedCtx.state === 'suspended') {
      sharedCtx.resume().catch(() => {});
    }
    if (sharedCtx.state === 'running') {
      window.removeEventListener('pointerdown', onGesture);
      window.removeEventListener('keydown', onGesture);
      listenersBound = false;
    }
  };
  window.addEventListener('pointerdown', onGesture, { passive: true });
  window.addEventListener('keydown', onGesture, { passive: true });
}

export async function unlockAudio(): Promise<boolean> {
  const ctx = getAudioContext();
  if (!ctx) return false;
  if (ctx.state === 'suspended') {
    try { await ctx.resume(); } catch { return false; }
  }
  return ctx.state === 'running';
}

export function isAudioSuspended(): boolean {
  return !!sharedCtx && sharedCtx.state === 'suspended';
}

export async function playToneSequence(notes: ToneNote[]): Promise<boolean> {
  const ctx = getAudioContext();
  if (!ctx) return false;
  if (ctx.state === 'suspended') {
    try { await ctx.resume(); } catch { return false; }
  }
  if (ctx.state !== 'running') return false;

  const baseTime = ctx.currentTime;
  for (const n of notes) {
    const osc = ctx.createOscillator();
    const gainNode = ctx.createGain();
    const peak = n.gain ?? 0.2;
    const t0 = baseTime + n.start;
    const t1 = t0 + n.duration;

    osc.type = n.type ?? 'sine';
    osc.frequency.setValueAtTime(n.freq, t0);
    gainNode.gain.setValueAtTime(0.001, t0);
    gainNode.gain.linearRampToValueAtTime(peak, t0 + 0.015);
    gainNode.gain.exponentialRampToValueAtTime(0.001, t1);

    osc.connect(gainNode);
    gainNode.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t1 + 0.02);
  }
  return true;
}

/** Crisp two-tone bell when a new comanda arrives in Kitchen (D5 -> A5). */
export function playNewComandaSound(): Promise<boolean> {
  return playToneSequence([
    { freq: 587.33, start: 0, duration: 0.18, gain: 0.24, type: 'triangle' },
    { freq: 880.0, start: 0.16, duration: 0.30, gain: 0.24, type: 'triangle' },
  ]);
}

/** Gentle chime for Caja and Mozo when Kitchen marks a comanda ready (G5 -> B5). */
export function playComandaReadySound(): Promise<boolean> {
  return playToneSequence([
    { freq: 783.99, start: 0, duration: 0.14, gain: 0.18, type: 'sine' },
    { freq: 987.77, start: 0.13, duration: 0.24, gain: 0.18, type: 'sine' },
  ]);
}

/** Alert chime when a client submits a QR table order (A5 -> E6). */
export function playQrOrderSound(): Promise<boolean> {
  return playToneSequence([
    { freq: 880.0, start: 0, duration: 0.14, gain: 0.16, type: 'sine' },
    { freq: 1318.51, start: 0.13, duration: 0.22, gain: 0.16, type: 'sine' },
  ]);
}
