/**
 * Server-side Gemini structured JSON intent parser with strict Zod validation
 * and automatic deterministic rule-based fallback on errors or timeouts.
 */
import {
  ActionParamSchemas,
  isPromptInjection,
  LlmIntentOutputSchema,
  parseIntentRuleBased,
  type IntentParseResponse,
  type PageRoute,
} from '@intentos/shared';

const SYSTEM_PROMPT = `You are the IntentOS Intent Interpreter & Workflow Planner for PayFlow, a Payments Operations Console.
Your ONLY job is to convert the user's natural language goal into a strict JSON object containing:
- intent (short snake_case label)
- entities (extracted parameters)
- confidence (0.0 to 1.0)
- needsClarification (boolean)
- clarificationQuestion (optional string when needsClarification=true)
- clarificationOptions (optional array of 2-4 {label, description, resolvedInput} when needsClarification=true)
- proposedPlan (ordered array of shortest valid steps: {id, action, params, description})

STRICT RULES:
1. You NEVER execute actions or invent data. You ONLY propose steps from this exact action catalog:
   - navigate: { page: "dashboard" | "transactions" | "customers" | "reports" | "audit" }
   - set_filter: { status?: "all"|"success"|"failed"|"pending"|"refunded", dateRange?: "all"|"today"|"7d"|"30d"|"last_month"|"90d", reason?: "all"|"INSUFFICIENT_FUNDS"|"CARD_EXPIRED"|"BANK_TIMEOUT"|"FRAUD_SUSPECTED"|"GATEWAY_ERROR", minAmount?: number|null (in INR / ₹), method?: "all"|"card"|"ach"|"wire"|"wallet" }
   - search_transactions: { query: string }
   - open_transaction: { id: "TX-XXXX" }
   - select_transactions: { ids?: string[], criteria?: { status?, reason?, limit? } }
   - compare_items: { ids: string[] (2 to 5 TX-XXXX ids) }
   - explain_failure: { transactionId?: "TX-XXXX", filter?: { status?, dateRange?, reason?, method? } }
   - generate_report: { type: "failed_payments"|"transactions_summary"|"customer_risk"|"refund_ledger", dateRange: "all"|"today"|"7d"|"30d"|"last_month"|"90d", filters?: {...}, title?: string }
   - refund_transaction: { id: "TX-XXXX", reason?: string }
   - export_csv: { scope: "current_view" | "selected" }
2. Choose the SHORTEST valid path. If currentPage is already "transactions", omit redundant navigate("transactions").
3. If the prompt is ambiguous (e.g., "show me the bad ones", "refund a payment" without TX-ID, "compare" with <2 IDs), set needsClarification=true, proposedPlan=[], and return 2-4 helpful clarificationOptions with concrete resolvedInput strings.`;

export async function parseIntentWithFallback(options: {
  text: string;
  currentPage?: PageRoute;
  forceFallback?: boolean;
}): Promise<IntentParseResponse> {
  const currentPage: PageRoute = options.currentPage ?? 'dashboard';
  const apiKey = process.env.GEMINI_API_KEY?.trim();

  // Never forward prompt-injection / bulk-override attempts to Gemini
  if (isPromptInjection(options.text)) {
    return parseIntentRuleBased(options.text, currentPage);
  }

  if (options.forceFallback || !apiKey) {
    return parseIntentRuleBased(options.text, currentPage);
  }

  const model = process.env.GEMINI_MODEL?.trim() || 'gemini-3.8-flash';
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(7000),
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: SYSTEM_PROMPT }],
        },
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: `Current page: ${currentPage}\nUser request: ${options.text}\nReturn ONLY valid JSON matching the schema.`,
              },
            ],
          },
        ],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: 'application/json',
        },
      }),
    });

    if (!response.ok) {
      throw new Error(`Gemini HTTP ${response.status}`);
    }

    const payload = (await response.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rawJsonText = payload.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawJsonText) {
      throw new Error('Empty Gemini response');
    }

    const parsedJson = JSON.parse(rawJsonText);
    const validated = LlmIntentOutputSchema.parse(parsedJson);

    // Also validate every individual step's params against the ActionRegistry schemas
    for (const step of validated.proposedPlan) {
      const schema = ActionParamSchemas[step.action];
      const check = schema.safeParse(step.params);
      if (!check.success) {
        throw new Error(`Invalid params from LLM for ${step.action}: ${check.error.message}`);
      }
      step.params = check.data as Record<string, unknown>;
    }

    return {
      source: 'gemini',
      originalText: options.text,
      intent: validated.intent,
      entities: validated.entities,
      confidence: validated.confidence,
      needsClarification: validated.needsClarification,
      clarificationQuestion: validated.clarificationQuestion,
      clarificationOptions: validated.clarificationOptions,
      proposedPlan: validated.proposedPlan,
    };
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'Unknown LLM error';
    console.warn(`[IntentOS] Gemini fallback triggered (${reason}); using deterministic parser.`);
    const fallback = parseIntentRuleBased(options.text, currentPage);
    return {
      ...fallback,
      warnings: [`Gemini unavailable or invalid (${reason}); used deterministic rule-based parser.`],
    };
  }
}
