// XP und Level: Level n beginnt bei 50·n·(n−1) XP (Level 2 = 100, 3 = 300, 4 = 600, 5 = 1000 …).
export const xpToReach = (level) => 50 * level * (level - 1);

export function levelFromXp(xp) {
  let level = 1;
  while (xp >= xpToReach(level + 1)) level += 1;
  return level;
}

export function levelInfo(xp) {
  const level = levelFromXp(xp);
  const start = xpToReach(level);
  const end = xpToReach(level + 1);
  return { level, into: xp - start, need: end - start, pct: (xp - start) / (end - start) };
}
