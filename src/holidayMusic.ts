import { useEffect, useRef, useState } from "react";

// Instrumental arrangements of traditional carols. Each row is a bar. Letters
// are notes around middle C, lowercase changes octave and a dash lets a note ring.
// The optional second chord changes the harmony halfway through the bar.
const pitches: Record<string, number> = {
  b: -1, C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11, c: 12, d: 14, e: 16, f: 17,
};
const chords = {
  C: [-24, -5, 0, 4], Em: [-20, -5, -1, 4], F: [-19, -3, 0, 5],
  G: [-17, -5, -1, 2], G7: [-17, -1, 2, 5], Am: [-15, -3, 0, 4],
  Dm: [-22, -3, 2, 5], D7: [-22, -3, 0, 6],
};
type Chord = keyof typeof chords;
type Bar = [Chord, string, Chord?];

const jingle: Bar[] = [
  ["C", "E-E-E---"], ["C", "E-E-E---"], ["C", "E-G-C-D-"], ["C", "E-------"],
  ["F", "F-F-F-F-"], ["C", "F-E-E-EE"],
];
const deck: Bar[] = [
  ["C", "G--FE-D-"], ["C", "C-D-E-C-"], ["Dm", "DEFDE--D", "C"], ["G7", "C-b-C---", "C"],
];
const night: Bar[] = [
  ["F", "A---A-c--BA-"], ["C", "G--AG-E-----"],
];
const carols: { bpm: number; transpose: number; bars: Bar[] }[] = [
  { // Jingle Bells
    bpm: 108, transpose: 0, bars: [
      ...jingle, ["D7", "E-D-D-E-"], ["G7", "D---G---"],
      ...jingle, ["G7", "G-G-F-D-"], ["C", "C-------"],
    ],
  },
  { // Deck the Halls
    bpm: 100, transpose: 2, bars: [
      ...deck, ...deck,
      ["G", "D--EF-D-"], ["C", "E--FG-D-"], ["C", "EFG-ABc-", "F"], ["G", "B-A-G---"],
      ["C", "G--FE-D-"], ["C", "C-D-E-C-"], ["F", "AAAAG--F", "C"], ["G7", "E-D-C---", "C"],
    ],
  },
  { // Silent Night, in 6/8
    bpm: 68, transpose: 0, bars: [
      ["C", "G--AG-E-----"], ["C", "G--AG-E-----"], ["G7", "d---d-B-----"], ["C", "c---c-G-----"],
      ...night, ...night,
      ["G7", "d---d-f--dB-"], ["C", "c-----e-----"], ["C", "c-G-E-G--FD-", "G7"], ["C", "C-----------"],
    ],
  },
];

// Schedule against the audio clock so a busy render frame can't change the tempo.
// Suspending this context freezes both the notes and the playhead independently of ambience.
class HolidayMusic {
  private ctx = new AudioContext();
  private mix = this.ctx.createGain();
  private master = this.ctx.createGain();
  private harp = this.ctx.createPeriodicWave([0, 0, 0, 0, 0], [0, 1, .33, .15, .07]);
  private keys = this.ctx.createPeriodicWave([0, 0, 0, 0], [0, 1, .18, .035]);
  private bar = 0;
  private song = 0;
  private next = 0;
  private timer?: number;

  constructor() {
    this.master.gain.value = 0;
    this.mix.connect(this.master).connect(this.ctx.destination);
    // A short stereo room tail softens the bells without masking speech.
    const room = this.ctx.createConvolver(), wet = this.ctx.createGain();
    const tail = this.ctx.createBuffer(2, this.ctx.sampleRate, this.ctx.sampleRate);
    for (let channel = 0; channel < 2; channel++) {
      const samples = tail.getChannelData(channel);
      for (let i = 0; i < samples.length; i++)
        samples[i] = (Math.random() * 2 - 1) * (1 - i / samples.length) ** 3;
    }
    room.buffer = tail;
    wet.gain.value = .22;
    this.mix.connect(room).connect(wet).connect(this.master);
  }

  setVolume(level: number) {
    this.master.gain.setTargetAtTime(level, this.ctx.currentTime, level < 1 ? .025 : .28);
  }

  private note(pitch: number, at: number, duration: number, strength: number, voice?: PeriodicWave) {
    const oscillator = this.ctx.createOscillator(), envelope = this.ctx.createGain();
    if (voice) oscillator.setPeriodicWave(voice);
    oscillator.frequency.value = 261.626 * 2 ** (pitch / 12);
    envelope.gain.setValueAtTime(0, at);
    envelope.gain.linearRampToValueAtTime(strength, at + .012);
    envelope.gain.exponentialRampToValueAtTime(strength * .22, at + duration * .55);
    envelope.gain.exponentialRampToValueAtTime(.00001, at + duration);
    oscillator.connect(envelope).connect(this.mix);
    oscillator.start(at);
    oscillator.stop(at + duration);
  }

  private schedule = () => {
    this.next = Math.max(this.next, this.ctx.currentTime + .04);
    while (this.next < this.ctx.currentTime + 2) {
      const { bpm, transpose, bars } = carols[this.song];
      const [first, line, second] = bars[this.bar];
      const beat = 60 / bpm, waltz = line.length === 12;
      const step = beat / (waltz ? 4 : 2), length = step * line.length;
      // A lilting harp under the melody. Leave the last chord of each carol to ring.
      const ending = this.bar === bars.length - 1;
      const pattern = ending ? [0, 1, 2, 3] : waltz ? [0, 1, 2, 3, 2, 1] : [0, 2, 1, 3];
      pattern.forEach((part, i) => {
        const chord = second && i >= pattern.length / 2 ? second : first;
        const at = this.next + (ending ? i * .09 : i * length / pattern.length);
        this.note(chords[chord][part] + transpose, at, part === 0 || ending ? 2.4 : 1.45, part === 0 ? .041 : .024, this.harp);
      });
      for (let i = 0; i < line.length; i++) {
        if (line[i] === "-") continue;
        let end = i + 1;
        while (line[end] === "-") end++;
        const at = this.next + i * step, pitch = pitches[line[i]] + transpose;
        const strength = (waltz ? .044 : .051) * (i % 2 ? .82 : 1);
        // Felt keys doubled by a high, short bell that fades before the key does.
        this.note(pitch, at, (end - i) * step + .7, strength, this.keys);
        this.note(pitch + 12, at, 1.15, strength * .48);
        this.note(pitch + 24.15, at, .47, strength * .14);
      }
      this.next += length;
      if (++this.bar === bars.length) {
        this.bar = 0;
        this.song = (this.song + 1) % carols.length;
      }
    }
  };

  async play() {
    if (this.timer === undefined) {
      this.schedule();
      this.timer = window.setInterval(this.schedule, 550);
    }
    if (this.ctx.state !== "running") await this.ctx.resume();
  }

  get running() { return this.ctx.state === "running"; }

  pause() {
    clearInterval(this.timer);
    this.timer = undefined;
    void this.ctx.suspend();
  }

  dispose() {
    clearInterval(this.timer);
    void this.ctx.close();
  }
}

const KEY = "vocabhall.music.v1";

export function useHolidayMusic(volume: number, onError: () => void) {
  const [enabled, setEnabled] = useState(() => {
    try { return localStorage.getItem(KEY) !== "off"; } catch { return true; }
  });
  const player = useRef<HolidayMusic | null>(null);
  const play = () => {
    const failed = () => {
      player.current?.dispose();
      player.current = null;
      setEnabled(false);
      onError();
    };
    try {
      player.current ??= new HolidayMusic();
      player.current.setVolume(volume);
      void player.current.play().catch(failed);
    } catch { failed(); }
  };
  useEffect(() => { player.current?.setVolume(volume); }, [volume]);
  useEffect(() => {
    if (!enabled) return;
    // Wait for the first click or movement key, as required by mobile browsers.
    const start = (event: Event) => {
      if (event instanceof KeyboardEvent && !/^(Key[WASD]|Arrow)/.test(event.code)) return;
      if (!player.current?.running && !document.hidden) play();
    };
    const visibility = () => {
      if (document.hidden) player.current?.pause();
      else if (player.current) play();
    };
    window.addEventListener("click", start);
    window.addEventListener("keydown", start);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      window.removeEventListener("click", start);
      window.removeEventListener("keydown", start);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [enabled, volume]);
  useEffect(() => () => {
    player.current?.dispose();
    player.current = null;
  }, []);

  return {
    enabled,
    toggle: () => {
      try { localStorage.setItem(KEY, enabled ? "off" : "on"); } catch { /* Keep the choice for this visit. */ }
      setEnabled(!enabled);
      if (enabled) player.current?.pause();
      else play();
    },
  };
}
