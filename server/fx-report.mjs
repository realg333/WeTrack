import { z } from 'zod';
import { campaignCurrency, saleCurrency } from './currencies.mjs';
import { feeAmounts, readFees } from './fees.mjs';
import { money } from './domain.mjs';
import { campaignVisible } from './reporting.mjs';

export const displayCurrency = z.enum(['USD', 'EUR', 'BRL', 'PLN', 'UAH', 'GBP']);
const dayMs = 86400000;
const date = (time) => new Date(time).toISOString().slice(0, 10);
const rateSchema = z.array(
  z.object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    base: z.string(),
    quote: z.string(),
    rate: z.number().finite().positive(),
  }),
);
const unavailable = () => Object.assign(new Error('FX_RATE_UNAVAILABLE'), { status: 503 });

export function createFxReport(db, transport = fetch) {
  const cache = new Map();
  function rates(from, start, end, currency) {
    const key = [from, currency, start, end].join(':');
    const cached = cache.get(key);
    if (cached && cached.expires > Date.now()) return cached.promise;
    const today = date(Date.now());
    const params = new URLSearchParams({
      base: from,
      quotes: currency,
      from: date(Date.parse(start) - 14 * dayMs),
      to: end < today ? end : today,
    });
    const promise = (async () => {
      const response = await transport('https://api.frankfurter.dev/v2/rates?' + params, {
        signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) throw unavailable();
      return rateSchema
        .parse(await response.json())
        .filter((row) => row.base === from && row.quote === currency)
        .sort((a, b) => b.date.localeCompare(a.date));
    })().catch(() => {
      if (cache.get(key)?.promise === promise) cache.delete(key);
      throw unavailable();
    });
    cache.delete(key);
    if (cache.size >= 128) cache.delete(cache.keys().next().value);
    cache.set(key, { expires: Date.now() + 3600000, promise });
    return promise;
  }

  const sales = db.prepare(`
    SELECT s.day,${saleCurrency} AS currency,SUM(s.amount) AS revenue,COUNT(*) AS sales,
      SUM(CASE WHEN s.payment_method='credit_card' THEN s.amount ELSE 0 END) AS card_revenue,
      SUM(CASE WHEN s.payment_method='pix' THEN s.amount ELSE 0 END) AS pix_revenue
    FROM sales s LEFT JOIN campaigns c ON c.id=s.campaign_id
    WHERE s.project_id=? AND s.status='approved' AND s.day BETWEEN ? AND ?
      AND (c.id IS NULL OR (${campaignVisible}))
    GROUP BY s.day,${saleCurrency}
  `);
  const spending = db.prepare(`
    SELECT s.day,${campaignCurrency} AS currency,SUM(s.amount) AS spend
    FROM spend s JOIN campaigns c ON c.id=s.campaign_id
    WHERE c.project_id=? AND s.day BETWEEN ? AND ? AND (${campaignVisible})
    GROUP BY s.day,${campaignCurrency}
  `);
  return async (project, start, end, currency) => {
    const saleRows = sales.all(project, start, end);
    const spendRows = spending.all(project, start, end);
    const currencies = new Set([...saleRows, ...spendRows].map((row) => row.currency));
    currencies.delete(currency);
    const quotes = new Map(
      await Promise.all(
        [...currencies].map(async (original) => [
          original,
          await rates(original, start, end, currency),
        ]),
      ),
    );
    const rate = (row) => {
      if (row.currency === currency) return 1;
      const quote = quotes.get(row.currency).find(({ date }) => date <= row.day);
      if (!quote || Date.parse(row.day) - Date.parse(quote.date) > 14 * dayMs) throw unavailable();
      return quote.rate;
    };
    const feeConfig = readFees(db, project);
    let revenue = 0,
      fees = 0,
      spend = 0;
    for (const row of saleRows) {
      const exchange = rate(row);
      revenue += row.revenue * exchange;
      fees += feeAmounts(row.revenue, feeConfig, row).total_fees * exchange;
    }
    for (const row of spendRows) spend += row.spend * rate(row);
    revenue = money(revenue);
    spend = money(spend);
    fees = money(fees);
    const profit = money(revenue - spend - fees);
    return {
      currency,
      revenue,
      spend,
      fees,
      profit,
      roi: spend ? money((100 * profit) / spend) : null,
    };
  };
}
