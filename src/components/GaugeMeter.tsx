'use client';

import { useEffect, useRef, useState } from 'react';

// Geometry matching the 220x196 Portfolio health gauge
const CX = 110, CY = 96, R = 80;
const START = -135, END = 135; // 270° sweep, gap at bottom

function polar(cx: number, cy: number, r: number, deg: number) {
  const a = (deg - 90) * (Math.PI / 180);
  return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) };
}

function arc(cx: number, cy: number, r: number, a0: number, a1: number) {
  const s = polar(cx, cy, r, a0);
  const e = polar(cx, cy, r, a1);
  const lg = a1 - a0 > 180 ? 1 : 0;
  return `M ${s.x.toFixed(2)} ${s.y.toFixed(2)} A ${r} ${r} 0 ${lg} 1 ${e.x.toFixed(2)} ${e.y.toFixed(2)}`;
}

const TRACK = arc(CX, CY, R, START, END);

export default function GaugeMeter({ score }: { score: number }) {
  const [display, setDisplay] = useState(0);
  const pathRef = useRef<SVGPathElement>(null);

  // Count-up
  useEffect(() => {
    let frame: number;
    const t0 = performance.now();
    const dur = 900;
    const tick = (now: number) => {
      const t = Math.min(1, (now - t0) / dur);
      setDisplay(Math.round(score * (1 - Math.pow(1 - t, 3))));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [score]);

  // Arc draw — start hidden, then transition to filled
  useEffect(() => {
    const el = pathRef.current;
    if (!el) return;
    const total = el.getTotalLength();
    const filled = total * (Math.max(0, Math.min(100, score)) / 100);

    el.style.transition = 'none';
    el.style.strokeDasharray = String(total);
    el.style.strokeDashoffset = String(total);

    void el.getBoundingClientRect();
    requestAnimationFrame(() => {
      el.style.transition = 'stroke-dashoffset 1.1s cubic-bezier(0.3, 0.8, 0.3, 1)';
      el.style.strokeDashoffset = String(total - filled);
    });
  }, [score]);

  const rank = score >= 80 ? 'Excellent' : score >= 60 ? 'Steady' : 'Needs work';
  const rankColor = score >= 80 ? 'var(--color-gain, #1E8A7C)' : score >= 60 ? '#d97706' : 'var(--color-loss, #dc2626)';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
      <div style={{ position: 'relative', width: '220px', height: '196px' }}>
        <svg
          width="220"
          height="196"
          viewBox="0 0 220 196"
          role="img"
          aria-label={`Portfolio health score ${score} out of 100`}
          style={{ display: 'block' }}
        >
          <defs>
            <linearGradient id="gg" gradientUnits="userSpaceOnUse" x1="30" y1="160" x2="190" y2="40">
              <stop offset="0%" stopColor="#2F55D4" />
              <stop offset="50%" stopColor="#2A7FA8" />
              <stop offset="100%" stopColor="#1E8A7C" />
            </linearGradient>
          </defs>
          <path d={TRACK} fill="none" stroke="var(--track-bg, #E3E4E6)" strokeWidth="18" strokeLinecap="round" />
          <path ref={pathRef} d={TRACK} fill="none" stroke="url(#gg)" strokeWidth="18" strokeLinecap="round" />
        </svg>

        {/* Centered score */}
        <div style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: '52px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
        }}>
          <span style={{
            fontFamily: "'Playfair Display', 'DM Serif Display', Georgia, serif",
            fontWeight: 800,
            fontSize: '64px',
            lineHeight: '64px',
            letterSpacing: '-2px',
            color: 'var(--text-primary)',
          }}>{display}</span>
          <span style={{
            fontFamily: "'IBM Plex Mono', monospace",
            fontSize: '12px',
            color: 'var(--text-muted)',
            marginTop: '6px',
            letterSpacing: '1.5px',
            textTransform: 'uppercase',
          }}>out of 100</span>
        </div>

        {/* Scale labels */}
        <div style={{
          position: 'absolute',
          left: 0,
          bottom: 0,
          fontFamily: "'IBM Plex Mono', monospace",
          fontSize: '11px',
          letterSpacing: '0.8px',
          textTransform: 'uppercase',
          color: 'var(--text-muted)',
        }}>Needs work</div>
        <div style={{
          position: 'absolute',
          right: 0,
          bottom: 0,
          fontFamily: "'IBM Plex Mono', monospace",
          fontSize: '11px',
          letterSpacing: '0.8px',
          textTransform: 'uppercase',
          color: 'var(--text-muted)',
        }}>Excellent</div>
      </div>

      {/* Rank */}
      <div style={{
        marginTop: '12px',
        fontFamily: "'Playfair Display', 'DM Serif Display', Georgia, serif",
        fontWeight: 800,
        fontSize: '26px',
        color: rankColor,
      }}>{rank}</div>
    </div>
  );
}
