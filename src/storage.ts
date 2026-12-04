import { Preferences } from '@capacitor/preferences';
import type { AnswerRecord, Settings, Mode } from './game';
import type { Learning } from './questions';

export interface SavedSession { id: string; mode: Mode; status: string; score: number; correct: number; incorrect: number; time: string; name?: string; settings?: Settings; level?: number; elapsed?: number; completed?: boolean }
export type LeaderboardMode = 'challenge' | 'endless';
interface Profile { version: 1; settings: Settings; playerName: string; sound: boolean; learning: Learning; sessions: SavedSession[]; leaderboard: SavedSession[] }
const defaults = (): Profile => ({version: 1, settings: {level: 1, pool: 'starter', input: 'choice'}, playerName: '小小高手', sound: true, learning: {}, sessions: [], leaderboard: []});
const boardKey = (settings: Settings, mode: LeaderboardMode) => mode === 'endless'
  ? `${mode}:${settings.pool}:${settings.input}` : `${mode}:${settings.level}:${settings.pool}:${settings.input}`;
const endlessLevel = (correct: number) => Math.floor(correct / 10) + 1;
export const rankSessions = (records: SavedSession[], mode: LeaderboardMode = 'challenge') => [...records].sort((a, b) =>
  (mode === 'endless' ? endlessLevel(b.correct) - endlessLevel(a.correct) || b.correct - a.correct : 0)
  || b.score - a.score || a.incorrect - b.incorrect || a.time.localeCompare(b.time));
const object = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const count = (v: unknown) => typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0;
const normalizeSettings = (v: unknown): Settings => {
  const d = object(v) ? v : {};
  return {level: Math.min(5, Math.max(1, count(d.level))), pool: d.pool === 'all' ? 'all' : 'starter', input: d.input === 'number' ? 'number' : 'choice'};
};
const normalizeSession = (v: unknown): SavedSession | null => {
  if (!object(v) || typeof v.id !== 'string' || typeof v.time !== 'string' || !Number.isFinite(Date.parse(v.time)) || !['challenge','practice','endless'].includes(String(v.mode)) || !['won','lost','finished'].includes(String(v.status))) return null;
  const session: SavedSession = {id:v.id.slice(0,128),mode:v.mode as Mode,status:String(v.status),score:count(v.score),correct:count(v.correct),incorrect:count(v.incorrect),time:v.time,name:typeof v.name === 'string' ? v.name.slice(0,12) : '小小高手',settings:object(v.settings) ? normalizeSettings(v.settings) : undefined};
  if (session.mode === 'endless') {
    // Level follows actual answers, never bonus points or an untrusted saved level.
    session.level = endlessLevel(session.correct);
    session.elapsed = count(v.elapsed);
    session.completed = v.completed === true;
    if (session.settings) session.settings.level = 1;
  }
  return session;
};
const canRank = (session: SavedSession): session is SavedSession & {mode: LeaderboardMode} => (session.mode === 'challenge' && ['won', 'lost'].includes(session.status)
    || session.mode === 'endless' && (session.status === 'lost' || session.status === 'finished' && session.completed === true));
const normalizeLeaderboard = (records: SavedSession[]) => {
  const groups = new Map<string, SavedSession[]>(), seen = new Set<string>();
  for (const session of records) {
    if (!canRank(session) || seen.has(session.id)) continue;
    seen.add(session.id);
    const key = session.settings ? boardKey(session.settings, session.mode) : `${session.mode}:unknown`;
    groups.set(key, [...(groups.get(key) ?? []), session]);
  }
  // There are 20 timed boards and four endless boards; preserve all old boards.
  return [...groups.values()].flatMap(group => rankSessions(group, group[0].mode as LeaderboardMode).slice(0, 10));
};
export class ProfileStore {
  data = defaults();
  private queue: Promise<void> = Promise.resolve();
  async load() {
    try {
      const { value } = await Preferences.get({key: 'bubble-panic.profile.v1'});
      if (value) {
        const d: unknown = JSON.parse(value);
        if (object(d) && d.version === 1) {
          const learning: Learning = {};
          if (object(d.learning)) for (const [id, stats] of Object.entries(d.learning)) {
            if (!/^mul:[1-9]:[1-9]$/.test(id) || !object(stats)) continue;
            const attempts = count(stats.attempts), firstAttempts = Math.min(attempts, count(stats.firstAttempts));
            learning[id] = {attempts, correct: Math.min(attempts,count(stats.correct)), firstAttempts, firstCorrect: Math.min(firstAttempts,count(stats.firstCorrect)), responseMs: count(stats.responseMs), hints: Math.min(attempts,count(stats.hints))};
          }
          const records = (v: unknown) => Array.isArray(v) ? v.map(normalizeSession).filter((s): s is SavedSession => s !== null) : [];
          const sessions = records(d.sessions);
          this.data = {version:1, settings:normalizeSettings(d.settings), playerName: typeof d.playerName === 'string' ? d.playerName.slice(0,12) : '小小高手', sound: typeof d.sound === 'boolean' ? d.sound : true, learning, sessions:sessions.slice(-30), leaderboard:normalizeLeaderboard([...records(d.leaderboard), ...sessions])};
        }
      }
    } catch { /* A damaged/unsupported local profile starts with usable defaults. */ }
  }
  record(answer: AnswerRecord) {
    const stats = this.data.learning[answer.questionId] ?? {attempts: 0, correct: 0, firstAttempts: 0, firstCorrect: 0, responseMs: 0, hints: 0};
    stats.attempts++; stats.correct += Number(answer.correct);
    stats.firstAttempts += Number(answer.firstAttempt); stats.firstCorrect += Number(answer.firstAttempt && answer.correct);
    stats.responseMs += answer.responseMs; stats.hints += Number(answer.hintUsed);
    this.data.learning[answer.questionId] = stats;
    return this.save();
  }
  result(result: SavedSession) {
    const session = normalizeSession(result);
    if (!session || this.data.sessions.some(s => s.id === session.id) || this.data.leaderboard.some(s => s.id === session.id)) return this.queue;
    this.data.sessions.push(session); this.data.sessions = this.data.sessions.slice(-30);
    if (canRank(session)) this.data.leaderboard = normalizeLeaderboard([...this.data.leaderboard, session]);
    return this.save();
  }
  leaders(settings: Settings | null, mode: LeaderboardMode = 'challenge') {
    const key = settings && boardKey(settings, mode);
    const entries = this.data.leaderboard.filter(session => canRank(session) && session.mode === mode
      && (!key || session.settings && boardKey(session.settings, mode) === key));
    return rankSessions(entries, mode);
  }
  save() {
    const value = JSON.stringify(this.data);
    this.queue = this.queue.catch(() => {}).then(() => Preferences.set({key: 'bubble-panic.profile.v1', value}));
    return this.queue;
  }
}
