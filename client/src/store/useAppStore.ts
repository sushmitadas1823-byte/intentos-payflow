/**
 * Global Zustand application store holding PayFlow domain state, UI filters,
 * workflow execution timeline state, and snapshot capture/restore for rollback.
 */
import { create } from 'zustand';
import type {
  AuditRun,
  AuditStepRecord,
  ClarificationOption,
  Customer,
  FailureAnalysis,
  IntentParseResponse,
  PageRoute,
  ReportRecord,
  Role,
  Transaction,
  TransactionFilterState,
  WorkflowOutcome,
} from '@intentos/shared';
import { api, setApiRoleHeader, setDevSimulationFlags } from '../api/client';
import { requestNavigate } from '../engine/navigationBridge';

export const DEFAULT_FILTERS: TransactionFilterState = {
  status: 'all',
  dateRange: 'all',
  reason: 'all',
  minAmount: null,
  method: 'all',
  searchQuery: '',
};

export interface AppSnapshot {
  currentPage: PageRoute;
  filters: TransactionFilterState;
  transactions: Transaction[];
  selectedIds: string[];
  highlightedIds: string[];
  activeTransaction: Transaction | null;
  compareItems: Transaction[];
  compareOpen: boolean;
  failureAnalysis: FailureAnalysis | null;
}

export interface WorkflowUiState {
  isOpen: boolean;
  isRunning: boolean;
  runId: string | null;
  originalText: string;
  intent: string;
  source: 'gemini' | 'rule-based';
  confidence: number;
  steps: AuditStepRecord[];
  outcome: WorkflowOutcome | null;
  summary: string;
  needsClarification: boolean;
  clarificationQuestion: string;
  clarificationOptions: ClarificationOption[];
  pendingConfirmation: {
    title: string;
    message: string;
    txId: string;
    resolve: (confirmed: boolean) => void;
  } | null;
}

export interface AppState {
  // Navigation & Theme
  currentPage: PageRoute;
  mountedPage: PageRoute | null;
  theme: 'light' | 'dark';
  role: Role;
  userName: string;
  llmConfigured: boolean;
  serverWaking: boolean;
  onboardingDismissed: boolean;

  // Domain Data
  transactions: Transaction[];
  transactionsLoading: boolean;
  transactionsLoaded: boolean;
  transactionsError: string | null;
  filters: TransactionFilterState;
  selectedIds: string[];
  highlightedIds: string[];
  activeTransaction: Transaction | null;
  compareItems: Transaction[];
  compareOpen: boolean;
  failureAnalysis: FailureAnalysis | null;

  customers: Customer[];
  customersLoading: boolean;
  customersError: string | null;
  reports: ReportRecord[];
  reportsLoading: boolean;
  reportsError: string | null;
  auditRuns: AuditRun[];
  auditLoading: boolean;
  auditError: string | null;
  dashboardError: string | null;

  metrics: {
    totals: {
      totalCount: number;
      successCount: number;
      failedCount: number;
      pendingCount: number;
      refundedCount: number;
      totalVolume: number;
      failedVolume: number;
      avgLatencyMs: number;
    };
    dailySeries: Array<{
      day: string;
      total: number;
      success: number;
      failed: number;
      volume: number;
    }>;
    reasonBreakdown: Array<{ reason: string; count: number; amount: number }>;
  } | null;

  // Command Bar & DevTools UI
  commandModalOpen: boolean;
  devToolsOpen: boolean;
  forceApiTimeoutOnce: boolean;
  forcePersistentFailure: boolean;
  forceRuleBasedParser: boolean;

  // Live Workflow Timeline
  workflow: WorkflowUiState;
  lastError: string | null;
  toastMessage: string | null;

  // Actions
  setPage: (page: PageRoute) => void;
  setCommittedPage: (page: PageRoute) => void;
  setMountedPage: (page: PageRoute) => void;
  toggleTheme: () => void;
  setRole: (role: Role) => void;
  setCommandModalOpen: (open: boolean) => void;
  setDevToolsOpen: (open: boolean) => void;
  setDevFlag: (
    flag: 'forceApiTimeoutOnce' | 'forcePersistentFailure' | 'forceRuleBasedParser',
    value: boolean
  ) => void;
  setToast: (msg: string | null) => void;
  setLastError: (err: string | null) => void;
  dismissOnboarding: () => void;

  // Data loaders & direct mutations
  loadHealth: () => Promise<void>;
  loadMetrics: () => Promise<void>;
  loadTransactions: (overrideFilters?: Partial<TransactionFilterState>) => Promise<Transaction[]>;
  updateFilters: (partial: Partial<TransactionFilterState>) => void;
  resetFilters: () => Promise<void>;
  setSelectedIds: (ids: string[]) => void;
  setHighlightedIds: (ids: string[]) => void;
  setActiveTransaction: (tx: Transaction | null) => void;
  setCompareItems: (items: Transaction[], open?: boolean) => void;
  setCompareOpen: (open: boolean) => void;
  setFailureAnalysis: (analysis: FailureAnalysis | null) => void;

  loadCustomers: (params?: { search?: string; tier?: string }) => Promise<void>;
  loadReports: () => Promise<void>;
  loadAuditRuns: (params?: { search?: string; outcome?: string; role?: string; dateRange?: string }) => Promise<void>;

  // Snapshot / Rollback
  captureSnapshot: () => AppSnapshot;
  restoreSnapshot: (snapshot: AppSnapshot) => void;

  // Workflow UI helpers
  setWorkflowState: (partial: Partial<WorkflowUiState>) => void;
  initWorkflowFromParse: (runId: string, parsed: IntentParseResponse, initialSteps: AuditStepRecord[]) => void;
  updateWorkflowStep: (stepId: string, patch: Partial<AuditStepRecord>) => void;
  resetWorkflow: () => void;
}

const INITIAL_WORKFLOW: WorkflowUiState = {
  isOpen: false,
  isRunning: false,
  runId: null,
  originalText: '',
  intent: '',
  source: 'rule-based',
  confidence: 1,
  steps: [],
  outcome: null,
  summary: '',
  needsClarification: false,
  clarificationQuestion: '',
  clarificationOptions: [],
  pendingConfirmation: null,
};

let txRequestSeq = 0;

export const useAppStore = create<AppState>((set, get) => ({
  currentPage: 'dashboard',
  mountedPage: null,
  theme: 'dark',
  role: 'Admin',
  userName: 'Sushmita (Ops Lead)',
  llmConfigured: false,
  serverWaking: false,
  onboardingDismissed: false,

  transactions: [],
  transactionsLoading: false,
  transactionsLoaded: false,
  transactionsError: null,
  filters: { ...DEFAULT_FILTERS },
  selectedIds: [],
  highlightedIds: [],
  activeTransaction: null,
  compareItems: [],
  compareOpen: false,
  failureAnalysis: null,

  customers: [],
  customersLoading: false,
  customersError: null,
  reports: [],
  reportsLoading: false,
  reportsError: null,
  auditRuns: [],
  auditLoading: false,
  auditError: null,
  dashboardError: null,
  metrics: null,

  commandModalOpen: false,
  devToolsOpen: false,
  forceApiTimeoutOnce: false,
  forcePersistentFailure: false,
  forceRuleBasedParser: false,

  workflow: { ...INITIAL_WORKFLOW },
  lastError: null,
  toastMessage: null,

  setPage: (page) => requestNavigate(page),
  setCommittedPage: (page) => set({ currentPage: page }),
  setMountedPage: (page) => set({ mountedPage: page }),

  toggleTheme: () =>
    set((state) => {
      const next = state.theme === 'dark' ? 'light' : 'dark';
      if (typeof document !== 'undefined') {
        document.documentElement.classList.toggle('dark', next === 'dark');
      }
      return { theme: next };
    }),

  setRole: (role) => {
    setApiRoleHeader(role);
    const names: Record<Role, string> = {
      Admin: 'Sushmita (Ops Admin)',
      Analyst: 'Marcus (Risk Analyst)',
      Viewer: 'Alex (Read-Only Viewer)',
    };
    set({ role, userName: names[role] });
  },

  setCommandModalOpen: (open) => set({ commandModalOpen: open }),
  setDevToolsOpen: (open) => set({ devToolsOpen: open }),

  setDevFlag: (flag, value) => {
    setDevSimulationFlags({ [flag]: value });
    set({ [flag]: value } as Partial<AppState>);
  },

  setToast: (msg) => set({ toastMessage: msg }),
  setLastError: (err) => set({ lastError: err }),
  dismissOnboarding: () => set({ onboardingDismissed: true }),

  loadHealth: async () => {
    const slowTimer = setTimeout(() => set({ serverWaking: true }), 1500);
    try {
      const res = await api.health();
      set({ llmConfigured: res.llmConfigured, serverWaking: false });
    } catch {
      // Render free-tier cold starts can take 30-60s; poll gracefully until backend wakes
      set({ serverWaking: true });
      for (let attempt = 0; attempt < 15; attempt++) {
        await new Promise((r) => setTimeout(r, 3000));
        try {
          const retryRes = await api.health();
          set({ llmConfigured: retryRes.llmConfigured, serverWaking: false });
          void get().loadMetrics();
          return;
        } catch {
          // continue waiting for cold start
        }
      }
      set({ serverWaking: false });
    } finally {
      clearTimeout(slowTimer);
    }
  },

  loadMetrics: async () => {
    set({ dashboardError: null });
    try {
      const metrics = await api.getTransactionMetrics();
      set({ metrics, dashboardError: null });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load dashboard metrics.';
      set({ dashboardError: msg, lastError: msg });
    }
  },

  loadTransactions: async (overrideFilters) => {
    const seq = ++txRequestSeq;
    const merged = { ...get().filters, ...overrideFilters };
    set({ transactionsLoading: true, transactionsError: null, filters: merged });
    try {
      const res = await api.getTransactions(merged);
      if (seq === txRequestSeq) {
        set({
          transactions: res.items,
          transactionsLoading: false,
          transactionsLoaded: true,
          transactionsError: null,
          lastError: null,
        });
      }
      return res.items;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load transactions.';
      if (seq === txRequestSeq) {
        set({
          transactionsLoading: false,
          transactionsError: msg,
          lastError: msg,
        });
      }
      throw err;
    }
  },

  updateFilters: (partial) =>
    set((state) => ({
      filters: { ...state.filters, ...partial },
    })),

  resetFilters: async () => {
    set({ filters: { ...DEFAULT_FILTERS }, highlightedIds: [], failureAnalysis: null });
    await get().loadTransactions(DEFAULT_FILTERS);
  },

  setSelectedIds: (ids) => set({ selectedIds: ids }),
  setHighlightedIds: (ids) => set({ highlightedIds: ids }),
  setActiveTransaction: (tx) => set({ activeTransaction: tx }),
  setCompareItems: (items, open = true) => set({ compareItems: items, compareOpen: open }),
  setCompareOpen: (open) => set({ compareOpen: open }),
  setFailureAnalysis: (analysis) => set({ failureAnalysis: analysis }),

  loadCustomers: async (params) => {
    set({ customersLoading: true, customersError: null });
    try {
      const res = await api.getCustomers(params);
      set({ customers: res.items, customersLoading: false, customersError: null });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load customers.';
      set({ customersLoading: false, customersError: msg, lastError: msg });
    }
  },

  loadReports: async () => {
    set({ reportsLoading: true, reportsError: null });
    try {
      const res = await api.getReports();
      set({ reports: res.items, reportsLoading: false, reportsError: null });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load reports.';
      set({ reportsLoading: false, reportsError: msg, lastError: msg });
    }
  },

  loadAuditRuns: async (params) => {
    set({ auditLoading: true, auditError: null });
    try {
      const res = await api.getAuditRuns(params);
      set({ auditRuns: res.items, auditLoading: false, auditError: null });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load audit log.';
      set({ auditLoading: false, auditError: msg, lastError: msg });
    }
  },

  captureSnapshot: () => {
    const s = get();
    return {
      currentPage: s.currentPage,
      filters: { ...s.filters },
      transactions: [...s.transactions],
      selectedIds: [...s.selectedIds],
      highlightedIds: [...s.highlightedIds],
      activeTransaction: s.activeTransaction ? { ...s.activeTransaction } : null,
      compareItems: [...s.compareItems],
      compareOpen: s.compareOpen,
      failureAnalysis: s.failureAnalysis ? { ...s.failureAnalysis } : null,
    };
  },

  restoreSnapshot: (snapshot) => {
    set({
      filters: { ...snapshot.filters },
      transactions: [...snapshot.transactions],
      selectedIds: [...snapshot.selectedIds],
      highlightedIds: [...snapshot.highlightedIds],
      activeTransaction: snapshot.activeTransaction,
      compareItems: [...snapshot.compareItems],
      compareOpen: snapshot.compareOpen,
      failureAnalysis: snapshot.failureAnalysis,
    });
    requestNavigate(snapshot.currentPage);
  },

  setWorkflowState: (partial) =>
    set((state) => ({
      workflow: { ...state.workflow, ...partial },
    })),

  initWorkflowFromParse: (runId, parsed, initialSteps) =>
    set({
      workflow: {
        isOpen: true,
        isRunning: !parsed.needsClarification,
        runId,
        originalText: parsed.originalText,
        intent: parsed.intent,
        source: parsed.source,
        confidence: parsed.confidence,
        steps: initialSteps,
        outcome: null,
        summary: '',
        needsClarification: parsed.needsClarification,
        clarificationQuestion: parsed.clarificationQuestion || '',
        clarificationOptions: parsed.clarificationOptions || [],
        pendingConfirmation: null,
      },
    }),

  updateWorkflowStep: (stepId, patch) =>
    set((state) => ({
      workflow: {
        ...state.workflow,
        steps: state.workflow.steps.map((s) =>
          s.stepId === stepId ? { ...s, ...patch } : s
        ),
      },
    })),

  resetWorkflow: () => set({ workflow: { ...INITIAL_WORKFLOW } }),
}));
