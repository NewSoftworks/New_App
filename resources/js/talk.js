import { transcribe } from './ai.js';
import { getSettings } from './config.js';
import { t } from './i18n.js';
import { judge, watchForVoice } from './interrupt.js';
import { setOverlayLevel, showOverlay } from './overlay.js';
import { recordUtterance } from './recorder.js';
import { displayText, startSpeaking } from './speech.js';

export async function say(text, { listener, signal, voice, speaker = '', cache = false, language, interruptible = true }) {
  const { ai, interrupt, wakePhrases } = getSettings();
  const shown = displayText(text);
  const player = startSpeaking(text, voice, { cache, signal, language });

  for (let caution = 1; ; caution *= 1.5) {
    showOverlay('speaking', speaker, shown);
    const watch = interrupt && interruptible ? watchForVoice(listener, caution) : null;
    const cut = await Promise.race([player.done, watch?.heard].filter(Boolean)).finally(() => watch?.stop());
    if (!cut || signal.aborted) return { finished: true, said: shown, question: '' };

    player.pause();
    showOverlay('listening', t('listeningNow'), shown);
    const words = await hear(ai, { listener, signal, earlier: cut });
    if (signal.aborted) return { finished: false, said: player.said(), question: '' };

    const meant = judge(words, { said: player.said(), full: text, wakePhrases });
    if (meant === 'goOn') {
      player.resume();
      continue;
    }
    player.stop();
    return { finished: false, said: displayText(player.said()), question: meant === 'talk' ? words : '' };
  }
}

async function hear(ai, { listener, signal, earlier }) {
  const audio = await recordUtterance(listener, setOverlayLevel, signal, { earlier });
  setOverlayLevel(0);
  if (!audio) return '';
  showOverlay('thinking', t('thinking'));
  return transcribe(ai, audio).catch(() => '');
}
