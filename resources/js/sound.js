import { onHelperEvent, openSound, pauseSound, playSound } from './native.js';
import { dataFolder, isWindows } from './platform.js';

export const createSound = () => (isWindows ? pageSound() : helperSound());

function pageSound() {
  const audio = new Audio();
  const sound = {
    async open(blob) {
      audio.src = URL.createObjectURL(blob);
      audio.onended = () => sound.onended();
      audio.onerror = () => sound.onerror();
    },
    play: () => audio.play(),
    pause: () => audio.pause(),
    close: () => URL.revokeObjectURL(audio.src),
    progress: () => (audio.duration > 0 ? audio.currentTime / audio.duration : 0),
    seek: (fraction) => (audio.currentTime = fraction * audio.duration || 0),
  };
  return sound;
}

function helperSound() {
  let duration = 0;
  let position = 0;
  let startedAt = 0;
  const now = () => Math.min(duration, position + (startedAt ? (performance.now() - startedAt) / 1000 : 0));
  return {
    async open(source) {
      let path = source;
      if (source instanceof Blob) {
        path = `${await dataFolder()}/speech.mp3`;
        await Neutralino.filesystem.writeBinaryFile(path, await source.arrayBuffer());
      }
      onHelperEvent('ended', () => this.onended());
      ({ duration } = await openSound(path));
    },
    async play() {
      await playSound(position);
      startedAt = performance.now();
    },
    pause() {
      position = now();
      startedAt = 0;
      pauseSound().catch(() => {});
    },
    close() {},
    progress: () => (duration > 0 ? now() / duration : 0),
    seek: (fraction) => (position = fraction * duration),
  };
}
