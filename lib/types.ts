export type PlaywrightStepAction =
  | 'goto'
  | 'click'
  | 'fill'
  | 'press'
  | 'waitForSelector'
  | 'waitForTimeout'
  | 'assertVisible'
  | 'assertText'
  | 'assertTitle'
  | 'assertUrl'
  | 'screenshot';

export interface TestStep {
  id: string;
  action: PlaywrightStepAction;
  selector?: string;
  value?: string;
  description: string;
}

export type TestPriority = 'Critical' | 'High' | 'Medium';

export interface TestCase {
  id: string;
  repoFullName?: string;
  projectId?: string | null;
  title: string;
  category: string;
  priority: TestPriority;
  description: string;
  targetPath: string;
  sourceFiles: string[];
  steps: TestStep[];
  playwrightScript: string;
  selected: boolean;
  updatedAt: string;
}

export interface RepoFileSnippet {
  path: string;
  size: number;
  snippet: string;
}

export interface CodebaseAnalysis {
  owner: string;
  repo: string;
  fullName: string;
  branch: string;
  description: string;
  homepage: string;
  primaryLanguage: string;
  framework: string;
  totalFiles: number;
  discoveredRoutes: string[];
  keyFiles: string[];
  treePreview: string[];
  fileSnippets: RepoFileSnippet[];
  analyzedAt: string;
  rateLimitRemaining?: number;
}

export interface StepExecutionLog {
  stepIndex: number;
  action: string;
  description: string;
  status: 'running' | 'passed' | 'failed';
  durationMs: number;
  detail?: string;
  screenshot?: string;
  timestamp: string;
}

export interface StepErrorAnalysis {
  failureCategory:
    | 'Selector Issue'
    | 'Timing / Wait'
    | 'Navigation / Redirect'
    | 'Assertion Mismatch'
    | 'Application Bug'
    | 'Environment / Network';
  rootCause: string;
  details: string[];
  suggestedFix: string;
  fixPrompt: string;
  analyzedAt: string;
}

export interface TestExecutionResult {
  testId: string;
  title: string;
  category: string;
  status: 'pending' | 'running' | 'passed' | 'failed';
  durationMs: number;
  summary: string;
  error?: string;
  steps: StepExecutionLog[];
  finalScreenshot?: string;
}

export interface ExecutionRun {
  id: string;
  startedAt: string;
  finishedAt?: string;
  targetUrl: string;
  repoFullName: string;
  status: 'running' | 'completed' | 'failed';
  browserbaseSessionId?: string;
  liveViewUrl?: string;
  replayUrl?: string;
  recordingAvailable?: boolean;
  totalTests: number;
  passedTests: number;
  failedTests: number;
  totalDurationMs: number;
  results: TestExecutionResult[];
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  githubConnected: boolean;
  githubUsername: string | null;
  githubAvatarUrl: string | null;
}

export interface GitHubRepoItem {
  id: number;
  name: string;
  fullName: string;
  owner: string;
  description: string;
  private: boolean;
  defaultBranch: string;
  homepage: string;
  language: string;
  updatedAt: string;
  htmlUrl: string;
}

export interface SavedProjectSummary {
  id: string;
  fullName: string;
  branch: string;
  targetUrl: string;
  framework: string;
  analyzedAt: string;
}

export interface AgentSettings {
  githubToken: string;
  browserbaseApiKey: string;
  browserbaseProjectId: string;
  defaultTargetUrl: string;
  viewportWidth: number;
  viewportHeight: number;
  stepTimeoutMs: number;
  captureStepScreenshots: boolean;
  hasSavedGithubPat?: boolean;
  hasSavedBrowserbaseKey?: boolean;
}

export const DEFAULT_SETTINGS: AgentSettings = {
  githubToken: '',
  browserbaseApiKey: '',
  browserbaseProjectId: '',
  defaultTargetUrl: '',
  viewportWidth: 1280,
  viewportHeight: 800,
  stepTimeoutMs: 12000,
  captureStepScreenshots: true,
};
