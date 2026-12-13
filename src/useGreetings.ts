import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import greetings from "./greetings.json" with { type: "json" };
import type { Museum } from "./museum";
import { assetUrl } from "./types";

export type Speaker = keyof typeof greetings;
export type Neighbour = {
  id: Speaker; party: number | string; name?: string;
  distance: number; pan: number; close: boolean;
};
export type Utterance = Pick<Neighbour, "id" | "party"> & { level(): number };
type Caption = { name?: string; line: (typeof greetings)[Speaker]["lines"][number] };

const KEY = "vocabhall.voices.v1";

// One greeting per encounter, including when two or three friends walk together.
// Cooldowns and the next line survive opening and closing a flashcard.
export class Encounters {
  private present = new Set<Neighbour["party"]>();
  private heard = new Map<Speaker, { next: number; time: number }>();
  private last = -Infinity;

  finished() { this.last = performance.now(); }

  choose(nearby: Neighbour[], now: number) {
    for (const party of this.present) {
      if (!nearby.some(n => n.party === party)) this.present.delete(party);
    }
    const arrivals = nearby.filter(n => n.close && !this.present.has(n.party));
    const mascot = arrivals.find(n => n.id === "mascot");
    if (mascot) return mascot;
    const eligible = arrivals.filter(n => now - this.last >= (n.name ? 5500 : 11000)
      && now - (this.heard.get(n.id)?.time ?? -Infinity) >= 45000);
    return eligible.sort((a, b) => Number(!!b.name) - Number(!!a.name) || a.distance - b.distance)[0];
  }

  enter(person: Neighbour) {
    this.present.add(person.party);
    const lines = greetings[person.id].lines;
    // A resident welcomes you first. Passers-by can start with a remark.
    const index = this.heard.get(person.id)?.next ?? (person.name ? 0 : Math.floor(Math.random() * lines.length));
    // The mascot tells one complete three-part story per approach.
    const sequence = lines.slice(index, index + (person.id === "mascot" ? 3 : 1));
    return { line: sequence[0], sequence, started: () => {
      this.last = performance.now();
      this.heard.set(person.id, { time: this.last, next: (index + sequence.length) % lines.length });
    } };
  }
}

// Read a short window of the decoded mono voice at the playback clock. Pauses
// close the mouth naturally, even if the 3D scene is drawing at a low frame rate.
function mouthLevel(ctx: AudioContext, buffer: AudioBuffer, start: number) {
  const samples = buffer.getChannelData(0);
  return () => {
    const from = Math.floor((ctx.currentTime - start) * buffer.sampleRate);
    const end = Math.min(samples.length, from + Math.floor(.045 * buffer.sampleRate));
    let energy = 0;
    for (let i = from; i < end; i += 4) energy += samples[i] ** 2;
    return end > from ? Math.min(1, 5 * Math.sqrt(4 * energy / (end - from))) : 0;
  };
}

export function useGreetings(museum: RefObject<Museum | null>, exploring: boolean) {
  const [enabled, setEnabled] = useState(() => {
    try { return localStorage.getItem(KEY) !== "off"; } catch { return true; }
  });
  const [caption, setCaption] = useState<Caption | null>(null);
  const [encounters] = useState(() => new Encounters());
  const audio = useRef<AudioContext | null>(null);

  // Unlock playback in a user gesture, including the first tap on mobile.
  const unlock = () => {
    if (document.hidden || !window.AudioContext) return;
    try {
      audio.current ??= new AudioContext();
      if (audio.current.state !== "running") void audio.current.resume().catch(() => {});
    } catch { /* The city still works without audio. */ }
  };
  useEffect(() => {
    if (!enabled) return;
    window.addEventListener("click", unlock);
    window.addEventListener("keydown", unlock);
    return () => {
      window.removeEventListener("click", unlock);
      window.removeEventListener("keydown", unlock);
      void audio.current?.close();
      audio.current = null;
    };
  }, [enabled]);

  useLayoutEffect(() => {
    const city = museum.current;
    if (!city || !exploring) return;
    let request: AbortController | null = null;
    let source: AudioBufferSourceNode | null = null;
    let candidate: Neighbour | undefined;
    let storytelling = false;

    const stop = () => {
      candidate = undefined;
      storytelling = false;
      request?.abort();
      request = null;
      if (source) {
        encounters.finished();
        source.onended = null;
        source.stop();
        source.disconnect();
        source = null;
        city.speech = null;
        setCaption(null);
      }
    };

    const greet = async (ctx: AudioContext, person: Neighbour) => {
      const { sequence, started } = encounters.enter(person);
      storytelling = person.id === "mascot";
      const controller = new AbortController();
      request = controller;
      const timeout = window.setTimeout(() => controller.abort(), 4500);
      try {
        // Load all parts during the salute so a story cannot stall halfway.
        const buffers = await Promise.all(sequence.map(async line => {
          const response = await fetch(assetUrl(`voices/${line.id}.mp3`), { signal: controller.signal });
          if (!response.ok) throw new Error(line.id);
          return ctx.decodeAudioData(await response.arrayBuffer());
        }));
        if (storytelling && city.saluteAt !== null) {
          const delay = city.saluteAt + 1650 - performance.now();
          if (delay > 0) await new Promise(resolve => setTimeout(resolve, delay));
        }
        if (controller.signal.aborted || document.hidden || ctx.state !== "running") return;
        const here = city.nearbySpeakers().find(n => n.id === person.id && n.party === person.party);
        if (!here || here.distance > (storytelling ? 7 : 5.5)) return;
        const gain = ctx.createGain(), pan = ctx.createStereoPanner();
        gain.gain.value = .92 - here.distance * .06;
        pan.pan.value = here.pan * .65;
        gain.connect(pan).connect(ctx.destination);
        const play = (index: number) => {
          const buffer = buffers[index];
          const part = ctx.createBufferSource();
          part.buffer = buffer;
          part.connect(gain);
          part.onended = () => {
            if (index + 1 === buffers.length) stop();
            else { part.disconnect(); play(index + 1); }
          };
          const start = ctx.currentTime;
          part.start(start);
          source = part;
          city.speech = { id: person.id, party: person.party, level: mouthLevel(ctx, buffer, start) };
          setCaption({ name: person.name, line: sequence[index] });
        };
        play(0);
        started();
      } catch {
        // A missing clip or a cancelled visit should never interrupt a walk.
        if (!controller.signal.aborted) stop();
      } finally {
        clearTimeout(timeout);
        if (request === controller) request = null;
      }
    };

    const tick = () => {
      if (document.hidden) return;
      const people = city.nearbySpeakers(), now = performance.now();
      const mascot = people.find(n => n.id === "mascot");
      if (!mascot) {
        city.saluteAt = null;
        if (storytelling) stop();
      } else if (mascot.close && city.saluteAt === null) {
        city.saluteAt = now;
      }
      const ctx = audio.current;
      if (!enabled || !ctx || ctx.state !== "running" || request || source) return;
      const next = encounters.choose(people, now);
      // Require two consecutive observations to skip fleeting encounters.
      if (next && next.party === candidate?.party && next.id === candidate.id) void greet(ctx, next);
      candidate = next;
    };
    const visibility = () => {
      if (!enabled) return;
      if (document.hidden) {
        stop();
        void audio.current?.suspend();
      } else if (audio.current) unlock();
    };
    const timer = window.setInterval(tick, 220);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", visibility);
      stop();
    };
  }, [museum, enabled, exploring, encounters]);

  return { enabled, caption, toggle: () => {
    if (!enabled) unlock();
    setEnabled(!enabled);
    try { localStorage.setItem(KEY, enabled ? "off" : "on"); } catch { /* Keep this visit's choice. */ }
  } };
}
