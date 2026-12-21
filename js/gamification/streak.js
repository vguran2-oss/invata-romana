// Streak: Tage in Folge mit mindestens einer abgeschlossenen Lektion/Wiederholung.
// Verpasste Tage werden automatisch durch Streak-Freezes überbrückt (einer pro verpasstem Tag).
import { dayKey } from '../learning.js';

export const MILESTONE_COINS = { 7: 20, 14: 40, 30: 100, 60: 150, 100: 250 };

export function dayNumber(key) {
  const [y, m, d] = key.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000);
}

const gapDays = (lastDay, now) => dayNumber(dayKey(now)) - dayNumber(lastDay);

/** Verbucht Aktivität für heute. Ändert das Profil. */
export function recordActivity(profile, now) {
  const s = profile.streak;
  const today = dayKey(now);
  const res = { increased: false, freezesUsed: 0, broken: false, milestoneCoins: 0 };
  if (s.lastDay === today) return res;
  if (!s.lastDay) {
    s.current = 1;
  } else {
    const gap = gapDays(s.lastDay, now);
    if (gap < 0) return res; // Uhr zurückgestellt: nichts kaputt machen
    if (gap === 1) s.current += 1;
    else {
      const missed = gap - 1;
      if (profile.freezes >= missed) {
        profile.freezes -= missed;
        res.freezesUsed = missed;
        s.current += 1;
      } else {
        s.current = 1;
        res.broken = true;
      }
    }
  }
  s.lastDay = today;
  s.best = Math.max(s.best, s.current);
  res.increased = true;
  res.milestoneCoins = res.broken ? 0 : (MILESTONE_COINS[s.current] ?? 0);
  return res;
}

/** Streak, wie er heute angezeigt wird (0, wenn er nicht mehr zu retten ist). */
export function effectiveStreak(profile, now) {
  const s = profile.streak;
  if (!s.lastDay) return 0;
  const gap = gapDays(s.lastDay, now);
  if (gap <= 1) return s.current;
  return profile.freezes >= gap - 1 ? s.current : 0;
}

/** 'none' | 'done' (heute schon gelernt) | 'risk' (heute noch lernen!) | 'frozen' (Freeze rettet) | 'lost' */
export function streakState(profile, now) {
  const s = profile.streak;
  if (!s.lastDay || s.current === 0) return 'none';
  const gap = gapDays(s.lastDay, now);
  if (gap <= 0) return 'done';
  if (gap === 1) return 'risk';
  return profile.freezes >= gap - 1 ? 'frozen' : 'lost';
}
