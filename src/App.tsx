import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { Login } from './pages/Login';
import { useState, useEffect, lazy, Suspense } from 'react';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { startSyncService, stopSyncService } from './services/syncService';
import { runAutoBackupIfNeeded } from './lib/backup';
import { startCloudSync, stopCloudSync } from './lib/cloud/cloudSync';
import { isHost } from './db/database';
import {
  getStoredUser, verifySession, onUnauthorized, isPublicClientRoute,
  isSuperadminRole, isAdminRole, type SessionUser,
} from './lib/auth';

// Pantallas bajo demanda: la carta QR del comensal y el celular del mozo no descargan todo el panel
const Layout = lazy(() => import('./components/Layout').then(m => ({ default: m.Layout })));
const Dashboard = lazy(() => import('./pages/Dashboard').then(m => ({ default: m.Dashboard })));
const TableMap = lazy(() => import('./pages/TableMap').then(m => ({ default: m.TableMap })));
const POS = lazy(() => import('./pages/POS').then(m => ({ default: m.POS })));
const Inventory = lazy(() => import('./pages/Inventory').then(m => ({ default: m.Inventory })));
const Finance = lazy(() => import('./pages/Finance').then(m => ({ default: m.Finance })));
const CashClose = lazy(() => import('./pages/CashClose').then(m => ({ default: m.CashClose })));
const Analytics = lazy(() => import('./pages/Analytics').then(m => ({ default: m.Analytics })));
const Loyalty = lazy(() => import('./pages/Loyalty').then(m => ({ default: m.Loyalty })));
const BillingDrafts = lazy(() => import('./pages/BillingDrafts').then(m => ({ default: m.BillingDrafts })));
const Settings = lazy(() => import('./pages/Settings').then(m => ({ default: m.Settings })));
const ClientSummary = lazy(() => import('./pages/ClientSummary').then(m => ({ default: m.ClientSummary })));
const MenuConfig = lazy(() => import('./pages/MenuConfig').then(m => ({ default: m.MenuConfig })));
const Security = lazy(() => import('./pages/Security').then(m => ({ default: m.Security })));
const Logs = lazy(() => import('./pages/Logs').then(m => ({ default: m.Logs })));
const WaiterMobile = lazy(() => import('./pages/WaiterMobile').then(m => ({ default: m.WaiterMobile })));
const Kitchen = lazy(() => import('./pages/Kitchen'));
const Help = lazy(() => import('./pages/Help'));
const Reservations = lazy(() => import('./pages/Reservations'));
const Mugs = lazy(() => import('./pages/Mugs'));
const Delivery = lazy(() => import('./pages/Delivery'));
const Promotions = lazy(() => import('./pages/Promotions'));
const Kegs = lazy(() => import('./pages/Kegs'));

const ScreenLoader = () => <div className="min-h-screen bg-slate-50 dark:bg-slate-950" />;

export default function App() {
  const location = useLocation();
  const isClientRoute = isPublicClientRoute();
  const [currentUser, setCurrentUser] = useState<SessionUser | null>(() => getStoredUser());
  const [checkingSession, setCheckingSession] = useState(!isClientRoute && !!getStoredUser());
  const isAuthenticated = !!currentUser;

  // Validar la sesión guardada contra el host (el rol nunca se toma de localStorage)
  useEffect(() => {
    if (isClientRoute) return;
    verifySession()
      .then(user => setCurrentUser(user))
      .finally(() => setCheckingSession(false));
    return onUnauthorized(() => setCurrentUser(null));
  }, [isClientRoute]);

  // Sincronización: solo con sesión válida (o en modo comensal para la carta QR)
  useEffect(() => {
    if (checkingSession) return;
    if (!isAuthenticated && !isClientRoute) return;
    startSyncService();
    return () => stopSyncService();
  }, [isAuthenticated, isClientRoute, checkingSession]);

  // Copia en la nube (Supabase del cliente): solo la PC principal, si está configurada
  useEffect(() => {
    if (!isHost) return;
    startCloudSync();
    return () => stopCloudSync();
  }, []);

  // Copia de seguridad automática diaria (solo en la PC principal)
  useEffect(() => {
    if (!isHost) return;
    const tick = () => runAutoBackupIfNeeded().catch(err => console.error('Backup automático falló', err));
    const first = setTimeout(tick, 15_000);
    const every = setInterval(tick, 60 * 60_000);
    return () => { clearTimeout(first); clearInterval(every); };
  }, []);

  const handleLogin = (user: SessionUser) => {
    setCurrentUser(user);
  };

  if (checkingSession) {
    return <div className="min-h-screen bg-slate-950" />;
  }

  if (!isAuthenticated && !isClientRoute) {
    return <Login onLogin={handleLogin} />;
  }

  // Redirect waiters directly to /mozo if they are on another admin page
  const isWaiter = currentUser?.role?.toLowerCase() === 'mozo';

  return (
    <ErrorBoundary resetKey={location.pathname}>
    <Suspense fallback={<ScreenLoader />}>
    <Routes>
      {isWaiter ? (
        <>
          <Route path="/mozo" element={<WaiterMobile />} />
          <Route path="*" element={<Navigate to="/mozo" replace />} />
        </>
      ) : (
        <>
          <Route path="/" element={<Layout />}>
            <Route index element={<Dashboard />} />
            <Route path="mapa" element={<TableMap />} />
            <Route path="reservas" element={<Reservations />} />
            <Route path="pos" element={<POS />} />
            <Route path="inventario" element={<Inventory />} />
            <Route path="finanzas" element={<Finance />} />
            <Route path="cierre" element={<CashClose />} />
            <Route path="analitica" element={<Analytics />} />
            <Route path="fidelizacion" element={<Loyalty />} />
            <Route path="vasos" element={<Mugs />} />
            <Route path="delivery" element={<Delivery />} />
            <Route path="promociones" element={<Promotions />} />
            <Route path="barriles" element={<Kegs />} />
            <Route path="facturacion" element={<BillingDrafts />} />
            <Route path="configuracion" element={<Settings />} />
            <Route path="carta" element={<MenuConfig />} />
            <Route path="seguridad" element={isAdminRole(currentUser?.role) ? <Security /> : <Navigate to="/" replace />} />
            <Route path="logs" element={isSuperadminRole(currentUser?.role) ? <Logs /> : <Navigate to="/" replace />} />
            <Route path="cocina" element={<Kitchen />} />
            <Route path="ayuda" element={<Help />} />
            <Route path="mozo" element={<WaiterMobile />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </>
      )}
      <Route path="cliente/:tableId" element={<ClientSummary />} />
    </Routes>
    </Suspense>
    </ErrorBoundary>
  );
}
