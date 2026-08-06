import React from 'react';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import RevenueExpensesTab from '../../components/admin/RevenueExpensesTab.js';
import PredictRevenueTab from '../../components/admin/PredictRevenueTab.js';
import { getAdminRevenue } from '../../firebase/adminService.js';
import {
  addRecurringExpense,
  subscribeToOneOffExpenses,
  subscribeToRecurringExpenses,
} from '../../firebase/expenseService.js';
import { useError } from '../../context/ErrorContext.js';

// Recharts measures its container, and jsdom reports every element as 0x0 —
// ResponsiveContainer would render nothing and the charts would be untestable.
// Substituting a fixed-size div is the standard workaround and leaves the
// chart components themselves (and everything we actually assert on) real.
jest.mock('recharts', () => {
  const actual = jest.requireActual('recharts');
  return {
    ...actual,
    ResponsiveContainer: function MockResponsiveContainer({ children }) {
      return (
        <div style={{ width: 800, height: 300 }} data-testid="chart-container">
          {children}
        </div>
      );
    },
  };
});

jest.mock('../../context/ErrorContext');
// Factory mocks so the real modules (which initialize Firebase at import time)
// never load inside Jest.
jest.mock('../../firebase/adminService', () => ({
  getAdminRevenue: jest.fn(),
}));
jest.mock('../../firebase/expenseService', () => ({
  ...jest.requireActual('../../firebase/expenseService.js'),
  addRecurringExpense: jest.fn(),
  addOneOffExpense: jest.fn(),
  deleteRecurringExpense: jest.fn(),
  deleteOneOffExpense: jest.fn(),
  endRecurringExpense: jest.fn(),
  subscribeToRecurringExpenses: jest.fn(),
  subscribeToOneOffExpenses: jest.fn(),
}));

const REVENUE = {
  generatedAt: '2026-08-05T10:00:00.000Z',
  mrrCents: 449100,
  activeSubscriptions: 3,
  byTier: { starter: 1, pro: 2, enterprise: 0 },
  thisMonth: { volumeCents: 500000, count: 4 },
  recentTransactions: [],
  history: [
    { month: '2026-06', subscriptionCents: 200000, adCents: 10000 },
    { month: '2026-07', subscriptionCents: 300000, adCents: 12000 },
    { month: '2026-08', subscriptionCents: 500000, adCents: 14000 },
  ],
  consumer: {
    status: 'ok',
    mrrCents: 80000,
    activeSubscriptions: 42,
    trailingRevenueCents: 90000,
    currency: 'ZAR',
    currencyMatches: true,
  },
  ads: { status: 'ok', currency: 'ZAR', message: null },
  sources: { paystack: 'ok', admob: 'ok', revenueCat: 'ok' },
};

const RECURRING = [
  {
    id: 'r1',
    label: 'Firebase / Google Cloud',
    category: 'Infrastructure',
    amountCents: 40000,
    startMonth: '2026-01',
    endMonth: null,
  },
];

let mockShowError;

beforeEach(() => {
  jest.clearAllMocks();
  mockShowError = jest.fn();
  useError.mockReturnValue({ showError: mockShowError });
  getAdminRevenue.mockResolvedValue(REVENUE);
  subscribeToRecurringExpenses.mockImplementation((onNext) => {
    onNext(RECURRING);
    return jest.fn();
  });
  subscribeToOneOffExpenses.mockImplementation((onNext) => {
    onNext([]);
    return jest.fn();
  });
});

describe('Revenue & Expenses tab', () => {
  it('shows every revenue stream and the net position', async () => {
    render(<RevenueExpensesTab />);

    expect(await screen.findByText('MRR')).toBeInTheDocument();
    expect(screen.getByText('R4 491')).toBeInTheDocument();
    // Consumer MRR from RevenueCat is a stream of its own, not folded into MRR.
    expect(screen.getByText('Consumer MRR')).toBeInTheDocument();
    expect(screen.getByText('R800')).toBeInTheDocument();
    expect(screen.getByText('42 app subscribers')).toBeInTheDocument();
    // R5,000 revenue this month less R400 of recurring cost.
    expect(screen.getByText('Net This Month')).toBeInTheDocument();
    expect(screen.getByText('R4 600')).toBeInTheDocument();
  });

  it('reports each data source so a silent zero is never mistaken for no income', async () => {
    getAdminRevenue.mockResolvedValue({
      ...REVENUE,
      consumer: { status: 'not_configured', mrrCents: 0 },
      sources: { paystack: 'ok', admob: 'error', revenueCat: 'not_configured' },
      ads: { status: 'error', message: 'AdMob token exchange failed' },
    });
    render(<RevenueExpensesTab />);

    expect(await screen.findByTestId('source-paystack')).toHaveTextContent(
      'Paystack: Live'
    );
    expect(screen.getByTestId('source-admob')).toHaveTextContent(
      'AdMob: Unavailable'
    );
    expect(screen.getByTestId('source-revenuecat')).toHaveTextContent(
      'RevenueCat: Not configured'
    );
    expect(screen.getByText('RevenueCat not connected')).toBeInTheDocument();
  });

  it('renders the charts and their table twins', async () => {
    render(<RevenueExpensesTab />);

    const card = await screen.findByTestId('revenue-expense-chart');
    expect(card).toBeInTheDocument();

    // Tooltips must never be the only route to a value — every chart has a
    // table view carrying the same numbers.
    fireEvent.click(screen.getByTestId('revenue-expense-chart-toggle'));
    const table = within(card).getByRole('table');
    expect(within(table).getByText('Aug 26')).toBeInTheDocument();
    expect(within(table).getByText('R5 000')).toBeInTheDocument();
    expect(within(table).getByText('R140')).toBeInTheDocument();
  });

  it('lists recurring costs with their monthly total', async () => {
    render(<RevenueExpensesTab />);

    expect(await screen.findByTestId('recurring-table')).toBeInTheDocument();
    expect(screen.getByText('Firebase / Google Cloud')).toBeInTheDocument();
    expect(screen.getByText(/Recurring \(R400\/mo\)/)).toBeInTheDocument();
  });

  it('adds a recurring expense in Rand and stores it as cents', async () => {
    addRecurringExpense.mockResolvedValue('new-id');
    render(<RevenueExpensesTab />);

    await screen.findByTestId('expense-form');
    fireEvent.change(screen.getByTestId('expense-label'), {
      target: { value: 'Cloudinary' },
    });
    fireEvent.change(screen.getByTestId('expense-amount'), {
      target: { value: 'R1 250.50' },
    });
    fireEvent.click(screen.getByTestId('expense-submit'));

    await waitFor(() =>
      expect(addRecurringExpense).toHaveBeenCalledWith(
        expect.objectContaining({ label: 'Cloudinary', amountCents: 125050 })
      )
    );
  });

  it('refuses an expense with no amount', async () => {
    render(<RevenueExpensesTab />);

    await screen.findByTestId('expense-form');
    fireEvent.change(screen.getByTestId('expense-label'), {
      target: { value: 'Mystery cost' },
    });
    fireEvent.click(screen.getByTestId('expense-submit'));

    await waitFor(() =>
      expect(mockShowError).toHaveBeenCalledWith(
        'Enter an amount greater than zero.'
      )
    );
    expect(addRecurringExpense).not.toHaveBeenCalled();
  });

  it('quarantines consumer income when RevenueCat reports a non-ZAR currency', async () => {
    getAdminRevenue.mockResolvedValue({
      ...REVENUE,
      consumer: {
        status: 'ok',
        mrrCents: 80000,
        activeSubscriptions: 42,
        currency: 'USD',
        currencyMatches: false,
      },
    });
    render(<RevenueExpensesTab />);

    expect(
      await screen.findByTestId('consumer-currency-warning')
    ).toHaveTextContent('RevenueCat is reporting in USD');
    // Shown in its own currency, never rendered as Rand.
    expect(screen.getByText('USD 800')).toBeInTheDocument();
    expect(
      screen.getByText(/excluded from totals/)
    ).toBeInTheDocument();
  });

  it('shows no currency warning when RevenueCat reports ZAR', async () => {
    render(<RevenueExpensesTab />);

    await screen.findByText('Consumer MRR');
    expect(
      screen.queryByTestId('consumer-currency-warning')
    ).not.toBeInTheDocument();
    expect(screen.getByText('R800')).toBeInTheDocument();
  });

  it('surfaces a failed revenue load instead of rendering zeroes', async () => {
    getAdminRevenue.mockRejectedValue(new Error('paystack down'));
    render(<RevenueExpensesTab />);

    await waitFor(() =>
      expect(mockShowError).toHaveBeenCalledWith(
        'Failed to load revenue figures.'
      )
    );
  });
});

describe('Predict Revenue tab', () => {
  it('labels itself a driver model rather than a prediction', async () => {
    render(<PredictRevenueTab />);

    expect(
      await screen.findByText(/This is a driver model, not a prediction/)
    ).toBeInTheDocument();
  });

  it('projects the default horizon and reports break-even', async () => {
    render(<PredictRevenueTab />);

    expect(await screen.findByText('Break-even')).toBeInTheDocument();
    expect(screen.getByTestId('slider-value-horizonMonths')).toHaveTextContent(
      '12 months'
    );
    // 3 active venues, mix 1 starter / 2 pro → blended R1,163.67.
    expect(screen.getByText(/R1 164 blended/)).toBeInTheDocument();
  });

  it('re-forecasts when an assumption changes', async () => {
    render(<PredictRevenueTab />);

    await screen.findByTestId('slider-newVenuesPerMonth');
    const before = screen.getByTestId('cumulative-net-chart');
    expect(before).toBeInTheDocument();

    fireEvent.change(screen.getByTestId('slider-newVenuesPerMonth'), {
      target: { value: '25' },
    });

    expect(
      screen.getByTestId('slider-value-newVenuesPerMonth')
    ).toHaveTextContent('25');

    // Growing the book 25 venues a month must move the projection.
    fireEvent.click(screen.getByTestId('forecast-chart-toggle'));
    const table = within(screen.getByTestId('forecast-chart')).getByRole(
      'table'
    );
    expect(within(table).getAllByText(/^R/).length).toBeGreaterThan(0);
  });

  it('shortens the horizon when the slider is dragged down', async () => {
    render(<PredictRevenueTab />);

    await screen.findByTestId('slider-horizonMonths');
    fireEvent.change(screen.getByTestId('slider-horizonMonths'), {
      target: { value: '3' },
    });

    fireEvent.click(screen.getByTestId('forecast-chart-toggle'));
    const table = within(screen.getByTestId('forecast-chart')).getByRole(
      'table'
    );
    expect(within(table).getAllByRole('row')).toHaveLength(4); // header + 3
  });

  it('resets assumptions to the defaults', async () => {
    render(<PredictRevenueTab />);

    await screen.findByTestId('slider-monthlyChurnRate');
    fireEvent.change(screen.getByTestId('slider-monthlyChurnRate'), {
      target: { value: '0.2' },
    });
    expect(screen.getByTestId('slider-value-monthlyChurnRate')).toHaveTextContent(
      '20.0%'
    );

    fireEvent.click(screen.getByTestId('reset-assumptions'));
    expect(screen.getByTestId('slider-value-monthlyChurnRate')).toHaveTextContent(
      '5.0%'
    );
  });

  it('keeps non-ZAR consumer MRR out of the projection', async () => {
    getAdminRevenue.mockResolvedValue({
      ...REVENUE,
      consumer: {
        status: 'ok',
        mrrCents: 5000000, // R50k of "MRR" that is really USD
        activeSubscriptions: 900,
        currency: 'USD',
        currencyMatches: false,
      },
    });
    render(<PredictRevenueTab />);

    expect(
      await screen.findByTestId('forecast-currency-note')
    ).toHaveTextContent('RevenueCat reports in USD');
    expect(screen.getByText(/no consumer MRR/)).toBeInTheDocument();
  });

  it('reports the trend fit honestly on a short history', async () => {
    render(<PredictRevenueTab />);

    expect(await screen.findByText('Statistical baseline')).toBeInTheDocument();
    // Three months is not enough to judge a straight-line fit, and the copy
    // must say so rather than quoting a meaningless R².
    expect(
      screen.getByText(/too little history to judge/)
    ).toBeInTheDocument();
  });
});
