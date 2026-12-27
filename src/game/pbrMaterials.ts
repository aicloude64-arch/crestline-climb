import texArcticIce from '../assets/images/tex_arctic_ice_1798353504177.jpg';
import texCanyonSandstone from '../assets/images/tex_canyon_sandstone_1798353503598.jpg';
import texCountrysideSoil from '../assets/images/tex_countryside_soil_1798353502150.jpg';
import texJungleMud from '../assets/images/tex_jungle_mud_1798353501956.jpg';
import texMoonRegolith from '../assets/images/tex_moon_regolith_1798353504208.jpg';
import texVolcanoBasalt from '../assets/images/tex_volcano_basalt_1798353504398.jpg';
import { StageId, StageSpec, VehicleId } from './types';

export const STAGE_PHOTO_TEXTURES: Record<StageId, string> = {
  countryside: texCountrysideSoil,
  canyon: texCanyonSandstone,
  jungle: texJungleMud,
  arctic: texArcticIce,
  volcano: texVolcanoBasalt,
  moon: texMoonRegolith,
};

export interface PbrMaterialSpec {
  name: string;
  metalness: number; // 0 = dielectric (rubber/plastic), 1 = pure metal
  roughness: number; // 0 = mirror smooth, 1 = matte chalk
  clearcoat: number; // 0 = none, 1 = automotive glass clearcoat
  clearcoatRoughness: number;
  fresnel: number; // grazing-angle rim reflection strength
  flakeIntensity: number; // metallic paint micro-flake sparkle
  panelSheen: 'enamel' | 'anodized' | 'pearl' | 'matte-satin' | 'hyper-mirror' | 'armor' | 'carbon-aero';
}

export interface StagePbrSpec {
  roughness: number;
  wetness: number; // increases specular sheen on terrain & vehicles
  specColor: string;
  bounceColor: string; // ground bounced light onto vehicle undersides
  ambientShadowColor: string;
  rimColor: string; // grazing light rim color on rocks/terrain/vehicles
  emissiveColor: string | null;
  emissiveStrength: number;
  sunDirX: number; // normalized light vector X (right positive)
  sunDirY: number; // normalized light vector Y (up positive)
  glintDensity: number; // quartz / snow crystal / magma / water sparkles
}

export interface PbrLightState {
  sunDirX: number;
  sunDirY: number;
  skyTop: string;
  skyHorizon: string;
  bounceColor: string;
  specColor: string;
  rimColor: string;
  ambientShadowColor: string;
  intensity: number; // 0.35 (night) -> 1.0 (day)
  wetness: number;
  nightFactor: number;
  sunsetFactor: number;
  emissiveColor: string | null;
  emissiveStrength: number;
  clockTime: number;
}

export const VEHICLE_PBR: Record<VehicleId, PbrMaterialSpec> = {
  jeep: {
    name: 'Trail Enamel',
    metalness: 0.42,
    roughness: 0.34,
    clearcoat: 0.72,
    clearcoatRoughness: 0.16,
    fresnel: 0.65,
    flakeIntensity: 0.22,
    panelSheen: 'enamel',
  },
  cycle: {
    name: 'Anodized Alloy',
    metalness: 0.84,
    roughness: 0.22,
    clearcoat: 0.82,
    clearcoatRoughness: 0.12,
    fresnel: 0.78,
    flakeIntensity: 0.18,
    panelSheen: 'anodized',
  },
  moto: {
    name: 'Pearl Metallic',
    metalness: 0.62,
    roughness: 0.2,
    clearcoat: 0.94,
    clearcoatRoughness: 0.08,
    fresnel: 0.85,
    flakeIntensity: 0.38,
    panelSheen: 'pearl',
  },
  thar: {
    name: 'Rugged Satin',
    metalness: 0.36,
    roughness: 0.4,
    clearcoat: 0.62,
    clearcoatRoughness: 0.2,
    fresnel: 0.58,
    flakeIntensity: 0.18,
    panelSheen: 'matte-satin',
  },
  buggy: {
    name: 'Desert Metallic',
    metalness: 0.68,
    roughness: 0.24,
    clearcoat: 0.82,
    clearcoatRoughness: 0.12,
    fresnel: 0.76,
    flakeIntensity: 0.32,
    panelSheen: 'anodized',
  },
  bus: {
    name: 'Coach Lacquer',
    metalness: 0.46,
    roughness: 0.26,
    clearcoat: 0.86,
    clearcoatRoughness: 0.12,
    fresnel: 0.72,
    flakeIntensity: 0.22,
    panelSheen: 'enamel',
  },
  monster: {
    name: 'Candy Flake',
    metalness: 0.78,
    roughness: 0.16,
    clearcoat: 0.96,
    clearcoatRoughness: 0.07,
    fresnel: 0.88,
    flakeIntensity: 0.52,
    panelSheen: 'pearl',
  },
  bugatti: {
    name: 'Mirror Clearcoat',
    metalness: 0.92,
    roughness: 0.09,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    fresnel: 0.96,
    flakeIntensity: 0.45,
    panelSheen: 'hyper-mirror',
  },
  tank: {
    name: 'Rolled Armor',
    metalness: 0.74,
    roughness: 0.54,
    clearcoat: 0.14,
    clearcoatRoughness: 0.45,
    fresnel: 0.42,
    flakeIntensity: 0.06,
    panelSheen: 'armor',
  },
  f1: {
    name: 'Carbon Aero',
    metalness: 0.84,
    roughness: 0.12,
    clearcoat: 0.98,
    clearcoatRoughness: 0.05,
    fresnel: 0.94,
    flakeIntensity: 0.38,
    panelSheen: 'carbon-aero',
  },
};

export const STAGE_PBR: Record<StageId, StagePbrSpec> = {
  countryside: {
    roughness: 0.74,
    wetness: 0.18,
    specColor: '#FFFBEB',
    bounceColor: '#6D8C48',
    ambientShadowColor: '#1E2F1A',
    rimColor: '#FEF08A',
    emissiveColor: null,
    emissiveStrength: 0,
    sunDirX: 0.62,
    sunDirY: 0.78,
    glintDensity: 0.32,
  },
  canyon: {
    roughness: 0.85,
    wetness: 0.04,
    specColor: '#FDE68A',
    bounceColor: '#C2592A',
    ambientShadowColor: '#3B1814',
    rimColor: '#FDBA74',
    emissiveColor: null,
    emissiveStrength: 0,
    sunDirX: 0.72,
    sunDirY: 0.69,
    glintDensity: 0.48,
  },
  jungle: {
    roughness: 0.38,
    wetness: 0.82,
    specColor: '#DCFCE7',
    bounceColor: '#2E6A44',
    ambientShadowColor: '#0A2118',
    rimColor: '#86EFAC',
    emissiveColor: null,
    emissiveStrength: 0,
    sunDirX: 0.48,
    sunDirY: 0.88,
    glintDensity: 0.68,
  },
  arctic: {
    roughness: 0.2,
    wetness: 0.62,
    specColor: '#F0F9FF',
    bounceColor: '#93C5FD',
    ambientShadowColor: '#1E3A5F',
    rimColor: '#E0F2FE',
    emissiveColor: null,
    emissiveStrength: 0,
    sunDirX: 0.65,
    sunDirY: 0.76,
    glintDensity: 0.92,
  },
  volcano: {
    roughness: 0.64,
    wetness: 0.14,
    specColor: '#FED7AA',
    bounceColor: '#EA580C',
    ambientShadowColor: '#1C0D0C',
    rimColor: '#FB923C',
    emissiveColor: '#F97316',
    emissiveStrength: 0.82,
    sunDirX: 0.56,
    sunDirY: 0.83,
    glintDensity: 0.58,
  },
  moon: {
    roughness: 0.9,
    wetness: 0.0,
    specColor: '#F1F5F9',
    bounceColor: '#475569',
    ambientShadowColor: '#050814',
    rimColor: '#7DD3FC', // cool Earth-shine Fresnel rim!
    emissiveColor: null,
    emissiveStrength: 0,
    sunDirX: 0.78,
    sunDirY: 0.62,
    glintDensity: 0.42,
  },
};

export function parseHexRgb(hex: string): [number, number, number] {
  const input = hex.trim();
  const rgbMatch = input.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i);
  if (rgbMatch) {
    return [
      Math.max(0, Math.min(255, Math.round(Number(rgbMatch[1])))),
      Math.max(0, Math.min(255, Math.round(Number(rgbMatch[2])))),
      Math.max(0, Math.min(255, Math.round(Number(rgbMatch[3])))),
    ];
  }
  const clean = input.replace('#', '');
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
      return [r, g, b];
    }
  }
  if (clean.length >= 6) {
    const n = parseInt(clean.slice(0, 6), 16);
    if (!Number.isNaN(n)) {
      return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    }
  }
  return [128, 128, 128];
}

export function mixColorHex(hexA: string, hexB: string, t: number): string {
  const c = Math.max(0, Math.min(1, t));
  const [r1, g1, b1] = parseHexRgb(hexA);
  const [r2, g2, b2] = parseHexRgb(hexB);
  const r = Math.max(0, Math.min(255, Math.round(r1 + (r2 - r1) * c)));
  const g = Math.max(0, Math.min(255, Math.round(g1 + (g2 - g1) * c)));
  const b = Math.max(0, Math.min(255, Math.round(b1 + (b2 - b1) * c)));
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

export function rgbaFromHex(hex: string, alpha: number): string {
  const [r, g, b] = parseHexRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha)).toFixed(3)})`;
}

export function buildPbrLightState(
  stage: StageSpec,
  lighting: { nightFactor: number; sunsetFactor: number; headlightPower: number },
  clockTime: number,
  extraWetness = 0
): PbrLightState {
  const sp = STAGE_PBR[stage.id];
  const night = lighting.nightFactor;
  const sunset = lighting.sunsetFactor;

  const skyTop = stage.hasStars
    ? '#0A1024'
    : mixColorHex(stage.skyTop, '#091024', night * 0.85);
  let skyHorizon = stage.skyBottom;
  if (!stage.hasStars && sunset > 0.02) {
    skyHorizon = mixColorHex(skyHorizon, '#FB923C', sunset * 0.65);
  }
  if (!stage.hasStars && night > 0.02) {
    skyHorizon = mixColorHex(skyHorizon, '#1E293B', night * 0.8);
  }

  let specColor = sp.specColor;
  if (!stage.hasStars && sunset > 0.05) {
    specColor = mixColorHex(specColor, '#FED7AA', sunset * 0.7);
  }
  if (!stage.hasStars && night > 0.05) {
    specColor = mixColorHex(specColor, '#BAE6FD', night * 0.72);
  }

  let rimColor = sp.rimColor;
  if (!stage.hasStars && night > 0.15) {
    rimColor = mixColorHex(rimColor, '#7DD3FC', night * 0.65);
  }

  const bounceColor = stage.hasStars
    ? sp.bounceColor
    : mixColorHex(sp.bounceColor, '#0F172A', night * 0.55);

  const intensity = stage.hasStars ? 0.88 : Math.max(0.46, 1 - night * 0.42);
  const wetness = Math.min(1, sp.wetness + extraWetness);

  return {
    sunDirX: sp.sunDirX,
    sunDirY: sp.sunDirY,
    skyTop,
    skyHorizon,
    bounceColor,
    specColor,
    rimColor,
    ambientShadowColor: sp.ambientShadowColor,
    intensity,
    wetness,
    nightFactor: night,
    sunsetFactor: sunset,
    emissiveColor: sp.emissiveColor,
    emissiveStrength: sp.emissiveStrength,
    clockTime,
  };
}

/** Deterministic PRNG for procedural seamless PBR textures */
function hash2D(x: number, y: number, seed: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

/**
 * Generates and caches seamless procedural PBR material textures as CanvasPatterns
 * (zero per-frame pixel generation overhead; buttery 60fps on mobile and desktop).
 */
export class PbrTextureCache {
  private terrainPatterns = new Map<StageId, CanvasPattern | null>();
  private terrainOverlayPatterns = new Map<StageId, CanvasPattern | null>();
  private photoImages = new Map<StageId, HTMLImageElement>();
  private photoPatterns = new Map<StageId, CanvasPattern | null>();
  private photoOcclusionPatterns = new Map<StageId, CanvasPattern | null>();
  public carbonWeave: CanvasPattern | null = null;
  public brushedMetal: CanvasPattern | null = null;
  public metalFlake: CanvasPattern | null = null;
  public flakeWarm: CanvasPattern | null = null;
  public flakeCool: CanvasPattern | null = null;
  public rubberGrain: CanvasPattern | null = null;
  public woodGrain: CanvasPattern | null = null;
  public diamondPlate: CanvasPattern | null = null;
  public armorSteel: CanvasPattern | null = null;

  constructor(ctx: CanvasRenderingContext2D) {
    this.carbonWeave = this.makeCarbonWeave(ctx);
    this.brushedMetal = this.makeBrushedMetal(ctx);
    this.metalFlake = this.makeMetalFlake(ctx);
    this.flakeWarm = this.makeColorFlake(ctx, '#FEF08A', '#FDE68A', 131);
    this.flakeCool = this.makeColorFlake(ctx, '#BAE6FD', '#E0F2FE', 277);
    this.rubberGrain = this.makeRubberGrain(ctx);
    this.woodGrain = this.makeWoodGrain(ctx);
    this.diamondPlate = this.makeDiamondPlate(ctx);
    this.armorSteel = this.makeArmorSteel(ctx);
    this.preloadPhotoTextures();
  }

  /** Preloads all 6 seamless photogrammetry scans into decoded HTMLImageElements */
  private preloadPhotoTextures(): void {
    if (typeof Image === 'undefined') return;
    (Object.keys(STAGE_PHOTO_TEXTURES) as StageId[]).forEach((stageId) => {
      if (this.photoImages.has(stageId)) return;
      const img = new Image();
      img.decoding = 'async';
      img.src = STAGE_PHOTO_TEXTURES[stageId];
      this.photoImages.set(stageId, img);
    });
  }

  /** Returns the decoded photoscanned seamless albedo CanvasPattern (falls back cleanly to procedural while decoding) */
  public getPhotoTerrainPattern(ctx: CanvasRenderingContext2D, stageId: StageId): CanvasPattern | null {
    if (this.photoPatterns.has(stageId)) {
      return this.photoPatterns.get(stageId) ?? null;
    }
    const img = this.photoImages.get(stageId);
    if (!img || !img.complete || img.naturalWidth === 0) {
      return null;
    }
    const size = 256;
    const [c, g] = this.createTile(size);
    g.drawImage(img, 0, 0, size, size);
    const pat = ctx.createPattern(c, 'repeat');
    this.photoPatterns.set(stageId, pat);
    return pat;
  }

  /** Returns a pre-darkened, depth-occluded version of the photoscanned tile for Parallax Occlusion Mapping */
  public getPhotoOcclusionPattern(ctx: CanvasRenderingContext2D, stageId: StageId): CanvasPattern | null {
    if (this.photoOcclusionPatterns.has(stageId)) {
      return this.photoOcclusionPatterns.get(stageId) ?? null;
    }
    const img = this.photoImages.get(stageId);
    if (!img || !img.complete || img.naturalWidth === 0) {
      return null;
    }
    const size = 256;
    const [c, g] = this.createTile(size);
    g.drawImage(img, 0, 0, size, size);
    // Deep subsurface ambient occlusion tinting for POM recessed depth illusion
    g.fillStyle =
      stageId === 'volcano'
        ? 'rgba(20, 6, 4, 0.56)'
        : stageId === 'arctic'
        ? 'rgba(7, 29, 54, 0.54)'
        : 'rgba(5, 8, 16, 0.58)';
    g.fillRect(0, 0, size, size);
    const pat = ctx.createPattern(c, 'repeat');
    this.photoOcclusionPatterns.set(stageId, pat);
    return pat;
  }

  public getTerrainPattern(ctx: CanvasRenderingContext2D, stageId: StageId): CanvasPattern | null {
    if (this.terrainPatterns.has(stageId)) {
      return this.terrainPatterns.get(stageId) ?? null;
    }
    const pattern = this.makeTerrainBedrock(ctx, stageId);
    this.terrainPatterns.set(stageId, pattern);
    return pattern;
  }

  public getTerrainMicroNormal(ctx: CanvasRenderingContext2D, stageId: StageId): CanvasPattern | null {
    if (this.terrainOverlayPatterns.has(stageId)) {
      return this.terrainOverlayPatterns.get(stageId) ?? null;
    }
    const pattern = this.makeTerrainNormalOverlay(ctx, stageId);
    this.terrainOverlayPatterns.set(stageId, pattern);
    return pattern;
  }

  private createTile(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const g = c.getContext('2d')!;
    return [c, g];
  }

  private makeCarbonWeave(target: CanvasRenderingContext2D): CanvasPattern | null {
    const [c, g] = this.createTile(16);
    g.fillStyle = '#0B1120';
    g.fillRect(0, 0, 16, 16);

    // 2x2 twill carbon weave with normal-lit fiber sheen
    for (let y = 0; y < 16; y += 4) {
      for (let x = 0; x < 16; x += 4) {
        const phase = ((x + y) / 4) % 2 === 0;
        const grad = g.createLinearGradient(x, y, x + 4, y + 4);
        if (phase) {
          grad.addColorStop(0, '#334155');
          grad.addColorStop(0.5, '#1E293B');
          grad.addColorStop(1, '#0F172A');
        } else {
          grad.addColorStop(0, '#0F172A');
          grad.addColorStop(0.5, '#273449');
          grad.addColorStop(1, '#475569');
        }
        g.fillStyle = grad;
        g.fillRect(x, y, 4, 4);
        // tiny specular warp thread highlight
        g.fillStyle = phase ? 'rgba(226, 232, 240, 0.14)' : 'rgba(148, 163, 184, 0.08)';
        g.fillRect(x, y, 2, 1);
      }
    }
    return target.createPattern(c, 'repeat');
  }

  private makeBrushedMetal(target: CanvasRenderingContext2D): CanvasPattern | null {
    const [c, g] = this.createTile(64);
    g.clearRect(0, 0, 64, 64);
    for (let y = 0; y < 64; y++) {
      const h = hash2D(0, y, 17);
      g.fillStyle = h > 0.5
        ? `rgba(255, 255, 255, ${(0.04 + (h - 0.5) * 0.12).toFixed(3)})`
        : `rgba(15, 23, 42, ${(0.04 + (0.5 - h) * 0.14).toFixed(3)})`;
      g.fillRect(0, y, 64, 1);
    }
    return target.createPattern(c, 'repeat');
  }

  private makeMetalFlake(target: CanvasRenderingContext2D): CanvasPattern | null {
    const [c, g] = this.createTile(64);
    g.clearRect(0, 0, 64, 64);
    for (let i = 0; i < 120; i++) {
      const x = hash2D(i, 1, 91) * 64;
      const y = hash2D(i, 2, 91) * 64;
      const bright = hash2D(i, 3, 91);
      g.fillStyle = bright > 0.65
        ? `rgba(255, 255, 255, ${(0.18 + bright * 0.25).toFixed(3)})`
        : `rgba(15, 23, 42, ${(0.08 + bright * 0.12).toFixed(3)})`;
      g.fillRect(x, y, 1.3, 1.3);
    }
    return target.createPattern(c, 'repeat');
  }

  private makeColorFlake(
    target: CanvasRenderingContext2D,
    colorA: string,
    colorB: string,
    seed: number
  ): CanvasPattern | null {
    const [c, g] = this.createTile(48);
    g.clearRect(0, 0, 48, 48);
    for (let i = 0; i < 65; i++) {
      const x = hash2D(i, 1, seed) * 48;
      const y = hash2D(i, 2, seed) * 48;
      const sz = 0.8 + hash2D(i, 3, seed) * 1.1;
      g.fillStyle = i % 2 === 0 ? rgbaFromHex(colorA, 0.72) : rgbaFromHex(colorB, 0.62);
      g.fillRect(x, y, sz, sz);
    }
    return target.createPattern(c, 'repeat');
  }

  private makeRubberGrain(target: CanvasRenderingContext2D): CanvasPattern | null {
    const [c, g] = this.createTile(32);
    g.clearRect(0, 0, 32, 32);
    for (let y = 0; y < 32; y += 2) {
      for (let x = 0; x < 32; x += 2) {
        const h = hash2D(x, y, 41);
        g.fillStyle = h > 0.52
          ? `rgba(148, 163, 184, ${(0.05 + (h - 0.5) * 0.12).toFixed(3)})`
          : `rgba(0, 0, 0, ${(0.08 + (0.5 - h) * 0.16).toFixed(3)})`;
        g.fillRect(x, y, 2, 2);
      }
    }
    return target.createPattern(c, 'repeat');
  }

  private makeWoodGrain(target: CanvasRenderingContext2D): CanvasPattern | null {
    const [c, g] = this.createTile(64);
    g.clearRect(0, 0, 64, 64);
    for (let i = 0; i < 24; i++) {
      const y = i * 2.7;
      g.strokeStyle = i % 3 === 0 ? 'rgba(69, 26, 3, 0.26)' : 'rgba(254, 243, 199, 0.14)';
      g.lineWidth = i % 4 === 0 ? 1.5 : 0.8;
      g.beginPath();
      g.moveTo(0, y);
      g.bezierCurveTo(20, y + (hash2D(i, 1, 7) - 0.5) * 4, 44, y + (hash2D(i, 2, 7) - 0.5) * 4, 64, y);
      g.stroke();
    }
    return target.createPattern(c, 'repeat');
  }

  private makeDiamondPlate(target: CanvasRenderingContext2D): CanvasPattern | null {
    const [c, g] = this.createTile(24);
    g.clearRect(0, 0, 24, 24);
    const drawLug = (cx: number, cy: number, rot: number) => {
      g.save();
      g.translate(cx, cy);
      g.rotate(rot);
      g.fillStyle = 'rgba(255, 255, 255, 0.22)';
      g.beginPath();
      g.ellipse(0, -0.7, 3.8, 1.3, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = 'rgba(15, 23, 42, 0.28)';
      g.beginPath();
      g.ellipse(0, 0.9, 3.8, 1.3, 0, 0, Math.PI * 2);
      g.fill();
      g.restore();
    };
    drawLug(6, 6, Math.PI / 4);
    drawLug(18, 6, -Math.PI / 4);
    drawLug(6, 18, -Math.PI / 4);
    drawLug(18, 18, Math.PI / 4);
    return target.createPattern(c, 'repeat');
  }

  private makeArmorSteel(target: CanvasRenderingContext2D): CanvasPattern | null {
    const [c, g] = this.createTile(64);
    g.clearRect(0, 0, 64, 64);
    // Subtle rolled steel mottling & micro-scratches
    for (let i = 0; i < 65; i++) {
      const x = hash2D(i, 1, 203) * 64;
      const y = hash2D(i, 2, 203) * 64;
      const r = 2 + hash2D(i, 3, 203) * 5;
      g.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.055)' : 'rgba(2,6,23,0.08)';
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    }
    g.strokeStyle = 'rgba(226, 232, 240, 0.08)';
    g.lineWidth = 0.7;
    for (let i = 0; i < 12; i++) {
      const x = hash2D(i, 4, 203) * 64;
      const y = hash2D(i, 5, 203) * 64;
      const len = 6 + hash2D(i, 6, 203) * 14;
      const a = hash2D(i, 7, 203) * Math.PI;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
      g.stroke();
    }
    return target.createPattern(c, 'repeat');
  }

  private makeTerrainBedrock(target: CanvasRenderingContext2D, stageId: StageId): CanvasPattern | null {
    const size = 128;
    const [c, g] = this.createTile(size);
    g.clearRect(0, 0, size, size);

    if (stageId === 'countryside') {
      // Rich earthy loam with normal-lit soil clods, pebbles, and root fibers
      for (let i = 0; i < 110; i++) {
        const x = hash2D(i, 1, 11) * size;
        const y = hash2D(i, 2, 11) * size;
        const r = 2 + hash2D(i, 3, 11) * 5.5;
        // Shadow underside
        g.fillStyle = 'rgba(30, 18, 8, 0.24)';
        g.beginPath();
        g.ellipse(x + 1, y + 1.5, r * 1.25, r * 0.78, hash2D(i, 4, 11) * Math.PI, 0, Math.PI * 2);
        g.fill();
        // Albedo clod
        g.fillStyle = i % 3 === 0 ? 'rgba(133, 88, 52, 0.26)' : 'rgba(69, 41, 20, 0.28)';
        g.beginPath();
        g.ellipse(x, y, r * 1.2, r * 0.72, hash2D(i, 4, 11) * Math.PI, 0, Math.PI * 2);
        g.fill();
        // Sunlit top bevel
        g.fillStyle = 'rgba(254, 243, 199, 0.1)';
        g.beginPath();
        g.ellipse(x - r * 0.25, y - r * 0.25, r * 0.55, r * 0.25, hash2D(i, 4, 11) * Math.PI, 0, Math.PI * 2);
        g.fill();
      }
      // Fine soil grit
      for (let i = 0; i < 200; i++) {
        const x = hash2D(i, 5, 11) * size;
        const y = hash2D(i, 6, 11) * size;
        g.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.14)';
        g.fillRect(x, y, 1.5, 1.5);
      }
    } else if (stageId === 'canyon') {
      // Stratified horizontal sandstone bands + sparkling quartz grit
      for (let y = 0; y < size; y += 8) {
        const h = hash2D(0, y, 22);
        g.fillStyle = h > 0.5
          ? `rgba(251, 146, 60, ${(0.08 + (h - 0.5) * 0.18).toFixed(3)})`
          : `rgba(67, 20, 7, ${(0.12 + (0.5 - h) * 0.22).toFixed(3)})`;
        g.beginPath();
        g.moveTo(0, y);
        for (let x = 0; x <= size; x += 16) {
          g.lineTo(x, y + Math.sin((x / size) * Math.PI * 2 + y * 0.1) * 2.5);
        }
        g.lineTo(size, y + 6);
        g.lineTo(0, y + 6);
        g.closePath();
        g.fill();
      }
      // Sandstone cracks & mica specular specks
      g.strokeStyle = 'rgba(42, 12, 6, 0.26)';
      g.lineWidth = 1;
      for (let i = 0; i < 18; i++) {
        const x = hash2D(i, 1, 22) * size;
        const y = hash2D(i, 2, 22) * size;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + 8 + hash2D(i, 3, 22) * 18, y + (hash2D(i, 4, 22) - 0.5) * 6);
        g.stroke();
      }
      for (let i = 0; i < 80; i++) {
        g.fillStyle = 'rgba(254, 240, 138, 0.24)';
        g.fillRect(hash2D(i, 7, 22) * size, hash2D(i, 8, 22) * size, 1.4, 1.4);
      }
    } else if (stageId === 'jungle') {
      // Wet dark jungle loam with tangled root veins & damp sheen patches
      for (let i = 0; i < 70; i++) {
        const x = hash2D(i, 1, 33) * size;
        const y = hash2D(i, 2, 33) * size;
        const r = 4 + hash2D(i, 3, 33) * 10;
        g.fillStyle = i % 3 === 0 ? 'rgba(21, 128, 61, 0.12)' : 'rgba(20, 12, 6, 0.28)';
        g.beginPath();
        g.ellipse(x, y, r * 1.4, r * 0.7, 0, 0, Math.PI * 2);
        g.fill();
        if (i % 4 === 0) {
          // Wet damp specular highlight
          g.fillStyle = 'rgba(167, 243, 208, 0.12)';
          g.beginPath();
          g.ellipse(x - r * 0.2, y - r * 0.25, r * 0.7, r * 0.18, 0, 0, Math.PI * 2);
          g.fill();
        }
      }
      g.strokeStyle = 'rgba(78, 52, 46, 0.36)';
      g.lineWidth = 1.6;
      for (let i = 0; i < 14; i++) {
        const sx = hash2D(i, 4, 33) * size;
        const sy = hash2D(i, 5, 33) * size;
        g.beginPath();
        g.moveTo(sx, sy);
        g.quadraticCurveTo(sx + 16, sy + (hash2D(i, 6, 33) - 0.5) * 20, sx + 28, sy + (hash2D(i, 7, 33) - 0.5) * 12);
        g.stroke();
      }
    } else if (stageId === 'arctic') {
      // Faceted crystalline glacier ice polygons with crisp bright specular seams
      for (let i = 0; i < 28; i++) {
        const x = hash2D(i, 1, 44) * size;
        const y = hash2D(i, 2, 44) * size;
        const w = 16 + hash2D(i, 3, 44) * 26;
        const h = 10 + hash2D(i, 4, 44) * 18;
        g.fillStyle = i % 2 === 0 ? 'rgba(224, 242, 254, 0.14)' : 'rgba(12, 74, 110, 0.2)';
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + w, y + h * 0.22);
        g.lineTo(x + w * 0.72, y + h);
        g.lineTo(x - w * 0.15, y + h * 0.65);
        g.closePath();
        g.fill();
        g.strokeStyle = 'rgba(240, 249, 255, 0.22)';
        g.lineWidth = 0.9;
        g.stroke();
      }
      // Ice crystal glints
      for (let i = 0; i < 65; i++) {
        g.fillStyle = 'rgba(255, 255, 255, 0.34)';
        g.fillRect(hash2D(i, 8, 44) * size, hash2D(i, 9, 44) * size, 1.8, 1.8);
      }
    } else if (stageId === 'volcano') {
      // Fractured dark basalt plates with emissive molten magma fissure veins!
      for (let i = 0; i < 36; i++) {
        const x = hash2D(i, 1, 55) * size;
        const y = hash2D(i, 2, 55) * size;
        const r = 8 + hash2D(i, 3, 55) * 14;
        g.fillStyle = i % 2 === 0 ? 'rgba(68, 64, 60, 0.32)' : 'rgba(12, 10, 9, 0.42)';
        g.beginPath();
        g.moveTo(x - r, y);
        g.lineTo(x - r * 0.4, y - r * 0.75);
        g.lineTo(x + r * 0.65, y - r * 0.55);
        g.lineTo(x + r, y + r * 0.2);
        g.lineTo(x + r * 0.2, y + r * 0.7);
        g.closePath();
        g.fill();
        // basalt rim bevel
        g.strokeStyle = 'rgba(168, 162, 158, 0.14)';
        g.lineWidth = 1;
        g.stroke();
      }
      // Glowing magma fissures
      g.lineCap = 'round';
      for (let i = 0; i < 9; i++) {
        const x = hash2D(i, 4, 55) * size;
        const y = hash2D(i, 5, 55) * size;
        const x2 = x + (hash2D(i, 6, 55) - 0.5) * 34;
        const y2 = y + (hash2D(i, 7, 55) - 0.5) * 28;
        g.strokeStyle = 'rgba(234, 88, 12, 0.45)';
        g.lineWidth = 3.2;
        g.beginPath();
        g.moveTo(x, y);
        g.quadraticCurveTo((x + x2) * 0.5 + 4, (y + y2) * 0.5 - 3, x2, y2);
        g.stroke();
        g.strokeStyle = 'rgba(253, 224, 71, 0.62)';
        g.lineWidth = 1.0;
        g.stroke();
      }
    } else {
      // Moon: pitted lunar regolith with directional crater rim shadows & sunlit rims
      for (let i = 0; i < 32; i++) {
        const x = hash2D(i, 1, 66) * size;
        const y = hash2D(i, 2, 66) * size;
        const r = 3 + hash2D(i, 3, 66) * 9;
        // Shadow bowl
        g.fillStyle = 'rgba(2, 6, 23, 0.36)';
        g.beginPath();
        g.arc(x, y, r, 0, Math.PI * 2);
        g.fill();
        // Sunlit far rim (key light top-right)
        g.strokeStyle = 'rgba(226, 232, 240, 0.2)';
        g.lineWidth = 1.2;
        g.beginPath();
        g.arc(x, y, r * 0.96, Math.PI * 0.65, Math.PI * 1.65);
        g.stroke();
      }
      // Fine basaltic regolith dust specks
      for (let i = 0; i < 160; i++) {
        g.fillStyle = i % 3 === 0 ? 'rgba(226, 232, 240, 0.14)' : 'rgba(15, 23, 42, 0.22)';
        g.fillRect(hash2D(i, 8, 66) * size, hash2D(i, 9, 66) * size, 1.4, 1.4);
      }
    }

    return target.createPattern(c, 'repeat');
  }

  private makeTerrainNormalOverlay(target: CanvasRenderingContext2D, stageId: StageId): CanvasPattern | null {
    const size = 64;
    const [c, g] = this.createTile(size);
    g.clearRect(0, 0, size, size);
    const seed = stageId.charCodeAt(0) * 13;
    for (let i = 0; i < 45; i++) {
      const x = hash2D(i, 1, seed) * size;
      const y = hash2D(i, 2, seed) * size;
      const r = 1.2 + hash2D(i, 3, seed) * 2.5;
      g.fillStyle = i % 2 === 0 ? 'rgba(255, 255, 255, 0.09)' : 'rgba(0, 0, 0, 0.11)';
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    }
    return target.createPattern(c, 'repeat');
  }
}

/**
 * Multi-stop physically-based metallic clearcoat body gradient.
 * Shifts its horizon reflection band dynamically based on vehicle pitch angle & stage IBL!
 */
export function createPbrBodyFill(
  ctx: CanvasRenderingContext2D,
  topY: number,
  botY: number,
  baseColor: string,
  pbr: PbrMaterialSpec,
  light: PbrLightState,
  vehicleAngle: number
): CanvasGradient {
  // Subtle pitch-driven horizon reflection shift (clamped for visual stability)
  const pitchShift = Math.sin(vehicleAngle) * 0.18;
  const horizonPos = Math.max(0.22, Math.min(0.72, 0.44 - pitchShift));

  const grad = ctx.createLinearGradient(0, topY, 0, botY);

  // Top sky / clearcoat specular reflection
  const topMix = mixColorHex(
    baseColor,
    light.specColor,
    Math.min(0.76, (0.28 + pbr.clearcoat * 0.34 + light.wetness * 0.16) * light.intensity)
  );
  const upperMid = mixColorHex(
    baseColor,
    light.skyTop,
    Math.min(0.32, pbr.metalness * 0.22 * light.intensity)
  );
  const horizonFlash = mixColorHex(
    baseColor,
    light.skyHorizon,
    Math.min(0.58, (pbr.metalness * 0.36 + pbr.clearcoat * 0.18) * light.intensity)
  );
  // Lower ambient-occluded shaded band + ground bounce reflection
  const darkCore = mixColorHex(
    baseColor,
    light.ambientShadowColor,
    Math.max(0.28, 0.56 - pbr.metalness * 0.1)
  );
  const bounceBottom = mixColorHex(
    darkCore,
    light.bounceColor,
    Math.min(0.48, 0.24 + pbr.metalness * 0.22 + (light.emissiveStrength > 0 ? 0.2 : 0))
  );

  grad.addColorStop(0, topMix);
  grad.addColorStop(Math.max(0.08, horizonPos - 0.2), upperMid);
  grad.addColorStop(horizonPos, horizonFlash);
  grad.addColorStop(Math.min(0.84, horizonPos + 0.12), baseColor);
  grad.addColorStop(0.88, darkCore);
  grad.addColorStop(1, bounceBottom);

  return grad;
}

/**
 * Draws PBR clearcoat micro-flake sparkle, pitch-reactive anisotropic specular sweep,
 * subtle texture pattern (armor/brushed), and Fresnel rim light clipped to the current path!
 */
export function applyPbrSurfaceLayers(
  ctx: CanvasRenderingContext2D,
  xMin: number,
  xMax: number,
  yMin: number,
  yMax: number,
  pbr: PbrMaterialSpec,
  light: PbrLightState,
  vehicleAngle: number,
  textures: PbrTextureCache,
  extraWetness = 0
): void {
  const w = xMax - xMin;
  const h = yMax - yMin;
  const wetness = Math.min(1, light.wetness + extraWetness);

  ctx.save();
  ctx.clip();

  // 1. Surface microstructure texture (armor steel pitting, brushed metal, or micro-flake metallic paint)
  if (pbr.panelSheen === 'armor' && textures.armorSteel) {
    ctx.globalAlpha = 0.65;
    ctx.fillStyle = textures.armorSteel;
    ctx.fillRect(xMin, yMin, w, h);
  } else if (pbr.panelSheen === 'anodized' && textures.brushedMetal) {
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = textures.brushedMetal;
    ctx.fillRect(xMin, yMin, w, h);
  }
  if (pbr.flakeIntensity > 0.08) {
    // Base neutral metallic micro-flake bed
    if (textures.metalFlake) {
      ctx.globalAlpha = pbr.flakeIntensity * (0.42 + 0.55 * light.intensity);
      ctx.fillStyle = textures.metalFlake;
      ctx.fillRect(xMin, yMin, w, h);
    }
    // Dual-lobe clearcoat flake flop shader: warm gold & cool sky flakes shimmer oppositely as the vehicle pitches!
    const flopPhase = Math.sin(vehicleAngle * 3.2 + light.clockTime * 0.65);
    const shiftX = flopPhase * w * 0.04;
    const shiftY = Math.cos(vehicleAngle * 2.5) * h * 0.04;
    if (textures.flakeWarm) {
      ctx.save();
      ctx.translate(shiftX, shiftY);
      ctx.globalAlpha = Math.max(0.08, pbr.flakeIntensity * (0.36 + 0.34 * flopPhase) * light.intensity);
      ctx.fillStyle = textures.flakeWarm;
      ctx.fillRect(xMin - w * 0.1, yMin - h * 0.1, w * 1.2, h * 1.2);
      ctx.restore();
    }
    if (textures.flakeCool) {
      ctx.save();
      ctx.translate(-shiftX * 1.2, -shiftY);
      ctx.globalAlpha = Math.max(0.08, pbr.flakeIntensity * (0.36 - 0.34 * flopPhase) * light.intensity);
      ctx.fillStyle = textures.flakeCool;
      ctx.fillRect(xMin - w * 0.1, yMin - h * 0.1, w * 1.2, h * 1.2);
      ctx.restore();
    }
  }

  // 2. Dynamic sky-to-horizon-to-ground reflection band (live environment reflection mirroring active stage!)
  const cc = Math.min(1, pbr.clearcoat + wetness * 0.25);
  if (cc > 0.22) {
    const pitchShift = Math.sin(vehicleAngle) * 0.26;
    const bandY = yMin + h * Math.max(0.14, Math.min(0.68, 0.38 - pitchShift));
    const bandH = h * (0.16 + (1 - pbr.clearcoatRoughness) * 0.16);
    const envGrad = ctx.createLinearGradient(0, bandY - bandH, 0, bandY + bandH);
    envGrad.addColorStop(0, rgbaFromHex(light.skyTop, 0.0));
    envGrad.addColorStop(0.24, rgbaFromHex(light.skyTop, (0.14 + cc * 0.14) * light.intensity));
    envGrad.addColorStop(
      0.47,
      rgbaFromHex(light.specColor, (0.3 + cc * 0.28) * light.intensity)
    );
    envGrad.addColorStop(0.55, rgbaFromHex(light.skyHorizon, (0.2 + cc * 0.14) * light.intensity));
    envGrad.addColorStop(0.8, rgbaFromHex(light.bounceColor, 0.12));
    envGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.globalAlpha = 1;
    ctx.fillStyle = envGrad;
    ctx.fillRect(xMin, bandY - bandH, w, bandH * 2);

    // Secondary crisp clearcoat diagonal sheen ribbon (lacquer depth reflection)
    const ribbonShift = Math.sin(vehicleAngle * 1.8) * w * 0.22;
    const ribX = xMin + w * 0.42 - ribbonShift;
    const ribGrad = ctx.createLinearGradient(ribX - w * 0.14, yMin, ribX + w * 0.14, yMax);
    ribGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
    ribGrad.addColorStop(0.45, rgbaFromHex(light.specColor, Math.min(0.38, cc * 0.34 * light.intensity)));
    ribGrad.addColorStop(0.55, rgbaFromHex(light.rimColor, Math.min(0.26, cc * 0.22 * light.intensity)));
    ribGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = ribGrad;
    ctx.fillRect(xMin, yMin, w, h);
  }

  // 3. Moving directional GGX-style dual-lobe specular glint aligned to sun/moon angle & vehicle tilt
  const lightOffset = Math.sin(vehicleAngle - Math.atan2(light.sunDirY, light.sunDirX) * 0.25);
  const specCenterX = xMin + w * Math.max(0.18, Math.min(0.85, 0.56 - lightOffset * 0.35));
  const specR = Math.max(w, h) * (0.24 + pbr.roughness * 0.34);
  const specGrad = ctx.createRadialGradient(
    specCenterX,
    yMin + h * 0.12,
    0.03,
    specCenterX,
    yMin + h * 0.22,
    specR
  );
  specGrad.addColorStop(
    0,
    rgbaFromHex(light.specColor, Math.min(0.74, (0.26 + cc * 0.42) * light.intensity))
  );
  specGrad.addColorStop(0.38, rgbaFromHex(light.specColor, 0.14 * light.intensity));
  specGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = specGrad;
  ctx.fillRect(xMin, yMin, w, h);

  // 4. Lower-edge environment bounce (volcano lava glow / desert sand bounce / arctic ice glow)
  const bounceStrength = light.emissiveStrength > 0 ? 0.36 : 0.18;
  const bounceGrad = ctx.createLinearGradient(0, yMax - h * 0.32, 0, yMax);
  bounceGrad.addColorStop(0, 'rgba(0, 0, 0, 0)');
  bounceGrad.addColorStop(1, rgbaFromHex(light.bounceColor, bounceStrength));
  ctx.fillStyle = bounceGrad;
  ctx.fillRect(xMin, yMax - h * 0.32, w, h * 0.32);

  // 5. Crisp Fresnel rim glow on top silhouette
  if (pbr.fresnel > 0.2) {
    const rimGrad = ctx.createLinearGradient(0, yMin, 0, yMin + h * 0.22);
    rimGrad.addColorStop(0, rgbaFromHex(light.rimColor, pbr.fresnel * 0.42 * light.intensity));
    rimGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = rimGrad;
    ctx.fillRect(xMin, yMin, w, h * 0.22);
  }

  ctx.restore();
}

/** Realistic PBR glass gradient reflecting actual stage sky, sun glint & dark cabin depth */
export function createPbrGlassGradient(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  light: PbrLightState
): CanvasGradient {
  const g = ctx.createLinearGradient(x1, y1, x2, y2);
  g.addColorStop(0, rgbaFromHex(light.specColor, 0.72 * light.intensity + 0.12));
  g.addColorStop(0.28, rgbaFromHex(light.skyHorizon, 0.38 * light.intensity + 0.1));
  g.addColorStop(0.55, 'rgba(15, 23, 42, 0.9)');
  g.addColorStop(1, 'rgba(2, 6, 23, 0.96)');
  return g;
}

/** Brushed chrome / machined aluminum gradient for exhausts, cannons, roll cages & spokes */
export function createPbrMetalGradient(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  light: PbrLightState,
  tintHex = '#CBD5E1'
): CanvasGradient {
  const g = ctx.createLinearGradient(x1, y1, x2, y2);
  g.addColorStop(0, mixColorHex(tintHex, light.specColor, 0.65 * light.intensity));
  g.addColorStop(0.32, mixColorHex(tintHex, '#F8FAFC', 0.25));
  g.addColorStop(0.52, mixColorHex(tintHex, light.ambientShadowColor, 0.38));
  g.addColorStop(0.76, mixColorHex(tintHex, light.skyHorizon, 0.28 * light.intensity));
  g.addColorStop(1, mixColorHex(tintHex, '#020617', 0.56));
  return g;
}

/** Draws subtle machined rivets along armored plates or off-road panels */
export function drawPbrRivets(
  ctx: CanvasRenderingContext2D,
  points: Array<[number, number]>,
  radius = 0.03
): void {
  for (let i = 0; i < points.length; i++) {
    const [rx, ry] = points[i];
    ctx.fillStyle = 'rgba(2, 6, 23, 0.55)';
    ctx.beginPath();
    ctx.arc(rx + radius * 0.28, ry + radius * 0.28, radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(226, 232, 240, 0.68)';
    ctx.beginPath();
    ctx.arc(rx, ry, radius * 0.85, 0, Math.PI * 2);
    ctx.fill();
  }
}
