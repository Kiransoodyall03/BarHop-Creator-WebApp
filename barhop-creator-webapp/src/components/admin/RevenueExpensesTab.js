import React, { useEffect, useMemo, useState } from 'react';
import { PlusIcon, TrashIcon, StopCircleIcon } from '@heroicons/react/24/outline';
import { getAdminRevenue } from '../../firebase/adminService';
import {
  EXPENSE_CATEGORIES,
  KNOWN_VENDORS,
  addOneOffExpense,
  addRecurringExpense,
  deleteOneOffExpense,
  deleteRecurringExpense,
  endRecurringExpense,
  subscribeToOneOffExpenses,
  subscribeToRecurringExpenses,
} from '../../firebase/expenseService';
import { useError } from '../../context/ErrorContext';
import {
  DEFAULT_USD_TO_ZAR,
  saveFxRate,
  subscribeToFxSettings,
} from '../../firebase/financeSettingsService';
import {
  buildFinanceSeries,
  expensesForMonth,
  formatRand,
  monthKey,
  summariseSeries,
  toZarCents,
} from '../../lib/finance';
import {
  ChartCard,
  ExpenseCategoryChart,
  NetProfitChart,
  RevenueExpenseChart,
} from '../ui/Charts';
import {
  BrandButton,
  BrandInput,
  BrandLabel,
  BrandSelect,
  BrandSpinner,
  PANEL,
  PANEL_HOVER,
  PanelTitle,
  WELL,
  chipClasses,
} from '../ui/Brand';

// ─────────────────────────────────────────────────────────────────────────────
// Revenue & Expenses — the admin console's P&L view.
//
// THREE revenue streams, from three places, with different reliability:
//   * Paystack   — B2B venue subscriptions. Always live.
//   * AdMob      — consumer ad earnings, via the Reporting API. Estimated,
//                  settles over ~24h, and unconfigured until the operator
//                  completes the OAuth setup.
//   * RevenueCat — consumer in-app subscriptions. CURRENT STATE ONLY; the
//                  overview endpoint has no monthly back-series, so consumer
//                  income shows in the headline figures and feeds the forecast
//                  but is absent from the historical chart. Saying so in the
//                  UI matters more than quietly plotting a flat line.
//
// Expenses come from Firestore with a live listener (same pattern as the
// console's other collections) rather than through the callable, because the
// operator edits them right here and the table must update as they type.
// ─────────────────────────────────────────────────────────────────────────────

const THIS_MONTH = monthKey(new Date());

const BLANK_RECURRING = {
  label: '',
  category: EXPENSE_CATEGORIES[0],
  amountRand: '',
  vendor: '',
  startMonth: THIS_MONTH,
};

const BLANK_ONE_OFF = {
  label: '',
  category: EXPENSE_CATEGORIES[0],
  amountRand: '',
  vendor: '',
  date: new Date().toISOString().slice(0, 10),
};

/**
 * Parses a Rand amount typed by a human into integer cents.
 *
 * @param {string} value Raw input, e.g. '1 499.50' or 'R1,499'.
 * @return {number} Cents, or NaN when unparseable.
 */
function randToCents(value) {
  const cleaned = String(value).replace(/[^0-9.]/g, '');
  if (!cleaned) return NaN;
  const amount = Number(cleaned);
  return Number.isFinite(amount) ? Math.round(amount * 100) : NaN;
}

function StatCard({ label, value, hint, tone }) {
  return (
    <div className={`${PANEL} ${PANEL_HOVER}`}>
      <p className="font-mono text-xs font-bold uppercase tracking-wider text-white/50">
        {label}
      </p>
      {/* Proportional figures: tabular-nums makes a big standalone number
          look loose at display sizes. */}
      <p
        className={`mt-3 font-mono text-4xl font-bold leading-none ${
          tone === 'negative' ? 'text-brand-pink' : 'text-white'
        }`}
      >
        {value}
      </p>
      {hint && <p className="mt-2 font-mono text-xs text-white/50">{hint}</p>}
    </div>
  );
}

// A source that is off or broken must say so plainly — a silent zero would
// read as "we earned nothing", which is a different and much worse claim.
function SourceBadge({ name, status, message }) {
  const tone = { ok: 'success', not_configured: 'neutral', error: 'danger' };
  const copy = {
    ok: 'Live',
    not_configured: 'Not configured',
    error: 'Unavailable',
  };
  return (
    <span
      className={chipClasses(tone[status] || 'neutral')}
      title={message || undefined}
      data-testid={`source-${name.toLowerCase().replace(/\s/g, '-')}`}
    >
      {name}: {copy[status] || status}
    </span>
  );
}

function ExpenseForm({ onDone }) {
  const { showError } = useError();
  const [mode, setMode] = useState('recurring');
  const [recurring, setRecurring] = useState(BLANK_RECURRING);
  const [oneOff, setOneOff] = useState(BLANK_ONE_OFF);
  const [saving, setSaving] = useState(false);

  const isRecurring = mode === 'recurring';
  const form = isRecurring ? recurring : oneOff;
  const setForm = isRecurring ? setRecurring : setOneOff;
  const setField = (key) => (event) =>
    setForm((prev) => ({ ...prev, [key]: event.target.value }));

  const submit = async (event) => {
    event.preventDefault();
    const amountCents = randToCents(form.amountRand);
    if (!form.label.trim()) {
      showError('Give the expense a name.');
      return;
    }
    if (!Number.isFinite(amountCents) || amountCents <= 0) {
      showError('Enter an amount greater than zero.');
      return;
    }

    setSaving(true);
    try {
      if (isRecurring) {
        await addRecurringExpense({ ...recurring, amountCents });
        setRecurring(BLANK_RECURRING);
      } else {
        await addOneOffExpense({ ...oneOff, amountCents });
        setOneOff(BLANK_ONE_OFF);
      }
      onDone?.();
    } catch (error) {
      showError('Could not save the expense.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className={WELL} data-testid="expense-form">
      <div className="flex gap-2">
        {['recurring', 'one-off'].map((option) => (
          <button
            key={option}
            type="button"
            data-testid={`expense-mode-${option}`}
            aria-pressed={mode === option}
            onClick={() => setMode(option)}
            className={`rounded-full px-4 py-1.5 font-mono text-xs font-bold capitalize transition ${
              mode === option
                ? 'bg-brand-warm text-white'
                : 'text-white/50 hover:text-white'
            }`}
          >
            {option}
          </button>
        ))}
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div>
          <BrandLabel htmlFor="expense-label">Name</BrandLabel>
          <BrandInput
            id="expense-label"
            data-testid="expense-label"
            list={isRecurring ? 'known-vendors' : undefined}
            value={form.label}
            onChange={setField('label')}
            placeholder={isRecurring ? 'Firebase / Google Cloud' : 'Legal review'}
          />
          {isRecurring && (
            <datalist id="known-vendors">
              {KNOWN_VENDORS.map((vendor) => (
                <option key={vendor.label} value={vendor.label} />
              ))}
            </datalist>
          )}
        </div>

        <div>
          <BrandLabel htmlFor="expense-amount">Amount (R)</BrandLabel>
          <BrandInput
            id="expense-amount"
            data-testid="expense-amount"
            inputMode="decimal"
            value={form.amountRand}
            onChange={setField('amountRand')}
            placeholder="450.00"
          />
        </div>

        <div>
          <BrandLabel htmlFor="expense-category">Category</BrandLabel>
          <BrandSelect
            id="expense-category"
            data-testid="expense-category"
            value={form.category}
            onChange={setField('category')}
          >
            {EXPENSE_CATEGORIES.map((category) => (
              <option key={category} value={category}>
                {category}
              </option>
            ))}
          </BrandSelect>
        </div>

        <div>
          <BrandLabel htmlFor="expense-when">
            {isRecurring ? 'Starts (YYYY-MM)' : 'Date'}
          </BrandLabel>
          <BrandInput
            id="expense-when"
            data-testid="expense-when"
            type={isRecurring ? 'month' : 'date'}
            value={isRecurring ? recurring.startMonth : oneOff.date}
            onChange={setField(isRecurring ? 'startMonth' : 'date')}
          />
        </div>
      </div>

      <BrandButton
        type="submit"
        data-testid="expense-submit"
        disabled={saving}
        className="mt-4"
      >
        <PlusIcon className="h-4 w-4" aria-hidden="true" />
        {saving ? 'Saving…' : `Add ${isRecurring ? 'recurring' : 'one-off'} cost`}
      </BrandButton>
    </form>
  );
}

// RevenueCat has no ZAR option, so its dollars are converted here at a rate
// the operator owns. Stored, not fetched live, so a month's figures stay
// reproducible — see financeSettingsService.
function FxRateControl({ fx, currency }) {
  const { showError } = useError();
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    const rate = Number(String(draft).replace(/[^0-9.]/g, ''));
    if (!Number.isFinite(rate) || rate <= 0) {
      showError('Enter an exchange rate greater than zero.');
      return;
    }
    setSaving(true);
    try {
      await saveFxRate(rate);
      setDraft('');
    } catch (error) {
      showError('Could not save the exchange rate.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className={WELL} data-testid="fx-rate-control">
      <div className="flex flex-wrap items-end gap-4">
        <div className="min-w-[180px] flex-1">
          <BrandLabel htmlFor="fx-rate">
            Exchange rate (ZAR per USD)
          </BrandLabel>
          <BrandInput
            id="fx-rate"
            data-testid="fx-rate-input"
            inputMode="decimal"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder={fx.usdToZar ? String(fx.usdToZar) : '18.50'}
          />
        </div>
        <BrandButton type="submit" disabled={saving} data-testid="fx-rate-save">
          {saving ? 'Saving…' : 'Update rate'}
        </BrandButton>
      </div>
      <p className="mt-3 font-mono text-xs leading-relaxed text-white/50">
        {fx.usdToZar
          ? `Currently R${fx.usdToZar} per $1. `
          : 'No rate set yet. '}
        {currency || 'USD'} figures from RevenueCat are converted at this rate
        and labelled with it wherever they appear. It is stored rather than
        fetched live on purpose — a live rate would restate past months every
        time this page loads. Update it when it drifts.
      </p>
    </form>
  );
}

function RevenueExpensesTab() {
  const { showError } = useError();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [recurring, setRecurring] = useState([]);
  const [oneOff, setOneOff] = useState([]);
  const [fx, setFx] = useState({ usdToZar: DEFAULT_USD_TO_ZAR });

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const result = await getAdminRevenue();
        if (alive) setData(result);
      } catch (error) {
        showError('Failed to load revenue figures.');
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [showError]);

  useEffect(() => {
    const stopRecurring = subscribeToRecurringExpenses(setRecurring, () =>
      showError('Failed to load recurring expenses.')
    );
    const stopOneOff = subscribeToOneOffExpenses(setOneOff, () =>
      showError('Failed to load one-off expenses.')
    );
    const stopFx = subscribeToFxSettings(setFx, () =>
      showError('Failed to load the exchange rate.')
    );
    return () => {
      stopRecurring();
      stopOneOff();
      stopFx();
    };
  }, [showError]);

  const series = useMemo(
    () =>
      buildFinanceSeries({
        history: data?.history || [],
        recurring,
        oneOff,
      }),
    [data, recurring, oneOff]
  );

  const totals = useMemo(() => summariseSeries(series), [series]);
  const thisMonth = useMemo(
    () => expensesForMonth(recurring, oneOff, THIS_MONTH),
    [recurring, oneOff]
  );

  const categoryData = useMemo(() => {
    const merged = {};
    series.forEach((row) => {
      Object.entries(row.expensesByCategory).forEach(([category, cents]) => {
        merged[category] = (merged[category] || 0) + cents;
      });
    });
    return Object.entries(merged)
      .map(([category, amountCents]) => ({ category, amountCents }))
      .sort((a, b) => b.amountCents - a.amountCents);
  }, [series]);

  if (loading || !data) {
    return (
      <div className="flex items-center justify-center py-24">
        <BrandSpinner />
      </div>
    );
  }

  const consumer = data.consumer || {};
  const revenueThisMonth = data.thisMonth.volumeCents;

  // The page's base currency is Rand. RevenueCat cannot be set to ZAR, so its
  // dollar figures are converted at the operator's stored rate. A null result
  // means no usable rate yet — the figure is then shown in its own currency
  // and kept out of totals rather than guessed at.
  const consumerZar =
    consumer.status === 'ok'
      ? toZarCents(consumer.mrrCents || 0, consumer.currency, fx.usdToZar)
      : null;
  const consumerCounted = consumerZar !== null;
  const needsRate = consumer.status === 'ok' && !consumerCounted;

  // Only a convertible figure contributes to headline totals. Note this is
  // MRR, a run rate — it is added to the current month's revenue, but never
  // to the historical chart, which RevenueCat has no back-series for.
  const consumerContributionCents = consumerCounted ? consumerZar.cents : 0;

  const netThisMonth =
    revenueThisMonth + consumerContributionCents - thisMonth.totalCents;

  return (
    <div className="flex flex-col gap-8">
      {needsRate && (
        <div
          data-testid="fx-rate-warning"
          className={`${WELL} border-brand-orange/50`}
        >
          <p className="font-mono text-sm leading-relaxed text-white/80">
            <span className="font-bold text-brand-orange">
              RevenueCat reports in {consumer.currency || 'a non-ZAR currency'},
              and no exchange rate is set.
            </span>{' '}
            Consumer income is shown in its own currency and excluded from
            totals until you set a rate below — converting at a guess would
            corrupt every total on the page without showing it.
          </p>
        </div>
      )}

      {data.truncated && (
        <p className="font-mono text-sm text-brand-orange">
          Paystack holds more records than this page reads, so the real income
          is higher than shown.
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <SourceBadge name="Paystack" status={data.sources?.paystack} />
        <SourceBadge
          name="AdMob"
          status={data.sources?.admob}
          message={data.ads?.message}
        />
        <SourceBadge
          name="RevenueCat"
          status={data.sources?.revenueCat}
          message={consumer.message}
        />
      </div>

      <div className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-5">
        <StatCard
          label="MRR"
          value={formatRand(data.mrrCents)}
          hint={`${data.activeSubscriptions} active venue subscriptions`}
        />
        <StatCard
          label="Consumer MRR"
          value={
            consumerCounted
              ? formatRand(consumerZar.cents)
              : `${consumer.currency || '?'} ${(
                  (consumer.mrrCents || 0) / 100
                ).toLocaleString()}`
          }
          tone={consumer.status === 'ok' && !consumerCounted ? 'negative' : undefined}
          hint={
            consumer.status !== 'ok'
              ? 'RevenueCat not connected'
              : !consumerCounted
                ? `Reported in ${consumer.currency} — set a rate to include`
                : consumerZar.converted
                  ? `${consumer.activeSubscriptions || 0} subscribers · at R${consumerZar.rate}/$`
                  : `${consumer.activeSubscriptions || 0} app subscribers`
          }
        />
        <StatCard
          label="Revenue This Month"
          value={formatRand(revenueThisMonth + consumerContributionCents)}
          hint={
            consumerContributionCents
              ? `${data.thisMonth.count} transactions + consumer MRR`
              : `${data.thisMonth.count} transactions`
          }
        />
        <StatCard
          label="Expenses This Month"
          value={formatRand(thisMonth.totalCents)}
          hint={`${recurring.length} recurring · ${oneOff.length} one-off`}
        />
        <StatCard
          label="Net This Month"
          value={formatRand(netThisMonth)}
          tone={netThisMonth < 0 ? 'negative' : undefined}
          hint={netThisMonth < 0 ? 'Operating at a loss' : 'In profit'}
        />
      </div>

      <ChartCard
        testId="revenue-expense-chart"
        title="Revenue & expenses"
        subtitle="Last 12 months. Subscription and ad income stacked, operating costs over the top."
        columns={[
          { key: 'label', label: 'Month' },
          { key: 'subs', label: 'Subscriptions', numeric: true },
          { key: 'ads', label: 'Ads', numeric: true },
          { key: 'expenses', label: 'Expenses', numeric: true },
          { key: 'net', label: 'Net', numeric: true },
        ]}
        rows={series.map((row) => ({
          key: row.month,
          label: row.label,
          subs: formatRand(row.subscriptionCents),
          ads: formatRand(row.adCents),
          expenses: formatRand(row.expenseCents),
          net: formatRand(row.netCents),
        }))}
      >
        <RevenueExpenseChart series={series} />
      </ChartCard>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <ChartCard
          testId="net-profit-chart"
          title="Net profit by month"
          subtitle="Revenue less operating costs. Below the line is a loss."
          columns={[
            { key: 'label', label: 'Month' },
            { key: 'net', label: 'Net', numeric: true },
          ]}
          rows={series.map((row) => ({
            key: row.month,
            label: row.label,
            net: formatRand(row.netCents),
          }))}
        >
          <NetProfitChart series={series} />
        </ChartCard>

        <ChartCard
          testId="expense-category-chart"
          title="Where the money goes"
          subtitle="Total operating cost by category over the same 12 months."
          columns={[
            { key: 'category', label: 'Category' },
            { key: 'amount', label: 'Total', numeric: true },
          ]}
          rows={categoryData.map((row) => ({
            key: row.category,
            category: row.category,
            amount: formatRand(row.amountCents),
          }))}
        >
          {categoryData.length === 0 ? (
            <p className="py-12 text-center font-mono text-sm text-white/50">
              No expenses recorded yet — add your first cost below.
            </p>
          ) : (
            <ExpenseCategoryChart data={categoryData} />
          )}
        </ChartCard>
      </div>

      {consumer.status === 'ok' && (
        <div className={PANEL}>
          <PanelTitle
            title="Currency"
            subtitle="Paystack and AdMob report in Rand. RevenueCat cannot be set to ZAR, so its figures are converted here."
          />
          <div className="mt-5">
            <FxRateControl fx={fx} currency={consumer.currency} />
          </div>
        </div>
      )}

      <div className={PANEL}>
        <PanelTitle
          title="Operating costs"
          subtitle="Recurring costs repeat every month between their start and end. Ending one keeps it in past months rather than rewriting last year's profit."
        />
        <div className="mt-5">
          <ExpenseForm />
        </div>

        <div className="mt-6 overflow-x-auto">
          <h4 className="font-mono text-xs font-bold uppercase tracking-wider text-white/50">
            Recurring ({formatRand(
              recurring
                .filter((row) => !row.endMonth || row.endMonth >= THIS_MONTH)
                .reduce((sum, row) => sum + (row.amountCents || 0), 0)
            )}/mo)
          </h4>
          {recurring.length === 0 ? (
            <p className="mt-3 font-mono text-sm text-white/50">
              Nothing yet. Firebase, Netlify, Cloudinary, Foursquare, Sentry and
              Expo are the usual suspects.
            </p>
          ) : (
            <table className="mt-3 w-full text-left" data-testid="recurring-table">
              <tbody>
                {recurring.map((row) => {
                  const ended = row.endMonth && row.endMonth < THIS_MONTH;
                  return (
                    <tr key={row.id} className="border-t border-white/10">
                      <td className="py-3 pr-4 font-mono text-sm text-white/85">
                        {row.label}
                        {ended && (
                          <span className="ml-2 text-xs text-white/40">
                            ended {row.endMonth}
                          </span>
                        )}
                      </td>
                      <td className="py-3 pr-4 font-mono text-sm text-white/55">
                        {row.category}
                      </td>
                      <td className="py-3 pr-4 text-right font-mono text-sm font-bold tabular-nums text-white">
                        {formatRand(row.amountCents)}
                      </td>
                      <td className="py-3 text-right">
                        {!ended && (
                          <button
                            type="button"
                            title="Stop from this month"
                            data-testid={`end-recurring-${row.id}`}
                            onClick={() =>
                              endRecurringExpense(row.id, THIS_MONTH).catch(() =>
                                showError('Could not end that cost.')
                              )
                            }
                            className="mr-2 text-white/40 transition hover:text-brand-orange"
                          >
                            <StopCircleIcon className="h-5 w-5" />
                          </button>
                        )}
                        <button
                          type="button"
                          title="Delete (entered in error)"
                          data-testid={`delete-recurring-${row.id}`}
                          onClick={() =>
                            deleteRecurringExpense(row.id).catch(() =>
                              showError('Could not delete that cost.')
                            )
                          }
                          className="text-white/40 transition hover:text-brand-pink"
                        >
                          <TrashIcon className="h-5 w-5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {oneOff.length > 0 && (
          <div className="mt-8 overflow-x-auto">
            <h4 className="font-mono text-xs font-bold uppercase tracking-wider text-white/50">
              One-off
            </h4>
            <table className="mt-3 w-full text-left" data-testid="oneoff-table">
              <tbody>
                {oneOff.map((row) => (
                  <tr key={row.id} className="border-t border-white/10">
                    <td className="py-3 pr-4 font-mono text-sm text-white/85">
                      {row.label}
                    </td>
                    <td className="py-3 pr-4 font-mono text-sm text-white/55">
                      {row.date}
                    </td>
                    <td className="py-3 pr-4 font-mono text-sm text-white/55">
                      {row.category}
                    </td>
                    <td className="py-3 pr-4 text-right font-mono text-sm font-bold tabular-nums text-white">
                      {formatRand(row.amountCents)}
                    </td>
                    <td className="py-3 text-right">
                      <button
                        type="button"
                        title="Delete"
                        data-testid={`delete-oneoff-${row.id}`}
                        onClick={() =>
                          deleteOneOffExpense(row.id).catch(() =>
                            showError('Could not delete that cost.')
                          )
                        }
                        className="text-white/40 transition hover:text-brand-pink"
                      >
                        <TrashIcon className="h-5 w-5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <p className="font-mono text-xs text-white/50">
        Totals over the charted window: {formatRand(totals.revenueCents)} in,{' '}
        {formatRand(totals.expenseCents)} out, {formatRand(totals.netCents)} net
        ({Math.round(totals.marginRatio * 100)}% margin).{' '}
        {data.sources?.revenueCat === 'ok' &&
          'Consumer subscription income is in the headline figures but not the ' +
            'historical chart — RevenueCat reports current state only. '}
        Ad earnings are AdMob estimates and settle over about 24 hours.
      </p>
    </div>
  );
}

export default RevenueExpensesTab;
