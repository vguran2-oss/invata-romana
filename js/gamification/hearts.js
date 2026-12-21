// Herzen: 5 Stück, Fehler kosten eins, alle 30 Minuten kommt eins zurück (oder per Übungsrunde / Shop).
export const MAX_HEARTS = 5;
export const HEART_REGEN_MS = 30 * 60 * 1000;

/** Rein lesend: aktuelle Herzen zum Zeitpunkt `now`. */
export function currentHearts(profile, now) {
  if (profile.hearts >= MAX_HEARTS) return MAX_HEARTS;
  const gained = Math.floor(Math.max(0, now - profile.heartsUpdatedAt) / HEART_REGEN_MS);
  return Math.min(MAX_HEARTS, profile.hearts + gained);
}

/** Millisekunden bis zum nächsten Herz (0, wenn voll). */
export function msToNextHeart(profile, now) {
  if (currentHearts(profile, now) >= MAX_HEARTS) return 0;
  const elapsed = Math.max(0, now - profile.heartsUpdatedAt) % HEART_REGEN_MS;
  return HEART_REGEN_MS - elapsed;
}

/** Schreibt die nachgewachsenen Herzen in das Profil. Gibt true zurück, wenn sich etwas geändert hat. */
export function refreshHearts(profile, now) {
  if (profile.hearts >= MAX_HEARTS) {
    if (profile.heartsUpdatedAt !== now) {
      profile.heartsUpdatedAt = now;
      return true;
    }
    return false;
  }
  const gained = Math.floor(Math.max(0, now - profile.heartsUpdatedAt) / HEART_REGEN_MS);
  if (gained <= 0) return false;
  profile.hearts = Math.min(MAX_HEARTS, profile.hearts + gained);
  profile.heartsUpdatedAt = profile.hearts >= MAX_HEARTS ? now : profile.heartsUpdatedAt + gained * HEART_REGEN_MS;
  return true;
}

export function loseHeart(profile, now) {
  refreshHearts(profile, now);
  if (profile.hearts >= MAX_HEARTS) profile.heartsUpdatedAt = now; // Regenerations-Uhr startet jetzt
  profile.hearts = Math.max(0, profile.hearts - 1);
  return profile.hearts;
}

export function addHearts(profile, now, n = 1) {
  refreshHearts(profile, now);
  profile.hearts = Math.min(MAX_HEARTS, profile.hearts + n);
  if (profile.hearts >= MAX_HEARTS) profile.heartsUpdatedAt = now;
  return profile.hearts;
}
