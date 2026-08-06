import React, { useEffect, useMemo, useState } from 'react';
import { ArrowPathIcon } from '@heroicons/react/24/outline';
import { getAdminRevenue } from '../../firebase/adminService';
import {
  subscribeToOneOffExpenses,
  subscribeToRecurringExpenses,
} from '../../firebase/expenseService';
import {
  DEFAULT_USD_TO_ZAR,
  subscribeToFxSettings,
} from '../../firebase/financeSettingsService';
import { useError } from '../../context/ErrorContext';
import {
  DEFAULT_ASSUMPTIONS,
  buildFinanceSeries,
  forecastRevenue,
  formatMonthLabel,
  formatRand,
  monthKey,
  tierMixFromCounts,
  toZarCents,
} from '../../lib/finance';
import { ChartCard, CumulativeNetChart, ForecastChart } from '../ui/Charts';
import {
  BrandButton,
  BrandSpinner,
  PANEL,
  PANEL_HOVER,
  PanelTitle,
  WELL,
} from '../ui/Brand';

// ─────────────────────────────────────────────────────────────────────────────
// Predict Revenue — a DRIVER MODEL, and labelled as one in the UI.
//
// It projects the subscriber book forward as a stock-and-flow (churn out, new
// signups in), prices it at the real plan rates via the live tier mix, and
// compounds the ad and consumer lines at rates the operator sets on the
// sliders. Every output traces to an input visible on this screen.
//
// It is deliberately NOT a fitted ML model. With a year or less of monthly
// data there is nothing for one to learn that a trend line does not already
// capture, and a black box that cannot be interrogated is the wrong instrument
// for a decision about whether to keep spending. What we DO fit is an ordinary
// least-squares trend, reported with its R² so the operator can see how badly
// a straight line describes their actual history before trusting anything.
//
// The uncertainty band comes from the historical month-over-month volatility.
// On a short history that is zero and the band collapses onto the line — which
// is the honest result: we have no evidence about spread yet, so we do not
// draw a confidence interval we cannot justify.
//
// All maths lives in lib/finance.js and is unit-tested there. This file is
// wiring and controls.
// ─────────────────────────────────────────────────────────────────────────────

const THIS_MONTH = monthKey(new Date());

const SLIDERS = [
  {
    key: 'newVenuesPerMonth',
    label: 'New venues per month',
    min: 0,
    max: 40,
    step: 1,
    format: (v) => `${v}`,
    hint: 'Paying venues you sign each month.',
  },
  {
    key: 'monthlyChurnRate',
    label: 'Monthly churn',
    min: 0,
    max: 0.25,
    step: 0.005,
    format: (v) => `${(v * 100).toFixed(1)}%`,
    hint: 'Share of subscribed venues lost each month.',
  },
  {
    key: 'adGrowthRate',
    label: 'Ad revenue growth',
    min: -0.1,
    max: 0.4,
    step: 0.01,
    format: (v) => `${(v * 100).toFixed(0)}%`,
    hint: 'Month-over-month change in AdMob earnings.',
  },
  {
    key: 'consumerGrowthRate',
    label: 'Consumer MRR growth',
    min: -0.1,
    max: 0.4,
    step: 0.01,
    format: (v) => `${(v * 100).toFixed(0)}%`,
    hint: 'Month-over-month change in app subscription income.',
  },
  {
    key: 'expenseGrowthRate',
    label: 'Cost growth',
    min: 0,
    max: 0.2,
    step: 0.005,
    format: (v) => `${(v * 100).toFixed(1)}%`,
    hint: 'How fast your monthly running costs rise.',
  },
  {
    key: 'horizonMonths',
    label: 'Forecast horizon',
    min: 3,
    max: 36,
    step: 1,
    format: (v) => `${v} months`,
    hint: 'How far ahead to project. Further out means less certain.',
  },
];

function Slider({ spec, value, onChange }) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <label
          htmlFor={`slider-${spec.key}`}
          className="font-mono text-xs font-bold uppercase tracking-wider text-white/60"
        >
          {spec.label}
        </label>
        <span
          data-testid={`slider-value-${spec.key}`}
          className="font-mono text-sm font-bold tabular-nums text-white"
        >
          {spec.format(value)}
        </span>
      </div>
      <input
        id={`slider-${spec.key}`}
        data-testid={`slider-${spec.key}`}
        type="range"
        min={spec.min}
        max={spec.max}
        step={spec.step}
        value={value}
        onChange={(event) => onChange(spec.key, Number(event.target.value))}
        className="mt-2 h-1.5 w-full cursor-pointer appearance-none rounded-full bg-white/15 accent-brand-orange"
      />
      <p className="mt-1.5 font-mono text-[11px] leading-snug text-white/40">
        {spec.hint}
      </p>
    </div>
  );
}

function StatCard({ label, value, hint, tone }) {
  return (
    <div className={`${PANEL} ${PANEL_HOVER}`}>
      <p className="font-mono text-xs font-bold uppercase tracking-wider text-white/50">
        {label}
      </p>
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

function PredictRevenueTab() {
  const { showError } = useError();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [recurring, setRecurring] = useState([]);
  const [oneOff, setOneOff] = useState([]);
  const [fx, setFx] = useState({ usdToZar: DEFAULT_USD_TO_ZAR });
  const [assumptions, setAssumptions] = useState(DEFAULT_ASSUMPTIONS);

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

  // Only the RECURRING base is projected forward. A one-off is by definition
  // not a run rate, and compounding last month's laptop purchase for three
  // years would quietly wreck the forecast.
  const recurringBaseCents = useMemo(
    () =>
      recurring
        .filter((row) => !row.endMonth || row.endMonth >= THIS_MONTH)
        .reduce((sum, row) => sum + (row.amountCents || 0), 0),
    [recurring]
  );

  // Consumer MRR is converted into the model's ZAR base at the operator's
  // stored rate. Without a usable rate it contributes nothing rather than
  // being fed in raw — a USD figure treated as Rand would inflate the
  // projection and move break-even earlier, which is a wrong answer to the
  // one question this tab exists to answer.
  const consumerZar =
    data?.consumer?.status === 'ok'
      ? toZarCents(
          data.consumer.mrrCents || 0,
          data.consumer.currency,
          fx.usdToZar
        )
      : null;
  const consumerCounted = consumerZar !== null;

  const forecast = useMemo(
    () =>
      forecastRevenue({
        series,
        activeSubscriptions: data?.activeSubscriptions || 0,
        tierMix: tierMixFromCounts(data?.byTier),
        consumerMrrCents: consumerCounted ? consumerZar.cents : 0,
        recurringExpenseCents: recurringBaseCents,
        assumptions,
      }),
    [
      series,
      data,
      consumerCounted,
      consumerZar,
      recurringBaseCents,
      assumptions,
    ]
  );

  // Actuals and projection share one x-axis. Nulls keep the two lines from
  // being joined into one continuous claim about observed data.
  const chartData = useMemo(() => {
    const actuals = series.map((row) => ({
      label: row.label,
      actualCents: row.revenueCents,
      projectedCents: null,
      expenseCents: row.expenseCents,
      bandCents: null,
    }));
    const projected = forecast.rows.map((row) => ({
      label: row.label,
      actualCents: null,
      projectedCents: row.revenueCents,
      expenseCents: row.expenseCents,
      bandCents: [row.lowCents, row.highCents],
    }));
    // Bridge the seam so the dashed line starts where the solid one ends
    // rather than floating a month away from it.
    if (actuals.length && projected.length) {
      projected[0] = {
        ...projected[0],
        actualCents: null,
      };
      actuals[actuals.length - 1] = {
        ...actuals[actuals.length - 1],
        projectedCents: actuals[actuals.length - 1].actualCents,
      };
    }
    return [...actuals, ...projected];
  }, [series, forecast]);

  const setAssumption = (key, value) =>
    setAssumptions((prev) => ({ ...prev, [key]: value }));

  if (loading || !data) {
    return (
      <div className="flex items-center justify-center py-24">
        <BrandSpinner />
      </div>
    );
  }

  const last = forecast.rows[forecast.rows.length - 1];
  const trendFit = forecast.trend;
  const fitQuality =
    trendFit.n < 4
      ? 'too little history to judge'
      : `R² ${trendFit.r2.toFixed(2)} — ${
          trendFit.r2 > 0.7
            ? 'a straight line fits your history well'
            : 'your history is too erratic for a straight line'
        }`;

  return (
    <div className="flex flex-col gap-8">
      <div className={`${WELL} border-brand-orange/40`}>
        <p className="font-mono text-sm leading-relaxed text-white/70">
          <span className="font-bold text-white">
            This is a driver model, not a prediction.
          </span>{' '}
          It projects your subscriber book forward from the churn and
          acquisition rates you set below, prices it at your real plan rates,
          and grows the other lines at the rates you choose. Change an
          assumption and every number here moves. Treat it as a way to test
          scenarios, not as a forecast of what will happen.
        </p>
      </div>

      <div className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-5">
        <StatCard
          label={`Revenue in ${last ? formatMonthLabel(last.month) : '—'}`}
          value={formatRand(last?.revenueCents || 0)}
          hint={`From ${last?.subscribers || 0} venues at ${formatRand(
            forecast.arpuCents
          )} blended`}
        />
        <StatCard
          label="Net that month"
          value={formatRand(last?.netCents || 0)}
          tone={(last?.netCents || 0) < 0 ? 'negative' : undefined}
          hint={`Against ${formatRand(last?.expenseCents || 0)} of costs`}
        />
        <StatCard
          label="Break-even"
          value={
            forecast.breakEvenMonth
              ? formatMonthLabel(forecast.breakEvenMonth)
              : 'Not reached'
          }
          tone={forecast.breakEvenMonth ? undefined : 'negative'}
          hint={
            forecast.breakEvenMonth
              ? 'First month revenue covers costs'
              : 'Not within the horizon on these assumptions'
          }
        />
        <StatCard
          label="Cumulative net"
          value={formatRand(last?.cumulativeNetCents || 0)}
          tone={(last?.cumulativeNetCents || 0) < 0 ? 'negative' : undefined}
          hint="Total across the whole horizon"
        />
      </div>

      <div className={PANEL}>
        <PanelTitle
          title="Assumptions"
          subtitle="Every chart below re-renders as you move these."
          actions={
            <BrandButton
              variant="outline"
              size="sm"
              data-testid="reset-assumptions"
              onClick={() => setAssumptions(DEFAULT_ASSUMPTIONS)}
            >
              <ArrowPathIcon className="h-4 w-4" aria-hidden="true" />
              Reset
            </BrandButton>
          }
        />
        <div className="mt-6 grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
          {SLIDERS.map((spec) => (
            <Slider
              key={spec.key}
              spec={spec}
              value={assumptions[spec.key]}
              onChange={setAssumption}
            />
          ))}
        </div>
        <p className="mt-6 font-mono text-xs text-white/50">
          Starting from {data.activeSubscriptions} active venues at a blended{' '}
          {formatRand(forecast.arpuCents)}/month, {formatRand(
            recurringBaseCents
          )}
          /month of recurring costs, and{' '}
          {consumerCounted
            ? `${formatRand(consumerZar.cents)} of consumer MRR`
            : 'no consumer MRR'}
          .
          {consumerCounted && consumerZar.converted && (
            <> Converted at R{consumerZar.rate}/$.</>
          )}
          {data?.consumer?.status === 'ok' && !consumerCounted && (
            <>
              {' '}
              <span
                className="text-brand-orange"
                data-testid="forecast-currency-note"
              >
                Consumer income is excluded — RevenueCat reports in{' '}
                {data.consumer.currency || 'a non-ZAR currency'} and no
                exchange rate is set. Set one in Revenue &amp; Expenses.
              </span>
            </>
          )}
        </p>
      </div>

      <ChartCard
        testId="forecast-chart"
        title="Revenue forecast"
        subtitle={`Solid is what happened; dashed is modelled. The band is your own historical volatility (${(
          forecast.volatility * 100
        ).toFixed(0)}% monthly), widening with time.`}
        columns={[
          { key: 'label', label: 'Month' },
          { key: 'revenue', label: 'Revenue', numeric: true },
          { key: 'range', label: 'Range', numeric: true },
          { key: 'expenses', label: 'Expenses', numeric: true },
          { key: 'net', label: 'Net', numeric: true },
        ]}
        rows={forecast.rows.map((row) => ({
          key: row.month,
          label: row.label,
          revenue: formatRand(row.revenueCents),
          range: `${formatRand(row.lowCents, true)}–${formatRand(
            row.highCents,
            true
          )}`,
          expenses: formatRand(row.expenseCents),
          net: formatRand(row.netCents),
        }))}
      >
        <ForecastChart data={chartData} />
      </ChartCard>

      <ChartCard
        testId="cumulative-net-chart"
        title="Cumulative net over the horizon"
        subtitle="Where the line crosses zero is when the business has paid back what it burned."
        columns={[
          { key: 'label', label: 'Month' },
          { key: 'cumulative', label: 'Cumulative net', numeric: true },
          { key: 'subscribers', label: 'Venues', numeric: true },
        ]}
        rows={forecast.rows.map((row) => ({
          key: row.month,
          label: row.label,
          cumulative: formatRand(row.cumulativeNetCents),
          subscribers: row.subscribers,
        }))}
      >
        <CumulativeNetChart
          data={forecast.rows}
          breakEvenLabel={
            forecast.breakEvenMonth
              ? formatMonthLabel(forecast.breakEvenMonth)
              : null
          }
        />
      </ChartCard>

      <div className={PANEL}>
        <PanelTitle title="Statistical baseline" />
        <p className="mt-4 font-mono text-sm leading-relaxed text-white/70">
          Fitted against your {trendFit.n} months of actual revenue, an ordinary
          least-squares trend moves{' '}
          <span className="font-bold text-white">
            {formatRand(Math.round(trendFit.slope))}
          </span>{' '}
          per month. Fit: {fitQuality}.
        </p>
        <p className="mt-3 font-mono text-xs text-white/50">
          This is the sanity check on the driver model above. If the trend and
          the model disagree sharply, one of your assumptions is out of step
          with what has actually been happening.
        </p>
      </div>
    </div>
  );
}

export default PredictRevenueTab;
