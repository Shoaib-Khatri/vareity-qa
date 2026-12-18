'use client';

import React from 'react';
import {
  GitBranch,
  FileCode2,
  Play,
  History,
  Settings,
  X,
  LogOut,
} from 'lucide-react';
import type { AuthUser, CodebaseAnalysis } from '@/lib/types';
import BrandLogo from './BrandLogo';
import GitHubIcon from './GitHubIcon';
import ThemeToggle from './ThemeToggle';

export type WorkspaceTab = 'repository' | 'suite' | 'execution' | 'history' | 'settings';

interface SidebarNavProps {
  user: AuthUser;
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  analysis: CodebaseAnalysis | null;
  testCount: number;
  selectedCount: number;
  isExecuting: boolean;
  historyCount: number;
  browserbaseConfigured: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onLogout: () => void;
}

const NAV_ITEMS: Array<{
  id: WorkspaceTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'repository', label: 'Repository', icon: GitBranch },
  { id: 'suite', label: 'Test Suite', icon: FileCode2 },
  { id: 'execution', label: 'Execution', icon: Play },
  { id: 'history', label: 'Run History', icon: History },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export default function SidebarNav({
  user,
  activeTab,
  onSelectTab,
  analysis,
  testCount,
  selectedCount,
  isExecuting,
  historyCount,
  browserbaseConfigured,
  mobileOpen,
  onCloseMobile,
  onLogout,
}: SidebarNavProps) {
  const renderNavContent = () => (
    <div className="flex flex-col h-full bg-surface-soft border-r border-hairline">
      <div className="h-16 px-5 flex items-center justify-between border-b border-hairline shrink-0">
        <button
          type="button"
          onClick={() => {
            onSelectTab('repository');
            onCloseMobile();
          }}
          className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-md"
        >
          <BrandLogo size="sm" />
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="lg:hidden p-1.5 text-muted hover:text-ink rounded-lg"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav aria-label="Workspace Navigation" className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          let countLabel: string | null = null;
          if (item.id === 'suite' && testCount > 0) {
            countLabel = `${selectedCount}/${testCount}`;
          } else if (item.id === 'history' && historyCount > 0) {
            countLabel = String(historyCount);
          } else if (item.id === 'execution' && isExecuting) {
            countLabel = 'Live';
          }

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectTab(item.id);
                onCloseMobile();
              }}
              className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                isActive
                  ? 'bg-surface-card text-ink'
                  : 'text-muted hover:bg-surface-card/60 hover:text-ink'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    isActive ? 'text-primary' : 'text-muted-soft'
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </span>
              {countLabel && (
                <span
                  className={`font-mono text-xs tabular-nums shrink-0 ${
                    item.id === 'execution' && isExecuting
                      ? 'text-primary font-medium'
                      : 'text-muted'
                  }`}
                >
                  {countLabel}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="px-5 py-4 border-t border-hairline space-y-3 shrink-0">
        {analysis ? (
          <div className="space-y-0.5">
            <p
              className="flex items-center gap-1.5 text-xs font-medium text-ink min-w-0"
              title={analysis.fullName}
            >
              <GitHubIcon className="w-3.5 h-3.5 text-ink/80 shrink-0" />
              <span className="truncate">{analysis.fullName}</span>
            </p>
            <p className="text-xs text-muted truncate font-mono tabular-nums">
              {analysis.branch} · {analysis.framework}
            </p>
          </div>
        ) : (
          <p className="text-xs text-muted">No repository analyzed</p>
        )}

        <div className="pt-2.5 border-t border-hairline-soft space-y-1.5 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-muted">GitHub</span>
            <button
              type="button"
              onClick={() => {
                onSelectTab('repository');
                onCloseMobile();
              }}
              className={`font-medium hover:underline truncate max-w-[130px] ${
                user.githubConnected ? 'text-success-icon' : 'text-primary'
              }`}
            >
              {user.githubConnected ? `@${user.githubUsername || 'connected'}` : 'Connect'}
            </button>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-muted">Cloud Browser</span>
            <button
              type="button"
              onClick={() => {
                onSelectTab('settings');
                onCloseMobile();
              }}
              className={`font-medium hover:underline whitespace-nowrap ${
                browserbaseConfigured ? 'text-success-icon' : 'text-warning-text'
              }`}
            >
              {browserbaseConfigured ? 'Configured' : 'Add Keys'}
            </button>
          </div>
        </div>

        <div className="pt-3 border-t border-hairline flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-medium text-ink truncate">{user.name}</p>
            <p className="text-[11px] text-muted truncate">{user.email}</p>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <ThemeToggle variant="icon" className="w-8 h-8 border-transparent bg-transparent" />
            <button
              type="button"
              onClick={onLogout}
              title="Sign out"
              aria-label="Sign out"
              className="p-2 text-muted hover:text-ink hover:bg-surface-card rounded-lg transition-colors shrink-0"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-64 shrink-0 h-screen sticky top-0">
        {renderNavContent()}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-ink/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative w-64 max-w-[82vw] h-full z-10">
            {renderNavContent()}
          </aside>
        </div>
      )}
    </>
  );
}
