import { Preferences } from '@capacitor/preferences';
import type { AnswerRecord, Settings, Mode } from './game';
import type { Learning } from './questions';

export interface SavedSession { id: string; mode: Mode; status: string; score: number; correct: number; incorrect: number; time: string; name?: string; settings?: Settings }
interface Profile { version: 1; settings: Settings; playerName: string; sound: boolean; learning: Learning; sessions: SavedSession[]; leaderboard: SavedSession[] }
const defaults = (): Profile => ({version: 1, settings: {level: 1, pool: 'starter', input: 'choice'}, playerName: '小小高手', sound: true, learning: {}, sessions: [], leaderboard: []});
const boardKey = (settings: Settings) => `${settings.level}:${settings.pool}:${settings.input}`;
export const rankSessions = (records: SavedSession[]) => [...records].sort((a, b) => b.score - a.score || a.incorrect - b.incorrect || a.time.localeCompare(b.time));
const object = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const count = (v: unknown) => typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0;
const normalizeSettings = (v: unknown): Settings => {
  const d = object(v) ? v : {};
  return {level: Math.min(5, Math.max(1, count(d.level))), pool: d.pool === 'all' ? 'all' : 'starter', input: d.input === 'number' ? 'number' : 'choice'};
};
const normalizeSession = (v: unknown): SavedSession | null => {
  if (!object(v) || typeof v.id !== 'string' || typeof v.time !== 'string' || !Number.isFinite(Date.parse(v.time)) || !['challenge','practice'].includes(String(v.mode)) || !['won','lost','finished'].includes(String(v.status))) return null;
  return {id:v.id.slice(0,128),mode:v.mode as Mode,status:String(v.status),score:count(v.score),correct:count(v.correct),incorrect:count(v.incorrect),time:v.time,name:typeof v.name === 'string' ? v.name.slice(0,12) : '小小高手',settings:object(v.settings) ? normalizeSettings(v.settings) : undefined};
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
          this.data = {version:1, settings:normalizeSettings(d.settings), playerName: typeof d.playerName === 'string' ? d.playerName.slice(0,12) : '小小高手', sound: typeof d.sound === 'boolean' ? d.sound : true, learning, sessions:records(d.sessions).slice(-30), leaderboard:records(d.leaderboard).filter(s => s.settings && s.mode === 'challenge' && ['won','lost'].includes(s.status)).slice(0,200)};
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
    if (this.data.sessions.some(s => s.id === result.id)) return this.queue;
    this.data.sessions.push(result); this.data.sessions = this.data.sessions.slice(-30);
    if (result.mode === 'challenge' && ['won', 'lost'].includes(result.status) && result.settings) {
      const key = boardKey(result.settings);
      const same = this.data.leaderboard.filter(s => s.settings && boardKey(s.settings) === key && s.id !== result.id);
      const other = this.data.leaderboard.filter(s => s.settings && boardKey(s.settings) !== key);
      this.data.leaderboard = [...other, ...rankSessions([...same, result]).slice(0, 10)];
    }
    return this.save();
  }
  leaders(settings: Settings) { return rankSessions(this.data.leaderboard.filter(s => s.settings && boardKey(s.settings) === boardKey(settings))).slice(0, 10); }
  save() {
    const value = JSON.stringify(this.data);
    this.queue = this.queue.catch(() => {}).then(() => Preferences.set({key: 'bubble-panic.profile.v1', value}));
    return this.queue;
  }
}
