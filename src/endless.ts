export type BubbleKind = 'normal' | 'grow' | 'freeze' | 'shrink' | 'bomb' | 'fast' | 'split' | 'gold' | 'boss';
export type BubbleRole = 'normal' | 'benefit' | 'hazard';
export const BUBBLE_INFO: Record<BubbleKind, {label: string; symbol: string; description: string; role: BubbleRole}> = {
  normal: {label: '普通球', symbol: '', description: '答對就會消除', role: 'normal'},
  freeze: {label: '冰凍球', symbol: '❄', description: '答對後，新彩球休息 6 秒', role: 'benefit'},
  grow: {label: '膨脹球', symbol: '◷', description: '每 6 秒會長大一次', role: 'hazard'},
  shrink: {label: '縮小球', symbol: '↘', description: '答對後，膨脹的彩球縮回原來大小', role: 'benefit'},
  fast: {label: '高速球', symbol: '↯', description: '落下時比較快，記得留意它', role: 'hazard'},
  bomb: {label: '炸彈球', symbol: '✹', description: '答對後，幫忙消除附近最多 3 顆球', role: 'benefit'},
  split: {label: '分裂球', symbol: '⑵', description: '倒數完會變成兩顆普通球', role: 'hazard'},
  gold: {label: '黃金球', symbol: '★', description: '答對得到 30 分', role: 'benefit'},
  boss: {label: '魔王球', symbol: '♛', description: '答對兩道不同題目，就能消除', role: 'hazard'},
};

export const ENDLESS_UNLOCKS: ReadonlyArray<{level: number; kinds: readonly BubbleKind[]}> = [
  {level: 3, kinds: ['freeze', 'grow']}, {level: 5, kinds: ['shrink', 'fast']},
  {level: 7, kinds: ['bomb', 'split']}, {level: 9, kinds: ['gold', 'boss']},
];
export const endlessLevel = (correct: number) => 1 + Math.floor(Math.max(0, correct) / 10);
export const unlockedKinds = (level: number): BubbleKind[] => ENDLESS_UNLOCKS.filter(unlock => level >= unlock.level).flatMap(unlock => [...unlock.kinds]);
export const newlyUnlockedKinds = (level: number): BubbleKind[] => [...(ENDLESS_UNLOCKS.find(unlock => level === unlock.level)?.kinds ?? [])];

export function endlessConfig(level: number) {
  const interval = level <= 1 ? 4.8 : level <= 5 ? 4.2 : level <= 10 ? 3.6 : Math.max(2.2, Math.round((3.6 - (level - 10) * .1) * 10) / 10);
  const pairs = ENDLESS_UNLOCKS.filter(unlock => level >= unlock.level).length;
  return {interval, speed: 1.2, special: pairs ? .16 + pairs * .04 : 0};
}

/** Wave numbers start at one; unlock waves retain their previous pressure. */
export function endlessWaveSize(level: number, waveNumber: number): number {
  if (level < 4) return 1;
  if (level < 8) return waveNumber % 4 === 0 ? 2 : 1;
  if (level < 10) return waveNumber % 2 === 0 ? 2 : 1;
  return 2;
}

/** One probability budget, split 60/40, then shared by unlocked kinds. */
export function chooseEndlessKind(level: number, rng: () => number, present: readonly BubbleKind[], allowHazard = true): BubbleKind {
  if (rng() >= endlessConfig(level).special) return 'normal';
  const role = rng() < .6 ? 'benefit' : 'hazard';
  if (role === 'hazard' && !allowHazard) return 'normal';
  const pool = unlockedKinds(level).filter(kind => BUBBLE_INFO[kind].role === role
    && !((kind === 'split' || kind === 'boss') && present.includes(kind)));
  return pool.length ? pool[Math.min(pool.length - 1, Math.floor(rng() * pool.length))] : 'normal';
}
