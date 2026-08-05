import React, { useState } from 'react';
import {
  Area,
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { TableCellsIcon, ChartBarIcon } from '@heroicons/react/24/outline';
import { formatRand } from '../../lib/finance';

// ─────────────────────────────────────────────────────────────────────────────
// Charts — the admin console's data-visualisation primitives.
//
// ── Palette ────────────────────────────────────────────────────────────────
// SERIES below is the BarHop brand's blue/orange/green, snapped DOWN into the
// dark-mode lightness band (OKLCH L 0.48–0.67) and ordered so no adjacent pair
// collapses. It is a validated palette, not a hand-picked one:
//
//   validate_palette.js "#3596BC,#D9640D,#1F9A32" --mode dark --surface #2E2E2E
//   → lightness band PASS · chroma floor PASS · CVD separation PASS
//     normal-vision floor PASS · contrast PASS
//
// Two constraints came out of that and are worth not re-litigating:
//
//   * Brand orange (#F37110) and green (#2EB73E) are BOTH above the dark band
//     and collapse against each other under deuteranopia (ΔE 4.8). The darker
//     steps here hold the same hues and clear it.
//   * There is no legal FOURTH slot. Brand pink sits ΔE 11.2 from orange for
//     normal vision (below the 15 floor) and ΔE 3.6 from green under
//     deuteranopia — it cannot be adjacent to either. Three categorical series
//     is the cap here; anything more folds into "Other" or gets its own chart.
//
// Expenses are therefore NOT a fourth categorical series. They are an outflow
// against inflows — a different quantity class — and wear a neutral ink line.
// Profit/loss is a status judgement, so it wears POSITIVE/NEGATIVE, which are
// never used for series identity.
//
// ── Marks ──────────────────────────────────────────────────────────────────
// Bars cap at 24px with a 4px rounded data-end and a square baseline; lines are
// 2px; dots are r≥4 with a 2px surface ring; area fills are a ~10% wash. The
// 2px separation between stacked segments is drawn as a stroke in the SURFACE
// colour — that is the surface gap the spec asks for, not a border around the
// mark.
//
// Every chart ships a table view (the toggle in ChartCard). Tooltips enhance,
// they never gate: no value is reachable only by hovering.
// ─────────────────────────────────────────────────────────────────────────────

// The panel surface these charts sit on: bg-white/[0.04] over bg-brand-ink.
export const SURFACE = '#2E2E2E';

export const SERIES = {
  subscriptions: '#3596BC',
  ads: '#D9640D',
  consumer: '#1F9A32',
};

// Reserved for state, never for identity.
export const POSITIVE = '#1F9A32';
export const NEGATIVE = '#E73B5A';

// Expenses and projections: ink, not a hue.
const INK = 'rgba(255,255,255,0.72)';
const GRID = 'rgba(255,255,255,0.08)';
const AXIS_TEXT = 'rgba(255,255,255,0.45)';

const AXIS_PROPS = {
  stroke: GRID,
  tick: { fill: AXIS_TEXT, fontSize: 11, fontFamily: 'Space Mono, monospace' },
  tickLine: false,
};

/**
 * Compact Rand for axis ticks, where space is tight.
 *
 * @param {number} cents Integer cents.
 * @return {string} e.g. 'R15.0k'.
 */
const tickRand = (cents) => formatRand(cents, true);

// ==============================
//  TOOLTIP
// ==============================

// Values lead and labels follow — the reader already knows which series they
// are looking at and wants the number. Series are keyed with a short stroke
// rather than a filled box: at tooltip density a box is data-weight ink doing
// a label's job.
function ChartTooltip({ active, payload, label, formatter }) {
  if (!active || !payload || payload.length === 0) return null;
  const rows = payload.filter((row) => row.value !== undefined);

  return (
    <div className="rounded-lg border border-white/15 bg-[#1C1C1C] px-3 py-2 shadow-xl">
      <p className="font-mono text-[11px] uppercase tracking-wider text-white/50">
        {label}
      </p>
      <ul className="mt-1.5 flex flex-col gap-1">
        {rows.map((row) => (
          <li
            key={row.dataKey}
            className="flex items-baseline justify-between gap-4"
          >
            <span className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className="inline-block h-0.5 w-3 rounded-full"
                style={{ backgroundColor: row.color || row.stroke }}
              />
              <span className="font-mono text-xs text-white/60">
                {row.name}
              </span>
            </span>
            <span className="font-mono text-sm font-bold tabular-nums text-white">
              {formatter ? formatter(row.value) : formatRand(row.value)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ChartLegend({ payload }) {
  if (!payload || payload.length === 0) return null;
  return (
    <ul className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1 pt-3">
      {payload.map((entry) => (
        <li key={entry.value} className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className={`inline-block ${
              entry.type === 'line' ? 'h-0.5 w-4 rounded-full' : 'h-2.5 w-2.5 rounded-sm'
            }`}
            style={{ backgroundColor: entry.color }}
          />
          <span className="font-mono text-xs text-white/60">{entry.value}</span>
        </li>
      ))}
    </ul>
  );
}

// ==============================
//  CARD + TABLE VIEW
// ==============================

/**
 * Panel wrapper giving every chart a title and a table-view twin.
 *
 * The toggle is not decoration: colour-only encoding on a continuous scale is
 * not accessible on its own, and a tooltip that is the ONLY route to a value
 * gates it behind a pointer. The table is the WCAG-clean equivalent.
 *
 * @param {Object} props Component props.
 * @return {JSX.Element} The panel.
 */
export function ChartCard({
  title,
  subtitle,
  columns = [],
  rows = [],
  testId,
  children,
}) {
  const [showTable, setShowTable] = useState(false);
  const canTable = columns.length > 0 && rows.length > 0;

  return (
    <section
      data-testid={testId}
      className="rounded-2xl border border-white/10 bg-white/[0.04] p-6"
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="font-display text-base font-bold text-white">
            {title}
          </h3>
          {subtitle && (
            <p className="mt-1 font-mono text-xs text-white/50">{subtitle}</p>
          )}
        </div>
        {canTable && (
          <button
            type="button"
            data-testid={testId ? `${testId}-toggle` : undefined}
            onClick={() => setShowTable((shown) => !shown)}
            aria-pressed={showTable}
            className="flex shrink-0 items-center gap-1.5 rounded-lg border border-white/15 px-2.5 py-1.5 font-mono text-xs text-white/60 transition hover:border-white/30 hover:text-white"
          >
            {showTable ? (
              <ChartBarIcon className="h-4 w-4" aria-hidden="true" />
            ) : (
              <TableCellsIcon className="h-4 w-4" aria-hidden="true" />
            )}
            {showTable ? 'Chart' : 'Table'}
          </button>
        )}
      </div>

      <div className="mt-5">
        {showTable && canTable ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr>
                  {columns.map((column) => (
                    <th
                      key={column.key}
                      scope="col"
                      className={`border-b border-white/10 pb-2 font-mono text-[11px] uppercase tracking-wider text-white/50 ${
                        column.numeric ? 'text-right' : ''
                      }`}
                    >
                      {column.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, index) => (
                  <tr key={row.key || index}>
                    {columns.map((column) => (
                      <td
                        key={column.key}
                        className={`border-b border-white/5 py-2 font-mono text-sm ${
                          column.numeric
                            ? 'text-right tabular-nums text-white'
                            : 'text-white/70'
                        }`}
                      >
                        {row[column.key]}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          children
        )}
      </div>
    </section>
  );
}

// ==============================
//  REVENUE vs EXPENSES
// ==============================

/**
 * Stacked revenue streams with the expense run rate over them.
 *
 * Both quantities are Rand, so they legitimately share ONE axis — this is not
 * a dual-axis chart. Expenses ride as an ink line rather than a fourth stacked
 * segment because adding a cost to a stack of income would misstate the total.
 *
 * @param {Object} props Component props.
 * @return {JSX.Element} The chart.
 */
export function RevenueExpenseChart({ series }) {
  return (
    <ResponsiveContainer width="100%" height={300}>
      <ComposedChart
        data={series}
        margin={{ top: 8, right: 8, bottom: 0, left: 0 }}
      >
        <CartesianGrid stroke={GRID} vertical={false} />
        <XAxis dataKey="label" {...AXIS_PROPS} />
        <YAxis tickFormatter={tickRand} width={58} {...AXIS_PROPS} />
        <Tooltip
          cursor={{ fill: 'rgba(255,255,255,0.04)' }}
          content={<ChartTooltip />}
        />
        <Legend content={<ChartLegend />} />
        {/* stroke in the SURFACE colour IS the 2px surface gap between
            stacked segments — not a border drawn around the mark. */}
        <Bar
          dataKey="subscriptionCents"
          stackId="revenue"
          name="Subscriptions"
          fill={SERIES.subscriptions}
          stroke={SURFACE}
          strokeWidth={2}
          maxBarSize={24}
        />
        <Bar
          dataKey="adCents"
          stackId="revenue"
          name="Ad revenue"
          fill={SERIES.ads}
          stroke={SURFACE}
          strokeWidth={2}
          maxBarSize={24}
          radius={[4, 4, 0, 0]}
        />
        <Line
          type="monotone"
          dataKey="expenseCents"
          name="Expenses"
          stroke={INK}
          strokeWidth={2}
          strokeLinecap="round"
          dot={{ r: 4, fill: INK, stroke: SURFACE, strokeWidth: 2 }}
          activeDot={{ r: 6, fill: INK, stroke: SURFACE, strokeWidth: 2 }}
        />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

/**
 * Net profit per month as a diverging column chart around a zero baseline.
 *
 * Profit and loss MEAN good and bad, so they wear the reserved status colours
 * rather than categorical hues. Sign is also carried by the bar's side of the
 * zero rule and by the value in the table, so nothing depends on colour alone.
 *
 * @param {Object} props Component props.
 * @return {JSX.Element} The chart.
 */
export function NetProfitChart({ series }) {
  return (
    <ResponsiveContainer width="100%" height={240}>
      <ComposedChart
        data={series}
        margin={{ top: 8, right: 8, bottom: 0, left: 0 }}
      >
        <CartesianGrid stroke={GRID} vertical={false} />
        <XAxis dataKey="label" {...AXIS_PROPS} />
        <YAxis tickFormatter={tickRand} width={58} {...AXIS_PROPS} />
        <Tooltip
          cursor={{ fill: 'rgba(255,255,255,0.04)' }}
          content={<ChartTooltip />}
        />
        <ReferenceLine y={0} stroke="rgba(255,255,255,0.25)" />
        <Bar dataKey="netCents" name="Net" maxBarSize={24} radius={[4, 4, 0, 0]}>
          {series.map((row) => (
            <Cell
              key={row.month}
              fill={row.netCents >= 0 ? POSITIVE : NEGATIVE}
            />
          ))}
        </Bar>
      </ComposedChart>
    </ResponsiveContainer>
  );
}

/**
 * Operating costs by category.
 *
 * Categories are NOMINAL — vendor names have no natural order — so every bar
 * takes the same slot-1 hue. Colouring them darker-where-bigger would spend
 * the identity channel re-encoding what bar length already shows. One series
 * means no legend box: the title says what is plotted.
 *
 * @param {Object} props Component props.
 * @return {JSX.Element} The chart.
 */
export function ExpenseCategoryChart({ data }) {
  return (
    <ResponsiveContainer width="100%" height={Math.max(180, data.length * 38)}>
      <ComposedChart
        layout="vertical"
        data={data}
        margin={{ top: 4, right: 16, bottom: 0, left: 0 }}
      >
        <CartesianGrid stroke={GRID} horizontal={false} />
        <XAxis type="number" tickFormatter={tickRand} {...AXIS_PROPS} />
        <YAxis
          type="category"
          dataKey="category"
          width={130}
          {...AXIS_PROPS}
        />
        <Tooltip
          cursor={{ fill: 'rgba(255,255,255,0.04)' }}
          content={<ChartTooltip />}
        />
        <Bar
          dataKey="amountCents"
          name="Cost"
          fill={SERIES.subscriptions}
          maxBarSize={24}
          radius={[0, 4, 4, 0]}
        />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

// ==============================
//  FORECAST
// ==============================

/**
 * Actuals joined to the projection, with the uncertainty band behind it.
 *
 * The band is drawn from the model's own historical volatility, so on a short
 * history it correctly collapses to a bare line — no invented confidence. The
 * projected segment is dashed: dashing is banned on GRIDLINES because it adds
 * noise, but on a data line it is the conventional and honest signal that the
 * values are modelled rather than observed.
 *
 * @param {Object} props Component props.
 * @return {JSX.Element} The chart.
 */
export function ForecastChart({ data }) {
  return (
    <ResponsiveContainer width="100%" height={320}>
      <ComposedChart
        data={data}
        margin={{ top: 8, right: 8, bottom: 0, left: 0 }}
      >
        <CartesianGrid stroke={GRID} vertical={false} />
        <XAxis dataKey="label" {...AXIS_PROPS} />
        <YAxis tickFormatter={tickRand} width={58} {...AXIS_PROPS} />
        <Tooltip
          cursor={{ stroke: 'rgba(255,255,255,0.25)', strokeWidth: 1 }}
          content={<ChartTooltip />}
        />
        <Legend content={<ChartLegend />} />

        {/* ~10% wash, never a saturated block. */}
        <Area
          dataKey="bandCents"
          name="Forecast range"
          stroke="none"
          fill={SERIES.subscriptions}
          fillOpacity={0.1}
          baseValue="dataMin"
          legendType="rect"
          activeDot={false}
        />
        <Line
          type="monotone"
          dataKey="actualCents"
          name="Actual"
          stroke={SERIES.subscriptions}
          strokeWidth={2}
          strokeLinecap="round"
          connectNulls
          dot={false}
          activeDot={{
            r: 5,
            fill: SERIES.subscriptions,
            stroke: SURFACE,
            strokeWidth: 2,
          }}
        />
        <Line
          type="monotone"
          dataKey="projectedCents"
          name="Projected"
          stroke={SERIES.ads}
          strokeWidth={2}
          strokeDasharray="6 4"
          strokeLinecap="round"
          connectNulls
          dot={false}
          activeDot={{
            r: 5,
            fill: SERIES.ads,
            stroke: SURFACE,
            strokeWidth: 2,
          }}
        />
        <Line
          type="monotone"
          dataKey="expenseCents"
          name="Expenses"
          stroke={INK}
          strokeWidth={2}
          strokeLinecap="round"
          connectNulls
          dot={false}
          activeDot={{ r: 5, fill: INK, stroke: SURFACE, strokeWidth: 2 }}
        />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

/**
 * Cumulative net over the forecast horizon, with the break-even crossing
 * marked. Answers "when does this stop costing money", which is the one
 * question the forecast exists to answer.
 *
 * @param {Object} props Component props.
 * @return {JSX.Element} The chart.
 */
export function CumulativeNetChart({ data, breakEvenLabel }) {
  return (
    <ResponsiveContainer width="100%" height={240}>
      <ComposedChart
        data={data}
        margin={{ top: 8, right: 8, bottom: 0, left: 0 }}
      >
        <CartesianGrid stroke={GRID} vertical={false} />
        <XAxis dataKey="label" {...AXIS_PROPS} />
        <YAxis tickFormatter={tickRand} width={58} {...AXIS_PROPS} />
        <Tooltip
          cursor={{ stroke: 'rgba(255,255,255,0.25)', strokeWidth: 1 }}
          content={<ChartTooltip />}
        />
        <ReferenceLine y={0} stroke="rgba(255,255,255,0.25)" />
        {breakEvenLabel && (
          <ReferenceLine
            x={breakEvenLabel}
            stroke={POSITIVE}
            strokeWidth={2}
            label={{
              value: 'Break-even',
              position: 'insideTopRight',
              fill: 'rgba(255,255,255,0.7)',
              fontSize: 11,
              fontFamily: 'Space Mono, monospace',
            }}
          />
        )}
        <Area
          dataKey="cumulativeNetCents"
          name="Cumulative net"
          stroke={SERIES.consumer}
          strokeWidth={2}
          fill={SERIES.consumer}
          fillOpacity={0.1}
          activeDot={{
            r: 5,
            fill: SERIES.consumer,
            stroke: SURFACE,
            strokeWidth: 2,
          }}
        />
      </ComposedChart>
    </ResponsiveContainer>
  );
}
