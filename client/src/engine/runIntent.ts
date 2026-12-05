/**
 * High-level user intent runner.
 * Calls the server /api/intent/parse endpoint and falls back to the local
 * deterministic rule parser if the API is unreachable or cold-starting.
 */
import { parseIntentRuleBased, stripWrappingQuotes, type IntentParseResponse } from '@intentos/shared';
import { api } from '../api/client';
import { useAppStore } from '../store/useAppStore';
import { executeWorkflowFromIntent } from './workflowExecutor';

export async function runUserIntent(text: string): Promise<void> {
  const trimmed = stripWrappingQuotes(text);
  const state = useAppStore.getState();

  if (!trimmed) {
    state.setToast('Enter a goal (e.g. "Find why payments failed today") or pick a demo scenario.');
    return;
  }

  if (trimmed.length > 400) {
    state.setToast('Command exceeds 400 characters. Please shorten your request.');
    return;
  }

  state.setCommandModalOpen(false);

  let parsed: IntentParseResponse;
  try {
    parsed = await api.parseIntent({
      text: trimmed,
      currentPage: state.currentPage,
      forceFallback: state.forceRuleBasedParser,
    });
  } catch {
    // Emergency client-side fallback if backend intent endpoint is unreachable
    parsed = {
      ...parseIntentRuleBased(trimmed, state.currentPage),
      warnings: ['Backend intent endpoint unreachable; used local rule-based fallback.'],
    };
  }

  await executeWorkflowFromIntent(parsed);
}
