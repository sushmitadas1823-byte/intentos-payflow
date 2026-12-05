/**
 * Shared Zod validation schemas for IntentOS action parameters,
 * Gemini JSON output validation, and Express request bodies.
 */
import { z } from 'zod';
import type { ActionName } from './types.js';

export const PageRouteSchema = z.enum([
  'dashboard',
  'transactions',
  'customers',
  'reports',
  'audit',
]);

export const TransactionStatusSchema = z.enum([
  'success',
  'failed',
  'pending',
  'refunded',
]);

export const FailureReasonSchema = z.enum([
  'INSUFFICIENT_FUNDS',
  'CARD_EXPIRED',
  'BANK_TIMEOUT',
  'FRAUD_SUSPECTED',
  'GATEWAY_ERROR',
]);

export const PaymentMethodSchema = z.enum(['card', 'ach', 'wire', 'wallet']);

export const DateRangePresetSchema = z.enum([
  'all',
  'today',
  '7d',
  '30d',
  'last_month',
  '90d',
]);

export const RoleSchema = z.enum(['Admin', 'Analyst', 'Viewer']);

export const NavigateParamsSchema = z.object({
  page: PageRouteSchema,
});

export const SetFilterParamsSchema = z.object({
  status: z.union([TransactionStatusSchema, z.literal('all')]).optional(),
  dateRange: DateRangePresetSchema.optional(),
  reason: z.union([FailureReasonSchema, z.literal('all')]).optional(),
  minAmount: z.number().nonnegative().nullable().optional(),
  method: z.union([PaymentMethodSchema, z.literal('all')]).optional(),
});

export const SearchTransactionsParamsSchema = z.object({
  query: z.string().trim().min(0).max(120),
});

export const OpenTransactionParamsSchema = z.object({
  id: z.string().trim().regex(/^TX-\d+$/i, 'Transaction ID must match TX-XXXX'),
});

export const SelectTransactionsParamsSchema = z.object({
  ids: z.array(z.string().trim().min(1)).optional(),
  criteria: z
    .object({
      status: z.union([TransactionStatusSchema, z.literal('all')]).optional(),
      reason: z.union([FailureReasonSchema, z.literal('all')]).optional(),
      limit: z.number().int().positive().max(50).optional(),
    })
    .optional(),
}).refine((val) => Boolean(val.ids?.length || val.criteria), {
  message: 'Provide either transaction ids or selection criteria',
});

export const CompareItemsParamsSchema = z.object({
  ids: z
    .array(z.string().trim().regex(/^TX-\d+$/i, 'Transaction ID must match TX-XXXX'))
    .min(2, 'At least 2 transaction IDs are required to compare')
    .max(5, 'At most 5 transactions can be compared at once'),
});

export const ExplainFailureParamsSchema = z.object({
  transactionId: z
    .string()
    .trim()
    .regex(/^TX-\d+$/i)
    .optional(),
  filter: SetFilterParamsSchema.optional(),
});

export const GenerateReportParamsSchema = z.object({
  type: z
    .enum(['failed_payments', 'transactions_summary', 'customer_risk', 'refund_ledger'])
    .default('failed_payments'),
  dateRange: DateRangePresetSchema.default('last_month'),
  filters: SetFilterParamsSchema.optional(),
  title: z.string().trim().max(120).optional(),
});

export const RefundTransactionParamsSchema = z.object({
  id: z.string().trim().regex(/^TX-\d+$/i, 'Transaction ID must match TX-XXXX'),
  reason: z.string().trim().max(200).optional(),
});

export const ExportCsvParamsSchema = z.object({
  scope: z.enum(['current_view', 'selected']).default('current_view'),
});

export const ActionParamSchemas: Record<ActionName, z.ZodTypeAny> = {
  navigate: NavigateParamsSchema,
  set_filter: SetFilterParamsSchema,
  search_transactions: SearchTransactionsParamsSchema,
  open_transaction: OpenTransactionParamsSchema,
  select_transactions: SelectTransactionsParamsSchema,
  compare_items: CompareItemsParamsSchema,
  explain_failure: ExplainFailureParamsSchema,
  generate_report: GenerateReportParamsSchema,
  refund_transaction: RefundTransactionParamsSchema,
  export_csv: ExportCsvParamsSchema,
};

export const ActionNameSchema = z.enum([
  'navigate',
  'set_filter',
  'search_transactions',
  'open_transaction',
  'select_transactions',
  'compare_items',
  'explain_failure',
  'generate_report',
  'refund_transaction',
  'export_csv',
]);

export const PlannedStepSchema = z.object({
  id: z.string().min(1),
  action: ActionNameSchema,
  params: z.record(z.unknown()),
  description: z.string().min(1).max(200),
});

export const ClarificationOptionSchema = z.object({
  label: z.string().min(1).max(80),
  description: z.string().min(1).max(200),
  resolvedInput: z.string().min(1).max(200),
});

export const LlmIntentOutputSchema = z.object({
  intent: z.string().min(1).max(100),
  entities: z.record(z.unknown()).default({}),
  confidence: z.number().min(0).max(1),
  needsClarification: z.boolean(),
  clarificationQuestion: z.string().max(300).optional(),
  clarificationOptions: z.array(ClarificationOptionSchema).max(5).optional(),
  proposedPlan: z.array(PlannedStepSchema).max(10).default([]),
});

export const ParseIntentRequestSchema = z.object({
  text: z.string().trim().min(1, 'Please enter a command or goal').max(400),
  currentPage: PageRouteSchema.optional(),
  forceFallback: z.boolean().optional(),
});

export const CreateAuditRunRequestSchema = z.object({
  id: z.string().min(1),
  timestamp: z.string().min(1),
  user: z.string().min(1).max(80),
  role: RoleSchema,
  originalText: z.string().min(1).max(500),
  intent: z.string().min(1).max(120),
  source: z.enum(['gemini', 'rule-based']),
  confidence: z.number().min(0).max(1),
  plan: z.array(PlannedStepSchema),
  steps: z.array(
    z.object({
      stepId: z.string(),
      action: ActionNameSchema,
      params: z.record(z.unknown()),
      description: z.string(),
      permissionRequired: z.string(),
      permissionGranted: z.boolean(),
      permissionReason: z.string().optional(),
      status: z.enum([
        'pending',
        'running',
        'verified',
        'failed',
        'blocked',
        'retried',
        'rolled_back',
      ]),
      retried: z.boolean(),
      usedAlternativePath: z.boolean().optional(),
      verificationPassed: z.boolean(),
      verificationMessage: z.string(),
      durationMs: z.number().nonnegative(),
      error: z.string().optional(),
    })
  ),
  outcome: z.enum([
    'completed',
    'blocked',
    'failed_rolled_back',
    'clarification_required',
    'cancelled',
  ]),
  durationMs: z.number().nonnegative(),
  summary: z.string().max(500),
});
