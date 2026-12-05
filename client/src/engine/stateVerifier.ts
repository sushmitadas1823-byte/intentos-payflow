/**
 * Runs deterministic postcondition checks against live Zustand state
 * after every executed step to verify intended state transitions occurred.
 */
import type { ActionName } from '@intentos/shared';
import { ACTION_REGISTRY } from './actionRegistry';
import type { AppState } from '../store/useAppStore';

export interface VerificationResult {
  ok: boolean;
  message: string;
}

export function verifyActionPostcondition(
  action: ActionName,
  state: AppState,
  params: Record<string, unknown>
): VerificationResult {
  const def = ACTION_REGISTRY[action];
  if (!def) {
    return { ok: false, message: `Unknown action "${action}" cannot be verified.` };
  }
  try {
    return def.postcondition(state, params);
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Postcondition check threw an error',
    };
  }
}
