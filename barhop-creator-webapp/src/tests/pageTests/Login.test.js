import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import Login from '../../pages/Login';
import { useError } from '../../context/ErrorContext';
import { loginWithEmail, resetPassword } from '../../firebase/authService';

jest.mock(
  'react-router-dom',
  () => ({
    Link: function MockLink({ children, to }) {
      return <a href={to}>{children}</a>;
    },
    useNavigate: () => jest.fn(),
  }),
  { virtual: true }
);
jest.mock('react-google-button', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('../../context/ErrorContext');
jest.mock('../../firebase/authService', () => ({
  loginWithEmail: jest.fn(),
  loginWithGoogle: jest.fn(),
  resetPassword: jest.fn(),
}));
jest.mock('../../firebase/userService', () => ({
  createUserDocument: jest.fn(),
}));

describe('Login - forgot password', () => {
  const showError = jest.fn();
  const showSuccess = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    useError.mockReturnValue({ showError, showSuccess });
  });

  const ask = () => {
    render(<Login />);
    fireEvent.change(screen.getByLabelText('Email'), {
      target: { value: 'jane@example.com' },
    });
    fireEvent.click(screen.getByText('Forgot password?'));
  };

  it('gives the same answer whether or not the account exists', async () => {
    resetPassword.mockResolvedValueOnce();
    ask();
    await waitFor(() => expect(showSuccess).toHaveBeenCalledTimes(1));
    expect(resetPassword).toHaveBeenCalledWith('jane@example.com');

    resetPassword.mockRejectedValueOnce({ code: 'auth/user-not-found' });
    fireEvent.click(screen.getByText('Forgot password?'));
    await waitFor(() => expect(showSuccess).toHaveBeenCalledTimes(2));

    expect(showSuccess.mock.calls[1]).toEqual(showSuccess.mock.calls[0]);
    expect(showError).not.toHaveBeenCalled();
  });

  it('tells a suspended owner who to contact', async () => {
    loginWithEmail.mockRejectedValueOnce({ code: 'auth/user-disabled' });
    render(<Login />);
    fireEvent.submit(screen.getByLabelText('Email').closest('form'));
    await waitFor(() =>
      expect(showError).toHaveBeenCalledWith(
        expect.stringMatching(/suspended.*Email .+@/)
      )
    );
  });

  it('asks for an email first', () => {
    render(<Login />);
    fireEvent.click(screen.getByText('Forgot password?'));
    expect(showError).toHaveBeenCalledWith('Enter your email address first.');
    expect(resetPassword).not.toHaveBeenCalled();
  });
});
