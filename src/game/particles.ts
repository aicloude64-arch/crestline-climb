import { mixColorHex, PbrLightState, rgbaFromHex } from './pbrMaterials';
import { StuntCallout } from './types';

export type ParticleKind = 'spark' | 'smoke' | 'dust' | 'flame' | 'ember';

interface Particle {
  active: boolean;
  kind: ParticleKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  color: string;
  gravityScale: number;
  fadeOut: boolean;
  rot: number;
  rotVel: number;
  seed: number;
  heat: number; // 0..1 internal ember/fire scatter glow for smoke
}

const POOL_SIZE = 180;
const SPRITE_SIZE = 64;

export class ParticleSystem {
  private pool: Particle[] = [];
  private cursor = 0;
  public callouts: StuntCallout[] = [];
  private nextCalloutId = 1;
  private puffCache = new Map<string, HTMLCanvasElement>();
  private flameCache = new Map<string, HTMLCanvasElement>();

  constructor() {
    for (let i = 0; i < POOL_SIZE; i++) {
      this.pool.push({
        active: false,
        kind: 'spark',
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        size: 0.1,
        life: 0,
        maxLife: 1,
        color: '#ffffff',
        gravityScale: 1,
        fadeOut: true,
        rot: 0,
        rotVel: 0,
        seed: 0,
        heat: 0,
      });
    }
  }

  public clear(): void {
    for (const p of this.pool) p.active = false;
    this.callouts = [];
  }

  private alloc(): Particle {
    const p = this.pool[this.cursor];
    this.cursor = (this.cursor + 1) % POOL_SIZE;
    return p;
  }

  public spawn(
    x: number,
    y: number,
    vx: number,
    vy: number,
    size: number,
    maxLife: number,
    color: string,
    gravityScale = 1,
    kind: ParticleKind = 'spark'
  ): void {
    const p = this.alloc();
    p.active = true;
    p.kind = kind;
    p.x = x;
    p.y = y;
    p.vx = vx;
    p.vy = vy;
    p.size = size;
    p.life = maxLife;
    p.maxLife = maxLife;
    p.color = color;
    p.gravityScale = gravityScale;
    p.fadeOut = true;
    p.rot = Math.random() * Math.PI * 2;
    p.rotVel = (Math.random() - 0.5) * 2.2;
    p.seed = Math.random() * 100;
    p.heat = 0;
  }

  /** Volumetric billowing smoke puff with directional sun scattering and optional fire core heat */
  public spawnVolumetricSmoke(
    x: number,
    y: number,
    vx: number,
    vy: number,
    size: number,
    maxLife: number,
    color = '#94A3B8',
    heat = 0,
    gravityScale = -0.14
  ): void {
    const p = this.alloc();
    p.active = true;
    p.kind = 'smoke';
    p.x = x;
    p.y = y;
    p.vx = vx;
    p.vy = vy;
    p.size = size;
    p.life = maxLife;
    p.maxLife = maxLife;
    p.color = color;
    p.gravityScale = gravityScale;
    p.fadeOut = true;
    p.rot = Math.random() * Math.PI * 2;
    p.rotVel = (Math.random() - 0.5) * 1.4;
    p.seed = Math.random() * 100;
    p.heat = Math.max(0, Math.min(1, heat));
  }

  /** Thick swirling ground dust/mud/snow rooster-tail cloud */
  public spawnDustPlume(
    x: number,
    y: number,
    vx: number,
    vy: number,
    size: number,
    maxLife: number,
    color: string,
    gravityScale = 0.22
  ): void {
    const p = this.alloc();
    p.active = true;
    p.kind = 'dust';
    p.x = x;
    p.y = y;
    p.vx = vx;
    p.vy = vy;
    p.size = size;
    p.life = maxLife;
    p.maxLife = maxLife;
    p.color = color;
    p.gravityScale = gravityScale;
    p.fadeOut = true;
    p.rot = Math.random() * Math.PI * 2;
    p.rotVel = (Math.random() - 0.5) * 3.1;
    p.seed = Math.random() * 100;
    p.heat = 0;
  }

  /** Volumetric additive flame / nitro plasma puff */
  public spawnFlame(
    x: number,
    y: number,
    vx: number,
    vy: number,
    size: number,
    maxLife: number,
    color = '#F97316'
  ): void {
    const p = this.alloc();
    p.active = true;
    p.kind = 'flame';
    p.x = x;
    p.y = y;
    p.vx = vx;
    p.vy = vy;
    p.size = size;
    p.life = maxLife;
    p.maxLife = maxLife;
    p.color = color;
    p.gravityScale = -0.18;
    p.fadeOut = true;
    p.rot = Math.random() * Math.PI * 2;
    p.rotVel = (Math.random() - 0.5) * 4;
    p.seed = Math.random() * 100;
    p.heat = 1;
  }

  /** Velocity-streaked hot ember spark */
  public spawnEmber(
    x: number,
    y: number,
    vx: number,
    vy: number,
    size: number,
    maxLife: number,
    color = '#FDE047',
    gravityScale = 0.45
  ): void {
    const p = this.alloc();
    p.active = true;
    p.kind = 'ember';
    p.x = x;
    p.y = y;
    p.vx = vx;
    p.vy = vy;
    p.size = size;
    p.life = maxLife;
    p.maxLife = maxLife;
    p.color = color;
    p.gravityScale = gravityScale;
    p.fadeOut = true;
    p.rot = 0;
    p.rotVel = 0;
    p.seed = Math.random() * 100;
    p.heat = 1;
  }

  public emitBurst(
    x: number,
    y: number,
    count: number,
    color: string,
    speedMin: number,
    speedMax: number,
    sizeMin: number,
    sizeMax: number,
    gravityScale = 0.7
  ): void {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = speedMin + Math.random() * (speedMax - speedMin);
      const sz = sizeMin + Math.random() * (sizeMax - sizeMin);
      this.spawn(
        x,
        y,
        Math.cos(ang) * spd,
        Math.sin(ang) * spd + 1.2,
        sz,
        0.35 + Math.random() * 0.35,
        color,
        gravityScale
      );
    }
  }

  public emitCrashPlume(x: number, y: number, soilColor: string): void {
    // Volumetric fiery explosion core + billowing heated smoke column + streaking embers
    for (let i = 0; i < 10; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 1.2 + Math.random() * 4.2;
      this.spawnFlame(
        x + (Math.random() - 0.5) * 0.4,
        y + 0.2,
        Math.cos(ang) * spd,
        Math.abs(Math.sin(ang)) * spd + 1.6,
        0.24 + Math.random() * 0.22,
        0.32 + Math.random() * 0.24,
        i % 3 === 0 ? '#FEF08A' : '#F97316'
      );
    }
    for (let i = 0; i < 14; i++) {
      this.spawnVolumetricSmoke(
        x + (Math.random() - 0.5) * 0.65,
        y + 0.25 + Math.random() * 0.25,
        (Math.random() - 0.5) * 2.8,
        1.8 + Math.random() * 3.2,
        0.28 + Math.random() * 0.26,
        1.15 + Math.random() * 0.9,
        i % 2 === 0 ? '#334155' : '#475569',
        i < 7 ? 0.85 : 0.25,
        -0.16
      );
    }
    for (let i = 0; i < 12; i++) {
      this.spawnDustPlume(
        x + (Math.random() - 0.5) * 0.5,
        y + 0.08,
        (Math.random() - 0.5) * 5.2,
        1.4 + Math.random() * 3.4,
        0.18 + Math.random() * 0.2,
        0.75 + Math.random() * 0.45,
        soilColor,
        0.38
      );
    }
    for (let i = 0; i < 16; i++) {
      const ang = Math.random() * Math.PI * 1.15 - 0.08;
      const spd = 4.2 + Math.random() * 7.5;
      this.spawnEmber(
        x,
        y + 0.15,
        Math.cos(ang) * spd * (Math.random() < 0.5 ? 1 : -1),
        Math.abs(Math.sin(ang)) * spd + 1.8,
        0.06 + Math.random() * 0.05,
        0.45 + Math.random() * 0.45,
        i % 2 === 0 ? '#FEF08A' : '#FB923C',
        0.65
      );
    }
  }

  public addCallout(text: string, x: number, y: number, color = '#FACC15', subtext?: string): void {
    this.callouts.push({
      id: this.nextCalloutId++,
      text,
      subtext,
      x,
      y,
      vy: 1.85,
      life: 1.35,
      maxLife: 1.35,
      color,
    });
    if (this.callouts.length > 8) {
      this.callouts.shift();
    }
  }

  public update(dt: number, gravity: number): void {
    for (const p of this.pool) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      if (p.kind === 'smoke' || p.kind === 'dust') {
        // Turbulent curl swirl + air drag so clouds billow realistically
        const drag = p.kind === 'smoke' ? 0.28 : 0.18;
        p.vx *= Math.pow(drag, dt);
        p.vy -= gravity * p.gravityScale * dt;
        p.vx += Math.sin(p.seed + (p.maxLife - p.life) * 3.8) * (p.kind === 'smoke' ? 0.65 : 0.35) * dt;
        p.rot += p.rotVel * dt;
      } else if (p.kind === 'flame') {
        p.vx *= Math.pow(0.18, dt);
        p.vy -= gravity * p.gravityScale * dt;
        p.rot += p.rotVel * dt;
      } else {
        p.vy -= gravity * p.gravityScale * dt;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }

    for (let i = this.callouts.length - 1; i >= 0; i--) {
      const c = this.callouts[i];
      c.life -= dt;
      c.y += c.vy * dt;
      c.vy *= Math.pow(0.25, dt);
      if (c.life <= 0) {
        this.callouts.splice(i, 1);
      }
    }
  }

  private getPuffSprite(color: string): HTMLCanvasElement | null {
    if (typeof document === 'undefined') return null;
    const key = color.startsWith('rgba') ? '#CBD5E1' : color;
    const cached = this.puffCache.get(key);
    if (cached) return cached;
    if (this.puffCache.size > 28) {
      const oldest = this.puffCache.keys().next().value;
      if (oldest) this.puffCache.delete(oldest);
    }
    const c = document.createElement('canvas');
    c.width = SPRITE_SIZE;
    c.height = SPRITE_SIZE;
    const g = c.getContext('2d');
    if (!g) return null;
    const half = SPRITE_SIZE / 2;
    const grad = g.createRadialGradient(half * 1.18, half * 0.78, half * 0.08, half, half, half);
    grad.addColorStop(0, rgbaFromHex(mixColorHex(key, '#FFFBEB', 0.36), 0.96));
    grad.addColorStop(0.48, rgbaFromHex(key, 0.72));
    grad.addColorStop(0.82, rgbaFromHex(mixColorHex(key, '#0F172A', 0.38), 0.32));
    grad.addColorStop(1, rgbaFromHex(key, 0));
    g.fillStyle = grad;
    g.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
    this.puffCache.set(key, c);
    return c;
  }

  private getFlameSprite(color: string): HTMLCanvasElement | null {
    if (typeof document === 'undefined') return null;
    const cached = this.flameCache.get(color);
    if (cached) return cached;
    if (this.flameCache.size > 16) {
      const oldest = this.flameCache.keys().next().value;
      if (oldest) this.flameCache.delete(oldest);
    }
    const c = document.createElement('canvas');
    c.width = SPRITE_SIZE;
    c.height = SPRITE_SIZE;
    const g = c.getContext('2d');
    if (!g) return null;
    const half = SPRITE_SIZE / 2;
    const grad = g.createRadialGradient(half, half, 1, half, half, half);
    grad.addColorStop(0, 'rgba(255, 255, 240, 0.92)');
    grad.addColorStop(0.35, rgbaFromHex(color, 0.74));
    grad.addColorStop(1, rgbaFromHex(color, 0));
    g.fillStyle = grad;
    g.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
    this.flameCache.set(color, c);
    return c;
  }

  public draw(
    ctx: CanvasRenderingContext2D,
    worldToScreenX: (wx: number) => number,
    worldToScreenY: (wy: number) => number,
    scale: number,
    _light?: PbrLightState
  ): void {
    // Pass 1: Soft volumetric smoke & billowing dust clouds via cached offscreen sprites
    for (const p of this.pool) {
      if (!p.active || (p.kind !== 'smoke' && p.kind !== 'dust')) continue;
      const ratio = Math.max(0, Math.min(1, p.life / p.maxLife));
      const progress = 1 - ratio;
      const fadeIn = Math.min(1, progress * 6.5);
      const alpha = fadeIn * Math.pow(ratio, 1.35) * (p.kind === 'smoke' ? 0.62 : 0.56);
      if (alpha < 0.02) continue;

      const expand = p.kind === 'smoke' ? 1 + progress * 1.9 : 1 + progress * 1.3;
      const sx = worldToScreenX(p.x);
      const sy = worldToScreenY(p.y);
      const r = Math.max(3, p.size * scale * expand);
      const heatAlpha = p.heat * Math.max(0, 1 - progress * 2.1);
      const sprite = this.getPuffSprite(heatAlpha > 0.14 ? '#EA580C' : p.color);
      if (sprite) {
        ctx.globalAlpha = alpha;
        ctx.drawImage(sprite, sx - r, sy - r, r * 2, r * 2);
      }
    }

    // Pass 2: Crisp sparks & velocity-stretched embers
    for (const p of this.pool) {
      if (!p.active || (p.kind !== 'spark' && p.kind !== 'ember')) continue;
      const ratio = Math.max(0, Math.min(1, p.life / p.maxLife));
      const sx = worldToScreenX(p.x);
      const sy = worldToScreenY(p.y);
      const r = Math.max(1.5, p.size * scale);

      if (p.kind === 'ember') {
        const speed = Math.hypot(p.vx, p.vy) || 1;
        const len = Math.max(r * 2.2, speed * scale * 0.045);
        const ux = p.vx / speed;
        const uy = -p.vy / speed;
        ctx.globalAlpha = ratio;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1.4, r * 0.85);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(sx - ux * len, sy - uy * len);
        ctx.lineTo(sx, sy);
        ctx.stroke();
      } else {
        ctx.globalAlpha = ratio;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Pass 3: Additive volumetric fire & nitro plasma puffs via cached sprites
    let drewAdditive = false;
    for (const p of this.pool) {
      if (!p.active || p.kind !== 'flame') continue;
      const sprite = this.getFlameSprite(p.color);
      if (!sprite) continue;
      if (!drewAdditive) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        drewAdditive = true;
      }
      const ratio = Math.max(0, Math.min(1, p.life / p.maxLife));
      const progress = 1 - ratio;
      const expand = 1 + progress * 1.15;
      const sx = worldToScreenX(p.x);
      const sy = worldToScreenY(p.y);
      const r = Math.max(3, p.size * scale * expand);
      ctx.globalAlpha = ratio * 0.85;
      ctx.drawImage(sprite, sx - r, sy - r, r * 2, r * 2);
    }
    if (drewAdditive) {
      ctx.restore();
    }
    ctx.globalAlpha = 1;

    // Draw floating callouts
    for (const c of this.callouts) {
      const progress = 1 - c.life / c.maxLife;
      const alpha = progress < 0.7 ? 1 : Math.max(0, (1 - progress) / 0.3);
      const sx = worldToScreenX(c.x);
      const sy = worldToScreenY(c.y);

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const fontSize = Math.round(Math.max(18, Math.min(26, scale * 0.9)));
      ctx.font = `800 ${fontSize}px "Barlow Condensed", sans-serif`;
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.9)';
      ctx.strokeText(c.text, sx, sy);
      ctx.fillStyle = c.color;
      ctx.fillText(c.text, sx, sy);

      if (c.subtext) {
        const subSize = Math.round(fontSize * 0.65);
        ctx.font = `700 ${subSize}px "Plus Jakarta Sans", sans-serif`;
        ctx.lineWidth = 3;
        ctx.strokeText(c.subtext, sx, sy + fontSize * 0.78);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(c.subtext, sx, sy + fontSize * 0.78);
      }
      ctx.restore();
    }
  }
}
