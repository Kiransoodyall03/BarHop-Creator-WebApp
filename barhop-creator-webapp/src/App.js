import React, { Suspense, lazy } from 'react';
import {
  BrowserRouter as Router,
  Routes,
  Route,
  Navigate,
} from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ErrorProvider } from './context/ErrorContext';
import { ThemeProvider } from './context/ThemeContext';
import { BorderCatalogProvider } from './context/BorderCatalogContext';
import {
  VerificationProvider,
  useVerification,
} from './context/VerificationContext';
import ErrorBoundary from './components/ErrorBoundary';
import { FullScreenSpinner } from './components/ui/Spinner';
import Landing from './pages/Landing';
import Register from './pages/Register';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import CreateVenue from './pages/CreateVenue';
import Preview from './pages/Preview';
import Settings from './pages/Settings';
import PricingDashboard from './pages/PricingDashboard';
import Reservations from './pages/Reservations';
import PrivacyPolicy from './pages/PrivacyPolicy';
import Terms from './pages/Terms';
import Refunds from './pages/Refunds';
import Legal from './pages/Legal';
import DeleteAccount from './pages/DeleteAccount';
import Pricing from './pages/Pricing';
import DashboardLayout from './components/DashboardLayout';
import { isAdmin } from './config/admin';

// Code-split: the admin console pulls in recharts for the finance tabs, which
// is ~124 kB gzipped. Exactly one account can reach /admin, so making every
// public visitor — and every Paystack reviewer loading /pricing — download a
// charting library they will never render is pure waste.
const AdminDashboard = lazy(() => import('./pages/AdminDashboard'));

function PublicRoute({ children }) {
  const { currentUser } = useAuth();
  if (!currentUser) return children;
  return (
    <Navigate to={isAdmin(currentUser) ? '/admin' : '/dashboard'} replace />
  );
}

// /register hosts the whole onboarding wizard, including Paystack
// business verification, so signed-in-but-unverified owners must be able
// to reach it — only verified owners are bounced to the dashboard.
export function RegisterRoute({ children }) {
  const { currentUser } = useAuth();
  const { verificationStatus } = useVerification();
  if (currentUser && isAdmin(currentUser))
    return <Navigate to="/admin" replace />;
  // No spinner while the status loads: signing up mid-form would unmount the
  // form, losing the answers and any bank error.
  if (currentUser && verificationStatus === 'VERIFIED')
    return <Navigate to="/dashboard" replace />;
  return children;
}

// The dashboard is exclusive to verified business owners: anyone who
// hasn't completed Paystack verification is sent back to finish the
// registration wizard.
function PrivateRoute({ children }) {
  const { currentUser } = useAuth();
  const { verificationStatus, loading } = useVerification();
  if (!currentUser) return <Navigate to="/login" replace />;
  // Admins aren't business owners — send them to their own console rather than
  // the verification-gated owner dashboard.
  if (isAdmin(currentUser)) return <Navigate to="/admin" replace />;
  if (loading) return <FullScreenSpinner />;
  if (verificationStatus !== 'VERIFIED')
    return <Navigate to="/register" replace />;
  return children;
}

// The admin console is gated purely by the account allowlist — admins skip the
// Paystack verification the owner dashboard requires.
function AdminRoute({ children }) {
  const { currentUser } = useAuth();
  if (!currentUser) return <Navigate to="/login" replace />;
  if (!isAdmin(currentUser)) return <Navigate to="/dashboard" replace />;
  return children;
}

function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <ErrorProvider>
          <AuthProvider>
            <VerificationProvider>
              {/* Live border catalog. Inside AuthProvider because the catalog
                  document requires a signed-in reader; its default value is the
                  built-in registry, so signed-out routes still render cards. */}
              <BorderCatalogProvider>
                <Router>
                  <Routes>
                    {/* Public Routes.
                      /pricing and the four legal documents are deliberately
                      unguarded: ECTA s43 requires them to be available
                      BEFORE anyone transacts, and Paystack's onboarding
                      audit browses the site signed out. */}
                    <Route path="/" element={<Landing />} />
                    <Route path="/pricing" element={<Pricing />} />
                    <Route path="/privacy" element={<PrivacyPolicy />} />
                    <Route path="/terms" element={<Terms />} />
                    <Route path="/refunds" element={<Refunds />} />
                    <Route path="/legal" element={<Legal />} />
                    <Route path="/delete-account" element={<DeleteAccount />} />
                    <Route
                      path="/register"
                      element={
                        <RegisterRoute>
                          <Register />
                        </RegisterRoute>
                      }
                    />
                    <Route
                      path="/login"
                      element={
                        <PublicRoute>
                          <Login />
                        </PublicRoute>
                      }
                    />

                    <Route
                      path="/admin"
                      element={
                        <AdminRoute>
                          <Suspense fallback={<FullScreenSpinner />}>
                            <AdminDashboard />
                          </Suspense>
                        </AdminRoute>
                      }
                    />

                    {/* Wrapped Dashboard Routes */}
                    <Route
                      element={
                        <PrivateRoute>
                          <DashboardLayout />
                        </PrivateRoute>
                      }
                    >
                      {/* Every route inside here renders under the sticky TopNav. */}
                      <Route path="/dashboard" element={<Dashboard />} />
                      <Route path="/settings" element={<Settings />} />
                      <Route path="/plans" element={<PricingDashboard />} />
                      <Route path="/reservations" element={<Reservations />} />
                      <Route path="/venue/create" element={<CreateVenue />} />
                      <Route path="/venue/edit/:id" element={<CreateVenue />} />
                      <Route path="/venue/preview/:id" element={<Preview />} />
                    </Route>
                  </Routes>
                </Router>
              </BorderCatalogProvider>
            </VerificationProvider>
          </AuthProvider>
        </ErrorProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
