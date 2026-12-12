import { setWindowMode } from './native.js';

const box = document.getElementById('type-box');
const input = document.getElementById('type-input');

export async function askInWriting() {
  document.body.dataset.mode = 'prompt';
  await setWindowMode('prompt');
  await Neutralino.window.focus();
  input.value = '';
  input.focus();

  return new Promise((resolve) => {
    const finish = (text) => {
      box.onsubmit = input.onkeydown = null;
      removeEventListener('blur', cancel);
      resolve(text);
    };
    const cancel = () => finish('');
    box.onsubmit = (e) => {
      e.preventDefault();
      finish(input.value.trim());
    };
    input.onkeydown = (e) => {
      if (e.key === 'Escape') cancel();
    };
    setTimeout(() => addEventListener('blur', cancel), 500);
  });
}
