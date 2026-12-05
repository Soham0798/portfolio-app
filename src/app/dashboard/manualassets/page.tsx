'use client';

import { useEffect, useState, useRef, useCallback } from 'react';
import { useProfile } from '@/components/ProfileContext';
import { motion, AnimatePresence } from 'framer-motion';
import styles from './manualassets.module.css';
import layoutStyles from '../layout.module.css';
import Select from '@/components/Select';

interface ManualAsset {
    _id: string;
    profile: string;
    assetType: string;
    name: string;
    currentValue: number;
    totalInvested: number;
    interestRate: number;
    maturityDate: string | null;
    status: string;
    isMarket?: boolean;
    lifeCover?: number;
    quantity?: number;
    price?: number;
    symbol?: string;
}

interface SearchResult {
    symbol: string;
    name: string;
    exchange?: string;
    schemeCode?: string;
    type: string;
    currentPrice?: number | null;
}

const MARKET_TYPES = ['STOCK', 'MUTUAL_FUND', 'SGB', 'NPS', 'GOLD', 'SILVER'];

const HISTORICAL_GOLD_PRICES: Record<string, number> = {
    '2026': 15700,
    '2025': 10387,
    '2024': 7791,
    '2023': 6533,
    '2022': 5267,
    '2021': 4872,
    '2020': 4865,
    '2019': 3522,
    '2018': 3144,
    '2017': 2967,
    '2016': 2862,
    '2015': 2634,
    '2014': 2801,
    '2013': 2960,
    '2012': 3105,
    '2011': 2640,
    '2010': 1850,
    '2009': 1450,
    '2008': 1250,
    '2007': 1080,
    '2006': 840,
};

export default function AssetsPage() {
    const { profile, isDemo } = useProfile();
    const defaultSingleProfile = isDemo ? 'personal' : 'sameer';
    const profileOptions = isDemo
        ? [
            { value: 'personal', label: 'Personal' },
            { value: 'retirement', label: 'Retirement' },
        ]
        : [
            { value: 'sameer', label: 'Sameer' },
            { value: 'snehal', label: 'Snehal' },
            { value: 'soham', label: 'Soham' },
        ];
    const [assets, setAssets] = useState<ManualAsset[]>([]);
    const [loading, setLoading] = useState(true);
    const [showModal, setShowModal] = useState(false);
    const [editingId, setEditingId] = useState<string | null>(null);
    const [deleteConfirmAsset, setDeleteConfirmAsset] = useState<ManualAsset | null>(null);
    const [formError, setFormError] = useState('');
    const [formSuccess, setFormSuccess] = useState('');
    const [isLiveRefreshing, setIsLiveRefreshing] = useState(false);
    const [liveMetalsPrice, setLiveMetalsPrice] = useState<{ gold: number | null, silver: number | null }>({ gold: null, silver: null });

    const [sipForm, setSipForm] = useState({ amount: '', dateOfMonth: '5' });
    const [hasActiveSip, setHasActiveSip] = useState(false);
    const [nextSipDate, setNextSipDate] = useState<string | null>(null);
    const [loadingSip, setLoadingSip] = useState(false);
    const [sipStatus, setSipStatus] = useState<{ msg: string; isError: boolean } | null>(null);

    useEffect(() => {
        const fetchMetals = async () => {
            try {
                const res = await fetch('/api/prices/metals');
                if (res.ok) {
                    const data = await res.json();
                    setLiveMetalsPrice({ gold: data.gold, silver: data.silver });
                }
            } catch (err) {
                console.error('Failed to fetch metal prices', err);
            }
        };
        fetchMetals();
    }, []);

    // Manual asset form
    const [form, setForm] = useState({
        profile: 'sameer',
        assetType: 'STOCK',
        name: '',
        currentValue: '',
        totalInvested: '',
        interestRate: '',
        lifeCover: '',
        maturityDate: '',
    });

    // Market asset form (stock/MF)
    const [marketForm, setMarketForm] = useState({
        profile: 'sameer',
        date: new Date().toISOString().split('T')[0],
        quantity: '',
        price: '',
        fees: '0',
    });

    // Search state in modal
    const [searchQuery, setSearchQuery] = useState('');
    const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
    const [searchLoading, setSearchLoading] = useState(false);
    const [selectedInstrument, setSelectedInstrument] = useState<SearchResult | null>(null);
    const [showDropdown, setShowDropdown] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const searchRef = useRef<HTMLDivElement>(null);
    const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

    // Quick Search & Filter on Assets list
    const [pageSearchQuery, setPageSearchQuery] = useState('');
    const [pageFilterType, setPageFilterType] = useState('ALL');

    const isMarketType = MARKET_TYPES.includes(form.assetType);

    const filteredAssets = assets.filter((asset) => {
        // Type filter
        if (pageFilterType === 'STOCK' && asset.assetType !== 'STOCK' && asset.assetType !== 'ETF') return false;
        if (pageFilterType === 'MUTUAL_FUND' && asset.assetType !== 'MUTUAL_FUND') return false;
        if (pageFilterType === 'SGB' && asset.assetType !== 'SGB' && asset.assetType !== 'GOLD') return false;
        if (pageFilterType === 'FD' && asset.assetType !== 'FD') return false;
        if (pageFilterType === 'EPF_PPF' && asset.assetType !== 'EPF' && asset.assetType !== 'PPF') return false;
        if (pageFilterType === 'NPS' && asset.assetType !== 'NPS') return false;
        if (pageFilterType === 'OTHER' && ['STOCK', 'ETF', 'MUTUAL_FUND', 'SGB', 'GOLD', 'FD', 'EPF', 'PPF', 'NPS'].includes(asset.assetType)) return false;

        // Search query filter (matches name, assetType, or profile)
        if (pageSearchQuery.trim()) {
            const q = pageSearchQuery.toLowerCase().trim();
            const matchesName = (asset.name || '').toLowerCase().includes(q);
            const matchesType = (asset.assetType || '').toLowerCase().includes(q);
            const matchesProfile = (asset.profile || '').toLowerCase().includes(q);
            return matchesName || matchesType || matchesProfile;
        }

        return true;
    });

    const getCount = (type: string) => {
        if (type === 'ALL') return assets.length;
        if (type === 'STOCK') return assets.filter(a => a.assetType === 'STOCK' || a.assetType === 'ETF').length;
        if (type === 'MUTUAL_FUND') return assets.filter(a => a.assetType === 'MUTUAL_FUND').length;
        if (type === 'SGB') return assets.filter(a => a.assetType === 'SGB' || a.assetType === 'GOLD').length;
        if (type === 'FD') return assets.filter(a => a.assetType === 'FD').length;
        if (type === 'EPF_PPF') return assets.filter(a => a.assetType === 'EPF' || a.assetType === 'PPF').length;
        if (type === 'NPS') return assets.filter(a => a.assetType === 'NPS').length;
        if (type === 'OTHER') return assets.filter(a => !['STOCK', 'ETF', 'MUTUAL_FUND', 'SGB', 'GOLD', 'FD', 'EPF', 'PPF', 'NPS'].includes(a.assetType)).length;
        return 0;
    };

    const fetchAssets = useCallback(async (silent = false, signal?: AbortSignal) => {
        if (!silent) setLoading(true);
        try {
            const profileParam = profile === 'combined' ? '' : `?profile=${profile}`;
            const res = await fetch(`/api/holdings${profileParam}`, { 
                cache: 'no-store', 
                ...(signal ? { signal } : {}) 
            });
            const data = await res.json();
            
            if (signal?.aborted) return;

            const mappedHoldings = (data.holdings || []).map((h: any) => ({
                _id: h.instrumentId,
                profile: profile === 'combined' ? 'Combined' : profile,
                assetType: h.assetType,
                name: h.name,
                currentValue: h.currentValue,
                totalInvested: h.totalInvested,
                quantity: h.currentQty,
                price: h.avgBuyPrice,
                symbol: h.tickerSymbol,
                interestRate: 0,
                lifeCover: 0,
                maturityDate: null,
                status: 'ACTIVE',
                isMarket: true
            }));
            
            setAssets([...mappedHoldings, ...(data.manualAssets || [])]);
        } catch (err: any) {
            if (err.name === 'AbortError') return;
            console.error('Failed to fetch assets:', err);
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
                    await fetchAssets(true, signal);
                }
            } catch (err: any) {
                if (err.name === 'AbortError') return;
                console.error('Live refresh failed:', err);
            } finally {
                if (!signal.aborted) setIsLiveRefreshing(false);
            }
        };

        // Initial load (shows spinner)
        fetchAssets(false, signal).then(() => {
            // After initial DB load, fetch live prices silently
            if (!signal.aborted) triggerLiveRefresh();
        });

        return () => controller.abort();
    }, [profile, fetchAssets]);

    // Close dropdown on outside click
    useEffect(() => {
        const handleClick = (e: MouseEvent) => {
            if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
                setShowDropdown(false);
            }
        };
        document.addEventListener('mousedown', handleClick);
        return () => document.removeEventListener('mousedown', handleClick);
    }, []);

    const searchInstruments = useCallback(async (query: string) => {
        if (query.length < 2) {
            setSearchResults([]);
            return;
        }
        setSearchLoading(true);
        try {
            const type = form.assetType;
            const res = await fetch(`/api/instruments/search?q=${encodeURIComponent(query)}&type=${type}`);
            const data = await res.json();
            setSearchResults(data.results || []);
            setShowDropdown(true);
        } catch {
            setSearchResults([]);
        } finally {
            setSearchLoading(false);
        }
    }, [form.assetType]);

    const handleSearchInput = (value: string) => {
        setSearchQuery(value);
        setSelectedInstrument(null);
        if (debounceTimer.current) clearTimeout(debounceTimer.current);
        debounceTimer.current = setTimeout(() => searchInstruments(value), 300);
    };

    const handleSelectInstrument = (result: SearchResult) => {
        setSelectedInstrument(result);
        setSearchQuery(result.name);
        setShowDropdown(false);
        if (result.type === 'SGB' && result.currentPrice) {
            setMarketForm(prev => ({
                ...prev,
                price: result.currentPrice!.toString(),
            }));
        }
    };

    const resetForm = () => {
        const defaultProfile = profile === 'combined' ? defaultSingleProfile : profile;
        setForm({
            profile: defaultProfile,
            assetType: 'STOCK',
            name: '',
            currentValue: '',
            totalInvested: '',
            interestRate: '',
            lifeCover: '',
            maturityDate: '',
        });
        setMarketForm({
            profile: defaultProfile,
            date: new Date().toISOString().split('T')[0],
            quantity: '',
            price: '',
            fees: '0',
        });
        setSearchQuery('');
        setSelectedInstrument(null);
        setSearchResults([]);
        setEditingId(null);
    };

    const handleMarketSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setFormError('');
        setFormSuccess('');
        
        // If it's a new entry, require search selection
        if (!editingId && !selectedInstrument && !['GOLD', 'SILVER'].includes(form.assetType)) {
            setFormError('Please search and select an instrument first.');
            return;
        }

        setSubmitting(true);
        try {
            const url = editingId ? `/api/marketassets/${editingId}` : '/api/manualassets';
            const method = editingId ? 'PUT' : 'POST';

            const payload = editingId ? {
                profile: marketForm.profile,
                date: marketForm.date,
                quantity: parseFloat(marketForm.quantity),
                price: parseFloat(marketForm.price),
                fees: parseFloat(marketForm.fees || '0'),
            } : {
                assetType: form.assetType,
                profile: marketForm.profile,
                tickerSymbol: ['GOLD', 'SILVER'].includes(form.assetType) ? `PHYSICAL_${form.assetType}` : selectedInstrument!.symbol,
                name: ['GOLD', 'SILVER'].includes(form.assetType) ? `Physical ${form.assetType === 'GOLD' ? 'Gold' : 'Silver'}` : selectedInstrument!.name,
                schemeCode: selectedInstrument?.schemeCode || null,
                exchange: selectedInstrument?.exchange || '',
                date: marketForm.date,
                quantity: parseFloat(marketForm.quantity),
                price: parseFloat(marketForm.price),
                fees: parseFloat(marketForm.fees || '0'),
            };

            const res = await fetch(url, {
                method,
                headers: { 'x-portfolio-action': '1', 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
            });

            const data = await res.json();
            if (res.ok) {
                setShowModal(false);
                resetForm();
                setFormSuccess(editingId ? 'Holding updated!' : `Added to your Assets!`);
                fetchAssets();
                setTimeout(() => {
                    setFormSuccess('');
                }, 3000);
            } else {
                setFormError(data.error || 'Failed to save instrument');
            }
        } catch {
            setFormError('Something went wrong');
        } finally {
            setSubmitting(false);
        }
    };

    const handleManualSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setFormError('');
        setFormSuccess('');
        setSubmitting(true);
        
        try {
            const url = editingId ? `/api/manualassets/${editingId}` : '/api/manualassets';
            const method = editingId ? 'PUT' : 'POST';

            const res = await fetch(url, {
                method,
                headers: { 'x-portfolio-action': '1', 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    ...form,
                    currentValue: parseFloat(form.currentValue),
                    totalInvested: parseFloat(form.totalInvested),
                    interestRate: parseFloat(form.interestRate || '0'),
                    lifeCover: parseFloat(form.lifeCover || '0'),
                    maturityDate: form.maturityDate || null,
                }),
            });

            if (res.ok) {
                setShowModal(false);
                resetForm();
                setFormSuccess(editingId ? 'Asset updated!' : 'Asset added!');
                fetchAssets();
                setTimeout(() => {
                    setFormSuccess('');
                }, 3000);
            } else {
                const data = await res.json();
                setFormError(data.error || 'Failed to save asset');
                setTimeout(() => setFormError(''), 3000);
            }
        } catch (err) {
            console.error('Failed to save asset:', err);
            setFormError('Something went wrong');
            setTimeout(() => setFormError(''), 3000);
        } finally {
            setSubmitting(false);
        }
    };

    const fetchSipForInstrument = useCallback((instrumentId: string, targetProfile: string) => {
        setSipForm({ amount: '', dateOfMonth: '5' });
        setHasActiveSip(false);
        setNextSipDate(null);
        setSipStatus(null);
        const query = targetProfile.toLowerCase() === 'combined'
            ? `/api/sips?instrumentId=${instrumentId}`
            : `/api/sips?profile=${encodeURIComponent(targetProfile)}&instrumentId=${instrumentId}`;
        fetch(query)
            .then(res => res.json())
            .then(data => {
                const active = Array.isArray(data) ? data.find((s: any) => s.status === 'ACTIVE') : null;
                if (active) {
                    setSipForm({ amount: active.amount.toString(), dateOfMonth: active.dateOfMonth.toString() });
                    setHasActiveSip(true);
                    setNextSipDate(active.nextExecutionDate || null);
                    if (targetProfile.toLowerCase() === 'combined' && active.profile) {
                        setMarketForm(prev => ({ ...prev, profile: active.profile }));
                    }
                }
            })
            .catch(err => console.error('Failed to fetch SIP:', err));
    }, []);

    const handleEdit = (asset: ManualAsset) => {
        const resolvedProfile = asset.profile?.toLowerCase() === 'combined' ? defaultSingleProfile : asset.profile;
        if (asset.isMarket) {
            setForm({ ...form, assetType: asset.assetType, profile: resolvedProfile });
            setMarketForm({
                profile: resolvedProfile,
                date: new Date().toISOString().split('T')[0],
                quantity: asset.quantity?.toString() || '',
                price: asset.price?.toString() || '',
                fees: '0',
            });
            setSelectedInstrument({
                symbol: asset.symbol || '',
                name: asset.name,
                type: asset.assetType
            });
        } else {
            setForm({
                profile: resolvedProfile,
                assetType: asset.assetType,
                name: asset.name,
                currentValue: asset.currentValue.toString(),
                totalInvested: asset.totalInvested.toString(),
                interestRate: asset.interestRate.toString(),
                lifeCover: (asset.lifeCover || 0).toString(),
                maturityDate: asset.maturityDate ? asset.maturityDate.split('T')[0] : '',
            });
        }
        setEditingId(asset._id);
        setShowModal(true);

        if (asset.isMarket) {
            fetchSipForInstrument(asset._id, asset.profile);
        }
    };

    const handleSaveSip = async () => {
        if (!sipForm.amount || !sipForm.dateOfMonth) {
            setSipStatus({ msg: 'Please fill in amount and date.', isError: true });
            return;
        }
        if (marketForm.profile.toLowerCase() === 'combined') {
            setSipStatus({ msg: 'Please select a specific profile.', isError: true });
            return;
        }
        setLoadingSip(true);
        setSipStatus(null);
        try {
            const res = await fetch('/api/sips', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'x-portfolio-action': '1' },
                body: JSON.stringify({
                    profile: marketForm.profile,
                    instrumentId: editingId,
                    amount: sipForm.amount,
                    dateOfMonth: sipForm.dateOfMonth
                })
            });
            const data = await res.json();
            if (res.ok) {
                setHasActiveSip(true);
                setNextSipDate(data.nextExecutionDate || null);
                setSipStatus({ msg: 'SIP saved successfully!', isError: false });
                setTimeout(() => setSipStatus(null), 3000);
            } else {
                setSipStatus({ msg: data.error || 'Failed to save SIP.', isError: true });
            }
        } catch (err) {
            setSipStatus({ msg: 'Failed to save SIP.', isError: true });
        } finally {
            setLoadingSip(false);
        }
    };

    const handleCancelSip = async () => {
        setLoadingSip(true);
        setSipStatus(null);
        try {
            const res = await fetch(`/api/sips?profile=${encodeURIComponent(marketForm.profile)}&instrumentId=${editingId}`, {
                method: 'DELETE',
                headers: { 'x-portfolio-action': '1' }
            });
            if (res.ok) {
                setHasActiveSip(false);
                setNextSipDate(null);
                setSipForm({ amount: '', dateOfMonth: '5' });
                setSipStatus({ msg: 'SIP cancelled.', isError: false });
                setTimeout(() => setSipStatus(null), 3000);
            } else {
                const data = await res.json().catch(() => ({}));
                setSipStatus({ msg: data.error || 'Failed to cancel SIP.', isError: true });
            }
        } catch (err) {
            setSipStatus({ msg: 'Failed to cancel SIP.', isError: true });
        } finally {
            setLoadingSip(false);
        }
    };

    const handleDelete = (asset: ManualAsset) => {
        setDeleteConfirmAsset(asset);
    };

    const confirmDelete = async () => {
        if (!deleteConfirmAsset) return;
        try {
            if (deleteConfirmAsset.isMarket) {
                const profileParam = deleteConfirmAsset.profile === 'Combined' ? '' : `?profile=${deleteConfirmAsset.profile}`;
                await fetch(`/api/marketassets/${deleteConfirmAsset._id}${profileParam}`, { method: 'DELETE', headers: { 'x-portfolio-action': '1' } });
            } else {
                await fetch(`/api/manualassets/${deleteConfirmAsset._id}`, { method: 'DELETE', headers: { 'x-portfolio-action': '1' } });
            }
            fetchAssets();
        } catch (err) {
            console.error('Failed to delete:', err);
        } finally {
            setDeleteConfirmAsset(null);
        }
    };

    const formatCurrency = (n: number) =>
        new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n);

    const handleDateChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const newDate = e.target.value;
        const year = newDate.substring(0, 4);
        
        let newPrice = marketForm.price;
        if (form.assetType === 'GOLD' && HISTORICAL_GOLD_PRICES[year]) {
            newPrice = (HISTORICAL_GOLD_PRICES[year] / 10).toString();
        }
        
        setMarketForm({ ...marketForm, date: newDate, price: newPrice });
    };

    return (
        <div className={styles.page}>
            {deleteConfirmAsset && (
                <div className={layoutStyles.modalOverlay} onClick={() => setDeleteConfirmAsset(null)}>
                    <div className={layoutStyles.modalContent} onClick={e => e.stopPropagation()}>
                        <h3 className={layoutStyles.modalTitle}>Delete Asset</h3>
                        <p className={layoutStyles.modalDesc}>
                            Are you sure you want to delete <strong>{deleteConfirmAsset.name}</strong>? {deleteConfirmAsset.isMarket ? 'This will delete all associated transactions.' : 'This action cannot be undone.'}
                        </p>
                        <div className={layoutStyles.modalActions}>
                            <button className={layoutStyles.modalBtnCancel} onClick={() => setDeleteConfirmAsset(null)}>Cancel</button>
                            <button className={layoutStyles.modalBtnDanger} onClick={confirmDelete}>Delete</button>
                        </div>
                    </div>
                </div>
            )}

            <div className={styles.header}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <h2 className={styles.title}>Assets</h2>
                    <div className={isLiveRefreshing ? styles.liveBadgeFetching : styles.liveBadgeNew}>
                        {isLiveRefreshing ? (
                            <>
                                <span className={styles.pulseWrap}>
                                    <span className={styles.pulseRing} style={{ background: '#f59e0b', animation: 'none' }}></span>
                                    <span className={styles.pulseCore} style={{ background: '#f59e0b' }}></span>
                                </span>
                                Fetching live prices...
                            </>
                        ) : (
                            <>
                                <span className={styles.pulseWrap}>
                                    <span className={styles.pulseRing}></span>
                                    <span className={styles.pulseCore}></span>
                                </span>
                                Prices are live
                            </>
                        )}
                    </div>
                </div>
                <button className="btn-primary" onClick={() => { resetForm(); setShowModal(true); }}>
                    + Add Asset
                </button>
            </div>

            {/* Quick Search & Filter Toolbar */}
            {assets.length > 0 && (
                <div className={styles.toolbar}>
                    <div className={styles.searchBarWrapper}>
                        <div className={styles.searchIcon}>
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <circle cx="11" cy="11" r="8"></circle>
                                <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
                            </svg>
                        </div>
                        <input
                            type="text"
                            className={styles.searchInput}
                            placeholder="Quick search assets by name, scrip, type or profile... (e.g. HDFC, SGB, Sameer)"
                            value={pageSearchQuery}
                            onChange={(e) => setPageSearchQuery(e.target.value)}
                        />
                        {pageSearchQuery && (
                            <button
                                type="button"
                                className={styles.searchClearBtn}
                                onClick={() => setPageSearchQuery('')}
                                title="Clear search"
                            >
                                ✕
                            </button>
                        )}
                    </div>

                    <div className={styles.filterChips}>
                        {[
                            { id: 'ALL', label: 'All' },
                            { id: 'STOCK', label: 'Stocks & ETFs' },
                            { id: 'MUTUAL_FUND', label: 'Mutual Funds' },
                            { id: 'SGB', label: 'Gold & SGB' },
                            { id: 'FD', label: 'Fixed Deposits' },
                            { id: 'EPF_PPF', label: 'EPF / PPF' },
                            { id: 'NPS', label: 'NPS' },
                            { id: 'OTHER', label: 'Other' },
                        ].filter(chip => chip.id === 'ALL' || getCount(chip.id) > 0).map(chip => (
                            <button
                                key={chip.id}
                                type="button"
                                className={`${styles.filterChip} ${pageFilterType === chip.id ? styles.filterChipActive : ''}`}
                                onClick={() => setPageFilterType(chip.id)}
                            >
                                <span>{chip.label}</span>
                                <span className={styles.chipCount}>{getCount(chip.id)}</span>
                            </button>
                        ))}
                    </div>

                    {(pageSearchQuery || pageFilterType !== 'ALL') && (
                        <div className={styles.resultsMeta}>
                            <span>
                                Showing {filteredAssets.length} of {assets.length} assets
                                {pageSearchQuery && <span> matching <strong>"{pageSearchQuery}"</strong></span>}
                            </span>
                            <button
                                type="button"
                                style={{ background: 'none', border: 'none', color: 'var(--accent-primary, #3b82f6)', cursor: 'pointer', fontSize: '12px', fontWeight: 600 }}
                                onClick={() => { setPageSearchQuery(''); setPageFilterType('ALL'); }}
                            >
                                Reset filters
                            </button>
                        </div>
                    )}
                </div>
            )}

            {loading ? (
                <p className={styles.loading}>Loading...</p>
            ) : assets.length === 0 ? (
                <p className={styles.empty}>No assets yet. Add stocks, mutual funds, FDs, and more.</p>
            ) : filteredAssets.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '48px 24px', background: 'var(--bg-card, rgba(255,255,255,0.03))', borderRadius: '16px', border: '1px dashed var(--border-subtle)' }}>
                    <p style={{ color: 'var(--text-primary)', fontSize: '15px', fontWeight: 500, marginBottom: '8px' }}>
                        No assets found matching "{pageSearchQuery}"
                    </p>
                    <p style={{ color: 'var(--text-muted)', fontSize: '13px', marginBottom: '16px' }}>
                        Try searching with a different keyword or clear your filters.
                    </p>
                    <button
                        type="button"
                        className="btn-secondary"
                        style={{ fontSize: '13px', padding: '8px 16px' }}
                        onClick={() => { setPageSearchQuery(''); setPageFilterType('ALL'); }}
                    >
                        Clear Search & Filters
                    </button>
                </div>
            ) : (
                <motion.div layout className={styles.grid}>
                    <AnimatePresence mode="popLayout">
                        {filteredAssets.map((asset) => {
                            const returns = asset.currentValue - asset.totalInvested;
                            const returnsPercent = asset.totalInvested > 0
                                ? ((returns / asset.totalInvested) * 100).toFixed(1)
                                : '0';

                            return (
                                <motion.div
                                    layout
                                    initial={{ opacity: 0, scale: 0.96 }}
                                    animate={{ opacity: 1, scale: 1 }}
                                    exit={{ opacity: 0, scale: 0.96 }}
                                    transition={{ duration: 0.2 }}
                                    key={asset._id}
                                    className={`glass-card ${styles.card}`}
                                >
                                    <div className={styles.cardHeader}>
                                        <span className={styles.assetBadge}>
                                            <span className={styles.assetBadgeDot} style={{ background: asset.assetType === 'MUTUAL_FUND' ? '#5b9bf7' : (asset.assetType === 'STOCK' || asset.assetType === 'ETF') ? '#8b7cf6' : '#2dd4a7' }}></span>
                                            {asset.assetType === 'MUTUAL_FUND' ? 'Mutual Fund' : asset.assetType === 'EPF' ? 'EPF' : asset.assetType === 'PPF' ? 'PPF' : asset.assetType === 'FD' ? 'FD' : asset.assetType === 'SGB' ? 'SGB' : asset.assetType.charAt(0) + asset.assetType.slice(1).toLowerCase()}
                                        </span>
                                        <span className={styles.profileBadge}>{asset.profile}</span>
                                    </div>

                                    <h3 className={styles.assetName}>{asset.name}</h3>

                                    <div className={styles.valueRow}>
                                        <span className={styles.currentValue}>{formatCurrency(asset.currentValue)}</span>
                                        <span className={returns >= 0 ? styles.gainBadge : styles.lossBadge}>
                                            {returns >= 0 ? '▲' : '▼'} {Math.abs(parseFloat(returnsPercent))}%
                                        </span>
                                    </div>

                                    <div className={styles.details}>
                                        {asset.assetType === 'GOLD' && asset.quantity && (
                                            <div className={styles.detailRow}>
                                                <span>Weight</span>
                                                <span style={{ fontWeight: 600 }}>{asset.quantity} grams</span>
                                            </div>
                                        )}
                                        {asset.assetType === 'GOLD' && asset.price && (
                                            <div className={styles.detailRow}>
                                                <span>Purchase Rate</span>
                                                <span>{formatCurrency(asset.price)}/g</span>
                                            </div>
                                        )}
                                        {asset.assetType === 'GOLD' && liveMetalsPrice.gold && (
                                            <div className={styles.detailRow}>
                                                <span>Live Rate (24K)</span>
                                                <span style={{ color: '#10b981', fontWeight: 600 }}>{formatCurrency(liveMetalsPrice.gold)}/g</span>
                                            </div>
                                        )}
                                        <div className={styles.detailRow}>
                                            <span>Invested</span>
                                            <span>{formatCurrency(asset.totalInvested)}</span>
                                        </div>
                                        <div className={styles.detailRow}>
                                            <span>Returns</span>
                                            <span className={returns >= 0 ? styles.gainBadge : styles.lossBadge}>{returns >= 0 ? '▲ ' : '▼ '}{formatCurrency(Math.abs(returns))}</span>
                                        </div>
                                        {asset.interestRate > 0 && asset.assetType !== 'ULIP' && (
                                            <div className={styles.detailRow}>
                                                <span>Interest Rate</span>
                                                <span>{asset.interestRate}%</span>
                                            </div>
                                        )}
                                        {asset.lifeCover && asset.lifeCover > 0 && asset.assetType === 'ULIP' ? (
                                            <div className={styles.detailRow}>
                                                <span>Life Cover</span>
                                                <span>{formatCurrency(asset.lifeCover)}</span>
                                            </div>
                                        ) : null}
                                        {asset.maturityDate && (
                                            <div className={styles.detailRow}>
                                                <span>Maturity</span>
                                                <span>{new Date(asset.maturityDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}</span>
                                            </div>
                                        )}
                                    </div>
                                    <div className={styles.cardActions}>
                                        <button className="btn-secondary" onClick={() => handleEdit(asset)}>
                                            Edit
                                        </button>
                                        <button className={styles.deleteBtn} onClick={() => handleDelete(asset)}>
                                            Delete
                                        </button>
                                    </div>
                                </motion.div>
                            );
                        })}
                    </AnimatePresence>
                </motion.div>
            )}

            {showModal && (
                <div className={styles.overlay} onClick={() => { setShowModal(false); resetForm(); }}>
                    <div className={styles.newCard} onClick={(e) => e.stopPropagation()}>
                        <div className={styles.newCardHeader}>
                            <h1>
                                {editingId ? 'Update Asset' : 'Add Asset'}
                                <span>{editingId ? 'edit' : 'new'}</span>
                            </h1>
                        </div>

                        {/* Profile row */}
                        <div className={styles.profileRow} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1.75rem', paddingTop: '0.25rem' }}>
                            <span className={styles.profileLabel} style={{ fontSize: '0.9rem', fontWeight: 500 }}>Profile</span>
                            <div style={{ minWidth: '120px' }}>
                                <Select 
                                    value={isMarketType ? marketForm.profile : form.profile} 
                                    onChange={(value) => {
                                        if (isMarketType) {
                                            setMarketForm({ ...marketForm, profile: value });
                                            if (editingId) {
                                                fetchSipForInstrument(editingId, value);
                                            }
                                        } else {
                                            setForm({ ...form, profile: value });
                                        }
                                    }}
                                    options={profileOptions}
                                />
                            </div>
                        </div>

                        {/* Stock pills (Asset Type Tabs) */}
                        {!editingId && (
                            <div className={styles.stockPills}>
                                {['STOCK', 'MUTUAL_FUND', 'FD', 'EPF', 'PPF', 'NPS', 'SGB', 'GOLD', 'SILVER', 'ULIP'].map((t) => (
                                    <span
                                        key={t}
                                        className={`${styles.pill} ${form.assetType === t ? styles.pillHighlight : ''}`}
                                        onClick={() => {
                                            setForm({ ...form, assetType: t });
                                            setSearchQuery('');
                                            setSelectedInstrument(null);
                                            setSearchResults([]);
                                            setMarketForm(prev => ({ ...prev, price: '' }));
                                        }}
                                    >
                                        {t === 'MUTUAL_FUND' ? 'MF' : t}
                                    </span>
                                ))}
                            </div>
                        )}

                        {/* ========== MARKET ASSET FORM (Stock / MF / SGB / Gold) ========== */}
                        {isMarketType ? (
                            <form onSubmit={handleMarketSubmit}>
                                {['GOLD', 'SILVER'].includes(form.assetType) ? (
                                    <div className={styles.selectedBadge} style={{ marginBottom: '1rem', borderRadius: '12px', background: 'var(--bg-card-hover, rgba(255,255,255,0.02))', border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', padding: '12px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                        <div>
                                            <div style={{ fontWeight: 600, fontSize: '14px', color: 'var(--text-primary)' }}>✓ Physical {form.assetType === 'GOLD' ? 'Gold (24K)' : 'Silver'}</div>
                                            <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>
                                                Historical purchase cost basis remains fixed. Value tracks live market rates.
                                            </div>
                                        </div>
                                        {form.assetType === 'GOLD' && liveMetalsPrice.gold && (
                                            <div style={{ textAlign: 'right' }}>
                                                <div style={{ fontSize: '10px', textTransform: 'uppercase', letterSpacing: '0.5px', color: 'var(--text-muted)' }}>Live 24K Rate</div>
                                                <div style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-primary)' }}>₹{liveMetalsPrice.gold.toLocaleString('en-IN')}/g</div>
                                            </div>
                                        )}
                                        {form.assetType === 'SILVER' && liveMetalsPrice.silver && (
                                            <div style={{ textAlign: 'right' }}>
                                                <div style={{ fontSize: '10px', textTransform: 'uppercase', letterSpacing: '0.5px', opacity: 0.8 }}>Live Spot Rate</div>
                                                <div style={{ fontSize: '14px', fontWeight: 700 }}>₹{liveMetalsPrice.silver.toLocaleString('en-IN')}/g</div>
                                            </div>
                                        )}
                                    </div>
                                ) : (
                                    <>
                                        <div className={styles.searchSection} ref={searchRef}>
                                            <span className={styles.searchLabel}>Search {form.assetType === 'STOCK' ? 'Stock' : form.assetType === 'MUTUAL_FUND' ? 'Mutual Fund' : form.assetType === 'NPS' ? 'NPS Scheme' : 'SGB'}</span>
                                            <div className={styles.searchWrapper}>
                                                <input
                                                    type="text"
                                                    placeholder={form.assetType === 'STOCK' ? 'e.g. Reliance, HDFC Bank...' : form.assetType === 'MUTUAL_FUND' ? 'e.g. Parag Parikh, Motilal Oswal...' : form.assetType === 'NPS' ? 'e.g. SBI Pension Fund...' : 'e.g. SGB 2020-21, Aug 2028, Series IV...'}
                                                    value={searchQuery}
                                                    onChange={(e) => handleSearchInput(e.target.value)}
                                                    autoComplete="off"
                                                />
                                                <span className={styles.searchIcon}>⌕</span>
                                            </div>
                                            {searchLoading && <div className={styles.searchHint}>Searching...</div>}

                                            {showDropdown && searchResults.length > 0 && (
                                                <div className={styles.dropdown} style={{ marginTop: '0.5rem', borderRadius: '16px' }}>
                                                    {searchResults.map((r, i) => (
                                                        <button
                                                            key={i}
                                                            type="button"
                                                            className={styles.dropdownItem}
                                                            onClick={() => handleSelectInstrument(r)}
                                                        >
                                                            <span className={styles.dropdownName}>{r.name}</span>
                                                            <span className={styles.dropdownTicker}>{r.symbol}</span>
                                                        </button>
                                                    ))}
                                                </div>
                                            )}

                                            {showDropdown && searchResults.length === 0 && searchQuery.length >= 2 && !searchLoading && (
                                                <div className={styles.dropdown} style={{ marginTop: '0.5rem', borderRadius: '16px' }}>
                                                    <div className={styles.dropdownEmpty}>No results found</div>
                                                </div>
                                            )}
                                        </div>

                                        {selectedInstrument && (
                                            <div className={styles.selectedBadge} style={{ marginBottom: '1rem', borderRadius: '40px', background: '#f2f7ff', border: '1px solid #1a5cff', color: '#1a5cff' }}>
                                                ✓ {selectedInstrument.name}
                                                {selectedInstrument.symbol && <span className={styles.selectedTicker}>{selectedInstrument.symbol}</span>}
                                            </div>
                                        )}
                                    </>
                                )}

                                <div className={styles.formGrid}>
                                    <div className={styles.fieldGroup}>
                                        <label>{form.assetType === 'GOLD' ? 'Purchase Date' : 'Date'}</label>
                                        <input type="date" className={styles.inputField} value={marketForm.date} onChange={handleDateChange} required />
                                    </div>

                                    <div className={styles.fieldGroup}>
                                        <label>{['SGB', 'GOLD', 'SILVER'].includes(form.assetType) ? 'Quantity (in Grams)' : 'Quantity'}</label>
                                        <input type="number" className={styles.inputField} placeholder="0" step="any" value={marketForm.quantity} onChange={(e) => setMarketForm({ ...marketForm, quantity: e.target.value })} required />
                                    </div>

                                    <div className={styles.fieldGroup}>
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', marginBottom: '8px' }}>
                                            <label style={{ marginBottom: 0 }}>{['SGB', 'GOLD'].includes(form.assetType) ? 'Purchase Price (₹/g)' : form.assetType === 'SILVER' ? 'Purchase Price (₹/g)' : 'Price per unit (₹)'}</label>
                                            {form.assetType === 'GOLD' && liveMetalsPrice.gold && (
                                                <span style={{ fontSize: '11px', color: '#10b981', fontWeight: 600 }}>Live 24K Rate: ₹{liveMetalsPrice.gold.toLocaleString('en-IN')}/g</span>
                                            )}
                                            {form.assetType === 'SGB' && selectedInstrument?.currentPrice && (
                                                <span style={{ fontSize: '11px', color: '#10b981', fontWeight: 600 }}>Live Rate: ₹{selectedInstrument.currentPrice.toLocaleString('en-IN')}/g</span>
                                            )}
                                        </div>
                                        <div className={styles.inputWithSymbol}>
                                            <span className={styles.symbol}>₹</span>
                                            <input type="number" className={styles.inputField} placeholder="0" step="any" value={marketForm.price} onChange={(e) => setMarketForm({ ...marketForm, price: e.target.value })} required />
                                        </div>
                                    </div>

                                    {form.assetType !== 'NPS' && (
                                        <div className={styles.fieldGroup}>
                                            <label>Fees / Charges (₹)</label>
                                            <div className={styles.inputWithSymbol}>
                                                <span className={styles.symbol}>₹</span>
                                                <input type="number" className={styles.inputField} placeholder="0" step="any" value={marketForm.fees} onChange={(e) => setMarketForm({ ...marketForm, fees: e.target.value })} />
                                            </div>
                                        </div>
                                    )}
                                </div>

                                {/* Live Breakdown Preview for Gold */}
                                {form.assetType === 'GOLD' && parseFloat(marketForm.quantity) > 0 && parseFloat(marketForm.price) > 0 && (
                                    <div style={{ marginTop: '1.5rem', padding: '16px', background: 'var(--bg-card-hover, rgba(255,255,255,0.02))', borderRadius: '12px', border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))' }}>
                                        <div style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '12px' }}>Summary Preview</div>
                                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '12px', fontSize: '13px' }}>
                                            <div>
                                                <span style={{ color: 'var(--text-muted)' }}>Invested: </span>
                                                <strong style={{ color: 'var(--text-primary)' }}>₹{((parseFloat(marketForm.quantity) * parseFloat(marketForm.price)) + parseFloat(marketForm.fees || '0')).toLocaleString('en-IN')}</strong>
                                            </div>
                                            {liveMetalsPrice.gold && (
                                                <>
                                                    <div>
                                                        <span style={{ color: 'var(--text-muted)' }}>Current Value: </span>
                                                        <strong style={{ color: 'var(--text-primary)' }}>₹{(parseFloat(marketForm.quantity) * liveMetalsPrice.gold).toLocaleString('en-IN')}</strong>
                                                    </div>
                                                    <div>
                                                        <span style={{ color: 'var(--text-muted)' }}>Est. P&L: </span>
                                                        {(() => {
                                                            const invested = (parseFloat(marketForm.quantity) * parseFloat(marketForm.price)) + parseFloat(marketForm.fees || '0');
                                                            const curVal = parseFloat(marketForm.quantity) * liveMetalsPrice.gold!;
                                                            const pnl = curVal - invested;
                                                            const pnlPct = invested > 0 ? (pnl / invested) * 100 : 0;
                                                            return (
                                                                <strong style={{ color: pnl >= 0 ? '#10b981' : '#ef4444' }}>
                                                                    {pnl >= 0 ? '+' : ''}₹{Math.round(pnl).toLocaleString('en-IN')} ({pnlPct >= 0 ? '+' : ''}{pnlPct.toFixed(1)}%)
                                                                </strong>
                                                            );
                                                        })()}
                                                    </div>
                                                </>
                                            )}
                                        </div>
                                    </div>
                                )}

                                {['MUTUAL_FUND', 'STOCK', 'GOLD', 'ETF'].includes(form.assetType) && editingId && (
                                    <div style={{ marginTop: '24px', padding: '16px', background: 'var(--bg-secondary, rgba(255,255,255,0.02))', borderRadius: '12px', border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))' }}>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                                            <h4 style={{ margin: 0, fontSize: '14px', color: 'var(--text-primary)' }}>Automated SIP</h4>
                                            {hasActiveSip && nextSipDate && (
                                                <span style={{ fontSize: '11px', color: '#10b981', fontWeight: 600 }}>
                                                    Next: {new Date(nextSipDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' })}
                                                </span>
                                            )}
                                        </div>
                                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                                            <div className={styles.fieldGroup}>
                                                <label>Amount (₹)</label>
                                                <input type="number" className={styles.inputField} value={sipForm.amount} onChange={e => setSipForm({...sipForm, amount: e.target.value})} placeholder="e.g. 5000" />
                                            </div>
                                            <div className={styles.fieldGroup}>
                                                <label>Date of Month (1-28)</label>
                                                <input type="number" className={styles.inputField} value={sipForm.dateOfMonth} onChange={e => setSipForm({...sipForm, dateOfMonth: e.target.value})} min="1" max="28" placeholder="e.g. 5" />
                                            </div>
                                        </div>
                                        <div style={{ display: 'flex', gap: '8px', marginTop: '16px' }}>
                                            <button type="button" onClick={handleSaveSip} className={`${styles.btnAction} ${styles.btnPrimaryAction}`} disabled={loadingSip} style={{ flex: 1, padding: '8px', fontSize: '13px' }}>{loadingSip ? 'Saving...' : hasActiveSip ? 'Update SIP' : 'Setup SIP'}</button>
                                            {hasActiveSip && (
                                                <button type="button" onClick={handleCancelSip} className={`${styles.btnAction} ${styles.btnOutlineAction}`} disabled={loadingSip} style={{ flex: 1, borderColor: '#ef4444', color: '#ef4444', padding: '8px', fontSize: '13px' }}>Stop SIP</button>
                                            )}
                                        </div>
                                        {sipStatus && <div style={{ color: sipStatus.isError ? '#ef4444' : '#10b981', fontSize: '12px', marginTop: '12px', textAlign: 'center' }}>{sipStatus.msg}</div>}
                                    </div>
                                )}

                                <div className={styles.actionRow}>
                                    <button type="button" className={`${styles.btnAction} ${styles.btnOutlineAction}`} onClick={() => { setShowModal(false); resetForm(); }}>Cancel</button>
                                    <button type="submit" className={`${styles.btnAction} ${styles.btnPrimaryAction}`} disabled={submitting}>
                                        {submitting ? 'Saving...' : editingId ? 'Update Holding' : 'Add to Portfolio'}
                                    </button>
                                </div>
                            </form>
                        ) : (
                            /* ========== MANUAL ASSET FORM (FD/EPF/etc) ========== */
                            <form onSubmit={handleManualSubmit}>
                                <div className={styles.searchSection}>
                                    <span className={styles.searchLabel}>Name</span>
                                    <div className={styles.searchWrapper}>
                                        <input
                                            type="text"
                                            placeholder="e.g. SBI FD - 7.1%"
                                            value={form.name}
                                            onChange={(e) => setForm({ ...form, name: e.target.value })}
                                            required
                                        />
                                        <span className={styles.searchIcon}>⌕</span>
                                    </div>
                                </div>
                                <div className={styles.formGrid}>
                                    <div className={styles.fieldGroup}>
                                        <label>Current Value (₹)</label>
                                        <div className={styles.inputWithSymbol}>
                                            <span className={styles.symbol}>₹</span>
                                            <input type="number" className={styles.inputField} placeholder="0" step="any" value={form.currentValue} onChange={(e) => setForm({ ...form, currentValue: e.target.value })} required />
                                        </div>
                                    </div>

                                    <div className={styles.fieldGroup}>
                                        <label>Total Invested (₹)</label>
                                        <div className={styles.inputWithSymbol}>
                                            <span className={styles.symbol}>₹</span>
                                            <input type="number" className={styles.inputField} placeholder="0" step="any" value={form.totalInvested} onChange={(e) => setForm({ ...form, totalInvested: e.target.value })} required />
                                        </div>
                                    </div>

                                    {form.assetType !== 'ULIP' ? (
                                        <div className={styles.fieldGroup}>
                                            <label>Interest Rate (%)</label>
                                            <div className={styles.inputWithSymbol}>
                                                <span className={styles.symbol}>%</span>
                                                <input type="number" className={styles.inputField} placeholder="0" step="any" value={form.interestRate} onChange={(e) => setForm({ ...form, interestRate: e.target.value })} />
                                            </div>
                                        </div>
                                    ) : (
                                        <div className={styles.fieldGroup}>
                                            <label>Life Cover (₹)</label>
                                            <div className={styles.inputWithSymbol}>
                                                <span className={styles.symbol}>₹</span>
                                                <input type="number" className={styles.inputField} placeholder="0" step="any" value={form.lifeCover} onChange={(e) => setForm({ ...form, lifeCover: e.target.value })} />
                                            </div>
                                        </div>
                                    )}
                                    <div className={styles.fieldGroup}>
                                        <label>Maturity Date</label>
                                        <input type="date" className={styles.inputField} value={form.maturityDate} onChange={(e) => setForm({ ...form, maturityDate: e.target.value })} />
                                    </div>
                                </div>

                                <div className={styles.actionRow}>
                                    <button type="button" className={`${styles.btnAction} ${styles.btnOutlineAction}`} onClick={() => { setShowModal(false); resetForm(); }}>Cancel</button>
                                    <button type="submit" className={`${styles.btnAction} ${styles.btnPrimaryAction}`}>
                                        {submitting ? 'Saving...' : editingId ? 'Update' : 'Add Asset'}
                                    </button>
                                </div>
                            </form>
                        )}
                        <div style={{ marginTop: '1.2rem', fontSize: '0.65rem', color: '#8ba0bc', textAlign: 'right', paddingTop: '0.8rem', letterSpacing: '0.01em' }}>
                            <span>all fields are editable · click to adjust</span>
                        </div>
                    </div>
                </div>
            )}

            <AnimatePresence>
                {(formSuccess || formError) && (
                    <motion.div
                        initial={{ opacity: 0, y: 50, scale: 0.9, x: '-50%' }}
                        animate={{ opacity: 1, y: 0, scale: 1, x: '-50%' }}
                        exit={{ opacity: 0, y: 20, scale: 0.9, x: '-50%' }}
                        transition={{ type: "spring", bounce: 0.4, duration: 0.6 }}
                        className={styles.toast}
                        style={{
                            background: formError ? '#f87171' : '#34d399',
                            color: formError ? '#fff' : '#0A0F1C',
                        }}
                    >
                        {formError || formSuccess}
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
}
