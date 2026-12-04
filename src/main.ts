import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { UI, type LeaderboardRequest } from './ui';
import { GameSession, type MistakeState, type Mode, type Settings } from './game';
import { GameRenderer } from './renderer';
import { ProfileStore, type SavedSession } from './storage';
import { Sounds } from './audio';
import type { Question } from './questions';

const root = document.getElementById('app')!;
const ui = new UI(root);
const renderer = new GameRenderer();
const store = new ProfileStore();
const sounds = new Sounds();
let game: GameSession | null = null;
let sessionId = '';
let resultSaved = false;
let lastMode: Mode = 'challenge';
let ready = false;
let last = performance.now();
let lastAnswer = 0;
let sessionName = '小小高手';
let displayedSelection: {id: number; question: Question; mistake: MistakeState; guidance: boolean} | null = null;

const safelySave = (operation: Promise<void>) => operation.catch(() => ui.feedback('這次紀錄暫時存不了，仍然可以繼續玩。', 'try'));

function showResult(completed = false) {
  if (!game || resultSaved) return;
  sounds.stopMusic();
  sounds.resetMotion();
  resultSaved = true;
  void safelySave(store.result({id: sessionId, mode: game.mode, status: game.status, score: game.score, correct: game.correct, incorrect: game.incorrect, time: new Date().toISOString(), name: sessionName, settings: game.settings, level: game.level, elapsed: game.elapsed, completed}));
  ui.showResult({success: game.status === 'won' || game.mode === 'practice' || completed, score: game.score, correct: game.correct, incorrect: game.incorrect, mode: game.mode, level: game.level});
  if (game.status === 'won') sounds.play('win');
}
function saveAbandoned() {
  if (game && !resultSaved) {game.finish(); resultSaved = true; void safelySave(store.result({id: sessionId, mode: game.mode, status: 'finished', score: game.score, correct: game.correct, incorrect: game.incorrect, time: new Date().toISOString()}));}
}
function refreshLearning() {
  const stats = Object.values(store.data.learning);
  const focusQuestions = Object.entries(store.data.learning)
    .filter(([, s]) => s.firstAttempts > s.firstCorrect)
    .sort((a, b) => b[1].firstAttempts - b[1].firstCorrect - (a[1].firstAttempts - a[1].firstCorrect))
    .slice(0, 3).map(([id]) => id.replace('mul:', '').replace(':', ' × '));
  ui.updateLearning({attempts: stats.reduce((n, s) => n + s.attempts, 0), correct: stats.reduce((n, s) => n + s.correct, 0), sessions: store.data.sessions.length, focusQuestions});
}
function start(mode: Mode) {
  if (!ready) return;
  saveAbandoned(); game?.destroy(); renderer.clear(); sounds.resetMotion(); sounds.stopMusic();
  const settings = ui.getSettings() as Settings;
  sessionName = ui.getPlayerName();
  store.data.settings = settings; store.data.playerName = sessionName; void safelySave(store.save());
  game = new GameSession(mode, settings, Date.now(), store.data.learning);
  lastMode = mode; sessionId = crypto.randomUUID(); resultSaved = false; lastAnswer = 0;
  ui.showScreen('game'); ui.clearQuestion(); displayedSelection = null; sounds.setGameplayActive(true); sounds.unlock(); last = performance.now();
}
function pause() {
  if (game?.status === 'playing') {game.pause(); ui.showPause();}
  sounds.setGameplayActive(false);
  sounds.suspend();
}
function home() {saveAbandoned(); game?.destroy(); game = null; displayedSelection = null; renderer.clear(); sounds.stopMusic(); sounds.suspend(); sounds.resetMotion(); ui.showScreen('menu'); refreshLearning();}
function showSelectedQuestion() {
  const selected = game?.selected;
  if (!selected || !game) {
    if (displayedSelection) ui.clearQuestion();
    displayedSelection = null;
    return;
  }
  const changed = displayedSelection?.id !== selected.id || displayedSelection.question !== selected.question;
  if (changed) {
    const q = selected.question;
    ui.showQuestion(q.prompt, game.settings.input === 'choice' ? q.options : null, q.hint, {kind: selected.kind, stagesRemaining: selected.stagesRemaining});
    displayedSelection = {id: selected.id, question: q, mistake: 'none', guidance: false};
  }
  const state = game.mistakeState(selected);
  if (changed || displayedSelection!.mistake !== state) {
    ui.updateMistakeState(state);
    displayedSelection!.mistake = state;
  }
  if (state !== 'none' && selected.attempts >= 2 && !displayedSelection!.guidance) {
    game.hint(); ui.setHintVisible(); displayedSelection!.guidance = true;
  }
}
function showSplitEffects(): boolean {
  const bursts = game?.consumeSplitBursts() ?? [];
  if (!bursts.length) return false;
  for (const burst of bursts) renderer.burst(burst.x, burst.y);
  sounds.play('pop');
  ui.feedback('噗啵！變成 3 顆小彩球了，一顆一顆來。', 'try');
  return true;
}
function pick(x: number, y: number) {
  if (!game || game.status !== 'playing') return;
  const id = game.physics.pick(x, y);
  if (id !== null && game.select(id)) {
    showSelectedQuestion();
    sounds.unlock();
  }
}
root.addEventListener('start', event => start((event as CustomEvent<Mode>).detail));
root.addEventListener('pause', pause);
root.addEventListener('resume', () => { game?.resume(); ui.hideOverlay(); last = performance.now(); sounds.setGameplayActive(game?.status === 'playing'); sounds.unlock(); });
root.addEventListener('home', () => {
  if (game?.status === 'playing') {pause(); return;}
  home();
});
root.addEventListener('retry', () => start(lastMode));
root.addEventListener('finish', () => {if (game && (game.mode === 'practice' || game.mode === 'endless')) {game.finish(); showResult(true);}});
root.addEventListener('leaderboard', event => {
  const {mode, currentOnly} = (event as CustomEvent<LeaderboardRequest>).detail;
  const latest = store.data.leaderboard.reduce<SavedSession | undefined>((last, session) =>
    !last || Date.parse(session.time) > Date.parse(last.time) ? session : last, undefined);
  const board = mode ?? (latest?.mode === 'endless' ? 'endless' : 'challenge');
  const settings = currentOnly ? ui.getSettings() : null;
  ui.showLeaderboard(store.leaders(settings, board), board, settings);
});
root.addEventListener('leaderboard-close', () => ui.hideOverlay());
root.addEventListener('sound', () => {sounds.enabled = !sounds.enabled; ui.setSound(sounds.enabled); store.data.sound = sounds.enabled; void safelySave(store.save()); if (!sounds.enabled) sounds.suspend(); else sounds.unlock();});
root.addEventListener('hint', () => game?.hint());
root.addEventListener('early-drop', () => {
  if (game?.dropEarly()) sounds.unlock();
});
root.addEventListener('answer', event => {
  const now = performance.now(); if (now - lastAnswer < 300) return;
  const result = game?.answer((event as CustomEvent<number>).detail); if (!result) return;
  lastAnswer = now; void safelySave(store.record(result.record));
  showSelectedQuestion();
  if (result.correct) {
    for (const removed of result.removed) renderer.burst(removed.x, removed.y);
    const messages = {freeze: '冰凍時間！新彩球暫停 6 秒。', shrink: '彩球變小了，空間更多囉！', bomb: '啵啵！附近的彩球一起消失了！', gold: '閃亮亮！這題得到 30 分！'};
    const effectMessage = result.effect && result.effect in messages ? messages[result.effect as keyof typeof messages] : undefined;
    ui.feedback(effectMessage ?? (result.doublePoints ? '雙倍分數！拿到 20 分 ✦' : result.removed.length === 0 ? '答對一題！再解開一題就完成囉。' : '答對了！彩球送你一顆小星星 ✦'), 'good');
    if (result.levelUp) ui.showUnlock(result.levelUp.level, result.levelUp.unlocked);
    sounds.play(result.doublePoints ? 'bonus' : 'pop');
  }
  else if (!showSplitEffects()) {
    const state = game?.mistakeState();
    ui.feedback(state === 'pending' ? '先看看提示，答對就能解除分裂。'
      : state === 'warning' ? '再錯會變成 3 顆，看看小提示吧！'
      : '差一點點，再想想看。你可以的！', 'try');
    sounds.play('try');
  }
});
document.addEventListener('visibilitychange', () => {if (document.hidden) pause();});
window.addEventListener('blur', pause);
window.addEventListener('keydown', event => {if (event.key === 'Escape' && game?.status === 'playing') pause();});
void App.addListener('appStateChange', ({isActive}) => {if (!isActive) pause();});
void App.addListener('backButton', () => {
  if (game?.status === 'playing') pause(); else if (game) home(); else if (Capacitor.isNativePlatform()) void App.exitApp();
});

async function init() {
  void sounds.preloadMusic();
  await store.load();
  refreshLearning();
  ui.setPlayerName(store.data.playerName);
  for (const [name, value] of Object.entries(store.data.settings)) {
    const input = root.querySelector<HTMLInputElement>(`input[name="${name}"][value="${value}"]`); if (input) input.checked = true;
  }
  sounds.enabled = store.data.sound; ui.setSound(sounds.enabled);
  await renderer.init(ui.get('game-canvas'), pick);
  ready = true;
  root.dataset.ready = 'true';
  const loop = (now: number) => {
    const dt = Math.max(0, Math.min(.1, (now - last) / 1000)); last = now;
    if (game) {
      game.advance(dt);
      showSelectedQuestion();
      showSplitEffects();
      sounds.updateMotion(game.physics.getBubbles(), dt, game.motionActive);
      ui.updateHud({remaining: game.remaining, score: game.score, correct: game.correct, danger: game.danger, mode: game.mode, level: game.level, levelProgress: game.levelProgress, ...game.spawnStatus});
      if (game.status === 'won' || game.status === 'lost') showResult();
    }
    renderer.render(game, dt);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
init().catch(error => {
  console.error(error);
  root.innerHTML = '<main style="padding:48px;font:24px sans-serif;color:#493c61"><h1>彩球正在休息</h1><p>畫面暫時無法啟動，請重新開啟遊戲。</p><button style="font-size:24px;padding:20px" onclick="location.reload()">重新開啟</button></main>';
});
