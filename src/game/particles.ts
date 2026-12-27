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

const POOL_SIZE = 340;

export class ParticleSystem {
  private pool: Particle[] = [];
  private cursor = 0;
  public callouts: StuntCallout[] = [];
  private nextCalloutId = 1;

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

  public draw(
    ctx: CanvasRenderingContext2D,
    worldToScreenX: (wx: number) => number,
    worldToScreenY: (wy: number) => number,
    scale: number,
    light?: PbrLightState
  ): void {
    const specHex = light?.specColor ?? '#FFFBEB';
    const shadowHex = light?.ambientShadowColor ?? '#1E293B';
    const sunX = light?.sunDirX ?? 0.6;
    const sunY = light?.sunDirY ?? 0.8;
    const lightInt = light?.intensity ?? 1;

    // Pass 1: Volumetric smoke & billowing dust clouds (depth-soft radial lobes + directional scattering)
    for (const p of this.pool) {
      if (!p.active || (p.kind !== 'smoke' && p.kind !== 'dust')) continue;
      const ratio = Math.max(0, Math.min(1, p.life / p.maxLife));
      const progress = 1 - ratio;
      // Smooth fade-in then long billowing dissipation
      const fadeIn = Math.min(1, progress * 6.5);
      const alpha = fadeIn * Math.pow(ratio, 1.35) * (p.kind === 'smoke' ? 0.62 : 0.56);
      if (alpha < 0.015) continue;

      const expand = p.kind === 'smoke' ? 1 + progress * 1.95 : 1 + progress * 1.35;
      const sx = worldToScreenX(p.x);
      const sy = worldToScreenY(p.y);
      const r = Math.max(3, p.size * scale * expand);

      // Directional volumetric lighting: lit sunlit crown + shaded cool base
      const lx = sunX * r * 0.34;
      const ly = -sunY * r * 0.34;
      const baseColor = p.color.startsWith('rgba') ? '#CBD5E1' : p.color;
      const litColor = mixColorHex(baseColor, specHex, Math.min(0.62, 0.35 * lightInt + 0.14));
      const darkColor = mixColorHex(baseColor, shadowHex, 0.42);
      const heatAlpha = p.heat * Math.max(0, 1 - progress * 2.1);

      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(p.rot);

      // Primary soft volumetric sphere gradient
      const puffGrad = ctx.createRadialGradient(lx, ly, r * 0.08, 0, 0, r);
      puffGrad.addColorStop(0, rgbaFromHex(heatAlpha > 0.1 ? '#FDBA74' : litColor, alpha));
      puffGrad.addColorStop(0.52, rgbaFromHex(heatAlpha > 0.1 ? '#9A3412' : baseColor, alpha * 0.72));
      puffGrad.addColorStop(0.84, rgbaFromHex(darkColor, alpha * 0.36));
      puffGrad.addColorStop(1, rgbaFromHex(darkColor, 0));
      ctx.fillStyle = puffGrad;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();

      // Secondary offset curl lobe for dense 3D billowing silhouette
      const offX = Math.cos(p.seed) * r * 0.36;
      const offY = Math.sin(p.seed) * r * 0.28;
      const r2 = r * 0.74;
      const lobeGrad = ctx.createRadialGradient(offX + lx * 0.6, offY + ly * 0.6, r2 * 0.08, offX, offY, r2);
      lobeGrad.addColorStop(0, rgbaFromHex(litColor, alpha * 0.78));
      lobeGrad.addColorStop(0.62, rgbaFromHex(darkColor, alpha * 0.3));
      lobeGrad.addColorStop(1, rgbaFromHex(darkColor, 0));
      ctx.fillStyle = lobeGrad;
      ctx.beginPath();
      ctx.arc(offX, offY, r2, 0, Math.PI * 2);
      ctx.fill();

      // Warm internal ember scatter glow on hot crash/volcano/exhaust smoke
      if (heatAlpha > 0.08) {
        const emGrad = ctx.createRadialGradient(0, r * 0.12, 1, 0, r * 0.12, r * 0.78);
        emGrad.addColorStop(0, `rgba(253, 224, 71, ${(heatAlpha * alpha * 0.95).toFixed(3)})`);
        emGrad.addColorStop(0.5, `rgba(249, 115, 22, ${(heatAlpha * alpha * 0.55).toFixed(3)})`);
        emGrad.addColorStop(1, 'rgba(249, 115, 22, 0)');
        ctx.fillStyle = emGrad;
        ctx.beginPath();
        ctx.arc(0, r * 0.12, r * 0.78, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Pass 2: Crisp sparks & velocity-stretched embers
    for (const p of this.pool) {
      if (!p.active || (p.kind !== 'spark' && p.kind !== 'ember')) continue;
      const ratio = Math.max(0, Math.min(1, p.life / p.maxLife));
      const sx = worldToScreenX(p.x);
      const sy = worldToScreenY(p.y);
      const r = Math.max(1.5, p.size * scale);

      if (p.kind === 'ember') {
        const ang = Math.atan2(-p.vy, p.vx);
        const len = Math.max(r * 2.2, Math.hypot(p.vx, p.vy) * scale * 0.045);
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(ang);
        ctx.globalAlpha = ratio;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1.4, r * 0.85);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-len, 0);
        ctx.lineTo(0, 0);
        ctx.stroke();
        ctx.restore();
      } else {
        ctx.globalAlpha = ratio;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Pass 3: Additive volumetric fire & nitro plasma puffs
    let drewAdditive = false;
    for (const p of this.pool) {
      if (!p.active || p.kind !== 'flame') continue;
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
      const fGrad = ctx.createRadialGradient(sx, sy, 0.5, sx, sy, r);
      fGrad.addColorStop(0, `rgba(255, 255, 240, ${(ratio * 0.85).toFixed(3)})`);
      fGrad.addColorStop(0.35, rgbaFromHex(p.color, ratio * 0.72));
      fGrad.addColorStop(1, rgbaFromHex(p.color, 0));
      ctx.fillStyle = fGrad;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fill();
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
