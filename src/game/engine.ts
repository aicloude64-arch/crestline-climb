import { SoundEngine } from './audio';
import { DEFAULT_CUSTOMIZATIONS, STAGES, VEHICLES } from './catalog';
import {
  GHOST_SAMPLE_INTERVAL,
  loadGhost,
  saveGhostIfBest,
  sampleGhostAtTime,
} from './ghost';
import { triggerHaptic } from './haptics';
import { ParticleSystem } from './particles';
import { PickupItem, TerrainObstacle, TerrainProp, TerrainSystem } from './terrain';
import {
  applyPbrSurfaceLayers,
  buildPbrLightState,
  createPbrBodyFill,
  createPbrGlassGradient,
  createPbrMetalGradient,
  drawPbrRivets,
  mixColorHex,
  PbrLightState,
  PbrTextureCache,
  rgbaFromHex,
  STAGE_PBR,
  VEHICLE_PBR,
} from './pbrMaterials';
import {
  CrashReason,
  GameState,
  GhostRecording,
  GhostSample,
  HudSnapshot,
  RunSummary,
  StageId,
  StageSpec,
  UpgradeLevels,
  VehicleCustomization,
  VehicleId,
  VehicleSpec,
} from './types';

interface WheelSim {
  contact: boolean;
  compression: number;
  spinAngle: number;
  worldX: number;
  worldY: number;
  skidIntensity: number;
}

export interface EngineCallbacks {
  onHudUpdate: (hud: HudSnapshot) => void;
  onGameOver: (summary: RunSummary) => void;
}

function lerpChannel(a: number, b: number, t: number): number {
  return Math.round(a + (b - a) * t);
}

function parseHex(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean.length === 3 ? clean.replace(/(.)/g, '$1$1') : clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function lerpHex(hexA: string, hexB: string, t: number): string {
  const clamped = Math.max(0, Math.min(1, t));
  const [r1, g1, b1] = parseHex(hexA);
  const [r2, g2, b2] = parseHex(hexB);
  return `rgb(${lerpChannel(r1, r2, clamped)}, ${lerpChannel(g1, g2, clamped)}, ${lerpChannel(b1, b2, clamped)})`;
}

export class HillClimbEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private sound: SoundEngine;
  private callbacks: EngineCallbacks;

  private terrain: TerrainSystem;
  private particles: ParticleSystem;
  private pbr: PbrTextureCache;
  private pbrLight: PbrLightState;
  private vehicleWetness = 0;

  private state: GameState = 'TITLE_MENU';
  private stageId: StageId = 'countryside';
  private vehicleId: VehicleId = 'jeep';
  private stage: StageSpec = STAGES.countryside;
  private vehicle: VehicleSpec = VEHICLES.jeep;
  private upgrades: UpgradeLevels = { engine: 1, suspension: 1, tires: 1, fuel: 1 };
  private customization: VehicleCustomization = { ...DEFAULT_CUSTOMIZATIONS.jeep };
  private bestDistance = 0;
  private totalBankCoins = 0;
  private hapticsEnabled = true;
  private ghostEnabled = true;

  // Physics state (world meters, +Y up)
  private x = 4;
  private y = 1.2;
  private vx = 0;
  private vy = 0;
  private angle = 0;
  private angVel = 0;
  private wheels: [WheelSim, WheelSim] = [
    { contact: false, compression: 0, spinAngle: 0, worldX: 0, worldY: 0, skidIntensity: 0 },
    { contact: false, compression: 0, spinAngle: 0, worldX: 0, worldY: 0, skidIntensity: 0 },
  ];

  // Run counters
  private runTime = 0;
  private fuel = 100;
  private maxFuel = 100;
  private maxDistance = 0;
  private pickupCoins = 0;
  private stuntCoins = 0;
  private milestoneCoins = 0;
  private flipsCount = 0;
  private backflipsCount = 0;
  private maxAirSeconds = 0;
  private totalAirSeconds = 0;
  private totalAirDistance = 0;
  private wheeliesCount = 0;
  private fuelCansCount = 0;
  private nextMilestone = 200;

  // Stunt & Combo Multiplier tracking
  private airTime = 0;
  private airAngleAccum = 0;
  private wheelieTime = 0;
  private wheelieTickTimer = 0;
  private comboStep = 0; // 0 => x1, 1 => x2, 2 => x3
  private comboTimer = 0;
  private readonly comboDuration = 4.2;
  private maxComboReached = 1;

  // Power-ups & Obstacles
  private magnetTimer = 0;
  private readonly magnetMaxDuration = 9.0;
  private hasShield = false;
  private shieldGraceTimer = 0;
  private inMud = false;

  // Ghost recording & playback
  private activeGhost: GhostRecording | null = null;
  private ghostSamples: GhostSample[] = [];
  private ghostSampleTimer = 0;
  private ghostDeltaMeters: number | null = null;

  // Crash / end state timers
  private crashed = false;
  private crashReason: CrashReason = 'NECK_FLIP';
  private endDelayTimer = 0;
  private outOfFuelStoppedTimer = 0;
  private hitstopTimer = 0;

  // Camera
  private camX = 4;
  private camY = 2;
  private camZoom = 1;
  private shakeMag = 0;

  // Inputs
  private gasHeld = false;
  private brakeHeld = false;
  private liftHeld = false;
  private liftQueued = false;
  private liftCooldown = 0;
  private readonly liftMaxCooldown = 2.0;
  private nitroHeld = false;
  private nitroQueued = false;
  private nitroActiveTimer = 0;
  private nitroCooldownTimer = 0;
  private nitroPendingCooldown = false;
  private readonly nitroDuration = 2.4;
  private readonly nitroMaxCooldown = 5.5;
  private nitroFlameTimer = 0;

  // Loop
  private rafId: number | null = null;
  private lastTimestamp = 0;
  private physicsAccumulator = 0;
  private hudEmitTimer = 0;
  private exhaustTimer = 0;
  private clockTime = 0;

  // Starfield & dynamic weather particle pool
  private stars: Array<{ x: number; y: number; r: number; twinkle: number }> = [];
  private weatherParticles: Array<{
    nx: number;
    ny: number;
    depth: number;
    size: number;
    speed: number;
    phase: number;
    alpha: number;
  }> = [];
  private lastCamXWeather = 4;

  constructor(canvas: HTMLCanvasElement, sound: SoundEngine, callbacks: EngineCallbacks) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Could not initialize 2D canvas context');
    }
    this.ctx = context;
    this.sound = sound;
    this.callbacks = callbacks;

    this.terrain = new TerrainSystem(this.stageId);
    this.particles = new ParticleSystem();
    this.pbr = new PbrTextureCache(context);
    this.pbrLight = buildPbrLightState(
      this.stage,
      { nightFactor: 0, sunsetFactor: 0, headlightPower: 0 },
      0
    );

    for (let i = 0; i < 90; i++) {
      this.stars.push({
        x: (((Math.sin(i * 91.7) * 43758.5) % 1) + 1) % 1,
        y: ((((Math.cos(i * 47.3) * 29183.1) % 1) + 1) % 1) * 0.68,
        r: 0.7 + (i % 3) * 0.55,
        twinkle: i * 0.7,
      });
    }

    for (let i = 0; i < 110; i++) {
      const h1 = (((Math.sin(i * 127.1 + 31.7) * 43758.5) % 1) + 1) % 1;
      const h2 = (((Math.cos(i * 269.5 + 183.3) * 29183.1) % 1) + 1) % 1;
      const h3 = (((Math.sin(i * 419.2 + 71.1) * 19283.7) % 1) + 1) % 1;
      this.weatherParticles.push({
        nx: h1,
        ny: h2,
        depth: 0.35 + h3 * 0.65,
        size: 0.4 + ((i * 17) % 10) * 0.08,
        speed: 0.78 + h3 * 0.52,
        phase: h1 * Math.PI * 2 + i * 0.37,
        alpha: 0.35 + h3 * 0.5,
      });
    }

    this.resetWorld();
  }

  public configure(params: {
    stageId: StageId;
    vehicleId: VehicleId;
    upgrades: UpgradeLevels;
    customization?: VehicleCustomization;
    bestDistance: number;
    totalCoins: number;
    hapticsEnabled?: boolean;
    ghostEnabled?: boolean;
  }): void {
    const stageChanged = this.stageId !== params.stageId;
    this.stageId = params.stageId;
    this.vehicleId = params.vehicleId;
    this.upgrades = { ...params.upgrades };
    this.customization = params.customization
      ? { ...params.customization }
      : { ...DEFAULT_CUSTOMIZATIONS[this.vehicleId] };
    this.bestDistance = params.bestDistance;
    this.totalBankCoins = params.totalCoins;
    if (params.hapticsEnabled !== undefined) this.hapticsEnabled = params.hapticsEnabled;
    if (params.ghostEnabled !== undefined) this.ghostEnabled = params.ghostEnabled;

    this.stage = STAGES[this.stageId];
    this.vehicle = VEHICLES[this.vehicleId];
    this.sound.setVehicleProfile(this.vehicleId);

    if (stageChanged || this.state === 'TITLE_MENU') {
      this.terrain.reset(this.stageId);
      this.activeGhost = loadGhost(this.stageId);
      if (this.state === 'TITLE_MENU') {
        this.resetWorld();
      }
    }
  }

  public reloadGhost(): void {
    this.activeGhost = loadGhost(this.stageId);
  }

  public setInputs(gas: boolean, brake: boolean): void {
    this.gasHeld = gas;
    this.brakeHeld = brake;
  }

  public setLiftHeld(held: boolean): void {
    if (held && !this.liftHeld) {
      this.liftQueued = true;
    }
    this.liftHeld = held;
  }

  public triggerLift(): void {
    this.liftQueued = true;
  }

  public setNitroHeld(held: boolean): void {
    if (held && !this.nitroHeld) {
      this.nitroQueued = true;
    }
    this.nitroHeld = held;
  }

  public triggerNitro(): void {
    this.nitroQueued = true;
  }

  public startRun(): void {
    this.state = 'PLAYING';
    this.activeGhost = loadGhost(this.stageId);
    this.resetWorld();
    this.sound.unlock();
    this.sound.startEngine();
    this.sound.startMusic();
    this.emitHud();
  }

  public setState(nextState: GameState): void {
    this.state = nextState;
    if (nextState === 'PLAYING') {
      this.sound.unlock();
      this.sound.startEngine();
      this.sound.startMusic();
    } else {
      this.sound.stopEngine();
      this.sound.stopMusic();
    }
    if (nextState === 'TITLE_MENU') {
      this.gasHeld = false;
      this.brakeHeld = false;
      this.liftHeld = false;
      this.liftQueued = false;
      this.nitroHeld = false;
      this.nitroQueued = false;
      this.resetWorld();
    }
  }

  public getState(): GameState {
    return this.state;
  }

  public startLoop(): void {
    if (this.rafId !== null) return;
    this.lastTimestamp = performance.now();
    const tick = (now: number) => {
      const rawDt = (now - this.lastTimestamp) / 1000;
      this.lastTimestamp = now;
      const dt = Math.min(Math.max(rawDt, 0), 0.05);

      this.update(dt);
      this.render();

      this.rafId = window.requestAnimationFrame(tick);
    };
    this.rafId = window.requestAnimationFrame(tick);
  }

  public destroy(): void {
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.sound.stopEngine();
    this.sound.stopMusic();
  }

  public resize(width: number, height: number, dpr: number): void {
    const targetW = Math.max(1, Math.floor(width * dpr));
    const targetH = Math.max(1, Math.floor(height * dpr));
    if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
    }
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  private resetWorld(): void {
    this.terrain.reset(this.stageId);
    this.particles.clear();

    this.x = 4;
    const h0 = this.terrain.getHeight(this.x);
    this.y = h0 + this.vehicle.wheelRadius + this.vehicle.suspensionRest * 0.78;
    this.vx = 0;
    this.vy = 0;
    this.angle = 0;
    this.angVel = 0;

    this.maxFuel = this.vehicle.fuelCapacity * (1 + (this.upgrades.fuel - 1) * 0.14);
    this.fuel = this.maxFuel;

    this.runTime = 0;
    this.maxDistance = 0;
    this.pickupCoins = 0;
    this.stuntCoins = 0;
    this.milestoneCoins = 0;
    this.flipsCount = 0;
    this.backflipsCount = 0;
    this.maxAirSeconds = 0;
    this.totalAirSeconds = 0;
    this.totalAirDistance = 0;
    this.wheeliesCount = 0;
    this.fuelCansCount = 0;
    this.nextMilestone = 200;

    this.airTime = 0;
    this.airAngleAccum = 0;
    this.wheelieTime = 0;
    this.wheelieTickTimer = 0;
    this.comboStep = 0;
    this.comboTimer = 0;
    this.maxComboReached = 1;

    this.magnetTimer = 0;
    this.hasShield = false;
    this.shieldGraceTimer = 0;
    this.inMud = false;

    this.ghostSamples = [{ x: this.x, y: this.y, a: this.angle }];
    this.ghostSampleTimer = 0;
    this.ghostDeltaMeters = null;

    this.crashed = false;
    this.endDelayTimer = 0;
    this.outOfFuelStoppedTimer = 0;
    this.hitstopTimer = 0;
    this.liftCooldown = 0;
    this.liftQueued = false;
    this.nitroActiveTimer = 0;
    this.nitroCooldownTimer = 0;
    this.nitroQueued = false;
    this.nitroPendingCooldown = false;
    this.nitroFlameTimer = 0;

    this.camX = this.x + 5;
    this.camY = this.y + 1.2;
    this.lastCamXWeather = this.camX;
    this.camZoom = 1;
    this.shakeMag = 0;
    this.physicsAccumulator = 0;
    this.hudEmitTimer = 0;

    this.syncWheelPositions();
  }

  private getLightingState(): {
    nightFactor: number;
    sunsetFactor: number;
    headlightPower: number;
    label: string;
  } {
    if (this.stage.id === 'moon') {
      return { nightFactor: 1, sunsetFactor: 0, headlightPower: 0.9, label: 'Lunar Night' };
    }
    if (this.state === 'TITLE_MENU') {
      return { nightFactor: 0, sunsetFactor: 0, headlightPower: 0, label: 'Day' };
    }
    const cycleDist = Math.max(0, this.x - 4) % 440;
    const p = cycleDist / 440;
    // Day: 0..0.40 -> Sunset: 0.40..0.56 -> Night: 0.56..0.84 -> Dawn: 0.84..1.0
    let night = 0;
    let sunset = 0;
    let label = 'Day';

    if (p < 0.4) {
      night = 0;
      sunset = 0;
      label = 'Day';
    } else if (p < 0.56) {
      const t = (p - 0.4) / 0.16;
      sunset = Math.sin(t * Math.PI);
      night = t;
      label = 'Sunset';
    } else if (p < 0.84) {
      night = 1;
      sunset = 0;
      label = 'Night';
    } else {
      const t = (p - 0.84) / 0.16;
      sunset = Math.sin(t * Math.PI) * 0.7;
      night = 1 - t;
      label = 'Dawn';
    }

    const headlightPower = Math.max(0, Math.min(1, night * 1.15 + sunset * 0.35));
    return { nightFactor: night, sunsetFactor: sunset, headlightPower, label };
  }

  private bumpCombo(): number {
    this.comboStep = Math.min(2, this.comboStep + 1);
    this.comboTimer = this.comboDuration;
    const mult = this.comboStep + 1;
    if (mult > this.maxComboReached) {
      this.maxComboReached = mult;
    }
    return mult;
  }

  private getActiveComboMultiplier(): number {
    return this.comboTimer > 0 ? this.comboStep + 1 : 1;
  }

  private update(dt: number): void {
    this.clockTime += dt;

    if (this.state === 'PAUSED' || this.state === 'GAME_OVER') {
      return;
    }

    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      this.shakeMag = Math.max(0, this.shakeMag - dt * 1.4);
      return;
    }

    this.terrain.tickObstacles(dt);

    const fixedStep = 1 / 120;
    this.physicsAccumulator += dt;
    let steps = 0;
    while (this.physicsAccumulator >= fixedStep && steps < 8) {
      this.stepPhysics(fixedStep);
      this.physicsAccumulator -= fixedStep;
      steps++;
    }

    this.particles.update(dt, this.stage.gravity);
    this.shakeMag = Math.max(0, this.shakeMag - dt * 2.2);
    const targetWet = this.stage.weather === 'rain' ? 0.45 : this.inMud ? 0.65 : 0;
    this.vehicleWetness += (targetWet - this.vehicleWetness) * (1 - Math.exp(-3.2 * dt));

    const nitroCamExtra = this.nitroActiveTimer > 0 ? 2.2 : 0;
    const lookAhead =
      this.state === 'TITLE_MENU'
        ? 3.5
        : Math.max(2.5, Math.min(11.5, this.vx * 0.36 + 3.2 + nitroCamExtra));
    const targetCamX = this.x + lookAhead;
    const terrainUnder = this.terrain.getHeight(this.x);
    const heightAboveGround = Math.max(0, this.y - terrainUnder);
    const targetCamY = this.y * 0.68 + terrainUnder * 0.32 + 1.15;

    const camLerp = 1 - Math.exp(-7.5 * dt);
    this.camX += (targetCamX - this.camX) * camLerp;
    this.camY += (targetCamY - this.camY) * camLerp;

    const speedRatio = Math.min(1, Math.hypot(this.vx, this.vy) / 28);
    const airZoomOut = Math.min(0.18, heightAboveGround * 0.025);
    const targetZoom = Math.max(0.76, 1 - speedRatio * 0.11 - airZoomOut);
    this.camZoom += (targetZoom - this.camZoom) * (1 - Math.exp(-3.5 * dt));

    this.updateWeather(dt);

    if (this.state === 'PLAYING') {
      this.runTime += dt;
      this.ghostSampleTimer += dt;
      if (this.ghostSampleTimer >= GHOST_SAMPLE_INTERVAL && this.ghostSamples.length < 900) {
        this.ghostSampleTimer -= GHOST_SAMPLE_INTERVAL;
        this.ghostSamples.push({
          x: Number(this.x.toFixed(2)),
          y: Number(this.y.toFixed(2)),
          a: Number(this.angle.toFixed(3)),
        });
      }

      if (this.ghostEnabled && this.activeGhost) {
        const gSample = sampleGhostAtTime(this.activeGhost, this.runTime);
        this.ghostDeltaMeters = gSample ? Math.round(this.x - gSample.x) : null;
      } else {
        this.ghostDeltaMeters = null;
      }

      const nitroBurning = this.nitroActiveTimer > 0 && this.fuel > 0 && !this.crashed;
      const rpm = Math.min(
        1.35,
        Math.abs(this.vx) / this.vehicle.maxSpeed + (this.gasHeld || nitroBurning ? 0.24 : 0)
      );
      this.sound.updateEngine(
        rpm,
        this.gasHeld || this.brakeHeld || nitroBurning,
        this.fuel > 0 && !this.crashed,
        nitroBurning
      );

      this.hudEmitTimer += dt;
      if (this.hudEmitTimer >= 0.05) {
        this.hudEmitTimer = 0;
        this.emitHud();
      }
    }
  }

  private stepPhysics(dt: number): void {
    const isDemo = this.state === 'TITLE_MENU';

    let gas = this.gasHeld;
    let brake = this.brakeHeld;
    if (isDemo) {
      const targetSpeed = 10.5;
      const bothAir = !this.wheels[0].contact && !this.wheels[1].contact;
      if (bothAir) {
        gas = this.angle < -0.1;
        brake = this.angle > 0.12;
      } else {
        gas = this.vx < targetSpeed;
        brake = this.vx > targetSpeed + 4;
      }
      if (this.crashed || this.x > 400) {
        this.resetWorld();
        return;
      }
    }

    if (this.crashed) {
      this.vy -= this.stage.gravity * dt;
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      this.angle += this.angVel * dt;
      this.vx *= Math.pow(0.25, dt);
      this.angVel *= Math.pow(0.18, dt);

      const floorY = this.terrain.getHeight(this.x) + 0.4;
      if (this.y < floorY) {
        this.y = floorY;
        this.vy = Math.abs(this.vy) * 0.25;
      }

      this.syncWheelPositions();
      this.endDelayTimer += dt;
      if (this.endDelayTimer >= 0.62 && this.state === 'PLAYING') {
        this.finishRun(this.crashReason);
      }
      return;
    }

    if (!isDemo) {
      const efficiency = 1 - (this.upgrades.fuel - 1) * 0.065;
      const throttleDrain = gas || brake ? 1.38 : 0.72;
      this.fuel = Math.max(0, this.fuel - this.vehicle.fuelDrainRate * throttleDrain * efficiency * dt);

      if (this.comboTimer > 0) {
        this.comboTimer = Math.max(0, this.comboTimer - dt);
        if (this.comboTimer === 0) {
          this.comboStep = 0;
        }
      }
      if (this.magnetTimer > 0) {
        this.magnetTimer = Math.max(0, this.magnetTimer - dt);
      }
      if (this.shieldGraceTimer > 0) {
        this.shieldGraceTimer = Math.max(0, this.shieldGraceTimer - dt);
      }
    }

    const hasFuel = isDemo || this.fuel > 0;

    // Hydraulic Lift jump impulse
    if (!isDemo) {
      this.liftCooldown = Math.max(0, this.liftCooldown - dt);
      if (this.liftQueued) {
        this.liftQueued = false;
        if (this.liftCooldown <= 0 && hasFuel) {
          this.liftCooldown = this.liftMaxCooldown;
          this.fuel = Math.max(0, this.fuel - 2.0);
          const grounded = this.wheels[0].contact || this.wheels[1].contact;
          const gScale = Math.sqrt(this.stage.gravity / 12.6);
          const liftImpulse = (grounded ? 9.6 : 7.2) * gScale;
          this.vy = Math.max(this.vy + liftImpulse * 0.7, liftImpulse);
          this.vx += 1.8;
          this.angVel *= 0.65;
          this.shakeMag = Math.max(this.shakeMag, 0.2);
          this.sound.playLift();
          triggerHaptic(this.hapticsEnabled, 'land');
          this.particles.emitBurst(this.x - 0.8, this.y - 0.4, 8, '#38BDF8', 2.0, 5.5, 0.06, 0.13, 0.4);
          this.particles.emitBurst(this.x + 0.8, this.y - 0.4, 8, '#FACC15', 2.0, 5.5, 0.06, 0.13, 0.4);
          this.particles.addCallout('LIFT!', this.x, this.y + 1.9, '#38BDF8');
          this.emitHud();
        }
      }
    }

    // Nitro Boost
    let nitroActive = false;
    if (!isDemo) {
      if (this.nitroQueued) {
        this.nitroQueued = false;
        if (this.nitroActiveTimer <= 0 && this.nitroCooldownTimer <= 0 && hasFuel) {
          this.nitroActiveTimer = this.nitroDuration;
          this.nitroPendingCooldown = true;
          this.fuel = Math.max(0, this.fuel - 2.0);
          this.shakeMag = Math.max(this.shakeMag, 0.24);
          this.sound.playNitroIgnite();
          triggerHaptic(this.hapticsEnabled, 'nitro');
          const cA = Math.cos(this.angle);
          const sA = Math.sin(this.angle);
          this.particles.emitBurst(
            this.x - 1.3 * cA,
            this.y - 1.3 * sA,
            14,
            '#F97316',
            2.8,
            7.2,
            0.07,
            0.14,
            0.35
          );
          this.particles.emitBurst(
            this.x - 1.3 * cA,
            this.y - 1.3 * sA,
            8,
            '#38BDF8',
            2.2,
            5.5,
            0.05,
            0.1,
            0.25
          );
          this.particles.addCallout('NITRO!', this.x, this.y + 2.1, '#F97316');
          this.emitHud();
        }
      }

      if (this.nitroActiveTimer > 0) {
        if (hasFuel) {
          nitroActive = true;
          this.nitroActiveTimer = Math.max(0, this.nitroActiveTimer - dt);
        } else {
          this.nitroActiveTimer = 0;
        }
        if (this.nitroActiveTimer === 0 && this.nitroPendingCooldown) {
          this.nitroCooldownTimer = this.nitroMaxCooldown;
          this.nitroPendingCooldown = false;
        }
      } else if (this.nitroCooldownTimer > 0) {
        this.nitroCooldownTimer = Math.max(0, this.nitroCooldownTimer - dt);
      }
    }

    const engineMult = 1 + (this.upgrades.engine - 1) * 0.13;
    const suspMult = 1 + (this.upgrades.suspension - 1) * 0.11;
    const tireMult = 1 + (this.upgrades.tires - 1) * 0.12;

    const kSpring = this.vehicle.springK * suspMult;
    const cDamper = this.vehicle.damperC * (1 + (this.upgrades.suspension - 1) * 0.09);
    const maxSpd =
      this.vehicle.maxSpeed * (1 + (this.upgrades.engine - 1) * 0.08) * (nitroActive ? 1.48 : 1);
    const driveTorque = this.vehicle.baseTorque * engineMult * (nitroActive ? 1.85 : 1);
    const gripEff =
      this.vehicle.gripMultiplier * this.stage.gripFactor * tireMult * (nitroActive ? 1.28 : 1);

    let fxTotal = 0;
    let fyTotal = -this.stage.gravity;
    let torqueTotal = 0;

    const cosA = Math.cos(this.angle);
    const sinA = Math.sin(this.angle);
    const downX = sinA;
    const downY = -cosA;

    const offsets = [this.vehicle.rearOffset, this.vehicle.frontOffset];
    const prevContacts = [this.wheels[0].contact, this.wheels[1].contact];

    let anyMudContact = false;
    let touchedBridge: TerrainObstacle | null = null;
    let touchedRamp: TerrainObstacle | null = null;

    for (let i = 0; i < 2; i++) {
      const off = offsets[i];
      const w = this.wheels[i];
      const mx = this.x + off * cosA;
      const my = this.y + off * sinA;

      const wxDroop = mx + downX * this.vehicle.suspensionRest;
      const wyDroop = my + downY * this.vehicle.suspensionRest;

      const surf = this.terrain.getSlopeAndNormal(wxDroop);
      const minWheelY = surf.height + this.vehicle.wheelRadius / Math.max(0.45, surf.ny);

      if (wyDroop < minWheelY) {
        w.contact = true;
        const obs = this.terrain.getObstacleAt(wxDroop);
        if (obs?.kind === 'mud') anyMudContact = true;
        else if (obs?.kind === 'bridge') touchedBridge = obs;
        else if (obs?.kind === 'ramp') touchedRamp = obs;

        const pen = minWheelY - wyDroop;
        const comp = Math.min(
          this.vehicle.suspensionRest,
          pen * Math.max(0.42, Math.abs(cosA))
        );
        w.compression = comp;

        const rvx = -this.angVel * (off * sinA);
        const rvy = this.angVel * (off * cosA);
        const vmx = this.vx + rvx;
        const vmy = this.vy + rvy;

        const vNorm = vmx * surf.nx + vmy * surf.ny;
        let fSpring = Math.max(0, comp * kSpring - vNorm * cDamper);

        if (comp > this.vehicle.suspensionTravel) {
          const over = comp - this.vehicle.suspensionTravel;
          fSpring += over * kSpring * 3.8;
        }

        if (!prevContacts[i] && vNorm < -3.2 && !isDemo) {
          const impact = Math.min(1, Math.abs(vNorm) / 14);
          this.sound.playLand(impact);
          if (impact > 0.45) {
            triggerHaptic(this.hapticsEnabled, 'land');
          }
          if (impact > 0.25) {
            this.sound.playSuspensionSqueak(impact);
          }
          if (impact > 0.38) {
            this.shakeMag = Math.max(this.shakeMag, impact * 0.35);
          }
          this.particles.emitBurst(
            wxDroop,
            surf.height + 0.08,
            Math.round(4 + impact * 7),
            obs?.kind === 'mud'
              ? '#4E342E'
              : this.stage.id === 'arctic'
              ? '#E2E8F0'
              : this.stage.soilTop,
            1.2,
            4.5,
            0.06,
            0.14,
            0.7
          );
        } else if (!isDemo && comp > this.vehicle.suspensionTravel * 0.78 && vNorm < -2.4) {
          this.sound.playSuspensionSqueak(Math.min(1, comp / this.vehicle.suspensionRest));
        }

        const fNx = fSpring * surf.nx;
        const fNy = fSpring * surf.ny;
        fxTotal += fNx;
        fyTotal += fNy;

        const rx = off * cosA;
        const ry = off * sinA;
        torqueTotal += rx * fNy - ry * fNx;

        const vTan = this.vx * surf.tx + this.vy * surf.ty;
        const isDriven = i === 0 || this.vehicle.awd;
        const mudPenalty =
          obs?.kind === 'mud'
            ? Math.max(0.32, Math.min(0.95, this.vehicle.mudResistance + (this.upgrades.tires - 1) * 0.08))
            : 1;
        const maxTraction = Math.max(4.5, fSpring * 0.95) * gripEff * mudPenalty;

        let fTan = 0;
        w.skidIntensity = 0;

        if ((gas || nitroActive) && !brake && hasFuel && isDriven) {
          const effectiveMax = maxSpd * (obs?.kind === 'mud' ? 0.55 + mudPenalty * 0.4 : 1);
          const speedFactor = Math.max(0, 1 - Math.max(0, vTan) / effectiveMax);
          const wantedDrive =
            driveTorque * (0.35 + 0.65 * speedFactor) * (this.vehicle.awd ? 0.62 : 1.0);
          fTan = Math.min(maxTraction, wantedDrive);
          w.skidIntensity = Math.min(1, wantedDrive / Math.max(1, maxTraction));

          if (i === 0 && !this.vehicle.awd && !nitroActive) {
            torqueTotal += 3.1;
          }
        } else if (brake) {
          if (vTan > 0.55) {
            fTan = -Math.min(maxTraction * 1.15, 26);
            w.skidIntensity = 0.85;
          } else if (hasFuel && isDriven && vTan > -8.5) {
            fTan = -Math.min(maxTraction * 0.85, driveTorque * 0.55);
          }
        }

        // Rolling / mud viscous resistance
        const dragCoeff = obs?.kind === 'mud' ? 0.16 + (1 - mudPenalty) * 1.65 : 0.16;
        fTan -= vTan * dragCoeff;

        fxTotal += fTan * surf.tx;
        fyTotal += fTan * surf.ty;

        const wheelSpeed =
          (gas || nitroActive) && !brake && hasFuel && isDriven
            ? Math.max(vTan, vTan + 3.5 * w.skidIntensity)
            : vTan;
        w.spinAngle -= (wheelSpeed / this.vehicle.wheelRadius) * dt;

        if (
          !isDemo &&
          Math.abs(vTan) > 2.0 &&
          (obs?.kind === 'mud' || w.skidIntensity > 0.25 || Math.abs(vTan) > 8.5) &&
          Math.random() < (obs?.kind === 'mud' ? 0.52 : 0.34)
        ) {
          const dustCol =
            obs?.kind === 'mud'
              ? '#4E342E'
              : this.stage.id === 'arctic'
              ? '#E2E8F0'
              : this.stage.id === 'volcano'
              ? '#57534E'
              : this.stage.soilTop;
          // Volumetric swirling dust/mud/snow rooster-tail plume
          this.particles.spawnDustPlume(
            wxDroop - surf.tx * 0.32,
            surf.height + 0.14,
            -surf.tx * (1.8 + Math.random() * 2.8) + (Math.random() - 0.5) * 0.8,
            1.1 + Math.random() * 1.9,
            0.14 + Math.random() * 0.14,
            0.55 + Math.random() * 0.38,
            dustCol,
            0.18
          );
          if (obs?.kind === 'mud' || Math.random() < 0.45) {
            this.particles.spawn(
              wxDroop - surf.tx * 0.25,
              surf.height + 0.08,
              -surf.tx * (2 + Math.random() * 3.5) + (Math.random() - 0.5),
              1.4 + Math.random() * 2.4,
              0.05 + Math.random() * 0.055,
              0.28 + Math.random() * 0.2,
              dustCol,
              0.85
            );
          }
        }

        w.worldX = wxDroop;
        w.worldY = Math.max(minWheelY, wyDroop);
      } else {
        w.contact = false;
        w.compression = Math.max(0, w.compression - 4 * dt);
        w.skidIntensity = 0;
        w.worldX = wxDroop;
        w.worldY = wyDroop;
        if (gas && hasFuel && (i === 0 || this.vehicle.awd)) {
          w.spinAngle -= 16 * dt;
        }
      }
    }

    this.inMud = anyMudContact;

    // Obstacle triggers: Log bridge sag & Spring Ramp launch!
    if (touchedBridge) {
      touchedBridge.flexAmount = Math.min(0.32, Math.max(touchedBridge.flexAmount, 0.22));
    }
    if (touchedRamp && touchedRamp.boostCooldown <= 0 && !isDemo) {
      const rampEndMargin = touchedRamp.xEnd - 1.5;
      if (this.x >= rampEndMargin || this.vx > 5.5) {
        touchedRamp.boostCooldown = 0.85;
        const gScale = Math.sqrt(this.stage.gravity / 12.6);
        this.vy = Math.max(this.vy + 7.2 * gScale, 10.8 * gScale);
        this.vx += 3.2;
        this.shakeMag = Math.max(this.shakeMag, 0.28);
        this.sound.playSpring();
        triggerHaptic(this.hapticsEnabled, 'spring');
        this.particles.emitBurst(this.x, this.y - 0.5, 14, '#FB923C', 2.4, 6.2, 0.07, 0.14, 0.4);
        this.particles.addCallout('SPRING BOOST!', this.x, this.y + 2.0, '#FB923C');
      }
    }

    const bothAir = !this.wheels[0].contact && !this.wheels[1].contact;

    // Direct Nitro jet thruster
    if (nitroActive && !brake) {
      const gScale = 0.72 + 0.28 * (this.stage.gravity / 12.6);
      const boostAccel = 17.5 * gScale;
      const surf = this.terrain.getSlopeAndNormal(this.x);
      if (!bothAir) {
        fxTotal += surf.tx * boostAccel;
        fyTotal += surf.ty * boostAccel;
        if (surf.slope > 0.22 && sinA > 0.28 && !gas) {
          torqueTotal -= 1.6;
        }
      } else {
        fxTotal += (cosA * 0.82 + 0.18) * boostAccel * 0.82;
        fyTotal += sinA * boostAccel * 0.48;
      }
      this.shakeMag = Math.max(this.shakeMag, 0.055);

      this.nitroFlameTimer += dt;
      if (this.nitroFlameTimer >= 0.025) {
        this.nitroFlameTimer = 0;
        const tailX = this.x - 1.38 * cosA - 0.15 * sinA;
        const tailY = this.y - 1.38 * sinA + 0.15 * cosA;
        const hot = Math.random() < 0.38;
        this.particles.spawnFlame(
          tailX,
          tailY,
          -cosA * (5.5 + Math.random() * 4.2) + (Math.random() - 0.5) * 1.1,
          -sinA * (5.5 + Math.random() * 4.2) + (Math.random() - 0.5) * 1.1,
          hot ? 0.22 : 0.18,
          0.24 + Math.random() * 0.14,
          hot ? '#38BDF8' : Math.random() < 0.5 ? '#F97316' : '#FACC15'
        );
        if (Math.random() < 0.6) {
          this.particles.spawnVolumetricSmoke(
            tailX - cosA * 0.3,
            tailY - sinA * 0.3,
            -cosA * (2.6 + Math.random() * 2.0),
            -sinA * 1.4 + 0.9,
            0.16 + Math.random() * 0.1,
            0.55 + Math.random() * 0.35,
            '#CBD5E1',
            0.45,
            -0.16
          );
        }
      }
    }

    if (bothAir) {
      if (gas) {
        torqueTotal += this.vehicle.airPitchTorque;
      } else if (brake) {
        torqueTotal -= this.vehicle.airPitchTorque;
      }
      this.angVel *= Math.pow(0.55, dt);
    } else {
      this.angVel *= Math.pow(0.32, dt);
    }

    fxTotal -= this.vx * Math.abs(this.vx) * 0.0085;
    fyTotal -= this.vy * Math.abs(this.vy) * 0.006;

    this.vx += fxTotal * dt;
    this.vy += fyTotal * dt;
    this.x += this.vx * dt;
    this.y += this.vy * dt;

    this.angVel += (torqueTotal / this.vehicle.inertia) * dt;
    this.angVel = Math.max(-11, Math.min(11, this.angVel));
    this.angle += this.angVel * dt;

    if (this.x < -3) {
      this.x = -3;
      if (this.vx < 0) this.vx = 0;
    }

    this.exhaustTimer += dt;
    if (!isDemo && hasFuel && !nitroActive && this.exhaustTimer >= (gas ? 0.055 : 0.14)) {
      this.exhaustTimer = 0;
      const exX = this.x - 1.25 * cosA - 0.18 * sinA;
      const exY = this.y - 1.25 * sinA + 0.18 * cosA;
      const lowFuel = this.fuel < this.maxFuel * 0.25;
      this.particles.spawnVolumetricSmoke(
        exX,
        exY,
        -cosA * (gas ? 2.4 : 1.5) + (Math.random() - 0.5) * 0.45,
        -sinA * 1.0 + 0.75 + Math.random() * 0.45,
        gas ? 0.14 : 0.1,
        gas ? 0.65 : 0.52,
        lowFuel ? '#475569' : '#CBD5E1',
        lowFuel ? 0.25 : 0,
        -0.14
      );
    }

    const dist = Math.max(0, Math.floor(this.x - 4));
    if (dist > this.maxDistance) {
      this.maxDistance = dist;
    }

    if (!isDemo) {
      if (this.maxDistance >= this.nextMilestone) {
        const bonus = Math.round(20 + (this.nextMilestone / 200) * 10);
        this.milestoneCoins += bonus;
        this.particles.addCallout(
          `${this.nextMilestone}m REACHED!`,
          this.x,
          this.y + 2.4,
          '#38BDF8',
          `+${bonus} COINS`
        );
        this.sound.playStunt();
        this.nextMilestone += 200;
      }

      const moonStuntFactor = this.stage.id === 'moon' ? 0.6 : 1;

      // Stunt tracking with Combo Multiplier
      if (bothAir) {
        this.airTime += dt;
        this.airAngleAccum += this.angVel * dt;
        if (this.airTime >= 0.18) {
          this.totalAirSeconds += dt;
          if (this.vx > 0) {
            this.totalAirDistance += this.vx * dt;
          }
        }
      } else {
        if (this.airTime > 0.35 && Math.cos(this.angle) > 0.12) {
          const completedFlips = Math.floor((Math.abs(this.airAngleAccum) + 0.9) / (Math.PI * 2));
          if (completedFlips > 0) {
            const isBackflip = this.airAngleAccum > 0;
            const mult = this.bumpCombo();
            const flipBonus = Math.max(
              15,
              Math.round(completedFlips * 25 * mult * moonStuntFactor)
            );
            this.stuntCoins += flipBonus;
            this.flipsCount += completedFlips;
            if (isBackflip) {
              this.backflipsCount += completedFlips;
            }
            this.sound.playStunt();
            triggerHaptic(this.hapticsEnabled, 'flip');
            const baseLabel =
              completedFlips > 1
                ? `${completedFlips}X ${isBackflip ? 'BACKFLIP' : 'FRONTFLIP'}!`
                : isBackflip
                ? 'BACKFLIP!'
                : 'FRONTFLIP!';
            const label = mult > 1 ? `${baseLabel} x${mult}` : baseLabel;
            this.particles.addCallout(label, this.x, this.y + 2.6, '#FACC15', `+${flipBonus} COINS`);
            this.particles.emitBurst(this.x, this.y, 12, '#FACC15', 2, 6, 0.06, 0.12, 0.4);
          } else if (this.airTime >= 1.2) {
            const mult = this.bumpCombo();
            const airBonus = Math.max(
              8,
              Math.round(this.airTime * 10 * mult * moonStuntFactor)
            );
            this.stuntCoins += airBonus;
            this.sound.playStunt();
            const label =
              mult > 1
                ? `BIG AIR ${this.airTime.toFixed(1)}s · x${mult}`
                : `BIG AIR ${this.airTime.toFixed(1)}s`;
            this.particles.addCallout(label, this.x, this.y + 2.3, '#4ADE80', `+${airBonus} COINS`);
          }
          if (this.airTime >= 0.35) {
            const puffCount = Math.min(8, Math.round(3 + this.airTime * 2.4));
            const groundY = this.terrain.getHeight(this.x);
            const landCol =
              this.stage.id === 'arctic'
                ? '#E2E8F0'
                : this.stage.id === 'volcano'
                ? '#57534E'
                : this.stage.soilTop;
            for (let i = 0; i < puffCount; i++) {
              const side = i % 2 === 0 ? -1 : 1;
              this.particles.spawnDustPlume(
                this.x + side * (0.45 + Math.random() * 0.75),
                groundY + 0.14,
                side * (1.8 + Math.random() * 3.0),
                0.75 + Math.random() * 1.4,
                0.2 + Math.random() * 0.16,
                0.68 + Math.random() * 0.42,
                landCol,
                0.15
              );
            }
          }
          if (this.airTime > this.maxAirSeconds) {
            this.maxAirSeconds = this.airTime;
          }
        }
        this.airTime = 0;
        this.airAngleAccum = 0;
      }

      if (this.wheels[0].contact && !this.wheels[1].contact && this.vx > 2.4 && Math.sin(this.angle) > 0.18) {
        this.wheelieTime += dt;
        this.wheelieTickTimer += dt;
        if (this.wheelieTime >= 0.75 && this.wheelieTickTimer >= 0.75) {
          this.wheelieTickTimer = 0;
          const mult = this.getActiveComboMultiplier();
          this.comboTimer = Math.max(this.comboTimer, 2.8);
          const pts = Math.max(3, Math.round(5 * mult * moonStuntFactor));
          this.stuntCoins += pts;
          this.wheeliesCount += 1;
          this.particles.addCallout(
            mult > 1 ? `WHEELIE! x${mult}` : 'WHEELIE!',
            this.x - 0.5,
            this.y + 2.1,
            '#FB923C',
            `+${pts}`
          );
        }
      } else {
        this.wheelieTime = 0;
        this.wheelieTickTimer = 0;
      }

      // Coin Magnet attraction + Pickups
      this.checkPickups(dt);

      // Driver head / roof crash detection (or Shield Save!)
      this.checkCrash(cosA, sinA);

      if (this.fuel <= 0 && !this.crashed) {
        if (Math.hypot(this.vx, this.vy) < 0.75) {
          this.outOfFuelStoppedTimer += dt;
          if (this.outOfFuelStoppedTimer >= 1.25) {
            this.finishRun('OUT_OF_FUEL');
          }
        } else {
          this.outOfFuelStoppedTimer = 0;
        }
      }
    } else {
      this.checkCrash(cosA, sinA);
    }

    this.syncWheelPositions();
  }

  private syncWheelPositions(): void {
    const cosA = Math.cos(this.angle);
    const sinA = Math.sin(this.angle);
    const downX = sinA;
    const downY = -cosA;
    const offsets = [this.vehicle.rearOffset, this.vehicle.frontOffset];
    for (let i = 0; i < 2; i++) {
      const mx = this.x + offsets[i] * cosA;
      const my = this.y + offsets[i] * sinA;
      const stroke = this.vehicle.suspensionRest - this.wheels[i].compression;
      this.wheels[i].worldX = mx + downX * stroke;
      this.wheels[i].worldY = my + downY * stroke;
    }
  }

  private checkPickups(dt: number): void {
    const searchSpan = this.magnetTimer > 0 ? 12 : 3.2;
    const nearby = this.terrain.getPickupsInRange(this.x - searchSpan, this.x + searchSpan);
    for (const item of nearby) {
      if (item.collected) continue;
      const dx = this.x - item.x;
      const dy = this.y - item.y;
      const distSq = dx * dx + dy * dy;

      // Coin Magnet gently pulls coins smoothly toward chassis
      if (this.magnetTimer > 0 && item.kind === 'coin' && distSq > 1.4 && distSq <= 144) {
        const dist = Math.sqrt(distSq);
        const pull = (16 + Math.abs(this.vx)) * dt;
        item.x += (dx / dist) * pull;
        item.y += (dy / dist) * pull;
      }

      const pdx = item.x - this.x;
      const pdy = item.y - this.y;
      const hitRadius =
        item.kind === 'fuel'
          ? 1.9
          : item.kind === 'nitro' || item.kind === 'magnet' || item.kind === 'shield'
          ? 1.85
          : 1.7;

      if (pdx * pdx + pdy * pdy <= hitRadius * hitRadius) {
        item.collected = true;
        if (item.kind === 'coin') {
          this.pickupCoins += item.value;
          this.sound.playCoin();
          this.particles.emitBurst(item.x, item.y, 7, '#FACC15', 1.5, 4.5, 0.05, 0.1, 0.5);
          this.particles.addCallout(`+${item.value}`, item.x, item.y + 0.5, '#FDE047');
        } else if (item.kind === 'nitro') {
          this.pickupCoins += item.value;
          this.sound.playNitroIgnite();
          triggerHaptic(this.hapticsEnabled, 'nitro');
          this.particles.emitBurst(item.x, item.y, 12, '#F97316', 2.0, 5.8, 0.06, 0.12, 0.45);
          this.particles.emitBurst(item.x, item.y, 8, '#38BDF8', 1.6, 4.8, 0.05, 0.1, 0.35);
          if (this.nitroActiveTimer > 0) {
            this.nitroActiveTimer = Math.min(3.4, this.nitroActiveTimer + 1.4);
            this.particles.addCallout('NITRO +1.4s!', item.x, item.y + 0.85, '#F97316', `+${item.value} COINS`);
          } else if (this.nitroCooldownTimer > 0) {
            this.nitroCooldownTimer = 0;
            this.particles.addCallout('NITRO READY!', item.x, item.y + 0.85, '#FACC15', `+${item.value} COINS`);
          } else {
            this.nitroActiveTimer = 2.0;
            this.nitroPendingCooldown = false;
            this.particles.addCallout('NITRO SURGE!', item.x, item.y + 0.85, '#F97316', `+${item.value} COINS`);
          }
        } else if (item.kind === 'magnet') {
          this.pickupCoins += item.value;
          this.magnetTimer = this.magnetMaxDuration;
          this.sound.playPowerup('magnet');
          triggerHaptic(this.hapticsEnabled, 'powerup');
          this.particles.emitBurst(item.x, item.y, 12, '#38BDF8', 2.0, 5.5, 0.06, 0.12, 0.45);
          this.particles.addCallout('COIN MAGNET!', item.x, item.y + 0.9, '#38BDF8', `+${item.value} COINS`);
        } else if (item.kind === 'shield') {
          this.pickupCoins += item.value;
          this.hasShield = true;
          this.sound.playPowerup('shield');
          triggerHaptic(this.hapticsEnabled, 'powerup');
          this.particles.emitBurst(item.x, item.y, 12, '#34D399', 2.0, 5.5, 0.06, 0.12, 0.45);
          this.particles.addCallout('ROLL-CAGE SHIELD!', item.x, item.y + 0.9, '#34D399', `+${item.value} COINS`);
        } else {
          this.fuel = this.maxFuel;
          this.fuelCansCount += 1;
          this.outOfFuelStoppedTimer = 0;
          this.sound.playFuel();
          triggerHaptic(this.hapticsEnabled, 'powerup');
          this.particles.emitBurst(item.x, item.y, 12, '#EF4444', 1.8, 5.2, 0.06, 0.13, 0.45);
          this.particles.addCallout('FUEL FULL!', item.x, item.y + 0.8, '#F87171');
        }
        this.emitHud();
      }
    }
  }

  private checkCrash(cosA: number, sinA: number): void {
    if (this.shieldGraceTimer > 0) return;

    const headX = this.x + this.vehicle.headOffsetX * cosA - this.vehicle.headOffsetY * sinA;
    const headY = this.y + this.vehicle.headOffsetX * sinA + this.vehicle.headOffsetY * cosA;
    const groundAtHead = this.terrain.getHeight(headX);

    let impactPt: { x: number; y: number } | null = null;
    if (cosA < 0.22 && headY - 0.24 <= groundAtHead) {
      impactPt = { x: headX, y: groundAtHead };
    } else if (cosA < -0.15) {
      const roofX = this.x + 0.55 * cosA - this.vehicle.roofHeight * sinA;
      const roofY = this.y + 0.55 * sinA + this.vehicle.roofHeight * cosA;
      if (roofY - 0.15 <= this.terrain.getHeight(roofX)) {
        impactPt = { x: roofX, y: roofY };
      }
    }

    if (!impactPt) return;

    // Absorb crash if Roll-Cage Shield is active!
    if (this.state === 'PLAYING' && this.hasShield) {
      this.hasShield = false;
      this.shieldGraceTimer = 1.45;
      this.y = this.terrain.getHeight(this.x) + this.vehicle.wheelRadius + this.vehicle.suspensionRest + 0.55;
      this.vy = 8.4;
      this.angle *= 0.22;
      this.angVel = 0;
      this.shakeMag = Math.max(this.shakeMag, 0.42);
      this.sound.playShieldBreak();
      triggerHaptic(this.hapticsEnabled, 'shield');
      this.particles.emitBurst(impactPt.x, impactPt.y + 0.3, 18, '#34D399', 2.4, 7.5, 0.06, 0.14, 0.55);
      this.particles.addCallout('SHIELD SAVE!', this.x, this.y + 2.2, '#34D399');
      this.emitHud();
      return;
    }

    this.triggerCrash('NECK_FLIP', impactPt.x, impactPt.y);
  }

  private triggerCrash(reason: CrashReason, impactX: number, impactY: number): void {
    if (this.crashed) return;
    this.crashed = true;
    this.crashReason = reason;
    this.endDelayTimer = 0;

    if (this.state === 'PLAYING') {
      this.hitstopTimer = 0.065;
      this.shakeMag = 0.72;
      this.sound.stopEngine();
      this.sound.stopMusic();
      this.sound.playCrash();
      triggerHaptic(this.hapticsEnabled, 'crash');
      this.particles.emitCrashPlume(impactX, impactY, this.stage.soilTop);
      this.particles.addCallout('DRIVER DOWN!', impactX, impactY + 1.4, '#F87171');
      this.emitHud();
    }
  }

  private finishRun(reason: CrashReason): void {
    this.state = 'GAME_OVER';
    this.sound.stopEngine();
    this.sound.stopMusic();
    const totalEarned = this.pickupCoins + this.stuntCoins + this.milestoneCoins;
    const isNewRecord = this.maxDistance > this.bestDistance;
    if (isNewRecord) {
      this.bestDistance = this.maxDistance;
    }
    this.totalBankCoins += totalEarned;

    // Save local ghost recording if it beat the previous ghost distance
    if (this.ghostSamples.length >= 2) {
      const saved = saveGhostIfBest({
        stageId: this.stageId,
        vehicleId: this.vehicleId,
        distance: this.maxDistance,
        recordedAt: Date.now(),
        sampleInterval: GHOST_SAMPLE_INTERVAL,
        samples: this.ghostSamples,
      });
      if (saved) {
        this.activeGhost = loadGhost(this.stageId);
      }
    }

    this.emitHud();

    this.callbacks.onGameOver({
      stageId: this.stageId,
      vehicleId: this.vehicleId,
      distance: this.maxDistance,
      bestDistance: this.bestDistance,
      isNewRecord,
      pickupCoins: this.pickupCoins,
      stuntCoins: this.stuntCoins,
      milestoneCoins: this.milestoneCoins,
      totalEarned,
      flips: this.flipsCount,
      backflips: this.backflipsCount,
      maxAirSeconds: Number(this.maxAirSeconds.toFixed(1)),
      airtimeSeconds: Number(this.totalAirSeconds.toFixed(1)),
      airtimeDistance: Math.round(this.totalAirDistance),
      wheelies: this.wheeliesCount,
      fuelCans: this.fuelCansCount,
      maxCombo: this.maxComboReached,
      reason,
    });
  }

  private emitHud(): void {
    const runCoins = this.pickupCoins + this.stuntCoins + this.milestoneCoins;
    const speedKmh = Math.round(Math.hypot(this.vx, this.vy) * 3.6);
    const fuelRatio = this.maxFuel > 0 ? Math.max(0, Math.min(1, this.fuel / this.maxFuel)) : 0;
    const nitroActive = this.nitroActiveTimer > 0 && this.fuel > 0 && !this.crashed;
    const rpmRatio = Math.min(
      1.35,
      Math.abs(this.vx) / this.vehicle.maxSpeed + (this.gasHeld || nitroActive ? 0.25 : 0)
    );
    const nitroBoostRatio = nitroActive
      ? Math.max(0, Math.min(1, this.nitroActiveTimer / this.nitroDuration))
      : 0;
    const nitroCharge = nitroActive
      ? nitroBoostRatio
      : Math.max(0, Math.min(1, 1 - this.nitroCooldownTimer / this.nitroMaxCooldown));

    const lighting = this.getLightingState();

    this.callbacks.onHudUpdate({
      distance: this.maxDistance,
      bestDistance: this.bestDistance,
      speedKmh,
      fuelRatio,
      runCoins,
      totalCoins: this.totalBankCoins + runCoins,
      stuntBonus: this.stuntCoins,
      flipsCount: this.flipsCount,
      rpmRatio,
      airtimeActive: this.airTime > 0.35,
      wheelieActive: this.wheelieTime > 0.55,
      lowFuel: fuelRatio < 0.25,
      gasHeld: this.gasHeld,
      brakeHeld: this.brakeHeld,
      liftCharge: Math.max(0, Math.min(1, 1 - this.liftCooldown / this.liftMaxCooldown)),
      liftReady: this.liftCooldown <= 0 && this.fuel > 0,
      liftHeld: this.liftHeld,
      nitroActive,
      nitroReady: !nitroActive && this.nitroCooldownTimer <= 0 && this.fuel > 0,
      nitroCharge,
      nitroBoostRatio,
      nitroCooldownSeconds: nitroActive
        ? Number(this.nitroActiveTimer.toFixed(1))
        : Number(this.nitroCooldownTimer.toFixed(1)),
      comboMultiplier: this.getActiveComboMultiplier(),
      comboTimerRatio:
        this.comboTimer > 0 ? Math.max(0, Math.min(1, this.comboTimer / this.comboDuration)) : 0,
      magnetSeconds: Number(this.magnetTimer.toFixed(1)),
      hasShield: this.hasShield,
      inMud: this.inMud,
      headlightsOn: lighting.headlightPower > 0.22,
      timeOfDayLabel: lighting.label,
      ghostDeltaMeters: this.ghostDeltaMeters,
    });
  }

  // ==================== RENDERING ====================

  private render(): void {
    const ctx = this.ctx;
    const width = this.canvas.clientWidth || window.innerWidth;
    const height = this.canvas.clientHeight || window.innerHeight;

    const basePPM = Math.max(19, Math.min(34, (width / 1150) * 28));
    const scale = basePPM * this.camZoom;

    const shakeX = this.shakeMag > 0.01 ? (Math.random() - 0.5) * this.shakeMag * 22 : 0;
    const shakeY = this.shakeMag > 0.01 ? (Math.random() - 0.5) * this.shakeMag * 22 : 0;

    const camScreenX = width * (this.state === 'TITLE_MENU' ? 0.44 : 0.34) + shakeX;
    const camScreenY = height * (this.state === 'TITLE_MENU' ? 0.66 : 0.58) + shakeY;

    const worldToScreenX = (wx: number) => camScreenX + (wx - this.camX) * scale;
    const worldToScreenY = (wy: number) => camScreenY - (wy - this.camY) * scale;

    const lighting = this.getLightingState();
    this.pbrLight = buildPbrLightState(this.stage, lighting, this.clockTime, this.vehicleWetness);

    // 1. Dynamic Day-Night Blended Sky Gradient
    let topCol = this.stage.skyTop;
    let midCol = this.stage.skyMid;
    let botCol = this.stage.skyBottom;

    if (!this.stage.hasStars && (lighting.nightFactor > 0.01 || lighting.sunsetFactor > 0.01)) {
      const duskTop = '#2E1065';
      const duskMid = '#C2410C';
      const duskBot = '#FDBA74';
      const nightTop = '#030712';
      const nightMid = '#0F172A';
      const nightBot = '#1E293B';

      topCol = lerpHex(topCol, nightTop, lighting.nightFactor * 0.92);
      midCol = lerpHex(midCol, duskMid, lighting.sunsetFactor * 0.65);
      midCol = lerpHex(midCol, nightMid, lighting.nightFactor * 0.88);
      botCol = lerpHex(botCol, duskBot, lighting.sunsetFactor * 0.6);
      botCol = lerpHex(botCol, nightBot, lighting.nightFactor * 0.86);
      if (lighting.sunsetFactor > 0.05) {
        topCol = lerpHex(topCol, duskTop, lighting.sunsetFactor * 0.45);
      }
    }

    const skyGrad = ctx.createLinearGradient(0, 0, 0, height);
    skyGrad.addColorStop(0, topCol);
    skyGrad.addColorStop(0.58, midCol);
    skyGrad.addColorStop(1, botCol);
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, width, height);

    // 2. Stars & Sun/Moon + Volumetric Clouds
    const starAlphaScale = this.stage.hasStars ? 1 : Math.max(0, (lighting.nightFactor - 0.3) / 0.7);
    if (starAlphaScale > 0.02) {
      for (let i = 0; i < this.stars.length; i++) {
        const st = this.stars[i];
        const sx = st.x * width;
        const sy = st.y * height;
        const alpha = (0.45 + 0.5 * Math.sin(this.clockTime * 1.8 + st.twinkle)) * starAlphaScale;
        ctx.fillStyle = `rgba(241, 245, 249, ${alpha.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(sx, sy, st.r, 0, Math.PI * 2);
        ctx.fill();
        if (i % 7 === 0 && alpha > 0.55) {
          ctx.strokeStyle = `rgba(186, 230, 253, ${(alpha * 0.55).toFixed(2)})`;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(sx - st.r * 2.6, sy);
          ctx.lineTo(sx + st.r * 2.6, sy);
          ctx.moveTo(sx, sy - st.r * 2.6);
          ctx.lineTo(sx, sy + st.r * 2.6);
          ctx.stroke();
        }
      }
    }

    if (this.stage.hasStars) {
      const earthX = width * 0.82;
      const earthY = height * 0.2;
      const earthR = Math.min(width, height) * 0.058;
      const halo = ctx.createRadialGradient(earthX, earthY, earthR * 0.8, earthX, earthY, earthR * 2.2);
      halo.addColorStop(0, 'rgba(56, 189, 248, 0.28)');
      halo.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(earthX, earthY, earthR * 2.2, 0, Math.PI * 2);
      ctx.fill();

      const earthGrad = ctx.createRadialGradient(
        earthX - earthR * 0.32,
        earthY - earthR * 0.32,
        earthR * 0.08,
        earthX,
        earthY,
        earthR
      );
      earthGrad.addColorStop(0, '#E0F2FE');
      earthGrad.addColorStop(0.22, '#60A5FA');
      earthGrad.addColorStop(0.68, '#1D4ED8');
      earthGrad.addColorStop(1, '#050814');
      ctx.fillStyle = earthGrad;
      ctx.beginPath();
      ctx.arc(earthX, earthY, earthR, 0, Math.PI * 2);
      ctx.fill();

      // Continents clipped inside Earth + subtle ocean specular glint + cloud swirls
      ctx.save();
      ctx.beginPath();
      ctx.arc(earthX, earthY, earthR, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = 'rgba(34, 197, 94, 0.78)';
      ctx.beginPath();
      ctx.ellipse(earthX - earthR * 0.22, earthY - earthR * 0.14, earthR * 0.38, earthR * 0.24, -0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(earthX + earthR * 0.25, earthY + earthR * 0.22, earthR * 0.24, earthR * 0.16, 0.4, 0, Math.PI * 2);
      ctx.fill();
      // Cloud bands
      ctx.fillStyle = 'rgba(248, 250, 252, 0.36)';
      ctx.beginPath();
      ctx.ellipse(earthX - earthR * 0.1, earthY + earthR * 0.08, earthR * 0.65, earthR * 0.09, -0.18, 0, Math.PI * 2);
      ctx.ellipse(earthX + earthR * 0.18, earthY - earthR * 0.28, earthR * 0.5, earthR * 0.07, 0.12, 0, Math.PI * 2);
      ctx.fill();
      // Terminator shadow
      const termGrad = ctx.createLinearGradient(earthX - earthR * 0.8, earthY - earthR * 0.6, earthX + earthR, earthY + earthR);
      termGrad.addColorStop(0, 'rgba(255,255,255,0.18)');
      termGrad.addColorStop(0.5, 'rgba(0,0,0,0)');
      termGrad.addColorStop(1, 'rgba(2,6,23,0.72)');
      ctx.fillStyle = termGrad;
      ctx.fillRect(earthX - earthR, earthY - earthR, earthR * 2, earthR * 2);
      ctx.restore();

      // Atmospheric Fresnel rim glow
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.48)';
      ctx.lineWidth = Math.max(1.5, earthR * 0.07);
      ctx.beginPath();
      ctx.arc(earthX, earthY, earthR * 0.99, Math.PI * 0.78, Math.PI * 1.82);
      ctx.stroke();
    } else {
      const sunX = width * 0.78;
      const sunY = height * (0.22 + lighting.nightFactor * 0.04);
      const sunR = Math.min(width, height) * 0.062;

      if (lighting.nightFactor < 0.75) {
        ctx.save();
        const dayVis = Math.max(0, 1 - lighting.nightFactor * 1.35);
        ctx.globalAlpha = dayVis;

        // Soft diagonal sun shafts
        for (let ray = 0; ray < 3; ray++) {
          const rayGrad = ctx.createLinearGradient(sunX, sunY, sunX - width * (0.35 + ray * 0.14), height * 0.85);
          rayGrad.addColorStop(0, 'rgba(254, 240, 138, 0.11)');
          rayGrad.addColorStop(1, 'rgba(254, 240, 138, 0)');
          ctx.fillStyle = rayGrad;
          ctx.beginPath();
          ctx.moveTo(sunX - sunR * 0.3, sunY);
          ctx.lineTo(sunX - width * (0.42 + ray * 0.16), height * 0.85);
          ctx.lineTo(sunX - width * (0.25 + ray * 0.16), height * 0.85);
          ctx.closePath();
          ctx.fill();
        }

        const sunBloom = ctx.createRadialGradient(sunX, sunY, sunR * 0.45, sunX, sunY, sunR * 2.8);
        sunBloom.addColorStop(0, this.stage.sunColor);
        sunBloom.addColorStop(0.38, this.stage.sunGlow);
        sunBloom.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.fillStyle = sunBloom;
        ctx.beginPath();
        ctx.arc(sunX, sunY, sunR * 3.8, 0, Math.PI * 2);
        ctx.fill();

        // Subtle atmospheric sunbeams
        ctx.save();
        ctx.translate(sunX, sunY);
        ctx.rotate(this.clockTime * 0.035);
        for (let r = 0; r < 6; r++) {
          ctx.rotate(Math.PI / 3);
          const rayGrad = ctx.createLinearGradient(sunR * 0.9, 0, sunR * 4.2, 0);
          rayGrad.addColorStop(0, 'rgba(255, 251, 235, 0.16)');
          rayGrad.addColorStop(1, 'rgba(255, 251, 235, 0)');
          ctx.fillStyle = rayGrad;
          ctx.beginPath();
          ctx.moveTo(sunR * 0.85, -sunR * 0.18);
          ctx.lineTo(sunR * 4.2, -sunR * 0.62);
          ctx.lineTo(sunR * 4.2, sunR * 0.62);
          ctx.lineTo(sunR * 0.85, sunR * 0.18);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();

        const coreGrad = ctx.createRadialGradient(sunX - sunR * 0.2, sunY - sunR * 0.2, sunR * 0.1, sunX, sunY, sunR);
        coreGrad.addColorStop(0, '#FFFFFF');
        coreGrad.addColorStop(0.7, this.stage.sunColor);
        coreGrad.addColorStop(1, 'rgba(255, 247, 237, 0.85)');
        ctx.fillStyle = coreGrad;
        ctx.beginPath();
        ctx.arc(sunX, sunY, sunR, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      if (lighting.nightFactor > 0.35) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, (lighting.nightFactor - 0.35) / 0.5);
        const moonX = width * 0.78;
        const moonY = height * 0.2;
        const moonHalo = ctx.createRadialGradient(moonX, moonY, sunR * 0.5, moonX, moonY, sunR * 2.5);
        moonHalo.addColorStop(0, 'rgba(226, 232, 240, 0.34)');
        moonHalo.addColorStop(1, 'rgba(226, 232, 240, 0)');
        ctx.fillStyle = moonHalo;
        ctx.beginPath();
        ctx.arc(moonX, moonY, sunR * 2.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#F8FAFC';
        ctx.beginPath();
        ctx.arc(moonX, moonY, sunR * 0.78, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(148, 163, 184, 0.34)';
        ctx.beginPath();
        ctx.arc(moonX - sunR * 0.24, moonY - sunR * 0.1, sunR * 0.16, 0, Math.PI * 2);
        ctx.arc(moonX + sunR * 0.18, moonY + sunR * 0.22, sunR * 0.12, 0, Math.PI * 2);
        ctx.arc(moonX + sunR * 0.08, moonY - sunR * 0.26, sunR * 0.08, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      this.drawClouds(ctx, width, height, Math.max(0.18, 1 - lighting.nightFactor * 0.7));
    }

    // 3. Parallax Mountain Ridges with Atmospheric Depth Mist
    const farCol = lerpHex(this.stage.ridgeFar, '#0F172A', lighting.nightFactor * 0.55);
    const midRidgeCol = lerpHex(this.stage.ridgeMid, '#0B1324', lighting.nightFactor * 0.58);
    const nearCol = lerpHex(this.stage.ridgeNear, '#070C18', lighting.nightFactor * 0.62);
    const mistCol = lerpHex(botCol, '#0F172A', lighting.nightFactor * 0.72);
    this.drawParallaxRidge(ctx, width, height, farCol, mistCol, 0.06, 0.56, 54, 0.0038);

    // Subtle aerial perspective mist veil separating far & mid ridges
    const midMistGrad = ctx.createLinearGradient(0, height * 0.48, 0, height * 0.8);
    midMistGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
    midMistGrad.addColorStop(0.6, `rgba(226, 232, 240, ${(0.1 * (1 - lighting.nightFactor * 0.65)).toFixed(3)})`);
    midMistGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = midMistGrad;
    ctx.fillRect(0, height * 0.48, width, height * 0.32);

    this.drawParallaxRidge(ctx, width, height, midRidgeCol, farCol, 0.14, 0.65, 42, 0.0055);
    this.drawParallaxRidge(ctx, width, height, nearCol, midRidgeCol, 0.28, 0.74, 34, 0.0082);

    const minWorldX = this.camX - camScreenX / scale - 4;
    const maxWorldX = this.camX + (width - camScreenX) / scale + 4;

    // 4. Scenery Props
    const props = this.terrain.getPropsInRange(minWorldX, maxWorldX);
    for (const prop of props) {
      this.drawProp(ctx, prop, worldToScreenX, worldToScreenY, scale);
    }

    // 5. Distance Markers
    this.drawDistanceMarkers(ctx, minWorldX, maxWorldX, worldToScreenX, worldToScreenY, scale);

    // 6. Terrain Polygon & Strata
    this.drawTerrain(ctx, minWorldX, maxWorldX, height, worldToScreenX, worldToScreenY, scale);

    // 6b. Interactive Terrain Obstacles (Mud Pools, Spring Ramps, Log Bridges)
    const obstacles = this.terrain.getObstaclesInRange(minWorldX, maxWorldX);
    for (const obs of obstacles) {
      this.drawObstacle(ctx, obs, worldToScreenX, worldToScreenY, scale);
    }

    // 7. Pickups (Coins, Fuel, Nitro, Magnet, Shield)
    const pickups = this.terrain.getPickupsInRange(minWorldX, maxWorldX);
    for (const item of pickups) {
      this.drawPickup(ctx, item, worldToScreenX, worldToScreenY, scale);
    }

    // 7b. Translucent Ghost Replay Vehicle
    if (this.state !== 'TITLE_MENU' && this.ghostEnabled && this.activeGhost) {
      const ghostPose = sampleGhostAtTime(this.activeGhost, this.runTime);
      if (ghostPose && ghostPose.x >= minWorldX - 4 && ghostPose.x <= maxWorldX + 4) {
        this.drawGhostVehicle(
          ctx,
          ghostPose,
          this.activeGhost.vehicleId,
          worldToScreenX,
          worldToScreenY,
          scale
        );
      }
    }

    // 8. Night Ambient Dimming Veil before Headlight Cone & Vehicle
    if (!this.stage.hasStars && lighting.nightFactor > 0.05) {
      ctx.save();
      ctx.fillStyle = `rgba(2, 6, 23, ${(lighting.nightFactor * 0.36).toFixed(3)})`;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    }

    // 8b. Working Headlight Beam Cone when dark
    if (lighting.headlightPower > 0.12 && !this.crashed) {
      this.drawHeadlightBeam(ctx, worldToScreenX, worldToScreenY, scale, lighting.headlightPower);
    }

    // 8c. Active Power-up Auras + Player Vehicle
    this.drawVehicle(ctx, worldToScreenX, worldToScreenY, scale);

    // 9. Volumetric Particles (Smoke, Dust, Fire, Embers) & Floating Stunt Callouts
    this.particles.draw(ctx, worldToScreenX, worldToScreenY, scale, this.pbrLight);

    // 10. Dynamic Weather Particles (Snowfall, Desert Dust, Breeze, Cosmic, Monsoon Rain, Embers)
    this.drawWeather(ctx, width, height, lighting.nightFactor);
  }

  private drawHeadlightBeam(
    ctx: CanvasRenderingContext2D,
    wx2sx: (x: number) => number,
    wy2sy: (y: number) => number,
    scale: number,
    power: number
  ): void {
    const cosA = Math.cos(this.angle);
    const sinA = Math.sin(this.angle);
    const frontX = this.x + this.vehicle.chassisHalfWidth * 0.88 * cosA - 0.25 * sinA;
    const frontY = this.y + this.vehicle.chassisHalfWidth * 0.88 * sinA + 0.25 * cosA;
    const sx = wx2sx(frontX);
    const sy = wy2sy(frontY);

    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(-this.angle);
    const beamLen = scale * 15.2;
    const spreadY = scale * 4.2;

    // Wide soft atmospheric scatter cone
    const outerGrad = ctx.createRadialGradient(0, 0, scale * 0.2, beamLen * 0.55, 0, beamLen);
    outerGrad.addColorStop(0, `rgba(254, 240, 138, ${(0.42 * power).toFixed(3)})`);
    outerGrad.addColorStop(0.42, `rgba(253, 224, 71, ${(0.18 * power).toFixed(3)})`);
    outerGrad.addColorStop(1, 'rgba(254, 249, 195, 0)');
    ctx.fillStyle = outerGrad;
    ctx.beginPath();
    ctx.moveTo(0, -scale * 0.18);
    ctx.lineTo(beamLen, -spreadY * 0.78);
    ctx.lineTo(beamLen, spreadY);
    ctx.lineTo(0, scale * 0.22);
    ctx.closePath();
    ctx.fill();

    // Bright focused inner LED/Halogen core beam
    const coreGrad = ctx.createLinearGradient(0, 0, beamLen * 0.75, 0);
    coreGrad.addColorStop(0, `rgba(255, 255, 255, ${(0.52 * power).toFixed(3)})`);
    coreGrad.addColorStop(0.4, `rgba(254, 249, 195, ${(0.22 * power).toFixed(3)})`);
    coreGrad.addColorStop(1, 'rgba(254, 249, 195, 0)');
    ctx.fillStyle = coreGrad;
    ctx.beginPath();
    ctx.moveTo(0, -scale * 0.08);
    ctx.lineTo(beamLen * 0.75, -spreadY * 0.34);
    ctx.lineTo(beamLen * 0.75, spreadY * 0.42);
    ctx.lineTo(0, scale * 0.1);
    ctx.closePath();
    ctx.fill();

    // Lamp lens flare glow
    const lensGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, scale * 0.75);
    lensGrad.addColorStop(0, `rgba(255, 255, 255, ${(0.88 * power).toFixed(3)})`);
    lensGrad.addColorStop(0.35, `rgba(254, 240, 138, ${(0.45 * power).toFixed(3)})`);
    lensGrad.addColorStop(1, 'rgba(254, 240, 138, 0)');
    ctx.fillStyle = lensGrad;
    ctx.beginPath();
    ctx.arc(0, 0, scale * 0.75, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  private drawGhostVehicle(
    ctx: CanvasRenderingContext2D,
    pose: GhostSample,
    ghostVehicleId: VehicleId,
    wx2sx: (x: number) => number,
    wy2sy: (y: number) => number,
    scale: number
  ): void {
    const spec = VEHICLES[ghostVehicleId] ?? this.vehicle;
    const sx = wx2sx(pose.x);
    const sy = wy2sy(pose.y);

    ctx.save();
    ctx.globalAlpha = 0.42;

    // Ghost body silhouette with holographic Fresnel glass shader
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(-pose.a);
    ctx.scale(scale, scale);

    const ghostFill = ctx.createLinearGradient(0, -spec.roofHeight, 0, 0.4);
    ghostFill.addColorStop(0, 'rgba(224, 242, 254, 0.65)');
    ghostFill.addColorStop(0.5, 'rgba(56, 189, 248, 0.28)');
    ghostFill.addColorStop(1, 'rgba(14, 165, 233, 0.12)');
    ctx.fillStyle = ghostFill;
    ctx.strokeStyle = '#E0F2FE';
    ctx.lineWidth = 0.06;

    if (ghostVehicleId === 'cycle') {
      ctx.beginPath();
      ctx.moveTo(spec.rearOffset, 0.05);
      ctx.lineTo(-0.12, -0.58);
      ctx.lineTo(0.54, -0.62);
      ctx.lineTo(spec.frontOffset, 0.05);
      ctx.stroke();
    } else if (ghostVehicleId === 'bus') {
      ctx.beginPath();
      ctx.roundRect(-spec.chassisHalfWidth * 0.96, -1.42, spec.chassisHalfWidth * 1.92, 1.5, 0.2);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.roundRect(-spec.chassisHalfWidth * 0.85, -0.56, spec.chassisHalfWidth * 1.7, 0.66, 0.16);
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.roundRect(-0.65, -spec.roofHeight + 0.06, 1.15, spec.roofHeight - 0.56, 0.12);
      ctx.fill();
      ctx.stroke();
    }

    // Ghost wheels
    ctx.fillStyle = 'rgba(125, 211, 252, 0.45)';
    ctx.strokeStyle = '#E0F2FE';
    ctx.lineWidth = 0.05;
    ctx.beginPath();
    ctx.arc(spec.rearOffset, spec.suspensionRest * 0.65, spec.wheelRadius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(spec.frontOffset, spec.suspensionRest * 0.65, spec.wheelRadius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Crisp GHOST tag floating above silhouette
    ctx.globalAlpha = 0.82;
    ctx.fillStyle = '#BAE6FD';
    ctx.font = `700 ${Math.max(10, Math.round(scale * 0.36))}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText('GHOST', sx, sy - scale * 1.55);
    ctx.restore();
  }

  private drawObstacle(
    ctx: CanvasRenderingContext2D,
    obs: TerrainObstacle,
    wx2sx: (x: number) => number,
    wy2sy: (y: number) => number,
    scale: number
  ): void {
    ctx.save();

    if (obs.kind === 'mud') {
      // PBR wet dielectric mud mire pool reflecting stage sky horizon + animated liquid ripples
      const step = 0.45;
      const pts: Array<{ sx: number; sy: number }> = [];
      for (let wx = obs.xStart; wx <= obs.xEnd + 0.01; wx += step) {
        const wy = this.terrain.getHeight(Math.min(obs.xEnd, wx));
        pts.push({ sx: wx2sx(Math.min(obs.xEnd, wx)), sy: wy2sy(wy) });
      }
      if (pts.length >= 2) {
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        // Deep wet ambient-occluded mud trough
        ctx.strokeStyle = '#26140F';
        ctx.lineWidth = Math.max(11, scale * 0.56);
        ctx.beginPath();
        ctx.moveTo(pts[0].sx, pts[0].sy + scale * 0.14);
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].sx, pts[i].sy + scale * 0.14);
        ctx.stroke();

        // Rich wet clay body
        ctx.strokeStyle = '#4A2C22';
        ctx.lineWidth = Math.max(8, scale * 0.42);
        ctx.beginPath();
        ctx.moveTo(pts[0].sx, pts[0].sy + scale * 0.07);
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].sx, pts[i].sy + scale * 0.07);
        ctx.stroke();

        // Dynamic sky-to-horizon environment reflection inside wet mud pool
        const mudRefGrad = ctx.createLinearGradient(0, pts[0].sy - scale * 0.12, 0, pts[0].sy + scale * 0.16);
        mudRefGrad.addColorStop(0, rgbaFromHex(this.pbrLight.skyTop, 0.28 * this.pbrLight.intensity + 0.05));
        mudRefGrad.addColorStop(0.5, rgbaFromHex(this.pbrLight.skyHorizon, 0.42 * this.pbrLight.intensity + 0.1));
        mudRefGrad.addColorStop(1, rgbaFromHex(this.pbrLight.specColor, 0.14 * this.pbrLight.intensity));
        ctx.strokeStyle = mudRefGrad;
        ctx.lineWidth = Math.max(2.9, scale * 0.14);
        ctx.beginPath();
        ctx.moveTo(pts[0].sx + scale * 0.15, pts[0].sy + scale * 0.01);
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].sx, pts[i].sy + scale * 0.01);
        ctx.stroke();

        // Animated liquid ripple glints
        ctx.fillStyle = rgbaFromHex(this.pbrLight.specColor, 0.52 * this.pbrLight.intensity);
        for (let i = 1; i < pts.length - 1; i += 2) {
          const shimmer = 0.35 + 0.65 * Math.abs(Math.sin(this.clockTime * 3.2 + i * 1.4));
          ctx.globalAlpha = shimmer * 0.72;
          ctx.beginPath();
          ctx.ellipse(pts[i].sx, pts[i].sy + scale * 0.02, scale * 0.18, Math.max(1.2, scale * 0.04), 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
    } else if (obs.kind === 'bridge') {
      // PBR weathered timber bridge with wood grain texture, iron bolts & metallic clamps
      const sx1 = wx2sx(obs.xStart);
      const sy1 = wy2sy(obs.yStart);
      const sx2 = wx2sx(obs.xEnd);
      const sy2 = wy2sy(obs.yEnd);

      // Cast drop shadow under bridge deck
      ctx.strokeStyle = 'rgba(2, 6, 23, 0.38)';
      ctx.lineWidth = Math.max(6, scale * 0.28);
      ctx.beginPath();
      ctx.moveTo(sx1, sy1 + scale * 0.18);
      ctx.quadraticCurveTo(
        (sx1 + sx2) * 0.5,
        (sy1 + sy2) * 0.5 + scale * 0.22 + obs.flexAmount * scale,
        sx2,
        sy2 + scale * 0.18
      );
      ctx.stroke();

      // Cylindrical shaded timber end posts
      const postGrad1 = createPbrMetalGradient(ctx, sx1 - scale * 0.09, sy1, sx1 + scale * 0.09, sy1, this.pbrLight, '#78350F');
      ctx.fillStyle = postGrad1;
      ctx.strokeStyle = '#2A1205';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(sx1 - scale * 0.09, sy1 - scale * 0.94, scale * 0.18, scale * 1.0, 3);
      ctx.fill();
      ctx.stroke();
      const postGrad2 = createPbrMetalGradient(ctx, sx2 - scale * 0.09, sy2, sx2 + scale * 0.09, sy2, this.pbrLight, '#78350F');
      ctx.fillStyle = postGrad2;
      ctx.beginPath();
      ctx.roundRect(sx2 - scale * 0.09, sy2 - scale * 0.94, scale * 0.18, scale * 1.0, 3);
      ctx.fill();
      ctx.stroke();

      // Steel collar clamps on posts
      ctx.fillStyle = '#94A3B8';
      ctx.fillRect(sx1 - scale * 0.1, sy1 - scale * 0.84, scale * 0.2, Math.max(3, scale * 0.08));
      ctx.fillRect(sx2 - scale * 0.1, sy2 - scale * 0.84, scale * 0.2, Math.max(3, scale * 0.08));

      // Braided rope handrail with highlight fiber
      ctx.strokeStyle = '#78350F';
      ctx.lineWidth = Math.max(3, scale * 0.09);
      ctx.beginPath();
      ctx.moveTo(sx1, sy1 - scale * 0.78);
      ctx.quadraticCurveTo(
        (sx1 + sx2) * 0.5,
        (sy1 + sy2) * 0.5 - scale * 0.45 + obs.flexAmount * scale,
        sx2,
        sy2 - scale * 0.78
      );
      ctx.stroke();
      ctx.strokeStyle = '#FCD34D';
      ctx.lineWidth = Math.max(1.2, scale * 0.035);
      ctx.setLineDash([4, 4]);
      ctx.stroke();
      ctx.setLineDash([]);

      // Flexing wood-grain planks with sunlit bevels & iron bolts
      const planks = 9;
      for (let i = 0; i <= planks; i++) {
        const t = i / planks;
        const wx = obs.xStart + (obs.xEnd - obs.xStart) * t;
        const wy = this.terrain.getHeight(wx);
        const px = wx2sx(wx);
        const py = wy2sy(wy);
        const pw = scale * 0.78;
        const ph = scale * 0.3;

        const woodGrad = ctx.createLinearGradient(px, py - scale * 0.12, px, py + ph);
        woodGrad.addColorStop(0, i % 2 === 0 ? '#D97706' : '#C2670F');
        woodGrad.addColorStop(0.55, i % 2 === 0 ? '#92400E' : '#7C350A');
        woodGrad.addColorStop(1, '#451A03');
        ctx.fillStyle = woodGrad;
        ctx.strokeStyle = '#2A1205';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.roundRect(px - pw / 2, py - scale * 0.12, pw, ph, 3);
        ctx.fill();
        if (this.pbr.woodGrain) {
          ctx.save();
          ctx.clip();
          ctx.globalAlpha = 0.7;
          ctx.fillStyle = this.pbr.woodGrain;
          ctx.fillRect(px - pw / 2, py - scale * 0.12, pw, ph);
          // Sunlit edge sheen
          ctx.globalAlpha = 0.28 * this.pbrLight.intensity;
          ctx.fillStyle = this.pbrLight.specColor;
          ctx.fillRect(px - pw / 2, py - scale * 0.12, pw, Math.max(1.5, scale * 0.045));
          ctx.restore();
        }
        ctx.stroke();

        // Twin metallic deck bolts
        ctx.fillStyle = '#CBD5E1';
        ctx.beginPath();
        ctx.arc(px - pw * 0.28, py + scale * 0.03, Math.max(1.3, scale * 0.04), 0, Math.PI * 2);
        ctx.arc(px + pw * 0.28, py + scale * 0.03, Math.max(1.3, scale * 0.04), 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (obs.kind === 'ramp') {
      // PBR diamond-plate steel spring ramp with hydraulic coil + animated emissive LED strip
      const pts: Array<{ sx: number; sy: number }> = [];
      for (let i = 0; i <= 6; i++) {
        const t = i / 6;
        const wx = obs.xStart + (obs.xEnd - obs.xStart) * t;
        const wy = this.terrain.getHeight(wx);
        pts.push({ sx: wx2sx(wx), sy: wy2sy(wy) });
      }
      const last = pts[pts.length - 1];
      const baseEndSy = wy2sy(this.terrain.getRawHeight(obs.xEnd));

      const rampGrad = ctx.createLinearGradient(pts[0].sx, pts[0].sy - scale * 0.4, last.sx, Math.max(last.sy + scale * 0.3, baseEndSy));
      rampGrad.addColorStop(0, '#FB923C');
      rampGrad.addColorStop(0.45, '#EA580C');
      rampGrad.addColorStop(1, '#7C2D12');

      ctx.beginPath();
      ctx.moveTo(pts[0].sx, pts[0].sy);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].sx, pts[i].sy);
      ctx.lineTo(last.sx, Math.max(last.sy + scale * 0.32, baseEndSy));
      ctx.closePath();
      ctx.fillStyle = rampGrad;
      ctx.fill();

      // Diamond-plate tread overlay
      if (this.pbr.diamondPlate) {
        ctx.save();
        ctx.clip();
        ctx.globalAlpha = 0.65;
        ctx.fillStyle = this.pbr.diamondPlate;
        ctx.fillRect(pts[0].sx, Math.min(...pts.map((p) => p.sy)) - 10, last.sx - pts[0].sx + 10, Math.abs(baseEndSy - pts[0].sy) + scale * 2);
        ctx.restore();
      }
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Pulsing emissive launch LED strip along top edge
      const ledPulse = 0.65 + 0.35 * Math.sin(this.clockTime * 8);
      ctx.strokeStyle = `rgba(254, 240, 138, ${ledPulse.toFixed(3)})`;
      ctx.lineWidth = Math.max(3.2, scale * 0.14);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(pts[0].sx, pts[0].sy - scale * 0.04);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].sx, pts[i].sy - scale * 0.04);
      ctx.stroke();

      // Metallic launch chevrons on side face
      ctx.strokeStyle = 'rgba(254, 249, 195, 0.72)';
      ctx.lineWidth = Math.max(1.6, scale * 0.06);
      for (let i = 1; i <= 3; i++) {
        const idx = Math.min(pts.length - 1, i + 1);
        const cx = pts[idx].sx - scale * 0.25;
        const cy = pts[idx].sy + scale * 0.28;
        ctx.beginPath();
        ctx.moveTo(cx - scale * 0.12, cy - scale * 0.1);
        ctx.lineTo(cx, cy);
        ctx.lineTo(cx - scale * 0.12, cy + scale * 0.1);
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  private updateWeather(dt: number): void {
    const camDx = this.camX - this.lastCamXWeather;
    this.lastCamXWeather = this.camX;
    const weather = this.stage.weather;

    const snowGust = Math.sin(this.clockTime * 0.48) * 0.065 - 0.055;
    const dustGust = Math.max(0, Math.sin(this.clockTime * 0.72)) * 0.34;

    for (const p of this.weatherParticles) {
      let vx = 0;
      let vy = 0;

      if (weather === 'snow') {
        const flutter = Math.sin(this.clockTime * 2.2 + p.phase) * 0.045;
        vx = (snowGust + flutter) * p.speed - camDx * 0.011 * p.depth;
        vy = (0.14 + p.depth * 0.17) * p.speed;
      } else if (weather === 'rain') {
        vx = -0.18 * p.speed - camDx * 0.014 * p.depth;
        vy = (0.65 + p.depth * 0.48) * p.speed;
      } else if (weather === 'embers') {
        const drift = Math.sin(this.clockTime * 2.8 + p.phase) * 0.05;
        vx = drift * p.speed - camDx * 0.012 * p.depth;
        vy = -(0.12 + p.depth * 0.16) * p.speed; // Rise upward!
      } else if (weather === 'dust') {
        const swirl = Math.sin(this.clockTime * 3.4 + p.phase) * 0.055;
        vx = -(0.28 + p.depth * 0.45 + dustGust) * p.speed - camDx * 0.015 * p.depth;
        vy = (0.025 * p.depth + swirl) * p.speed;
      } else if (weather === 'breeze') {
        vx = -(0.032 + p.depth * 0.04) * p.speed - camDx * 0.008 * p.depth;
        vy = (0.014 + Math.sin(this.clockTime * 1.5 + p.phase) * 0.022) * p.speed;
      } else {
        vx = -0.015 * p.depth * p.speed - camDx * 0.006 * p.depth;
        vy = Math.cos(this.clockTime * 0.9 + p.phase) * 0.012;
      }

      p.nx = (((p.nx + vx * dt) % 1) + 1) % 1;
      p.ny = (((p.ny + vy * dt) % 1) + 1) % 1;
    }
  }

  private drawWeather(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    nightFactor: number
  ): void {
    const weather = this.stage.weather;
    ctx.save();

    if (weather === 'snow') {
      const frostMist = ctx.createLinearGradient(0, height * 0.55, 0, height);
      frostMist.addColorStop(0, 'rgba(224, 242, 254, 0)');
      frostMist.addColorStop(1, 'rgba(224, 242, 254, 0.11)');
      ctx.fillStyle = frostMist;
      ctx.fillRect(0, height * 0.55, width, height * 0.45);

      for (let i = 0; i < this.weatherParticles.length; i++) {
        const p = this.weatherParticles[i];
        const sx = p.nx * width;
        const sy = p.ny * height;
        const radius = (1.2 + p.size * 2.3) * (0.65 + p.depth * 0.55);

        ctx.globalAlpha = Math.min(0.92, p.alpha * (0.65 + p.depth * 0.4));
        ctx.fillStyle = i % 4 === 0 ? '#BAE6FD' : '#FFFFFF';
        ctx.beginPath();
        ctx.arc(sx, sy, radius, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (weather === 'rain') {
      // Monsoon rain streaks + glowing jungle fireflies at dusk/night
      for (let i = 0; i < this.weatherParticles.length; i++) {
        const p = this.weatherParticles[i];
        const sx = p.nx * width;
        const sy = p.ny * height;
        if (nightFactor > 0.35 && i % 5 === 0) {
          ctx.globalAlpha = 0.5 + 0.4 * Math.sin(this.clockTime * 4 + p.phase);
          ctx.fillStyle = '#BEF264';
          ctx.beginPath();
          ctx.arc(sx, sy, 2.2, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.globalAlpha = Math.min(0.55, p.alpha * 0.65);
          ctx.strokeStyle = '#BAE6FD';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(sx - 5, sy + 16 * (0.6 + p.depth * 0.6));
          ctx.stroke();
        }
      }
    } else if (weather === 'embers') {
      const heatGlow = ctx.createLinearGradient(0, height * 0.65, 0, height);
      heatGlow.addColorStop(0, 'rgba(249, 115, 22, 0)');
      heatGlow.addColorStop(1, 'rgba(249, 115, 22, 0.18)');
      ctx.fillStyle = heatGlow;
      ctx.fillRect(0, height * 0.65, width, height * 0.35);

      for (let i = 0; i < 85; i++) {
        const p = this.weatherParticles[i];
        const sx = p.nx * width;
        const sy = p.ny * height;
        const pulse = 0.55 + 0.45 * Math.sin(this.clockTime * 6 + p.phase);
        ctx.globalAlpha = Math.min(0.92, p.alpha * pulse);
        ctx.fillStyle = i % 3 === 0 ? '#FDE047' : '#FB923C';
        ctx.beginPath();
        ctx.arc(sx, sy, 1.3 + p.size * 2.1, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (weather === 'dust') {
      const sandHaze = ctx.createLinearGradient(0, height * 0.45, 0, height);
      sandHaze.addColorStop(0, 'rgba(251, 146, 60, 0)');
      sandHaze.addColorStop(1, 'rgba(245, 158, 11, 0.14)');
      ctx.fillStyle = sandHaze;
      ctx.fillRect(0, height * 0.45, width, height * 0.55);

      const gustStrength = 1 + Math.max(0, Math.sin(this.clockTime * 0.72)) * 0.85;
      for (let i = 0; i < this.weatherParticles.length; i++) {
        const p = this.weatherParticles[i];
        const sx = p.nx * width;
        const sy = p.ny * height;

        if (i % 3 === 0) {
          const streakLen = (14 + p.depth * 26) * gustStrength;
          ctx.globalAlpha = Math.min(0.45, p.alpha * 0.52);
          ctx.strokeStyle = i % 6 === 0 ? '#FDE68A' : '#FDBA74';
          ctx.lineWidth = 1 + p.depth * 1.4;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(sx + streakLen, sy - streakLen * 0.11);
          ctx.stroke();
        } else {
          const radius = 1 + p.size * 1.7 * p.depth;
          ctx.globalAlpha = Math.min(0.75, p.alpha * 0.72);
          ctx.fillStyle = i % 2 === 0 ? '#FDE68A' : '#FDBA74';
          ctx.beginPath();
          ctx.arc(sx, sy, radius, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (weather === 'breeze') {
      for (let i = 0; i < 42; i++) {
        const p = this.weatherParticles[i];
        const sx = p.nx * width;
        const sy = p.ny * height;
        ctx.globalAlpha = p.alpha * 0.42;
        ctx.fillStyle = '#FEF9C3';
        ctx.beginPath();
        ctx.arc(sx, sy, 1 + p.size * 1.1, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      for (let i = 0; i < 48; i++) {
        const p = this.weatherParticles[i];
        const sx = p.nx * width;
        const sy = p.ny * height;
        ctx.globalAlpha = p.alpha * 0.4;
        ctx.fillStyle = '#CBD5E1';
        ctx.beginPath();
        ctx.arc(sx, sy, 0.9 + p.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Ambient drifting volumetric mist / ash / sand plumes along the lower atmosphere
    if (weather === 'rain' || weather === 'snow' || weather === 'embers' || weather === 'dust') {
      const plumeColor =
        weather === 'embers'
          ? '#44403C'
          : weather === 'dust'
          ? '#D97706'
          : weather === 'snow'
          ? '#E0F2FE'
          : '#CBD5E1';
      const litColor =
        weather === 'embers'
          ? '#F97316'
          : weather === 'dust'
          ? '#FDE68A'
          : this.pbrLight.specColor;
      const baseAlpha =
        weather === 'embers' ? 0.14 : weather === 'dust' ? 0.1 : weather === 'rain' ? 0.09 : 0.085;
      const speed = weather === 'dust' ? 54 : weather === 'embers' ? 18 : 26;
      for (let i = 0; i < 4; i++) {
        const span = width + 420;
        const cx = (((i * 340 - this.camX * 9 - this.clockTime * speed) % span) + span) % span - 210;
        const cy =
          height * (0.64 + (i % 2) * 0.14) +
          Math.sin(this.clockTime * 0.55 + i * 2.1) * 18;
        const rx = 140 + (i % 3) * 48;
        const ry = 46 + (i % 2) * 20;
        const g = ctx.createRadialGradient(cx, cy - ry * 0.25, 8, cx, cy, rx);
        g.addColorStop(0, rgbaFromHex(litColor, baseAlpha * 1.15));
        g.addColorStop(0.55, rgbaFromHex(plumeColor, baseAlpha * 0.65));
        g.addColorStop(1, rgbaFromHex(plumeColor, 0));
        ctx.fillStyle = g;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.scale(1, ry / rx);
        ctx.beginPath();
        ctx.arc(0, 0, rx, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    ctx.restore();
  }

  private drawClouds(ctx: CanvasRenderingContext2D, width: number, height: number, alpha = 1): void {
    ctx.save();
    const drift = this.camX * 3.5 + this.clockTime * 8;
    for (let i = 0; i < 6; i++) {
      const span = width + 340;
      const cx = (((i * 290 - drift) % span) + span) % span - 170;
      const cy = height * (0.11 + (i % 3) * 0.082);
      const r = 24 + (i % 3) * 11;

      // Soft shadowed underside lobe
      ctx.fillStyle = `rgba(148, 163, 184, ${(0.14 * alpha).toFixed(2)})`;
      ctx.beginPath();
      ctx.ellipse(cx + r * 0.9, cy + r * 0.34, r * 1.65, r * 0.52, 0, 0, Math.PI * 2);
      ctx.fill();

      // Sunlit volumetric cloud crown
      const cloudGrad = ctx.createLinearGradient(0, cy - r * 1.2, 0, cy + r * 0.85);
      cloudGrad.addColorStop(0, `rgba(255, 255, 255, ${(0.68 * alpha).toFixed(2)})`);
      cloudGrad.addColorStop(0.65, `rgba(241, 245, 249, ${(0.4 * alpha).toFixed(2)})`);
      cloudGrad.addColorStop(1, `rgba(203, 213, 225, ${(0.16 * alpha).toFixed(2)})`);
      ctx.fillStyle = cloudGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.arc(cx + r * 0.82, cy - r * 0.32, r * 0.92, 0, Math.PI * 2);
      ctx.arc(cx + r * 1.72, cy - r * 0.06, r * 0.78, 0, Math.PI * 2);
      ctx.arc(cx - r * 0.68, cy + r * 0.14, r * 0.62, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawParallaxRidge(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    color: string,
    bottomFadeColor: string,
    parallax: number,
    baseYRatio: number,
    amp: number,
    freq: number
  ): void {
    const ridgeGrad = ctx.createLinearGradient(0, height * baseYRatio - amp * 1.6, 0, height * 0.94);
    ridgeGrad.addColorStop(0, color);
    ridgeGrad.addColorStop(1, bottomFadeColor);
    ctx.fillStyle = ridgeGrad;
    ctx.beginPath();
    ctx.moveTo(0, height);
    const offset = this.camX * parallax * 26;
    const step = 26;
    const ridgePts: Array<{ x: number; y: number }> = [];
    for (let sx = 0; sx <= width + step; sx += step) {
      const wx = sx + offset;
      const h =
        Math.sin(wx * freq) * amp +
        Math.sin(wx * freq * 2.3 + 1.4) * (amp * 0.42) +
        Math.cos(wx * freq * 0.5) * (amp * 0.5);
      const ry = height * baseYRatio - h;
      ridgePts.push({ x: sx, y: ry });
      ctx.lineTo(sx, ry);
    }
    ctx.lineTo(width, height);
    ctx.closePath();
    ctx.fill();

    // Sunlit / rim-lit PBR atmospheric ridge crest highlight (tinted by stage key light)
    ctx.save();
    ctx.strokeStyle = rgbaFromHex(this.pbrLight.rimColor, 0.22 * this.pbrLight.intensity + 0.05);
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    for (let i = 0; i < ridgePts.length; i++) {
      if (i === 0) ctx.moveTo(ridgePts[i].x, ridgePts[i].y);
      else ctx.lineTo(ridgePts[i].x, ridgePts[i].y);
    }
    ctx.stroke();

    // Subtle sunlit slope shading facets along distant mountains
    ctx.fillStyle = rgbaFromHex(this.pbrLight.specColor, 0.07 * this.pbrLight.intensity);
    for (let i = 1; i < ridgePts.length - 1; i++) {
      if (ridgePts[i].y < ridgePts[i - 1].y) {
        ctx.beginPath();
        ctx.moveTo(ridgePts[i - 1].x, ridgePts[i - 1].y);
        ctx.lineTo(ridgePts[i].x, ridgePts[i].y);
        ctx.lineTo(ridgePts[i].x + 18, height);
        ctx.lineTo(ridgePts[i - 1].x, height);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.restore();
  }

  private drawProp(
    ctx: CanvasRenderingContext2D,
    prop: TerrainProp,
    wx2sx: (x: number) => number,
    wy2sy: (y: number) => number,
    scale: number
  ): void {
    const sx = wx2sx(prop.x);
    const sy = wy2sy(prop.y);
    const s = scale * prop.scale;

    ctx.save();
    ctx.translate(sx, sy);

    // Ground ambient occlusion contact shadow beneath prop
    ctx.fillStyle = 'rgba(2, 6, 23, 0.28)';
    ctx.beginPath();
    ctx.ellipse(0, s * 0.06, s * (prop.kind === 'crater' ? 0.95 : 0.62), s * 0.14, 0, 0, Math.PI * 2);
    ctx.fill();

    if (prop.kind === 'tree') {
      const trunkGrad = ctx.createLinearGradient(-s * 0.14, 0, s * 0.14, 0);
      trunkGrad.addColorStop(0, '#3D2412');
      trunkGrad.addColorStop(0.65, '#6B4226');
      trunkGrad.addColorStop(1, '#8C5B36');
      ctx.fillStyle = trunkGrad;
      ctx.fillRect(-s * 0.14, -s * 0.72, s * 0.28, s * 0.82);

      // Dual-tone normal-lit pine tiers (shadow left, sunlit right)
      const darkGreen = mixColorHex(this.stage.accentPropColor, '#050814', 0.38);
      const litGreen = mixColorHex(this.stage.accentPropColor, this.pbrLight.specColor, 0.24 * this.pbrLight.intensity);
      ctx.fillStyle = darkGreen;
      ctx.beginPath();
      ctx.moveTo(0, -s * 2.5);
      ctx.lineTo(-s * 0.85, -s * 0.65);
      ctx.lineTo(0, -s * 0.65);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = litGreen;
      ctx.beginPath();
      ctx.moveTo(0, -s * 2.5);
      ctx.lineTo(s * 0.85, -s * 0.65);
      ctx.lineTo(0, -s * 0.65);
      ctx.closePath();
      ctx.fill();

      const topBase = this.stage.id === 'arctic' ? '#0F766E' : '#3B7A3E';
      ctx.fillStyle = mixColorHex(topBase, '#050814', 0.3);
      ctx.beginPath();
      ctx.moveTo(0, -s * 3.1);
      ctx.lineTo(-s * 0.65, -s * 1.45);
      ctx.lineTo(0, -s * 1.45);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = mixColorHex(topBase, this.pbrLight.specColor, 0.26 * this.pbrLight.intensity);
      ctx.beginPath();
      ctx.moveTo(0, -s * 3.1);
      ctx.lineTo(s * 0.65, -s * 1.45);
      ctx.lineTo(0, -s * 1.45);
      ctx.closePath();
      ctx.fill();

      if (this.stage.id === 'arctic') {
        const snowGrad = ctx.createLinearGradient(-s * 0.34, -s * 3.12, s * 0.34, -s * 2.2);
        snowGrad.addColorStop(0, '#CBD5E1');
        snowGrad.addColorStop(0.5, '#F8FAFC');
        snowGrad.addColorStop(1, '#FFFFFF');
        ctx.fillStyle = snowGrad;
        ctx.beginPath();
        ctx.moveTo(0, -s * 3.12);
        ctx.lineTo(-s * 0.34, -s * 2.25);
        ctx.lineTo(s * 0.34, -s * 2.25);
        ctx.closePath();
        ctx.fill();
      }
    } else if (prop.kind === 'palm') {
      // Wet-sheen jungle tropical palm tree with shaded curved trunk
      ctx.strokeStyle = '#4A3129';
      ctx.lineWidth = Math.max(3.5, s * 0.24);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(s * 0.28, -s * 1.4, s * 0.1, -s * 2.7);
      ctx.stroke();
      ctx.strokeStyle = '#8D6E63';
      ctx.lineWidth = Math.max(1.2, s * 0.06);
      ctx.stroke();

      for (let f = -2; f <= 2; f++) {
        ctx.save();
        ctx.translate(s * 0.1, -s * 2.7);
        ctx.rotate(f * 0.52);
        const leafGrad = ctx.createLinearGradient(0, -s * 0.16, s * 1.1, s * 0.16);
        leafGrad.addColorStop(0, '#14532D');
        leafGrad.addColorStop(0.5, '#16A34A');
        leafGrad.addColorStop(1, '#86EFAC'); // wet rain specular rim
        ctx.fillStyle = leafGrad;
        ctx.beginPath();
        ctx.ellipse(s * 0.55, 0, s * 0.65, s * 0.16, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    } else if (prop.kind === 'vent') {
      // Basalt volcanic fumarole with radial emissive magma bloom
      const ventPulse = 0.72 + 0.28 * Math.sin(this.clockTime * 4.5 + prop.seed * 8);
      const lavaBloom = ctx.createRadialGradient(0, -s * 0.72, s * 0.08, 0, -s * 0.72, s * 1.15);
      lavaBloom.addColorStop(0, `rgba(253, 224, 71, ${(0.55 * ventPulse).toFixed(3)})`);
      lavaBloom.addColorStop(0.4, `rgba(249, 115, 22, ${(0.32 * ventPulse).toFixed(3)})`);
      lavaBloom.addColorStop(1, 'rgba(249, 115, 22, 0)');
      ctx.fillStyle = lavaBloom;
      ctx.beginPath();
      ctx.arc(0, -s * 0.72, s * 1.15, 0, Math.PI * 2);
      ctx.fill();

      const rockGrad = ctx.createLinearGradient(-s * 0.7, 0, s * 0.7, -s * 0.68);
      rockGrad.addColorStop(0, '#1C1917');
      rockGrad.addColorStop(0.58, '#44403C');
      rockGrad.addColorStop(1, '#EA580C'); // magma bounce on rim
      ctx.fillStyle = rockGrad;
      ctx.beginPath();
      ctx.moveTo(-s * 0.72, s * 0.1);
      ctx.lineTo(-s * 0.35, -s * 0.68);
      ctx.lineTo(s * 0.35, -s * 0.68);
      ctx.lineTo(s * 0.72, s * 0.1);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#FEF08A';
      ctx.beginPath();
      ctx.ellipse(0, -s * 0.68, s * 0.3, s * 0.08, 0, 0, Math.PI * 2);
      ctx.fill();

      // Volumetric rising smoke column above active volcanic vent
      for (let p = 0; p < 4; p++) {
        const phase = (this.clockTime * 0.42 + p * 0.25 + prop.x * 0.07) % 1;
        const px = Math.sin(this.clockTime * 1.3 + p * 1.9 + prop.x) * s * 0.28 + phase * s * 0.55;
        const py = -s * 0.8 - phase * s * 2.4;
        const pr = s * (0.28 + phase * 0.58);
        const alpha = Math.sin(phase * Math.PI) * 0.38;
        const sg = ctx.createRadialGradient(px, py + pr * 0.18, pr * 0.1, px, py, pr);
        sg.addColorStop(0, `rgba(249, 115, 22, ${(alpha * (1 - phase) * 0.9).toFixed(3)})`);
        sg.addColorStop(0.45, `rgba(68, 64, 60, ${(alpha * 0.9).toFixed(3)})`);
        sg.addColorStop(1, 'rgba(28, 25, 23, 0)');
        ctx.fillStyle = sg;
        ctx.beginPath();
        ctx.arc(px, py, pr, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (prop.kind === 'cactus') {
      const cGrad = ctx.createLinearGradient(-s * 0.2, 0, s * 0.2, 0);
      cGrad.addColorStop(0, mixColorHex(this.stage.accentPropColor, '#050814', 0.34));
      cGrad.addColorStop(0.55, this.stage.accentPropColor);
      cGrad.addColorStop(1, mixColorHex(this.stage.accentPropColor, this.pbrLight.specColor, 0.3 * this.pbrLight.intensity));
      ctx.fillStyle = cGrad;
      ctx.beginPath();
      ctx.roundRect(-s * 0.16, -s * 1.9, s * 0.32, s * 2.0, s * 0.16);
      ctx.fill();
      ctx.beginPath();
      ctx.roundRect(-s * 0.58, -s * 1.35, s * 0.45, s * 0.22, s * 0.1);
      ctx.roundRect(-s * 0.58, -s * 1.75, s * 0.22, s * 0.55, s * 0.1);
      ctx.fill();
      ctx.beginPath();
      ctx.roundRect(s * 0.12, -s * 1.15, s * 0.45, s * 0.22, s * 0.1);
      ctx.roundRect(s * 0.35, -s * 1.55, s * 0.22, s * 0.55, s * 0.1);
      ctx.fill();
    } else if (prop.kind === 'bush') {
      const bushGrad = ctx.createRadialGradient(s * 0.18, -s * 0.52, s * 0.06, 0, -s * 0.22, s * 0.72);
      bushGrad.addColorStop(0, mixColorHex(this.stage.surfaceHighlight, this.pbrLight.specColor, 0.28 * this.pbrLight.intensity));
      bushGrad.addColorStop(0.55, this.stage.surfaceColor);
      bushGrad.addColorStop(1, mixColorHex(this.stage.surfaceColor, '#050814', 0.45));
      ctx.fillStyle = bushGrad;
      ctx.beginPath();
      ctx.arc(-s * 0.35, -s * 0.2, s * 0.38, 0, Math.PI * 2);
      ctx.arc(s * 0.3, -s * 0.18, s * 0.34, 0, Math.PI * 2);
      ctx.arc(0, -s * 0.38, s * 0.44, 0, Math.PI * 2);
      ctx.fill();
    } else if (prop.kind === 'crater') {
      ctx.fillStyle = 'rgba(5, 8, 20, 0.48)';
      ctx.beginPath();
      ctx.ellipse(0, s * 0.08, s * 0.9, s * 0.22, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.34)';
      ctx.lineWidth = Math.max(1.2, s * 0.05);
      ctx.beginPath();
      ctx.ellipse(0, s * 0.08, s * 0.92, s * 0.22, 0, Math.PI * 0.95, Math.PI * 1.98);
      ctx.stroke();
    } else {
      // Faceted normal-lit PBR rock / glacial crystal boulder
      const rockBase =
        this.stage.id === 'canyon'
          ? '#9C4B32'
          : this.stage.id === 'arctic'
          ? '#38BDF8'
          : this.stage.id === 'volcano'
          ? '#44403C'
          : '#64748B';
      // Shadow left facet
      ctx.fillStyle = mixColorHex(rockBase, '#050814', 0.42);
      ctx.beginPath();
      ctx.moveTo(-s * 0.55, s * 0.1);
      ctx.lineTo(-s * 0.35, -s * 0.45);
      ctx.lineTo(s * 0.05, -s * 0.18);
      ctx.lineTo(-s * 0.08, s * 0.1);
      ctx.closePath();
      ctx.fill();
      // Sunlit right facet
      ctx.fillStyle = mixColorHex(rockBase, this.pbrLight.specColor, this.stage.id === 'arctic' ? 0.52 : 0.26 * this.pbrLight.intensity);
      ctx.beginPath();
      ctx.moveTo(-s * 0.35, -s * 0.45);
      ctx.lineTo(s * 0.15, -s * 0.52);
      ctx.lineTo(s * 0.55, s * 0.1);
      ctx.lineTo(-s * 0.08, s * 0.1);
      ctx.lineTo(s * 0.05, -s * 0.18);
      ctx.closePath();
      ctx.fill();

      // Specular bevel edge / ice crystal glint
      ctx.strokeStyle = rgbaFromHex(this.pbrLight.rimColor, this.stage.id === 'arctic' ? 0.8 : 0.38);
      ctx.lineWidth = Math.max(1.2, s * 0.045);
      ctx.beginPath();
      ctx.moveTo(-s * 0.35, -s * 0.45);
      ctx.lineTo(s * 0.15, -s * 0.52);
      ctx.lineTo(s * 0.52, s * 0.05);
      ctx.stroke();

      if (this.stage.id === 'arctic') {
        ctx.fillStyle = '#F8FAFC';
        ctx.beginPath();
        ctx.moveTo(-s * 0.35, -s * 0.45);
        ctx.lineTo(s * 0.15, -s * 0.52);
        ctx.lineTo(s * 0.24, -s * 0.26);
        ctx.lineTo(-s * 0.28, -s * 0.24);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.restore();
  }

  private drawDistanceMarkers(
    ctx: CanvasRenderingContext2D,
    minWorldX: number,
    maxWorldX: number,
    wx2sx: (x: number) => number,
    wy2sy: (y: number) => number,
    scale: number
  ): void {
    const firstMark = Math.max(100, Math.floor((minWorldX - 4) / 100) * 100);
    for (let m = firstMark; m <= maxWorldX + 10; m += 100) {
      const wx = m + 4;
      const wy = this.terrain.getHeight(wx);
      const sx = wx2sx(wx);
      const sy = wy2sy(wy);

      ctx.save();
      ctx.strokeStyle = createPbrMetalGradient(ctx, sx - 2, sy, sx + 2, sy, this.pbrLight, '#E2E8F0');
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(sx, sy + 4);
      ctx.lineTo(sx, sy - scale * 2.1);
      ctx.stroke();

      const flagGrad = ctx.createLinearGradient(sx, sy - scale * 2.1, sx + scale * 1.55, sy - scale * 1.4);
      flagGrad.addColorStop(0, '#FEF08A');
      flagGrad.addColorStop(0.5, '#F59E0B');
      flagGrad.addColorStop(1, '#B45309');
      ctx.fillStyle = flagGrad;
      ctx.beginPath();
      ctx.moveTo(sx, sy - scale * 2.1);
      ctx.lineTo(sx + scale * 1.55, sy - scale * 1.75);
      ctx.lineTo(sx, sy - scale * 1.4);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#0F172A';
      ctx.font = `800 ${Math.max(10, Math.round(scale * 0.36))}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${m}m`, sx + 5, sy - scale * 1.74);
      ctx.restore();
    }

    if (this.bestDistance >= 15) {
      const bx = this.bestDistance + 4;
      if (bx >= minWorldX - 4 && bx <= maxWorldX + 4) {
        const by = this.terrain.getHeight(bx);
        const sx = wx2sx(bx);
        const sy = wy2sy(by);
        ctx.save();
        ctx.strokeStyle = '#38BDF8';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(sx, sy + 4);
        ctx.lineTo(sx, sy - scale * 2.5);
        ctx.stroke();

        ctx.fillStyle = '#0EA5E9';
        ctx.beginPath();
        ctx.roundRect(sx, sy - scale * 2.5, scale * 1.85, scale * 0.65, 4);
        ctx.fill();

        ctx.fillStyle = '#FFFFFF';
        ctx.font = `700 ${Math.max(10, Math.round(scale * 0.32))}px "Plus Jakarta Sans", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`BEST ${this.bestDistance}m`, sx + scale * 0.92, sy - scale * 2.17);
        ctx.restore();
      }
    }
  }

  private drawTerrain(
    ctx: CanvasRenderingContext2D,
    minWorldX: number,
    maxWorldX: number,
    canvasHeight: number,
    wx2sx: (x: number) => number,
    wy2sy: (y: number) => number,
    scale: number
  ): void {
    const step = 0.45;
    const startX = Math.floor(minWorldX / step) * step;
    const points: Array<{ sx: number; sy: number; wx: number }> = [];

    for (let wx = startX; wx <= maxWorldX + step; wx += step) {
      const wy = this.terrain.getHeight(wx);
      points.push({ sx: wx2sx(wx), sy: wy2sy(wy), wx });
    }
    if (points.length < 2) return;

    const sp = STAGE_PBR[this.stage.id];
    const soilGrad = ctx.createLinearGradient(0, points[0].sy - 40, 0, canvasHeight);
    soilGrad.addColorStop(0, this.stage.soilTop);
    soilGrad.addColorStop(0.42, this.stage.soilDeep);
    soilGrad.addColorStop(1, '#090D16');

    // Build terrain silhouette path helper
    const traceTerrainPath = () => {
      ctx.beginPath();
      ctx.moveTo(points[0].sx, points[0].sy);
      for (let i = 1; i < points.length; i++) {
        ctx.lineTo(points[i].sx, points[i].sy);
      }
      ctx.lineTo(points[points.length - 1].sx, canvasHeight + 40);
      ctx.lineTo(points[0].sx, canvasHeight + 40);
      ctx.closePath();
    };

    ctx.fillStyle = soilGrad;
    traceTerrainPath();
    ctx.fill();

    // Photoscanned Seamless PBR Terrain with Multi-Layer Parallax Occlusion Mapping (POM)!
    const photoPat = this.pbr.getPhotoTerrainPattern(ctx, this.stage.id);
    const photoOccPat = this.pbr.getPhotoOcclusionPattern(ctx, this.stage.id);
    const bedrockPat = photoPat ?? this.pbr.getTerrainPattern(ctx, this.stage.id);
    const microPat = this.pbr.getTerrainMicroNormal(ctx, this.stage.id);
    if (bedrockPat || microPat || photoOccPat) {
      ctx.save();
      traceTerrainPath();
      ctx.clip();
      const patOriginX = wx2sx(0);
      const patOriginY = wy2sy(0);
      const texScale = photoPat
        ? Math.max(0.68, scale / 34)
        : Math.max(0.75, scale / 26);

      // POM Layer 0: Deep recessed occluded stratum shifting with camera view (genuine 3D crevice relief!)
      if (photoOccPat) {
        ctx.save();
        const pomShiftX = (this.camX * scale) * 0.18;
        const pomShiftY = (this.camY * scale) * 0.08;
        const occScale = texScale * 1.18;
        ctx.translate(patOriginX + pomShiftX, patOriginY - pomShiftY);
        ctx.scale(occScale, occScale);
        ctx.globalAlpha = 0.72;
        ctx.fillStyle = photoOccPat;
        ctx.fillRect(
          (points[0].sx - (patOriginX + pomShiftX)) / occScale - 48,
          (-(patOriginY - pomShiftY)) / occScale - 48,
          (points[points.length - 1].sx - points[0].sx) / occScale + 128,
          (canvasHeight + 140) / occScale
        );
        ctx.restore();
      }

      // POM Layer 1: Mid-depth parallax rock face (soft recessed step + depth blend)
      if (bedrockPat && photoOccPat) {
        ctx.save();
        const midShiftX = (this.camX * scale) * 0.075;
        const midShiftY = (this.camY * scale) * 0.035;
        const midScale = texScale * 1.07;
        ctx.translate(patOriginX + midShiftX, patOriginY - midShiftY);
        ctx.scale(midScale, midScale);
        ctx.globalAlpha = 0.42;
        ctx.fillStyle = bedrockPat;
        ctx.fillRect(
          (points[0].sx - (patOriginX + midShiftX)) / midScale - 32,
          (-(patOriginY - midShiftY)) / midScale - 32,
          (points[points.length - 1].sx - points[0].sx) / midScale + 96,
          (canvasHeight + 100) / midScale
        );
        ctx.restore();
      }

      // POM Layer 2: World-locked foreground photoscanned albedo (zero tire slip!)
      ctx.save();
      ctx.translate(patOriginX, patOriginY);
      ctx.scale(texScale, texScale);
      if (bedrockPat) {
        ctx.globalAlpha = photoPat
          ? this.stage.id === 'moon' || this.stage.id === 'volcano'
            ? 0.92
            : 0.84
          : this.stage.id === 'volcano'
          ? 0.92
          : 0.85;
        ctx.fillStyle = bedrockPat;
        ctx.fillRect(
          (points[0].sx - patOriginX) / texScale - 16,
          (-patOriginY) / texScale - 16,
          (points[points.length - 1].sx - points[0].sx) / texScale + 64,
          (canvasHeight + 80) / texScale
        );
      }
      if (microPat) {
        ctx.globalAlpha = photoPat ? 0.24 : 0.45;
        ctx.fillStyle = microPat;
        ctx.fillRect(
          (points[0].sx - patOriginX) / texScale - 16,
          (-patOriginY) / texScale - 16,
          (points[points.length - 1].sx - points[0].sx) / texScale + 64,
          (canvasHeight + 80) / texScale
        );
      }
      ctx.restore();

      // Atmospheric depth & stage albedo harmonizer over the photoscan
      const depthTint = ctx.createLinearGradient(0, points[0].sy - 30, 0, canvasHeight);
      depthTint.addColorStop(0, rgbaFromHex(this.stage.soilTop, 0.22));
      depthTint.addColorStop(0.5, rgbaFromHex(this.stage.soilDeep, 0.36));
      depthTint.addColorStop(1, 'rgba(5, 8, 18, 0.72)');
      ctx.fillStyle = depthTint;
      ctx.fillRect(points[0].sx, 0, points[points.length - 1].sx - points[0].sx, canvasHeight + 40);

      ctx.restore();
    }

    // Volcanic emissive molten magma pulse beneath cracked basalt
    if (this.stage.id === 'volcano') {
      const pulse = 0.24 + 0.14 * Math.sin(this.clockTime * 3.1);
      ctx.save();
      traceTerrainPath();
      ctx.clip();
      const lavaGlow = ctx.createLinearGradient(0, canvasHeight - scale * 5, 0, canvasHeight);
      lavaGlow.addColorStop(0, 'rgba(249, 115, 22, 0)');
      lavaGlow.addColorStop(1, `rgba(249, 115, 22, ${pulse.toFixed(3)})`);
      ctx.fillStyle = lavaGlow;
      ctx.fillRect(points[0].sx, canvasHeight - scale * 5, points[points.length - 1].sx - points[0].sx, scale * 5 + 40);
      ctx.restore();
    }

    // Rich bedrock strata bands with ambient occlusion depth
    ctx.fillStyle = 'rgba(0, 0, 0, 0.2)';
    ctx.beginPath();
    const bandOffset = scale * 0.9;
    ctx.moveTo(points[0].sx, points[0].sy + bandOffset);
    for (let i = 1; i < points.length; i++) {
      ctx.lineTo(
        points[i].sx,
        points[i].sy + bandOffset + Math.sin(points[i].wx * 0.42) * scale * 0.16
      );
    }
    ctx.lineTo(points[points.length - 1].sx, canvasHeight + 40);
    ctx.lineTo(points[0].sx, canvasHeight + 40);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.beginPath();
    const deepOffset = scale * 2.15;
    ctx.moveTo(points[0].sx, points[0].sy + deepOffset);
    for (let i = 1; i < points.length; i++) {
      ctx.lineTo(
        points[i].sx,
        points[i].sy + deepOffset + Math.cos(points[i].wx * 0.3) * scale * 0.22
      );
    }
    ctx.lineTo(points[points.length - 1].sx, canvasHeight + 40);
    ctx.lineTo(points[0].sx, canvasHeight + 40);
    ctx.closePath();
    ctx.fill();

    // Embedded geological 3D normal-lit pebbles & mineral highlights
    ctx.save();
    const rockStart = Math.floor(minWorldX / 2.2) * 2.2;
    for (let rx = rockStart; rx <= maxWorldX; rx += 2.2) {
      const hash = Math.abs(Math.sin(rx * 12.9898) * 43758.5453) % 1;
      const ry = this.terrain.getHeight(rx) - 0.85 - hash * 1.9;
      const sx = wx2sx(rx + (hash - 0.5) * 0.8);
      const sy = wy2sy(ry);
      const rPx = Math.max(2.5, scale * (0.12 + (hash % 0.14)));
      // Cast shadow below pebble
      ctx.fillStyle = 'rgba(2, 6, 23, 0.38)';
      ctx.beginPath();
      ctx.ellipse(sx + rPx * 0.22, sy + rPx * 0.28, rPx * 1.38, rPx * 0.86, hash * 2.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle =
        this.stage.id === 'volcano' && hash > 0.7
          ? 'rgba(249, 115, 22, 0.45)'
          : this.stage.id === 'arctic' && hash > 0.55
          ? 'rgba(125, 211, 252, 0.38)'
          : 'rgba(15, 23, 42, 0.36)';
      ctx.beginPath();
      ctx.ellipse(sx, sy, rPx * 1.35, rPx * 0.85, hash * 2.1, 0, Math.PI * 2);
      ctx.fill();
      // Top specular mineral glint
      ctx.fillStyle =
        this.stage.id === 'volcano' && hash > 0.7
          ? 'rgba(253, 224, 71, 0.55)'
          : rgbaFromHex(this.pbrLight.specColor, this.stage.id === 'arctic' ? 0.48 : 0.18);
      ctx.beginPath();
      ctx.ellipse(sx - rPx * 0.22, sy - rPx * 0.22, rPx * 0.65, rPx * 0.34, hash * 2.1, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Deep bevel shadow directly below the top surface layer
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.3)';
    ctx.lineWidth = Math.max(9, scale * 0.48);
    ctx.beginPath();
    ctx.moveTo(points[0].sx, points[0].sy + scale * 0.24);
    for (let i = 1; i < points.length; i++) {
      ctx.lineTo(points[i].sx, points[i].sy + scale * 0.24);
    }
    ctx.stroke();

    // Primary surface rim (turf / sandstone / wet jungle / glacier ice / basalt / regolith)
    ctx.strokeStyle = this.stage.surfaceColor;
    ctx.lineWidth = Math.max(8, scale * 0.42);
    ctx.beginPath();
    ctx.moveTo(points[0].sx, points[0].sy + scale * 0.12);
    for (let i = 1; i < points.length; i++) {
      ctx.lineTo(points[i].sx, points[i].sy + scale * 0.12);
    }
    ctx.stroke();

    // Slope-aware PBR directional normal lighting & dynamic sky reflection sheen along the surface crest!
    const isReflectiveGround =
      this.stage.id === 'arctic' || this.stage.id === 'jungle' || this.pbrLight.wetness > 0.45;
    ctx.lineWidth = Math.max(3, scale * 0.14);
    for (let i = 1; i < points.length; i++) {
      const p0 = points[i - 1];
      const p1 = points[i];
      const dx = p1.sx - p0.sx;
      const dy = p1.sy - p0.sy;
      const len = Math.hypot(dx, dy) || 1;
      // Normal in world space (+Y up => screen -dy is world +Y)
      const wnx = dy / len;
      const wny = dx / len;
      const nDotL = Math.max(0, wnx * this.pbrLight.sunDirX + wny * this.pbrLight.sunDirY);
      const specPow = Math.pow(nDotL, sp.roughness < 0.4 ? 6 : 2.5);
      if (specPow > 0.22) {
        ctx.strokeStyle = rgbaFromHex(
          this.pbrLight.specColor,
          Math.min(0.95, specPow * (0.45 + (1 - sp.roughness) * 0.5) * this.pbrLight.intensity)
        );
      } else {
        ctx.strokeStyle = this.stage.surfaceHighlight;
      }
      ctx.beginPath();
      ctx.moveTo(p0.sx, p0.sy - scale * 0.02);
      ctx.lineTo(p1.sx, p1.sy - scale * 0.02);
      ctx.stroke();

      // Dynamic sky reflection shimmer on flatter icy/wet terrain segments
      if (isReflectiveGround && wny > 0.86) {
        const reflAlpha = (wny - 0.86) * 2.8 * (0.45 + this.pbrLight.wetness * 0.5) * this.pbrLight.intensity;
        ctx.strokeStyle = rgbaFromHex(this.pbrLight.skyHorizon, Math.min(0.72, reflAlpha));
        ctx.lineWidth = Math.max(2, scale * 0.09);
        ctx.beginPath();
        ctx.moveTo(p0.sx, p0.sy + scale * 0.08);
        ctx.lineTo(p1.sx, p1.sy + scale * 0.08);
        ctx.stroke();
        ctx.lineWidth = Math.max(3, scale * 0.14);
      }
    }

    // Dynamic shimmering surface glints (snow crystal / wet rain / quartz mica / lava sparkle)
    const glintStart = Math.floor(minWorldX / 2.5) * 2.5;
    ctx.save();
    for (let gx = glintStart; gx <= maxWorldX; gx += 2.5) {
      const h = Math.abs(Math.sin(gx * 78.233 + 19.7) * 43758.5453) % 1;
      if (h > sp.glintDensity) continue;
      const tw = Math.max(0, Math.sin(this.clockTime * 3.8 + gx * 1.9));
      if (tw < 0.45) continue;
      const gy = this.terrain.getHeight(gx) + 0.04;
      ctx.fillStyle = rgbaFromHex(
        this.stage.id === 'volcano' ? '#FDE047' : this.pbrLight.specColor,
        (tw - 0.45) * 1.45 * this.pbrLight.intensity
      );
      const gsx = wx2sx(gx);
      const gsy = wy2sy(gy);
      ctx.beginPath();
      ctx.arc(gsx, gsy, Math.max(1.2, scale * 0.065 * tw), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Fine surface tufts along grassy/jungle/arctic slopes
    if (this.stage.id === 'countryside' || this.stage.id === 'jungle' || this.stage.id === 'arctic') {
      ctx.strokeStyle = this.stage.surfaceHighlight;
      ctx.lineWidth = Math.max(1.5, scale * 0.06);
      const tuftStart = Math.floor(minWorldX / 1.4) * 1.4;
      ctx.beginPath();
      for (let tx = tuftStart; tx <= maxWorldX; tx += 1.4) {
        const ty = this.terrain.getHeight(tx);
        const sx = wx2sx(tx);
        const sy = wy2sy(ty);
        const tilt = Math.sin(tx * 3.7) * scale * 0.1;
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + tilt, sy - scale * 0.22);
      }
      ctx.stroke();
    }
  }

  private drawPickup(
    ctx: CanvasRenderingContext2D,
    item: PickupItem,
    wx2sx: (x: number) => number,
    wy2sy: (y: number) => number,
    scale: number
  ): void {
    const bob = Math.sin(this.clockTime * 3.8 + item.bobPhase) * 0.12;
    const sx = wx2sx(item.x);
    const sy = wy2sy(item.y + bob);

    ctx.save();
    ctx.translate(sx, sy);

    if (item.kind === 'coin') {
      const r = scale * 0.43;
      const spinX = 0.72 + 0.28 * Math.abs(Math.cos(this.clockTime * 3.4 + item.bobPhase));
      ctx.scale(spinX, 1);

      // Soft metallic halo bloom
      const coinBloom = ctx.createRadialGradient(0, 0, r * 0.4, 0, 0, r * 1.5);
      coinBloom.addColorStop(0, 'rgba(250, 204, 21, 0.32)');
      coinBloom.addColorStop(1, 'rgba(250, 204, 21, 0)');
      ctx.fillStyle = coinBloom;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.5, 0, Math.PI * 2);
      ctx.fill();

      const coinRimGrad = ctx.createLinearGradient(-r, -r, r, r);
      coinRimGrad.addColorStop(0, '#FEF9C3');
      coinRimGrad.addColorStop(0.28, '#FACC15');
      coinRimGrad.addColorStop(0.65, '#D97706');
      coinRimGrad.addColorStop(1, '#78350F');
      ctx.fillStyle = coinRimGrad;
      ctx.strokeStyle = '#78350F';
      ctx.lineWidth = Math.max(1.8, scale * 0.06);
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      const coinFaceGrad = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.08, 0, 0, r * 0.78);
      coinFaceGrad.addColorStop(0, '#FFFFFF');
      coinFaceGrad.addColorStop(0.32, '#FEF08A');
      coinFaceGrad.addColorStop(0.75, '#F59E0B');
      coinFaceGrad.addColorStop(1, '#B45309');
      ctx.fillStyle = coinFaceGrad;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.75, 0, Math.PI * 2);
      ctx.fill();

      // Rotating anisotropic specular glint sweep
      const glintX = Math.sin(this.clockTime * 3.4 + item.bobPhase) * r * 0.52;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.42)';
      ctx.beginPath();
      ctx.ellipse(glintX, -r * 0.12, r * 0.16, r * 0.65, 0.38, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#78350F';
      ctx.font = `800 ${Math.max(9, Math.round(r * 0.88))}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(item.value), 0, 0.5);
    } else if (item.kind === 'nitro') {
      const w = scale * 0.64;
      const h = scale * 1.02;

      const pulse = 0.28 + 0.14 * Math.sin(this.clockTime * 6.5);
      const glow = ctx.createRadialGradient(0, 0, w * 0.2, 0, 0, scale * 0.92);
      glow.addColorStop(0, `rgba(249, 115, 22, ${pulse.toFixed(3)})`);
      glow.addColorStop(1, 'rgba(249, 115, 22, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, scale * 0.92, 0, Math.PI * 2);
      ctx.fill();

      // Brushed anodized cylindrical tank shading
      const cylGrad = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
      cylGrad.addColorStop(0, '#0C4A6E');
      cylGrad.addColorStop(0.28, '#38BDF8');
      cylGrad.addColorStop(0.5, '#E0F2FE');
      cylGrad.addColorStop(0.75, '#0284C7');
      cylGrad.addColorStop(1, '#082F49');
      ctx.fillStyle = cylGrad;
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = Math.max(2, scale * 0.065);
      ctx.beginPath();
      ctx.roundRect(-w / 2, -h * 0.4, w, h * 0.85, scale * 0.16);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = createPbrMetalGradient(ctx, -w * 0.22, -h * 0.58, w * 0.22, -h * 0.58, this.pbrLight, '#F97316');
      ctx.beginPath();
      ctx.roundRect(-w * 0.22, -h * 0.58, w * 0.44, h * 0.2, 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#FEF08A';
      ctx.beginPath();
      ctx.moveTo(w * 0.06, -h * 0.24);
      ctx.lineTo(-w * 0.22, h * 0.04);
      ctx.lineTo(-w * 0.02, h * 0.04);
      ctx.lineTo(-w * 0.1, h * 0.3);
      ctx.lineTo(w * 0.22, -h * 0.02);
      ctx.lineTo(w * 0.02, -h * 0.02);
      ctx.closePath();
      ctx.fill();
    } else if (item.kind === 'magnet') {
      const pulse = 0.28 + 0.14 * Math.sin(this.clockTime * 5.8);
      const glow = ctx.createRadialGradient(0, 0, scale * 0.1, 0, 0, scale * 0.92);
      glow.addColorStop(0, `rgba(56, 189, 248, ${pulse.toFixed(3)})`);
      glow.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, scale * 0.92, 0, Math.PI * 2);
      ctx.fill();

      const r = scale * 0.38;
      ctx.lineCap = 'butt';
      ctx.strokeStyle = '#7F1D1D';
      ctx.lineWidth = Math.max(5, scale * 0.24);
      ctx.beginPath();
      ctx.arc(0, scale * 0.05, r, Math.PI, 0, false);
      ctx.stroke();

      const magGrad = ctx.createLinearGradient(-r, -r, r, r);
      magGrad.addColorStop(0, '#FCA5A5');
      magGrad.addColorStop(0.42, '#EF4444');
      magGrad.addColorStop(1, '#991B1B');
      ctx.strokeStyle = magGrad;
      ctx.lineWidth = Math.max(3.5, scale * 0.18);
      ctx.beginPath();
      ctx.arc(0, scale * 0.05, r, Math.PI, 0, false);
      ctx.stroke();

      // Brushed chrome pole tips
      const tipGrad = createPbrMetalGradient(ctx, -r, 0, r, 0, this.pbrLight, '#E2E8F0');
      ctx.fillStyle = tipGrad;
      ctx.fillRect(-r - scale * 0.11, scale * 0.05, scale * 0.22, scale * 0.26);
      ctx.fillRect(r - scale * 0.11, scale * 0.05, scale * 0.22, scale * 0.26);
    } else if (item.kind === 'shield') {
      const pulse = 0.28 + 0.14 * Math.sin(this.clockTime * 5.8);
      const glow = ctx.createRadialGradient(0, 0, scale * 0.1, 0, 0, scale * 0.96);
      glow.addColorStop(0, `rgba(52, 211, 153, ${pulse.toFixed(3)})`);
      glow.addColorStop(1, 'rgba(52, 211, 153, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, scale * 0.96, 0, Math.PI * 2);
      ctx.fill();

      const w = scale * 0.44;
      const h = scale * 0.52;
      const shGrad = ctx.createLinearGradient(-w, -h, w, h);
      shGrad.addColorStop(0, '#D1FAE5');
      shGrad.addColorStop(0.35, '#10B981');
      shGrad.addColorStop(0.75, '#047857');
      shGrad.addColorStop(1, '#064E3B');
      ctx.fillStyle = shGrad;
      ctx.strokeStyle = '#ECFDF5';
      ctx.lineWidth = Math.max(2, scale * 0.065);
      ctx.beginPath();
      ctx.moveTo(0, -h);
      ctx.lineTo(w, -h * 0.5);
      ctx.lineTo(w * 0.78, h * 0.45);
      ctx.lineTo(0, h);
      ctx.lineTo(-w * 0.78, h * 0.45);
      ctx.lineTo(-w, -h * 0.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Inner crystal facet reflection
      ctx.fillStyle = 'rgba(255, 255, 255, 0.34)';
      ctx.beginPath();
      ctx.moveTo(0, -h * 0.82);
      ctx.lineTo(w * 0.55, -h * 0.42);
      ctx.lineTo(0, h * 0.15);
      ctx.lineTo(-w * 0.45, -h * 0.3);
      ctx.closePath();
      ctx.fill();
    } else {
      const w = scale * 0.82;
      const h = scale * 0.96;

      const pulse = 0.28 + 0.12 * Math.sin(this.clockTime * 5);
      const glow = ctx.createRadialGradient(0, 0, scale * 0.15, 0, 0, scale * 0.9);
      glow.addColorStop(0, `rgba(239, 68, 68, ${pulse.toFixed(3)})`);
      glow.addColorStop(1, 'rgba(239, 68, 68, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, scale * 0.9, 0, Math.PI * 2);
      ctx.fill();

      // Glossy clearcoat red steel jerrycan
      const canGrad = ctx.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
      canGrad.addColorStop(0, '#FCA5A5');
      canGrad.addColorStop(0.24, '#EF4444');
      canGrad.addColorStop(0.68, '#B91C1C');
      canGrad.addColorStop(1, '#450A0A');
      ctx.fillStyle = canGrad;
      ctx.strokeStyle = '#450A0A';
      ctx.lineWidth = Math.max(2, scale * 0.065);
      ctx.beginPath();
      ctx.roundRect(-w / 2, -h / 2, w, h, scale * 0.12);
      ctx.fill();
      ctx.stroke();

      // Glossy specular top highlight bar
      ctx.fillStyle = 'rgba(255, 255, 255, 0.32)';
      ctx.beginPath();
      ctx.roundRect(-w * 0.38, -h * 0.44, w * 0.76, h * 0.1, 2);
      ctx.fill();

      ctx.fillStyle = '#F8FAFC';
      ctx.beginPath();
      ctx.roundRect(-w * 0.28, -h * 0.32, w * 0.34, h * 0.12, 2);
      ctx.fill();

      ctx.fillStyle = createPbrMetalGradient(ctx, w * 0.14, -h * 0.62, w * 0.36, -h * 0.46, this.pbrLight, '#FACC15');
      ctx.beginPath();
      ctx.roundRect(w * 0.14, -h * 0.62, w * 0.22, h * 0.16, 2);
      ctx.fill();

      ctx.strokeStyle = '#FEE2E2';
      ctx.lineWidth = Math.max(1.5, scale * 0.055);
      ctx.beginPath();
      ctx.moveTo(-w * 0.24, -h * 0.04);
      ctx.lineTo(w * 0.24, h * 0.3);
      ctx.moveTo(w * 0.24, -h * 0.04);
      ctx.lineTo(-w * 0.24, h * 0.3);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawVehicle(
    ctx: CanvasRenderingContext2D,
    wx2sx: (x: number) => number,
    wy2sy: (y: number) => number,
    scale: number
  ): void {
    const cosA = Math.cos(this.angle);
    const sinA = Math.sin(this.angle);
    const offsets = [this.vehicle.rearOffset, this.vehicle.frontOffset];

    // Power-up Auras (Magnet ring & Shield bubble)
    const cx = wx2sx(this.x);
    const cy = wy2sy(this.y);

    // 0. Dynamic Ground Contact Ambient Occlusion Shadows (projected onto exact terrain slope)
    const drawShadowAt = (worldX: number, worldY: number, baseHalfW: number, maxAlpha: number) => {
      const groundY = this.terrain.getHeight(worldX);
      const heightAbove = Math.max(0, worldY - groundY);
      if (heightAbove > 4.2) return;
      const proximity = Math.max(0, 1 - heightAbove / 4.2);
      const slope =
        (this.terrain.getHeight(worldX + 0.25) - this.terrain.getHeight(worldX - 0.25)) / 0.5;
      const slopeAngle = Math.atan(slope);
      const shadowSX = wx2sx(worldX);
      const shadowSY = wy2sy(groundY) + scale * 0.06;
      const rx = scale * baseHalfW * (1 + heightAbove * 0.18);
      const ry = Math.max(3, scale * 0.19 * (1 + heightAbove * 0.1));
      ctx.save();
      ctx.translate(shadowSX, shadowSY);
      ctx.rotate(-slopeAngle);
      const shGrad = ctx.createRadialGradient(0, 0, 1, 0, 0, rx);
      shGrad.addColorStop(0, `rgba(2, 6, 23, ${(maxAlpha * proximity * proximity).toFixed(3)})`);
      shGrad.addColorStop(0.65, `rgba(2, 6, 23, ${(maxAlpha * 0.42 * proximity).toFixed(3)})`);
      shGrad.addColorStop(1, 'rgba(2, 6, 23, 0)');
      ctx.fillStyle = shGrad;
      ctx.scale(1, ry / rx);
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };
    drawShadowAt(this.x, this.y - this.vehicle.wheelRadius * 0.65, this.vehicle.chassisHalfWidth * 1.15, 0.36);
    drawShadowAt(this.wheels[0].worldX, this.wheels[0].worldY - this.vehicle.wheelRadius, this.vehicle.wheelRadius * 1.25, 0.46);
    drawShadowAt(this.wheels[1].worldX, this.wheels[1].worldY - this.vehicle.wheelRadius, this.vehicle.wheelRadius * 1.25, 0.46);
    if (this.magnetTimer > 0 && !this.crashed) {
      ctx.save();
      const pulse = 1 + Math.sin(this.clockTime * 8) * 0.07;
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.arc(cx, cy, scale * 2.1 * pulse, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    if (this.hasShield && !this.crashed) {
      ctx.save();
      const sr = scale * 1.95;
      const scy = cy - scale * 0.25;
      const shieldGrad = ctx.createRadialGradient(
        cx - sr * 0.28,
        scy - sr * 0.28,
        sr * 0.15,
        cx,
        scy,
        sr
      );
      shieldGrad.addColorStop(0, 'rgba(209, 250, 229, 0.04)');
      shieldGrad.addColorStop(0.68, 'rgba(16, 185, 129, 0.10)');
      shieldGrad.addColorStop(0.92, 'rgba(52, 211, 153, 0.36)');
      shieldGrad.addColorStop(1, 'rgba(167, 243, 208, 0.62)');
      ctx.fillStyle = shieldGrad;
      ctx.strokeStyle = 'rgba(110, 231, 183, 0.78)';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(cx, scy, sr, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Specular dome Fresnel highlight arc
      ctx.strokeStyle = 'rgba(236, 253, 245, 0.68)';
      ctx.lineWidth = Math.max(1.6, scale * 0.06);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(cx, scy, sr * 0.88, -Math.PI * 0.82, -Math.PI * 0.44);
      ctx.stroke();
      ctx.restore();
    }

    // 1. Suspension struts (slimmer fork tubes for Cycle, twin anodized coil-overs for cars/trucks)
    if (this.vehicleId !== 'cycle') {
      for (let i = 0; i < 2; i++) {
        const mx = this.x + offsets[i] * cosA;
        const my = this.y + offsets[i] * sinA;
        const msx = wx2sx(mx);
        const msy = wy2sy(my);
        const wsx = wx2sx(this.wheels[i].worldX);
        const wsy = wy2sy(this.wheels[i].worldY);

        ctx.save();
        const strutGrad = createPbrMetalGradient(
          ctx,
          msx - scale * 0.1,
          msy,
          wsx + scale * 0.1,
          wsy,
          this.pbrLight,
          '#64748B'
        );
        // Dark damper housing
        ctx.strokeStyle = '#0F172A';
        ctx.lineWidth = Math.max(3.6, scale * 0.17);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(msx, msy);
        ctx.lineTo(wsx, wsy);
        ctx.stroke();

        // Brushed steel piston shaft
        ctx.strokeStyle = strutGrad;
        ctx.lineWidth = Math.max(2.2, scale * 0.1);
        ctx.beginPath();
        ctx.moveTo(msx, msy);
        ctx.lineTo(wsx, wsy);
        ctx.stroke();

        const dx = wsx - msx;
        const dy = wsy - msy;
        const len = Math.hypot(dx, dy) || 1;
        const nx = -dy / len;
        const ny = dx / len;
        const coils = 5;

        // Shadow pass under anodized coil spring
        ctx.lineJoin = 'round';
        ctx.strokeStyle = 'rgba(2, 6, 23, 0.55)';
        ctx.lineWidth = Math.max(2.4, scale * 0.105);
        ctx.beginPath();
        for (let c = 0; c <= coils; c++) {
          const t = 0.18 + (c / coils) * 0.64;
          const side = c % 2 === 0 ? -1 : 1;
          const amp = c === 0 || c === coils ? 0 : scale * 0.125;
          const px = msx + dx * t + nx * side * amp;
          const py = msy + dy * t + ny * side * amp;
          if (c === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();

        // Anodized metallic coil spring
        const coilGrad = createPbrMetalGradient(
          ctx,
          msx,
          msy,
          wsx,
          wsy,
          this.pbrLight,
          this.customization.accentColor
        );
        ctx.strokeStyle = coilGrad;
        ctx.lineWidth = Math.max(1.8, scale * 0.075);
        ctx.stroke();

        // Specular glint ticks along spring outer crests
        ctx.strokeStyle = rgbaFromHex(this.pbrLight.specColor, 0.52);
        ctx.lineWidth = Math.max(0.8, scale * 0.025);
        for (let c = 1; c < coils; c++) {
          const t = 0.18 + (c / coils) * 0.64;
          const side = c % 2 === 0 ? -1 : 1;
          const px = msx + dx * t + nx * side * scale * 0.125;
          const py = msy + dy * t + ny * side * scale * 0.125;
          ctx.beginPath();
          ctx.moveTo(px - nx * scale * 0.03, py - ny * scale * 0.03);
          ctx.lineTo(px, py);
          ctx.stroke();
        }
        ctx.restore();
      }
    } else {
      // Sleek anodized bicycle fork & rear stays connecting frame to axles
      const seatAnchorX = this.x - 0.18 * cosA - 0.34 * sinA;
      const seatAnchorY = this.y - 0.18 * sinA + 0.34 * cosA;
      const stemAnchorX = this.x + 0.56 * cosA - 0.42 * sinA;
      const stemAnchorY = this.y + 0.56 * sinA + 0.42 * cosA;
      const seatSX = wx2sx(seatAnchorX);
      const seatSY = wy2sy(seatAnchorY);
      const stemSX = wx2sx(stemAnchorX);
      const stemSY = wy2sy(stemAnchorY);
      const rearWsx = wx2sx(this.wheels[0].worldX);
      const rearWsy = wy2sy(this.wheels[0].worldY);
      const frontWsx = wx2sx(this.wheels[1].worldX);
      const frontWsy = wy2sy(this.wheels[1].worldY);

      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = Math.max(3, scale * 0.115);
      ctx.beginPath();
      ctx.moveTo(seatSX, seatSY);
      ctx.lineTo(rearWsx, rearWsy);
      ctx.stroke();

      ctx.strokeStyle = createPbrMetalGradient(
        ctx,
        seatSX,
        seatSY,
        rearWsx,
        rearWsy,
        this.pbrLight,
        this.customization.primaryColor
      );
      ctx.lineWidth = Math.max(2.1, scale * 0.082);
      ctx.beginPath();
      ctx.moveTo(seatSX, seatSY);
      ctx.lineTo(rearWsx, rearWsy);
      ctx.stroke();

      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = Math.max(3.2, scale * 0.125);
      ctx.beginPath();
      ctx.moveTo(stemSX, stemSY);
      ctx.lineTo(frontWsx, frontWsy);
      ctx.stroke();

      ctx.strokeStyle = createPbrMetalGradient(
        ctx,
        stemSX,
        stemSY,
        frontWsx,
        frontWsy,
        this.pbrLight,
        this.customization.accentColor
      );
      ctx.lineWidth = Math.max(2.3, scale * 0.092);
      ctx.beginPath();
      ctx.moveTo(stemSX, stemSY);
      ctx.lineTo(frontWsx, frontWsy);
      ctx.stroke();

      // Chrome fork stanchion glint
      ctx.strokeStyle = rgbaFromHex(this.pbrLight.specColor, 0.55);
      ctx.lineWidth = Math.max(0.9, scale * 0.025);
      ctx.beginPath();
      ctx.moveTo(stemSX + (frontWsx - stemSX) * 0.45, stemSY + (frontWsy - stemSY) * 0.45);
      ctx.lineTo(stemSX + (frontWsx - stemSX) * 0.72, stemSY + (frontWsy - stemSY) * 0.72);
      ctx.stroke();
      ctx.restore();
    }

    // 2. Chassis & Driver
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-this.angle);
    ctx.scale(scale, scale);

    if (this.nitroActiveTimer > 0 && this.fuel > 0 && !this.crashed) {
      this.drawNitroFlame(ctx);
    }

    if (this.vehicleId === 'jeep') {
      this.drawJeepBody(ctx);
    } else if (this.vehicleId === 'cycle') {
      this.drawCycleBody(ctx);
    } else if (this.vehicleId === 'moto') {
      this.drawMotoBody(ctx);
    } else if (this.vehicleId === 'thar') {
      this.drawTharBody(ctx);
    } else if (this.vehicleId === 'buggy') {
      this.drawBuggyBody(ctx);
    } else if (this.vehicleId === 'bus') {
      this.drawBusBody(ctx);
    } else if (this.vehicleId === 'monster') {
      this.drawMonsterBody(ctx);
    } else if (this.vehicleId === 'bugatti') {
      this.drawBugattiBody(ctx);
    } else if (this.vehicleId === 'tank') {
      this.drawTankBody(ctx);
    } else {
      this.drawF1Body(ctx);
    }

    ctx.restore();

    // 3. Wheels or Caterpillar Track Belt (Tank)
    if (this.vehicleId === 'tank') {
      this.drawTankTracks(
        ctx,
        wx2sx(this.wheels[0].worldX),
        wy2sy(this.wheels[0].worldY),
        wx2sx(this.wheels[1].worldX),
        wy2sy(this.wheels[1].worldY),
        this.vehicle.wheelRadius * scale,
        this.wheels[0].spinAngle
      );
    } else {
      for (let i = 0; i < 2; i++) {
        this.drawWheel(
          ctx,
          wx2sx(this.wheels[i].worldX),
          wy2sy(this.wheels[i].worldY),
          this.vehicle.wheelRadius * scale,
          this.wheels[i].spinAngle
        );
      }
    }
  }

  private drawNitroFlame(ctx: CanvasRenderingContext2D): void {
    const flicker = Math.sin(this.clockTime * 55) * 0.24 + Math.cos(this.clockTime * 37) * 0.14;
    const len = 1.15 + flicker;
    const baseY = -0.18;
    const baseX = -1.36;

    ctx.fillStyle = 'rgba(249, 115, 22, 0.88)';
    ctx.beginPath();
    ctx.moveTo(baseX, baseY - 0.22);
    ctx.lineTo(baseX - len, baseY);
    ctx.lineTo(baseX, baseY + 0.22);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = 'rgba(250, 204, 21, 0.95)';
    ctx.beginPath();
    ctx.moveTo(baseX, baseY - 0.14);
    ctx.lineTo(baseX - len * 0.72, baseY);
    ctx.lineTo(baseX, baseY + 0.14);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#E0F2FE';
    ctx.beginPath();
    ctx.moveTo(baseX, baseY - 0.08);
    ctx.lineTo(baseX - len * 0.38, baseY);
    ctx.lineTo(baseX, baseY + 0.08);
    ctx.closePath();
    ctx.fill();
  }

  private drawDriver(ctx: CanvasRenderingContext2D, hx: number, hy: number, helmetColor: string): void {
    const y = -hy;
    const lean = Math.max(-0.18, Math.min(0.18, -this.vx * 0.008));

    ctx.fillStyle = '#1E293B';
    ctx.beginPath();
    ctx.roundRect(hx - 0.16, y + 0.16, 0.34, 0.42, 0.08);
    ctx.fill();

    const wave = Math.sin(this.clockTime * 14 + this.x * 2) * 0.06;
    ctx.strokeStyle = this.customization.accentColor;
    ctx.lineWidth = 0.09;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(hx - 0.06, y + 0.18);
    ctx.quadraticCurveTo(hx - 0.32, y + 0.16 + wave, hx - 0.52, y + 0.24 - wave);
    ctx.stroke();

    ctx.save();
    ctx.translate(hx + lean, y);
    const helmGrad = ctx.createRadialGradient(-0.08, -0.09, 0.02, 0, 0, 0.24);
    helmGrad.addColorStop(0, mixColorHex(helmetColor, this.pbrLight.specColor, 0.65));
    helmGrad.addColorStop(0.55, helmetColor);
    helmGrad.addColorStop(1, mixColorHex(helmetColor, '#020617', 0.45));
    ctx.fillStyle = helmGrad;
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 0.055;
    ctx.beginPath();
    ctx.arc(0, 0, 0.23, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Clearcoat sky-reflecting helmet visor
    ctx.fillStyle = createPbrGlassGradient(ctx, 0.02, -0.1, 0.23, 0.04, this.pbrLight);
    ctx.beginPath();
    ctx.roundRect(0.02, -0.1, 0.21, 0.13, 0.04);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.beginPath();
    ctx.ellipse(-0.06, -0.11, 0.06, 0.03, -0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawDecalInsideCurrentPath(
    ctx: CanvasRenderingContext2D,
    xMin: number,
    xMax: number,
    yMin: number,
    yMax: number
  ): void {
    const { decal, decalColor, accentColor } = this.customization;
    if (decal === 'none') return;
    const w = xMax - xMin;
    const h = yMax - yMin;
    const midY = yMin + h * 0.5;

    ctx.save();
    ctx.clip();

    if (decal === 'stripe') {
      ctx.fillStyle = decalColor;
      ctx.fillRect(xMin - 0.1, midY - h * 0.16, w + 0.2, h * 0.24);
      ctx.fillStyle = accentColor;
      ctx.fillRect(xMin - 0.1, midY + h * 0.13, w + 0.2, h * 0.1);
    } else if (decal === 'flames') {
      ctx.fillStyle = decalColor;
      ctx.beginPath();
      ctx.moveTo(xMax, yMin + h * 0.16);
      ctx.quadraticCurveTo(xMin + w * 0.58, yMin + h * 0.04, xMin + w * 0.18, yMin + h * 0.32);
      ctx.quadraticCurveTo(xMin + w * 0.48, yMin + h * 0.44, xMin + w * 0.1, yMin + h * 0.6);
      ctx.quadraticCurveTo(xMin + w * 0.48, yMin + h * 0.68, xMin + w * 0.24, yMin + h * 0.88);
      ctx.quadraticCurveTo(xMin + w * 0.62, yMin + h * 0.88, xMax, yMin + h * 0.74);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = accentColor;
      ctx.beginPath();
      ctx.moveTo(xMax, yMin + h * 0.32);
      ctx.quadraticCurveTo(xMin + w * 0.66, yMin + h * 0.26, xMin + w * 0.42, yMin + h * 0.48);
      ctx.quadraticCurveTo(xMin + w * 0.62, yMin + h * 0.66, xMax, yMin + h * 0.58);
      ctx.closePath();
      ctx.fill();
    } else if (decal === 'lightning') {
      ctx.fillStyle = decalColor;
      ctx.beginPath();
      ctx.moveTo(xMin + w * 0.12, yMin + h * 0.74);
      ctx.lineTo(xMin + w * 0.47, yMin + h * 0.16);
      ctx.lineTo(xMin + w * 0.52, yMin + h * 0.45);
      ctx.lineTo(xMin + w * 0.9, yMin + h * 0.18);
      ctx.lineTo(xMin + w * 0.55, yMin + h * 0.82);
      ctx.lineTo(xMin + w * 0.5, yMin + h * 0.54);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = accentColor;
      ctx.beginPath();
      ctx.moveTo(xMin + w * 0.24, yMin + h * 0.72);
      ctx.lineTo(xMin + w * 0.49, yMin + h * 0.3);
      ctx.lineTo(xMin + w * 0.53, yMin + h * 0.5);
      ctx.lineTo(xMin + w * 0.78, yMin + h * 0.32);
      ctx.lineTo(xMin + w * 0.54, yMin + h * 0.72);
      ctx.lineTo(xMin + w * 0.5, yMin + h * 0.54);
      ctx.closePath();
      ctx.fill();
    } else if (decal === 'checkered') {
      const cols = 8;
      const cellW = w / cols;
      const cellH = h * 0.22;
      const startY = midY - cellH;
      for (let c = 0; c < cols; c++) {
        for (let r = 0; r < 2; r++) {
          ctx.fillStyle = (c + r) % 2 === 0 ? decalColor : accentColor;
          ctx.globalAlpha = (c + r) % 2 === 0 ? 0.95 : 0.45;
          ctx.fillRect(xMin + c * cellW, startY + r * cellH, cellW + 0.01, cellH);
        }
      }
      ctx.globalAlpha = 1;
    } else if (decal === 'camo') {
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = decalColor;
      ctx.beginPath();
      ctx.moveTo(xMin + w * 0.06, yMin + h * 0.16);
      ctx.lineTo(xMin + w * 0.35, yMin + h * 0.06);
      ctx.lineTo(xMin + w * 0.43, yMin + h * 0.45);
      ctx.lineTo(xMin + w * 0.15, yMin + h * 0.58);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = accentColor;
      ctx.beginPath();
      ctx.moveTo(xMin + w * 0.48, yMin + h * 0.26);
      ctx.lineTo(xMin + w * 0.75, yMin + h * 0.12);
      ctx.lineTo(xMin + w * 0.83, yMin + h * 0.56);
      ctx.lineTo(xMin + w * 0.56, yMin + h * 0.7);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = decalColor;
      ctx.beginPath();
      ctx.moveTo(xMin + w * 0.26, yMin + h * 0.56);
      ctx.lineTo(xMin + w * 0.54, yMin + h * 0.48);
      ctx.lineTo(xMin + w * 0.58, yMin + h * 0.94);
      ctx.lineTo(xMin + w * 0.24, yMin + h * 0.92);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(xMin + w * 0.72, yMin + h * 0.54);
      ctx.lineTo(xMin + w * 0.98, yMin + h * 0.38);
      ctx.lineTo(xMin + w * 0.96, yMin + h * 0.88);
      ctx.lineTo(xMin + w * 0.68, yMin + h * 0.9);
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    ctx.restore();
  }

  private createMetallicFill(
    ctx: CanvasRenderingContext2D,
    topY: number,
    botY: number,
    color = this.customization.primaryColor
  ): CanvasGradient {
    return createPbrBodyFill(
      ctx,
      topY,
      botY,
      color,
      VEHICLE_PBR[this.vehicleId],
      this.pbrLight,
      this.angle
    );
  }

  private applyVehiclePbrFinish(
    ctx: CanvasRenderingContext2D,
    xMin: number,
    xMax: number,
    yMin: number,
    yMax: number
  ): void {
    applyPbrSurfaceLayers(
      ctx,
      xMin,
      xMax,
      yMin,
      yMax,
      VEHICLE_PBR[this.vehicleId],
      this.pbrLight,
      this.angle,
      this.pbr,
      this.vehicleWetness
    );
  }

  private fillCarbonRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r = 0
  ): void {
    ctx.beginPath();
    if (r > 0) ctx.roundRect(x, y, w, h, r);
    else ctx.rect(x, y, w, h);
    ctx.fillStyle = '#0F172A';
    ctx.fill();
    if (this.pbr.carbonWeave) {
      ctx.save();
      ctx.scale(0.022, 0.022);
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = this.pbr.carbonWeave;
      ctx.fillRect(x / 0.022, y / 0.022, w / 0.022, h / 0.022);
      ctx.restore();
    }
    // Glossy clearcoat rim on carbon fiber part
    ctx.fillStyle = rgbaFromHex(this.pbrLight.specColor, 0.22 * this.pbrLight.intensity);
    ctx.fillRect(x, y, w, Math.max(0.02, h * 0.16));
  }

  private drawJeepBody(ctx: CanvasRenderingContext2D): void {
    this.drawDriver(ctx, this.vehicle.headOffsetX, this.vehicle.headOffsetY, '#F8FAFC');

    ctx.strokeStyle = '#1E293B';
    ctx.lineWidth = 0.085;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-1.05, -0.32);
    ctx.lineTo(-0.88, -1.16);
    ctx.lineTo(0.28, -1.16);
    ctx.lineTo(0.55, -0.45);
    ctx.stroke();

    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = 0.06;
    ctx.beginPath();
    ctx.moveTo(0.32, -0.45);
    ctx.lineTo(0.42, -0.95);
    ctx.stroke();

    const traceJeepBody = () => {
      ctx.beginPath();
      ctx.moveTo(-1.44, -0.1);
      ctx.lineTo(-1.38, -0.52);
      ctx.lineTo(0.32, -0.52);
      ctx.lineTo(0.45, -0.56);
      ctx.lineTo(1.38, -0.46);
      ctx.lineTo(1.48, -0.1);
      ctx.lineTo(1.36, 0.12);
      ctx.lineTo(-1.38, 0.12);
      ctx.closePath();
    };

    traceJeepBody();
    ctx.fillStyle = this.createMetallicFill(ctx, -0.56, 0.12);
    ctx.fill();
    this.drawDecalInsideCurrentPath(ctx, -1.44, 1.48, -0.56, 0.12);
    traceJeepBody();
    this.applyVehiclePbrFinish(ctx, -1.44, 1.48, -0.56, 0.12);

    traceJeepBody();
    ctx.strokeStyle = '#1E293B';
    ctx.lineWidth = 0.065;
    ctx.stroke();

    // Door panel seam & machined handle
    ctx.strokeStyle = 'rgba(2, 6, 23, 0.42)';
    ctx.lineWidth = 0.032;
    ctx.beginPath();
    ctx.moveTo(-0.18, -0.5);
    ctx.lineTo(-0.18, 0.08);
    ctx.stroke();
    ctx.fillStyle = createPbrMetalGradient(ctx, -0.05, -0.32, 0.14, -0.26, this.pbrLight);
    ctx.fillRect(-0.05, -0.32, 0.18, 0.06);

    // Taillight & glowing PBR headlight lens
    ctx.fillStyle = '#EF4444';
    ctx.beginPath();
    ctx.roundRect(-1.44, -0.42, 0.1, 0.18, 0.03);
    ctx.fill();

    ctx.fillStyle = '#FEF08A';
    ctx.beginPath();
    ctx.arc(1.42, -0.28, 0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(1.4, -0.31, 0.04, 0, Math.PI * 2);
    ctx.fill();

    this.fillCarbonRect(ctx, -1.62, -0.62, 0.24, 0.62, 0.07);
  }

  private drawCycleBody(ctx: CanvasRenderingContext2D): void {
    // Rider helmet & forward-leaning cyclist posture
    this.drawDriver(ctx, this.vehicle.headOffsetX, this.vehicle.headOffsetY, '#38BDF8');

    // Cyclist arm reaching to handlebar
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 0.095;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-0.08, -0.82);
    ctx.lineTo(0.56, -0.62);
    ctx.stroke();

    // Diamond bicycle frame painted in custom primary + decal accent
    const traceFramePanel = () => {
      ctx.beginPath();
      ctx.moveTo(-0.18, -0.34);
      ctx.lineTo(0.54, -0.42);
      ctx.lineTo(0.46, -0.24);
      ctx.lineTo(-0.04, 0.05);
      ctx.closePath();
    };
    traceFramePanel();
    ctx.fillStyle = this.createMetallicFill(ctx, -0.42, 0.05);
    ctx.fill();
    this.drawDecalInsideCurrentPath(ctx, -0.18, 0.54, -0.42, 0.05);
    traceFramePanel();
    this.applyVehiclePbrFinish(ctx, -0.18, 0.54, -0.42, 0.05);

    ctx.strokeStyle = createPbrMetalGradient(ctx, -0.88, -0.44, 0.54, 0.06, this.pbrLight, this.customization.primaryColor);
    ctx.lineWidth = 0.088;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-0.88, 0.02);
    ctx.lineTo(-0.18, -0.38);
    ctx.lineTo(0.54, -0.44);
    ctx.lineTo(-0.05, 0.06);
    ctx.closePath();
    ctx.moveTo(-0.18, -0.38);
    ctx.lineTo(-0.26, -0.54);
    ctx.stroke();

    // Seat & stem + handlebar
    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.roundRect(-0.44, -0.62, 0.34, 0.1, 0.04);
    ctx.fill();

    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 0.065;
    ctx.beginPath();
    ctx.moveTo(0.54, -0.44);
    ctx.lineTo(0.56, -0.66);
    ctx.lineTo(0.7, -0.64);
    ctx.stroke();

    // Spinning crankset gear
    ctx.save();
    ctx.translate(-0.04, 0.06);
    ctx.rotate(this.wheels[0].spinAngle);
    ctx.fillStyle = '#475569';
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 0.03;
    ctx.beginPath();
    ctx.arc(0, 0, 0.16, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = this.customization.accentColor;
    ctx.lineWidth = 0.045;
    ctx.beginPath();
    ctx.moveTo(-0.2, 0);
    ctx.lineTo(0.2, 0);
    ctx.stroke();
    ctx.restore();
  }

  private drawMotoBody(ctx: CanvasRenderingContext2D): void {
    this.drawDriver(ctx, this.vehicle.headOffsetX, this.vehicle.headOffsetY, '#FACC15');

    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 0.09;
    ctx.beginPath();
    ctx.moveTo(-0.92, 0.02);
    ctx.lineTo(-0.18, -0.42);
    ctx.lineTo(0.48, -0.52);
    ctx.lineTo(0.88, -0.05);
    ctx.stroke();

    ctx.strokeStyle = '#64748B';
    ctx.lineWidth = 0.11;
    ctx.beginPath();
    ctx.moveTo(-0.1, -0.18);
    ctx.lineTo(-1.08, -0.34);
    ctx.stroke();

    const traceMotoBody = () => {
      ctx.beginPath();
      ctx.moveTo(-0.92, -0.44);
      ctx.lineTo(-0.22, -0.56);
      ctx.lineTo(0.28, -0.78);
      ctx.lineTo(0.75, -0.62);
      ctx.lineTo(0.45, -0.22);
      ctx.lineTo(-0.55, -0.24);
      ctx.closePath();
    };

    traceMotoBody();
    ctx.fillStyle = this.createMetallicFill(ctx, -0.78, -0.22);
    ctx.fill();
    this.drawDecalInsideCurrentPath(ctx, -0.92, 0.75, -0.78, -0.22);
    traceMotoBody();
    this.applyVehiclePbrFinish(ctx, -0.92, 0.75, -0.78, -0.22);

    traceMotoBody();
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 0.06;
    ctx.stroke();

    ctx.strokeStyle = '#1E293B';
    ctx.lineWidth = 0.07;
    ctx.beginPath();
    ctx.moveTo(0.48, -0.56);
    ctx.lineTo(0.38, -0.92);
    ctx.stroke();

    ctx.fillStyle = '#FEF08A';
    ctx.beginPath();
    ctx.arc(0.78, -0.56, 0.075, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawTharBody(ctx: CanvasRenderingContext2D): void {
    this.drawDriver(ctx, this.vehicle.headOffsetX, this.vehicle.headOffsetY, '#F8FAFC');

    // Hardtop rear SUV canopy
    ctx.fillStyle = '#1E293B';
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 0.065;
    ctx.beginPath();
    ctx.moveTo(-1.32, -0.52);
    ctx.lineTo(-1.26, -1.24);
    ctx.lineTo(0.34, -1.24);
    ctx.lineTo(0.56, -0.54);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Tinted PBR SUV side windows reflecting stage sky
    ctx.fillStyle = createPbrGlassGradient(ctx, -1.14, -1.12, 0.36, -0.64, this.pbrLight);
    ctx.beginPath();
    ctx.roundRect(-1.14, -1.12, 0.62, 0.48, 0.05);
    ctx.roundRect(-0.42, -1.12, 0.78, 0.48, 0.05);
    ctx.fill();

    // Main boxy Thar body + upright hood
    const traceTharBody = () => {
      ctx.beginPath();
      ctx.moveTo(-1.42, -0.08);
      ctx.lineTo(-1.42, -0.56);
      ctx.lineTo(0.56, -0.56);
      ctx.lineTo(1.48, -0.5);
      ctx.lineTo(1.52, -0.06);
      ctx.lineTo(1.42, 0.14);
      ctx.lineTo(-1.38, 0.14);
      ctx.closePath();
    };

    traceTharBody();
    ctx.fillStyle = this.createMetallicFill(ctx, -0.56, 0.14);
    ctx.fill();
    this.drawDecalInsideCurrentPath(ctx, -1.42, 1.52, -0.56, 0.14);
    traceTharBody();
    this.applyVehiclePbrFinish(ctx, -1.42, 1.52, -0.56, 0.14);

    // Powder-coated carbon-textured off-road wheel arches
    this.fillCarbonRect(ctx, -1.54, -0.2, 0.76, 0.26, 0.08);
    this.fillCarbonRect(ctx, 0.86, -0.2, 0.72, 0.26, 0.08);

    traceTharBody();
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 0.068;
    ctx.stroke();

    // Panel seam & off-road hinges/rivets
    drawPbrRivets(ctx, [[-1.3, -0.45], [-1.3, -0.15], [0.5, -0.45], [0.5, -0.15]], 0.025);

    // Iconic slatted front grille + steel bullbar + rear spare wheel
    ctx.fillStyle = createPbrMetalGradient(ctx, 1.38, -0.46, 1.52, -0.14, this.pbrLight, '#334155');
    ctx.fillRect(1.38, -0.46, 0.14, 0.32);
    this.fillCarbonRect(ctx, -1.66, -0.82, 0.24, 0.72, 0.08);

    // Round LED halo headlight & red taillight
    ctx.fillStyle = '#FEF08A';
    ctx.beginPath();
    ctx.arc(1.46, -0.34, 0.095, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(1.44, -0.36, 0.04, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#EF4444';
    ctx.fillRect(-1.44, -0.44, 0.08, 0.18);
  }

  private drawBuggyBody(ctx: CanvasRenderingContext2D): void {
    this.drawDriver(ctx, this.vehicle.headOffsetX, this.vehicle.headOffsetY, '#38BDF8');

    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 0.085;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-1.35, -0.18);
    ctx.lineTo(-0.92, -1.12);
    ctx.lineTo(0.18, -1.2);
    ctx.lineTo(1.22, -0.38);
    ctx.stroke();

    ctx.fillStyle = this.customization.accentColor;
    ctx.beginPath();
    ctx.moveTo(-1.55, -0.88);
    ctx.lineTo(-1.05, -0.82);
    ctx.lineTo(-1.12, -0.68);
    ctx.lineTo(-1.58, -0.74);
    ctx.closePath();
    ctx.fill();

    const traceBuggyBody = () => {
      ctx.beginPath();
      ctx.moveTo(-1.48, -0.05);
      ctx.lineTo(-1.32, -0.52);
      ctx.lineTo(0.25, -0.48);
      ctx.lineTo(1.56, -0.22);
      ctx.lineTo(1.48, 0.08);
      ctx.lineTo(-1.42, 0.12);
      ctx.closePath();
    };

    traceBuggyBody();
    ctx.fillStyle = this.createMetallicFill(ctx, -0.52, 0.12);
    ctx.fill();
    this.drawDecalInsideCurrentPath(ctx, -1.48, 1.56, -0.52, 0.12);
    traceBuggyBody();
    this.applyVehiclePbrFinish(ctx, -1.48, 1.56, -0.52, 0.12);

    traceBuggyBody();
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 0.065;
    ctx.stroke();

    ctx.fillStyle = '#FEF08A';
    ctx.beginPath();
    ctx.arc(1.48, -0.15, 0.085, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawBusBody(ctx: CanvasRenderingContext2D): void {
    // Roof AC pods & destination board
    ctx.fillStyle = '#CBD5E1';
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 0.05;
    ctx.beginPath();
    ctx.roundRect(-1.15, -1.62, 0.72, 0.16, 0.05);
    ctx.roundRect(0.25, -1.62, 0.65, 0.16, 0.05);
    ctx.fill();
    ctx.stroke();

    // Long coach body shell
    const traceBusBody = () => {
      ctx.beginPath();
      ctx.moveTo(-2.12, 0.08);
      ctx.lineTo(-2.12, -1.34);
      ctx.quadraticCurveTo(-2.12, -1.5, -1.94, -1.5);
      ctx.lineTo(1.88, -1.5);
      ctx.quadraticCurveTo(2.12, -1.48, 2.14, -1.16);
      ctx.lineTo(2.16, -0.06);
      ctx.lineTo(2.06, 0.12);
      ctx.lineTo(-2.06, 0.12);
      ctx.closePath();
    };

    traceBusBody();
    ctx.fillStyle = this.createMetallicFill(ctx, -1.5, 0.12);
    ctx.fill();
    this.drawDecalInsideCurrentPath(ctx, -2.12, 2.16, -1.5, 0.12);
    traceBusBody();
    this.applyVehiclePbrFinish(ctx, -2.12, 2.16, -1.5, 0.12);

    // Lower dark carbon/steel chassis skirt
    this.fillCarbonRect(ctx, -2.04, -0.16, 4.1, 0.24, 0.02);

    // Panoramic tinted PBR glass windows reflecting actual stage sky
    ctx.fillStyle = createPbrGlassGradient(ctx, -1.92, -1.28, 2.04, -0.64, this.pbrLight);
    ctx.beginPath();
    ctx.roundRect(-1.92, -1.28, 0.66, 0.56, 0.06);
    ctx.roundRect(-1.16, -1.28, 0.66, 0.56, 0.06);
    ctx.roundRect(-0.4, -1.28, 0.66, 0.56, 0.06);
    ctx.roundRect(0.36, -1.28, 0.66, 0.56, 0.06);
    ctx.roundRect(1.16, -1.28, 0.88, 0.64, 0.08);
    ctx.fill();

    // Window crisp diagonal reflection sheen
    ctx.fillStyle = rgbaFromHex(this.pbrLight.specColor, 0.28 * this.pbrLight.intensity + 0.06);
    ctx.beginPath();
    ctx.roundRect(-1.88, -1.24, 0.58, 0.14, 0.04);
    ctx.roundRect(-1.12, -1.24, 0.58, 0.14, 0.04);
    ctx.roundRect(-0.36, -1.24, 0.58, 0.14, 0.04);
    ctx.roundRect(0.4, -1.24, 0.58, 0.14, 0.04);
    ctx.roundRect(1.2, -1.24, 0.78, 0.18, 0.04);
    ctx.fill();

    // Bus driver inside front cab
    this.drawDriver(ctx, this.vehicle.headOffsetX, this.vehicle.headOffsetY, '#FACC15');

    // Outer bus outline
    traceBusBody();
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 0.072;
    ctx.stroke();

    // Headlight & red taillights
    ctx.fillStyle = '#FEF08A';
    ctx.beginPath();
    ctx.roundRect(2.04, -0.44, 0.12, 0.22, 0.04);
    ctx.fill();
    ctx.fillStyle = '#EF4444';
    ctx.beginPath();
    ctx.roundRect(-2.14, -0.48, 0.1, 0.24, 0.03);
    ctx.fill();
  }

  private drawMonsterBody(ctx: CanvasRenderingContext2D): void {
    this.drawDriver(ctx, this.vehicle.headOffsetX, this.vehicle.headOffsetY, '#FACC15');

    // Pickup bed rollbar & roof lightbar
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 0.095;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-1.12, -0.52);
    ctx.lineTo(-0.68, -1.12);
    ctx.lineTo(-0.22, -1.12);
    ctx.stroke();

    ctx.fillStyle = '#FEF08A';
    ctx.beginPath();
    ctx.arc(-0.32, -1.2, 0.075, 0, Math.PI * 2);
    ctx.arc(-0.1, -1.2, 0.075, 0, Math.PI * 2);
    ctx.fill();

    const traceMonsterBody = () => {
      ctx.beginPath();
      ctx.moveTo(-1.55, -0.08);
      ctx.lineTo(-1.5, -0.56);
      ctx.lineTo(-0.55, -0.56);
      ctx.lineTo(-0.34, -1.06);
      ctx.lineTo(0.55, -1.06);
      ctx.lineTo(0.78, -0.56);
      ctx.lineTo(1.54, -0.46);
      ctx.lineTo(1.62, -0.08);
      ctx.lineTo(1.48, 0.12);
      ctx.lineTo(-1.46, 0.12);
      ctx.closePath();
    };

    traceMonsterBody();
    ctx.fillStyle = this.createMetallicFill(ctx, -1.06, 0.12);
    ctx.fill();
    this.drawDecalInsideCurrentPath(ctx, -1.55, 1.62, -1.06, 0.12);
    traceMonsterBody();
    this.applyVehiclePbrFinish(ctx, -1.55, 1.62, -1.06, 0.12);

    // Stage-reflective PBR cab window
    ctx.fillStyle = createPbrGlassGradient(ctx, -0.34, -0.96, 0.64, -0.58, this.pbrLight);
    ctx.beginPath();
    ctx.moveTo(-0.24, -0.96);
    ctx.lineTo(0.46, -0.96);
    ctx.lineTo(0.64, -0.58);
    ctx.lineTo(-0.34, -0.58);
    ctx.closePath();
    ctx.fill();

    traceMonsterBody();
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 0.07;
    ctx.stroke();

    ctx.fillStyle = '#FEF08A';
    ctx.beginPath();
    ctx.arc(1.56, -0.26, 0.11, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawBugattiBody(ctx: CanvasRenderingContext2D): void {
    // Active raised rear wing spoiler
    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.moveTo(-1.66, -0.58);
    ctx.lineTo(-1.12, -0.62);
    ctx.lineTo(-1.18, -0.5);
    ctx.lineTo(-1.72, -0.48);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 0.06;
    ctx.beginPath();
    ctx.moveTo(-1.38, -0.52);
    ctx.lineTo(-1.34, -0.34);
    ctx.stroke();

    // Sculpted low hypercar body silhouette
    const traceBugattiBody = () => {
      ctx.beginPath();
      ctx.moveTo(-1.68, -0.02);
      ctx.lineTo(-1.62, -0.38);
      ctx.lineTo(-0.92, -0.48);
      ctx.quadraticCurveTo(-0.45, -0.92, 0.08, -0.9);
      ctx.lineTo(0.64, -0.52);
      ctx.quadraticCurveTo(1.36, -0.44, 1.72, -0.14);
      ctx.lineTo(1.66, 0.08);
      ctx.lineTo(-1.62, 0.08);
      ctx.closePath();
    };

    traceBugattiBody();
    ctx.fillStyle = this.createMetallicFill(ctx, -0.92, 0.08);
    ctx.fill();
    this.drawDecalInsideCurrentPath(ctx, -1.68, 1.72, -0.92, 0.08);
    traceBugattiBody();
    this.applyVehiclePbrFinish(ctx, -1.68, 1.72, -0.92, 0.08);

    // Exposed carbon-fiber aero splitter & rear diffuser
    this.fillCarbonRect(ctx, -1.62, -0.04, 3.28, 0.12, 0.02);

    // Signature Bugatti C-curve intake & brushed metallic trim
    ctx.strokeStyle = createPbrMetalGradient(ctx, -0.18, -0.76, 0.18, -0.08, this.pbrLight, this.customization.accentColor);
    ctx.lineWidth = 0.085;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(-0.18, -0.42, 0.34, -Math.PI * 0.42, Math.PI * 0.42);
    ctx.stroke();

    // Teardrop glossy PBR tinted cockpit canopy reflecting stage sky
    ctx.fillStyle = createPbrGlassGradient(ctx, -0.56, -0.84, 0.54, -0.52, this.pbrLight);
    ctx.beginPath();
    ctx.moveTo(-0.56, -0.52);
    ctx.quadraticCurveTo(-0.22, -0.84, 0.08, -0.82);
    ctx.lineTo(0.54, -0.52);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = rgbaFromHex(this.pbrLight.specColor, 0.42 * this.pbrLight.intensity + 0.1);
    ctx.beginPath();
    ctx.moveTo(-0.34, -0.58);
    ctx.quadraticCurveTo(-0.12, -0.78, 0.06, -0.76);
    ctx.lineTo(0.32, -0.58);
    ctx.closePath();
    ctx.fill();

    // Outer stroke
    traceBugattiBody();
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 0.065;
    ctx.stroke();

    // Sharp quad LED headlights & crimson LED taillight strip
    ctx.fillStyle = '#E0F2FE';
    ctx.beginPath();
    ctx.roundRect(1.42, -0.25, 0.24, 0.08, 0.03);
    ctx.fill();
    ctx.fillStyle = '#EF4444';
    ctx.fillRect(-1.66, -0.28, 0.14, 0.08);
  }

  private drawTankBody(ctx: CanvasRenderingContext2D): void {
    // Commander peeking out of hatch
    this.drawDriver(ctx, this.vehicle.headOffsetX, this.vehicle.headOffsetY, '#E2E8F0');

    // Brushed steel cannon barrel
    ctx.fillStyle = createPbrMetalGradient(ctx, 0.45, -1.04, 0.45, -0.86, this.pbrLight, '#475569');
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 0.05;
    ctx.beginPath();
    ctx.roundRect(0.45, -1.04, 1.25, 0.18, 0.05);
    ctx.fill();
    ctx.stroke();

    // Rolled armor steel turret
    ctx.beginPath();
    ctx.roundRect(-0.72, -1.16, 1.26, 0.44, 0.14);
    ctx.fillStyle = this.createMetallicFill(ctx, -1.16, -0.72);
    ctx.fill();
    this.applyVehiclePbrFinish(ctx, -0.72, 0.54, -1.16, -0.72);
    ctx.strokeStyle = '#0F172A';
    ctx.stroke();
    drawPbrRivets(ctx, [[-0.58, -1.05], [-0.25, -1.05], [0.08, -1.05], [0.4, -1.05]], 0.026);

    // Armored Hull with rolled-steel pitting & rivets
    const traceHull = () => {
      ctx.beginPath();
      ctx.moveTo(-1.62, -0.18);
      ctx.lineTo(-1.42, -0.68);
      ctx.lineTo(1.36, -0.68);
      ctx.lineTo(1.66, -0.22);
      ctx.lineTo(1.42, 0.08);
      ctx.lineTo(-1.46, 0.08);
      ctx.closePath();
    };

    traceHull();
    ctx.fillStyle = this.createMetallicFill(ctx, -0.68, 0.08);
    ctx.fill();
    this.drawDecalInsideCurrentPath(ctx, -1.62, 1.66, -0.68, 0.08);
    traceHull();
    this.applyVehiclePbrFinish(ctx, -1.62, 1.66, -0.68, 0.08);

    traceHull();
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 0.07;
    ctx.stroke();

    drawPbrRivets(ctx, [
      [-1.25, -0.56], [-0.75, -0.56], [-0.25, -0.56], [0.25, -0.56], [0.75, -0.56], [1.22, -0.56],
      [-1.25, -0.06], [-0.65, -0.06], [0.0, -0.06], [0.65, -0.06], [1.22, -0.06],
    ], 0.028);

    ctx.fillStyle = '#FEF08A';
    ctx.beginPath();
    ctx.arc(1.52, -0.35, 0.1, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawF1Body(ctx: CanvasRenderingContext2D): void {
    // Open-wheel F1 Driver Helmet inside cockpit
    this.drawDriver(ctx, this.vehicle.headOffsetX, this.vehicle.headOffsetY, '#FACC15');

    // Tall carbon-fiber rear DRS wing & endplate
    this.fillCarbonRect(ctx, -1.82, -0.84, 0.42, 0.42, 0.04);
    ctx.fillStyle = this.customization.accentColor;
    ctx.fillRect(-1.8, -0.82, 0.36, 0.12);

    // Sculpted F1 chassis, sidepod, shark-fin airbox & low needle nose cone
    const traceF1Body = () => {
      ctx.beginPath();
      ctx.moveTo(-1.48, -0.02);
      ctx.lineTo(-1.38, -0.44);
      ctx.lineTo(-0.82, -0.68);
      ctx.lineTo(-0.34, -0.88);
      ctx.lineTo(-0.08, -0.88);
      ctx.lineTo(0.14, -0.48);
      ctx.lineTo(1.26, -0.28);
      ctx.lineTo(1.86, -0.1);
      ctx.lineTo(1.82, 0.06);
      ctx.lineTo(-1.44, 0.08);
      ctx.closePath();
    };

    traceF1Body();
    ctx.fillStyle = this.createMetallicFill(ctx, -0.88, 0.08);
    ctx.fill();
    this.drawDecalInsideCurrentPath(ctx, -1.48, 1.86, -0.88, 0.08);
    traceF1Body();
    this.applyVehiclePbrFinish(ctx, -1.48, 1.86, -0.88, 0.08);

    // Carbon sidepod air intake & ground-effect floor bargeboard
    this.fillCarbonRect(ctx, -1.44, -0.02, 2.75, 0.1, 0);
    this.fillCarbonRect(ctx, 0.28, -0.42, 0.24, 0.26, 0.06);

    // Brushed Titanium Halo cockpit bar
    ctx.strokeStyle = createPbrMetalGradient(ctx, -0.36, -0.82, 0.32, -0.46, this.pbrLight, '#94A3B8');
    ctx.lineWidth = 0.075;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-0.36, -0.72);
    ctx.quadraticCurveTo(0.02, -0.82, 0.32, -0.46);
    ctx.stroke();

    // Multi-plane carbon-fiber front aero wing & endplate
    this.fillCarbonRect(ctx, 1.5, -0.18, 0.44, 0.24, 0.04);
    ctx.fillStyle = this.customization.accentColor;
    ctx.fillRect(1.56, -0.15, 0.34, 0.08);

    traceF1Body();
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 0.06;
    ctx.stroke();

    // Flashing rear F1 rain light LED
    ctx.fillStyle = '#EF4444';
    ctx.fillRect(-1.52, -0.24, 0.08, 0.12);
  }

  private drawTankTracks(
    ctx: CanvasRenderingContext2D,
    rx: number,
    ry: number,
    fx: number,
    fy: number,
    radiusPx: number,
    spinAngle: number
  ): void {
    const cx = (rx + fx) * 0.5;
    const cy = (ry + fy) * 0.5;
    const dx = fx - rx;
    const dy = fy - ry;
    const span = Math.hypot(dx, dy);
    const angle = Math.atan2(dy, dx);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);

    // Outer rubber track belt pill with vulcanized grain + articulated steel track lugs
    const beltW = span + radiusPx * 2.1;
    const beltH = radiusPx * 2.05;
    const beltGrad = ctx.createLinearGradient(0, -beltH / 2, 0, beltH / 2);
    beltGrad.addColorStop(0, '#334155');
    beltGrad.addColorStop(0.5, '#1E293B');
    beltGrad.addColorStop(1, '#020617');
    ctx.fillStyle = beltGrad;
    ctx.strokeStyle = '#020617';
    ctx.lineWidth = Math.max(2.5, radiusPx * 0.22);
    ctx.beginPath();
    ctx.roundRect(-beltW / 2, -beltH / 2, beltW, beltH, beltH / 2);
    ctx.fill();
    if (this.pbr.rubberGrain) {
      ctx.save();
      ctx.clip();
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = this.pbr.rubberGrain;
      ctx.fillRect(-beltW / 2, -beltH / 2, beltW, beltH);
      ctx.restore();
    }
    ctx.stroke();

    // Animated steel grouser track links running around belt perimeter
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.42)';
    ctx.lineWidth = Math.max(1.8, radiusPx * 0.14);
    ctx.setLineDash([Math.max(4, radiusPx * 0.26), Math.max(4, radiusPx * 0.22)]);
    ctx.lineDashOffset = spinAngle * radiusPx;
    ctx.beginPath();
    ctx.roundRect(-beltW / 2, -beltH / 2, beltW, beltH, beltH / 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // 4 inner road wheels spinning with brushed metallic bevels
    const count = 4;
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      const wx = -span * 0.5 + span * t;
      ctx.save();
      ctx.translate(wx, 0);
      ctx.rotate(spinAngle);
      ctx.fillStyle = createPbrMetalGradient(ctx, -radiusPx * 0.62, -radiusPx * 0.62, radiusPx * 0.62, radiusPx * 0.62, this.pbrLight, '#94A3B8');
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, radiusPx * 0.62, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.arc(0, 0, radiusPx * 0.28, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = this.customization.accentColor;
      ctx.beginPath();
      ctx.arc(0, 0, radiusPx * 0.19, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();
  }

  private drawWheel(
    ctx: CanvasRenderingContext2D,
    sx: number,
    sy: number,
    radiusPx: number,
    spinAngle: number
  ): void {
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(spinAngle);

    if (this.vehicleId === 'cycle') {
      // Mountain bicycle knobby slim tire with PBR vulcanized rubber sheen + brushed alloy rim & steel spokes
      ctx.strokeStyle = '#020617';
      ctx.lineWidth = Math.max(2.4, radiusPx * 0.18);
      ctx.beginPath();
      ctx.arc(0, 0, radiusPx * 0.94, 0, Math.PI * 2);
      ctx.stroke();

      const cTireGrad = ctx.createRadialGradient(
        -radiusPx * 0.25,
        -radiusPx * 0.25,
        radiusPx * 0.72,
        0,
        0,
        radiusPx
      );
      cTireGrad.addColorStop(0, '#475569');
      cTireGrad.addColorStop(0.55, '#1E293B');
      cTireGrad.addColorStop(1, '#090D16');
      ctx.strokeStyle = cTireGrad;
      ctx.lineWidth = Math.max(1.8, radiusPx * 0.125);
      ctx.beginPath();
      ctx.arc(0, 0, radiusPx * 0.94, 0, Math.PI * 2);
      ctx.stroke();

      // Subtle knobby tread dashes
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.92)';
      ctx.lineWidth = Math.max(1.4, radiusPx * 0.09);
      ctx.setLineDash([radiusPx * 0.18, radiusPx * 0.16]);
      ctx.beginPath();
      ctx.arc(0, 0, radiusPx * 1.0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Brushed alloy rim hoop (stage-lit)
      const cRimGrad = createPbrMetalGradient(
        ctx,
        -radiusPx * 0.82,
        -radiusPx * 0.82,
        radiusPx * 0.82,
        radiusPx * 0.82,
        this.pbrLight,
        '#E2E8F0'
      );
      ctx.strokeStyle = cRimGrad;
      ctx.lineWidth = Math.max(1.5, radiusPx * 0.085);
      ctx.beginPath();
      ctx.arc(0, 0, radiusPx * 0.8, 0, Math.PI * 2);
      ctx.stroke();

      // Subtle cross-drilled disc rotor near hub
      ctx.strokeStyle = 'rgba(203, 213, 225, 0.55)';
      ctx.lineWidth = Math.max(1.1, radiusPx * 0.06);
      ctx.beginPath();
      ctx.arc(0, 0, radiusPx * 0.34, 0, Math.PI * 2);
      ctx.stroke();

      // 12 tensioned stainless wire spokes
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.72)';
      ctx.lineWidth = Math.max(0.9, radiusPx * 0.036);
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * radiusPx * 0.14, Math.sin(a) * radiusPx * 0.14);
        ctx.lineTo(Math.cos(a) * radiusPx * 0.78, Math.sin(a) * radiusPx * 0.78);
        ctx.stroke();
      }

      // Anodized CNC hub cap with specular highlight
      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.arc(0, 0, radiusPx * 0.21, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = createPbrMetalGradient(
        ctx,
        -radiusPx * 0.16,
        -radiusPx * 0.16,
        radiusPx * 0.16,
        radiusPx * 0.16,
        this.pbrLight,
        this.customization.primaryColor
      );
      ctx.beginPath();
      ctx.arc(0, 0, radiusPx * 0.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
      ctx.beginPath();
      ctx.arc(-radiusPx * 0.05, -radiusPx * 0.05, radiusPx * 0.04, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    if (this.vehicleId === 'f1') {
      // Wide P-Zero style F1 slick tire with PBR rubber grain, sidewall ring, carbon-ceramic rotor & center-lock nut
      const f1TireGrad = ctx.createRadialGradient(
        -radiusPx * 0.26,
        -radiusPx * 0.26,
        radiusPx * 0.15,
        0,
        0,
        radiusPx
      );
      f1TireGrad.addColorStop(0, '#475569');
      f1TireGrad.addColorStop(0.5, '#111827');
      f1TireGrad.addColorStop(1, '#020617');
      ctx.fillStyle = f1TireGrad;
      ctx.strokeStyle = '#020617';
      ctx.lineWidth = Math.max(1.5, radiusPx * 0.08);
      ctx.beginPath();
      ctx.arc(0, 0, radiusPx, 0, Math.PI * 2);
      ctx.fill();
      if (this.pbr.rubberGrain) {
        ctx.save();
        ctx.clip();
        ctx.globalAlpha = 0.42;
        ctx.fillStyle = this.pbr.rubberGrain;
        ctx.fillRect(-radiusPx, -radiusPx, radiusPx * 2, radiusPx * 2);
        ctx.restore();
      }
      ctx.stroke();

      // Satin clearcoat sidewall glint + racing compound stripe
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.32)';
      ctx.lineWidth = Math.max(0.9, radiusPx * 0.035);
      ctx.beginPath();
      ctx.arc(0, 0, radiusPx * 0.9, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = this.customization.accentColor;
      ctx.lineWidth = Math.max(1.9, radiusPx * 0.1);
      ctx.beginPath();
      ctx.arc(0, 0, radiusPx * 0.76, 0, Math.PI * 2);
      ctx.stroke();

      // Recessed wheel barrel & carbon-ceramic rotor
      ctx.fillStyle = '#0B1120';
      ctx.beginPath();
      ctx.arc(0, 0, radiusPx * 0.58, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = 'rgba(148, 163, 184, 0.42)';
      ctx.lineWidth = Math.max(1.6, radiusPx * 0.09);
      ctx.beginPath();
      ctx.arc(0, 0, radiusPx * 0.42, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = '#EF4444';
      ctx.lineWidth = Math.max(1.8, radiusPx * 0.1);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, radiusPx * 0.44, -Math.PI * 0.85, -Math.PI * 0.45);
      ctx.stroke();

      // Brushed metallic forged magnesium rim lip & aero spokes
      const f1RimGrad = createPbrMetalGradient(
        ctx,
        -radiusPx * 0.56,
        -radiusPx * 0.56,
        radiusPx * 0.56,
        radiusPx * 0.56,
        this.pbrLight,
        '#CBD5E1'
      );
      ctx.strokeStyle = f1RimGrad;
      ctx.lineWidth = Math.max(1.5, radiusPx * 0.08);
      ctx.beginPath();
      ctx.arc(0, 0, radiusPx * 0.56, 0, Math.PI * 2);
      ctx.stroke();

      ctx.lineWidth = Math.max(1.3, radiusPx * 0.075);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * radiusPx * 0.18, Math.sin(a) * radiusPx * 0.18);
        ctx.lineTo(Math.cos(a) * radiusPx * 0.53, Math.sin(a) * radiusPx * 0.53);
        ctx.stroke();
      }

      // Anodized center-lock wheel nut with specular dot
      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.arc(0, 0, radiusPx * 0.24, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = createPbrMetalGradient(
        ctx,
        -radiusPx * 0.18,
        -radiusPx * 0.18,
        radiusPx * 0.18,
        radiusPx * 0.18,
        this.pbrLight,
        this.customization.primaryColor
      );
      ctx.beginPath();
      ctx.arc(0, 0, radiusPx * 0.17, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
      ctx.beginPath();
      ctx.arc(-radiusPx * 0.05, -radiusPx * 0.05, radiusPx * 0.042, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    // Standard / Off-road / Hypercar alloy wheel with brake caliper hint
    const lugs = this.vehicleId === 'bugatti' ? 0 : 10;
    if (lugs > 0) {
      ctx.fillStyle = '#0F172A';
      for (let i = 0; i < lugs; i++) {
        const a = (i / lugs) * Math.PI * 2;
        ctx.save();
        ctx.rotate(a);
        ctx.fillRect(-radiusPx * 0.16, -radiusPx * 1.07, radiusPx * 0.32, radiusPx * 0.16);
        ctx.restore();
      }
    }

    // Realistic vulcanized rubber tire with radial lighting & procedural grain
    const tireGrad = ctx.createRadialGradient(-radiusPx * 0.25, -radiusPx * 0.25, radiusPx * 0.12, 0, 0, radiusPx);
    tireGrad.addColorStop(0, '#526073');
    tireGrad.addColorStop(0.55, '#1E293B');
    tireGrad.addColorStop(1, '#020617');
    ctx.fillStyle = tireGrad;
    ctx.strokeStyle = '#020617';
    ctx.lineWidth = Math.max(1.5, radiusPx * 0.08);
    ctx.beginPath();
    ctx.arc(0, 0, radiusPx * 0.96, 0, Math.PI * 2);
    ctx.fill();
    if (this.pbr.rubberGrain) {
      ctx.save();
      ctx.clip();
      ctx.globalAlpha = 0.55;
      ctx.fillStyle = this.pbr.rubberGrain;
      ctx.fillRect(-radiusPx, -radiusPx, radiusPx * 2, radiusPx * 2);
      ctx.restore();
    }
    ctx.stroke();

    // Subtle rubber sidewall ridge
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.38)';
    ctx.lineWidth = Math.max(1, radiusPx * 0.045);
    ctx.beginPath();
    ctx.arc(0, 0, radiusPx * 0.8, 0, Math.PI * 2);
    ctx.stroke();

    const rimRadius = radiusPx * (this.vehicleId === 'bugatti' ? 0.64 : 0.56);

    // Dark recessed wheel well + cross-drilled ventilated steel brake rotor
    ctx.fillStyle = '#0B1120';
    ctx.beginPath();
    ctx.arc(0, 0, rimRadius, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(186, 198, 214, 0.55)';
    ctx.lineWidth = Math.max(1.8, radiusPx * 0.1);
    ctx.beginPath();
    ctx.arc(0, 0, rimRadius * 0.72, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
    for (let d = 0; d < 8; d++) {
      const da = (d / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(Math.cos(da) * rimRadius * 0.72, Math.sin(da) * rimRadius * 0.72, Math.max(0.8, radiusPx * 0.025), 0, Math.PI * 2);
      ctx.fill();
    }

    // Anodized brake caliper
    ctx.strokeStyle = '#EF4444';
    ctx.lineWidth = Math.max(2, radiusPx * 0.12);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 0, rimRadius * 0.74, -Math.PI * 0.85, -Math.PI * 0.45);
    ctx.stroke();

    // Brushed metallic alloy outer rim lip (stage-lit!)
    const rimGrad = createPbrMetalGradient(ctx, -rimRadius, -rimRadius, rimRadius, rimRadius, this.pbrLight, '#CBD5E1');
    ctx.strokeStyle = rimGrad;
    ctx.lineWidth = Math.max(1.8, radiusPx * 0.095);
    ctx.beginPath();
    ctx.arc(0, 0, rimRadius, 0, Math.PI * 2);
    ctx.stroke();

    const spokes = this.vehicleId === 'bugatti' ? 8 : this.vehicleId === 'bus' ? 6 : 5;
    ctx.strokeStyle = rimGrad;
    ctx.lineWidth = Math.max(1.4, radiusPx * (this.vehicleId === 'bugatti' ? 0.08 : 0.11));
    ctx.lineCap = 'round';
    for (let i = 0; i < spokes; i++) {
      const a = (i / spokes) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * radiusPx * 0.15, Math.sin(a) * radiusPx * 0.15);
      ctx.lineTo(Math.cos(a) * (rimRadius - radiusPx * 0.03), Math.sin(a) * (rimRadius - radiusPx * 0.03));
      ctx.stroke();
    }

    // Center cap, metallic lug nuts & specular glint
    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.arc(0, 0, radiusPx * 0.21, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = this.customization.primaryColor;
    ctx.beginPath();
    ctx.arc(0, 0, radiusPx * 0.14, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#E2E8F0';
    for (let n = 0; n < 5; n++) {
      const na = (n / 5) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(Math.cos(na) * radiusPx * 0.25, Math.sin(na) * radiusPx * 0.25, Math.max(0.8, radiusPx * 0.028), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.beginPath();
    ctx.arc(-radiusPx * 0.045, -radiusPx * 0.045, radiusPx * 0.045, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }
}
