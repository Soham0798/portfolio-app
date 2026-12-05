import { NextRequest, NextResponse } from 'next/server';
import dbConnect from '@/lib/db';
import SIP from '@/models/SIP';
import Instrument from '@/models/Instrument';
import { PROFILES } from '@/models/Transaction';
import { getCurrentUser } from '@/lib/auth';
import { computeNextSipDate } from '@/lib/sipExecutor';
import mongoose from 'mongoose';

const VALID_PROFILES = new Set<string>(PROFILES);

// Fetch SIPs for a specific instrument and profile
export async function GET(req: NextRequest) {
    try {
        const user = await getCurrentUser();
        if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

        await dbConnect();
        const { searchParams } = new URL(req.url);
        const profile = searchParams.get('profile');
        const instrumentId = searchParams.get('instrumentId');

        const query: Record<string, unknown> = { userId: new mongoose.Types.ObjectId(user.userId) };
        if (profile && profile.toLowerCase() !== 'combined') {
            query.profile = profile;
        }
        if (instrumentId) {
            if (!mongoose.Types.ObjectId.isValid(instrumentId)) {
                return NextResponse.json({ error: 'Invalid instrumentId' }, { status: 400 });
            }
            query.instrumentId = new mongoose.Types.ObjectId(instrumentId);
        }

        const sips = await SIP.find(query).sort({ createdAt: -1 });
        return NextResponse.json(sips);
    } catch {
        return NextResponse.json({ error: 'Failed to fetch SIPs' }, { status: 500 });
    }
}

// Create or update a SIP for an instrument
export async function POST(req: NextRequest) {
    try {
        const user = await getCurrentUser();
        if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

        await dbConnect();
        const body = await req.json();
        const { profile, instrumentId, amount, dateOfMonth } = body;

        if (!profile || !instrumentId || !amount || !dateOfMonth) {
            return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
        }

        if (typeof profile !== 'string' || !VALID_PROFILES.has(profile)) {
            return NextResponse.json({ error: 'Please select a valid profile for the SIP' }, { status: 400 });
        }

        if (typeof instrumentId !== 'string' || !mongoose.Types.ObjectId.isValid(instrumentId)) {
            return NextResponse.json({ error: 'Invalid instrumentId' }, { status: 400 });
        }

        const numAmount = Number(amount);
        const numDay = Math.floor(Number(dateOfMonth));
        if (!Number.isFinite(numAmount) || numAmount <= 0) {
            return NextResponse.json({ error: 'SIP amount must be greater than 0' }, { status: 400 });
        }
        if (!Number.isFinite(numDay) || numDay < 1 || numDay > 28) {
            return NextResponse.json({ error: 'Date of month must be between 1 and 28' }, { status: 400 });
        }

        const instrument = await Instrument.findOne({
            _id: new mongoose.Types.ObjectId(instrumentId),
            userId: new mongoose.Types.ObjectId(user.userId),
        });
        if (!instrument) {
            return NextResponse.json({ error: 'Instrument not found' }, { status: 404 });
        }

        const nextDate = computeNextSipDate(numDay);

        const sip = await SIP.findOneAndUpdate(
            {
                userId: new mongoose.Types.ObjectId(user.userId),
                profile,
                instrumentId: new mongoose.Types.ObjectId(instrumentId)
            },
            {
                $set: {
                    amount: numAmount,
                    dateOfMonth: numDay,
                    nextExecutionDate: nextDate,
                    status: 'ACTIVE'
                }
            },
            { upsert: true, new: true }
        );

        return NextResponse.json(sip, { status: 201 });
    } catch {
        return NextResponse.json({ error: 'Failed to save SIP' }, { status: 500 });
    }
}

// Delete a SIP
export async function DELETE(req: NextRequest) {
    try {
        const user = await getCurrentUser();
        if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

        await dbConnect();
        const { searchParams } = new URL(req.url);
        const profile = searchParams.get('profile');
        const instrumentId = searchParams.get('instrumentId');

        if (!profile || !instrumentId) {
            return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
        }

        if (!mongoose.Types.ObjectId.isValid(instrumentId)) {
            return NextResponse.json({ error: 'Invalid instrumentId' }, { status: 400 });
        }

        await SIP.findOneAndDelete({
            userId: new mongoose.Types.ObjectId(user.userId),
            profile,
            instrumentId: new mongoose.Types.ObjectId(instrumentId)
        });

        return NextResponse.json({ success: true });
    } catch {
        return NextResponse.json({ error: 'Failed to delete SIP' }, { status: 500 });
    }
}
