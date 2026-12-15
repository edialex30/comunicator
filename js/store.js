// Păstrare locală (doar pe acest dispozitiv). Orice eroare de stocare e înghițită:
// aplicația trebuie să meargă și dacă browserul refuză să salveze.

const PREFIX = 'comunicator.';

export function clone(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}

export function load(key, fallback) {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    if (raw == null) return clone(fallback);
    return JSON.parse(raw);
  } catch {
    return clone(fallback);
  }
}

export function save(key, value) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

// Dacă stocarea e plină sau blocată, păstrăm ultima editare și când
// însoțitorul intră în reglaje și se întoarce la tastatură.
const temporaryDrafts = new Map();

export function readDraft(key) {
  const text = temporaryDrafts.get(key) ?? load(key, '');
  return { text: typeof text === 'string' ? text : '', temporary: temporaryDrafts.has(key) };
}

export function saveDraft(key, text) {
  const saved = save(key, text);
  if (saved) temporaryDrafts.delete(key);
  else temporaryDrafts.set(key, text);
  return saved;
}

export function remove(key) {
  try {
    localStorage.removeItem(PREFIX + key);
  } catch {
    // nimic de făcut
  }
}
