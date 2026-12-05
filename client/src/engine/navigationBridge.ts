/**
 * Single-source-of-truth navigation bridge between React Router and Zustand.
 * Prevents bidirectional useEffect loops: when BrowserRouter is mounted,
 * ONLY committed Router location changes update store.currentPage, and
 * navigateAndWait() resolves only after both route commit and page mount.
 */
import type { PageRoute } from '@intentos/shared';
import { useAppStore } from '../store/useAppStore';

export function pageToPath(page: PageRoute): string {
  return page === 'dashboard' ? '/dashboard' : `/${page}`;
}

export function pathToPage(pathname: string): PageRoute | null {
  switch (pathname) {
    case '/':
    case '/dashboard':
      return 'dashboard';
    case '/transactions':
      return 'transactions';
    case '/customers':
      return 'customers';
    case '/reports':
      return 'reports';
    case '/audit':
      return 'audit';
    default:
      return null;
  }
}

type RouterNavigateFn = (path: string) => void;

interface RouteWaiter {
  targetPage: PageRoute;
  resolve: () => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

let activeRouterNavigate: RouterNavigateFn | null = null;
const waiters = new Set<RouteWaiter>();

function flushWaiters(): void {
  const state = useAppStore.getState();
  for (const waiter of Array.from(waiters)) {
    const routeCommitted = state.currentPage === waiter.targetPage;
    const pageMounted = !activeRouterNavigate || state.mountedPage === waiter.targetPage;
    if (routeCommitted && pageMounted) {
      clearTimeout(waiter.timer);
      waiters.delete(waiter);
      waiter.resolve();
    }
  }
}

export function registerRouterNavigate(fn: RouterNavigateFn): () => void {
  activeRouterNavigate = fn;
  return () => {
    if (activeRouterNavigate === fn) {
      activeRouterNavigate = null;
    }
  };
}

export function isRouterMounted(): boolean {
  return activeRouterNavigate !== null;
}

export function notifyRouteCommitted(page: PageRoute): void {
  useAppStore.getState().setCommittedPage(page);
  flushWaiters();
}

export function notifyPageMounted(page: PageRoute): void {
  useAppStore.getState().setMountedPage(page);
  flushWaiters();
}

export function requestNavigate(page: PageRoute): void {
  if (activeRouterNavigate) {
    activeRouterNavigate(pageToPath(page));
    return;
  }
  // Headless / unit-test mode without BrowserRouter: commit & mount synchronously
  const store = useAppStore.getState();
  store.setCommittedPage(page);
  store.setMountedPage(page);
  flushWaiters();
}

export function navigateAndWait(page: PageRoute, timeoutMs = 3000): Promise<void> {
  const current = useAppStore.getState();
  const alreadyCommitted = current.currentPage === page;
  const alreadyMounted = !activeRouterNavigate || current.mountedPage === page;

  if (alreadyCommitted && alreadyMounted) {
    return Promise.resolve();
  }

  return new Promise<void>((resolve, reject) => {
    const waiter: RouteWaiter = {
      targetPage: page,
      resolve,
      reject,
      timer: setTimeout(() => {
        waiters.delete(waiter);
        reject(new Error(`Timed out waiting for navigation to "${page}" to commit and mount.`));
      }, timeoutMs),
    };
    waiters.add(waiter);
    requestNavigate(page);
  });
}
