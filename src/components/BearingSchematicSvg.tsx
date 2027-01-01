import React from 'react';
import { getBearingVariantMeta, type BearingVariant } from '../constants/bearingVariants';

interface BearingSchematicSvgProps {
  variant: BearingVariant;
  idMm: number;
  odMm: number;
  widthMm: number;
  rIn: number;
  rOut: number;
  crossW: number;
  crossH: number;
  barPx: number;
  barMm: number;
  isDark: boolean;
  scaleLabel: string;
}

/**
 * Renders accurate technical 2D CAD schematics (front view + cross-section view)
 * for all 14 bearing families so Thrust, Needle, Tapered, Cylindrical, Spherical,
 * Self-Aligning, Angular Contact, UCP/UCF/UCFL, Insert UC, and Cam Follower each
 * display their true engineering geometry.
 */
export const BearingSchematicSvg: React.FC<BearingSchematicSvgProps> = ({
  variant,
  idMm,
  odMm,
  widthMm,
  rIn,
  rOut,
  crossW,
  crossH,
  barPx,
  barMm,
  isDark,
  scaleLabel,
}) => {
  const meta = getBearingVariantMeta(variant);
  const bgHole = isDark ? '#020617' : '#F8FAFC';
  const steelFill = isDark ? '#334155' : '#CBD5E1';
  const steelStroke = isDark ? '#94A3B8' : '#334155';
  const housingFill = isDark ? '#1E293B' : '#94A3B8';
  const housingStroke = isDark ? '#CBD5E1' : '#1E293B';
  const raceFill = '#2563EB';
  const raceStroke = '#2563EB';
  const brassFill = '#D97706';
  const rollerFill = isDark ? '#E2E8F0' : '#F1F5F9';
  const centerLine = '#64748B';
  const dimLine = '#1D4ED8';

  const safeW = Math.max(18, Math.min(62, crossW));
  const safeH = Math.max(12, Math.min(44, crossH));
  const rMid = rIn + safeH / 2;

  const renderRadialFrontView = (
    cx = 112,
    cy = 108,
    extras?: React.ReactNode,
    outerRadius = rOut,
    innerRadius = rIn,
  ) => (
    <g transform={`translate(${cx}, ${cy})`}>
      <circle
        r={outerRadius}
        fill={raceFill}
        fillOpacity={0.14}
        stroke={raceStroke}
        strokeWidth="2"
      />
      {extras}
      <circle
        r={innerRadius}
        fill={bgHole}
        stroke={isDark ? '#E2E8F0' : '#0F172A'}
        strokeWidth="1.8"
      />
      <line x1={-outerRadius - 10} y1="0" x2={outerRadius + 10} y2="0" stroke={centerLine} strokeWidth="0.8" strokeDasharray="5,4" />
      <line x1="0" y1={-outerRadius - 10} x2="0" y2={outerRadius + 10} stroke={centerLine} strokeWidth="0.8" strokeDasharray="5,4" />
      <line x1={-outerRadius} y1={-outerRadius - 11} x2={outerRadius} y2={-outerRadius - 11} stroke={dimLine} strokeWidth="1.2" />
      <line x1={-outerRadius} y1={-outerRadius} x2={-outerRadius} y2={-outerRadius - 15} stroke={dimLine} strokeWidth="0.8" />
      <line x1={outerRadius} y1={-outerRadius} x2={outerRadius} y2={-outerRadius - 15} stroke={dimLine} strokeWidth="0.8" />
      <text x="0" y={Math.max(-94, -outerRadius - 15)} textAnchor="middle" className="fill-blue-700 dark:fill-blue-300 font-mono text-[10px] font-semibold">
        OD {odMm} mm
      </text>
      <text x="0" y={Math.min(95, outerRadius + 18)} textAnchor="middle" className="fill-slate-800 dark:fill-slate-200 font-mono text-[10px] font-semibold">
        {meta.paramLabels.ID.shortLabel} {idMm} mm
      </text>
    </g>
  );

  const renderContent = () => {
    switch (variant) {
      case 'thrust_ball': {
        // Axial cross-section: Shaft Washer (left), Ball Ring (center), Housing Washer (right)
        const totalT = Math.max(38, Math.min(72, widthMm * 2.6 + 18));
        const plateW = totalT * 0.27;
        const ballR = Math.max(6, Math.min(13, (totalT - 2 * plateW) * 0.44, safeH * 0.34));
        const hHalf = Math.max(46, Math.min(68, rOut));
        const bHalf = Math.max(16, Math.min(hHalf - 20, rIn));
        const midY = (hHalf + bHalf) / 2;

        return (
          <>
            {renderRadialFrontView(
              106,
              108,
              Array.from({ length: 10 }).map((_, i) => {
                const a = (i / 10) * Math.PI * 2;
                const rr = (rIn + rOut) / 2;
                const br = Math.max(2.5, Math.min(7, (rOut - rIn) * 0.28));
                return (
                  <circle
                    key={i}
                    cx={Math.cos(a) * rr}
                    cy={Math.sin(a) * rr}
                    r={br}
                    fill={rollerFill}
                    stroke={steelStroke}
                    strokeWidth="1.2"
                  />
                );
              }),
            )}
            <g transform="translate(268, 108)">
              {/* Horizontal axis line */}
              <line x1="-68" y1="0" x2="68" y2="0" stroke={centerLine} strokeWidth="0.9" strokeDasharray="5,4" />
              {/* Shaft washer (left — tight bore d) */}
              <rect x={-totalT / 2} y={-hHalf} width={plateW} height={hHalf - bHalf} rx="2" fill={raceFill} fillOpacity="0.28" stroke={raceStroke} strokeWidth="1.8" />
              <rect x={-totalT / 2} y={bHalf} width={plateW} height={hHalf - bHalf} rx="2" fill={raceFill} fillOpacity="0.28" stroke={raceStroke} strokeWidth="1.8" />
              {/* Housing washer (right — outer seat D) */}
              <rect x={totalT / 2 - plateW} y={-hHalf} width={plateW} height={hHalf - bHalf - 3} rx="2" fill={steelFill} fillOpacity="0.7" stroke={steelStroke} strokeWidth="1.8" />
              <rect x={totalT / 2 - plateW} y={bHalf + 3} width={plateW} height={hHalf - bHalf - 3} rx="2" fill={steelFill} fillOpacity="0.7" stroke={steelStroke} strokeWidth="1.8" />
              {/* Cage bar */}
              <line x1="0" y1={-midY - ballR - 4} x2="0" y2={-midY + ballR + 4} stroke={brassFill} strokeWidth="2" />
              <line x1="0" y1={midY - ballR - 4} x2="0" y2={midY + ballR + 4} stroke={brassFill} strokeWidth="2" />
              {/* Balls */}
              <circle cx="0" cy={-midY} r={ballR} fill={rollerFill} stroke={steelStroke} strokeWidth="1.8" />
              <circle cx="0" cy={midY} r={ballR} fill={rollerFill} stroke={steelStroke} strokeWidth="1.8" />
              {/* Axial load arrows (Fa) */}
              <line x1={-totalT / 2 - 22} y1={-midY} x2={-totalT / 2 - 5} y2={-midY} stroke="#DC2626" strokeWidth="1.8" />
              <polygon points={`${-totalT / 2 - 3},${-midY} ${-totalT / 2 - 10},${-midY - 3.5} ${-totalT / 2 - 10},${-midY + 3.5}`} fill="#DC2626" />
              <text x={-totalT / 2 - 16} y={-midY - 7} textAnchor="middle" className="fill-red-600 dark:fill-red-400 font-mono text-[9px] font-bold">
                Fa
              </text>
              {/* Dimension T */}
              <line x1={-totalT / 2} y1={-hHalf - 11} x2={totalT / 2} y2={-hHalf - 11} stroke={dimLine} strokeWidth="1.2" />
              <line x1={-totalT / 2} y1={-hHalf} x2={-totalT / 2} y2={-hHalf - 15} stroke={dimLine} strokeWidth="0.8" />
              <line x1={totalT / 2} y1={-hHalf} x2={totalT / 2} y2={-hHalf - 15} stroke={dimLine} strokeWidth="0.8" />
              <text x="0" y={-hHalf - 15} textAnchor="middle" className="fill-blue-700 dark:fill-blue-300 font-mono text-[10px] font-semibold">
                T {widthMm} mm
              </text>
              <text x="0" y={hHalf + 15} textAnchor="middle" className="fill-slate-600 dark:fill-slate-400 font-sans text-[9.5px]">
                Washer Poros | Bola | Washer Rumah
              </text>
            </g>
          </>
        );
      }

      case 'thrust_needle': {
        // Radial needle rollers arranged like spokes in a thin flat cage (AXK)
        const count = 16;
        const innerR = Math.max(16, rIn + 3);
        const outerR = Math.max(innerR + 12, rOut - 3);
        const cageT = Math.max(8, Math.min(18, widthMm * 4));
        const hHalf = Math.max(46, Math.min(68, rOut));
        const bHalf = Math.max(16, Math.min(hHalf - 18, rIn));
        return (
          <>
            {renderRadialFrontView(
              106,
              108,
              Array.from({ length: count }).map((_, i) => {
                const a = (i / count) * Math.PI * 2;
                const x1 = Math.cos(a) * innerR;
                const y1 = Math.sin(a) * innerR;
                const x2 = Math.cos(a) * outerR;
                const y2 = Math.sin(a) * outerR;
                return (
                  <line
                    key={i}
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke={steelStroke}
                    strokeWidth="3.2"
                    strokeLinecap="round"
                  />
                );
              }),
            )}
            <g transform="translate(268, 108)">
              <line x1="-60" y1="0" x2="60" y2="0" stroke={centerLine} strokeWidth="0.9" strokeDasharray="5,4" />
              {/* Thin flat cage outer band */}
              <rect x={-cageT / 2} y={-hHalf} width={cageT} height={hHalf - bHalf} rx="1.5" fill={brassFill} fillOpacity="0.28" stroke={brassFill} strokeWidth="1.6" />
              <rect x={-cageT / 2} y={bHalf} width={cageT} height={hHalf - bHalf} rx="1.5" fill={brassFill} fillOpacity="0.28" stroke={brassFill} strokeWidth="1.6" />
              {/* Horizontal needle rollers */}
              <rect x={-cageT * 0.36} y={-hHalf + 4} width={cageT * 0.72} height={Math.max(10, hHalf - bHalf - 8)} rx="2" fill={rollerFill} stroke={steelStroke} strokeWidth="1.5" />
              <rect x={-cageT * 0.36} y={bHalf + 4} width={cageT * 0.72} height={Math.max(10, hHalf - bHalf - 8)} rx="2" fill={rollerFill} stroke={steelStroke} strokeWidth="1.5" />
              {/* Axial arrows */}
              <line x1={-cageT / 2 - 24} y1={-(hHalf + bHalf) / 2} x2={-cageT / 2 - 5} y2={-(hHalf + bHalf) / 2} stroke="#DC2626" strokeWidth="1.6" />
              <polygon points={`${-cageT / 2 - 3},${-(hHalf + bHalf) / 2} ${-cageT / 2 - 10},${-(hHalf + bHalf) / 2 - 3} ${-cageT / 2 - 10},${-(hHalf + bHalf) / 2 + 3}`} fill="#DC2626" />
              <text x="0" y={-hHalf - 15} textAnchor="middle" className="fill-blue-700 dark:fill-blue-300 font-mono text-[10px] font-semibold">
                T {widthMm} mm (Sangkar)
              </text>
              <text x="0" y={hHalf + 15} textAnchor="middle" className="fill-slate-600 dark:fill-slate-400 font-sans text-[9.5px]">
                Jarum Aksial (tanpa washer)
              </text>
            </g>
          </>
        );
      }

      case 'needle_radial': {
        // Thin drawn cup shell WITHOUT inner ring + long slim horizontal needles
        const shellH = Math.max(4, safeH * 0.28);
        const rollerH = Math.max(6, safeH - shellH);
        const count = 18;
        const rr = rIn + safeH * 0.4;
        const nr = Math.max(2, Math.min(4.2, rollerH * 0.35));
        return (
          <>
            {renderRadialFrontView(
              106,
              108,
              Array.from({ length: count }).map((_, i) => {
                const a = (i / count) * Math.PI * 2;
                return (
                  <circle
                    key={i}
                    cx={Math.cos(a) * rr}
                    cy={Math.sin(a) * rr}
                    r={nr}
                    fill={rollerFill}
                    stroke={steelStroke}
                    strokeWidth="1.1"
                  />
                );
              }),
            )}
            <g transform="translate(268, 108)">
              <line x1="-58" y1="0" x2="58" y2="0" stroke={centerLine} strokeWidth="0.9" strokeDasharray="5,4" />
              {/* Thin drawn-cup outer shell (wraps inward at ends) */}
              <rect x={-safeW / 2} y={-rOut} width={safeW} height={shellH} rx="1" fill={raceFill} fillOpacity="0.32" stroke={raceStroke} strokeWidth="1.8" />
              <rect x={-safeW / 2} y={rOut - shellH} width={safeW} height={shellH} rx="1" fill={raceFill} fillOpacity="0.32" stroke={raceStroke} strokeWidth="1.8" />
              {/* Slim needles (no inner ring!) */}
              <rect x={-safeW * 0.4} y={-rIn - rollerH + 1} width={safeW * 0.8} height={rollerH - 1} rx="2" fill={rollerFill} stroke={steelStroke} strokeWidth="1.5" />
              <rect x={-safeW * 0.4} y={rIn} width={safeW * 0.8} height={rollerH - 1} rx="2" fill={rollerFill} stroke={steelStroke} strokeWidth="1.5" />
              <text x="0" y={-rOut - 14} textAnchor="middle" className="fill-slate-600 dark:fill-slate-400 font-sans text-[9.5px]">
                Shell Tipis (Tanpa Inner Ring)
              </text>
              <text x="0" y={Math.min(95, rOut + 18)} textAnchor="middle" className="fill-blue-700 dark:fill-blue-300 font-mono text-[10px] font-semibold">
                C {widthMm} mm
              </text>
            </g>
          </>
        );
      }

      case 'tapered_roller': {
        // Conical cup + cone with tilted tapered rollers
        const w = Math.max(30, safeW);
        const h = Math.max(18, safeH);
        const topCone = `M ${-w / 2} ${-rOut} L ${w / 2} ${-rOut} L ${w / 2} ${-rOut + h * 0.22} L ${-w / 2} ${-rOut + h * 0.42} Z`;
        const topInner = `M ${-w / 2} ${-rIn} L ${w / 2} ${-rIn} L ${w / 2} ${-rIn - h * 0.42} L ${-w / 2} ${-rIn - h * 0.22} Z`;
        const botCone = `M ${-w / 2} ${rOut} L ${w / 2} ${rOut} L ${w / 2} ${rOut - h * 0.22} L ${-w / 2} ${rOut - h * 0.42} Z`;
        const botInner = `M ${-w / 2} ${rIn} L ${w / 2} ${rIn} L ${w / 2} ${rIn + h * 0.42} L ${-w / 2} ${rIn + h * 0.22} Z`;

        const trTop = `M ${-w * 0.34} ${-rIn - h * 0.24} L ${w * 0.34} ${-rIn - h * 0.45} L ${w * 0.34} ${-rOut + h * 0.24} L ${-w * 0.34} ${-rOut + h * 0.42} Z`;
        const trBot = `M ${-w * 0.34} ${rIn + h * 0.24} L ${w * 0.34} ${rIn + h * 0.45} L ${w * 0.34} ${rOut - h * 0.24} L ${-w * 0.34} ${rOut - h * 0.42} Z`;

        return (
          <>
            {renderRadialFrontView(
              106,
              108,
              Array.from({ length: 12 }).map((_, i) => {
                const a = (i / 12) * Math.PI * 2;
                const rr = (rIn + rOut) / 2;
                return (
                  <rect
                    key={i}
                    x={-3.2}
                    y={-Math.max(4, (rOut - rIn) * 0.32)}
                    width="6.4"
                    height={Math.max(8, (rOut - rIn) * 0.64)}
                    rx="1.5"
                    transform={`translate(${Math.cos(a) * rr}, ${Math.sin(a) * rr}) rotate(${(a * 180) / Math.PI + 90})`}
                    fill={rollerFill}
                    stroke={steelStroke}
                    strokeWidth="1.1"
                  />
                );
              }),
            )}
            <g transform="translate(268, 108)">
              <line x1="-58" y1="0" x2="58" y2="0" stroke={centerLine} strokeWidth="0.9" strokeDasharray="5,4" />
              <path d={topCone} fill={raceFill} fillOpacity="0.28" stroke={raceStroke} strokeWidth="1.7" />
              <path d={topInner} fill={steelFill} fillOpacity="0.65" stroke={steelStroke} strokeWidth="1.7" />
              <path d={botCone} fill={raceFill} fillOpacity="0.28" stroke={raceStroke} strokeWidth="1.7" />
              <path d={botInner} fill={steelFill} fillOpacity="0.65" stroke={steelStroke} strokeWidth="1.7" />
              <path d={trTop} fill={rollerFill} stroke={steelStroke} strokeWidth="1.8" />
              <path d={trBot} fill={rollerFill} stroke={steelStroke} strokeWidth="1.8" />
              {/* Taper angle line */}
              <line x1={-w * 0.55} y1={-rMid - 5} x2={w * 0.55} y2={-rMid + 11} stroke="#DC2626" strokeWidth="1" strokeDasharray="3,2" />
              <text x="0" y={-rOut - 14} textAnchor="middle" className="fill-slate-600 dark:fill-slate-400 font-sans text-[9.5px]">
                Rol Tirus (Cup & Cone)
              </text>
              <text x="0" y={Math.min(95, rOut + 18)} textAnchor="middle" className="fill-blue-700 dark:fill-blue-300 font-mono text-[10px] font-semibold">
                T {widthMm} mm
              </text>
            </g>
          </>
        );
      }

      case 'cylindrical_roller': {
        const w = Math.max(28, safeW);
        const h = Math.max(18, safeH);
        const raceT = h * 0.25;
        return (
          <>
            {renderRadialFrontView(
              106,
              108,
              Array.from({ length: 12 }).map((_, i) => {
                const a = (i / 12) * Math.PI * 2;
                const rr = (rIn + rOut) / 2;
                return (
                  <circle
                    key={i}
                    cx={Math.cos(a) * rr}
                    cy={Math.sin(a) * rr}
                    r={Math.max(3, Math.min(6, h * 0.26))}
                    fill={rollerFill}
                    stroke={steelStroke}
                    strokeWidth="1.2"
                  />
                );
              }),
            )}
            <g transform="translate(268, 108)">
              <line x1="-58" y1="0" x2="58" y2="0" stroke={centerLine} strokeWidth="0.9" strokeDasharray="5,4" />
              {/* Ribbed outer ring (NU style) */}
              <rect x={-w / 2} y={-rOut} width={w} height={raceT} fill={raceFill} fillOpacity="0.28" stroke={raceStroke} strokeWidth="1.7" />
              <rect x={-w / 2} y={-rOut} width={w * 0.16} height={raceT * 1.65} fill={raceFill} fillOpacity="0.34" stroke={raceStroke} strokeWidth="1.4" />
              <rect x={w / 2 - w * 0.16} y={-rOut} width={w * 0.16} height={raceT * 1.65} fill={raceFill} fillOpacity="0.34" stroke={raceStroke} strokeWidth="1.4" />
              <rect x={-w / 2} y={rOut - raceT} width={w} height={raceT} fill={raceFill} fillOpacity="0.28" stroke={raceStroke} strokeWidth="1.7" />
              <rect x={-w / 2} y={rOut - raceT * 1.65} width={w * 0.16} height={raceT * 1.65} fill={raceFill} fillOpacity="0.34" stroke={raceStroke} strokeWidth="1.4" />
              <rect x={w / 2 - w * 0.16} y={rOut - raceT * 1.65} width={w * 0.16} height={raceT * 1.65} fill={raceFill} fillOpacity="0.34" stroke={raceStroke} strokeWidth="1.4" />
              {/* Flat inner ring */}
              <rect x={-w / 2} y={-rIn - raceT} width={w} height={raceT} fill={steelFill} fillOpacity="0.65" stroke={steelStroke} strokeWidth="1.7" />
              <rect x={-w / 2} y={rIn} width={w} height={raceT} fill={steelFill} fillOpacity="0.65" stroke={steelStroke} strokeWidth="1.7" />
              {/* Cylindrical roller rectangles */}
              <rect x={-w * 0.3} y={-rOut + raceT + 1} width={w * 0.6} height={Math.max(6, h - 2 * raceT - 2)} rx="1.5" fill={rollerFill} stroke={steelStroke} strokeWidth="1.8" />
              <rect x={-w * 0.3} y={rIn + raceT + 1} width={w * 0.6} height={Math.max(6, h - 2 * raceT - 2)} rx="1.5" fill={rollerFill} stroke={steelStroke} strokeWidth="1.8" />
              <text x="0" y={-rOut - 14} textAnchor="middle" className="fill-slate-600 dark:fill-slate-400 font-sans text-[9.5px]">
                Rol Silinder (Tipe NU)
              </text>
              <text x="0" y={Math.min(95, rOut + 18)} textAnchor="middle" className="fill-blue-700 dark:fill-blue-300 font-mono text-[10px] font-semibold">
                B {widthMm} mm
              </text>
            </g>
          </>
        );
      }

      case 'spherical_roller': {
        const w = Math.max(34, safeW);
        const h = Math.max(20, safeH);
        const rxBarrel = Math.max(5.5, w * 0.16);
        const ryBarrel = Math.max(7, h * 0.32);
        return (
          <>
            {renderRadialFrontView(
              106,
              108,
              Array.from({ length: 12 }).map((_, i) => {
                const a = (i / 12) * Math.PI * 2;
                const rr = (rIn + rOut) / 2;
                return (
                  <ellipse
                    key={i}
                    cx={Math.cos(a) * rr}
                    cy={Math.sin(a) * rr}
                    rx={Math.max(3, h * 0.17)}
                    ry={Math.max(4.5, h * 0.25)}
                    transform={`rotate(${(a * 180) / Math.PI}, ${Math.cos(a) * rr}, ${Math.sin(a) * rr})`}
                    fill={rollerFill}
                    stroke={steelStroke}
                    strokeWidth="1.1"
                  />
                );
              }),
            )}
            <g transform="translate(268, 108)">
              <line x1="-58" y1="0" x2="58" y2="0" stroke={centerLine} strokeWidth="0.9" strokeDasharray="5,4" />
              {/* Spherical curved outer raceway */}
              <path
                d={`M ${-w / 2} ${-rOut} L ${w / 2} ${-rOut} L ${w / 2} ${-rOut + h * 0.28} Q 0 ${-rOut + h * 0.08} ${-w / 2} ${-rOut + h * 0.28} Z`}
                fill={raceFill}
                fillOpacity="0.28"
                stroke={raceStroke}
                strokeWidth="1.7"
              />
              <path
                d={`M ${-w / 2} ${rOut} L ${w / 2} ${rOut} L ${w / 2} ${rOut - h * 0.28} Q 0 ${rOut - h * 0.08} ${-w / 2} ${rOut - h * 0.28} Z`}
                fill={raceFill}
                fillOpacity="0.28"
                stroke={raceStroke}
                strokeWidth="1.7"
              />
              {/* Inner ring */}
              <rect x={-w / 2} y={-rIn - h * 0.26} width={w} height={h * 0.26} fill={steelFill} fillOpacity="0.65" stroke={steelStroke} strokeWidth="1.6" />
              <rect x={-w / 2} y={rIn} width={w} height={h * 0.26} fill={steelFill} fillOpacity="0.65" stroke={steelStroke} strokeWidth="1.6" />
              {/* Double-row tilted barrel rollers */}
              <ellipse cx={-w * 0.22} cy={-rMid} rx={rxBarrel} ry={ryBarrel} transform={`rotate(14, ${-w * 0.22}, ${-rMid})`} fill={rollerFill} stroke={steelStroke} strokeWidth="1.6" />
              <ellipse cx={w * 0.22} cy={-rMid} rx={rxBarrel} ry={ryBarrel} transform={`rotate(-14, ${w * 0.22}, ${-rMid})`} fill={rollerFill} stroke={steelStroke} strokeWidth="1.6" />
              <ellipse cx={-w * 0.22} cy={rMid} rx={rxBarrel} ry={ryBarrel} transform={`rotate(-14, ${-w * 0.22}, ${rMid})`} fill={rollerFill} stroke={steelStroke} strokeWidth="1.6" />
              <ellipse cx={w * 0.22} cy={rMid} rx={rxBarrel} ry={ryBarrel} transform={`rotate(14, ${w * 0.22}, ${rMid})`} fill={rollerFill} stroke={steelStroke} strokeWidth="1.6" />
              <text x="0" y={-rOut - 14} textAnchor="middle" className="fill-slate-600 dark:fill-slate-400 font-sans text-[9.5px]">
                Rol Barel 2 Baris (Sferis)
              </text>
              <text x="0" y={Math.min(95, rOut + 18)} textAnchor="middle" className="fill-blue-700 dark:fill-blue-300 font-mono text-[10px] font-semibold">
                B {widthMm} mm
              </text>
            </g>
          </>
        );
      }

      case 'self_aligning_ball': {
        const w = Math.max(32, safeW);
        const h = Math.max(20, safeH);
        const br = Math.max(4, Math.min(7.5, h * 0.26));
        return (
          <>
            {renderRadialFrontView(
              106,
              108,
              Array.from({ length: 12 }).map((_, i) => {
                const a = (i / 12) * Math.PI * 2;
                const rr = (rIn + rOut) / 2;
                return <circle key={i} cx={Math.cos(a) * rr} cy={Math.sin(a) * rr} r={Math.max(2.6, br * 0.8)} fill={rollerFill} stroke={steelStroke} strokeWidth="1.1" />;
              }),
            )}
            <g transform="translate(268, 108)">
              <line x1="-58" y1="0" x2="58" y2="0" stroke={centerLine} strokeWidth="0.9" strokeDasharray="5,4" />
              {/* Spherical outer race */}
              <path
                d={`M ${-w / 2} ${-rOut} L ${w / 2} ${-rOut} L ${w / 2} ${-rOut + h * 0.34} Q 0 ${-rOut + h * 0.08} ${-w / 2} ${-rOut + h * 0.34} Z`}
                fill={raceFill}
                fillOpacity="0.28"
                stroke={raceStroke}
                strokeWidth="1.7"
              />
              <path
                d={`M ${-w / 2} ${rOut} L ${w / 2} ${rOut} L ${w / 2} ${rOut - h * 0.34} Q 0 ${rOut - h * 0.08} ${-w / 2} ${rOut - h * 0.34} Z`}
                fill={raceFill}
                fillOpacity="0.28"
                stroke={raceStroke}
                strokeWidth="1.7"
              />
              {/* Inner ring */}
              <rect x={-w / 2} y={-rIn - h * 0.26} width={w} height={h * 0.26} fill={steelFill} fillOpacity="0.65" stroke={steelStroke} strokeWidth="1.6" />
              <rect x={-w / 2} y={rIn} width={w} height={h * 0.26} fill={steelFill} fillOpacity="0.65" stroke={steelStroke} strokeWidth="1.6" />
              {/* Double-row balls */}
              <circle cx={-w * 0.22} cy={-rMid} r={br} fill={rollerFill} stroke={steelStroke} strokeWidth="1.6" />
              <circle cx={w * 0.22} cy={-rMid} r={br} fill={rollerFill} stroke={steelStroke} strokeWidth="1.6" />
              <circle cx={-w * 0.22} cy={rMid} r={br} fill={rollerFill} stroke={steelStroke} strokeWidth="1.6" />
              <circle cx={w * 0.22} cy={rMid} r={br} fill={rollerFill} stroke={steelStroke} strokeWidth="1.6" />
              <text x="0" y={-rOut - 14} textAnchor="middle" className="fill-slate-600 dark:fill-slate-400 font-sans text-[9.5px]">
                Bola 2 Baris (Self-Aligning)
              </text>
              <text x="0" y={Math.min(95, rOut + 18)} textAnchor="middle" className="fill-blue-700 dark:fill-blue-300 font-mono text-[10px] font-semibold">
                B {widthMm} mm
              </text>
            </g>
          </>
        );
      }

      case 'angular_contact': {
        const w = Math.max(28, safeW);
        const h = Math.max(18, safeH);
        const br = Math.max(5.5, Math.min(10, Math.min(w, h) * 0.36));
        return (
          <>
            {renderRadialFrontView(
              106,
              108,
              Array.from({ length: 11 }).map((_, i) => {
                const a = (i / 11) * Math.PI * 2;
                const rr = (rIn + rOut) / 2;
                return <circle key={i} cx={Math.cos(a) * rr} cy={Math.sin(a) * rr} r={Math.max(2.6, br * 0.72)} fill={rollerFill} stroke={steelStroke} strokeWidth="1.2" />;
              }),
            )}
            <g transform="translate(268, 108)">
              <line x1="-58" y1="0" x2="58" y2="0" stroke={centerLine} strokeWidth="0.9" strokeDasharray="5,4" />
              {/* Asymmetric offset outer race shoulder */}
              <path
                d={`M ${-w / 2} ${-rOut} L ${w / 2} ${-rOut} L ${w / 2} ${-rOut + h * 0.38} L ${w * 0.12} ${-rOut + h * 0.38} L ${-w / 2} ${-rOut + h * 0.22} Z`}
                fill={raceFill}
                fillOpacity="0.28"
                stroke={raceStroke}
                strokeWidth="1.7"
              />
              <path
                d={`M ${-w / 2} ${rOut} L ${w / 2} ${rOut} L ${w / 2} ${rOut - h * 0.38} L ${w * 0.12} ${rOut - h * 0.38} L ${-w / 2} ${rOut - h * 0.22} Z`}
                fill={raceFill}
                fillOpacity="0.28"
                stroke={raceStroke}
                strokeWidth="1.7"
              />
              {/* Asymmetric inner race shoulder (opposite side high) */}
              <path
                d={`M ${-w / 2} ${-rIn} L ${w / 2} ${-rIn} L ${w / 2} ${-rIn - h * 0.22} L ${-w * 0.12} ${-rIn - h * 0.38} L ${-w / 2} ${-rIn - h * 0.38} Z`}
                fill={steelFill}
                fillOpacity="0.65"
                stroke={steelStroke}
                strokeWidth="1.7"
              />
              <path
                d={`M ${-w / 2} ${rIn} L ${w / 2} ${rIn} L ${w / 2} ${rIn + h * 0.22} L ${-w * 0.12} ${rIn + h * 0.38} L ${-w / 2} ${rIn + h * 0.38} Z`}
                fill={steelFill}
                fillOpacity="0.65"
                stroke={steelStroke}
                strokeWidth="1.7"
              />
              {/* Contact angle line (dashed diagonal alpha) */}
              <line x1={-w * 0.45} y1={-rIn - h * 0.12} x2={w * 0.45} y2={-rOut + h * 0.12} stroke="#DC2626" strokeWidth="1.2" strokeDasharray="3,2" />
              <circle cx="0" cy={-rMid} r={br} fill={rollerFill} stroke={steelStroke} strokeWidth="1.7" />
              <circle cx="0" cy={rMid} r={br} fill={rollerFill} stroke={steelStroke} strokeWidth="1.7" />
              <text x="0" y={-rOut - 14} textAnchor="middle" className="fill-slate-600 dark:fill-slate-400 font-sans text-[9.5px]">
                Sudut Kontak α (7200/7300)
              </text>
              <text x="0" y={Math.min(95, rOut + 18)} textAnchor="middle" className="fill-blue-700 dark:fill-blue-300 font-mono text-[10px] font-semibold">
                B {widthMm} mm
              </text>
            </g>
          </>
        );
      }

      case 'mounted_ucp': {
        // Cast-iron Pillow Block pedestal base with 2 bolt holes + insert bearing
        return (
          <>
            <g transform="translate(114, 114)">
              {/* Pedestal base */}
              <path
                d="M -76 42 L -76 24 L -48 24 A 48 48 0 0 1 48 24 L 76 24 L 76 42 Z"
                fill={housingFill}
                fillOpacity="0.55"
                stroke={housingStroke}
                strokeWidth="2"
              />
              {/* Slotted bolt holes on feet */}
              <rect x="-66" y="24" width="12" height="18" fill={bgHole} stroke={housingStroke} strokeWidth="1.2" />
              <rect x="54" y="24" width="12" height="18" fill={bgHole} stroke={housingStroke} strokeWidth="1.2" />
              {/* Grease nipple */}
              <rect x="-4" y="-56" width="8" height="8" rx="1" fill={brassFill} stroke={housingStroke} strokeWidth="1" />
              {/* Insert bearing outer & inner */}
              <circle r="34" fill={raceFill} fillOpacity="0.22" stroke={raceStroke} strokeWidth="2" />
              <circle r="19" fill={bgHole} stroke={housingStroke} strokeWidth="2" />
              {/* Set screw dots */}
              <line x1="-10" y1="-27" x2="-10" y2="-19" stroke="#DC2626" strokeWidth="2.5" />
              <line x1="10" y1="-27" x2="10" y2="-19" stroke="#DC2626" strokeWidth="2.5" />
              <line x1="-82" y1="0" x2="82" y2="0" stroke={centerLine} strokeWidth="0.8" strokeDasharray="5,4" />
              <line x1="0" y1="-60" x2="0" y2="50" stroke={centerLine} strokeWidth="0.8" strokeDasharray="5,4" />
              <text x="0" y="60" textAnchor="middle" className="fill-slate-800 dark:fill-slate-200 font-mono text-[10px] font-semibold">
                Shaft d {idMm} mm · D {odMm} mm
              </text>
              <text x="0" y="-66" textAnchor="middle" className="fill-slate-600 dark:fill-slate-400 font-sans text-[9.5px]">
                Rumah Kaki Duduk (UCP)
              </text>
            </g>
            {/* Side view: wide inner ring + pedestal width */}
            <g transform="translate(274, 114)">
              <line x1="-54" y1="0" x2="54" y2="0" stroke={centerLine} strokeWidth="0.9" strokeDasharray="5,4" />
              <rect x="-18" y="-44" width="36" height="86" rx="4" fill={housingFill} fillOpacity="0.5" stroke={housingStroke} strokeWidth="1.8" />
              {/* Extended inner ring */}
              <rect x="-28" y="-22" width="56" height="44" rx="2" fill={steelFill} fillOpacity="0.8" stroke={steelStroke} strokeWidth="1.8" />
              <rect x="-28" y="-13" width="56" height="26" fill={bgHole} stroke={housingStroke} strokeWidth="1.4" />
              {/* Set screw */}
              <line x1="18" y1="-22" x2="18" y2="-12" stroke="#DC2626" strokeWidth="2.5" />
              <text x="0" y="-54" textAnchor="middle" className="fill-blue-700 dark:fill-blue-300 font-mono text-[10px] font-semibold">
                B {widthMm} mm
              </text>
              <text x="0" y="60" textAnchor="middle" className="fill-slate-600 dark:fill-slate-400 font-sans text-[9.5px]">
                Tampak Samping (Ring Lebar)
              </text>
            </g>
          </>
        );
      }

      case 'mounted_ucf': {
        // Square 4-bolt flange housing
        return (
          <>
            <g transform="translate(114, 108)">
              <rect x="-52" y="-52" width="104" height="104" rx="14" fill={housingFill} fillOpacity="0.55" stroke={housingStroke} strokeWidth="2" />
              {[-36, 36].map((bx) =>
                [-36, 36].map((by) => (
                  <circle key={`${bx}_${by}`} cx={bx} cy={by} r="7.5" fill={bgHole} stroke={housingStroke} strokeWidth="1.6" />
                )),
              )}
              <circle r="33" fill={raceFill} fillOpacity="0.22" stroke={raceStroke} strokeWidth="2" />
              <circle r="18" fill={bgHole} stroke={housingStroke} strokeWidth="2" />
              <line x1="-60" y1="0" x2="60" y2="0" stroke={centerLine} strokeWidth="0.8" strokeDasharray="5,4" />
              <line x1="0" y1="-60" x2="0" y2="60" stroke={centerLine} strokeWidth="0.8" strokeDasharray="5,4" />
              <text x="0" y="-64" textAnchor="middle" className="fill-slate-600 dark:fill-slate-400 font-sans text-[9.5px]">
                Flange Persegi 4 Baut (UCF)
              </text>
              <text x="0" y="70" textAnchor="middle" className="fill-slate-800 dark:fill-slate-200 font-mono text-[10px] font-semibold">
                d {idMm} mm · D {odMm} mm
              </text>
            </g>
            <g transform="translate(274, 108)">
              <line x1="-54" y1="0" x2="54" y2="0" stroke={centerLine} strokeWidth="0.9" strokeDasharray="5,4" />
              <rect x="-20" y="-50" width="16" height="100" rx="3" fill={housingFill} fillOpacity="0.55" stroke={housingStroke} strokeWidth="1.8" />
              <rect x="-20" y="-32" width="32" height="64" rx="4" fill={housingFill} fillOpacity="0.45" stroke={housingStroke} strokeWidth="1.6" />
              <rect x="-12" y="-20" width="44" height="40" rx="2" fill={steelFill} fillOpacity="0.8" stroke={steelStroke} strokeWidth="1.8" />
              <rect x="-12" y="-12" width="44" height="24" fill={bgHole} stroke={housingStroke} strokeWidth="1.4" />
              <text x="0" y="-60" textAnchor="middle" className="fill-blue-700 dark:fill-blue-300 font-mono text-[10px] font-semibold">
                B {widthMm} mm
              </text>
              <text x="0" y="70" textAnchor="middle" className="fill-slate-600 dark:fill-slate-400 font-sans text-[9.5px]">
                Tampak Samping Flange
              </text>
            </g>
          </>
        );
      }

      case 'mounted_ucfl': {
        // Oval / diamond 2-bolt flange housing
        return (
          <>
            <g transform="translate(114, 108)">
              <path
                d="M 0 -64 C 24 -64 38 -36 38 0 C 38 36 24 64 0 64 C -24 64 -38 36 -38 0 C -38 -36 -24 -64 0 -64 Z"
                fill={housingFill}
                fillOpacity="0.55"
                stroke={housingStroke}
                strokeWidth="2"
              />
              <circle cx="0" cy="-46" r="7.5" fill={bgHole} stroke={housingStroke} strokeWidth="1.6" />
              <circle cx="0" cy="46" r="7.5" fill={bgHole} stroke={housingStroke} strokeWidth="1.6" />
              <circle r="31" fill={raceFill} fillOpacity="0.22" stroke={raceStroke} strokeWidth="2" />
              <circle r="17" fill={bgHole} stroke={housingStroke} strokeWidth="2" />
              <line x1="-54" y1="0" x2="54" y2="0" stroke={centerLine} strokeWidth="0.8" strokeDasharray="5,4" />
              <line x1="0" y1="-70" x2="0" y2="70" stroke={centerLine} strokeWidth="0.8" strokeDasharray="5,4" />
              <text x="0" y="-76" textAnchor="middle" className="fill-slate-600 dark:fill-slate-400 font-sans text-[9.5px]">
                Flange Oval 2 Baut (UCFL)
              </text>
              <text x="0" y="80" textAnchor="middle" className="fill-slate-800 dark:fill-slate-200 font-mono text-[10px] font-semibold">
                d {idMm} mm · D {odMm} mm
              </text>
            </g>
            <g transform="translate(274, 108)">
              <line x1="-54" y1="0" x2="54" y2="0" stroke={centerLine} strokeWidth="0.9" strokeDasharray="5,4" />
              <rect x="-20" y="-56" width="16" height="112" rx="3" fill={housingFill} fillOpacity="0.55" stroke={housingStroke} strokeWidth="1.8" />
              <rect x="-20" y="-30" width="32" height="60" rx="4" fill={housingFill} fillOpacity="0.45" stroke={housingStroke} strokeWidth="1.6" />
              <rect x="-12" y="-19" width="44" height="38" rx="2" fill={steelFill} fillOpacity="0.8" stroke={steelStroke} strokeWidth="1.8" />
              <rect x="-12" y="-11" width="44" height="22" fill={bgHole} stroke={housingStroke} strokeWidth="1.4" />
              <text x="0" y="-66" textAnchor="middle" className="fill-blue-700 dark:fill-blue-300 font-mono text-[10px] font-semibold">
                B {widthMm} mm
              </text>
              <text x="0" y="80" textAnchor="middle" className="fill-slate-600 dark:fill-slate-400 font-sans text-[9.5px]">
                Tampak Samping 2-Bolt
              </text>
            </g>
          </>
        );
      }

      case 'insert_uc': {
        // Spherical outer ring + extended inner ring with set-screw collar
        const ow = Math.max(24, safeW * 0.6);
        const iw = Math.max(40, safeW);
        const h = Math.max(18, safeH);
        return (
          <>
            {renderRadialFrontView(
              106,
              108,
              <>
                <line x1={-rIn * 0.4} y1={-rIn - h * 0.35} x2={-rIn * 0.4} y2={-rIn} stroke="#DC2626" strokeWidth="2.5" />
                <line x1={rIn * 0.4} y1={-rIn - h * 0.35} x2={rIn * 0.4} y2={-rIn} stroke="#DC2626" strokeWidth="2.5" />
              </>,
            )}
            <g transform="translate(268, 108)">
              <line x1="-60" y1="0" x2="60" y2="0" stroke={centerLine} strokeWidth="0.9" strokeDasharray="5,4" />
              {/* Crowned spherical outer ring */}
              <path
                d={`M ${-ow / 2} ${-rOut + 3} Q 0 ${-rOut - 4} ${ow / 2} ${-rOut + 3} L ${ow / 2} ${-rOut + h * 0.28} L ${-ow / 2} ${-rOut + h * 0.28} Z`}
                fill={raceFill}
                fillOpacity="0.3"
                stroke={raceStroke}
                strokeWidth="1.8"
              />
              <path
                d={`M ${-ow / 2} ${rOut - 3} Q 0 ${rOut + 4} ${ow / 2} ${rOut - 3} L ${ow / 2} ${rOut - h * 0.28} L ${-ow / 2} ${rOut - h * 0.28} Z`}
                fill={raceFill}
                fillOpacity="0.3"
                stroke={raceStroke}
                strokeWidth="1.8"
              />
              {/* Wide extended inner ring */}
              <rect x={-iw * 0.38} y={-rIn - h * 0.26} width={iw} height={h * 0.26} rx="1.5" fill={steelFill} fillOpacity="0.7" stroke={steelStroke} strokeWidth="1.7" />
              <rect x={-iw * 0.38} y={rIn} width={iw} height={h * 0.26} rx="1.5" fill={steelFill} fillOpacity="0.7" stroke={steelStroke} strokeWidth="1.7" />
              {/* Set screw on extended collar */}
              <line x1={iw * 0.42} y1={-rIn - h * 0.28} x2={iw * 0.42} y2={-rIn + 2} stroke="#DC2626" strokeWidth="2.8" />
              <circle cx="0" cy={-rMid} r={Math.max(4, Math.min(8, h * 0.28))} fill={rollerFill} stroke={steelStroke} strokeWidth="1.5" />
              <circle cx="0" cy={rMid} r={Math.max(4, Math.min(8, h * 0.28))} fill={rollerFill} stroke={steelStroke} strokeWidth="1.5" />
              <text x="0" y={-rOut - 14} textAnchor="middle" className="fill-slate-600 dark:fill-slate-400 font-sans text-[9.5px]">
                Outer Sferis + Set-Screw
              </text>
              <text x="0" y={Math.min(95, rOut + 18)} textAnchor="middle" className="fill-blue-700 dark:fill-blue-300 font-mono text-[10px] font-semibold">
                B {widthMm} mm
              </text>
            </g>
          </>
        );
      }

      case 'cam_follower': {
        // Thick-walled roller outer ring on threaded mounting stud (CF / KR)
        return (
          <>
            <g transform="translate(106, 108)">
              <circle r="46" fill={raceFill} fillOpacity="0.22" stroke={raceStroke} strokeWidth="2.4" />
              <circle r="31" fill={steelFill} fillOpacity="0.45" stroke={steelStroke} strokeWidth="1.4" />
              {/* Needle dots */}
              {Array.from({ length: 14 }).map((_, i) => {
                const a = (i / 14) * Math.PI * 2;
                return <circle key={i} cx={Math.cos(a) * 26} cy={Math.sin(a) * 26} r="2.6" fill={rollerFill} stroke={steelStroke} strokeWidth="1" />;
              })}
              <circle r="16" fill={steelFill} stroke={housingStroke} strokeWidth="1.6" />
              {/* Hex/slot socket on stud end */}
              <polygon points="-8,0 -4,-7 4,-7 8,0 4,7 -4,7" fill={bgHole} stroke={housingStroke} strokeWidth="1.2" />
              <line x1="-54" y1="0" x2="54" y2="0" stroke={centerLine} strokeWidth="0.8" strokeDasharray="5,4" />
              <text x="0" y="-56" textAnchor="middle" className="fill-blue-700 dark:fill-blue-300 font-mono text-[10px] font-semibold">
                Roller OD {odMm} mm
              </text>
              <text x="0" y="64" textAnchor="middle" className="fill-slate-800 dark:fill-slate-200 font-mono text-[10px] font-semibold">
                Stud d1 {idMm} mm
              </text>
            </g>
            <g transform="translate(274, 108)">
              <line x1="-70" y1="0" x2="70" y2="0" stroke={centerLine} strokeWidth="0.9" strokeDasharray="5,4" />
              {/* Thick roller head */}
              <rect x="-54" y="-42" width="38" height="84" rx="5" fill={raceFill} fillOpacity="0.28" stroke={raceStroke} strokeWidth="2" />
              {/* Stud shank */}
              <rect x="-16" y="-14" width="70" height="28" rx="1.5" fill={steelFill} fillOpacity="0.85" stroke={steelStroke} strokeWidth="1.8" />
              {/* Thread hatch lines */}
              {[10, 18, 26, 34, 42, 48].map((tx) => (
                <line key={tx} x1={tx} y1="-14" x2={tx - 2} y2="14" stroke={housingStroke} strokeWidth="1.1" />
              ))}
              {/* Width C callout */}
              <line x1="-54" y1="-52" x2="-16" y2="-52" stroke={dimLine} strokeWidth="1.2" />
              <text x="-35" y="-56" textAnchor="middle" className="fill-blue-700 dark:fill-blue-300 font-mono text-[10px] font-semibold">
                C {widthMm} mm
              </text>
              <text x="20" y="34" textAnchor="middle" className="fill-slate-600 dark:fill-slate-400 font-sans text-[9.5px]">
                Batang Stud Berulir
              </text>
            </g>
          </>
        );
      }

      case 'deep_groove':
      default: {
        const w = Math.max(24, safeW);
        const h = Math.max(16, safeH);
        const br = Math.max(4, Math.min(w, h) * 0.36);
        return (
          <>
            {renderRadialFrontView(
              106,
              108,
              Array.from({ length: 10 }).map((_, i) => {
                const a = (i / 10) * Math.PI * 2;
                const rr = (rIn + rOut) / 2;
                return (
                  <circle
                    key={i}
                    cx={Math.cos(a) * rr}
                    cy={Math.sin(a) * rr}
                    r={Math.max(2.6, Math.min(6.5, h * 0.28))}
                    fill={rollerFill}
                    stroke={steelStroke}
                    strokeWidth="1.2"
                  />
                );
              }),
            )}
            <g transform="translate(268, 108)">
              <line x1="-58" y1="0" x2="58" y2="0" stroke={centerLine} strokeWidth="0.9" strokeDasharray="5,4" />
              {/* Outer race */}
              <rect x={-w / 2} y={-rOut} width={w} height={h * 0.3} rx="2" fill={raceFill} fillOpacity="0.28" stroke={raceStroke} strokeWidth="1.8" />
              <rect x={-w / 2} y={rOut - h * 0.3} width={w} height={h * 0.3} rx="2" fill={raceFill} fillOpacity="0.28" stroke={raceStroke} strokeWidth="1.8" />
              {/* Inner race */}
              <rect x={-w / 2} y={-rIn - h * 0.3} width={w} height={h * 0.3} rx="2" fill={steelFill} fillOpacity="0.65" stroke={steelStroke} strokeWidth="1.8" />
              <rect x={-w / 2} y={rIn} width={w} height={h * 0.3} rx="2" fill={steelFill} fillOpacity="0.65" stroke={steelStroke} strokeWidth="1.8" />
              {/* Cage + Balls */}
              <circle cx="0" cy={-rMid} r={br} fill={rollerFill} stroke={steelStroke} strokeWidth="1.7" />
              <circle cx="0" cy={rMid} r={br} fill={rollerFill} stroke={steelStroke} strokeWidth="1.7" />
              <line x1={-w * 0.22} y1={-rMid} x2={w * 0.22} y2={-rMid} stroke={brassFill} strokeWidth="1.2" />
              <line x1={-w * 0.22} y1={rMid} x2={w * 0.22} y2={rMid} stroke={brassFill} strokeWidth="1.2" />
              <text x="0" y={-rOut - 14} textAnchor="middle" className="fill-slate-600 dark:fill-slate-400 font-sans text-[9.5px]">
                Penampang Bola Radial
              </text>
              <text x="0" y={Math.min(95, rOut + 18)} textAnchor="middle" className="fill-blue-700 dark:fill-blue-300 font-mono text-[10px] font-semibold">
                B {widthMm} mm
              </text>
            </g>
          </>
        );
      }
    }
  };

  return (
    <svg
      viewBox="0 0 360 220"
      className="h-56 w-full rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-950 sm:h-60"
      role="img"
      aria-label={`Diagram 2D ${meta.label} skala ${scaleLabel}`}
    >
      <defs>
        <pattern id="cadGridBrg" width="20" height="20" patternUnits="userSpaceOnUse">
          <path d="M 20 0 L 0 0 0 20" fill="none" stroke="currentColor" className="text-slate-200 dark:text-slate-800" strokeWidth="0.7" />
        </pattern>
      </defs>
      <rect width="360" height="220" fill="url(#cadGridBrg)" />
      {renderContent()}
      {/* Dynamic mm reference scale bar */}
      <g transform="translate(14, 206)">
        <line x1="0" y1="0" x2={barPx} y2="0" stroke="currentColor" className="text-slate-700 dark:text-slate-300" strokeWidth="2" />
        <line x1="0" y1="-4" x2="0" y2="4" stroke="currentColor" className="text-slate-700 dark:text-slate-300" strokeWidth="1.5" />
        <line x1={barPx} y1="-4" x2={barPx} y2="4" stroke="currentColor" className="text-slate-700 dark:text-slate-300" strokeWidth="1.5" />
        <text x={barPx + 6} y="3" className="fill-slate-700 dark:fill-slate-300 font-mono text-[10px] font-semibold">
          {barMm} mm
        </text>
      </g>
    </svg>
  );
};
