// A small chiptune loop scheduled a moment ahead of the audio clock.
const lead = [69, 0, 72, 76, 74, 0, 72, 0, 71, 0, 74, 77, 76, 0, 72, 0];
const answer = [69, 72, 76, 81, 79, 0, 76, 0, 77, 76, 74, 71, 69, 0, 69, 0];
const bass = [45, 52, 45, 52, 41, 48, 41, 48, 43, 50, 43, 50, 45, 52, 40, 44];
const hz = (note) => 440 * 2 ** ((note - 69) / 12);

export function createSound() {
  const audio = new AudioContext();
  const out = audio.createGain();
  out.gain.value = 0.3;
  out.connect(audio.destination);
  let beat = 0;
  let next = 0;

  function note(type, pitch, at, length, volume, slide = 0) {
    const wave = audio.createOscillator();
    const gain = audio.createGain();
    wave.type = type;
    wave.frequency.setValueAtTime(hz(pitch), at);
    if (slide)
      wave.frequency.exponentialRampToValueAtTime(
        hz(pitch + slide),
        at + length,
      );
    gain.gain.setValueAtTime(volume, at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + length);
    wave.connect(gain).connect(out);
    wave.start(at);
    wave.stop(at + length);
  }

  const effects = {
    exact: (t, n) => {
      note("square", 76 + Math.min(n, 10), t, 0.09, 0.16);
      note("square", 83 + Math.min(n, 10), t + 0.07, 0.14, 0.16);
    },
    good: (t) => note("square", 72, t, 0.12, 0.14, 5),
    weak: (t) => note("triangle", 60, t, 0.12, 0.25),
    miss: (t) => note("sawtooth", 50, t, 0.28, 0.14, -9),
    hurt: (t) => note("sawtooth", 57, t, 0.35, 0.2, -20),
    resist: (t) => {
      for (const i of [0, 1, 2])
        note("square", 64, t + i * 0.13, 0.09, 0.18, -4);
    },
    win: (t) =>
      [72, 76, 79, 84].forEach((p, i) =>
        note("square", p, t + i * 0.1, 0.2, 0.15),
      ),
    lose: (t) =>
      [67, 63, 60, 55].forEach((p, i) =>
        note("triangle", p, t + i * 0.16, 0.25, 0.3),
      ),
  };

  return {
    audio,
    play: (name, n) => effects[name](audio.currentTime, n),
    /** Call every frame while playing. Danger speeds the tune up. */
    music(danger) {
      const now = audio.currentTime;
      if (next < now) next = now + 0.03;
      const gap = danger ? 0.12 : 0.155;
      while (next < now + 0.12) {
        const at = beat % 16;
        const tune = Math.floor(beat / 16) % 4 === 3 ? answer : lead;
        if (tune[at]) note("square", tune[at], next, gap * 1.4, 0.045);
        note("triangle", bass[at], next, gap * 1.2, 0.14);
        beat++;
        next += gap;
      }
    },
  };
}
