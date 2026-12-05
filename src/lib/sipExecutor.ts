import mongoose from 'mongoose';
import SIP from '@/models/SIP';
import Instrument from '@/models/Instrument';
import Transaction from '@/models/Transaction';
import { refreshAllPrices } from '@/lib/prices';

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const MAX_CATCHUP_MONTHS = 24;

export interface SIPExecutionResult {
    executed: number;
    sipsProcessed: number;
    pending: number;
    errors: string[];
}

function getISTParts(date: Date = new Date()) {
    const shifted = new Date(date.getTime() + IST_OFFSET_MS);
    return {
        year: shifted.getUTCFullYear(),
        month: shifted.getUTCMonth(),
        day: shifted.getUTCDate(),
    };
}

function makeISTDate(
    year: number,
    month: number,
    day: number,
    hour = 0,
    minute = 0,
    second = 0,
    ms = 0
): Date {
    return new Date(Date.UTC(year, month, day, hour, minute, second, ms) - IST_OFFSET_MS);
}

export function getEndOfTodayIST(now: Date = new Date()): Date {
    const { year, month, day } = getISTParts(now);
    return makeISTDate(year, month, day, 23, 59, 59, 999);
}

/**
 * Compute the first execution date in IST (00:00:00 IST) for a newly saved SIP.
 * If dateOfMonth has already arrived or passed today in IST, schedules for next month.
 */
export function computeNextSipDate(dateOfMonth: number, now: Date = new Date()): Date {
    const safeDay = Math.min(28, Math.max(1, Math.floor(dateOfMonth)));
    const { year, month, day } = getISTParts(now);
    const targetMonth = safeDay <= day ? month + 1 : month;
    return makeISTDate(year, targetMonth, safeDay, 0, 0, 0, 0);
}

function advanceSipMonth(currentNextDate: Date, dateOfMonth: number): Date {
    const { year, month } = getISTParts(currentNextDate);
    const safeDay = Math.min(28, Math.max(1, Math.floor(dateOfMonth)));
    return makeISTDate(year, month + 1, safeDay, 0, 0, 0, 0);
}

interface PopulatedInstrument {
    _id: mongoose.Types.ObjectId;
    name?: string;
    currentPrice?: number;
    priceLastUpdated?: Date | null;
}

function isPopulatedInstrument(inst: unknown): inst is PopulatedInstrument {
    return typeof inst === 'object' && inst !== null && '_id' in inst;
}

/**
 * Execute all active SIPs whose nextExecutionDate is on or before end of today (IST).
 * Uses atomic findOneAndUpdate per installment so concurrent cron/dashboard calls
 * never create duplicate transactions, and catches up missed monthly installments.
 */
export async function executeDueSIPs(options?: {
    userId?: string;
    refreshStalePrices?: boolean;
}): Promise<SIPExecutionResult> {
    const endOfTodayIST = getEndOfTodayIST();
    const query: Record<string, unknown> = {
        status: 'ACTIVE',
        nextExecutionDate: { $lte: endOfTodayIST },
    };

    if (options?.userId) {
        query.userId = new mongoose.Types.ObjectId(options.userId);
    }

    const dueSips = await SIP.find(query).populate('instrumentId');
    const result: SIPExecutionResult = {
        executed: 0,
        sipsProcessed: 0,
        pending: 0,
        errors: [],
    };

    if (dueSips.length === 0) {
        return result;
    }

    // Optionally refresh prices for due SIP instruments if they are missing or stale (> 12h)
    if (options?.refreshStalePrices) {
        const twelveHoursAgo = Date.now() - 12 * 60 * 60 * 1000;
        const staleInstrumentIds = Array.from(
            new Set(
                dueSips
                    .map(s => s.instrumentId)
                    .filter(
                        (inst): inst is PopulatedInstrument =>
                            isPopulatedInstrument(inst) &&
                            (!inst.currentPrice ||
                                inst.currentPrice <= 0 ||
                                !inst.priceLastUpdated ||
                                new Date(inst.priceLastUpdated).getTime() < twelveHoursAgo)
                    )
                    .map(inst => inst._id.toString())
            )
        );
        if (staleInstrumentIds.length > 0) {
            try {
                await refreshAllPrices(staleInstrumentIds);
            } catch (err) {
                const msg = err instanceof Error ? err.message : String(err);
                console.warn('SIP pre-execution price refresh failed:', msg);
            }
        }
    }

    for (const sip of dueSips) {
        try {
            const instRef = sip.instrumentId;
            if (!isPopulatedInstrument(instRef)) {
                result.pending++;
                result.errors.push(`SIP ${sip._id}: missing instrument`);
                continue;
            }

            // Re-fetch instrument to ensure latest price after any refresh
            let instrument = await Instrument.findById(instRef._id);
            if (!instrument || !instrument.currentPrice || instrument.currentPrice <= 0) {
                try {
                    await refreshAllPrices([instRef._id.toString()]);
                    instrument = await Instrument.findById(instRef._id);
                } catch {
                    // handled below
                }
            }

            if (!instrument || !instrument.currentPrice || instrument.currentPrice <= 0) {
                result.pending++;
                result.errors.push(`SIP ${sip._id} (${instRef.name || instRef._id}): no valid price`);
                continue;
            }

            if (!sip.amount || sip.amount <= 0) {
                result.pending++;
                result.errors.push(`SIP ${sip._id}: invalid amount`);
                continue;
            }

            const price = instrument.currentPrice;
            const quantity = sip.amount / price;
            let currentNextDate = new Date(sip.nextExecutionDate);
            let sipExecutedCount = 0;

            for (let i = 0; i < MAX_CATCHUP_MONTHS && currentNextDate <= endOfTodayIST; i++) {
                const newNextDate = advanceSipMonth(currentNextDate, sip.dateOfMonth);

                // Atomic claim prevents duplicate execution across concurrent callers
                const claimed = await SIP.findOneAndUpdate(
                    {
                        _id: sip._id,
                        status: 'ACTIVE',
                        nextExecutionDate: currentNextDate,
                    },
                    { $set: { nextExecutionDate: newNextDate } },
                    { new: false }
                );

                if (!claimed) {
                    break;
                }

                const { year, month, day } = getISTParts(currentNextDate);
                const txDate = makeISTDate(year, month, day, 12, 0, 0, 0);

                try {
                    await Transaction.create({
                        userId: sip.userId,
                        profile: sip.profile,
                        instrumentId: instrument._id,
                        type: 'BUY',
                        date: txDate,
                        quantity,
                        price,
                        fees: 0,
                        notes: 'Automated SIP Execution',
                    });
                } catch (txErr) {
                    // Roll back nextExecutionDate if Transaction creation failed
                    await SIP.updateOne(
                        { _id: sip._id, nextExecutionDate: newNextDate },
                        { $set: { nextExecutionDate: currentNextDate } }
                    );
                    throw txErr;
                }

                sipExecutedCount++;
                result.executed++;
                currentNextDate = newNextDate;
            }

            if (sipExecutedCount > 0) {
                result.sipsProcessed++;
            }
        } catch (err) {
            result.pending++;
            const msg = err instanceof Error ? err.message : 'execution failed';
            result.errors.push(`SIP ${sip._id}: ${msg}`);
            console.error(`Failed executing SIP ${sip._id}:`, err);
        }
    }

    return result;
}

