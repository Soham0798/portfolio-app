'use client';

import { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import styles from '@/app/dashboard/dashboard.module.css';

export interface AllocationSlice {
    name: string;
    value: number;
    color: string;
}

interface AllocationDonutProps {
    slices: AllocationSlice[];
    totalAssets: number;
    formatCurrency: (n: number) => string;
}

const CX = 80;
const CY = 80;
const R = 60;
const STROKE_WIDTH = 14;
const CIRCUMFERENCE = 2 * Math.PI * R;

export default function AllocationDonut({ slices, totalAssets, formatCurrency }: AllocationDonutProps) {
    const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
    const [settledKey, setSettledKey] = useState('');
    const [displayTotal, setDisplayTotal] = useState(0);

    const animKey = `${slices.map(s => `${s.name}:${Math.round(s.value)}`).join('|')}`;
    const isSeparated = settledKey === animKey;

    // Phase transition: converge into tight ring (0..800ms), then breathe apart into separated arcs
    useEffect(() => {
        const timer = setTimeout(() => setSettledKey(animKey), 800);
        return () => clearTimeout(timer);
    }, [animKey]);

    // Smooth count-up for center total
    useEffect(() => {
        let frame: number;
        const start = performance.now();
        const duration = 850;
        const tick = (now: number) => {
            if (totalAssets <= 0) {
                setDisplayTotal(0);
                return;
            }
            const t = Math.min(1, (now - start) / duration);
            const eased = 1 - Math.pow(1 - t, 3);
            setDisplayTotal(Math.round(totalAssets * eased));
            if (t < 1) frame = requestAnimationFrame(tick);
        };
        frame = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(frame);
    }, [totalAssets]);

    const computedSlices = useMemo(() => {
        return slices.reduce<Array<AllocationSlice & {
            index: number;
            fraction: number;
            startDeg: number;
            dirX: number;
            dirY: number;
            arcLen: number;
        }>>((acc, slice, index) => {
            const prevEndDeg = acc.length > 0
                ? acc[acc.length - 1].startDeg + acc[acc.length - 1].fraction * 360
                : 0;
            const fraction = totalAssets > 0 ? slice.value / totalAssets : 0;
            const deg = fraction * 360;
            const startDeg = prevEndDeg;
            const midDeg = startDeg + deg / 2;

            const midRad = ((midDeg - 90) * Math.PI) / 180;
            const dirX = Math.cos(midRad);
            const dirY = Math.sin(midRad);
            const arcLen = Math.max(0.5, fraction * CIRCUMFERENCE);

            acc.push({
                ...slice,
                index,
                fraction,
                startDeg,
                dirX,
                dirY,
                arcLen,
            });
            return acc;
        }, []);
    }, [slices, totalAssets]);

    const activeSlice = hoveredIndex !== null ? computedSlices[hoveredIndex] : null;
    const canSeparate = computedSlices.length > 1;

    return (
        <div className={styles.donutWrap}>
            <div className={styles.donut}>
                {slices.length === 0 || totalAssets <= 0 ? (
                    <svg viewBox="0 0 160 160" className={styles.donutSvg}>
                        <circle
                            cx={CX}
                            cy={CY}
                            r={R}
                            fill="none"
                            stroke="var(--bg-secondary)"
                            strokeWidth={STROKE_WIDTH}
                        />
                    </svg>
                ) : (
                    <motion.svg
                        key={animKey}
                        viewBox="0 0 160 160"
                        className={styles.donutSvg}
                        initial={{ rotate: -48, scale: 0.84, opacity: 0 }}
                        animate={{ rotate: 0, scale: 1, opacity: 1 }}
                        transition={{ duration: 0.82, ease: [0.22, 1, 0.36, 1] }}
                    >
                        {computedSlices.map((s) => {
                            const isHovered = hoveredIndex === s.index;
                            const isDimmed = hoveredIndex !== null && !isHovered;
                            const initialSpread = canSeparate ? 6 : 0;
                            const settledSpread = canSeparate ? (isHovered ? 7.5 : 3.2) : 0;
                            const currentSpread = isSeparated ? settledSpread : 0;
                            const hitArcLen = Math.max(s.arcLen, 12);
                            const hitStartDeg = s.startDeg - ((hitArcLen - s.arcLen) / CIRCUMFERENCE) * 180;

                            return (
                                <motion.g
                                    key={s.name}
                                    initial={{ x: s.dirX * initialSpread, y: s.dirY * initialSpread }}
                                    animate={{
                                        x: s.dirX * currentSpread,
                                        y: s.dirY * currentSpread,
                                    }}
                                    transition={{
                                        type: 'spring',
                                        stiffness: isSeparated ? 240 : 140,
                                        damping: isSeparated ? 20 : 18,
                                    }}
                                    style={{ cursor: 'pointer' }}
                                    onMouseEnter={() => setHoveredIndex(s.index)}
                                    onMouseLeave={() => setHoveredIndex(null)}
                                >
                                    {/* Wider invisible hit ring so hovering slices (especially small ones) is effortless */}
                                    <circle
                                        cx={CX}
                                        cy={CY}
                                        r={R}
                                        fill="none"
                                        stroke="transparent"
                                        strokeWidth={STROKE_WIDTH + 18}
                                        strokeDasharray={`${hitArcLen} ${CIRCUMFERENCE}`}
                                        transform={`rotate(${hitStartDeg - 90} ${CX} ${CY})`}
                                        pointerEvents="stroke"
                                    />
                                    <motion.circle
                                        cx={CX}
                                        cy={CY}
                                        r={R}
                                        fill="none"
                                        stroke={s.color}
                                        strokeWidth={isHovered ? STROKE_WIDTH + 2 : STROKE_WIDTH}
                                        strokeDasharray={`${s.arcLen} ${CIRCUMFERENCE}`}
                                        transform={`rotate(${s.startDeg - 90} ${CX} ${CY})`}
                                        initial={{ strokeDashoffset: s.arcLen, opacity: 0 }}
                                        animate={{
                                            strokeDashoffset: 0,
                                            opacity: isDimmed ? 0.38 : 1,
                                        }}
                                        transition={{
                                            strokeDashoffset: { duration: 0.78, ease: [0.22, 1, 0.36, 1] },
                                            opacity: { duration: 0.25 },
                                        }}
                                    />
                                </motion.g>
                            );
                        })}
                    </motion.svg>
                )}

                <div className={styles.donutCenter} style={{ pointerEvents: 'none' }}>
                    <AnimatePresence mode="wait">
                        {activeSlice ? (
                            <motion.div
                                key={activeSlice.name}
                                initial={{ opacity: 0, scale: 0.92 }}
                                animate={{ opacity: 1, scale: 1 }}
                                exit={{ opacity: 0, scale: 0.92 }}
                                transition={{ duration: 0.16 }}
                                style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}
                            >
                                <div className={styles.amt}>₹{formatCurrency(activeSlice.value)}</div>
                                <div className={styles.lbl}>{Math.round(activeSlice.fraction * 100)}% {activeSlice.name}</div>
                            </motion.div>
                        ) : (
                            <motion.div
                                key="total"
                                initial={{ opacity: 0, scale: 0.88 }}
                                animate={{ opacity: 1, scale: 1 }}
                                exit={{ opacity: 0, scale: 0.92 }}
                                transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
                                style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}
                            >
                                <div className={styles.amt}>₹{formatCurrency(displayTotal)}</div>
                                <div className={styles.lbl}>Assets</div>
                            </motion.div>
                        )}
                    </AnimatePresence>
                </div>
            </div>

            <div className={styles.legend}>
                {computedSlices.map((slice, index) => {
                    const isHovered = hoveredIndex === index;
                    const isDimmed = hoveredIndex !== null && !isHovered;
                    return (
                        <motion.div
                            className={styles.legendRow}
                            key={`${animKey}-${slice.name}`}
                            initial={{ opacity: 0, y: 8 }}
                            animate={{ opacity: isDimmed ? 0.45 : 1, y: 0 }}
                            transition={{
                                opacity: { duration: 0.25 },
                                y: { duration: 0.4, delay: Math.min(index * 0.06, 0.35), ease: [0.22, 1, 0.36, 1] },
                            }}
                            style={{ cursor: 'pointer' }}
                            onMouseEnter={() => setHoveredIndex(index)}
                            onMouseLeave={() => setHoveredIndex(null)}
                        >
                            <span className={styles.sw} style={{ background: slice.color }}></span>
                            <span className={styles.name}>{slice.name}</span>
                            <span className={styles.pct}>{Math.round(slice.fraction * 100)}%</span>
                            <span className={styles.val}>₹{formatCurrency(slice.value)}</span>
                        </motion.div>
                    );
                })}
            </div>
        </div>
    );
}
