'use client';

import { useEffect, useState, useRef, useCallback } from 'react';
import GaugeMeter from '@/components/GaugeMeter';
import AllocationDonut from '@/components/AllocationDonut';
import { useProfile } from '@/components/ProfileContext';
import styles from './dashboard.module.css';
import Link from 'next/link';
import NumberInput from '@/components/NumberInput';
import { ResponsiveContainer, AreaChart, Area, XAxis, Tooltip } from 'recharts';
import { motion, AnimatePresence } from 'framer-motion';

interface Holding {
    instrumentId: string;
    name: string;
    tickerSymbol: string;
    assetType: string;
    currentQty: number;
    avgBuyPrice: number;
    currentPrice: number;
    currentValue: number;
    totalGain: number;
    dayGain: number;
    totalInvested: number;
}

interface Liability {
    name: string;
    type: string;
    outstanding: number;
    emi: number;
    interestRate: number;
}

interface Goal {
    name: string;
    target: number;
    current: number;
    timelineYears: number;
}

interface Insight {
    id: string;
    type: 'Urgent' | 'Opportunity' | 'Rebalance';
    title?: string;
    detail?: string;
    metric?: string;
    metricNote?: string;
    metricTone?: 'gain' | 'loss' | 'neutral';
    message: string;
    actionLabel: string;
    actionHref: string;
}

const SUGGESTION_META: Record<Insight['type'], { fill: string; icon: string; kindClass: string; rank: number }> = {
    Urgent: {
        fill: '#FF3B30',
        icon: 'M12 3L2 20h20L12 3zM12 10v4M12 17.5v.01',
        kindClass: styles.kindUrgent,
        rank: 0,
    },
    Rebalance: {
        fill: '#34C759',
        icon: 'M4 8h14l-3-3M20 16H6l3 3',
        kindClass: styles.kindRebalance,
        rank: 1,
    },
    Opportunity: {
        fill: '#007AFF',
        icon: 'M3 17l6-6 4 4 8-8M15 7h6v6',
        kindClass: styles.kindOpportunity,
        rank: 2,
    },
};

const SUGGESTION_TABS: Array<{ key: 'ALL' | Insight['type']; label: string }> = [
    { key: 'ALL', label: 'All' },
    { key: 'Urgent', label: 'Urgent' },
    { key: 'Opportunity', label: 'Opportunity' },
    { key: 'Rebalance', label: 'Rebalance' },
];

interface HealthScore {
    total: number;
    subScores: Record<string, { score: number; weight: number; message: string }>;
}

interface Summary {
    totalValue: number;
    totalInvested: number;
    totalGain: number;
    totalDayGain: number;
    netWorth: number;
    isProfileConfigured: boolean;
    userProfile?: {
        age: number;
    };
}

export default function DashboardPage() {
    const { profile } = useProfile();
    const [holdings, setHoldings] = useState<Holding[]>([]);
    const [liabilities, setLiabilities] = useState<Liability[]>([]);
    const [goals, setGoals] = useState<Goal[]>([]);
    const [insights, setInsights] = useState<Insight[]>([]);
    const [healthScore, setHealthScore] = useState<HealthScore | null>(null);
    const [summary, setSummary] = useState<Summary | null>(null);
    const [snapshots, setSnapshots] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [isLiveRefreshing, setIsLiveRefreshing] = useState(false);
    const [trendRange, setTrendRange] = useState<'7D' | '1M' | '3M' | '1Y' | 'ALL'>('ALL');
    const [suggestionFilter, setSuggestionFilter] = useState<'ALL' | Insight['type']>('ALL');

    const [showBreakdown, setShowBreakdown] = useState(false);
    const [showAgePrompt, setShowAgePrompt] = useState(false);
    const [isSubmittingAge, setIsSubmittingAge] = useState(false);
    const [promptDob, setPromptDob] = useState('');

    const fetchData = useCallback(async (silent = false, signal?: AbortSignal) => {
        if (!silent) setLoading(true);
        try {
            const profileParam = profile === 'combined' ? '' : `?profile=${profile}`;
            
            const reqInit = signal ? { signal } : {};
            const [res, snapRes] = await Promise.all([
                fetch(`/api/holdings${profileParam}`, reqInit),
                fetch(`/api/snapshots${profileParam}`, reqInit)
            ]);
            
            const data = await res.json();
            const snapData = await snapRes.json();
            
            if (signal?.aborted) return;

            setHoldings(data.holdings || []);
            setLiabilities(data.liabilities || []);
            setGoals(data.goals || []);
            setInsights(data.insights || []);
            setHealthScore(data.healthScore || null);
            setSummary(data.summary || null);
            let processedSnapshots = snapData.snapshots || [];
            if (profile !== 'combined') {
                processedSnapshots = processedSnapshots.map((s: any) => {
                    if (s.byProfile && s.byProfile[profile]) {
                        return { ...s, ...s.byProfile[profile] };
                    }
                    return s;
                });
            }
            setSnapshots(processedSnapshots);

            if (data.summary && !data.summary.isProfileConfigured && profile !== 'combined') {
                setShowAgePrompt(true);
            }
        } catch (error: any) {
            if (error.name === 'AbortError') return;
            console.error('Failed to fetch dashboard data:', error);
        } finally {
            if (!signal?.aborted && !silent) setLoading(false);
        }
    }, [profile]);

    useEffect(() => {
        const controller = new AbortController();
        const signal = controller.signal;

        const triggerLiveRefresh = async () => {
            setIsLiveRefreshing(true);
            try {
                const res = await fetch('/api/prices/refresh-user', {
                    method: 'POST',
                    headers: { 'x-portfolio-action': '1', 'Content-Type': 'application/json' },
                    body: JSON.stringify({ profileId: profile }),
                    signal,
                });
                if (res.ok && !signal.aborted) {
                    await fetchData(true, signal);
                }
            } catch (err: any) {
                if (err.name === 'AbortError') return;
                console.error('Live refresh failed:', err);
            } finally {
                if (!signal.aborted) setIsLiveRefreshing(false);
            }
        };

        // Initial load (shows spinner)
        fetchData(false, signal).then(() => {
            // After initial DB load, fetch live prices silently
            if (!signal.aborted) triggerLiveRefresh();
        });

        return () => controller.abort();
    }, [profile, fetchData]);

    const handleSaveAge = async () => {
        if (!promptDob) return;
        setIsSubmittingAge(true);
        try {
            await fetch('/api/profile', {
                method: 'PUT',
                headers: { 'x-portfolio-action': '1', 'Content-Type': 'application/json' },
                body: JSON.stringify({ dob: promptDob, profile: profile === 'combined' ? 'default' : profile })
            });
            setShowAgePrompt(false);
            fetchData();
        } catch (e) {
            console.error('Failed to save age', e);
        } finally {
            setIsSubmittingAge(false);
        }
    };

    const formatCurrency = (n: number) => {
        return new Intl.NumberFormat('en-IN', {
            maximumFractionDigits: 0,
        }).format(n);
    };

    if (loading) {
        return <div className={styles.loading}>Loading Portfolio...</div>;
    }

    const calculatePayoffDate = (outstanding: number, emi: number, interestRate: number) => {
        if (emi <= 0 || outstanding <= 0) return null;
        
        const monthlyRate = (interestRate / 100) / 12;
        let months = 0;
        
        if (monthlyRate === 0) {
            months = outstanding / emi;
        } else {
            const v = 1 - (outstanding * monthlyRate) / emi;
            if (v <= 0) return 'Never (EMI too low)';
            months = -Math.log(v) / Math.log(1 + monthlyRate);
        }
        
        if (months > 1200) return '100+ years';
    
        const date = new Date();
        date.setMonth(date.getMonth() + Math.ceil(months));
        return date.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
    };

    const netWorth = summary?.netWorth || 0;
    const totalAssets = summary?.totalValue || 0;
    const totalLiabilities = liabilities.reduce((acc, l) => acc + (l.outstanding || 0), 0);
    const debtToAssetRatio = totalAssets > 0 ? (totalLiabilities / totalAssets) : 0;
    const debtToAssetPercent = debtToAssetRatio * 100;
    
    // Calculate if debt is "good" or "bad" based on age
    const age = summary?.userProfile?.age || 30;
    // Rule of thumb: Age 20 can tolerate ~50% debt-to-asset, drops 1% per year, min 10%
    const maxAcceptableDebt = Math.max(10, 50 - (age - 20));
    const isDebtGood = debtToAssetPercent <= maxAcceptableDebt;

    let debtInsight = "";
    if (isDebtGood) {
        debtInsight = `Healthy for age ${age}`;
    } else {
        debtInsight = `High for age ${age} (Target: <${(maxAcceptableDebt / 100).toFixed(2)})`;
    }
    
    // Liquid roughly 30 days
    const liquidTypes = ['EQUITY', 'MUTUAL_FUND', 'CASH', 'FD', 'ETF', 'GOLD'];
    const liquidAssets = holdings
        .filter(h => liquidTypes.includes(h.assetType))
        .reduce((acc, h) => acc + h.currentValue, 0);

    // Group assets for donut
    const assetBuckets: Record<string, number> = {
        'Direct equity': 0,
        'Mutual funds': 0,
        'Fixed deposits': 0,
        'EPF / PPF': 0,
        'Gold': 0,
        'Cash': 0,
        'Other': 0
    };

    holdings.forEach(h => {
        if (h.assetType === 'EQUITY' || h.assetType === 'STOCK') assetBuckets['Direct equity'] += h.currentValue;
        else if (h.assetType === 'MUTUAL_FUND') assetBuckets['Mutual funds'] += h.currentValue;
        else if (h.assetType === 'FD') assetBuckets['Fixed deposits'] += h.currentValue;
        else if (h.assetType === 'EPF' || h.assetType === 'PPF') assetBuckets['EPF / PPF'] += h.currentValue;
        else if (h.assetType === 'GOLD' || h.assetType === 'SGB') assetBuckets['Gold'] += h.currentValue;
        else if (h.assetType === 'CASH') assetBuckets['Cash'] += h.currentValue;
        else assetBuckets['Other'] += h.currentValue;
    });

    const bucketArray = Object.entries(assetBuckets).filter(([_, val]) => val > 0).sort((a, b) => b[1] - a[1]);
    const allocColors = ['#60a5fa', '#34d399', '#8b5cf6', '#f59e0b', '#ec4899', '#14b8a6', '#64748b'];
    const allocationSlices = bucketArray.map(([name, value], index) => ({
        name,
        value,
        color: allocColors[index % allocColors.length],
    }));

    // Calculate dynamic age risk score based on actual age
    const currentAge = summary?.userProfile?.age || 30;
    const equityVal = assetBuckets['Direct equity'] + assetBuckets['Mutual funds'];
    const actualEquityPct = totalAssets > 0 ? (equityVal / totalAssets) * 100 : 0;
    const expected = 110 - currentAge;
    const low = expected - 10, high = expected + 10;
    
    let ageRiskScore = 0;
    if (actualEquityPct >= low && actualEquityPct <= high) ageRiskScore = 100;
    else if (actualEquityPct < low) ageRiskScore = 100 - (low - actualEquityPct) * 3.5;
    else ageRiskScore = 100 - (actualEquityPct - high) * 3.5;
    ageRiskScore = Math.max(0, Math.min(100, Math.round(ageRiskScore)));

    // Recalculate total score
    let overallScore = 0;
    if (healthScore) {
        Object.entries(healthScore.subScores).forEach(([key, val]) => {
            if (key === 'ageRisk') {
                overallScore += ageRiskScore * val.weight;
            } else {
                overallScore += val.score * val.weight;
            }
        });
    }

    return (
        <div className={styles.page}>
            <div className={styles.app}>
                <div>
                <div className={styles.heroCard}>
                    <div className={styles.topline}>
                        <div className={styles.wordmark}>Portfol<span>i</span>o</div>
                        <div className={styles.synced}>
                            {isLiveRefreshing ? (
                                <>
                                    <span className={styles.pulse} style={{ background: '#F2B247' }}></span>
                                    Fetching live market prices...
                                </>
                            ) : (
                                <>
                                    <span className={styles.pulse}></span>
                                    Prices are live
                                </>
                            )}
                        </div>
                    </div>

                    {/* HERO */}
                    <div className={styles.hero}>
                        <div className={styles.heroLeft}>
                            <div className={styles.heroEyebrow}>Net worth · as of today</div>
                            <div className={styles.heroNumber}>₹{formatCurrency(netWorth)}</div>
                            
                            {(() => {
                                const now = new Date();
                                const cutoff = new Date();
                                if (trendRange === '7D') cutoff.setDate(now.getDate() - 7);
                                else if (trendRange === '1M') cutoff.setMonth(now.getMonth() - 1);
                                else if (trendRange === '3M') cutoff.setMonth(now.getMonth() - 3);
                                else if (trendRange === '1Y') cutoff.setFullYear(now.getFullYear() - 1);
                                else cutoff.setFullYear(2000);

                                const filteredSnapshots = snapshots.filter(s => new Date(s.dateString) >= cutoff);
                                const chartData = filteredSnapshots.map(s => {
                                    const date = new Date(s.dateString);
                                    return {
                                        label: date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
                                        month: date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
                                        value: profile === 'combined' ? s.totalValue : (s.byProfile?.[profile as keyof typeof s.byProfile]?.totalValue || 0)
                                    };
                                });

                                let deltaVal = 0;
                                let deltaPct = 0;
                                if (chartData.length > 0) {
                                    const firstVal = chartData[0].value;
                                    deltaVal = netWorth - firstVal;
                                    deltaPct = firstVal > 0 ? (deltaVal / firstVal) * 100 : 0;
                                }

                                return (
                                    <>
                                        <div className={`${styles.heroDelta} ${deltaVal < 0 ? styles.neg : ''}`}>
                                            {deltaVal >= 0 ? '▲' : '▼'} ₹{formatCurrency(Math.abs(deltaVal))} ({Math.abs(deltaPct).toFixed(1)}%) {trendRange === 'ALL' ? 'all time' : `in last ${trendRange}`}
                                        </div>
                                        
                                        <div className={styles.heroSpark}>
                                            {chartData.length > 0 ? (
                                                <>
                                                    <div style={{ width: '100%', height: '130px' }}>
                                                        <ResponsiveContainer width="100%" height="100%">
                                                            <AreaChart data={chartData} margin={{ top: 5, right: 0, left: 0, bottom: 0 }}>
                                                                <defs>
                                                                    <linearGradient id="fillgrad" x1="0" y1="0" x2="0" y2="1">
                                                                        <stop offset="0%" stopColor="#4A90F5" stopOpacity="0.28"/>
                                                                        <stop offset="100%" stopColor="#4A90F5" stopOpacity="0"/>
                                                                    </linearGradient>
                                                                </defs>
                                                                <XAxis dataKey="month" hide={true} />
                                                                <Tooltip 
                                                                    contentStyle={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)', borderRadius: '10px', fontSize: '12px' }}
                                                                    itemStyle={{ color: 'var(--text-primary)' }}
                                                                    formatter={(value: any) => [`₹${formatCurrency(Number(value) || 0)}`, 'Net Worth']}
                                                                    labelFormatter={(label) => label}
                                                                />
                                                                <Area type="monotone" dataKey="value" stroke="#4A90F5" strokeWidth={2.5} strokeLinecap="round" fillOpacity={1} fill="url(#fillgrad)" />
                                                            </AreaChart>
                                                        </ResponsiveContainer>
                                                    </div>
                                                    <div className={styles.heroChartDates}>
                                                        <span>{chartData[0]?.month}</span>
                                                        <span>{chartData[chartData.length - 1]?.month}</span>
                                                    </div>
                                                </>
                                            ) : (
                                                <div style={{ display: 'flex', alignItems: 'center', height: '130px', color: 'var(--text-muted)', fontSize: '13px' }}>
                                                    Not enough data points yet for this range.
                                                </div>
                                            )}
                                        </div>
                                        <div className={styles.trendPills} style={{ alignSelf: 'flex-start', marginTop: '20px' }}>
                                            {['7D', '1M', '3M', '1Y', 'ALL'].map(range => {
                                                const active = trendRange === range;
                                                return (
                                                    <motion.button
                                                        key={range}
                                                        whileTap={{ scale: 0.92 }}
                                                        className={`${styles.trendPill} ${active ? styles.active : ''}`}
                                                        onClick={() => setTrendRange(range as any)}
                                                    >
                                                        {active && (
                                                            <motion.span
                                                                layoutId="heroRangePill"
                                                                className={styles.trendPillActiveBg}
                                                                transition={{ type: 'spring', stiffness: 450, damping: 24 }}
                                                            />
                                                        )}
                                                        <span style={{ position: 'relative', zIndex: 1 }}>{range}</span>
                                                    </motion.button>
                                                );
                                            })}
                                        </div>
                                    </>
                                );
                            })()}
                        </div>
                        
                        <div className={styles.heroBadge}>
                            <GaugeMeter score={Math.round(overallScore)} />
                            <div className={styles.badgeCaption}>
                                Portfolio health score<br />8 factors combined
                            </div>
                            {profile !== 'combined' && (
                                <div className={styles.ageControl}>
                                    <span>Age</span>
                                    <span className={styles.staticAge}>{currentAge}</span>
                                    <span>yrs</span>
                                    <Link href="/dashboard/planning" className={styles.editAgeLink}>Edit</Link>
                                </div>
                            )}
                            <motion.button
                                type="button"
                                className={styles.breakdownLink}
                                onClick={() => setShowBreakdown(!showBreakdown)}
                                whileTap={{ y: 1.5, scale: 0.98 }}
                                transition={{ duration: 0.1, ease: 'easeOut' }}
                            >
                                {showBreakdown ? 'Hide breakdown' : 'View breakdown'}
                            </motion.button>
                        </div>
                    </div>
                </div>

                {/* SCORE BREAKDOWN */}
                <AnimatePresence initial={false}>
                    {showBreakdown && (
                        <motion.div
                            key="score-breakdown-wrap"
                            initial={{ height: 0, opacity: 0 }}
                            animate={{ height: 'auto', opacity: 1 }}
                            exit={{ height: 0, opacity: 0 }}
                            transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
                            style={{ overflow: 'hidden', padding: '0 8px 6px', margin: '0 -8px -6px' }}
                        >
                            <motion.div
                                className={styles.breakdownPanel}
                                style={{ marginTop: 20 }}
                                initial={{ y: -18, scale: 0.94 }}
                                animate={{ y: 0, scale: 1 }}
                                exit={{ y: -14, scale: 0.95 }}
                                transition={{ type: 'spring', stiffness: 360, damping: 17, mass: 0.9 }}
                            >
                                <div className={styles.sectionHead} style={{ marginBottom: 0 }}>
                                    <div className={styles.breakdownTitle}>
                                        How <span className={styles.scoreStrong}>{Math.round(overallScore)}</span> is calculated
                                    </div>
                                    <div className={styles.breakdownSub}>Weighted average of 8 factors</div>
                                </div>

                                <div className={styles.breakdownLegend}>
                                    <span className={styles.breakdownLegendItem}>
                                        <span className={styles.breakdownLegendPill} style={{ background: 'linear-gradient(90deg, #2F55D4, #1E8A7C)' }}></span>
                                        Healthy
                                    </span>
                                    <span className={styles.breakdownLegendItem}>
                                        <span className={styles.breakdownLegendPill} style={{ background: 'linear-gradient(90deg, #F2A93B, #E5832A)' }}></span>
                                        Needs attention
                                    </span>
                                </div>

                                <div>
                                    {healthScore && Object.entries(healthScore.subScores).map(([key, val], idx) => {
                                        const isAgeRow = key === 'ageRisk';
                                        const scoreToUse = Math.min(100, Math.max(0, isAgeRow ? ageRiskScore : val.score));
                                        const needsAttention = scoreToUse < 50;
                                        return (
                                            <motion.div
                                                className={styles.breakdownRow}
                                                key={key}
                                                initial={{ opacity: 0, y: 8 }}
                                                animate={{ opacity: 1, y: 0 }}
                                                transition={{
                                                    type: 'spring',
                                                    stiffness: 380,
                                                    damping: 22,
                                                    delay: 0.04 + idx * 0.035,
                                                }}
                                            >
                                                <div className={`${styles.bdName} ${isAgeRow ? styles.highlight : ''}`}>
                                                    {key.replace(/([A-Z])/g, ' $1').replace(/^./, str => str.toUpperCase())}
                                                </div>
                                                <div className={styles.breakdownTrack}>
                                                    <motion.div
                                                        className={`${styles.breakdownFill} ${needsAttention ? styles.warning : ''}`}
                                                        initial={{ width: 0 }}
                                                        animate={{ width: `${scoreToUse}%` }}
                                                        transition={{
                                                            type: 'spring',
                                                            stiffness: 240,
                                                            damping: 18,
                                                            delay: 0.08 + idx * 0.04,
                                                        }}
                                                    />
                                                </div>
                                                <div className={styles.bdScore}>{Math.round(scoreToUse)}</div>
                                                <div className={styles.bdWeight}>{Math.round(val.weight * 100)}%</div>
                                            </motion.div>
                                        );
                                    })}
                                </div>
                                <div className={styles.breakdownTotal}>
                                    <div className={styles.btLabel}>Overall score</div>
                                    <div className={styles.btValue}>
                                        {Math.round(overallScore)} <span className={styles.btValueOutOf}>/ 100</span>
                                    </div>
                                </div>
                            </motion.div>
                        </motion.div>
                    )}
                </AnimatePresence>
                </div>

                {/* QUICK STATS */}
                <div className={styles.quickstats}>
                    <div className={styles.qsCell}>
                        <div className={styles.qsLabel}>Total assets</div>
                        <div className={styles.qsValue}>₹{formatCurrency(totalAssets)}</div>
                    </div>
                    <div className={styles.qsCell}>
                        <div className={styles.qsLabel}>Total liabilities</div>
                        <div className={styles.qsValue}>₹{formatCurrency(totalLiabilities)}</div>
                    </div>
                    <div className={styles.qsCell}>
                        <div className={styles.qsLabel}>Debt-to-asset</div>
                        <div className={`${styles.qsValue} ${isDebtGood ? styles.up : styles.down}`}>{debtToAssetRatio.toFixed(2)}</div>
                        <div className={styles.qsHint}>{debtInsight}</div>
                    </div>
                    <div className={styles.qsCell}>
                        <div className={styles.qsLabel}>Liquid within 30 days</div>
                        <div className={`${styles.qsValue} ${styles.up}`}>₹{formatCurrency(liquidAssets)}</div>
                    </div>
                </div>

                {/* ACTIONABLE INSIGHTS */}
                <div className={styles.suggestionsCard}>
                    <div className={styles.suggestionsHead}>
                        <div className={styles.suggestionsTitle}>Today&apos;s Suggestions</div>
                        <div className={styles.suggestionsSub}>
                            {insights.filter(i => i.id !== 'stay-course').length} need attention
                        </div>
                    </div>

                    <div role="tablist" aria-label="Filter suggestions" className={styles.suggestionsTablist}>
                        {SUGGESTION_TABS.map((tab) => {
                            const active = suggestionFilter === tab.key;
                            const count = tab.key === 'ALL'
                                ? insights.length
                                : insights.filter(i => i.type === tab.key).length;
                            return (
                                <motion.button
                                    key={tab.key}
                                    type="button"
                                    role="tab"
                                    aria-selected={active}
                                    onClick={() => setSuggestionFilter(tab.key)}
                                    whileTap={{ scale: 0.96 }}
                                    className={styles.suggestionsTab}
                                >
                                    {active && (
                                        <motion.span
                                            layoutId="suggestionTabPill"
                                            className={styles.suggestionsTabPill}
                                            transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                                        />
                                    )}
                                    <span className={styles.suggestionsTabLabel}>{tab.label}</span>
                                    <span className={styles.suggestionsTabCount}>{count}</span>
                                </motion.button>
                            );
                        })}
                    </div>

                    <div className={styles.suggestionsList}>
                        {(() => {
                            const visibleInsights = [...insights]
                                .filter(i => suggestionFilter === 'ALL' || i.type === suggestionFilter)
                                .sort((a, b) => SUGGESTION_META[a.type].rank - SUGGESTION_META[b.type].rank);

                            if (visibleInsights.length === 0) {
                                return (
                                    <div className={styles.suggestionsEmpty}>
                                        No {suggestionFilter.toLowerCase()} suggestions right now.
                                    </div>
                                );
                            }

                            return visibleInsights.map((insight, idx) => {
                                const meta = SUGGESTION_META[insight.type];
                                const toneClass = insight.metricTone === 'gain'
                                    ? styles.toneGain
                                    : insight.metricTone === 'loss'
                                        ? styles.toneLoss
                                        : styles.toneNeutral;
                                const isUrgent = insight.type === 'Urgent';

                                return (
                                    <div key={insight.id || idx}>
                                        <div className={styles.suggestionRow}>
                                            <div
                                                aria-hidden="true"
                                                className={styles.suggestionIcon}
                                                style={{ background: meta.fill }}
                                            >
                                                <svg
                                                    width="20"
                                                    height="20"
                                                    viewBox="0 0 24 24"
                                                    fill="none"
                                                    stroke="#FFFFFF"
                                                    strokeWidth={2.2}
                                                    strokeLinecap="round"
                                                    strokeLinejoin="round"
                                                >
                                                    <path d={meta.icon} />
                                                </svg>
                                            </div>
                                            <div className={styles.suggestionBody}>
                                                <div className={`${styles.suggestionKind} ${meta.kindClass}`}>
                                                    {insight.type}
                                                </div>
                                                {insight.title ? (
                                                    <>
                                                        <div className={styles.suggestionName}>{insight.title}</div>
                                                        <div className={styles.suggestionDesc}>
                                                            {insight.detail ?? insight.message}
                                                        </div>
                                                    </>
                                                ) : (
                                                    <div className={styles.suggestionName}>{insight.message}</div>
                                                )}
                                            </div>
                                            {insight.metric && (
                                                <div className={styles.suggestionMetricCol}>
                                                    <div className={`${styles.suggestionMetricFig} ${toneClass}`}>
                                                        {insight.metric}
                                                    </div>
                                                    {insight.metricNote && (
                                                        <div className={styles.suggestionMetricNote}>
                                                            {insight.metricNote}
                                                        </div>
                                                    )}
                                                </div>
                                            )}
                                            <Link
                                                href={insight.actionHref}
                                                className={`${styles.suggestionActionBtn} ${isUrgent ? styles.suggestionActionBtnUrgent : ''}`}
                                            >
                                                {insight.actionLabel}
                                            </Link>
                                        </div>
                                        {idx < visibleInsights.length - 1 && (
                                            <div className={styles.suggestionDivider} />
                                        )}
                                    </div>
                                );
                            });
                        })()}
                    </div>
                </div>

                {/* ALLOCATION + LIABILITIES */}
                <div className={styles.gridMain}>
                    <div className={styles.section}>
                        <div className={styles.sectionHead}>
                            <div className={styles.sectionTitle}>What you own</div>
                            <div className={styles.sectionSub}>{bucketArray.length} asset classes</div>
                        </div>
                        <AllocationDonut
                            slices={allocationSlices}
                            totalAssets={totalAssets}
                            formatCurrency={formatCurrency}
                        />
                    </div>

                    <div className={styles.section}>
                        <div className={styles.sectionHead}>
                            <div className={styles.sectionTitle}>What you owe</div>
                            <div className={styles.sectionSub}>{liabilities.length} liabilities</div>
                        </div>
                        
                        {liabilities.length === 0 ? (
                            <div style={{ color: 'var(--text-muted)', fontSize: '13px' }}>No liabilities found.</div>
                        ) : (
                            liabilities.map(l => (
                                <div className={styles.loanCard} key={l.name}>
                                    <div className={styles.loanTop}>
                                        <div className={styles.loanName}>{l.name}</div>
                                        <div className={styles.loanRate}>{l.interestRate}% p.a.</div>
                                    </div>
                                    <div className={styles.loanAmt}>₹{formatCurrency(l.outstanding)} <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>outstanding</span></div>
                                    
                                    <div className={styles.loanFoot}>
                                        <div><div className={styles.k}>EMI</div><div className={styles.v}>₹{formatCurrency(l.emi)} / mo</div></div>
                                        <div><div className={styles.k}>Type</div><div className={styles.v}>{l.type}</div></div>
                                        {calculatePayoffDate(l.outstanding, l.emi, l.interestRate) && (
                                            <div><div className={styles.k}>Payoff Date</div><div className={styles.v}>{calculatePayoffDate(l.outstanding, l.emi, l.interestRate)}</div></div>
                                        )}
                                    </div>
                                </div>
                            ))
                        )}

                        <div style={{ marginTop: '22px' }}>
                            <div className={styles.sectionSub} style={{ marginBottom: '12px' }}>Goals this is funding</div>
                            <div className={styles.goals}>
                                {goals.length === 0 ? (
                                    <div style={{ color: 'var(--text-muted)', fontSize: '13px' }}>No goals found.</div>
                                ) : (
                                    goals.map(g => {
                                        const pct = g.target > 0 ? (g.current / g.target) * 100 : 0;
                                        return (
                                            <div className={styles.goalRow} key={g.name}>
                                                <div className={styles.goalTop}>
                                                    <span className={styles.gName}>{g.name}</span>
                                                    <span className={styles.gAmt}>₹{formatCurrency(g.current)} / ₹{formatCurrency(g.target)}</span>
                                                </div>
                                                <div className={styles.goalBar}>
                                                    <div className={styles.goalBarFill} style={{ width: `${Math.min(100, pct)}%` }}></div>
                                                </div>
                                            </div>
                                        );
                                    })
                                )}
                            </div>
                        </div>
                    </div>
                </div>



                {showAgePrompt && (
                    <div className={styles.modalOverlay}>
                        <div className={styles.modalContent}>
                            <h2 style={{ marginBottom: '12px', fontSize: '20px' }}>Welcome to Portfolio</h2>
                            <p style={{ color: 'var(--text-secondary)', marginBottom: '20px', fontSize: '14px', lineHeight: '1.5' }}>
                                To accurately calculate your Portfolio Health Score and Age-Risk Alignment, we need to know your date of birth.
                            </p>
                            <div style={{ marginBottom: '20px' }}>
                                <input 
                                    type="date"
                                    placeholder="Enter your Date of Birth" 
                                    value={promptDob}
                                    onChange={(e) => setPromptDob(e.target.value)}
                                    className={styles.ageInputModal}
                                    autoFocus
                                    style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid var(--border-subtle)', background: 'var(--bg-primary)', color: 'var(--text-primary)', outline: 'none' }}
                                />
                            </div>
                            <button 
                                onClick={handleSaveAge} 
                                disabled={isSubmittingAge || !promptDob}
                                className={styles.saveAgeBtn}
                            >
                                {isSubmittingAge ? 'Saving...' : 'Save & Continue'}
                            </button>
                        </div>
                    </div>
                )}

            </div>
        </div>
    );
}
