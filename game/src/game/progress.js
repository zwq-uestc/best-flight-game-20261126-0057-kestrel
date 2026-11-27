// The pilot's logbook. Results are kept between sorties in local storage so the career
// remembers which strips have been earned, the best score at each and the stars awarded.

import { MISSIONS } from './missions.js';

export const STORAGE_KEY = 'kestrel.logbook.v2';

function emptyProgress() {
  return { version: 2, missions: {}, flights: 0, stars: 0, hours: 0 };
}

function storage() {
  try {
    const probe = window.localStorage;
    const key = '__kestrel_probe__';
    probe.setItem(key, '1');
    probe.removeItem(key);
    return probe;
  } catch {
    return null;
  }
}

export function loadProgress() {
  const store = storage();
  if (!store) return emptyProgress();
  try {
    const raw = store.getItem(STORAGE_KEY);
    if (!raw) return emptyProgress();
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !parsed.missions) return emptyProgress();
    return { ...emptyProgress(), ...parsed };
  } catch {
    return emptyProgress();
  }
}

export function saveProgress(progress) {
  progress.stars = countStars(progress);
  const store = storage();
  if (!store) return progress;
  try {
    store.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch {
    /* A full or blocked store never stops a sortie. */
  }
  return progress;
}

/** Merge one sortie into the logbook. Only a better score replaces the old one. */
export function recordResult(progress, mission, result) {
  const existing = progress.missions[mission.id] || {
    complete: false, best: 0, stars: 0, bestTime: null, attempts: 0,
  };
  const next = {
    ...existing,
    attempts: existing.attempts + 1,
    complete: existing.complete || result.complete,
    best: Math.max(existing.best, result.score || 0),
    stars: Math.max(existing.stars, result.stars || 0),
  };
  if (result.complete && (existing.bestTime === null || result.elapsed < existing.bestTime)) {
    next.bestTime = Math.round(result.elapsed);
  }
  progress.missions[mission.id] = next;
  progress.flights = (progress.flights || 0) + 1;
  progress.hours = Math.round(((progress.hours || 0) + (result.elapsed || 0) / 3600) * 100) / 100;
  return progress;
}

export function countStars(progress) {
  let total = 0;
  for (const mission of MISSIONS) {
    const record = progress.missions[mission.id];
    if (record) total += record.stars || 0;
  }
  return total;
}

export function isComplete(progress, missionId) {
  const record = progress.missions[missionId];
  return Boolean(record && record.complete);
}

export function isUnlocked(progress, index) {
  if (index <= 0) return true;
  return isComplete(progress, MISSIONS[index - 1].id);
}

export function nextMission(progress) {
  return MISSIONS.find((mission, index) => isUnlocked(progress, index) && !isComplete(progress, mission.id))
    || MISSIONS[MISSIONS.length - 1];
}

export function formatClock(seconds) {
  const total = Math.max(0, Math.round(seconds || 0));
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return `${minutes}:${String(rest).padStart(2, '0')}`;
}
