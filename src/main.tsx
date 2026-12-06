import React from 'react';
import ReactDOM from 'react-dom/client';
import { lazy, Suspense } from 'react';
import Landing from './Landing';
import LanguagePicker from './LanguagePicker';
import { t } from './i18n';
import './styles.css';

const App = lazy(() => import('./App'));
const BillingPilot = lazy(() => import('./BillingPilot'));
const dashboardPages = new Set([
  'overview',
  'campaigns',
  'sales',
  'visits',
  'whatsapp',
  'rules',
  'integrations',
  'notifications',
  'settings',
]);
const legacyDashboard = dashboardPages.has(window.location.hash.slice(1));
if (window.location.pathname === '/' && legacyDashboard) {
  window.history.replaceState(null, '', `/app${window.location.search}${window.location.hash}`);
}
const isDashboard = /^\/(app|login)\/?$/.test(window.location.pathname);
const isBilling = /^\/billing\/?$/.test(window.location.pathname);

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {isDashboard ? (
      <>
        <LanguagePicker />
        <Suspense
          fallback={
            <div className="site-loading" role="status">
              {t('Abrindo sua WeTrack…')}
            </div>
          }
        >
          <App />
        </Suspense>
      </>
    ) : isBilling ? (
      <Suspense
        fallback={
          <div className="site-loading" role="status">
            {t('Carregando…')}
          </div>
        }
      >
        <BillingPilot />
      </Suspense>
    ) : (
      <Landing />
    )}
  </React.StrictMode>,
);
