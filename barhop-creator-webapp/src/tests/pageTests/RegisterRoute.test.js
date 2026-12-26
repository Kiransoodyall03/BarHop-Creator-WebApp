import React, { useState } from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { RegisterRoute } from '../../App';
import { useAuth } from '../../context/AuthContext';
import { useVerification } from '../../context/VerificationContext';

jest.mock(
  'react-router-dom',
  () => ({
    Navigate: ({ to }) => <div>redirect {to}</div>,
    Link: () => null,
  }),
  { virtual: true }
);
jest.mock('../../context/AuthContext');
jest.mock('../../context/ErrorContext');
jest.mock('../../context/BorderCatalogContext', () => ({}));
jest.mock('../../context/VerificationContext', () => ({
  useVerification: jest.fn(),
}));
jest.mock('../../pages/Register', () => () => null);
jest.mock('../../pages/Login', () => () => null);
jest.mock('../../pages/Dashboard', () => () => null);
jest.mock('../../pages/CreateVenue', () => () => null);
jest.mock('../../pages/Preview', () => () => null);
jest.mock('../../pages/Settings', () => () => null);
jest.mock('../../pages/PricingDashboard', () => () => null);
jest.mock('../../pages/Reservations', () => () => null);
jest.mock('../../components/DashboardLayout', () => () => null);

function Form() {
  const [value, setValue] = useState('');
  return (
    <input
      aria-label="answer"
      value={value}
      onChange={(e) => setValue(e.target.value)}
    />
  );
}

const route = (
  <RegisterRoute>
    <Form />
  </RegisterRoute>
);

describe('RegisterRoute', () => {
  it('keeps the form and its answers while a new account signs in', () => {
    useAuth.mockReturnValue({ currentUser: null });
    useVerification.mockReturnValue({ loading: false });
    const { rerender } = render(route);
    fireEvent.change(screen.getByLabelText('answer'), {
      target: { value: 'Neon Nights' },
    });

    useAuth.mockReturnValue({ currentUser: { uid: 'u1' } });
    useVerification.mockReturnValue({ loading: true });
    rerender(route);
    useVerification.mockReturnValue({
      loading: false,
      verificationStatus: 'UNVERIFIED',
    });
    rerender(route);

    expect(screen.getByLabelText('answer')).toHaveValue('Neon Nights');
  });

  it('sends a verified owner to the dashboard', () => {
    useAuth.mockReturnValue({ currentUser: { uid: 'u1' } });
    useVerification.mockReturnValue({ verificationStatus: 'VERIFIED' });
    render(route);
    expect(screen.getByText('redirect /dashboard')).toBeInTheDocument();
  });
});
