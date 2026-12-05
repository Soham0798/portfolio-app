

export interface PriceResult {
    currentPrice: number;
    previousClose: number;
}

export async function fetchYahooPrice(ticker: string): Promise<PriceResult | null> {
    try {
        const res = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?interval=1d&range=2d`, {
            headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
            },
            signal: AbortSignal.timeout(8000),
        });
        
        if (!res.ok) {
            console.warn(`No price data for ${ticker}: ${res.status}`);
            return null;
        }

        const data = await res.json();
        const result = data.chart?.result?.[0]?.meta;

        if (!result || !result.regularMarketPrice) {
            console.warn(`No price data for ${ticker}`);
            return null;
        }

        return {
            currentPrice: result.regularMarketPrice,
            previousClose: result.chartPreviousClose || result.regularMarketPrice,
        };
    } catch (error: any) {
        console.error(`Yahoo fetch failed for ${ticker}:`, error.message);
        return null;
    }
}

/**
 * Shared bounded-concurrency batch fetcher to avoid hammering upstream price APIs
 * while staying well within Vercel's 60s function limit.
 */
export async function fetchBatch<T>(
    keys: string[],
    fetcher: (key: string) => Promise<T | null>,
    batchSize = 6,
    delayMs = 100
): Promise<Map<string, T>> {
    const results = new Map<string, T>();
    const uniqueKeys = Array.from(new Set(keys));

    for (let i = 0; i < uniqueKeys.length; i += batchSize) {
        const batch = uniqueKeys.slice(i, i + batchSize);
        const settled = await Promise.allSettled(
            batch.map(async (key) => ({ key, value: await fetcher(key) }))
        );
        for (const item of settled) {
            if (item.status === 'fulfilled' && item.value.value !== null) {
                results.set(item.value.key, item.value.value);
            }
        }
        if (delayMs > 0 && i + batchSize < uniqueKeys.length) {
            await new Promise(resolve => setTimeout(resolve, delayMs));
        }
    }

    return results;
}

export async function fetchYahooPrices(
    tickers: string[]
): Promise<Map<string, PriceResult>> {
    return fetchBatch(tickers, fetchYahooPrice, 8, 100);
}
