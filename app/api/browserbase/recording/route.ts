import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, resolveUserBrowserbaseCreds } from '@/lib/auth';
import { sanitizeSessionId } from '@/lib/security';

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if (!auth.ok) return auth.response;

  try {
    const rawSessionId = req.nextUrl.searchParams.get('sessionId') || '';
    const sessionId = sanitizeSessionId(rawSessionId);

    if (!sessionId) {
      return NextResponse.json({ error: 'Invalid Browserbase session ID.' }, { status: 400 });
    }

    const { apiKey } = await resolveUserBrowserbaseCreds(auth.ctx.user, req);

    if (!apiKey) {
      return NextResponse.json(
        { error: 'Browserbase API key is required to fetch session recording details.' },
        { status: 400 }
      );
    }

    const [sessionRes, recordingRes] = await Promise.all([
      fetch(`https://api.browserbase.com/v1/sessions/${encodeURIComponent(sessionId)}`, {
        headers: { 'X-BB-API-Key': apiKey },
        cache: 'no-store',
      }),
      fetch(`https://api.browserbase.com/v1/sessions/${encodeURIComponent(sessionId)}/recording`, {
        headers: { 'X-BB-API-Key': apiKey },
        cache: 'no-store',
      }),
    ]);

    let sessionDetails: Record<string, unknown> | null = null;
    if (sessionRes.ok) {
      sessionDetails = (await sessionRes.json()) as Record<string, unknown>;
    }

    let recordingAvailable = false;
    let eventCount = 0;

    if (recordingRes.ok) {
      const recData = await recordingRes.json();
      if (Array.isArray(recData) && recData.length > 0) {
        recordingAvailable = true;
        eventCount = recData.length;
      }
    }

    return NextResponse.json({
      sessionId,
      status: (sessionDetails?.status as string) || 'COMPLETED',
      recordingAvailable,
      eventCount,
      replayUrl: `https://www.browserbase.com/sessions/${encodeURIComponent(sessionId)}`,
      startedAt: sessionDetails?.startedAt || null,
      endedAt: sessionDetails?.endedAt || null,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to retrieve Browserbase recording.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
