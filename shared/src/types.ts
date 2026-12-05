export type Role = 'Admin' | 'Analyst' | 'Viewer';

export type PageRoute =
  | 'dashboard'
  | 'transactions'
  | 'customers'
  | 'reports'
  | 'audit';

export type TransactionStatus = 'success' | 'failed' | 'pending' | 'refunded';

export type FailureReason =
  | 'INSUFFICIENT_FUNDS'
  | 'CARD_EXPIRED'
  | 'BANK_TIMEOUT'
  | 'FRAUD_SUSPECTED'
  | 'GATEWAY_ERROR';

export type PaymentMethod = 'card' | 'ach' | 'wire' | 'wallet';

export type DateRangePreset = 'all' | 'today' | '7d' | '30d' | 'last_month' | '90d';

export interface Transaction {
  id: string;
  customerId: string;
  customerName: string;
  merchant: string;
  amount: number;
  currency: string;
  status: TransactionStatus;
  failureReason: FailureReason | null;
  paymentMethod: PaymentMethod;
  cardLast4: string | null;
  gatewayLatencyMs: number;
  riskScore: number;
  createdAt: string; // ISO 8601 timestamp
  refundedAt: string | null;
  notes: string | null;
}

export interface Customer {
  id: string;
  name: string;
  email: string;
  company: string;
  tier: 'enterprise' | 'growth' | 'starter';
  country: string;
  totalVolume: number;
  transactionCount: number;
  failedCount: number;
  createdAt: string;
}

export interface TransactionFilterState {
  status: TransactionStatus | 'all';
  dateRange: DateRangePreset;
  reason: FailureReason | 'all';
  minAmount: number | null;
  method: PaymentMethod | 'all';
  searchQuery: string;
}

export interface FailureBreakdownItem {
  reason: FailureReason;
  count: number;
  totalAmount: number;
  percentage: number;
  topMerchant: string;
  recommendation: string;
}

export interface FailureAnalysis {
  scopeLabel: string;
  totalAnalyzed: number;
  failedCount: number;
  failedAmount: number;
  topReason: FailureReason | null;
  breakdown: FailureBreakdownItem[];
  summary: string;
  generatedAt: string;
}

export interface ReportRecord {
  id: string;
  title: string;
  type: 'failed_payments' | 'transactions_summary' | 'customer_risk' | 'refund_ledger';
  dateRange: DateRangePreset;
  filtersJson: string;
  rowCount: number;
  totalAmount: number;
  csvContent: string;
  createdByRole: Role;
  createdAt: string;
}

export type Permission =
  | 'view:dashboard'
  | 'view:transactions'
  | 'filter:transactions'
  | 'view:customers'
  | 'analyze:failures'
  | 'compare:transactions'
  | 'export:csv'
  | 'generate:report'
  | 'refund:transaction'
  | 'view:audit';

export type ActionName =
  | 'navigate'
  | 'set_filter'
  | 'search_transactions'
  | 'open_transaction'
  | 'select_transactions'
  | 'compare_items'
  | 'explain_failure'
  | 'generate_report'
  | 'refund_transaction'
  | 'export_csv';

export interface PlannedStep {
  id: string;
  action: ActionName;
  params: Record<string, unknown>;
  description: string;
}

export interface ClarificationOption {
  label: string;
  description: string;
  resolvedInput: string;
}

export interface IntentParseResponse {
  source: 'gemini' | 'rule-based';
  originalText: string;
  intent: string;
  entities: Record<string, unknown>;
  confidence: number;
  needsClarification: boolean;
  clarificationQuestion?: string;
  clarificationOptions?: ClarificationOption[];
  proposedPlan: PlannedStep[];
  warnings?: string[];
}

export type StepStatus =
  | 'pending'
  | 'running'
  | 'verified'
  | 'failed'
  | 'blocked'
  | 'retried'
  | 'rolled_back';

export interface AuditStepRecord {
  stepId: string;
  action: ActionName;
  params: Record<string, unknown>;
  description: string;
  permissionRequired: Permission;
  permissionGranted: boolean;
  permissionReason?: string;
  status: StepStatus;
  retried: boolean;
  usedAlternativePath?: boolean;
  verificationPassed: boolean;
  verificationMessage: string;
  durationMs: number;
  error?: string;
}

export type WorkflowOutcome =
  | 'completed'
  | 'blocked'
  | 'failed_rolled_back'
  | 'clarification_required'
  | 'cancelled';

export interface AuditRun {
  id: string;
  timestamp: string;
  user: string;
  role: Role;
  originalText: string;
  intent: string;
  source: 'gemini' | 'rule-based';
  confidence: number;
  plan: PlannedStep[];
  steps: AuditStepRecord[];
  outcome: WorkflowOutcome;
  durationMs: number;
  summary: string;
}
