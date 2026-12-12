import { runSteps } from '../computer.js';
import { getSettings, updateSettings } from '../config.js';
import { normalize } from '../interrupt.js';

export const isTime = (text) => /^([01]\d|2[0-3]):[0-5]\d$/.test(text);

const findRoutine = (name) => getSettings().routines.find((r) => normalize(r.name) === normalize(name));

export async function saveRoutine({ name = '', steps, time = '', recorded = [] }) {
  const clean = name.trim().slice(0, 40);
  if (!clean || (!steps && !recorded.length)) return 'Error: a routine needs a name and steps.';
  if (time && !isTime(time)) return 'Error: the time must look like 08:30.';
  const others = getSettings().routines.filter((r) => normalize(r.name) !== normalize(clean));
  await updateSettings({ routines: [...others, { name: clean, steps: steps ?? '', time, recorded }] });
  return `The routine "${clean}" is saved${time ? `, every day at ${time}` : ''}.`;
}

export async function deleteRoutine(name) {
  const routine = findRoutine(name);
  if (!routine) return `There is no routine called ${name}.`;
  await updateSettings({ routines: getSettings().routines.filter((r) => r !== routine) });
  return `The routine "${routine.name}" is deleted.`;
}

export async function runRoutine(name, { signal }) {
  const routine = findRoutine(name);
  if (!routine) return `There is no routine called ${name}. The routines are: ${getSettings().routines.map((r) => r.name).join(', ') || 'none'}.`;
  if (routine.recorded.length) return runSteps(routine.recorded, signal);
  return `Do all of this now with your tools, then say it is done in a few words: ${routine.steps}`;
}

export const describeRoutine = (name) => {
  const routine = findRoutine(name);
  return routine ? routine.steps || routine.recorded.map((s) => `${s.do} ${s.target ?? s.text ?? ''}`).join('\n') : name;
};
