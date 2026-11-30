import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { UI } from './ui';
import { GameSession, type Mode, type Settings } from './game';
import { GameRenderer } from './renderer';
import { ProfileStore } from './storage';
import { Sounds } from './audio';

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

const safelySave = (operation: Promise<void>) => operation.catch(() => ui.feedback('這次紀錄暫時存不了，仍然可以繼續玩。', 'try'));

function showResult() {
  if (!game || resultSaved) return;
  sounds.stopMusic();
  sounds.resetMotion();
  resultSaved = true;
  void safelySave(store.result({id: sessionId, mode: game.mode, status: game.status, score: game.score, correct: game.correct, incorrect: game.incorrect, time: new Date().toISOString(), name: sessionName, settings: game.settings}));
  ui.showResult({success: game.status === 'won' || game.mode === 'practice', score: game.score, correct: game.correct, incorrect: game.incorrect, mode: game.mode});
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
  ui.showScreen('game'); ui.clearQuestion(); sounds.setGameplayActive(true); sounds.unlock(); last = performance.now();
}
function pause() {
  if (game?.status === 'playing') {game.pause(); ui.showPause();}
  sounds.setGameplayActive(false);
  sounds.suspend();
}
function home() {saveAbandoned(); game?.destroy(); game = null; renderer.clear(); sounds.stopMusic(); sounds.suspend(); sounds.resetMotion(); ui.showScreen('menu'); refreshLearning();}
function showSelectedQuestion() {
  const q = game?.selected?.question;
  if (q && game) ui.showQuestion(q.prompt, game.settings.input === 'choice' ? q.options : null, q.hint);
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
root.addEventListener('finish', () => {if (game?.mode === 'practice') {game.finish(); showResult();}});
root.addEventListener('leaderboard', () => {
  const settings = ui.getSettings();
  const label = `速度 ${settings.level}・${settings.pool === 'starter' ? '2 和 5' : '1～9 全部'}・${settings.input === 'choice' ? '選答案' : '輸入數字'}`;
  ui.showLeaderboard(store.leaders(settings).map(s => ({name: s.name || '小小高手', score: s.score, correct: s.correct, incorrect: s.incorrect, time: s.time})), label);
});
root.addEventListener('leaderboard-close', () => ui.hideOverlay());
root.addEventListener('sound', () => {sounds.enabled = !sounds.enabled; ui.setSound(sounds.enabled); store.data.sound = sounds.enabled; void safelySave(store.save()); if (!sounds.enabled) sounds.suspend(); else sounds.unlock();});
root.addEventListener('hint', () => game?.hint());
root.addEventListener('answer', event => {
  const now = performance.now(); if (now - lastAnswer < 300) return;
  const result = game?.answer((event as CustomEvent<number>).detail); if (!result) return;
  lastAnswer = now; void safelySave(store.record(result.record));
  if (result.correct) { renderer.burst(result.x, result.y); ui.clearQuestion(); ui.feedback('答對了！彩球送你一顆小星星 ✦', 'good'); sounds.play('pop'); }
  else { ui.feedback('差一點點，再想想看。你可以的！', 'try'); sounds.play('try'); }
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
      const selectedBefore = game.selectedId;
      game.advance(dt);
      if (game.selectedId !== selectedBefore && game.selected) showSelectedQuestion();
      sounds.updateMotion(game.physics.getBubbles(), dt, game.motionActive);
      ui.updateHud({remaining: game.remaining, score: game.score, correct: game.correct, danger: game.danger, mode: game.mode, ...game.spawnStatus});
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
