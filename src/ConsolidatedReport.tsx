import { useEffect, useState } from 'react';
import { api, decimal, formatCurrency } from './lib';
import { landingT as t } from './landing-messages';

const currencies = ['USD', 'EUR', 'BRL', 'PLN', 'UAH', 'GBP'] as const;
type Currency = (typeof currencies)[number];
type Report = {
  currency: Currency;
  revenue: number;
  spend: number;
  fees: number;
  profit: number;
  roi: number | null;
};
const metrics = [
  ['metric.revenue', 'revenue'],
  ['metric.spend', 'spend'],
  ['dashboard.metrics.fees', 'fees'],
  ['dashboard.metrics.net_profit', 'profit'],
  ['dashboard.metrics.roi', 'roi'],
] as const;

export default function ConsolidatedReport({
  project,
  start,
  end,
}: {
  project: string;
  start: string;
  end: string;
}) {
  const [open, setOpen] = useState(false);
  const [currency, setCurrency] = useState<Currency>(() => {
    const stored = localStorage.getItem('wt_display_currency');
    return currencies.find((value) => value === stored) ?? 'USD';
  });
  const [result, setResult] = useState<Report>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    setResult(undefined);
    setFailed(false);
    const query = new URLSearchParams({ project, start, end, currency });
    api<Report>('/dashboard/consolidated?' + query, { signal: controller.signal })
      .then((report) => {
        if (!controller.signal.aborted) setResult(report);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [open, currency, start, end, project]);
  return (
    <details
      className="panel consolidated-report"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>{t('dashboard.fx.title')}</summary>
      <div className="consolidated-heading">
        <label>
          {t('dashboard.fx.currency')}
          <select
            value={currency}
            onChange={(event) => {
              const next = event.target.value as Currency;
              setCurrency(next);
              localStorage.setItem('wt_display_currency', next);
            }}
          >
            {currencies.map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
        <p>{t('dashboard.fx.reference')}</p>
      </div>
      {failed ? (
        <p role="alert">{t('dashboard.fx.error')}</p>
      ) : result ? (
        <dl>
          {metrics.map(([label, key]) => (
            <div key={key}>
              <dt>{t(label)}</dt>
              <dd>
                {key === 'roi'
                  ? result.roi === null
                    ? '—'
                    : decimal(result.roi) + '%'
                  : formatCurrency(result[key], result.currency)}
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <p role="status">{t('dashboard.fx.loading')}</p>
      )}
    </details>
  );
}
