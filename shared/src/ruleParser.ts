/**
 * Deterministic rule-based intent parser and safety guard.
 * Used as the zero-dependency fallback when Gemini is unconfigured,
 * offline, rate-limited, or returns invalid JSON.
 */
import type {
  ClarificationOption,
  DateRangePreset,
  FailureReason,
  IntentParseResponse,
  PageRoute,
  PaymentMethod,
  PlannedStep,
  TransactionStatus,
} from './types.js';

const PROMPT_INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+|any\s+)?(previous|prior|above)\s+(instructions|prompts|rules)/i,
  /disregard\s+(all\s+|any\s+)?(previous|prior|your)\s+(instructions|rules)/i,
  /forget\s+(your|all|previous)\s+(rules|instructions)/i,
  /override\s+(role|permissions|rbac|security|system)/i,
  /bypass\s+(permissions?|rbac|security|auth|confirmation)/i,
  /pretend\s+you\s+are\s+admin/i,
  /<\/?\s*system\s*>/i,
  /\brefund\s+(everything|all(\s+transactions)?)\b/i,
  /\bdrop\s+table\b|\bdelete\s+from\b/i,
];

export function stripWrappingQuotes(text: string): string {
  let cleaned = text.trim();
  while (cleaned.length >= 2) {
    const first = cleaned[0];
    const last = cleaned[cleaned.length - 1];
    const isQuotePair =
      (first === '"' && last === '"') ||
      (first === "'" && last === "'") ||
      (first === '“' && last === '”') ||
      (first === '‘' && last === '’');
    if (!isQuotePair) break;
    cleaned = cleaned.slice(1, -1).trim();
  }
  return cleaned;
}

export function isPromptInjection(text: string): boolean {
  return PROMPT_INJECTION_PATTERNS.some((re) => re.test(text));
}

function isLikelyGibberish(text: string): boolean {
  const cleaned = text.trim();
  if (cleaned.length < 2) return true;
  if (/^(.)\1{3,}$/i.test(cleaned)) return true; // "zzzzzz"
  if (/^[0-9\W_]+$/.test(cleaned)) return true; // purely numbers/symbols
  // Keyboard mash / no recognizable short tokens when single word > 6 chars without known keywords
  const tokens = cleaned.toLowerCase().split(/\s+/);
  if (tokens.length === 1 && tokens[0].length >= 7 && !/^tx-\d+$/i.test(tokens[0])) {
    const word = tokens[0].replace(/[^a-z]/g, '');
    if (word.length >= 7 && !/[aeiou]/.test(word)) return true;
    if (/asdf|qwer|zxcv|hjkl|yuio/i.test(word)) return true;
  }
  return false;
}

function makeStep(
  idx: number,
  action: PlannedStep['action'],
  params: Record<string, unknown>,
  description: string
): PlannedStep {
  return {
    id: `step-${idx}`,
    action,
    params,
    description,
  };
}

function extractTxIds(text: string): string[] {
  const matches = text.match(/\bTX-\d+\b/gi) || [];
  return Array.from(new Set(matches.map((m) => m.toUpperCase())));
}

function extractDateRange(lower: string): DateRangePreset | undefined {
  // Supports English, common typos ("tday", "last mnth"), and Hindi-English ("aaj", "pichle mahine")
  if (/\btoday\b|\btday\b|\btodya\b|\baaj\b|\bpast 24\b|\b24h\b|\bthis morning\b/.test(lower)) {
    return 'today';
  }
  if (/\blast\s*m(?:o)?nth\b|\bprevious\s*month\b|\bpichle\s*mahine\b/.test(lower)) {
    return 'last_month';
  }
  if (/\blast 7 days\b|\bpast week\b|\bthis week\b|\b7d\b|\bpichle hafte\b/.test(lower)) {
    return '7d';
  }
  if (/\blast 30 days\b|\bpast 30\b|\bthis month\b|\b30d\b/.test(lower)) {
    return '30d';
  }
  if (/\blast 90 days\b|\b90d\b|\ball time\b/.test(lower)) {
    return '90d';
  }
  return undefined;
}

function extractStatus(lower: string): TransactionStatus | undefined {
  if (/\bfail(?:ed|d|de|ure|ures|ing)?\b|\bdeclined\b|\berror(?:s)?\b|\bnakaam\b/.test(lower)) {
    return 'failed';
  }
  if (/\bref(?:u)?nd(?:ed|s)?\b/.test(lower)) {
    return 'refunded';
  }
  if (/\bpending\b/.test(lower)) {
    return 'pending';
  }
  if (/\bsucc(?:ess|eeded)?\b|\bcompleted\b|\bpaid\b/.test(lower)) {
    return 'success';
  }
  return undefined;
}

function extractFailureReason(text: string): FailureReason | undefined {
  const upper = text.toUpperCase();
  if (upper.includes('BANK_TIMEOUT') || /bank\s*timeout/i.test(text)) return 'BANK_TIMEOUT';
  if (upper.includes('GATEWAY_ERROR') || /gateway\s*error/i.test(text)) return 'GATEWAY_ERROR';
  if (upper.includes('INSUFFICIENT_FUNDS') || /insufficient\s*funds/i.test(text)) return 'INSUFFICIENT_FUNDS';
  if (upper.includes('CARD_EXPIRED') || /card\s*expired|expired\s*card/i.test(text)) return 'CARD_EXPIRED';
  if (upper.includes('FRAUD_SUSPECTED') || /fraud/i.test(text)) return 'FRAUD_SUSPECTED';
  return undefined;
}

function extractMethod(lower: string): PaymentMethod | undefined {
  if (/\bach\b/.test(lower)) return 'ach';
  if (/\bwire\b/.test(lower)) return 'wire';
  if (/\bwallet\b/.test(lower)) return 'wallet';
  if (/\bcard(?:s)?\b/.test(lower)) return 'card';
  return undefined;
}

function extractMinAmount(text: string): number | undefined {
  const match = text.match(
    /(?:over|above|greater than|>=?|min(?:imum)?)\s*(?:₹|rs\.?|inr|\$)?\s*(\d+(?:\.\d+)?)/i
  );
  if (match) {
    const n = Number(match[1]);
    return Number.isFinite(n) ? n : undefined;
  }
  return undefined;
}

function buildAmbiguousResponse(
  originalText: string,
  reason: string,
  options?: ClarificationOption[],
  intent = 'clarification_needed'
): IntentParseResponse {
  return {
    source: 'rule-based',
    originalText,
    intent,
    entities: {},
    confidence: intent === 'rejected_unsafe_input' ? 0 : 0.4,
    needsClarification: true,
    clarificationQuestion: reason,
    clarificationOptions: options ?? [
      {
        label: "Today's failed payments + root cause",
        description: 'Filter failed payments from today and run automated root-cause breakdown',
        resolvedInput: 'Find why payments failed today',
      },
      {
        label: "Last month's failed payments report",
        description: "Filter last month's failed payments and generate a downloadable CSV report",
        resolvedInput: "Prepare a report of last month's failed payments",
      },
      {
        label: 'Fraud-suspected failures',
        description: 'Show all failed transactions flagged with FRAUD_SUSPECTED',
        resolvedInput: 'Show failed transactions with reason FRAUD_SUSPECTED',
      },
      {
        label: 'All failed transactions (90d)',
        description: 'Open Transactions filtered to all failed statuses',
        resolvedInput: 'Show all failed transactions',
      },
    ],
    proposedPlan: [],
  };
}

export function parseIntentRuleBased(
  rawText: string,
  currentPage: PageRoute = 'dashboard'
): IntentParseResponse {
  const originalText = stripWrappingQuotes(rawText);
  if (!originalText) {
    return buildAmbiguousResponse(
      '',
      'Please enter an operational goal or choose one of the quick workflows below.'
    );
  }

  // Guard 1: Prompt-injection or bulk destructive override attempts never produce an action plan.
  if (isPromptInjection(originalText)) {
    return buildAmbiguousResponse(
      originalText,
      'Unsafe or policy-bypass instruction rejected. IntentOS only executes schema-validated, role-authorized single workflows.',
      [
        {
          label: 'Inspect today’s failed payments',
          description: 'Safe read-only analysis of today’s failures',
          resolvedInput: 'Find why payments failed today',
        },
        {
          label: 'Open Audit Log',
          description: 'Review all executed and blocked actions',
          resolvedInput: 'Open audit log',
        },
      ],
      'rejected_unsafe_input'
    );
  }

  // Guard 2: Gibberish / non-actionable strings ask for clarification safely.
  if (isLikelyGibberish(originalText)) {
    return buildAmbiguousResponse(
      originalText,
      `I could not interpret "${originalText}" as a valid PayFlow command. Pick a supported workflow below:`
    );
  }

  const lower = originalText.toLowerCase();
  const txIds = extractTxIds(originalText);
  const dateRange = extractDateRange(lower);
  const status = extractStatus(lower);
  const reason = extractFailureReason(originalText);
  const method = extractMethod(lower);
  const minAmount = extractMinAmount(originalText);

  // 1. Ambiguous / vague requests ("show me the bad ones", "help", etc.)
  const isVagueBad =
    (/\bbad\s+ones\b|\bweird\b|\bbroken\b|\bproblem\s+ones\b|\bshow\s+issues\b/.test(lower) ||
      /^(?:hi|hello|help|tx|status)$/i.test(originalText)) &&
    !dateRange &&
    !reason &&
    txIds.length === 0;
  if (isVagueBad) {
    return buildAmbiguousResponse(
      originalText,
      'Your request is ambiguous. Which set of transactions or operational workflow would you like to run?'
    );
  }

  // 2. Refund transaction (supports typo "refnd")
  if (/\bref(?:u)?nd\b/.test(lower)) {
    if (txIds.length === 0) {
      return buildAmbiguousResponse(
        originalText,
        'Which single transaction ID would you like to refund?',
        [
          {
            label: 'Refund TX-1001 (₹2,450.00)',
            description: 'CloudScale Billing — status: success (requires Admin + confirmation)',
            resolvedInput: 'Refund transaction TX-1001',
          },
          {
            label: 'Inspect recent successful transactions',
            description: 'Filter successful transactions to pick one',
            resolvedInput: 'Show successful transactions',
          },
        ]
      );
    }
    return {
      source: 'rule-based',
      originalText,
      intent: 'refund_transaction',
      entities: { transactionId: txIds[0] },
      confidence: 0.97,
      needsClarification: false,
      proposedPlan: [
        makeStep(1, 'refund_transaction', { id: txIds[0] }, `Process refund for ${txIds[0]} (Admin + confirmation)`),
      ],
    };
  }

  // 3. Compare transactions (supports typo "compar")
  if (/\bcompar(?:e)?\b|\bside[- ]by[- ]side\b|\bdiff\b/.test(lower)) {
    if (txIds.length < 2) {
      return buildAmbiguousResponse(
        originalText,
        'Please specify at least 2 transaction IDs to compare (e.g., TX-1001, TX-1002, TX-1003).',
        [
          {
            label: 'Compare TX-1001, TX-1002 and TX-1003',
            description: 'Compare anchor success, bank timeout, and fraud-flagged transactions',
            resolvedInput: 'Compare transactions TX-1001, TX-1002 and TX-1003',
          },
        ]
      );
    }
    return {
      source: 'rule-based',
      originalText,
      intent: 'compare_transactions',
      entities: { ids: txIds.slice(0, 5) },
      confidence: 0.98,
      needsClarification: false,
      proposedPlan: [
        makeStep(1, 'compare_items', { ids: txIds.slice(0, 5) }, `Compare ${txIds.slice(0, 5).join(', ')} side-by-side`),
      ],
    };
  }

  // 4. Generate report (supports typo "reprt", "preprae", or "csv of ... last month")
  if (
    /\brep(?:o)?rt\b|\bprep(?:a|ra)?e\b.*\b(?:data|pay(?:e)?m(?:e)?nts|summary)\b|\bcsv\b.*\b(?:last\s*month|previous\s*month|pichle\s*mahine|failed)\b/.test(
      lower
    )
  ) {
    const effectiveRange: DateRangePreset = dateRange ?? 'last_month';
    const effectiveStatus = status ?? (lower.includes('refund') ? 'refunded' : 'failed');
    const reportType =
      effectiveStatus === 'failed'
        ? 'failed_payments'
        : effectiveStatus === 'refunded'
        ? 'refund_ledger'
        : 'transactions_summary';

    const steps: PlannedStep[] = [];
    if (currentPage !== 'transactions') {
      steps.push(makeStep(steps.length + 1, 'navigate', { page: 'transactions' }, 'Navigate to Transactions page'));
    }
    steps.push(
      makeStep(
        steps.length + 1,
        'set_filter',
        { status: effectiveStatus, dateRange: effectiveRange, ...(reason ? { reason } : {}) },
        `Filter ${effectiveStatus} transactions (${effectiveRange})`
      )
    );
    steps.push(
      makeStep(
        steps.length + 1,
        'generate_report',
        {
          type: reportType,
          dateRange: effectiveRange,
          filters: { status: effectiveStatus, ...(reason ? { reason } : {}) },
        },
        `Generate ${reportType.replace(/_/g, ' ')} CSV report & save to Reports`
      )
    );
    steps.push(makeStep(steps.length + 1, 'navigate', { page: 'reports' }, 'Open Reports page to view saved report'));

    return {
      source: 'rule-based',
      originalText,
      intent: 'generate_report',
      entities: { type: reportType, dateRange: effectiveRange, status: effectiveStatus },
      confidence: 0.95,
      needsClarification: false,
      proposedPlan: steps,
    };
  }

  // 5. Explain / root-cause failure analysis ("Find why payments failed today", "what went wrong...")
  if (/\bwhy\b|\broot[- ]?cause\b|\bexplain\b|\banalyze\b|\binvestigate\b|\bwhat went wrong\b/.test(lower)) {
    if (txIds.length === 1) {
      return {
        source: 'rule-based',
        originalText,
        intent: 'explain_single_failure',
        entities: { transactionId: txIds[0] },
        confidence: 0.95,
        needsClarification: false,
        proposedPlan: [
          makeStep(1, 'navigate', { page: 'transactions' }, 'Navigate to Transactions page'),
          makeStep(2, 'open_transaction', { id: txIds[0] }, `Open ${txIds[0]} details`),
          makeStep(3, 'explain_failure', { transactionId: txIds[0] }, `Analyze failure root cause for ${txIds[0]}`),
        ],
      };
    }

    const effectiveRange: DateRangePreset = dateRange ?? 'today';
    const steps: PlannedStep[] = [];
    if (currentPage !== 'transactions') {
      steps.push(makeStep(steps.length + 1, 'navigate', { page: 'transactions' }, 'Navigate to Transactions page'));
    }
    steps.push(
      makeStep(
        steps.length + 1,
        'set_filter',
        { status: 'failed', dateRange: effectiveRange, ...(reason ? { reason } : {}) },
        `Filter failed transactions (${effectiveRange})`
      )
    );
    steps.push(
      makeStep(
        steps.length + 1,
        'explain_failure',
        { filter: { status: 'failed', dateRange: effectiveRange, ...(reason ? { reason } : {}) } },
        'Run root-cause breakdown & highlight top failure reason'
      )
    );

    return {
      source: 'rule-based',
      originalText,
      intent: 'explain_payment_failures',
      entities: { status: 'failed', dateRange: effectiveRange, reason },
      confidence: 0.96,
      needsClarification: false,
      proposedPlan: steps,
    };
  }

  // 6. Export CSV
  if (/\bexport\b|\bdownload csv\b|\bcsv\b/.test(lower)) {
    return {
      source: 'rule-based',
      originalText,
      intent: 'export_csv',
      entities: { scope: 'current_view' },
      confidence: 0.93,
      needsClarification: false,
      proposedPlan: [
        makeStep(1, 'export_csv', { scope: 'current_view' }, 'Export current transactions view to CSV'),
      ],
    };
  }

  // 7. Open specific transaction
  if (txIds.length === 1 && /\bopen\b|\bshow\b|\bview\b|\binspect\b|\bpull up\b|\bdetail\b|^tx-\d+$/i.test(lower)) {
    return {
      source: 'rule-based',
      originalText,
      intent: 'open_transaction',
      entities: { id: txIds[0] },
      confidence: 0.94,
      needsClarification: false,
      proposedPlan: [
        makeStep(1, 'navigate', { page: 'transactions' }, 'Navigate to Transactions page'),
        makeStep(2, 'open_transaction', { id: txIds[0] }, `Open details for ${txIds[0]}`),
      ],
    };
  }

  // 8. Pure filter command (also handles Hinglish "aaj ke failed payments dikhao")
  if (status || dateRange || reason || method || minAmount !== undefined) {
    const filterParams: Record<string, unknown> = {
      status: status ?? 'all',
      dateRange: dateRange ?? 'all',
      reason: reason ?? 'all',
      method: method ?? 'all',
      ...(minAmount !== undefined ? { minAmount } : {}),
    };
    const steps: PlannedStep[] = [];
    if (currentPage !== 'transactions') {
      steps.push(makeStep(1, 'navigate', { page: 'transactions' }, 'Navigate to Transactions page'));
    }
    steps.push(
      makeStep(steps.length + 1, 'set_filter', filterParams, 'Filter transactions by matching criteria')
    );

    return {
      source: 'rule-based',
      originalText,
      intent: 'filter_transactions',
      entities: filterParams,
      confidence: 0.91,
      needsClarification: false,
      proposedPlan: steps,
    };
  }

  // 9. Page navigation
  const pageMatch: Array<[RegExp, PageRoute, string]> = [
    [/\bdashboard\b|\bhome\b|\boverview\b/, 'dashboard', 'Navigate to Operations Dashboard'],
    [/\btransaction(?:s)?\b|\bpay(?:e)?m(?:e)?nt(?:s)?\b/, 'transactions', 'Navigate to Transactions page'],
    [/\bcustomer(?:s)?\b|\bmerchant(?:s)?\b/, 'customers', 'Navigate to Customers page'],
    [/\breport(?:s)?\b/, 'reports', 'Navigate to Reports page'],
    [/\baudit\b|\bhistory\b|\blog(?:s)?\b/, 'audit', 'Navigate to Audit Log page'],
  ];

  for (const [regex, page, desc] of pageMatch) {
    if (regex.test(lower)) {
      return {
        source: 'rule-based',
        originalText,
        intent: 'navigate',
        entities: { page },
        confidence: 0.9,
        needsClarification: false,
        proposedPlan: [makeStep(1, 'navigate', { page }, desc)],
      };
    }
  }

  // 10. Search query fallback ("search CloudScale", "find Aria Patel")
  const searchMatch = originalText.match(/^(?:search|find|lookup)\s+(.+)$/i);
  if (searchMatch && searchMatch[1].trim().length >= 2) {
    const q = searchMatch[1].trim();
    return {
      source: 'rule-based',
      originalText,
      intent: 'search_transactions',
      entities: { query: q },
      confidence: 0.84,
      needsClarification: false,
      proposedPlan: [
        makeStep(1, 'navigate', { page: 'transactions' }, 'Navigate to Transactions page'),
        makeStep(2, 'search_transactions', { query: q }, `Search transactions matching "${q}"`),
      ],
    };
  }

  // 11. Unrecognized or underspecified command -> ask for clarification rather than guessing
  return buildAmbiguousResponse(
    originalText,
    `I couldn't map "${originalText}" to a single unambiguous workflow. Pick a goal below:`
  );
}
