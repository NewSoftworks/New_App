const TRIES = 8;
const PAUSE_MS = 150;

export async function retry(work, tries = TRIES) {
  for (;;) {
    try {
      return await work();
    } catch (err) {
      if (--tries <= 0) throw err;
      await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
    }
  }
}

export const readAsset = (path) =>
  retry(async () => {
    const res = await fetch(path);
    if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
    return res.text();
  });
