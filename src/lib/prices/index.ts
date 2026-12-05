import Instrument from '@/models/Instrument';
import { fetchYahooPrices, PriceResult } from './yahoo';
import { fetchMutualFundNAVs } from './amfi';
import { fetchNPSNavs } from './nps';
import { fetchGoldPriceINR, fetchSilverPriceINR } from './gold';
import { fetchAllNSESGBPrices } from './sgb';

export interface RefreshResult {
    updated: number;
    failed: number;
    errors: string[];
}

export async function refreshAllPrices(instrumentIds?: string[]): Promise<RefreshResult> {
    // Note: No userId filter here. This is intentional. The nightly cron
    // refreshes prices for ALL users' active instruments in a single pass.
    // Instruments share price data, so a global update is the correct behaviour.
    const query: any = { isActive: true };
    if (instrumentIds && instrumentIds.length > 0) {
        query._id = { $in: instrumentIds };
    }
    const instruments = await Instrument.find(query);
    const result: RefreshResult = { updated: 0, failed: 0, errors: [] };

    const stocks: typeof instruments = [];
    const mutualFunds: typeof instruments = [];
    const npsSchemes: typeof instruments = [];
    const goldInstruments: typeof instruments = [];
    const silverInstruments: typeof instruments = [];
    const sgbInstruments: typeof instruments = [];

    for (const inst of instruments) {
        switch (inst.assetType) {
            case 'STOCK':
            case 'ETF':
                stocks.push(inst);
                break;
            case 'SGB':
                sgbInstruments.push(inst);
                break;
            case 'MUTUAL_FUND':
                mutualFunds.push(inst);
                break;
            case 'NPS':
                npsSchemes.push(inst);
                break;
            case 'GOLD':
                goldInstruments.push(inst);
                break;
            case 'SILVER':
                silverInstruments.push(inst);
                break;
        }
    }

    const [
        stockPricesRes,
        mfNavsRes,
        npsNavsRes,
        goldPriceRes,
        silverPriceRes,
        nseSgbPricesRes,
    ] = await Promise.allSettled([
        stocks.length > 0 ? fetchYahooPrices(stocks.map(s => s.tickerSymbol)) : Promise.resolve(new Map<string, PriceResult>()),
        mutualFunds.length > 0 ? fetchMutualFundNAVs(mutualFunds.map(m => m.tickerSymbol)) : Promise.resolve(new Map<string, PriceResult>()),
        npsSchemes.length > 0 ? fetchNPSNavs(npsSchemes.map(n => n.tickerSymbol)) : Promise.resolve(new Map<string, PriceResult>()),
        (goldInstruments.length > 0 || sgbInstruments.length > 0) ? fetchGoldPriceINR() : Promise.resolve(null),
        silverInstruments.length > 0 ? fetchSilverPriceINR() : Promise.resolve(null),
        sgbInstruments.length > 0 ? fetchAllNSESGBPrices() : Promise.resolve(new Map<string, PriceResult>()),
    ]);

    const stockPrices = stockPricesRes.status === 'fulfilled' ? stockPricesRes.value : new Map<string, PriceResult>();
    const mfNavs = mfNavsRes.status === 'fulfilled' ? mfNavsRes.value : new Map<string, PriceResult>();
    const npsNavs = npsNavsRes.status === 'fulfilled' ? npsNavsRes.value : new Map<string, PriceResult>();
    const goldPrice = goldPriceRes.status === 'fulfilled' ? goldPriceRes.value : null;
    const silverPrice = silverPriceRes.status === 'fulfilled' ? silverPriceRes.value : null;
    const nseSgbPrices = nseSgbPricesRes.status === 'fulfilled' ? nseSgbPricesRes.value : new Map<string, PriceResult>();

    const bulkOps: any[] = [];
    const now = new Date();

    const queueUpdate = (inst: any, price: PriceResult | null | undefined, failLabel: string) => {
        if (price && price.currentPrice > 0) {
            bulkOps.push({
                updateOne: {
                    filter: { _id: inst._id },
                    update: {
                        $set: {
                            previousClose: price.previousClose,
                            currentPrice: price.currentPrice,
                            priceLastUpdated: now,
                        },
                    },
                },
            });
            result.updated++;
        } else {
            result.failed++;
            result.errors.push(failLabel);
        }
    };

    for (const inst of stocks) {
        queueUpdate(inst, stockPrices.get(inst.tickerSymbol), `${inst.tickerSymbol}: no price data`);
    }
    for (const inst of mutualFunds) {
        queueUpdate(inst, mfNavs.get(inst.tickerSymbol), `MF ${inst.tickerSymbol}: no NAV data`);
    }
    for (const inst of npsSchemes) {
        queueUpdate(inst, npsNavs.get(inst.tickerSymbol), `NPS ${inst.tickerSymbol}: no NAV data`);
    }
    for (const inst of goldInstruments) {
        queueUpdate(inst, goldPrice, 'Gold: failed to fetch price');
    }
    for (const inst of silverInstruments) {
        queueUpdate(inst, silverPrice, 'Silver: failed to fetch price');
    }
    for (const inst of sgbInstruments) {
        const price = nseSgbPrices.get(inst.tickerSymbol) || goldPrice;
        queueUpdate(inst, price, `SGB ${inst.name}: no price data`);
    }

    if (bulkOps.length > 0) {
        await Instrument.bulkWrite(bulkOps, { ordered: false });
    }

    console.log(`Price refresh complete: ${result.updated} updated, ${result.failed} failed`);
    return result;
}
