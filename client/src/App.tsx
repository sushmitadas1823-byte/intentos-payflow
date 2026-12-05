/**
 * Root PayFlow IntentOS application shell and React Router bindings.
 * Uses a single unidirectional Router -> Zustand sync via navigationBridge
 * so URL state and store state never ping-pong.
 */
import { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { useAppStore } from './store/useAppStore';
import { Layout } from './components/Layout';
import { CommandBar } from './components/CommandBar';
import { OnboardingBanner } from './components/OnboardingBanner';
import { DemoScenariosBar } from './components/DemoScenariosBar';
import { WorkflowTimeline } from './components/WorkflowTimeline';
import { CompareDrawer } from './components/CompareDrawer';
import { ConfirmRefundModal } from './components/ConfirmRefundModal';
import { DevToolsDrawer } from './components/DevToolsDrawer';
import { runUserIntent } from './engine/runIntent';
import { notifyRouteCommitted, pathToPage, registerRouterNavigate } from './engine/navigationBridge';
import { DashboardPage } from './pages/DashboardPage';
import { TransactionsPage } from './pages/TransactionsPage';
import { CustomersPage } from './pages/CustomersPage';
import { ReportsPage } from './pages/ReportsPage';
import { AuditLogPage } from './pages/AuditLogPage';

function AppShell() {
  const loadHealth = useAppStore((s) => s.loadHealth);
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    void loadHealth();
  }, [loadHealth]);

  // Register React Router's imperative navigate function once per mount
  useEffect(() => {
    return registerRouterNavigate((path) => {
      navigate(path, { replace: false });
    });
  }, [navigate]);

  // Unidirectional sync: ONLY committed Router location updates store.currentPage
  useEffect(() => {
    const mapped = pathToPage(location.pathname);
    if (mapped) {
      notifyRouteCommitted(mapped);
    }
  }, [location.pathname]);

  return (
    <Layout topSlot={<CommandBar />} rightSlot={<WorkflowTimeline />}>
      <OnboardingBanner />
      <DemoScenariosBar />
      <Routes>
        <Route path="/" element={<Navigate to="/dashboard" replace />} />
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/transactions" element={<TransactionsPage />} />
        <Route path="/customers" element={<CustomersPage />} />
        <Route path="/reports" element={<ReportsPage />} />
        <Route path="/audit" element={<AuditLogPage onReplay={(text) => void runUserIntent(text)} />} />
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
      <CompareDrawer />
      <ConfirmRefundModal />
      <DevToolsDrawer />
    </Layout>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <AppShell />
    </BrowserRouter>
  );
}

export default App;
