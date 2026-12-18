'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Loader2, AlertCircle } from 'lucide-react';
import GitHubIcon from './GitHubIcon';

interface ConnectGitHubButtonProps {
  authToken: string | null;
  connected: boolean;
  onConnected: () => Promise<void> | void;
  label?: string;
}

export default function ConnectGitHubButton({
  authToken,
  connected,
  onConnected,
  label,
}: ConnectGitHubButtonProps) {
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);
  const onConnectedRef = useRef(onConnected);

  useEffect(() => {
    onConnectedRef.current = onConnected;
  }, [onConnected]);

  const stopPolling = () => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (!popupRef.current || event.source !== popupRef.current) return;

      const payload = event.data as { type?: string; error?: string } | null;
      if (payload?.type === 'OAUTH_AUTH_SUCCESS') {
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        setError(null);
        void onConnectedRef.current();
      } else if (payload?.type === 'OAUTH_AUTH_ERROR') {
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        setError(payload.error || 'GitHub connection failed.');
      }
    };

    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      stopPolling();
    };
  }, []);

  const handleConnect = async () => {
    setError(null);
    setConnecting(true);

    try {
      const headers: Record<string, string> = {};
      if (authToken) headers['Authorization'] = `Bearer ${authToken}`;

      const res = await fetch('/api/auth/github/url', {
        credentials: 'include',
        headers,
      });

      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        setConnecting(false);
        setError(data.error || 'Could not start GitHub OAuth flow.');
        return;
      }

      // Open GitHub's authorize URL directly in the popup (never a container route)
      const popup = window.open(data.url, 'github_oauth_popup', 'width=600,height=720');
      if (!popup) {
        setConnecting(false);
        setError('Popups were blocked by your browser. Please allow popups for this site and retry.');
        return;
      }

      popupRef.current = popup;
      stopPolling();
      pollTimerRef.current = window.setInterval(async () => {
        if (!popup.closed) return;
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        try {
          const checkHeaders: Record<string, string> = {};
          if (authToken) checkHeaders['Authorization'] = `Bearer ${authToken}`;
          const meRes = await fetch('/api/auth/me', {
            credentials: 'include',
            headers: checkHeaders,
          });
          if (meRes.ok) {
            const meData = (await meRes.json()) as {
              user?: { githubConnected?: boolean } | null;
            };
            if (meData.user?.githubConnected) {
              void onConnectedRef.current();
            }
          }
        } catch {
          // Ignore transient close check error
        }
      }, 500);
    } catch {
      setConnecting(false);
      setError('Network error starting GitHub authorization.');
    }
  };

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={handleConnect}
        disabled={connecting}
        className="inline-flex items-center justify-center gap-2 px-4 h-10 text-xs font-medium text-on-dark bg-surface-dark border border-white/10 dark:border-hairline rounded-lg hover:bg-surface-dark-elevated disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
      >
        {connecting ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
        ) : (
          <GitHubIcon className="w-4 h-4 shrink-0" />
        )}
        <span>
          {connecting
            ? 'Waiting for GitHub...'
            : label || (connected ? 'Reconnect GitHub' : 'Connect GitHub')}
        </span>
      </button>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 text-xs text-error-text bg-error-bg border border-error-border rounded-lg p-2.5"
        >
          <AlertCircle className="w-3.5 h-3.5 text-error shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
}
