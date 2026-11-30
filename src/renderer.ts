import { Application, Container, Graphics, Rectangle, Sprite, Text, Texture } from 'pixi.js';
import { GameSession, WORLD } from './game';
import { BUBBLE_INFO, type BubbleKind } from './endless';

const PALETTE = [
  ['#d8c8ff', '#b29adc', '#77628e'], ['#ffdbc7', '#f1bda5', '#b77a66'],
  ['#c9ecdb', '#9ed1b8', '#588875'], ['#cce5ff', '#a3caed', '#6189ad'],
  ['#ffe8a9', '#eccd7f', '#aa8b41'],
];
type BallView = { container: Container; sprite: Sprite; text: Text; ring: Graphics; badge: Text };
type Particle = { graphic: Graphics; x: number; y: number; vx: number; vy: number; life: number; maxLife: number };
const KIND_COLOR: Partial<Record<BubbleKind, number>> = {freeze: 3, shrink: 2, bomb: 1, gold: 4, grow: 4, fast: 1, split: 0, boss: 0};

export class GameRenderer {
  private app = new Application();
  private views = new Map<number, BallView>();
  private textures: Texture[] = [];
  private balls = new Container();
  private effects = new Container();
  private dangerLine = new Graphics();
  private dangerText = new Text({text: '留一點空間給彩球', style: {fontFamily: 'sans-serif', fontSize: 21, fill: '#aa9db8', fontWeight: '500'}});
  private particles: Particle[] = [];
  async init(host: HTMLElement, onPick: (x: number, y: number) => void) {
    await this.app.init({width: WORLD.width, height: WORLD.height, backgroundAlpha: 0, antialias: true, resolution: Math.min(window.devicePixelRatio || 1, 1.5), autoDensity: true, preference: 'webgl'});
    const canvas = this.app.canvas;
    canvas.style.width = '100%'; canvas.style.height = '100%'; canvas.style.display = 'block';
    canvas.setAttribute('aria-label', '彩球遊戲場，點選彩球回答乘法題');
    host.append(canvas);
    for (const colors of PALETTE) this.textures.push(this.makeTexture(colors));
    const background = new Graphics().roundRect(0, WORLD.height - 17, WORLD.width, 28, 12).fill({color: '#e7e2f1', alpha: .6});
    this.dangerText.anchor.set(.5); this.dangerText.position.set(WORLD.width / 2, 40);
    this.app.stage.addChild(background, this.dangerLine, this.dangerText, this.balls, this.effects);
    this.app.stage.eventMode = 'static'; this.app.stage.hitArea = new Rectangle(0, 0, WORLD.width, WORLD.height);
    this.app.stage.on('pointertap', e => onPick(e.global.x, e.global.y));
    this.app.stop();
  }
  private makeTexture(colors: string[]): Texture {
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 260;
    const ctx = canvas.getContext('2d')!;
    const center = 130, radius = 124;
    const gradient = ctx.createRadialGradient(90, 75, 0, center, center, radius);
    gradient.addColorStop(0, '#fffdfb'); gradient.addColorStop(.4, colors[0]); gradient.addColorStop(1, colors[1]);
    ctx.beginPath(); ctx.arc(center, center, radius - 2, 0, Math.PI * 2); ctx.fillStyle = gradient; ctx.fill();
    ctx.lineWidth = 4; ctx.strokeStyle = colors[2]; ctx.stroke();
    ctx.beginPath(); ctx.ellipse(86, 64, 30, 13, -.6, 0, Math.PI * 2); ctx.fillStyle = '#ffffff8c'; ctx.fill();
    ctx.strokeStyle = colors[2]; ctx.lineWidth = 6; ctx.lineCap = 'round';
    for (const x of [106, 154]) { ctx.beginPath(); ctx.moveTo(x, 174); ctx.lineTo(x, 179); ctx.stroke(); }
    ctx.beginPath(); ctx.arc(130, 182, 10, .2, Math.PI - .2); ctx.stroke();
    ctx.fillStyle = '#e994ac66'; for (const x of [90, 170]) {ctx.beginPath(); ctx.ellipse(x, 188, 10, 6, 0, 0, Math.PI * 2); ctx.fill();}
    return Texture.from(canvas);
  }
  render(game: GameSession | null, dt: number) {
    const active = new Set<number>();
    if (game) for (const b of game.physics.getBubbles()) {
      const data = game.bubbles.get(b.id); if (!data) continue;
      const kind: BubbleKind = data.kind === 'normal' && data.special ? 'grow' : data.kind;
      const info = BUBBLE_INFO[kind];
      active.add(b.id);
      let view = this.views.get(b.id);
      if (!view) {
        const container = new Container();
        const sprite = new Sprite(this.textures[KIND_COLOR[kind] ?? data.color]); sprite.anchor.set(.5);
        const text = new Text({text: data.question.prompt, style: {fontFamily: 'Arial, sans-serif', fontSize: 36, fontWeight: '700', fill: '#40374f', align: 'center'}}); text.anchor.set(.5);
        const ring = new Graphics();
        const badge = new Text({text: '', style: {fontFamily: 'sans-serif', fontSize: 20, fontWeight: '700', fill: '#734929'}}); badge.anchor.set(.5);
        container.addChild(sprite, text, ring, badge); this.balls.addChild(container);
        view = {container, sprite, text, ring, badge}; this.views.set(b.id, view);
      }
      view.container.position.set(b.x, b.y);
      // Texture has a small transparent margin: the painted edge matches body radius.
      view.sprite.width = view.sprite.height = b.radius * 2 * 260 / 248;
      // A boss keeps its ball ID while moving on to a new question.
      view.text.text = data.question.prompt;
      view.text.style.fontSize = Math.max(32, Math.min(48, b.radius * .6)); view.text.y = -b.radius * .13;
      view.ring.clear();
      if (kind !== 'normal') {
        const color = info.role === 'benefit' ? '#458b7d' : '#b37d47';
        view.ring.circle(0, 0, b.radius - 7).stroke({color, width: 3, alpha: .85});
        if (info.role === 'benefit') view.ring.circle(0, 0, b.radius - 11).stroke({color, width: 1.5, alpha: .65});
        // Hazards have four small pips as well as an icon: colour alone is never the cue.
        else for (const angle of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) {
          view.ring.circle(Math.cos(angle) * (b.radius - 7), Math.sin(angle) * (b.radius - 7), 3.5).fill(color);
        }
      }
      if (game.selectedId === b.id) view.ring.circle(0, 0, b.radius - 3).stroke({color: '#6946a4', width: 5});
      const countdown = kind === 'grow' ? Math.max(1, Math.ceil(data.growAt - game.elapsed))
        : kind === 'split' ? Math.max(0, Math.ceil(data.splitAt - game.elapsed)) : undefined;
      view.badge.text = kind === 'normal' ? '' : kind === 'boss' ? `${info.symbol} ${data.stagesRemaining}`
        : countdown !== undefined ? `${info.symbol} ${countdown}` : info.symbol;
      view.badge.style.fontSize = Math.max(20, Math.min(28, b.radius * .34));
      view.badge.style.fill = info.role === 'benefit' ? '#316e62' : '#855b34';
      view.badge.y = -b.radius * .63;
    }
    for (const [id, view] of this.views) if (!active.has(id)) {view.container.destroy({children: true}); this.views.delete(id);}
    this.dangerLine.clear();
    const danger = game?.danger ?? 0;
    for (let x = 18; x < WORLD.width - 12; x += 30) this.dangerLine.moveTo(x, WORLD.dangerY).lineTo(x + 15, WORLD.dangerY).stroke({color: danger > 0 ? '#ce7d78' : '#dfd6ea', width: 3});
    this.dangerText.text = danger > 0 ? `快到頂囉 · ${Math.max(1, Math.ceil(3 - danger))}` : '留一點空間給彩球';
    for (const p of this.particles) {p.life -= dt; p.vy += dt * 220; p.x += p.vx * dt; p.y += p.vy * dt; p.graphic.position.set(p.x, p.y); p.graphic.alpha = Math.max(0, p.life / p.maxLife);}
    this.particles = this.particles.filter(p => { if (p.life <= 0) {p.graphic.destroy(); return false;} return true; });
    this.app.render();
  }
  burst(x: number, y: number) {
    for (let i = 0; i < 12; i++) {
      const angle = i / 12 * Math.PI * 2;
      const graphic = new Graphics().circle(0, 0, 4 + i % 3).fill(PALETTE[i % 5][1]);
      this.effects.addChild(graphic);
      this.particles.push({graphic, x, y, vx: Math.cos(angle) * 130, vy: Math.sin(angle) * 130 - 60, life: .65, maxLife: .65});
    }
  }
  clear() { for (const v of this.views.values()) v.container.destroy({children: true}); this.views.clear(); for (const p of this.particles) p.graphic.destroy(); this.particles = []; }
}
