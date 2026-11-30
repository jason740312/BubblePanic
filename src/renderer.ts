import { Application, Container, Graphics, Rectangle, Sprite, Text, Texture } from 'pixi.js';
import { GameSession, WORLD, type MistakeState } from './game';
import type { BubbleKind } from './endless';
import { createSpecialBubbleCanvas, SPECIAL_BUBBLE_ART, type SpecialBubbleKind } from './bubble-art';

const PALETTE = [
  ['#d8c8ff', '#b29adc', '#77628e'], ['#ffdbc7', '#f1bda5', '#b77a66'],
  ['#c9ecdb', '#9ed1b8', '#588875'], ['#cce5ff', '#a3caed', '#6189ad'],
  ['#ffe8a9', '#eccd7f', '#aa8b41'],
];
type BallView = {
  container: Container; sprite: Sprite; text: Text; ring: Graphics; badge: Text; warning: Graphics; sparkle: Graphics;
  kind: BubbleKind | null; radius: number; selected: boolean; mistake: MistakeState; bonus: boolean;
};
type Particle = { graphic: Graphics; x: number; y: number; vx: number; vy: number; life: number; maxLife: number };

export class GameRenderer {
  private app = new Application();
  private views = new Map<number, BallView>();
  private textures: Texture[] = [];
  private specialTextures = new Map<SpecialBubbleKind, Texture>();
  private balls = new Container();
  private effects = new Container();
  private dangerLine = new Graphics();
  private dangerText = new Text({text: '留一點空間給彩球', style: {fontFamily: 'sans-serif', fontSize: 21, fill: '#aa9db8', fontWeight: '500'}});
  private particles: Particle[] = [];
  private readonly reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  async init(host: HTMLElement, onPick: (x: number, y: number) => void) {
    await this.app.init({width: WORLD.width, height: WORLD.height, backgroundAlpha: 0, antialias: true, resolution: Math.min(window.devicePixelRatio || 1, 1.5), autoDensity: true, preference: 'webgl'});
    const canvas = this.app.canvas;
    canvas.style.width = '100%'; canvas.style.height = '100%'; canvas.style.display = 'block';
    canvas.setAttribute('aria-label', '彩球遊戲場，點選彩球回答乘法題');
    host.append(canvas);
    for (const colors of PALETTE) this.textures.push(this.makeTexture(colors));
    for (const kind of Object.keys(SPECIAL_BUBBLE_ART) as SpecialBubbleKind[]) {
      this.specialTextures.set(kind, Texture.from(createSpecialBubbleCanvas(kind)));
    }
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
      const art = kind === 'normal' ? undefined : SPECIAL_BUBBLE_ART[kind];
      active.add(b.id);
      let view = this.views.get(b.id);
      if (!view) {
        const container = new Container();
        const sprite = new Sprite(); sprite.anchor.set(.5);
        const text = new Text({text: data.question.prompt, style: {fontFamily: 'Arial, sans-serif', fontSize: 36, fontWeight: '700', fill: '#40374f', align: 'center'}}); text.anchor.set(.5);
        const ring = new Graphics();
        const warning = new Graphics();
        const sparkle = new Graphics();
        const badge = new Text({text: '', style: {fontFamily: 'sans-serif', fontSize: 20, fontWeight: '700', fill: '#734929'}}); badge.anchor.set(.5);
        container.addChild(sprite, warning, sparkle, text, badge, ring); this.balls.addChild(container);
        view = {container, sprite, text, ring, badge, warning, sparkle, kind: null, radius: 0, selected: false, mistake: 'none', bonus: false}; this.views.set(b.id, view);
      }
      view.container.position.set(b.x, b.y);
      const appearanceChanged = view.kind !== kind || view.radius !== b.radius;
      if (appearanceChanged) {
        view.sprite.texture = kind === 'normal' ? this.textures[data.color] : this.specialTextures.get(kind)!;
        // Texture has a small transparent margin: the painted edge matches body radius.
        view.sprite.width = view.sprite.height = b.radius * 2 * 260 / 248;
        view.text.style.fontSize = Math.max(32, Math.min(48, b.radius * .6));
        view.text.y = b.radius * (kind === 'normal' ? -.13 : .07);
        view.badge.style.fontSize = Math.max(20, Math.min(28, b.radius * .34));
      }
      // A boss keeps its ball ID while moving on to a new question.
      if (view.text.text !== data.question.prompt) view.text.text = data.question.prompt;
      const selected = game.selectedId === b.id;
      const mistake = game.mistakeState(data);
      if (appearanceChanged || view.selected !== selected || view.mistake !== mistake) {
        view.warning.clear();
        if (mistake === 'warning' || mistake === 'pending') {
          const color = mistake === 'pending' ? '#b05264' : '#b47b1d';
          // A steady inset frame and triangle keep the equation/icon/name unobscured.
          view.warning.circle(0, 0, b.radius - (selected ? 10 : 3)).stroke({color, width: 4});
          const x = b.radius * .58, y = -b.radius * .58, unit = b.radius / 60;
          view.warning.poly([x, y - 10 * unit, x + 10 * unit, y + 8 * unit, x - 10 * unit, y + 8 * unit])
            .fill('#fff6d5').stroke({color, width: 2.5 * unit, join: 'round'});
          view.warning.moveTo(x, y - 3.5 * unit).lineTo(x, y + 1 * unit).stroke({color, width: 2.5 * unit, cap: 'round'});
          view.warning.circle(x, y + 4.5 * unit, 1.4 * unit).fill(color);
        }
      }
      if (appearanceChanged || view.selected !== selected) {
        view.ring.clear();
        if (selected) {
          // Both strokes stay inside the collision circle, including the white keyline.
          view.ring.circle(0, 0, b.radius - 4.5).stroke({color: '#fffdf8', width: 8});
          view.ring.circle(0, 0, b.radius - 4.5).stroke({color: '#6946a4', width: 5});
        }
      }
      const countdown = kind === 'grow' ? Math.max(1, Math.ceil(data.growAt - game.elapsed))
        : kind === 'split' ? Math.max(0, Math.ceil(data.splitAt - game.elapsed)) : undefined;
      const bonusSeconds = game.bonusSeconds(data);
      const bonus = bonusSeconds > 0;
      if (appearanceChanged || view.bonus !== bonus) {
        view.sparkle.clear();
        if (bonus) {
          const r = b.radius;
          view.sparkle.roundRect(-r * .52, -r * .74, r * 1.04, r * .34, 8)
            .fill('#fff4bb').stroke({color: '#ad7927', width: 1.75});
          const x = -r * .68, y = -r * .39;
          view.sparkle.poly([x, y - 8, x + 3, y - 3, x + 8, y, x + 3, y + 3,
            x, y + 8, x - 3, y + 3, x - 8, y, x - 3, y - 3]).fill('#ffdb72');
        }
      }
      if (bonus) view.sparkle.alpha = this.reducedMotion.matches ? 1 : .86 + .14 * Math.cos(game.elapsed * Math.PI * 2 / 1.8);
      if (appearanceChanged || view.bonus !== bonus) {
        view.badge.y = b.radius * (bonus ? -.57 : .67);
        view.badge.style.fill = bonus ? '#654211' : art?.ink ?? '#40374f';
      }
      const badge = !art ? bonus ? `×2 · ${Math.ceil(bonusSeconds)}` : '' : kind === 'boss' ? `${art.name}${data.stagesRemaining}`
        : countdown !== undefined ? mistake === 'pending' ? '待分裂' : `${art.name}${countdown}` : art.name;
      // Only changing countdown digits regenerate text; icons/patterns are shared textures.
      if (view.badge.text !== badge) view.badge.text = badge;
      view.kind = kind; view.radius = b.radius; view.selected = selected; view.mistake = mistake; view.bonus = bonus;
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
