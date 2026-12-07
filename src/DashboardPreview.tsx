import { Fragment, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  DollarSign,
  LayoutDashboard,
  Megaphone,
  Search,
  ShoppingBag,
  TrendingUp,
} from 'lucide-react';
import { Badge, Brand, RevenueChart } from './components';
import { language } from './i18n';
import { landingT as t } from './landing-messages';
import { brl, decimal, number, percent } from './lib';

const currency = language === 'pt-BR' ? 'BRL' : 'USD';
const money = (amount: number) => brl(amount, currency);
const ratio = (revenue: number, spend: number) => `${decimal(revenue / spend)}×`;
const campaignKeys = ['preview.prospect', 'preview.retarget'] as const;
type CampaignKey = (typeof campaignKeys)[number];
const campaigns = {
  'preview.prospect': {
    revenue: [610, 810, 950, 790, 1160, 1630, 1680],
    spend: [300, 340, 370, 345, 460, 620, 760],
    orders: 286,
    chargebacks: 4,
    chargebackAmount: 168,
    groups: [
      ['Meta Ads · 01', 0.63],
      ['Meta Ads · 02', 0.37],
    ],
  },
  'preview.retarget': {
    revenue: [370, 400, 520, 470, 660, 840, 950],
    spend: [70, 90, 130, 105, 160, 190, 220],
    orders: 142,
    chargebacks: 1,
    chargebackAmount: 39,
    groups: [
      ['Meta Ads · 03', 0.72],
      ['Meta Ads · 04', 0.28],
    ],
  },
} as const;
const days = Array.from({ length: 7 }, (_, index) =>
  new Date(Date.UTC(2026, 10, 30 + index)).toISOString().slice(0, 10),
);
const navigation = [
  ['preview.title', LayoutDashboard],
  ['preview.campaigns', Megaphone],
  ['preview.sales', ShoppingBag],
] as const;
const saleStatuses = {
  approved: ['preview.approved', 'green'],
  pending: ['preview.pending', 'amber'],
  chargeback: ['metric.chargebacks', 'red'],
} as const;
type SaleStatus = keyof typeof saleStatuses;
const sales: { id: string; campaign: CampaignKey; amount: number; status: SaleStatus }[] = [
  { id: 'WT-1048', campaign: 'preview.prospect', amount: 97, status: 'approved' },
  { id: 'WT-1047', campaign: 'preview.retarget', amount: 147, status: 'approved' },
  { id: 'WT-1046', campaign: 'preview.prospect', amount: 97, status: 'pending' },
  { id: 'WT-1045', campaign: 'preview.retarget', amount: 39, status: 'chargeback' },
  { id: 'WT-1044', campaign: 'preview.prospect', amount: 127, status: 'approved' },
];
const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);

function Overview({
  campaign,
  setCampaign,
}: {
  campaign: 'preview.all' | CampaignKey;
  setCampaign: (campaign: 'preview.all' | CampaignKey) => void;
}) {
  const [display, setDisplay] = useState<'revenue' | 'profit'>('revenue');
  const selected = campaign === 'preview.all' ? Object.values(campaigns) : [campaigns[campaign]];
  const daily = days.map((day, index) => {
    const revenue = sum(selected.map((row) => row.revenue[index]));
    const spend = sum(selected.map((row) => row.spend[index]));
    return { day, revenue, spend, profit: revenue - spend };
  });
  const revenue = sum(daily.map((day) => day.revenue));
  const spend = sum(daily.map((day) => day.spend));
  const profit = revenue - spend;
  const orders = sum(selected.map((row) => row.orders));
  const chargebacks = sum(selected.map((row) => row.chargebacks));
  const metrics = [
    [t('metric.revenue'), money(revenue), DollarSign, 'metric-revenue'],
    [t('metric.spend'), money(spend), ArrowUpRight, 'metric-spend'],
    [t('metric.profit'), money(profit), ArrowDownLeft, 'metric-profit'],
    ['ROAS', ratio(revenue, spend), TrendingUp, 'metric-roas'],
    ['ROI', percent((profit / spend) * 100)],
    [t('metric.chargebacks'), number(chargebacks)],
    [t('metric.chargebackRate'), percent((chargebacks / orders) * 100, 2)],
    [t('metric.chargebackAmount'), money(sum(selected.map((row) => row.chargebackAmount)))],
  ] as const;
  const labels = {
    chart: t('preview.chart'),
    revenue: t('metric.revenue'),
    profit: t('metric.profit'),
    spend: t('metric.spend'),
  };
  return (
    <>
      <div className="lp-demo-heading">
        <h2 id="lp-demo-title">{t('preview.title')}</h2>
        <div className="lp-demo-controls">
          <span>
            <CalendarDays size={14} aria-hidden="true" /> {t('preview.period')}
          </span>
          <select
            aria-label={t('preview.campaigns')}
            value={campaign}
            onChange={(event) => setCampaign(event.target.value as typeof campaign)}
          >
            {(['preview.all', ...campaignKeys] as const).map((key) => (
              <option value={key} key={key}>
                {t(key)}
              </option>
            ))}
          </select>
        </div>
      </div>
      <dl className="lp-metrics" aria-live="polite">
        {metrics.map(([label, value, Icon, metricClass], index) => (
          <div className={`metric-card ${metricClass ?? ''}`} key={label}>
            <dt className="metric-label">
              {label}
              {Icon && (
                <span className={`metric-symbol symbol-${index}`}>
                  <Icon size={14} />
                </span>
              )}
            </dt>
            <dd className="metric-value">{value}</dd>
          </div>
        ))}
      </dl>
      <figure className="panel lp-chart">
        <figcaption>
          <strong>{labels.chart}</strong>
          <div className="segmented small" role="group" aria-label={labels.chart}>
            {(['revenue', 'profit'] as const).map((key) => (
              <button
                type="button"
                key={key}
                className={display === key ? 'selected' : ''}
                aria-pressed={display === key}
                onClick={() => setDisplay(key)}
              >
                {labels[key]}
              </button>
            ))}
          </div>
        </figcaption>
        <div className="lp-chart-legend">
          <span>{labels[display]}</span>
          <span>{labels.spend}</span>
        </div>
        <RevenueChart data={daily} display={display} currency={currency} labels={labels} />
      </figure>
    </>
  );
}

function Campaigns() {
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState<CampaignKey | null>(null);
  const matches = campaignKeys.filter((key) =>
    t(key).toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
  );
  return (
    <>
      <div className="lp-demo-heading">
        <h2 id="lp-demo-title">{t('preview.campaigns')}</h2>
      </div>
      <section className="panel lp-demo-list">
        <label className="lp-demo-search">
          <Search size={15} aria-hidden="true" />
          <input
            type="search"
            aria-label={t('preview.search')}
            placeholder={t('preview.search')}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <div
          className="table-scroll"
          tabIndex={0}
          role="region"
          aria-label={t('preview.campaigns')}
        >
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">{t('preview.campaigns')}</th>
                <th scope="col">{t('metric.revenue')}</th>
                <th scope="col">{t('metric.spend')}</th>
                <th scope="col">ROAS</th>
                <th scope="col">ROI</th>
              </tr>
            </thead>
            <tbody>
              {matches.map((key) => {
                const row = campaigns[key];
                const revenue = sum(row.revenue);
                const spend = sum(row.spend);
                const open = expanded === key;
                const groupsId = `lp-campaign-groups-${key.split('.')[1]}`;
                return (
                  <Fragment key={key}>
                    <tr>
                      <td>
                        <button
                          type="button"
                          className="lp-demo-row-button"
                          aria-expanded={open}
                          aria-controls={groupsId}
                          onClick={() => setExpanded(open ? null : key)}
                        >
                          {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                          {t(key)}
                        </button>
                        <small>Meta Ads</small>
                      </td>
                      <td>{money(revenue)}</td>
                      <td>{money(spend)}</td>
                      <td>{ratio(revenue, spend)}</td>
                      <td>{percent((revenue / spend - 1) * 100)}</td>
                    </tr>
                    <tr id={groupsId} hidden={!open}>
                      <td colSpan={5} className="lp-demo-subtable">
                        <table className="data-table" aria-label={t('preview.adsets')}>
                          <thead>
                            <tr>
                              <th scope="col">{t('preview.adsets')}</th>
                              <th scope="col">{t('metric.revenue')}</th>
                              <th scope="col">{t('metric.spend')}</th>
                            </tr>
                          </thead>
                          <tbody>
                            {row.groups.map(([name, share]) => (
                              <tr key={name}>
                                <td>{name}</td>
                                <td>{money(revenue * share)}</td>
                                <td>{money(spend * share)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </td>
                    </tr>
                  </Fragment>
                );
              })}
              {!matches.length && (
                <tr>
                  <td colSpan={5}>{t('preview.empty')}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

function Sales() {
  const [status, setStatus] = useState<SaleStatus | 'all'>('all');
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState<string | null>(null);
  const matches = sales.filter(
    (sale) =>
      (status === 'all' || sale.status === status) &&
      `${sale.id} ${t(sale.campaign)}`
        .toLocaleLowerCase()
        .includes(query.trim().toLocaleLowerCase()),
  );
  return (
    <>
      <div className="lp-demo-heading">
        <h2 id="lp-demo-title">{t('preview.sales')}</h2>
      </div>
      <section className="panel lp-demo-list">
        <div className="lp-demo-sales-controls">
          <label className="lp-demo-search">
            <Search size={15} aria-hidden="true" />
            <input
              type="search"
              aria-label={t('preview.search')}
              placeholder={t('preview.search')}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          <select
            value={status}
            aria-label={t('preview.status')}
            onChange={(event) => setStatus(event.target.value as typeof status)}
          >
            <option value="all">{t('preview.allStatuses')}</option>
            <option value="approved">{t('preview.approved')}</option>
            <option value="pending">{t('preview.pending')}</option>
            <option value="chargeback">{t('metric.chargebacks')}</option>
          </select>
        </div>
        <div className="table-scroll" tabIndex={0} role="region" aria-label={t('preview.sales')}>
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">{t('preview.order')}</th>
                <th scope="col">{t('preview.amount')}</th>
                <th scope="col">{t('preview.status')}</th>
              </tr>
            </thead>
            <tbody>
              {matches.map((sale) => {
                const [label, tone] = saleStatuses[sale.status];
                const open = expanded === sale.id;
                const detailsId = `lp-sale-${sale.id}`;
                return (
                  <Fragment key={sale.id}>
                    <tr>
                      <td>
                        <button
                          type="button"
                          className="lp-demo-row-button"
                          aria-expanded={open}
                          aria-controls={detailsId}
                          onClick={() => setExpanded(open ? null : sale.id)}
                        >
                          {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                          {sale.id}
                        </button>
                      </td>
                      <td>{money(sale.amount)}</td>
                      <td>
                        <Badge tone={tone}>{t(label)}</Badge>
                      </td>
                    </tr>
                    <tr id={detailsId} hidden={!open}>
                      <td colSpan={3} className="lp-demo-sale-details">
                        <dl>
                          <div>
                            <dt>{t('preview.campaigns')}</dt>
                            <dd>{t(sale.campaign)}</dd>
                          </div>
                          <div>
                            <dt>{t('preview.source')}</dt>
                            <dd>Meta Ads</dd>
                          </div>
                        </dl>
                      </td>
                    </tr>
                  </Fragment>
                );
              })}
              {!matches.length && (
                <tr>
                  <td colSpan={3}>{t('preview.empty')}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

export default function DashboardPreview() {
  const [page, setPage] = useState<(typeof navigation)[number][0]>('preview.title');
  const [campaign, setCampaign] = useState<'preview.all' | CampaignKey>('preview.all');
  return (
    <section className="lp-demo" id="demo" aria-label={t('demo')}>
      <div className="lp-demo-sidebar">
        <Brand />
        <nav aria-label={t('navigation')}>
          {navigation.map(([key, Icon]) => (
            <button
              type="button"
              className={`nav-item ${page === key ? 'active' : ''}`}
              aria-current={page === key ? 'page' : undefined}
              aria-controls="lp-demo-content"
              key={key}
              onClick={() => setPage(key)}
            >
              <Icon size={16} aria-hidden="true" />
              <span>{t(key)}</span>
              {page === key && <span className="active-dot" />}
            </button>
          ))}
        </nav>
      </div>
      <div className="lp-demo-main">
        <header className="lp-demo-top">
          <span className="lp-demo-crumb">
            Workspace <ChevronRight size={12} /> <strong>{t(page)}</strong>
          </span>
          <Badge tone="blue">{t('preview.sample')}</Badge>
        </header>
        <div
          id="lp-demo-content"
          className="lp-demo-body"
          role="region"
          aria-labelledby="lp-demo-title"
        >
          {page === 'preview.title' && <Overview campaign={campaign} setCampaign={setCampaign} />}
          {page === 'preview.campaigns' && <Campaigns />}
          {page === 'preview.sales' && <Sales />}
        </div>
      </div>
    </section>
  );
}
