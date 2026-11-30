export type Pool = 'starter' | 'all';
export interface Question { id: string; a: number; b: number; prompt: string; answer: number; options: number[]; hint: string }
export interface Mastery { attempts: number; correct: number; firstAttempts: number; firstCorrect: number; responseMs: number; hints: number }
export type Learning = Record<string, Mastery>;

export function seededRandom(seed: number): () => number {
  let value = seed >>> 0;
  return () => { value += 0x6D2B79F5; let t = value; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
export function makeQuestion(pool: Pool, rng: () => number, learning: Learning = {}): Question {
  const factors = pool === 'starter' ? [2, 5] : [1, 2, 3, 4, 5, 6, 7, 8, 9];
  const candidates = factors.flatMap(a => Array.from({length: 9}, (_, i) => ({a, b: i + 1})));
  const weighted = candidates.map(pair => {
    const stat = learning[`mul:${pair.a}:${pair.b}`];
    return { ...pair, weight: stat?.firstAttempts ? 1 + 2 * (1 - stat.firstCorrect / stat.firstAttempts) : 1.4 };
  });
  let n = rng() * weighted.reduce((sum, q) => sum + q.weight, 0);
  const pair = weighted.find(q => (n -= q.weight) < 0) ?? weighted[weighted.length - 1];
  const {a, b} = pair;
  const answer = a * b;
  const alternatives = new Set<number>([answer]);
  for (const v of [answer + a, answer - a, answer + b, answer - b, answer + 1, answer - 1]) if (v > 0 && v <= 90) alternatives.add(v);
  for (let v = 1; alternatives.size < 8; v++) alternatives.add(v);
  const others = [...alternatives].filter(v => v !== answer);
  const options = [answer];
  while (options.length < 4) {
    const index = Math.floor(rng() * others.length);
    options.push(others.splice(index, 1)[0]);
  }
  for (let i = options.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [options[i], options[j]] = [options[j], options[i]]; }
  const hint = b <= 5 ? `把 ${b} 個 ${a} 加起來：${Array(b).fill(a).join('＋')}` : `先算 ${a} × ${b - 1}，再加一個 ${a}。`;
  return {id: `mul:${a}:${b}`, a, b, prompt: `${a} × ${b}`, answer, options, hint};
}
