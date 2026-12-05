/**
 * Sequential workflow execution state machine with RBAC gating, automatic retry,
 * alternative fallback paths, pre-workflow snapshot rollback, and SQLite audit logging.
 */
import {
  formatCurrency,
  type ActionName,
  type AuditRun,
  type AuditStepRecord,
  type IntentParseResponse,
  type PlannedStep,
  type WorkflowOutcome,
} from '@intentos/shared';
import { api } from '../api/client';
import { useAppStore } from '../store/useAppStore';
import { ACTION_REGISTRY, UserCancelledError, type ExecutionContext } from './actionRegistry';
import { validateStepPermission } from './permissionValidator';
import { verifyActionPostcondition } from './stateVerifier';
import { validateAndOptimizePlan } from './workflowPlanner';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface ExecuteWorkflowOptions {
  stepDelayMs?: number;
  persistAudit?: boolean;
}

const SUMMARY_ACTION_PRIORITY: ActionName[] = [
  'refund_transaction',
  'generate_report',
  'explain_failure',
  'compare_items',
  'open_transaction',
  'export_csv',
  'select_transactions',
  'search_transactions',
  'set_filter',
  'navigate',
];

function selectMainOutcomeSummary(
  outputs: Array<{ action: ActionName; message: string }>
): string {
  for (const action of SUMMARY_ACTION_PRIORITY) {
    const match = outputs.find((o) => o.action === action && o.message.trim().length > 0);
    if (match) {
      return match.message;
    }
  }
  return `Completed ${outputs.length} step(s) successfully.`;
}

function createRunId(): string {
  return `RUN-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
}

async function persistAuditSafely(run: AuditRun, shouldPersist: boolean): Promise<void> {
  if (!shouldPersist) return;
  try {
    await api.createAuditRun(run);
    if (useAppStore.getState().currentPage === 'audit') {
      await useAppStore.getState().loadAuditRuns();
    }
  } catch (err) {
    console.warn('[Audit] Failed to persist audit run:', err);
  }
}

export async function executeWorkflowFromIntent(
  parsed: IntentParseResponse,
  options: ExecuteWorkflowOptions = {}
): Promise<AuditRun> {
  const stepDelayMs = options.stepDelayMs ?? 280;
  const persistAudit = options.persistAudit ?? true;
  const startedAt = performance.now();
  const runId = createRunId();
  const store = useAppStore.getState();
  const role = store.role;
  const user = store.userName;

  // Clarification required before execution
  if (parsed.needsClarification) {
    store.initWorkflowFromParse(runId, parsed, []);
    store.setWorkflowState({
      isRunning: false,
      outcome: 'clarification_required',
      summary: parsed.clarificationQuestion || 'Please clarify your intent.',
    });

    const clarRun: AuditRun = {
      id: runId,
      timestamp: new Date().toISOString(),
      user,
      role,
      originalText: parsed.originalText,
      intent: parsed.intent,
      source: parsed.source,
      confidence: parsed.confidence,
      plan: [],
      steps: [],
      outcome: 'clarification_required',
      durationMs: Math.round(performance.now() - startedAt),
      summary: parsed.clarificationQuestion || 'Clarification requested from user.',
    };
    await persistAuditSafely(clarRun, persistAudit);
    return clarRun;
  }

  const planCheck = validateAndOptimizePlan(parsed.proposedPlan, store.currentPage);
  if (!planCheck.valid) {
    const errSummary = `Plan rejected by schema validator: ${planCheck.errors.join(' | ')}`;
    store.initWorkflowFromParse(runId, parsed, []);
    store.setWorkflowState({
      isRunning: false,
      outcome: 'failed_rolled_back',
      summary: errSummary,
    });
    const badRun: AuditRun = {
      id: runId,
      timestamp: new Date().toISOString(),
      user,
      role,
      originalText: parsed.originalText,
      intent: parsed.intent,
      source: parsed.source,
      confidence: parsed.confidence,
      plan: parsed.proposedPlan,
      steps: [],
      outcome: 'failed_rolled_back',
      durationMs: Math.round(performance.now() - startedAt),
      summary: errSummary,
    };
    await persistAuditSafely(badRun, persistAudit);
    return badRun;
  }

  const plan = planCheck.normalizedPlan;
  const initialSteps: AuditStepRecord[] = plan.map((step) => {
    const perm = validateStepPermission(role, step.action);
    return {
      stepId: step.id,
      action: step.action,
      params: step.params,
      description: step.description,
      permissionRequired: perm.permission,
      permissionGranted: perm.allowed,
      permissionReason: perm.reason,
      status: 'pending',
      retried: false,
      verificationPassed: false,
      verificationMessage: 'Pending execution',
      durationMs: 0,
    };
  });

  store.initWorkflowFromParse(runId, parsed, initialSteps);

  // Capture pre-workflow snapshot for deterministic rollback
  const snapshot = store.captureSnapshot();

  const ctx: ExecutionContext = {
    getState: () => useAppStore.getState(),
    requestRefundConfirmation: (tx) =>
      new Promise<boolean>((resolve) => {
        useAppStore.getState().setWorkflowState({
          pendingConfirmation: {
            title: `Confirm Refund for ${tx.id}`,
            message: `Issue a refund of ${formatCurrency(tx.amount, true)} to ${tx.customerName} (${tx.merchant})?`,
            txId: tx.id,
            resolve,
          },
        });
      }),
  };

  const finalSteps: AuditStepRecord[] = [...initialSteps];
  const stepOutputs: Array<{ action: ActionName; message: string }> = [];
  let outcome: WorkflowOutcome = 'completed';
  let summary = `Completed ${plan.length} step(s) successfully.`;

  for (let i = 0; i < plan.length; i++) {
    const step = plan[i];
    const stepStart = performance.now();
    const def = ACTION_REGISTRY[step.action];
    const perm = validateStepPermission(role, step.action);

    // 1. Permission Gate
    if (!perm.allowed) {
      const blockedStep: AuditStepRecord = {
        ...finalSteps[i],
        permissionGranted: false,
        permissionReason: perm.reason,
        status: 'blocked',
        verificationPassed: false,
        verificationMessage: 'Skipped due to insufficient permissions',
        durationMs: Math.round(performance.now() - stepStart),
        error: perm.reason,
      };
      finalSteps[i] = blockedStep;
      useAppStore.getState().updateWorkflowStep(step.id, blockedStep);
      outcome = 'blocked';
      summary = `Blocked at step ${i + 1} (${step.action}): ${perm.reason}`;
      break;
    }

    useAppStore.getState().updateWorkflowStep(step.id, { status: 'running' });
    if (stepDelayMs > 0) await sleep(stepDelayMs);

    // 2. Precondition Gate
    const pre = def.preconditions(useAppStore.getState(), step.params);
    if (!pre.ok) {
      const failedPre: AuditStepRecord = {
        ...finalSteps[i],
        status: 'failed',
        verificationPassed: false,
        verificationMessage: pre.reason || 'Precondition failed',
        durationMs: Math.round(performance.now() - stepStart),
        error: pre.reason,
      };
      finalSteps[i] = failedPre;
      useAppStore.getState().updateWorkflowStep(step.id, failedPre);
      useAppStore.getState().restoreSnapshot(snapshot);
      outcome = 'failed_rolled_back';
      summary = `Precondition failed at ${step.action}: ${pre.reason}. State rolled back.`;
      break;
    }

    // 3. Execution + Retry + Alternative Path + State Verification
    let retried = false;
    let usedAlt = false;
    let execMessage = '';
    let stepError: string | undefined;
    let verified = false;
    let verifyMsg = '';

    let cancelledByUser = false;

    const runAttempt = async (useAlt = false) => {
      const fn = useAlt && def.alternativeExecutor ? def.alternativeExecutor : def.executor;
      const out = await fn(ctx, step.params);
      const check = verifyActionPostcondition(step.action, useAppStore.getState(), step.params);
      if (!check.ok) {
        throw new Error(`Verification failed: ${check.message}`);
      }
      return { out, check };
    };

    try {
      const { out, check } = await runAttempt(false);
      execMessage = out.message;
      verified = true;
      verifyMsg = check.message;
    } catch (firstErr) {
      if (firstErr instanceof UserCancelledError) {
        cancelledByUser = true;
        stepError = firstErr.message;
      } else {
        // Retry once automatically for transient errors
        retried = true;
        useAppStore.getState().updateWorkflowStep(step.id, {
          status: 'retried',
          retried: true,
          error: firstErr instanceof Error ? firstErr.message : 'Transient failure — retrying once...',
        });
        if (stepDelayMs > 0) await sleep(Math.min(stepDelayMs, 350));

        try {
          const { out, check } = await runAttempt(false);
          execMessage = `${out.message} (recovered on retry)`;
          verified = true;
          verifyMsg = check.message;
        } catch (retryErr) {
          if (retryErr instanceof UserCancelledError) {
            cancelledByUser = true;
            stepError = retryErr.message;
          } else if (def.alternativeExecutor) {
            try {
              const { out, check } = await runAttempt(true);
              execMessage = out.message;
              usedAlt = true;
              verified = true;
              verifyMsg = `${check.message} (via fallback path)`;
            } catch (altErr) {
              stepError = altErr instanceof Error ? altErr.message : 'Alternative path failed';
            }
          } else {
            stepError = retryErr instanceof Error ? retryErr.message : 'Execution failed after retry';
          }
        }
      }
    }

    const elapsed = Math.round(performance.now() - stepStart);

    if (verified) {
      const doneStep: AuditStepRecord = {
        ...finalSteps[i],
        status: 'verified',
        retried,
        usedAlternativePath: usedAlt,
        verificationPassed: true,
        verificationMessage: verifyMsg,
        durationMs: elapsed,
        error: undefined,
      };
      finalSteps[i] = doneStep;
      useAppStore.getState().updateWorkflowStep(step.id, doneStep);
      stepOutputs.push({ action: step.action, message: execMessage });
      summary = selectMainOutcomeSummary(stepOutputs);
    } else if (cancelledByUser) {
      const cancelledStep: AuditStepRecord = {
        ...finalSteps[i],
        status: 'failed',
        retried: false,
        verificationPassed: false,
        verificationMessage: 'Cancelled before committing mutation',
        durationMs: elapsed,
        error: stepError,
      };
      finalSteps[i] = cancelledStep;
      useAppStore.getState().updateWorkflowStep(step.id, cancelledStep);
      outcome = 'cancelled';
      summary = stepError || 'Action cancelled by operator.';
      break;
    } else {
      const rolledStep: AuditStepRecord = {
        ...finalSteps[i],
        status: 'rolled_back',
        retried,
        usedAlternativePath: usedAlt,
        verificationPassed: false,
        verificationMessage: stepError || 'Verification failed',
        durationMs: elapsed,
        error: stepError,
      };
      finalSteps[i] = rolledStep;
      useAppStore.getState().updateWorkflowStep(step.id, rolledStep);
      useAppStore.getState().restoreSnapshot(snapshot);
      outcome = 'failed_rolled_back';
      summary = `Step ${i + 1} (${step.action}) failed: ${stepError}. Previous UI state restored.`;
      break;
    }
  }

  useAppStore.getState().setWorkflowState({
    isRunning: false,
    outcome,
    summary,
  });

  const auditRun: AuditRun = {
    id: runId,
    timestamp: new Date().toISOString(),
    user,
    role,
    originalText: parsed.originalText,
    intent: parsed.intent,
    source: parsed.source,
    confidence: parsed.confidence,
    plan,
    steps: finalSteps,
    outcome,
    durationMs: Math.round(performance.now() - startedAt),
    summary,
  };

  await persistAuditSafely(auditRun, persistAudit);
  return auditRun;
}

export async function runSingleManualAction(
  action: ActionName,
  params: Record<string, unknown>
): Promise<{ ok: boolean; message: string }> {
  const def = ACTION_REGISTRY[action];
  const parsed = def.schema.safeParse(params);
  if (!parsed.success) {
    return {
      ok: false,
      message: `Schema validation failed: ${parsed.error.issues.map((i) => i.message).join(', ')}`,
    };
  }

  const perm = validateStepPermission(useAppStore.getState().role, action);
  if (!perm.allowed) {
    return { ok: false, message: `Blocked: ${perm.reason}` };
  }

  const ctx: ExecutionContext = {
    getState: () => useAppStore.getState(),
    requestRefundConfirmation: (tx) =>
      new Promise<boolean>((resolve) => {
        useAppStore.getState().setWorkflowState({
          pendingConfirmation: {
            title: `Confirm Refund for ${tx.id}`,
            message: `Issue a full refund of ${formatCurrency(tx.amount, true)} to ${tx.customerName} (${tx.merchant})?`,
            txId: tx.id,
            resolve,
          },
        });
      }),
  };

  try {
    const out = await def.executor(ctx, parsed.data);
    const verify = verifyActionPostcondition(action, useAppStore.getState(), parsed.data);
    return {
      ok: verify.ok,
      message: `${out.message} [${verify.message}]`,
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Manual action failed',
    };
  }
}

export function buildSingleStepPlan(
  action: ActionName,
  params: Record<string, unknown>,
  description: string
): PlannedStep {
  return {
    id: `step-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    action,
    params,
    description,
  };
}
