let current = null;

export const isBusy = () => Boolean(current);

export async function occupy(work) {
  if (current) return undefined;
  current = work();
  try {
    return await current;
  } finally {
    current = null;
  }
}

export async function whenFree(work) {
  while (current) await current.catch(() => {});
  return occupy(work);
}
