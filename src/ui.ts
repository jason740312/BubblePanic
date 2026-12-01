import './style.css';
import { BUBBLE_INFO, endlessConfig, type BubbleKind } from './endless';
import type { MistakeState, Settings } from './game';
import type { LeaderboardMode, SavedSession } from './storage';

type Mode = 'challenge' | 'practice' | 'endless';
export type LeaderboardRequest = {mode?: LeaderboardMode; currentOnly: boolean};
type Hud = { remaining: number; score: number; correct: number; danger: number; mode: Mode; level?: number; levelProgress?: number; spawnCount?: number; freezeRemaining?: number; canDropEarly?: boolean; spawnRemaining?: number; spawnProgress?: number; spawnState?: 'countdown' | 'thinking' | 'enough' | 'blocked' | 'frozen' };
type Result = { success: boolean; score: number; correct: number; incorrect: number; mode: string; level?: number };
type QuestionMeta = { kind: BubbleKind; stagesRemaining: number };

const icon = (name: 'sound' | 'mute' | 'pause' | 'home' | 'star' | 'leaf' | 'spark' | 'close') => {
  const paths: Record<string, string> = {
    sound: '<path d="m11 5-6 5H2v8h3l6 5V5Z"/><path d="M16 9a6 6 0 0 1 0 10m4-14a12 12 0 0 1 0 18"/>',
    mute: '<path d="m11 5-6 5H2v8h3l6 5V5Z"/><path d="m17 10 7 8m0-8-7 8"/>',
    pause: '<path d="M9 6v16M19 6v16"/>',
    home: '<path d="m3 13 11-9 11 9M7 11v13h14V11M12 24v-8h4v8"/>',
    star: '<path d="m14 2 3.8 7.6 8.4 1.2-6.1 6 1.4 8.4-7.5-4-7.5 4 1.4-8.4-6.1-6 8.4-1.2Z"/>',
    leaf: '<path d="M23 4C9 2 2 9 5 18c9 7 20 0 18-14ZM5 24 19 10"/>',
    spark: '<path d="m14 2 3 9 9 3-9 3-3 9-3-9-9-3 9-3ZM23 2v4m-2-2h4"/>',
    close: '<path d="m7 7 14 14M21 7 7 21"/>',
  };
  return `<svg viewBox="0 0 28 28" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`;
};

const mascot = (className = '') => `<svg class="mascot ${className}" viewBox="0 0 340 290" fill="none" aria-hidden="true">
  <ellipse cx="169" cy="265" rx="125" ry="13" fill="#E2D9F6"/>
  <path d="m44 67 4-12 4 12 12 4-12 4-4 12-4-12-12-4 12-4Z" fill="#E6B750"/>
  <path d="m288 111 3-9 3 9 9 3-9 3-3 9-3-9-9-3 9-3Z" fill="#B79AE0"/>
  <circle cx="268" cy="61" r="6" fill="#F5B5C0"/><circle cx="70" cy="150" r="5" fill="#B6DCC7"/>
  <circle cx="239" cy="214" r="49" fill="#C3B4ED" stroke="#8972B7" stroke-width="3"/>
  <ellipse cx="225" cy="196" rx="17" ry="9" transform="rotate(-24 225 196)" fill="#EDE5FF" fill-opacity=".7"/>
  <path d="M229 218v5m21-5v5m-17 10c3 3 8 3 11 0" stroke="#57466F" stroke-width="4" stroke-linecap="round"/>
  <circle cx="90" cy="220" r="45" fill="#FFCDBB" stroke="#CF997C" stroke-width="3"/>
  <ellipse cx="76" cy="204" rx="14" ry="8" transform="rotate(-25 76 204)" fill="#FFF0D9"/>
  <path d="M78 221v5m22-5v5m-17 9c3 3 8 3 11 0" stroke="#785341" stroke-width="4" stroke-linecap="round"/>
  <circle cx="167" cy="146" r="99" fill="#B6E6D0" stroke="#6EAD92" stroke-width="4"/>
  <ellipse cx="133" cy="96" rx="34" ry="17" transform="rotate(-27 133 96)" fill="#E9FFF2" fill-opacity=".85"/>
  <path d="M134 144v14m66-14v14" stroke="#416B5D" stroke-width="9" stroke-linecap="round"/>
  <ellipse cx="116" cy="172" rx="15" ry="9" fill="#EFADB0" fill-opacity=".8"/>
  <ellipse cx="218" cy="172" rx="15" ry="9" fill="#EFADB0" fill-opacity=".8"/>
  <path d="M151 175q16 20 32 0" stroke="#416B5D" stroke-width="5" stroke-linecap="round"/>
  <path d="m143 49 8-19 14 11 14-15 12 22" stroke="#D6AE48" stroke-width="4" stroke-linejoin="round" fill="#FFE6A0"/>
</svg>`;

export class UI {
  private numberValue = '';
  private hint = '';
  private questionOpen = false;
  private currentMode: Mode = 'challenge';
  private boardMode: LeaderboardMode = 'challenge';
  private unlockTimer?: ReturnType<typeof setTimeout>;
  private previousFocus: HTMLElement | null = null;

  constructor(public readonly root: HTMLElement) {
    root.innerHTML = `
      <div class="app-shell">
        <header class="topbar">
          <a class="brand" href="#" id="brand-home" aria-label="彩球小樂園，回到主畫面">
            <span class="brand-symbol"><span></span></span>
            <span><strong>彩球小樂園</strong><small>BUBBLE PANIC</small></span>
          </a>
          <span class="topbar-tag">小小腦袋，大大冒險</span>
          <div class="toolbar">
            <button class="icon-button" id="sound-button" aria-label="關閉音樂與音效" title="關閉音樂與音效">${icon('sound')}</button>
            <button class="icon-button" id="pause-button" aria-label="暫停遊戲" title="暫停遊戲" hidden>${icon('pause')}</button>
          </div>
        </header>

        <main id="menu-screen" class="menu-screen">
          <section class="menu-hero" aria-labelledby="menu-title">
            <div class="hero-badge">${icon('spark')}九九乘法小冒險</div>
            <h1 id="menu-title">一起把答案<br><span>變成小驚喜！</span></h1>
            <p class="hero-description">點一顆彩球，想一想答案。<br>答對了，就會開心地「啵！」</p>
            <div class="hero-art">${mascot()}<span class="floating-equation equation-one">2 × 5</span><span class="floating-equation equation-two">3 × 4</span></div>
          </section>
          <section class="menu-actions" aria-label="選擇玩法">
            <div class="menu-greeting"><span class="tiny-stars">✦</span> 今天也來玩一下吧！</div>
            <button class="play-button" id="start-challenge"><span class="button-icon">${icon('star')}</span><span><strong>開始玩</strong><small>60 秒的彩球挑戰</small></span><span class="button-spark">✦</span></button>
            <button class="endless-button" id="start-endless"><span class="button-icon endless-symbol" aria-hidden="true">∞</span><span><strong>無限挑戰</strong><small>從 Lv.1 出發，每答對 10 題升級</small></span></button>
            <button class="practice-button" id="start-practice"><span class="button-icon">${icon('leaf')}</span><span><strong>輕鬆練習</strong><small>慢慢想，不用趕時間</small></span></button>
            <button class="leaderboard-button" id="leaderboard-button">${icon('star')}高手榜<span>看看小小成就</span></button>
            <details class="settings" id="game-settings">
              <summary>玩法設定<span class="settings-chevron"></span></summary>
              <div class="settings-content">
                <fieldset><legend>60 秒挑戰的彩球速度</legend><div class="level-choices" role="group" aria-label="彩球速度">${[1, 2, 3, 4, 5].map((level) => `<label><input type="radio" name="level" value="${level}" ${level === 1 ? 'checked' : ''}><span>${level}</span></label>`).join('')}</div><p class="setting-note">1 慢慢來 · 5 小挑戰<br>無限挑戰固定從 Lv.1 開始</p></fieldset>
                <fieldset><legend>練習範圍</legend><div class="segmented"><label><input type="radio" name="pool" value="starter" checked><span>2 和 5</span></label><label><input type="radio" name="pool" value="all"><span>1～9 全部</span></label></div></fieldset>
                <fieldset><legend>怎麼回答</legend><div class="segmented"><label><input type="radio" name="input" value="choice" checked><span>選答案</span></label><label><input type="radio" name="input" value="number"><span>輸入數字</span></label></div></fieldset>
                <label class="nickname-label" for="player-name">我的小暱稱<input id="player-name" type="text" maxlength="12" autocomplete="off" value="小小高手" placeholder="小小高手" spellcheck="false"></label>
              </div>
            </details>
            <details class="learning" id="learning-history">
              <summary>學習足跡<span class="settings-chevron"></span></summary>
              <div class="learning-content">
                <p id="learning-summary">第一顆小星星，正等著你！</p>
                <p id="learning-suggestion" hidden></p>
              </div>
            </details>
            <p class="menu-footnote">答錯也沒關係，再試一次就好。</p>
          </section>
        </main>

        <main id="game-screen" class="game-screen" hidden>
          <section class="play-column" aria-label="彩球遊戲區">
            <div class="game-hud">
              <div class="time-hud"><span id="mode-label">彩球挑戰</span><div class="time-progress" aria-hidden="true"><i id="time-fill"></i></div><strong id="time-label">60<small>秒</small></strong><span class="level-progress-label" id="level-progress-label" hidden></span></div>
              <div class="score-hud">${icon('star')}<strong id="score-label">0</strong><span>分</span></div>
            </div>
            <div class="spawn-hud" id="spawn-hud"><span class="spawn-label"><i aria-hidden="true"></i><span id="spawn-title">下一顆彩球</span></span><div class="spawn-progress" id="spawn-progress" role="progressbar" aria-label="下一顆彩球出現進度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i id="spawn-fill"></i></div><strong id="spawn-label">準備好囉</strong><button type="button" id="early-drop-button" class="early-drop-button" aria-label="提前掉落" aria-description="倒數過半可提前掉落，普通彩球亮起後有 10 秒雙倍分數" hidden disabled>提前掉落 <span aria-hidden="true">×2</span></button></div>
            <div class="board-stage"><div id="game-canvas" aria-label="點選一顆彩球來回答題目"></div></div>
            <div class="board-footer"><span id="board-message">點一顆彩球，開始想一想</span><span class="solved-count">已答對 <strong id="correct-count">0</strong> 題</span></div>
          </section>
          <aside class="answer-panel" aria-label="答題區">
            <div class="answer-panel-heading"><span class="eyebrow" id="answer-heading">輪到你囉</span><span class="answer-flower" aria-hidden="true">✿</span></div>
            <div id="unlock-notice" class="unlock-notice" role="status" aria-live="polite" hidden></div>
            <div id="idle-question" class="idle-question">${mascot('idle-mascot')}<h2>點點彩球<br>一起來解答！</h2><p>先選一顆喜歡的彩球</p></div>
            <div id="active-question" class="active-question" hidden>
              <p class="question-caption">這個答案是多少呢？</p>
              <h2 id="question-prompt" class="question-prompt"></h2>
              <p id="question-type" class="question-type" hidden></p>
              <p id="mistake-notice" class="mistake-notice" role="status" aria-live="polite" hidden></p>
              <div class="answer-divider"><span>選一個答案</span></div>
              <div id="answer-options" class="answer-options"></div>
              <div id="number-answer" class="number-answer" hidden>
                <output id="answer-entry" aria-label="輸入的答案">?</output>
                <div class="number-keypad">${[1,2,3,4,5,6,7,8,9].map((n) => `<button data-digit="${n}" aria-label="${n}">${n}</button>`).join('')}<button id="number-clear" class="key-clear" aria-label="刪除一位數字">⌫</button><button data-digit="0">0</button><button id="number-submit" class="key-submit" aria-label="送出答案">好！</button></div>
              </div>
              <button id="hint-button" class="hint-button">${icon('spark')}給我小提示</button>
              <p id="hint-text" class="hint-text" hidden></p>
            </div>
            <p class="feedback-message" id="feedback-message" role="status" aria-live="polite">慢慢想，你可以的！</p>
          </aside>
        </main>
      </div>
      <div id="overlay" class="overlay" hidden>
        <section class="dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title">
          <div id="pause-content" hidden>
            <div class="dialog-illustration">${mascot()}</div>
            <h2 id="dialog-title">休息一下下</h2><p>彩球們會在這裡等你。</p>
            <button class="primary-action" id="resume-button">繼續玩</button>
            <button class="secondary-action finish-practice" id="finish-practice-button" hidden>完成練習</button>
            <button class="secondary-action" id="pause-home-button">回主畫面</button>
          </div>
          <div id="result-content" hidden>
            <div id="result-emblem" class="result-emblem">${icon('star')}</div>
            <h2 id="result-title">你做到了！</h2><p id="result-message">每一道答案，都是小小的進步。</p>
            <div class="result-stats"><div><strong id="result-score">0</strong><span>獲得分數</span></div><div><strong id="result-correct">0</strong><span>答對題數</span></div></div>
            <p id="result-attempts" class="result-attempts"></p>
            <button class="primary-action" id="retry-button">再玩一次</button>
            <button class="secondary-action" id="result-home-button">回主畫面</button>
          </div>
          <div id="leaderboard-content" hidden>
            <div class="leaderboard-emblem">${icon('star')}</div>
            <h2 id="leaderboard-title">高手榜</h2>
            <div class="leaderboard-tabs" role="group" aria-label="高手榜模式"><button id="leaderboard-challenge" aria-pressed="true">60 秒挑戰</button><button id="leaderboard-endless" aria-pressed="false">無限挑戰</button></div>
            <label class="leaderboard-filter">成績範圍
              <select id="leaderboard-filter"><option value="all">所有設定</option><option value="current">目前玩法</option></select>
            </label>
            <p id="leaderboard-label" hidden></p>
            <p id="leaderboard-note" class="leaderboard-local-note">這台裝置的小小成就 · 挑戰模式</p>
            <ol id="leaderboard-list" class="leaderboard-list"></ol>
            <div id="leaderboard-empty" class="leaderboard-empty">${mascot()}<p>第一顆成就星星，正等著你！<br>完成挑戰後，成績會留在這裡。</p></div>
            <button class="primary-action" id="leaderboard-close-button">回去玩吧</button>
          </div>
        </section>
      </div>`;

    this.get('start-challenge').addEventListener('click', () => this.emit('start', 'challenge'));
    this.get('start-endless').addEventListener('click', () => this.emit('start', 'endless'));
    this.get('start-practice').addEventListener('click', () => this.emit('start', 'practice'));
    this.get('pause-button').addEventListener('click', () => this.emit('pause'));
    this.get('resume-button').addEventListener('click', () => this.emit('resume'));
    this.get('finish-practice-button').addEventListener('click', () => this.emit('finish'));
    for (const id of ['pause-home-button', 'result-home-button']) this.get(id).addEventListener('click', () => this.emit('home'));
    this.get('brand-home').addEventListener('click', (event) => { event.preventDefault(); this.emit('home'); });
    this.get('retry-button').addEventListener('click', () => this.emit('retry'));
    this.get('sound-button').addEventListener('click', () => this.emit('sound'));
    const range = this.get('leaderboard-filter') as HTMLSelectElement;
    const openBoard = (mode?: LeaderboardMode) => {
      const request: LeaderboardRequest = {mode, currentOnly: range.value === 'current'};
      this.emit('leaderboard', request);
    };
    this.get('leaderboard-button').addEventListener('click', () => { range.value = 'all'; openBoard(); });
    this.get('leaderboard-challenge').addEventListener('click', () => openBoard('challenge'));
    this.get('leaderboard-endless').addEventListener('click', () => openBoard('endless'));
    range.addEventListener('change', () => openBoard(this.boardMode));
    this.get('leaderboard-close-button').addEventListener('click', () => { this.hideOverlay(); this.emit('leaderboard-close'); });
    this.get('early-drop-button').addEventListener('click', () => this.emit('early-drop'));
    this.get('hint-button').addEventListener('click', () => { this.setHintVisible(); this.emit('hint'); });
    this.root.querySelectorAll<HTMLElement>('[data-digit]').forEach((button) => button.addEventListener('click', () => this.appendDigit(button.dataset.digit ?? '')));
    this.get('number-clear').addEventListener('click', () => this.eraseDigit());
    this.get('number-submit').addEventListener('click', () => this.submitNumber());
    this.root.addEventListener('keydown', (event) => {
      if (!this.get('overlay').hidden && event.key === 'Tab') {
        const controls = Array.from(this.get('overlay').querySelectorAll<HTMLElement>('button, a[href], input, [tabindex]:not([tabindex="-1"])')).filter((element) => !element.hasAttribute('disabled') && element.getClientRects().length > 0);
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
        return;
      }
      if (!this.questionOpen || !this.get('overlay').hidden || this.get('number-answer').hidden) return;
      if (/^\d$/.test(event.key)) { event.preventDefault(); this.appendDigit(event.key); }
      else if (event.key === 'Backspace') { event.preventDefault(); this.eraseDigit(); }
      else if (event.key === 'Enter' && !(event.target instanceof HTMLButtonElement)) { event.preventDefault(); this.submitNumber(); }
    });
  }

  get(id: string): HTMLElement {
    const element = this.root.querySelector<HTMLElement>(`#${id}`);
    if (!element) throw new Error(`UI element not found: ${id}`);
    return element;
  }

  private emit(name: string, detail?: unknown) { this.root.dispatchEvent(new CustomEvent(name, { detail })); }

  showScreen(screen: 'menu' | 'game') {
    clearTimeout(this.unlockTimer); this.get('unlock-notice').hidden = true;
    this.get('menu-screen').hidden = screen !== 'menu';
    this.get('game-screen').hidden = screen !== 'game';
    this.get('pause-button').hidden = screen !== 'game';
    this.root.dataset.screen = screen;
    this.hideOverlay();
    if (screen === 'menu') this.clearQuestion();
  }

  showQuestion(prompt: string, options: number[] | null, hint: string, meta?: QuestionMeta) {
    // New questions start at their heading even after the previous hint was scrolled.
    this.root.querySelector<HTMLElement>('.answer-panel')!.scrollTop = 0;
    this.questionOpen = true;
    this.updateMistakeState('none');
    this.hint = hint;
    this.numberValue = '';
    this.get('idle-question').hidden = true;
    this.get('active-question').hidden = false;
    this.get('question-prompt').textContent = prompt.replace(/\s*=\s*\??$/, '');
    this.get('answer-heading').textContent = '一起想一想';
    const type = this.get('question-type');
    type.hidden = !meta || meta.kind === 'normal';
    if (meta && meta.kind !== 'normal') {
      const info = BUBBLE_INFO[meta.kind];
      type.dataset.role = info.role;
      type.textContent = `${info.symbol} ${info.label} · ${meta.kind === 'boss' ? `再答對 ${meta.stagesRemaining} 題就能消除！` : info.description}`;
    }
    this.get('answer-options').hidden = options === null;
    this.get('number-answer').hidden = options !== null;
    this.get('hint-text').hidden = true;
    this.get('hint-text').textContent = '';
    this.get('answer-entry').textContent = '?';
    this.root.querySelector('.answer-divider span')!.textContent = options ? '選一個答案' : '輸入你的答案';
    const optionContainer = this.get('answer-options');
    optionContainer.replaceChildren();
    options?.forEach((answer, index) => {
      const button = document.createElement('button');
      button.className = `answer-option option-${index}`;
      button.textContent = String(answer);
      button.setAttribute('aria-label', `答案 ${answer}`);
      button.addEventListener('click', () => this.emit('answer', answer));
      optionContainer.append(button);
    });
    this.feedback('慢慢想，你可以的！', 'good');
  }

  clearQuestion() {
    this.questionOpen = false;
    this.updateMistakeState('none');
    this.get('idle-question').hidden = false;
    this.get('active-question').hidden = true;
    this.get('answer-heading').textContent = '輪到你囉';
    this.get('hint-text').hidden = true;
    this.get('question-type').hidden = true;
    this.numberValue = '';
    this.feedback('每次練習，都會更熟練。', 'good');
  }

  updateHud({ remaining, score, correct, danger, mode, level = 1, levelProgress = 0, spawnCount = 1, freezeRemaining = 0, spawnRemaining = 0, spawnProgress = 0, spawnState = 'countdown', canDropEarly = false }: Hud) {
    this.currentMode = mode;
    const endless = mode === 'endless';
    this.get('game-screen').classList.toggle('is-endless', endless);
    this.get('mode-label').textContent = endless ? '無限挑戰' : mode === 'practice' ? '輕鬆練習' : '彩球挑戰';
    this.get('time-label').innerHTML = endless ? `Lv.${Math.max(1, Math.floor(level))}` : mode === 'practice' ? '∞' : `${Math.max(0, Math.ceil(remaining))}<small>秒</small>`;
    this.get('time-fill').style.width = `${endless ? Math.max(0, Math.min(10, levelProgress)) * 10 : mode === 'practice' ? 100 : Math.min(100, Math.max(0, remaining / 60 * 100))}%`;
    this.get('level-progress-label').hidden = !endless;
    this.get('level-progress-label').textContent = `再答對 ${10 - Math.max(0, Math.min(9, Math.floor(levelProgress)))} 題升級`;
    this.get('score-label').textContent = String(score);
    this.get('correct-count').textContent = String(correct);
    this.get('board-message').textContent = danger > 0 ? '快到頂囉！解答來幫彩球騰出空間' : mode === 'practice' ? '選好彩球後，時間會等你慢慢想' : '點一顆彩球，開始想一想';
    this.get('board-message').classList.toggle('danger-message', danger > 0);
    this.get('game-screen').classList.toggle('is-danger', danger > 0);
    const progress = Math.min(100, Math.max(0, spawnState === 'frozen' ? freezeRemaining / 6 * 100 : spawnProgress * 100));
    this.get('spawn-fill').style.width = `${progress}%`;
    this.get('spawn-progress').setAttribute('aria-valuenow', String(Math.round(progress)));
    this.get('spawn-title').textContent = spawnState === 'frozen' ? '❄ 新球休息中' : endless ? `下一批 ${spawnCount} 顆` : '下一顆彩球';
    this.get('spawn-progress').setAttribute('aria-label', spawnState === 'frozen' ? '冰凍剩餘時間' : endless ? '下一批彩球出現進度' : '下一顆彩球出現進度');
    const status = spawnState === 'frozen' ? `${Math.max(0, freezeRemaining).toFixed(1)} 秒` : spawnState === 'thinking' ? '等你想好答案' : spawnState === 'enough' ? '先解答場上的彩球' : spawnState === 'blocked' ? '等待空間' : `${Math.max(0, spawnRemaining).toFixed(1)} 秒`;
    this.get('spawn-label').textContent = status;
    this.get('spawn-progress').setAttribute('aria-valuetext', status);
    this.get('spawn-hud').dataset.state = spawnState;
    const earlyDrop = this.get('early-drop-button') as HTMLButtonElement;
    earlyDrop.hidden = !endless;
    earlyDrop.disabled = !canDropEarly;
  }

  showUnlock(level: number, kinds: BubbleKind[]) {
    const interval = endlessConfig(level).interval;
    const faster = level >= 10 && level % 10 === 0 && interval < endlessConfig(level - 1).interval;
    if (!kinds.length && level !== 10 && !faster) return;
    clearTimeout(this.unlockTimer);
    const notice = this.get('unlock-notice'); notice.replaceChildren();
    const title = document.createElement('strong');
    title.textContent = `Lv.${level} · ${kinds.length ? '新朋友登場！' : level === 10 ? '新挑戰開始！' : '節奏升級！'}`;
    notice.append(title);
    for (const kind of kinds) {
      const info = BUBBLE_INFO[kind], line = document.createElement('span');
      line.textContent = `${info.symbol} ${info.label}：${info.description}`; notice.append(line);
    }
    if (level === 10) {
      const rule = document.createElement('span');
      rule.textContent = '同一顆彩球答錯會膨脹；第3次會變成3顆。第2次有小提示！';
      notice.append(rule);
    }
    if (faster) {
      const pace = document.createElement('span');
      pace.textContent = interval === endlessConfig(level + 10).interval ? '進入最快節奏' : '節奏加快10%';
      notice.append(pace);
    }
    notice.hidden = false;
    this.unlockTimer = setTimeout(() => {notice.hidden = true;}, 9000);
  }

  updateMistakeState(state: MistakeState) {
    const notice = this.get('mistake-notice');
    if (notice.dataset.state === state) return;
    const messages: Record<MistakeState, string> = {
      none: '',
      warning: '再錯會變成3顆，看看小提示吧！',
      pending: '等空間變成3顆；答對就能解除分裂！',
      protected: '這顆小彩球不會再分裂，慢慢想。',
    };
    notice.dataset.state = state;
    notice.textContent = messages[state];
    notice.hidden = state === 'none';
  }

  feedback(message: string, kind: 'good' | 'try') {
    this.get('feedback-message').textContent = message;
    this.get('feedback-message').dataset.kind = kind;
  }

  setHintVisible() {
    this.get('hint-text').textContent = this.hint;
    this.get('hint-text').hidden = false;
  }

  showPause() {
    this.openOverlay();
    this.get('pause-content').hidden = false;
    this.get('result-content').hidden = true;
    this.get('leaderboard-content').hidden = true;
    this.root.querySelector('.dialog')!.classList.remove('leaderboard-dialog');
    this.get('finish-practice-button').hidden = this.currentMode === 'challenge';
    this.get('finish-practice-button').textContent = this.currentMode === 'endless' ? '完成挑戰' : '完成練習';
    this.root.querySelector('.dialog')!.setAttribute('aria-labelledby', 'dialog-title');
    this.get('resume-button').focus();
  }

  private openOverlay() {
    if (this.get('overlay').hidden) this.previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.get('overlay').hidden = false;
    (this.root.querySelector('.app-shell') as HTMLElement).inert = true;
  }

  hideOverlay() {
    const wasOpen = !this.get('overlay').hidden;
    this.get('overlay').hidden = true;
    (this.root.querySelector('.app-shell') as HTMLElement).inert = false;
    if (wasOpen) {
      if (this.previousFocus?.isConnected && !this.previousFocus.closest('[hidden]')) this.previousFocus.focus();
      else if (!this.get('game-screen').hidden) this.get('pause-button').focus();
      else this.get('start-challenge').focus();
      this.previousFocus = null;
    }
  }

  showResult({ success, score, correct, incorrect, mode, level = 1 }: Result) {
    this.openOverlay();
    this.get('pause-content').hidden = true;
    this.get('result-content').hidden = false;
    this.get('leaderboard-content').hidden = true;
    this.root.querySelector('.dialog')!.classList.remove('leaderboard-dialog');
    this.root.querySelector('.dialog')!.setAttribute('aria-labelledby', 'result-title');
    this.get('result-title').textContent = mode === 'endless' ? `到達 Lv.${level}！` : mode === 'practice' ? '今天又進步了！' : success ? '你做到了！' : '再試一次吧！';
    this.get('result-message').textContent = mode === 'endless' ? '每一道答案，都讓冒險走得更遠。' : success ? '每一道答案，都是小小的進步。' : '彩球擠滿了，下一次一定會更熟練。';
    this.get('result-score').textContent = String(score);
    this.get('result-correct').textContent = String(correct);
    this.get('result-attempts').textContent = incorrect > 0 ? `試了 ${correct + incorrect} 次，答對 ${correct} 題。每一次嘗試都很棒！` : `答對了 ${correct} 題，把這份勇氣帶到下一場！`;
    this.get('retry-button').focus();
  }

  getSettings(): { level: number; pool: 'starter' | 'all'; input: 'choice' | 'number' } {
    const checked = (name: string) => this.root.querySelector<HTMLInputElement>(`input[name="${name}"]:checked`)!.value;
    return { level: Number(checked('level')), pool: checked('pool') as 'starter' | 'all', input: checked('input') as 'choice' | 'number' };
  }

  updateLearning({ attempts, correct, sessions, focusQuestions }: { attempts: number; correct: number; sessions: number; focusQuestions: string[] }) {
    this.get('learning-summary').textContent = attempts > 0 ? `已玩 ${sessions} 回，嘗試 ${attempts} 次，答對 ${correct} 題。` : '第一顆小星星，正等著你！';
    const suggestions = focusQuestions.slice(0, 3);
    this.get('learning-suggestion').hidden = suggestions.length === 0;
    this.get('learning-suggestion').textContent = suggestions.length ? `下次可以練習：${suggestions.join('、')}` : '';
  }

  getPlayerName() { return this.get('player-name') instanceof HTMLInputElement ? ((this.get('player-name') as HTMLInputElement).value.trim().slice(0, 12) || '小小高手') : '小小高手'; }

  setPlayerName(name: string) { (this.get('player-name') as HTMLInputElement).value = name.trim().slice(0, 12) || '小小高手'; }

  showLeaderboard(entries: SavedSession[], mode: LeaderboardMode, settings: Settings | null) {
    const wasOpen = !this.get('overlay').hidden && !this.get('leaderboard-content').hidden;
    this.boardMode = mode;
    this.openOverlay();
    this.get('pause-content').hidden = true;
    this.get('result-content').hidden = true;
    this.get('leaderboard-content').hidden = false;
    this.root.querySelector('.dialog')!.classList.add('leaderboard-dialog');
    this.root.querySelector('.dialog')!.setAttribute('aria-labelledby', 'leaderboard-title');
    const label = this.get('leaderboard-label');
    label.hidden = !settings;
    label.textContent = settings ? this.leaderboardSettings(settings, mode) : '';
    this.get('leaderboard-challenge').setAttribute('aria-pressed', String(mode === 'challenge'));
    this.get('leaderboard-endless').setAttribute('aria-pressed', String(mode === 'endless'));
    this.get('leaderboard-note').textContent = mode === 'endless' ? '這台裝置的小小成就 · 等級 → 答對題數 → 分數' : '這台裝置的小小成就 · 60 秒挑戰';
    const empty = this.get('leaderboard-empty');
    empty.hidden = entries.length > 0;
    empty.querySelector('p')!.textContent = settings
      ? '目前玩法還沒有成績。切換「所有設定」可看其他玩法的紀錄。'
      : '還沒有成績。完成挑戰後，成績會留在這裡。';
    this.get('leaderboard-list').hidden = entries.length === 0;
    this.get('leaderboard-list').replaceChildren();
    this.get('leaderboard-list').scrollTop = 0;
    entries.forEach((entry, index) => {
      const row = document.createElement('li');
      const rank = document.createElement('span');
      rank.className = 'leaderboard-rank'; rank.textContent = String(index + 1);
      const identity = document.createElement('span'); identity.className = 'leaderboard-identity';
      const name = document.createElement('strong'); name.textContent = entry.name || '小小高手';
      const detail = document.createElement('small');
      const date = new Date(entry.time);
      const dateText = Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString('zh-TW', { month: 'numeric', day: 'numeric' });
      detail.textContent = `${mode === 'endless' ? `Lv.${entry.level ?? 1} · ` : ''}答對 ${entry.correct} 題${dateText ? ` · ${dateText}` : ''}`;
      identity.append(name, detail);
      if (!settings) {
        const rules = document.createElement('small');
        rules.textContent = entry.settings ? this.leaderboardSettings(entry.settings, mode) : '舊紀錄 · 未記錄玩法設定';
        identity.append(rules);
      }
      const score = document.createElement('strong'); score.className = 'leaderboard-score'; score.textContent = `${entry.score} 分`;
      row.append(rank, identity, score); this.get('leaderboard-list').append(row);
    });
    if (!wasOpen) this.get('leaderboard-close-button').focus();
  }

  private leaderboardSettings(settings: Settings, mode: LeaderboardMode) {
    const pool = settings.pool === 'starter' ? '2 和 5' : '1～9 全部';
    const input = settings.input === 'choice' ? '選答案' : '輸入數字';
    return `${mode === 'challenge' ? `速度 ${settings.level} · ` : ''}${pool} · ${input}`;
  }

  setSound(enabled: boolean) {
    const button = this.get('sound-button');
    button.innerHTML = icon(enabled ? 'sound' : 'mute');
    button.setAttribute('aria-label', enabled ? '關閉音樂與音效' : '開啟音樂與音效');
    button.setAttribute('title', enabled ? '關閉音樂與音效' : '開啟音樂與音效');
    button.setAttribute('aria-pressed', String(enabled));
  }

  private appendDigit(digit: string) {
    if (this.numberValue.length < 2) this.numberValue = this.numberValue === '0' ? digit : this.numberValue + digit;
    this.get('answer-entry').textContent = this.numberValue || '?';
  }

  private eraseDigit() { this.numberValue = this.numberValue.slice(0, -1); this.get('answer-entry').textContent = this.numberValue || '?'; }

  private submitNumber() {
    if (!this.numberValue) return;
    const value = Number(this.numberValue);
    this.numberValue = '';
    this.get('answer-entry').textContent = '?';
    this.emit('answer', value);
  }
}
