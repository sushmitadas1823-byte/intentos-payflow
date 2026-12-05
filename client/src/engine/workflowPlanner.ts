import type { PageRoute, PlannedStep } from '@intentos/shared';
import { ACTION_REGISTRY } from './actionRegistry';

export interface PlanValidationResult {
  valid: boolean;
  errors: string[];
  normalizedPlan: PlannedStep[];
}

/**
 * Validates every step against the ActionRegistry's Zod parameter schema
 * and optimizes the plan into the shortest valid path for the current route.
 */
export function validateAndOptimizePlan(
  rawPlan: PlannedStep[],
  currentPage: PageRoute
): PlanValidationResult {
  const errors: string[] = [];
  const validated: PlannedStep[] = [];

  for (const step of rawPlan) {
    const def = ACTION_REGISTRY[step.action];
    if (!def) {
      errors.push(`Step ${step.id}: Unknown action "${step.action}".`);
      continue;
    }

    const parsed = def.schema.safeParse(step.params ?? {});
    if (!parsed.success) {
      const msg = parsed.error.issues.map((i) => `${i.path.join('.') || 'params'}: ${i.message}`).join('; ');
      errors.push(`Step ${step.id} (${step.action}): ${msg}`);
      continue;
    }

    validated.push({
      ...step,
      params: parsed.data as Record<string, unknown>,
    });
  }

  if (errors.length > 0) {
    return { valid: false, errors, normalizedPlan: [] };
  }

  // Shortest-path optimization: avoid redundant navigations, ensure required page preconditions
  const optimized: PlannedStep[] = [];
  let simulatedPage: PageRoute = currentPage;

  for (const step of validated) {
    if (step.action === 'navigate') {
      const targetPage = step.params.page as PageRoute;
      if (targetPage === simulatedPage) {
        // Already on target page -> skip redundant navigation to keep path shortest
        continue;
      }
      simulatedPage = targetPage;
      optimized.push(step);
      continue;
    }

    if (
      (step.action === 'set_filter' || step.action === 'search_transactions') &&
      simulatedPage !== 'transactions'
    ) {
      simulatedPage = 'transactions';
      optimized.push({
        id: `auto-nav-${Date.now()}-${optimized.length}`,
        action: 'navigate',
        params: { page: 'transactions' },
        description: 'Navigate to Transactions page',
      });
    }

    optimized.push(step);
  }

  return {
    valid: true,
    errors: [],
    normalizedPlan: optimized,
  };
}
