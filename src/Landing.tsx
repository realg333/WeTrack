import { useState, type FormEvent } from 'react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Check,
  Globe2,
  Link2,
  MousePointer2,
  Plus,
  Radio,
  Webhook,
} from 'lucide-react';
import LanguagePicker from './LanguagePicker';
import { language, locale } from './i18n';
import { formatCurrency, number } from './lib';
import { landingT as t } from './landing-messages';
import './landing.css';

const brazil = language === 'pt-BR';
const legalLanguage =
  language.split('-')[0] === 'es'
    ? 'es'
    : ['fr', 'de', 'zh-CN', 'ja', 'hi', 'ar'].includes(language)
      ? language
      : 'en';
const legalPath = brazil || import.meta.env.DEV ? '' : '/legal/' + legalLanguage;
const currency = brazil ? 'BRL' : 'USD';
const money = (amount: number) => formatCurrency(amount, currency, locale);
const periods = ['offer.month', 'offer.year'] as const;
const series = {
  'preview.all': [
    [980, 1210, 1470, 1260, 1820, 2470, 2630],
    [370, 430, 500, 450, 620, 810, 980],
  ],
  'preview.prospect': [
    [610, 810, 950, 790, 1160, 1630, 1680],
    [300, 340, 370, 345, 460, 620, 760],
  ],
  'preview.retarget': [
    [370, 400, 520, 470, 660, 840, 950],
    [70, 90, 130, 105, 160, 190, 220],
  ],
};
const chartDates = Array.from({ length: 7 }, (_, day) =>
  new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' }).format(
    Date.UTC(2026, 10, 30 + day),
  ),
);
const countryNames = new Intl.DisplayNames([locale], { type: 'region' });
const countries = [
  'AU',
  'BR',
  'CA',
  'DE',
  'ES',
  'FR',
  'GB',
  'ID',
  'IN',
  'IT',
  'MX',
  'MY',
  'NL',
  'PH',
  'PL',
  'PT',
  'RO',
  'RU',
  'SG',
  'TH',
  'UA',
  'US',
  'VN',
  'ZZ',
]
  .map((code) => [code, countryNames.of(code)!])
  .sort((a, b) => (a[0] === 'ZZ' ? 1 : b[0] === 'ZZ' ? -1 : a[1].localeCompare(b[1], locale)));

function Brand() {
  return (
    <a className="lp-brand" href="/" aria-label="WeTrack">
      <img src="/favicon.svg" alt="" width="34" height="34" />
      <span>
        we<span>track</span>
        <i />
      </span>
    </a>
  );
}

function DashboardPreview() {
  const [campaign, setCampaign] = useState<keyof typeof series>('preview.all');
  const [revenue, spend] = series[campaign];
  const totalRevenue = revenue.reduce((sum, amount) => sum + amount, 0);
  const totalSpend = spend.reduce((sum, amount) => sum + amount, 0);
  const largest = Math.max(...revenue);
  return (
    <section className="lp-demo" id="demo" aria-labelledby="lp-demo-title">
      <header className="lp-demo-top">
        <span className="lp-demo-window" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        <span>
          WeTrack / <strong>{t('preview.title')}</strong>
        </span>
        <span className="lp-sample">
          <i />
          {t('preview.sample')}
        </span>
      </header>
      <div className="lp-demo-body">
        <div className="lp-demo-heading">
          <div>
            <span>{t('preview.period')}</span>
            <h2 id="lp-demo-title">{t('preview.title')}</h2>
          </div>
          <label className="lp-filter">
            <BarChart3 size={14} aria-hidden="true" />
            <select
              aria-label={t('preview.title')}
              value={campaign}
              onChange={(event) => setCampaign(event.target.value as keyof typeof series)}
            >
              {(Object.keys(series) as (keyof typeof series)[]).map((key) => (
                <option value={key} key={key}>
                  {t(key)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <dl className="lp-metrics" aria-live="polite">
          <div>
            <dt>{t('metric.revenue')}</dt>
            <dd>{money(totalRevenue)}</dd>
          </div>
          <div>
            <dt>{t('metric.spend')}</dt>
            <dd>{money(totalSpend)}</dd>
          </div>
          <div>
            <dt>{t('metric.profit')}</dt>
            <dd>{money(totalRevenue - totalSpend)}</dd>
          </div>
        </dl>
        <figure className="lp-chart">
          <figcaption>
            <strong>{t('preview.chart')}</strong>
            <span>
              <i />
              {t('metric.revenue')}
            </span>
            <span>
              <i />
              {t('metric.spend')}
            </span>
          </figcaption>
          <div className="lp-chart-body" aria-hidden="true">
            {revenue.map((amount, day) => (
              <div key={day} className="lp-chart-day">
                <div className="lp-chart-bars">
                  <i style={{ height: `${(amount / largest) * 100}%` }} />
                  <i style={{ height: `${(spend[day] / largest) * 100}%` }} />
                </div>
                <small>{chartDates[day]}</small>
              </div>
            ))}
          </div>
        </figure>
        <div className="lp-demo-bottom">
          <span>
            <Radio size={14} /> Meta Ads
          </span>
          <span>
            <Link2 size={14} /> Click ID
          </span>
          <span>
            <Webhook size={14} /> Meta CAPI
          </span>
        </div>
      </div>
    </section>
  );
}

function getCheckout(annual: boolean) {
  try {
    const url = new URL(
      annual
        ? import.meta.env.VITE_CAKTO_ANNUAL_CHECKOUT_URL
        : import.meta.env.VITE_CAKTO_MONTHLY_CHECKOUT_URL,
    );
    if (
      url.origin === 'https://pay.cakto.com.br' &&
      !url.username &&
      !url.password &&
      url.pathname.length > 1
    )
      return url.href;
  } catch {
    // The sales form is available when a checkout has yet to be configured.
  }
}

function AccessForm() {
  const [status, setStatus] = useState<'idle' | 'pending' | 'success' | 'error'>('idle');
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setStatus('pending');
    try {
      const response = await fetch('/api/access-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: fields.get('email'),
          organization: fields.get('organization'),
          country: fields.get('country'),
          locale,
        }),
      });
      setStatus(response.ok ? 'success' : 'error');
    } catch {
      setStatus('error');
    }
  }
  return (
    <section className="lp-access" id="acesso" aria-labelledby="lp-access-title">
      <h3 id="lp-access-title">{t('offer.global')}</h3>
      <p>{t('offer.availability')}</p>
      {status === 'success' ? (
        <p className="lp-form-success" role="status">
          <Check size={18} /> {t('form.success')}
        </p>
      ) : (
        <form onSubmit={submit}>
          <div className="lp-form-fields">
            <label>
              {t('form.email')}
              <input name="email" type="email" autoComplete="email" required maxLength={254} />
            </label>
            <label>
              {t('form.org')}
              <input
                name="organization"
                autoComplete="organization"
                required
                minLength={2}
                maxLength={100}
              />
            </label>
            <label>
              {t('form.country')}
              <select
                name="country"
                required
                defaultValue={brazil ? 'BR' : ''}
                autoComplete="country"
              >
                <option value="">{t('form.choose')}</option>
                {countries.map(([code, name]) => (
                  <option value={code} key={code}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <button className="lp-button" disabled={status === 'pending'}>
            {t(status === 'pending' ? 'form.pending' : 'request')}
            <ArrowRight size={17} />
          </button>
          <p className="lp-privacy">
            {t('form.consent')} <a href={legalPath + '/privacy.html'}>{t('form.privacy')}</a>
          </p>
          {status === 'error' && (
            <p className="lp-form-error" role="alert">
              {t('form.error')}
            </p>
          )}
        </form>
      )}
    </section>
  );
}

const features = [
  ['product.click.title', 'product.click.copy', MousePointer2],
  ['product.match.title', 'product.match.copy', Webhook],
  ['product.measure.title', 'product.measure.copy', BarChart3],
] as const;

function FeeCalculator() {
  const [sales, setSales] = useState(1000);
  const [fee, setFee] = useState(0.14);
  return (
    <details className="lp-calculator" id="economia">
      <summary>{t('calculator.title')}</summary>
      <div className="lp-form-fields">
        <label>
          {t('calculator.count')} <output>{number(sales)}</output>
          <input
            type="range"
            min="100"
            max="30000"
            step="100"
            value={sales}
            onChange={(event) => setSales(Number(event.target.value))}
          />
        </label>
        <label>
          {t('calculator.fee')}
          <select value={fee} onChange={(event) => setFee(Number(event.target.value))}>
            {[0.14, 0.12, 0.07].map((value) => (
              <option key={value} value={value}>
                {money(value)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <dl className="lp-calculator-comparison" aria-live="polite">
        <div>
          <dt>{t('calculator.month')}</dt>
          <dd>{money(sales * fee)}</dd>
        </div>
        <div>
          <dt>{t('calculator.year')}</dt>
          <dd>{money(sales * fee * 12)}</dd>
        </div>
        <div>
          <dt>{t('calculator.wetrack')}</dt>
          <dd>{money(0)}</dd>
        </div>
      </dl>
      <p className="lp-privacy">{t('calculator.note')}</p>
    </details>
  );
}

export default function Landing() {
  const [annual, setAnnual] = useState(true);
  const billing = annual ? 238.8 : 29.9;
  const checkout = brazil ? getCheckout(annual) : undefined;
  return (
    <div className="landing">
      <a className="lp-skip" href="#conteudo">
        {t('skip')}
      </a>
      <header className="lp-header">
        <div className="lp-container lp-nav">
          <Brand />
          <nav aria-label={t('navigation')}>
            <a href="#recursos">{t('product')}</a>
            <a href="#plano">{t('pricing')}</a>
          </nav>
          <div className="lp-nav-actions">
            <LanguagePicker inline />
            <a className="lp-login" href="/app">
              {t('login')} <ArrowUpRight size={14} />
            </a>
            <a className="lp-button" href="#acesso">
              {t('request')} <ArrowUpRight size={16} />
            </a>
          </div>
        </div>
      </header>
      <main id="conteudo">
        <div className="lp-hero-wrap">
          <div className="lp-container lp-hero">
            <div className="lp-hero-copy">
              <p className="lp-kicker">
                <Radio size={15} /> {t('hero.category')}
              </p>
              <h1>
                {t('hero.title')} <em>{t('hero.accent')}</em>
              </h1>
              <p>{t('hero.copy')}</p>
              <div className="lp-actions">
                <a className="lp-button" href="#acesso">
                  {t('request')} <ArrowUpRight size={17} />
                </a>
                <a className="lp-secondary" href="#demo">
                  {t('demo')} <ArrowDown size={14} />
                </a>
              </div>
            </div>
            <DashboardPreview />
          </div>
        </div>
        <div className="lp-connections">
          <div className="lp-container">
            <p>{t('sources')}</p>
            <div>
              <b>Meta Ads</b>
              <b>WhatsApp Business</b>
              <b>Hotmart</b>
              <b>Cakto</b>
              <b>{'API & Webhooks'}</b>
            </div>
          </div>
        </div>
        <section className="lp-container lp-product" id="recursos">
          <p className="lp-kicker">
            <Link2 size={16} /> {t('product')}
          </p>
          <h2>{t('product.title')}</h2>
          <div className="lp-features">
            {features.map(([title, copy, Icon]) => (
              <article key={title}>
                <span className="lp-feature-icon">
                  <Icon size={22} />
                </span>
                <h3>{t(title)}</h3>
                <p>{t(copy)}</p>
              </article>
            ))}
          </div>
        </section>
        <div className="lp-offer" id="plano">
          <div className="lp-container lp-offer-grid">
            <div className="lp-offer-copy">
              <p className="lp-kicker">
                <Globe2 size={16} /> {t('pricing')}
              </p>
              <h2>{t('offer.title')}</h2>
              <p>{t('offer.copy')}</p>
              {brazil && (
                <>
                  <div className="lp-local-price">
                    <div className="lp-billing" role="group" aria-label={t('pricing')}>
                      {periods.map((label, index) => (
                        <button
                          key={label}
                          aria-pressed={annual === Boolean(index)}
                          onClick={() => setAnnual(Boolean(index))}
                        >
                          {t(label)}
                        </button>
                      ))}
                    </div>
                    <p className="lp-amount" aria-live="polite">
                      <strong>{money(annual ? 19.9 : 29.9)}</strong> {t('offer.perMonth')}
                    </p>
                    <p>{t(annual ? 'offer.billedYear' : 'offer.billedMonth', money(billing))}</p>
                    {checkout && (
                      <a className="lp-secondary" href={checkout}>
                        {t('offer.subscribe')} <ArrowUpRight size={16} />
                      </a>
                    )}
                  </div>
                  <FeeCalculator />
                </>
              )}
            </div>
            <AccessForm />
          </div>
        </div>
        <section className="lp-container lp-faq" id="duvidas">
          <h2>{t('faq.title')}</h2>
          <div>
            {(['setup', 'teams', 'billing'] as const).map((topic) => (
              <details key={topic}>
                <summary>
                  {t(`faq.${topic}.q`)} <Plus size={18} aria-hidden="true" />
                </summary>
                <p>{t(`faq.${topic}.a`)}</p>
              </details>
            ))}
          </div>
        </section>
      </main>
      <footer className="lp-container lp-footer">
        <Brand />
        <div>
          <a href={legalPath + '/terms.html'}>{t('footer.terms')}</a>
          <a href={legalPath + '/privacy.html'}>{t('form.privacy')}</a>
          <a href="/app">
            {t('login')} <ArrowUpRight size={13} />
          </a>
        </div>
        <span>© {new Date().getFullYear()} WeTrack</span>
      </footer>
    </div>
  );
}
