// ─── ASTRA's sound ───────────────────────────────────────────────────────────
// Everything is synthesised live with the Web Audio API — no audio files.
//
//   music bus  an ambient pad of slow, overlapping chords, a faint space hiss,
//              and now and then a soft high chime, like a star catching light
//   sfx bus    the engine's hum (follows throttle and boost) and short chimes
//              for prompts, panels, discoveries, the map and the autopilot
//
// Sound is on unless the visitor turns it off, and starts as the universe
// opens — as soon as the browser allows: at once when arriving from the
// portfolio (the click on its Explore link starts the audio, see
// lib/sharedAudio.ts), otherwise at the first click or key press. It plays
// only while the universe is on screen: leaving for the portfolio's own
// pages, hiding the tab or turning it off fades it out and suspends the
// context, so it costs nothing.

import { getAudioContext, hasAudioContext, setAudioInUse } from "@/lib/sharedAudio";

export type Sfx = "prompt" | "open" | "close" | "discover" | "travel" | "arrive" | "map" | "click";

const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

type Engine = {
  gain: GainNode;
  filter: BiquadFilterNode;
  oscs: OscillatorNode[];
  boostGain: GainNode;
  boostFilter: BiquadFilterNode;
};

class AudioEngine {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private musicBus!: GainNode;
  private sfxBus!: GainNode;
  private reverbIn!: GainNode;
  private noise!: AudioBuffer;
  private engine: Engine | null = null;
  private ambient: { stop: () => void } | null = null;
  private suspendTimer = 0;
  /** The visitor's setting. */
  private enabled = false;
  /** The universe is on screen (false once it's left for the portfolio's own pages). */
  private present = false;
  /** The tab is in the background. */
  private hidden = false;
  private music = 0.5;
  private sfx = 0.7;
  private listeners = new Set<() => void>();
  /** What played recently (inspected by automated checks). */
  readonly log: string[] = [];

  /** "none" until the audio has been started at least once. */
  get state(): AudioContextState | "none" {
    return this.ctx?.state ?? "none";
  }
  get isEnabled() {
    return this.enabled;
  }
  /** Sound is on, but the browser is holding it back until a click or key press. */
  get waitingForGesture() {
    return this.audible && this.ctx?.state !== "running";
  }
  private get audible() {
    return this.enabled && this.present && !this.hidden;
  }

  /** Told whenever whether sound is playing (or waiting to) changes. */
  subscribe(listener: () => void) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
  private notify() {
    for (const l of this.listeners) l();
  }

  /**
   * Starts the sound, if it should be playing. From a click or key press it
   * always can. Otherwise only where the browser will allow it — this page
   * has been clicked (arriving from the portfolio), or that click already
   * started the audio — so it never asks in vain (which browsers complain
   * about); it then waits for the first click or key press instead.
   */
  start(fromGesture = false) {
    if (!this.audible || typeof window === "undefined") return;
    if (!this.ctx) {
      const activated = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation?.hasBeenActive;
      if (!fromGesture && !hasAudioContext() && activated === false) {
        this.notify();
        return;
      }
      const ctx = getAudioContext();
      if (!ctx) return;
      this.build(ctx);
    }
    this.apply();
  }

  setEnabled(on: boolean) {
    if (on === this.enabled) return;
    this.enabled = on;
    this.apply();
  }

  /** The universe opened (true) or was left for the portfolio's own pages (false). */
  setPresent(on: boolean) {
    if (on === this.present) return;
    this.present = on;
    setAudioInUse(on);
    this.apply();
  }

  /** Quiet while the tab is hidden; back when it returns (if sound is on). */
  setHidden(hidden: boolean) {
    if (hidden === this.hidden) return;
    this.hidden = hidden;
    this.apply();
  }

  setVolumes(music: number, sfx: number) {
    this.music = music;
    this.sfx = sfx;
    if (!this.ctx) return;
    this.musicBus.gain.setTargetAtTime(music * 0.7, this.ctx.currentTime, 0.1);
    this.sfxBus.gain.setTargetAtTime(sfx * 0.9, this.ctx.currentTime, 0.1);
  }

  /** Brings the sound in line with the setting, the page and the tab. */
  private apply() {
    const ctx = this.ctx;
    if (!ctx) {
      this.notify();
      return;
    }
    window.clearTimeout(this.suspendTimer);
    const t = ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    if (this.audible) {
      this.master.gain.setTargetAtTime(1, t, 0.25);
      // The music starts once the context is really running (see build): while
      // the browser holds it back, time stands still and its chords would pile up.
      if (ctx.state === "running") this.startSound();
      else void ctx.resume().catch(() => {});
    } else {
      // Turned off: a gentle fade. Leaving the universe or hiding the tab: a quick one.
      const quick = !this.present || this.hidden;
      this.master.gain.setTargetAtTime(0, t, quick ? 0.05 : 0.25);
      this.suspendTimer = window.setTimeout(
        () => {
          if (this.audible) return;
          this.stopAmbient();
          void ctx.suspend().catch(() => {});
        },
        quick ? 320 : 1400,
      );
    }
    this.notify();
  }

  private startSound() {
    this.startEngine();
    this.startAmbient();
  }

  play(name: Sfx) {
    const ctx = this.ctx;
    if (!this.audible || !ctx || ctx.state !== "running") return;
    this.log.push(name);
    if (this.log.length > 40) this.log.shift();
    const t = ctx.currentTime + 0.01;
    switch (name) {
      case "click":
        this.blip(1250, t, 0.05, 0.025);
        break;
      case "prompt":
        this.bell(midi(88), t, 0.045, 0.9);
        break;
      case "open":
        this.bell(midi(76), t, 0.08, 1.6);
        this.bell(midi(83), t + 0.09, 0.07, 1.9);
        break;
      case "close":
        this.bell(midi(83), t, 0.045, 1.0);
        this.bell(midi(76), t + 0.08, 0.04, 1.2);
        break;
      case "discover":
        [72, 76, 79, 84, 88].forEach((n, i) => this.bell(midi(n), t + i * 0.11, 0.075, 2.8));
        this.shimmer(t + 0.2, 1.8);
        break;
      case "travel":
        this.whoosh(t, 1.5, 250, 2200, 0.07);
        break;
      case "arrive":
        this.bell(midi(64), t, 0.07, 2.2);
        this.bell(midi(71), t + 0.12, 0.05, 2.2);
        break;
      case "map":
        this.bell(midi(79), t, 0.05, 1.6);
        this.whoosh(t, 0.6, 1800, 600, 0.025);
        break;
    }
  }

  /** The engine's hum: called every frame with how hard the ship is working. */
  updateEngine(thrust: number, speed: number, boost: number, active: boolean) {
    const e = this.engine;
    const ctx = this.ctx;
    if (!e || !ctx || !this.audible) return;
    const t = ctx.currentTime;
    e.gain.gain.setTargetAtTime(active ? 0.016 + thrust * 0.05 : 0, t, 0.2);
    e.filter.frequency.setTargetAtTime(150 + speed * 380, t, 0.2);
    e.oscs[0].frequency.setTargetAtTime(48 + speed * 14, t, 0.2);
    e.oscs[1].frequency.setTargetAtTime(48.6 + speed * 14.2, t, 0.2);
    e.oscs[2].frequency.setTargetAtTime(96 + speed * 28, t, 0.2);
    e.boostGain.gain.setTargetAtTime(active ? boost * 0.05 : 0, t, 0.12);
    e.boostFilter.frequency.setTargetAtTime(900 + speed * 600, t, 0.2);
  }

  // ─── Graph ─────────────────────────────────────────────────────────────────

  private build(ctx: AudioContext) {
    this.ctx = ctx;
    ctx.addEventListener("statechange", () => {
      if (ctx.state === "running" && this.audible) {
        this.master.gain.setTargetAtTime(1, ctx.currentTime, 0.25);
        this.startSound();
      }
      this.notify();
    });

    // A gentle compressor keeps chimes from ever spiking.
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -14;
    limiter.ratio.value = 4;
    limiter.connect(ctx.destination);

    this.master = ctx.createGain();
    this.master.gain.value = 0;
    this.master.connect(limiter);

    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = this.music * 0.7;
    this.musicBus.connect(this.master);
    this.sfxBus = ctx.createGain();
    this.sfxBus.gain.value = this.sfx * 0.9;
    this.sfxBus.connect(this.master);

    // A long, soft hall for everything to bloom in.
    const reverb = ctx.createConvolver();
    reverb.buffer = this.impulse(3.4, 2.6);
    const ret = ctx.createGain();
    ret.gain.value = 0.55;
    this.reverbIn = ctx.createGain();
    this.reverbIn.connect(reverb);
    reverb.connect(ret);
    ret.connect(this.master);

    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }

  private impulse(seconds: number, decay: number) {
    const ctx = this.ctx!;
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
    return buf;
  }

  private startEngine() {
    if (this.engine || !this.ctx) return;
    const ctx = this.ctx;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 160;
    filter.Q.value = 0.9;
    const oscs = (
      [
        ["sawtooth", 48],
        ["sawtooth", 48.6],
        ["triangle", 96],
      ] as const
    ).map(([type, f]) => {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = f;
      o.connect(filter);
      o.start();
      return o;
    });
    filter.connect(gain);
    gain.connect(this.sfxBus);

    const hiss = ctx.createBufferSource();
    hiss.buffer = this.noise;
    hiss.loop = true;
    const boostFilter = ctx.createBiquadFilter();
    boostFilter.type = "bandpass";
    boostFilter.frequency.value = 1200;
    boostFilter.Q.value = 0.7;
    const boostGain = ctx.createGain();
    boostGain.gain.value = 0;
    hiss.connect(boostFilter);
    boostFilter.connect(boostGain);
    boostGain.connect(this.sfxBus);
    hiss.start();

    this.engine = { gain, filter, oscs, boostGain, boostFilter };
  }

  private startAmbient() {
    if (this.ambient || !this.ctx) return;
    const ctx = this.ctx;
    const out = ctx.createGain();
    out.connect(this.musicBus);
    const send = ctx.createGain();
    send.gain.value = 0.7;
    out.connect(send);
    send.connect(this.reverbIn);

    // The faint hiss of space.
    const hiss = ctx.createBufferSource();
    hiss.buffer = this.noise;
    hiss.loop = true;
    const hissFilter = ctx.createBiquadFilter();
    hissFilter.type = "lowpass";
    hissFilter.frequency.value = 480;
    const hissGain = ctx.createGain();
    hissGain.gain.value = 0.012;
    hiss.connect(hissFilter);
    hissFilter.connect(hissGain);
    hissGain.connect(out);
    hiss.start();

    // Slow, overlapping chords: A minor, F, C, G — each swells in over four seconds.
    const chords = [
      [45, 52, 57, 64, 71],
      [41, 48, 57, 60, 67],
      [48, 55, 60, 64, 71],
      [43, 50, 59, 62, 69],
    ];
    let alive = true;
    let index = 0;
    const timers: number[] = [];
    const playChord = () => {
      if (!alive) return;
      const t = ctx.currentTime;
      const pad = ctx.createBiquadFilter();
      pad.type = "lowpass";
      pad.frequency.setValueAtTime(700, t);
      pad.frequency.linearRampToValueAtTime(1300, t + 7);
      pad.connect(out);
      for (const n of chords[index++ % chords.length]) {
        for (const [type, cents] of [
          ["sine", -5],
          ["triangle", 5],
        ] as const) {
          const o = ctx.createOscillator();
          o.type = type;
          o.frequency.value = midi(n);
          o.detune.value = cents;
          const g = ctx.createGain();
          g.gain.setValueAtTime(0, t);
          g.gain.linearRampToValueAtTime(type === "sine" ? 0.04 : 0.018, t + 4);
          g.gain.setValueAtTime(type === "sine" ? 0.04 : 0.018, t + 9);
          g.gain.linearRampToValueAtTime(0, t + 14);
          o.connect(g);
          g.connect(pad);
          o.start(t);
          o.stop(t + 14.2);
        }
      }
      timers.push(window.setTimeout(playChord, 9000));
    };
    // Now and then, a star catches the light.
    const chime = () => {
      if (!alive) return;
      const notes = [81, 84, 86, 88, 91, 93];
      this.bell(midi(notes[Math.floor(Math.random() * notes.length)]), ctx.currentTime, 0.03, 3.2, out);
      timers.push(window.setTimeout(chime, 3500 + Math.random() * 5000));
    };
    playChord();
    timers.push(window.setTimeout(chime, 2500));

    this.ambient = {
      stop: () => {
        alive = false;
        timers.forEach((id) => window.clearTimeout(id));
        out.gain.setTargetAtTime(0, ctx.currentTime, 0.4);
        window.setTimeout(() => {
          hiss.stop();
          out.disconnect();
        }, 2500);
      },
    };
  }

  private stopAmbient() {
    this.ambient?.stop();
    this.ambient = null;
  }

  // ─── Voices ────────────────────────────────────────────────────────────────

  /** A soft bell: a few inharmonic partials with a quick strike and long decay. */
  private bell(freq: number, when: number, peak: number, dur: number, dest: AudioNode = this.sfxBus) {
    const ctx = this.ctx!;
    for (const [ratio, amp] of [
      [1, 1],
      [2.76, 0.32],
      [5.4, 0.1],
    ]) {
      const o = ctx.createOscillator();
      o.type = "sine";
      o.frequency.value = freq * ratio;
      const g = ctx.createGain();
      const end = when + dur / Math.sqrt(ratio);
      g.gain.setValueAtTime(0, when);
      g.gain.linearRampToValueAtTime(peak * amp, when + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, end);
      const send = ctx.createGain();
      send.gain.value = 0.4;
      o.connect(g);
      g.connect(dest);
      g.connect(send);
      send.connect(this.reverbIn);
      o.start(when);
      o.stop(end + 0.05);
    }
  }

  private blip(freq: number, when: number, dur: number, peak: number) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = "sine";
    o.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(peak, when + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    o.connect(g);
    g.connect(this.sfxBus);
    o.start(when);
    o.stop(when + dur + 0.02);
  }

  /** Filtered noise sweeping from one pitch to another: a soft rush of air. */
  private whoosh(when: number, dur: number, from: number, to: number, peak: number) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = "bandpass";
    f.Q.value = 1.2;
    f.frequency.setValueAtTime(from, when);
    f.frequency.exponentialRampToValueAtTime(to, when + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(peak, when + dur * 0.35);
    g.gain.linearRampToValueAtTime(0, when + dur);
    const send = ctx.createGain();
    send.gain.value = 0.5;
    src.connect(f);
    f.connect(g);
    g.connect(this.sfxBus);
    g.connect(send);
    send.connect(this.reverbIn);
    src.start(when);
    src.stop(when + dur + 0.05);
  }

  /** A high, airy sparkle under the discovery chime. */
  private shimmer(when: number, dur: number) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = "highpass";
    f.frequency.value = 6000;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(0.02, when + 0.3);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    src.connect(f);
    f.connect(g);
    g.connect(this.reverbIn);
    src.start(when);
    src.stop(when + dur + 0.05);
  }
}

/** The one sound engine (browser-only; safe to import anywhere). */
export const audio = new AudioEngine();
