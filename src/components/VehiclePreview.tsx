import React, { useId } from 'react';
import { DEFAULT_CUSTOMIZATIONS, STAGES } from '../game/catalog';
import { STAGE_PBR, VEHICLE_PBR } from '../game/pbrMaterials';
import { StageId, VehicleCustomization, VehicleDecalId, VehicleId } from '../game/types';

interface VehiclePreviewProps {
  vehicleId: VehicleId;
  customization?: VehicleCustomization;
  stageId?: StageId;
  className?: string;
}

const DecalGraphic: React.FC<{
  decal: VehicleDecalId;
  decalColor: string;
  accentColor: string;
  clipId: string;
  bounds: { x: number; y: number; w: number; h: number };
}> = ({ decal, decalColor, accentColor, clipId, bounds }) => {
  if (decal === 'none') return null;
  const { x, y, w, h } = bounds;
  const midY = y + h * 0.5;

  return (
    <g clipPath={`url(#${clipId})`}>
      {decal === 'stripe' && (
        <>
          <rect x={x - 4} y={midY - 3} width={w + 8} height={5} fill={decalColor} />
          <rect x={x - 4} y={midY + 3.5} width={w + 8} height={2} fill={accentColor} />
        </>
      )}

      {decal === 'flames' && (
        <>
          <path
            d={`M${x + w * 0.96} ${y + h * 0.22} Q${x + w * 0.55} ${y + h * 0.08} ${x + w * 0.22} ${y + h * 0.35} Q${x + w * 0.48} ${y + h * 0.45} ${x + w * 0.14} ${y + h * 0.6} Q${x + w * 0.5} ${y + h * 0.68} ${x + w * 0.28} ${y + h * 0.85} Q${x + w * 0.65} ${y + h * 0.85} ${x + w * 0.98} ${y + h * 0.72} Z`}
            fill={decalColor}
          />
          <path
            d={`M${x + w * 0.94} ${y + h * 0.34} Q${x + w * 0.64} ${y + h * 0.28} ${x + w * 0.42} ${y + h * 0.48} Q${x + w * 0.62} ${y + h * 0.62} ${x + w * 0.94} ${y + h * 0.58} Z`}
            fill={accentColor}
          />
        </>
      )}

      {decal === 'lightning' && (
        <>
          <polygon
            points={`${x + w * 0.14},${y + h * 0.72} ${x + w * 0.48},${y + h * 0.2} ${x + w * 0.52},${y + h * 0.46} ${x + w * 0.88},${y + h * 0.22} ${x + w * 0.54},${y + h * 0.78} ${x + w * 0.5},${y + h * 0.52}`}
            fill={decalColor}
          />
          <polygon
            points={`${x + w * 0.24},${y + h * 0.72} ${x + w * 0.5},${y + h * 0.32} ${x + w * 0.54},${y + h * 0.5} ${x + w * 0.78},${y + h * 0.34} ${x + w * 0.54},${y + h * 0.7} ${x + w * 0.5},${y + h * 0.54}`}
            fill={accentColor}
          />
        </>
      )}

      {decal === 'checkered' && (
        <g>
          {Array.from({ length: 8 }).map((_, col) =>
            [0, 1].map((row) =>
              (col + row) % 2 === 0 ? (
                <rect
                  key={`${col}-${row}`}
                  x={x + col * 11}
                  y={midY - 6 + row * 6}
                  width={11}
                  height={6}
                  fill={decalColor}
                />
              ) : (
                <rect
                  key={`${col}-${row}`}
                  x={x + col * 11}
                  y={midY - 6 + row * 6}
                  width={11}
                  height={6}
                  fill={accentColor}
                  fillOpacity={0.35}
                />
              )
            )
          )}
        </g>
      )}

      {decal === 'camo' && (
        <>
          <polygon
            points={`${x + w * 0.08},${y + h * 0.18} ${x + w * 0.34},${y + h * 0.08} ${x + w * 0.42},${y + h * 0.45} ${x + w * 0.16},${y + h * 0.58}`}
            fill={decalColor}
            fillOpacity={0.85}
          />
          <polygon
            points={`${x + w * 0.48},${y + h * 0.28} ${x + w * 0.74},${y + h * 0.14} ${x + w * 0.82},${y + h * 0.56} ${x + w * 0.56},${y + h * 0.7}`}
            fill={accentColor}
            fillOpacity={0.85}
          />
          <polygon
            points={`${x + w * 0.26},${y + h * 0.58} ${x + w * 0.52},${y + h * 0.5} ${x + w * 0.58},${y + h * 0.92} ${x + w * 0.24},${y + h * 0.9}`}
            fill={decalColor}
            fillOpacity={0.7}
          />
          <polygon
            points={`${x + w * 0.72},${y + h * 0.55} ${x + w * 0.98},${y + h * 0.4} ${x + w * 0.96},${y + h * 0.86} ${x + w * 0.68},${y + h * 0.88}`}
            fill={decalColor}
            fillOpacity={0.8}
          />
        </>
      )}
    </g>
  );
};

interface AlloyWheelProps {
  cx: number;
  cy: number;
  r: number;
  primaryColor: string;
  accentColor: string;
  tireGradId: string;
  rimGradId: string;
  spokes?: number;
  knobby?: boolean;
  slick?: boolean;
}

const AlloyWheel: React.FC<AlloyWheelProps> = ({
  cx,
  cy,
  r,
  primaryColor,
  accentColor,
  tireGradId,
  rimGradId,
  spokes = 5,
  knobby = false,
  slick = false,
}) => {
  const rimR = slick ? r * 0.56 : r * 0.55;
  return (
    <g>
      {/* Tire sidewall with PBR radial vulcanized rubber lighting */}
      <circle
        cx={cx}
        cy={cy}
        r={r}
        fill={`url(#${tireGradId})`}
        stroke="#020617"
        strokeWidth={knobby ? 2.6 : 2}
        strokeDasharray={knobby ? '4.8 2.2' : undefined}
      />
      {/* Rubber satin shoulder highlight */}
      <circle
        cx={cx}
        cy={cy}
        r={r * 0.85}
        fill="none"
        stroke="#94A3B8"
        strokeOpacity={0.3}
        strokeWidth={0.85}
      />
      {slick && (
        <circle
          cx={cx}
          cy={cy}
          r={r * 0.75}
          fill="none"
          stroke={accentColor}
          strokeWidth={1.9}
        />
      )}
      {/* Recessed wheel barrel */}
      <circle cx={cx} cy={cy} r={rimR + 0.9} fill="#090D16" stroke="#1E293B" strokeWidth={0.8} />
      {/* Cross-drilled ventilated steel brake rotor */}
      <circle cx={cx} cy={cy} r={rimR * 0.76} fill="none" stroke="#94A3B8" strokeWidth={1.6} strokeOpacity={0.5} />
      {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => {
        const rad = (deg * Math.PI) / 180;
        return (
          <circle
            key={deg}
            cx={cx + Math.cos(rad) * (rimR * 0.76)}
            cy={cy + Math.sin(rad) * (rimR * 0.76)}
            r={0.5}
            fill="#020617"
            fillOpacity={0.85}
          />
        );
      })}
      {/* Anodized brake caliper + highlight */}
      <path
        d={`M${cx - rimR * 0.65} ${cy - rimR * 0.4} A${rimR * 0.78} ${rimR * 0.78} 0 0 1 ${cx - rimR * 0.2} ${cy - rimR * 0.76}`}
        fill="none"
        stroke="#EF4444"
        strokeWidth={2.4}
        strokeLinecap="round"
        strokeOpacity={0.95}
      />
      <path
        d={`M${cx - rimR * 0.6} ${cy - rimR * 0.45} A${rimR * 0.78} ${rimR * 0.78} 0 0 1 ${cx - rimR * 0.28} ${cy - rimR * 0.73}`}
        fill="none"
        stroke="#FECACA"
        strokeWidth={0.6}
        strokeLinecap="round"
        strokeOpacity={0.65}
      />
      {/* Machined brushed alloy rim lip */}
      <circle cx={cx} cy={cy} r={rimR} fill="none" stroke={`url(#${rimGradId})`} strokeWidth={1.9} />
      {/* Forged alloy spokes */}
      {Array.from({ length: spokes }).map((_, i) => {
        const angle = (i / spokes) * Math.PI * 2 - Math.PI / 2;
        return (
          <line
            key={i}
            x1={cx + Math.cos(angle) * (r * 0.16)}
            y1={cy + Math.sin(angle) * (r * 0.16)}
            x2={cx + Math.cos(angle) * (rimR - 0.5)}
            y2={cy + Math.sin(angle) * (rimR - 0.5)}
            stroke={`url(#${rimGradId})`}
            strokeWidth={slick ? 1.5 : 2.1}
            strokeLinecap="round"
          />
        );
      })}
      {/* Center cap, metallic lug nuts & specular glint */}
      <circle cx={cx} cy={cy} r={r * 0.21} fill="#0F172A" stroke="#CBD5E1" strokeWidth={0.75} />
      <circle cx={cx} cy={cy} r={r * 0.13} fill={primaryColor} />
      {!slick &&
        [0, 72, 144, 216, 288].map((deg) => {
          const rad = (deg * Math.PI) / 180;
          return (
            <circle
              key={deg}
              cx={cx + Math.cos(rad) * (r * 0.26)}
              cy={cy + Math.sin(rad) * (r * 0.26)}
              r={0.55}
              fill="#E2E8F0"
            />
          );
        })}
      <circle cx={cx - r * 0.04} cy={cy - r * 0.04} r={r * 0.045} fill="#FFFFFF" fillOpacity={0.78} />
    </g>
  );
};

const RivetRow: React.FC<{ points: Array<[number, number]>; r?: number }> = ({ points, r = 0.7 }) => (
  <g>
    {points.map(([x, y], i) => (
      <g key={i}>
        <circle cx={x + 0.2} cy={y + 0.2} r={r} fill="#020617" fillOpacity={0.65} />
        <circle cx={x} cy={y} r={r * 0.85} fill="#CBD5E1" fillOpacity={0.68} />
      </g>
    ))}
  </g>
);

export const VehiclePreview: React.FC<VehiclePreviewProps> = ({
  vehicleId,
  customization,
  stageId,
  className = 'w-28 h-16',
}) => {
  const uid = useId().replace(/:/g, '');
  const paint = customization ?? DEFAULT_CUSTOMIZATIONS[vehicleId];
  const mat = VEHICLE_PBR[vehicleId];
  const stagePbr = stageId ? STAGE_PBR[stageId] : null;
  const stageSpec = stageId ? STAGES[stageId] : null;

  const specColor = stagePbr?.specColor ?? '#FFFFFF';
  const rimColor = stagePbr?.rimColor ?? '#E2E8F0';
  const bounceColor = stagePbr?.bounceColor ?? '#334155';
  const skyTint = stageSpec?.skyTop ?? '#BAE6FD';
  const horizonTint = stageSpec?.skyBottom ?? '#38BDF8';

  const topSpecOpacity = Math.min(0.68, 0.16 + mat.clearcoat * 0.44);
  const horizonOpacity = Math.min(0.32, 0.06 + mat.metalness * 0.22);
  const bounceOpacity = Math.min(0.28, 0.05 + mat.metalness * 0.18);
  const aoOpacity = Math.min(0.58, 0.28 + (1 - mat.roughness) * 0.22);
  const flakeOpacity = Math.min(0.45, mat.flakeIntensity * 0.72);
  const rimOpacity = Math.min(0.72, 0.26 + mat.fresnel * 0.42);

  const jeepClipId = `jeep-body-${uid}`;
  const cycleClipId = `cycle-body-${uid}`;
  const motoClipId = `moto-body-${uid}`;
  const tharClipId = `thar-body-${uid}`;
  const buggyClipId = `buggy-body-${uid}`;
  const busClipId = `bus-body-${uid}`;
  const monsterClipId = `monster-body-${uid}`;
  const bugattiClipId = `bugatti-body-${uid}`;
  const tankClipId = `tank-body-${uid}`;
  const f1ClipId = `f1-body-${uid}`;

  const glossGradId = `veh-gloss-${uid}`;
  const glassGradId = `veh-glass-${uid}`;
  const tireGradId = `veh-tire-${uid}`;
  const rimGradId = `veh-rim-${uid}`;
  const shadowGradId = `veh-shadow-${uid}`;
  const headlightGradId = `veh-hl-${uid}`;
  const exhaustGradId = `veh-ex-${uid}`;
  const carbonPatId = `veh-carbon-${uid}`;
  const flakePatId = `veh-flake-${uid}`;
  const armorPatId = `veh-armor-${uid}`;
  const brushedPatId = `veh-brushed-${uid}`;

  return (
    <svg viewBox="0 0 140 80" className={className} aria-hidden="true">
      <defs>
        {/* Stage-reactive PBR IBL clearcoat + metallic horizon reflection */}
        <linearGradient id={glossGradId} x1="0" y1="0" x2="0.18" y2="1">
          <stop offset="0%" stopColor={specColor} stopOpacity={topSpecOpacity.toFixed(2)} />
          <stop offset="18%" stopColor={specColor} stopOpacity={(topSpecOpacity * 0.4).toFixed(2)} />
          <stop offset="32%" stopColor={skyTint} stopOpacity={(horizonOpacity * 0.72).toFixed(2)} />
          <stop offset="46%" stopColor={specColor} stopOpacity={(topSpecOpacity * 0.58).toFixed(2)} />
          <stop offset="52%" stopColor={horizonTint} stopOpacity={horizonOpacity.toFixed(2)} />
          <stop offset="59%" stopColor="#020617" stopOpacity="0.18" />
          <stop offset="78%" stopColor={bounceColor} stopOpacity={bounceOpacity.toFixed(2)} />
          <stop offset="100%" stopColor="#020617" stopOpacity={aoOpacity.toFixed(2)} />
        </linearGradient>

        {/* Stage-tinted cabin glass Fresnel reflection */}
        <linearGradient id={glassGradId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={skyTint} stopOpacity="0.72" />
          <stop offset="28%" stopColor={horizonTint} stopOpacity="0.34" />
          <stop offset="52%" stopColor="#0F172A" stopOpacity="0.86" />
          <stop offset="80%" stopColor="#020617" stopOpacity="0.96" />
          <stop offset="100%" stopColor={rimColor} stopOpacity="0.22" />
        </linearGradient>

        {/* Realistic PBR vulcanized rubber radial lighting */}
        <radialGradient id={tireGradId} cx="36%" cy="30%" r="74%">
          <stop offset="0%" stopColor="#526073" />
          <stop offset="52%" stopColor="#1E293B" />
          <stop offset="100%" stopColor="#020617" />
        </radialGradient>

        {/* Stage-lit brushed metallic alloy rim sheen */}
        <linearGradient id={rimGradId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={specColor} />
          <stop offset="42%" stopColor="#CBD5E1" />
          <stop offset="76%" stopColor="#64748B" />
          <stop offset="100%" stopColor={rimColor} />
        </linearGradient>

        {/* Ground contact ambient occlusion shadow */}
        <radialGradient id={shadowGradId} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#020617" stopOpacity="0.74" />
          <stop offset="65%" stopColor="#020617" stopOpacity="0.34" />
          <stop offset="100%" stopColor="#020617" stopOpacity="0" />
        </radialGradient>

        {/* Headlight soft lens flare */}
        <radialGradient id={headlightGradId} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#FEF9C3" stopOpacity="0.96" />
          <stop offset="45%" stopColor="#FDE047" stopOpacity="0.46" />
          <stop offset="100%" stopColor="#FDE047" stopOpacity="0" />
        </radialGradient>

        {/* Chrome / gunmetal brushed exhaust gradient */}
        <linearGradient id={exhaustGradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={specColor} />
          <stop offset="38%" stopColor="#94A3B8" />
          <stop offset="65%" stopColor="#334155" />
          <stop offset="100%" stopColor="#0F172A" />
        </linearGradient>

        {/* Seamless procedural diagonal carbon-fiber weave */}
        <pattern id={carbonPatId} width="6" height="6" patternUnits="userSpaceOnUse">
          <rect width="6" height="6" fill="#0B1120" />
          <rect x="0" y="0" width="3" height="3" fill="#1E293B" />
          <rect x="3" y="3" width="3" height="3" fill="#1E293B" />
          <line x1="0" y1="3" x2="3" y2="0" stroke="#475569" strokeWidth="0.6" strokeOpacity="0.55" />
          <line x1="3" y1="6" x2="6" y2="3" stroke="#475569" strokeWidth="0.6" strokeOpacity="0.55" />
        </pattern>

        {/* Dual-lobe iridescent clearcoat metallic paint micro-flake sparkle */}
        <pattern id={flakePatId} width="14" height="14" patternUnits="userSpaceOnUse">
          <circle cx="2" cy="3" r="0.62" fill="#FEF08A" fillOpacity="0.88" />
          <circle cx="8.2" cy="1.7" r="0.5" fill="#FFFFFF" fillOpacity="0.85" />
          <circle cx="11.2" cy="7.8" r="0.66" fill="#BAE6FD" fillOpacity="0.82" />
          <circle cx="4.4" cy="10.2" r="0.48" fill="#020617" fillOpacity="0.45" />
          <circle cx="6.8" cy="5.4" r="0.52" fill={specColor} fillOpacity="0.86" />
          <circle cx="12.6" cy="2.6" r="0.44" fill="#FDE68A" fillOpacity="0.72" />
          <circle cx="1.6" cy="12.2" r="0.48" fill="#E0F2FE" fillOpacity="0.74" />
        </pattern>

        {/* Rolled steel armor pitting texture */}
        <pattern id={armorPatId} width="14" height="14" patternUnits="userSpaceOnUse">
          <circle cx="3" cy="4" r="0.8" fill="#020617" fillOpacity="0.32" />
          <circle cx="10" cy="3" r="0.6" fill="#FFFFFF" fillOpacity="0.16" />
          <circle cx="6" cy="11" r="0.9" fill="#020617" fillOpacity="0.28" />
          <line x1="1" y1="8" x2="7" y2="8.5" stroke="#020617" strokeWidth="0.5" strokeOpacity="0.22" />
          <line x1="9" y1="10" x2="13" y2="9.4" stroke="#FFFFFF" strokeWidth="0.4" strokeOpacity="0.15" />
        </pattern>

        {/* Fine horizontal brushed alloy sheen */}
        <pattern id={brushedPatId} width="16" height="4" patternUnits="userSpaceOnUse">
          <line x1="0" y1="1" x2="16" y2="1" stroke="#FFFFFF" strokeWidth="0.45" strokeOpacity="0.22" />
          <line x1="0" y1="3" x2="16" y2="3" stroke="#020617" strokeWidth="0.45" strokeOpacity="0.2" />
        </pattern>

        <clipPath id={jeepClipId}>
          <path d="M22 48 L24 34 L94 34 L118 37 L120 48 L112 53 L26 53 Z" />
        </clipPath>
        <clipPath id={cycleClipId}>
          <path d="M58 40 L84 37 L81 45 L63 54 Z" />
        </clipPath>
        <clipPath id={motoClipId}>
          <path d="M40 38 L64 34 L82 26 L95 32 L80 44 L50 44 Z" />
        </clipPath>
        <clipPath id={tharClipId}>
          <path d="M22 47 L22 33 L82 33 L118 35 L120 47 L113 52 L25 52 Z" />
        </clipPath>
        <clipPath id={buggyClipId}>
          <path d="M22 49 L28 34 L76 34 L122 43 L118 52 L24 53 Z" />
        </clipPath>
        <clipPath id={busClipId}>
          <path d="M12 50 L12 18 Q12 13 18 13 L120 13 Q127 14 128 24 L128 50 L122 54 L16 54 Z" />
        </clipPath>
        <clipPath id={monsterClipId}>
          <path d="M22 41 L24 27 L46 27 L54 15 L84 15 L94 27 L118 30 L120 41 L114 45 L26 45 Z" />
        </clipPath>
        <clipPath id={bugattiClipId}>
          <path d="M16 51 L18 40 L38 36 Q55 24 76 25 L96 36 Q116 39 126 48 L122 54 L18 54 Z" />
        </clipPath>
        <clipPath id={tankClipId}>
          <path d="M18 46 L26 30 L114 30 L124 44 L112 51 L24 51 Z" />
        </clipPath>
        <clipPath id={f1ClipId}>
          <path d="M24 53 L28 41 L46 34 L62 28 L72 28 L79 40 L114 46 L128 51 L126 56 L26 56 Z" />
        </clipPath>
      </defs>

      {/* Grounded showroom contact shadow */}
      <ellipse
        cx="70"
        cy={vehicleId === 'monster' ? '73' : '70.5'}
        rx={vehicleId === 'bus' || vehicleId === 'tank' ? '56' : '49'}
        ry="4.8"
        fill={`url(#${shadowGradId})`}
      />

      {vehicleId === 'jeep' && (
        <g>
          {/* Anodized coil-over suspension struts */}
          <line x1="42" y1="46" x2="42" y2="57" stroke="#0F172A" strokeWidth="4.8" strokeLinecap="round" />
          <line x1="42" y1="46" x2="42" y2="57" stroke={`url(#${rimGradId})`} strokeWidth="2.4" strokeLinecap="round" />
          <line x1="42" y1="47" x2="42" y2="55" stroke={paint.accentColor} strokeWidth="2.4" strokeDasharray="2 2" strokeLinecap="round" />
          <line x1="98" y1="46" x2="98" y2="57" stroke="#0F172A" strokeWidth="4.8" strokeLinecap="round" />
          <line x1="98" y1="46" x2="98" y2="57" stroke={`url(#${rimGradId})`} strokeWidth="2.4" strokeLinecap="round" />
          <line x1="98" y1="47" x2="98" y2="55" stroke={paint.accentColor} strokeWidth="2.4" strokeDasharray="2 2" strokeLinecap="round" />
          {/* Brushed chrome exhaust tip */}
          <rect x="17" y="47" width="8" height="3.2" rx="1.2" fill={`url(#${exhaustGradId})`} />
          {/* Steel roll cage & windshield frame */}
          <path d="M36 44 L42 18 L82 18 L92 38" fill="none" stroke="#0F172A" strokeWidth="4.8" strokeLinejoin="round" />
          <path d="M36 44 L42 18 L82 18 L92 38" fill="none" stroke={`url(#${rimGradId})`} strokeWidth="1.4" strokeLinejoin="round" />
          <path d="M77 19 L88 34" stroke={`url(#${glassGradId})`} strokeWidth="4.2" strokeLinecap="round" />
          {/* Painted body with PBR clearcoat + metallic micro-flake */}
          <path d="M22 48 L24 34 L94 34 L118 37 L120 48 L112 53 L26 53 Z" fill={paint.primaryColor} />
          <DecalGraphic
            decal={paint.decal}
            decalColor={paint.decalColor}
            accentColor={paint.accentColor}
            clipId={jeepClipId}
            bounds={{ x: 22, y: 34, w: 98, h: 19 }}
          />
          {flakeOpacity > 0.05 && (
            <path d="M22 48 L24 34 L94 34 L118 37 L120 48 L112 53 L26 53 Z" fill={`url(#${flakePatId})`} fillOpacity={flakeOpacity} />
          )}
          <path d="M22 48 L24 34 L94 34 L118 37 L120 48 L112 53 L26 53 Z" fill={`url(#${glossGradId})`} />
          {/* Fresnel specular hood crest */}
          <path d="M25 35.5 L94 35.5 L117 38.2" fill="none" stroke={rimColor} strokeOpacity={rimOpacity} strokeWidth="1.2" strokeLinecap="round" />
          {/* Door seam & fender flare */}
          <line x1="60" y1="35" x2="60" y2="51" stroke="#020617" strokeOpacity="0.38" strokeWidth="1.1" />
          <rect x="64" y="40" width="5" height="1.8" rx="0.8" fill={`url(#${rimGradId})`} />
          <path d="M22 48 L24 34 L94 34 L118 37 L120 48 L112 53 L26 53 Z" fill="none" stroke="#0F172A" strokeWidth="2.4" />
          {/* Rear spare tire & front bumper */}
          <rect x="13.5" y="30" width="9" height="21" rx="3.2" fill="#0F172A" stroke="#334155" strokeWidth="0.9" />
          <rect x="118" y="45" width="5" height="6" rx="1.5" fill={`url(#${carbonPatId})`} stroke="#334155" strokeWidth="0.7" />
          {/* Headlight & taillight */}
          <circle cx="117.5" cy="41.5" r="7" fill={`url(#${headlightGradId})`} />
          <rect x="116" y="39" width="3.5" height="5" rx="1.2" fill="#FEF9C3" />
          <rect x="21.5" y="38" width="2.8" height="5.5" rx="1" fill="#EF4444" />
          <AlloyWheel cx={42} cy={57} r={14} primaryColor={paint.primaryColor} accentColor={paint.accentColor} tireGradId={tireGradId} rimGradId={rimGradId} spokes={6} knobby />
          <AlloyWheel cx={98} cy={57} r={14} primaryColor={paint.primaryColor} accentColor={paint.accentColor} tireGradId={tireGradId} rimGradId={rimGradId} spokes={6} knobby />
        </g>
      )}

      {vehicleId === 'cycle' && (
        <g>
          {[42, 98].map((wx) => (
            <g key={wx}>
              <circle cx={wx} cy="56" r="14" fill="none" stroke={`url(#${tireGradId})`} strokeWidth="4.1" />
              <circle cx={wx} cy="56" r="14.5" fill="none" stroke="#020617" strokeWidth="1.2" strokeDasharray="3 2.5" />
              <circle cx={wx} cy="56" r="11.4" fill="none" stroke={`url(#${rimGradId})`} strokeWidth="1.4" />
              <circle cx={wx} cy="56" r="5" fill="none" stroke="#94A3B8" strokeOpacity="0.55" strokeWidth="0.9" />
              {[0, 30, 60, 90, 120, 150].map((deg) => (
                <line
                  key={deg}
                  x1={wx - Math.cos((deg * Math.PI) / 180) * 11}
                  y1={56 - Math.sin((deg * Math.PI) / 180) * 11}
                  x2={wx + Math.cos((deg * Math.PI) / 180) * 11}
                  y2={56 + Math.sin((deg * Math.PI) / 180) * 11}
                  stroke="#CBD5E1"
                  strokeOpacity={0.78}
                  strokeWidth="0.8"
                />
              ))}
              <circle cx={wx} cy="56" r="3.2" fill="#0F172A" stroke="#CBD5E1" strokeWidth="0.7" />
              <circle cx={wx} cy="56" r="1.8" fill={paint.primaryColor} />
              <circle cx={wx - 0.6} cy="55.4" r="0.6" fill="#FFFFFF" fillOpacity={0.75} />
            </g>
          ))}
          <path d="M58 40 L84 37 L81 45 L63 54 Z" fill={paint.primaryColor} />
          <DecalGraphic
            decal={paint.decal}
            decalColor={paint.decalColor}
            accentColor={paint.accentColor}
            clipId={cycleClipId}
            bounds={{ x: 58, y: 37, w: 26, h: 17 }}
          />
          {flakeOpacity > 0.05 && (
            <path d="M58 40 L84 37 L81 45 L63 54 Z" fill={`url(#${flakePatId})`} fillOpacity={flakeOpacity} />
          )}
          <path d="M58 40 L84 37 L81 45 L63 54 Z" fill={`url(#${glossGradId})`} />
          <path d="M42 56 L58 38 L85 35 L66 56 Z" fill="none" stroke={paint.primaryColor} strokeWidth="3.8" strokeLinejoin="round" />
          <path d="M58 38 L85 35" stroke={rimColor} strokeOpacity={rimOpacity} strokeWidth="1.2" strokeLinecap="round" />
          <line x1="85" y1="35" x2="98" y2="56" stroke={paint.accentColor} strokeWidth="3.4" strokeLinecap="round" />
          <line x1="89" y1="42" x2="95" y2="51" stroke={specColor} strokeOpacity={0.45} strokeWidth="0.9" strokeLinecap="round" />
          <line x1="58" y1="38" x2="55" y2="29" stroke={`url(#${rimGradId})`} strokeWidth="2.8" strokeLinecap="round" />
          <rect x="49" y="27" width="12.5" height="3.6" rx="1.6" fill="#0F172A" />
          <path d="M85 35 L87 26 L94 27" fill="none" stroke={`url(#${rimGradId})`} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="66" cy="56" r="4.8" fill="#1E293B" stroke={`url(#${rimGradId})`} strokeWidth="1.3" />
          <line x1="62" y1="53" x2="70" y2="59" stroke={paint.accentColor} strokeWidth="2" strokeLinecap="round" />
        </g>
      )}

      {vehicleId === 'moto' && (
        <g>
          <line x1="48" y1="45" x2="43" y2="57" stroke={paint.accentColor} strokeWidth="3.5" strokeLinecap="round" />
          <line x1="88" y1="39" x2="98" y2="57" stroke={`url(#${rimGradId})`} strokeWidth="3.7" strokeLinecap="round" />
          {/* Brushed chrome exhaust pipe */}
          <path d="M36 47 L60 46 L68 42" fill="none" stroke={`url(#${exhaustGradId})`} strokeWidth="4.2" strokeLinecap="round" />
          <path d="M44 55 L64 38 L86 35 L98 55" fill="none" stroke={`url(#${rimGradId})`} strokeWidth="4" strokeLinecap="round" />
          <path d="M40 38 L64 34 L82 26 L95 32 L80 44 L50 44 Z" fill={paint.primaryColor} />
          <DecalGraphic
            decal={paint.decal}
            decalColor={paint.decalColor}
            accentColor={paint.accentColor}
            clipId={motoClipId}
            bounds={{ x: 40, y: 26, w: 55, h: 18 }}
          />
          {flakeOpacity > 0.05 && (
            <path d="M40 38 L64 34 L82 26 L95 32 L80 44 L50 44 Z" fill={`url(#${flakePatId})`} fillOpacity={flakeOpacity} />
          )}
          <path d="M40 38 L64 34 L82 26 L95 32 L80 44 L50 44 Z" fill={`url(#${glossGradId})`} />
          <path d="M45 36 L65 32.5 L82 27.5 L93 32" fill="none" stroke={rimColor} strokeOpacity={rimOpacity} strokeWidth="1.2" strokeLinecap="round" />
          <path d="M40 38 L64 34 L82 26 L95 32 L80 44 L50 44 Z" fill="none" stroke="#0F172A" strokeWidth="2.2" />
          <path d="M84 34 L80 21" stroke={`url(#${rimGradId})`} strokeWidth="3.6" strokeLinecap="round" />
          <circle cx="95" cy="31" r="6" fill={`url(#${headlightGradId})`} />
          <circle cx="93.5" cy="31" r="2.2" fill="#FEF9C3" />
          <AlloyWheel cx={43} cy={57} r={13.5} primaryColor={paint.primaryColor} accentColor={paint.accentColor} tireGradId={tireGradId} rimGradId={rimGradId} spokes={6} knobby />
          <AlloyWheel cx={98} cy={57} r={13.5} primaryColor={paint.primaryColor} accentColor={paint.accentColor} tireGradId={tireGradId} rimGradId={rimGradId} spokes={6} knobby />
        </g>
      )}

      {vehicleId === 'thar' && (
        <g>
          <line x1="41" y1="46" x2="41" y2="57" stroke="#0F172A" strokeWidth="4.8" strokeLinecap="round" />
          <line x1="41" y1="46" x2="41" y2="57" stroke={`url(#${rimGradId})`} strokeWidth="2.4" strokeLinecap="round" />
          <line x1="41" y1="47" x2="41" y2="55" stroke={paint.accentColor} strokeWidth="2.4" strokeDasharray="2 2" />
          <line x1="99" y1="46" x2="99" y2="57" stroke="#0F172A" strokeWidth="4.8" strokeLinecap="round" />
          <line x1="99" y1="46" x2="99" y2="57" stroke={`url(#${rimGradId})`} strokeWidth="2.4" strokeLinecap="round" />
          <line x1="99" y1="47" x2="99" y2="55" stroke={paint.accentColor} strokeWidth="2.4" strokeDasharray="2 2" />
          {/* Rugged hardtop canopy with sky-tinted reflective glass */}
          <path d="M25 33 L27 14 L76 14 L82 33 Z" fill="#1E293B" stroke="#0F172A" strokeWidth="2.4" />
          <path d="M25 33 L27 14 L76 14 L82 33 Z" fill={`url(#${armorPatId})`} fillOpacity="0.45" />
          <path d="M28 15.5 L75 15.5" stroke={rimColor} strokeOpacity={0.48} strokeWidth="1.1" />
          <rect x="31" y="17" width="18" height="12" rx="1.8" fill={`url(#${glassGradId})`} />
          <rect x="53" y="17" width="22" height="12" rx="1.8" fill={`url(#${glassGradId})`} />
          {/* Main 4x4 satin metallic body */}
          <path d="M22 47 L22 33 L82 33 L118 35 L120 47 L113 52 L25 52 Z" fill={paint.primaryColor} />
          <DecalGraphic
            decal={paint.decal}
            decalColor={paint.decalColor}
            accentColor={paint.accentColor}
            clipId={tharClipId}
            bounds={{ x: 22, y: 33, w: 98, h: 19 }}
          />
          {flakeOpacity > 0.05 && (
            <path d="M22 47 L22 33 L82 33 L118 35 L120 47 L113 52 L25 52 Z" fill={`url(#${flakePatId})`} fillOpacity={flakeOpacity} />
          )}
          <path d="M22 47 L22 33 L82 33 L118 35 L120 47 L113 52 L25 52 Z" fill={`url(#${glossGradId})`} />
          <path d="M24 34.5 L82 34.5 L117 36.5" fill="none" stroke={rimColor} strokeOpacity={rimOpacity} strokeWidth="1.15" strokeLinecap="round" />
          <rect x="20" y="42" width="27" height="8" rx="3" fill={`url(#${carbonPatId})`} />
          <rect x="85" y="42" width="27" height="8" rx="3" fill={`url(#${carbonPatId})`} />
          <RivetRow points={[[27, 36.5], [40, 36.5], [53, 36.5], [66, 36.5], [79, 36.5], [96, 37.8], [108, 38.2]]} r={0.62} />
          <line x1="56" y1="34" x2="56" y2="50" stroke="#020617" strokeOpacity="0.38" strokeWidth="1.1" />
          <path d="M22 47 L22 33 L82 33 L118 35 L120 47 L113 52 L25 52 Z" fill="none" stroke="#0F172A" strokeWidth="2.4" />
          {/* Rear spare tire & LED headlight halo */}
          <rect x="13" y="25" width="9" height="23" rx="3.5" fill="#0F172A" stroke="#334155" strokeWidth="0.9" />
          <circle cx="117" cy="40" r="8" fill={`url(#${headlightGradId})`} />
          <circle cx="117" cy="40" r="3.4" fill="#FEF9C3" stroke="#E2E8F0" strokeWidth="0.6" />
          <rect x="21.5" y="36" width="2.6" height="5.5" rx="0.9" fill="#EF4444" />
          <AlloyWheel cx={41} cy={57} r={15} primaryColor={paint.primaryColor} accentColor={paint.accentColor} tireGradId={tireGradId} rimGradId={rimGradId} spokes={5} knobby />
          <AlloyWheel cx={99} cy={57} r={15} primaryColor={paint.primaryColor} accentColor={paint.accentColor} tireGradId={tireGradId} rimGradId={rimGradId} spokes={5} knobby />
        </g>
      )}

      {vehicleId === 'buggy' && (
        <g>
          <line x1="38" y1="47" x2="38" y2="57" stroke="#0F172A" strokeWidth="4.6" strokeLinecap="round" />
          <line x1="38" y1="47" x2="38" y2="57" stroke={`url(#${rimGradId})`} strokeWidth="2.2" strokeLinecap="round" />
          <line x1="38" y1="48" x2="38" y2="56" stroke={paint.accentColor} strokeWidth="2.2" strokeDasharray="2 2" />
          <line x1="102" y1="47" x2="102" y2="57" stroke="#0F172A" strokeWidth="4.6" strokeLinecap="round" />
          <line x1="102" y1="47" x2="102" y2="57" stroke={`url(#${rimGradId})`} strokeWidth="2.2" strokeLinecap="round" />
          <line x1="102" y1="48" x2="102" y2="56" stroke={paint.accentColor} strokeWidth="2.2" strokeDasharray="2 2" />
          {/* Carbon-fiber aero wing */}
          <path d="M16 25 L34 27 L31 33 L14 31 Z" fill={`url(#${carbonPatId})`} stroke="#0F172A" strokeWidth="1.2" />
          <path d="M17 26.2 L33 28" stroke={paint.accentColor} strokeWidth="1.5" />
          <path d="M28 45 L42 18 L78 16 L108 40" fill="none" stroke="#0F172A" strokeWidth="4.6" strokeLinejoin="round" />
          <path d="M28 45 L42 18 L78 16 L108 40" fill="none" stroke={`url(#${rimGradId})`} strokeWidth="1.35" strokeLinejoin="round" />
          <path d="M22 49 L28 34 L76 34 L122 43 L118 52 L24 53 Z" fill={paint.primaryColor} />
          <DecalGraphic
            decal={paint.decal}
            decalColor={paint.decalColor}
            accentColor={paint.accentColor}
            clipId={buggyClipId}
            bounds={{ x: 22, y: 34, w: 100, h: 19 }}
          />
          {flakeOpacity > 0.05 && (
            <path d="M22 49 L28 34 L76 34 L122 43 L118 52 L24 53 Z" fill={`url(#${flakePatId})`} fillOpacity={flakeOpacity} />
          )}
          <path d="M22 49 L28 34 L76 34 L122 43 L118 52 L24 53 Z" fill={`url(#${glossGradId})`} />
          <path d="M30 35.5 L75 35.5 L120 44" fill="none" stroke={rimColor} strokeOpacity={rimOpacity} strokeWidth="1.2" strokeLinecap="round" />
          <path d="M22 49 L28 34 L76 34 L122 43 L118 52 L24 53 Z" fill="none" stroke="#0F172A" strokeWidth="2.4" />
          <circle cx="118" cy="45" r="7" fill={`url(#${headlightGradId})`} />
          <rect x="114" y="42.5" width="6" height="3" rx="1" fill="#FEF9C3" />
          <AlloyWheel cx={38} cy={57} r={15} primaryColor={paint.primaryColor} accentColor={paint.accentColor} tireGradId={tireGradId} rimGradId={rimGradId} spokes={6} knobby />
          <AlloyWheel cx={102} cy={57} r={15} primaryColor={paint.primaryColor} accentColor={paint.accentColor} tireGradId={tireGradId} rimGradId={rimGradId} spokes={6} knobby />
        </g>
      )}

      {vehicleId === 'bus' && (
        <g>
          <rect x="32" y="9" width="22" height="5" rx="2" fill={`url(#${rimGradId})`} stroke="#0F172A" strokeWidth="1.4" />
          <rect x="32" y="9" width="22" height="5" rx="2" fill={`url(#${brushedPatId})`} />
          <rect x="78" y="9" width="20" height="5" rx="2" fill={`url(#${rimGradId})`} stroke="#0F172A" strokeWidth="1.4" />
          <rect x="78" y="9" width="20" height="5" rx="2" fill={`url(#${brushedPatId})`} />
          <path d="M12 50 L12 18 Q12 13 18 13 L120 13 Q127 14 128 24 L128 50 L122 54 L16 54 Z" fill={paint.primaryColor} />
          <DecalGraphic
            decal={paint.decal}
            decalColor={paint.decalColor}
            accentColor={paint.accentColor}
            clipId={busClipId}
            bounds={{ x: 12, y: 13, w: 116, h: 41 }}
          />
          {flakeOpacity > 0.05 && (
            <path d="M12 50 L12 18 Q12 13 18 13 L120 13 Q127 14 128 24 L128 50 L122 54 L16 54 Z" fill={`url(#${flakePatId})`} fillOpacity={flakeOpacity} />
          )}
          <path d="M12 50 L12 18 Q12 13 18 13 L120 13 Q127 14 128 24 L128 50 L122 54 L16 54 Z" fill={`url(#${glossGradId})`} />
          <path d="M17 15 L120 15" stroke={rimColor} strokeOpacity={rimOpacity} strokeWidth="1.3" strokeLinecap="round" />
          <rect x="14" y="45" width="112" height="8" rx="2" fill="#0F172A" />
          <rect x="14" y="45" width="112" height="8" rx="2" fill={`url(#${brushedPatId})`} fillOpacity="0.45" />
          <rect x="18" y="19" width="18" height="15" rx="2" fill={`url(#${glassGradId})`} />
          <rect x="40" y="19" width="18" height="15" rx="2" fill={`url(#${glassGradId})`} />
          <rect x="62" y="19" width="18" height="15" rx="2" fill={`url(#${glassGradId})`} />
          <rect x="84" y="19" width="18" height="15" rx="2" fill={`url(#${glassGradId})`} />
          <rect x="106" y="19" width="17" height="18" rx="2.5" fill={`url(#${glassGradId})`} />
          <path d="M12 50 L12 18 Q12 13 18 13 L120 13 Q127 14 128 24 L128 50 L122 54 L16 54 Z" fill="none" stroke="#0F172A" strokeWidth="2.4" />
          <circle cx="126" cy="42" r="7.5" fill={`url(#${headlightGradId})`} />
          <rect x="124" y="39" width="4" height="6" rx="1" fill="#FEF9C3" />
          <rect x="12" y="39" width="3" height="7" rx="1" fill="#EF4444" />
          <AlloyWheel cx={34} cy={57} r={13.5} primaryColor={paint.primaryColor} accentColor={paint.accentColor} tireGradId={tireGradId} rimGradId={rimGradId} spokes={6} />
          <AlloyWheel cx={106} cy={57} r={13.5} primaryColor={paint.primaryColor} accentColor={paint.accentColor} tireGradId={tireGradId} rimGradId={rimGradId} spokes={6} />
        </g>
      )}

      {vehicleId === 'monster' && (
        <g>
          {/* Twin lifted anodized coil shocks */}
          <line x1="39" y1="40" x2="39" y2="55" stroke="#0F172A" strokeWidth="5.6" strokeLinecap="round" />
          <line x1="39" y1="40" x2="39" y2="55" stroke={`url(#${rimGradId})`} strokeWidth="2.8" strokeLinecap="round" />
          <line x1="39" y1="41" x2="39" y2="53" stroke={paint.accentColor} strokeWidth="2.8" strokeDasharray="2.2 2" />
          <line x1="101" y1="40" x2="101" y2="55" stroke="#0F172A" strokeWidth="5.6" strokeLinecap="round" />
          <line x1="101" y1="40" x2="101" y2="55" stroke={`url(#${rimGradId})`} strokeWidth="2.8" strokeLinecap="round" />
          <line x1="101" y1="41" x2="101" y2="53" stroke={paint.accentColor} strokeWidth="2.8" strokeDasharray="2.2 2" />
          <line x1="45" y1="40" x2="42" y2="55" stroke={`url(#${rimGradId})`} strokeWidth="2.4" strokeLinecap="round" />
          <line x1="95" y1="40" x2="98" y2="55" stroke={`url(#${rimGradId})`} strokeWidth="2.4" strokeLinecap="round" />
          <path d="M36 27 L44 12 L56 15" fill="none" stroke={`url(#${rimGradId})`} strokeWidth="3.6" strokeLinecap="round" />
          <circle cx="62" cy="12" r="5" fill={`url(#${headlightGradId})`} />
          <circle cx="62" cy="12" r="2.2" fill="#FEF9C3" />
          <circle cx="70" cy="12" r="5" fill={`url(#${headlightGradId})`} />
          <circle cx="70" cy="12" r="2.2" fill="#FEF9C3" />
          <path d="M22 41 L24 27 L46 27 L54 15 L84 15 L94 27 L118 30 L120 41 L114 45 L26 45 Z" fill={paint.primaryColor} />
          <DecalGraphic
            decal={paint.decal}
            decalColor={paint.decalColor}
            accentColor={paint.accentColor}
            clipId={monsterClipId}
            bounds={{ x: 22, y: 15, w: 98, h: 30 }}
          />
          {flakeOpacity > 0.05 && (
            <path d="M22 41 L24 27 L46 27 L54 15 L84 15 L94 27 L118 30 L120 41 L114 45 L26 45 Z" fill={`url(#${flakePatId})`} fillOpacity={flakeOpacity} />
          )}
          <path d="M22 41 L24 27 L46 27 L54 15 L84 15 L94 27 L118 30 L120 41 L114 45 L26 45 Z" fill={`url(#${glossGradId})`} />
          <path d="M55 16.5 L83 16.5 M94 28.5 L117 31.2" stroke={rimColor} strokeOpacity={rimOpacity} strokeWidth="1.25" strokeLinecap="round" />
          <path d="M56 18 L81 18 L89 27 L52 27 Z" fill={`url(#${glassGradId})`} />
          <path d="M22 41 L24 27 L46 27 L54 15 L84 15 L94 27 L118 30 L120 41 L114 45 L26 45 Z" fill="none" stroke="#0F172A" strokeWidth="2.5" />
          <circle cx="118" cy="35" r="7" fill={`url(#${headlightGradId})`} />
          <rect x="116" y="33" width="3.5" height="4.2" rx="1" fill="#FEF9C3" />
          <AlloyWheel cx={39} cy={56} r={19} primaryColor={paint.primaryColor} accentColor={paint.accentColor} tireGradId={tireGradId} rimGradId={rimGradId} spokes={6} knobby />
          <AlloyWheel cx={101} cy={56} r={19} primaryColor={paint.primaryColor} accentColor={paint.accentColor} tireGradId={tireGradId} rimGradId={rimGradId} spokes={6} knobby />
        </g>
      )}

      {vehicleId === 'bugatti' && (
        <g>
          {/* Carbon-fiber active aero rear wing */}
          <path d="M16 32 L32 31 L30 35 L14 36 Z" fill={`url(#${carbonPatId})`} stroke="#0F172A" strokeWidth="0.9" />
          <line x1="25" y1="35" x2="26" y2="41" stroke={`url(#${rimGradId})`} strokeWidth="2.5" />
          <path d="M16 51 L18 40 L38 36 Q55 24 76 25 L96 36 Q116 39 126 48 L122 54 L18 54 Z" fill={paint.primaryColor} />
          <DecalGraphic
            decal={paint.decal}
            decalColor={paint.decalColor}
            accentColor={paint.accentColor}
            clipId={bugattiClipId}
            bounds={{ x: 16, y: 24, w: 110, h: 30 }}
          />
          {flakeOpacity > 0.05 && (
            <path d="M16 51 L18 40 L38 36 Q55 24 76 25 L96 36 Q116 39 126 48 L122 54 L18 54 Z" fill={`url(#${flakePatId})`} fillOpacity={flakeOpacity} />
          )}
          <path d="M16 51 L18 40 L38 36 Q55 24 76 25 L96 36 Q116 39 126 48 L122 54 L18 54 Z" fill={`url(#${glossGradId})`} />
          <path d="M39 36.5 Q56 25.5 76 26.5 L95 36.8 Q114 39.5 123 47" fill="none" stroke={specColor} strokeOpacity={Math.min(0.85, rimOpacity + 0.14)} strokeWidth="1.35" strokeLinecap="round" />
          {/* Carbon-fiber lower side skirt */}
          <rect x="18" y="49" width="104" height="5" fill={`url(#${carbonPatId})`} />
          <path d="M64 29 A 10 10 0 0 1 64 49" fill="none" stroke={paint.accentColor} strokeWidth="2.9" strokeLinecap="round" />
          <path d="M48 35 Q62 25 75 26 L90 35 Z" fill={`url(#${glassGradId})`} />
          <path d="M16 51 L18 40 L38 36 Q55 24 76 25 L96 36 Q116 39 126 48 L122 54 L18 54 Z" fill="none" stroke="#0F172A" strokeWidth="2.2" />
          <circle cx="119" cy="44" r="7" fill={`url(#${headlightGradId})`} />
          <rect x="115" y="43" width="8" height="3" rx="1" fill="#E0F2FE" />
          <rect x="16" y="42" width="5" height="3" rx="1" fill="#EF4444" />
          <AlloyWheel cx={38} cy={56} r={13} primaryColor={paint.primaryColor} accentColor={paint.accentColor} tireGradId={tireGradId} rimGradId={rimGradId} spokes={8} />
          <AlloyWheel cx={102} cy={56} r={13} primaryColor={paint.primaryColor} accentColor={paint.accentColor} tireGradId={tireGradId} rimGradId={rimGradId} spokes={8} />
        </g>
      )}

      {vehicleId === 'tank' && (
        <g>
          {/* Rolled steel turret with armor pitting & rivets */}
          <rect x="44" y="18" width="42" height="14" rx="5" fill={paint.primaryColor} stroke="#0F172A" strokeWidth="2.6" />
          <rect x="44" y="18" width="42" height="14" rx="5" fill={`url(#${armorPatId})`} />
          <rect x="44" y="18" width="42" height="14" rx="5" fill={`url(#${glossGradId})`} fillOpacity="0.6" />
          <line x1="48" y1="20" x2="82" y2="20" stroke={rimColor} strokeOpacity={0.5} strokeWidth="1.2" strokeLinecap="round" />
          <RivetRow points={[[48, 28], [56, 28], [64, 28], [72, 28], [80, 28]]} r={0.7} />
          {/* Brushed gunmetal cannon barrel */}
          <rect x="84" y="22" width="38" height="6" rx="2" fill={`url(#${exhaustGradId})`} stroke="#0F172A" strokeWidth="1.8" />
          <rect x="84" y="22" width="38" height="6" rx="2" fill={`url(#${brushedPatId})`} />
          <rect x="118" y="21" width="6" height="8" rx="1.5" fill="#1E293B" stroke="#0F172A" strokeWidth="1.4" />
          {/* Rolled armor hull */}
          <path d="M18 46 L26 30 L114 30 L124 44 L112 51 L24 51 Z" fill={paint.primaryColor} />
          <DecalGraphic
            decal={paint.decal}
            decalColor={paint.decalColor}
            accentColor={paint.accentColor}
            clipId={tankClipId}
            bounds={{ x: 18, y: 30, w: 106, h: 21 }}
          />
          <path d="M18 46 L26 30 L114 30 L124 44 L112 51 L24 51 Z" fill={`url(#${armorPatId})`} />
          <path d="M18 46 L26 30 L114 30 L124 44 L112 51 L24 51 Z" fill={`url(#${glossGradId})`} fillOpacity="0.65" />
          <path d="M27 32 L113 32" stroke={rimColor} strokeOpacity={0.5} strokeWidth="1.2" strokeLinecap="round" />
          <RivetRow points={[[28, 35], [40, 35], [52, 35], [64, 35], [76, 35], [88, 35], [100, 35], [111, 35], [26, 46], [114, 46]]} r={0.72} />
          <path d="M18 46 L26 30 L114 30 L124 44 L112 51 L24 51 Z" fill="none" stroke="#0F172A" strokeWidth="2.6" />
          {/* Armored steel grouser tracks & brushed roadwheels */}
          <rect x="20" y="47" width="100" height="23" rx="11.5" fill={`url(#${tireGradId})`} stroke="#020617" strokeWidth="3.2" strokeDasharray="5 2.5" />
          <rect x="22" y="49" width="96" height="19" rx="9.5" fill="none" stroke="#64748B" strokeWidth="1" strokeDasharray="4 4" strokeOpacity="0.55" />
          <circle cx="33" cy="58.5" r="7.5" fill={`url(#${rimGradId})`} stroke="#0F172A" strokeWidth="2" />
          <circle cx="52" cy="59.5" r="6" fill={`url(#${rimGradId})`} stroke="#0F172A" strokeWidth="1.8" />
          <circle cx="70" cy="59.5" r="6" fill={`url(#${rimGradId})`} stroke="#0F172A" strokeWidth="1.8" />
          <circle cx="88" cy="59.5" r="6" fill={`url(#${rimGradId})`} stroke="#0F172A" strokeWidth="1.8" />
          <circle cx="107" cy="58.5" r="7.5" fill={`url(#${rimGradId})`} stroke="#0F172A" strokeWidth="2" />
          <circle cx="33" cy="58.5" r="2.2" fill="#0F172A" />
          <circle cx="70" cy="59.5" r="2.4" fill={paint.accentColor} />
          <circle cx="107" cy="58.5" r="2.2" fill="#0F172A" />
        </g>
      )}

      {vehicleId === 'f1' && (
        <g>
          {/* Carbon-fiber rear DRS wing */}
          <rect x="13" y="29" width="15" height="15" rx="2" fill={`url(#${carbonPatId})`} stroke="#334155" strokeWidth="0.7" />
          <rect x="14" y="30" width="12" height="4" fill={paint.accentColor} />
          <path d="M24 53 L28 41 L46 34 L62 28 L72 28 L79 40 L114 46 L128 51 L126 56 L26 56 Z" fill={paint.primaryColor} />
          <DecalGraphic
            decal={paint.decal}
            decalColor={paint.decalColor}
            accentColor={paint.accentColor}
            clipId={f1ClipId}
            bounds={{ x: 24, y: 28, w: 104, h: 28 }}
          />
          {flakeOpacity > 0.05 && (
            <path d="M24 53 L28 41 L46 34 L62 28 L72 28 L79 40 L114 46 L128 51 L126 56 L26 56 Z" fill={`url(#${flakePatId})`} fillOpacity={flakeOpacity} />
          )}
          <path d="M24 53 L28 41 L46 34 L62 28 L72 28 L79 40 L114 46 L128 51 L126 56 L26 56 Z" fill={`url(#${glossGradId})`} />
          <path d="M29 42 L47 35.5 L63 29.5 L71 29.5 L78 41 L114 47.5" fill="none" stroke={specColor} strokeOpacity={Math.min(0.85, rimOpacity + 0.1)} strokeWidth="1.2" strokeLinecap="round" />
          <path d="M24 53 L28 41 L46 34 L62 28 L72 28 L79 40 L114 46 L128 51 L126 56 L26 56 Z" fill="none" stroke="#0F172A" strokeWidth="2.2" />
          {/* Driver clearcoat helmet with sky-reflecting visor */}
          <circle cx="67" cy="36" r="5.5" fill="#FACC15" stroke="#0F172A" strokeWidth="1.6" />
          <circle cx="65.2" cy="33.8" r="1.4" fill="#FFFFFF" fillOpacity={0.75} />
          <path d="M67 34 L72 34 L72 37 L67 37 Z" fill={`url(#${glassGradId})`} stroke="#0F172A" strokeWidth="0.5" />
          {/* Brushed titanium halo */}
          <path d="M60 35 Q74 30 82 40" fill="none" stroke={`url(#${rimGradId})`} strokeWidth="2.6" strokeLinecap="round" />
          {/* Carbon-fiber front aero wing */}
          <rect x="116" y="48" width="15" height="9" rx="2" fill={`url(#${carbonPatId})`} stroke="#334155" strokeWidth="0.7" />
          <rect x="118" y="49" width="11" height="3" fill={paint.accentColor} />
          <AlloyWheel cx={34} cy={56} r={13.5} primaryColor={paint.primaryColor} accentColor={paint.accentColor} tireGradId={tireGradId} rimGradId={rimGradId} spokes={6} slick />
          <AlloyWheel cx={106} cy={56} r={13.5} primaryColor={paint.primaryColor} accentColor={paint.accentColor} tireGradId={tireGradId} rimGradId={rimGradId} spokes={6} slick />
        </g>
      )}
    </svg>
  );
};
