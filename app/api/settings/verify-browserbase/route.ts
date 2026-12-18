import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, resolveUserBrowserbaseCreds } from '@/lib/auth';

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, { isMutation: true });
  if (!auth.ok) return auth.response;

  try {
    const { apiKey, projectId } = await resolveUserBrowserbaseCreds(auth.ctx.user, req);

    if (!apiKey) {
      return NextResponse.json(
        { connected: false, message: 'Enter or save your Browserbase API key first.' },
        { status: 400 }
      );
    }

    if (!projectId) {
      return NextResponse.json(
        { connected: false, message: 'Enter your Browserbase Project ID alongside the API key.' },
        { status: 400 }
      );
    }

    if (!/^[a-zA-Z0-9_-]{4,128}$/.test(projectId)) {
      return NextResponse.json(
        { connected: false, message: 'Browserbase Project ID contains invalid characters.' },
        { status: 400 }
      );
    }

    const res = await fetch(
      `https://api.browserbase.com/v1/projects/${encodeURIComponent(projectId)}`,
      {
        headers: { 'X-BB-API-Key': apiKey },
        cache: 'no-store',
      }
    );

    if (res.status === 401 || res.status === 403) {
      return NextResponse.json(
        {
          connected: false,
          message: 'Browserbase API key was rejected. Verify your key in the Browserbase dashboard.',
        },
        { status: 401 }
      );
    }

    if (res.status === 404) {
      return NextResponse.json(
        {
          connected: false,
          message: 'API key accepted, but Project ID was not found in your Browserbase account.',
        },
        { status: 404 }
      );
    }

    if (!res.ok) {
      return NextResponse.json(
        { connected: false, message: `Browserbase API returned status ${res.status}.` },
        { status: res.status }
      );
    }

    const project = (await res.json()) as { name?: string; id?: string; concurrency?: number };

    return NextResponse.json({
      connected: true,
      projectName: project.name || project.id || projectId,
      concurrency: project.concurrency,
      message: `Connected to Browserbase project "${project.name || projectId}".`,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to reach Browserbase API.';
    return NextResponse.json({ connected: false, message }, { status: 500 });
  }
}
