import { useEffect, useState, type FormEvent } from 'react';
import { ArrowUpRight } from 'lucide-react';
import LanguagePicker from './LanguagePicker';
import { api, mutate } from './lib';
import { landingT as t } from './landing-messages';
import './landing.css';

type Status = { configured: boolean; member?: boolean; status?: string; entitled?: boolean };

export default function BillingPilot() {
  const [status, setStatus] = useState<Status>();
  const [period, setPeriod] = useState('monthly');
  const [revision, setRevision] = useState(0);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setFailed(false);
    api<Status>('/billing/status', { signal: controller.signal })
      .then((value) => {
        if (!controller.signal.aborted) setStatus(value);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [revision]);

  async function checkout(event: FormEvent) {
    event.preventDefault();
    setFailed(false);
    setPending(true);
    try {
      const { url } = await mutate<{ url: string }>('/billing/checkout', 'POST', { period });
      if (new URL(url).origin !== 'https://checkout.stripe.com') throw new Error();
      location.assign(url);
    } catch {
      setFailed(true);
      setPending(false);
    }
  }

  return (
    <div className="landing lp-billing-pilot">
      <header className="lp-container lp-nav">
        <a href="/" className="lp-brand">
          WeTrack
        </a>
        <LanguagePicker inline />
      </header>
      <main className="lp-container">
        <section className="lp-access">
          <h1>{t('billing.title')}</h1>
          <p>{t('billing.description')}</p>
          {!status && !failed && <p role="status">{t('dashboard.fx.loading')}</p>}
          {status?.configured === false && <p>{t('billing.disabled')}</p>}
          {status?.configured && !status.member && (
            <a className="lp-button" href="/api/billing/login">
              {t('login')} <ArrowUpRight size={15} />
            </a>
          )}
          {status?.member && (
            <>
              {status.entitled ? (
                <p>{t('billing.active')}</p>
              ) : status.status === 'none' ? (
                <form onSubmit={checkout}>
                  <div className="lp-form-fields">
                    <label>
                      {t('pricing')}
                      <select value={period} onChange={(event) => setPeriod(event.target.value)}>
                        <option value="monthly">{t('offer.month')}</option>
                        <option value="annual">{t('offer.year')}</option>
                      </select>
                    </label>
                  </div>
                  <button className="lp-button" disabled={pending}>
                    {t('billing.checkout')}
                  </button>
                </form>
              ) : (
                <p>
                  {t('billing.pending')} ({status.status})
                </p>
              )}
              <button className="lp-secondary" onClick={() => setRevision((value) => value + 1)}>
                {t('billing.retry')}
              </button>
              <a className="lp-secondary" href="/api/billing/logout">
                {t('billing.logout')}
              </a>
            </>
          )}
          {failed && (
            <p role="alert" className="lp-form-error">
              {t('form.error')}
            </p>
          )}
        </section>
      </main>
    </div>
  );
}
