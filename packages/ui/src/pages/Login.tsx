import React, { useState } from 'react';
import { Box, Link, Typography } from '@mui/material';
import { Page } from '@proteinjs/ui';
import { uiRoutes } from '@proteinjs/user';
import { Helmet } from 'react-helmet';
import { useLocation } from 'react-router-dom';
import { AuthLayout } from '../auth/AuthLayout';
import { AuthTextField } from '../auth/AuthTextField';
import { AuthButton } from '../auth/AuthButton';
import { AuthFormError } from '../auth/AuthFormError';
import { AuthApi } from '../auth/AuthApi';
import { AuthFormFields } from '../auth/AuthFormFields';
import { AuthFieldErrors, AuthValidation } from '../auth/AuthValidation';
import { AuthPageProducts } from '../auth/AuthPageProduct';
import { ReturnTo } from '../auth/ReturnTo';

type LoginField = 'email' | 'password';

/**
 * What a navigation to the login page may carry in the router's location state: one plain sentence
 * for the person arriving (e.g. why they were just signed out), rendered in the page's message seat
 * above the fields. The state key is this page's API; anything that is not a non-empty string is no
 * message.
 *
 * Where the sign-in should land travels separately, in the URL's fragment (`#returnTo=<path>`,
 * `ReturnTo`): state is lost on a reload of the page, the fragment is not.
 */
export type LoginLocationState = { message?: string };

function arrivalMessage(state: unknown): string | undefined {
  const message = (state as LoginLocationState | null | undefined)?.message;
  return typeof message === 'string' && message.length > 0 ? message : undefined;
}

/** The quiet links under the form: 0.875rem in the secondary text color, a 44px tap target without visual bulk. */
const quietLinkSx = {
  fontSize: '0.875rem',
  color: 'text.secondary',
  py: '13px',
  px: 2,
} as const;

const LoginComponent: React.FC = () => {
  const [fieldErrors, setFieldErrors] = useState<AuthFieldErrors<LoginField>>({});
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const location = useLocation();
  const message = arrivalMessage(location.state);
  // The product's own line under "Forgot password?" (AuthPageProduct), read at render; none registered, no line.
  const productLine = AuthPageProducts.registered()?.signupClosedLine;
  // Where a successful sign-in lands: the same-origin path the URL's fragment asked for, else home.
  // The links below to forgot password and the product's line leave it behind on purpose: each
  // starts a flow of its own that does not end in a sign-in on this page.
  const landing = ReturnTo.landing(location.hash);

  const clearFieldError = (name: LoginField) =>
    setFieldErrors((errors) => (errors[name] ? { ...errors, [name]: undefined } : errors));

  const onSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    // The fields' values as they are NOW, read from the form — a password manager or autofill
    // that wrote a field without an input event is only in the DOM (AuthFormFields).
    const form = event.currentTarget;
    const { email, password } = AuthFormFields.read(form, ['email', 'password'] as const);
    const invalid = AuthValidation.login({ email, password });
    setFieldErrors(invalid ?? {});
    if (invalid) {
      AuthFormFields.focusFirstInvalid(form, invalid);
      return;
    }

    setError(undefined);
    setBusy(true);
    try {
      await new AuthApi().login(email.trim(), password);
      // REPLACE, not assign: a full navigation (the fresh load renders under the just-established
      // session), but it replaces the login page in history rather than pushing the landing on top
      // of it. Left in history, the login page sits one back-forward entry behind the landing, and a
      // signed-in user's back gesture from a route the app pushed after it can land on it — a page a
      // signed-in user can never be on. Replacing it makes the landing the base of their history.
      window.location.replace(landing);
    } catch (error: any) {
      setError(error.message);
      setBusy(false);
    }
  };

  return (
    <>
      <Helmet>
        <title>Log in</title>
      </Helmet>
      <AuthLayout title='Log in'>
        {message && (
          // The message seat: one inset above the fields, on the theme's quiet tint, announced politely.
          <Typography
            role='status'
            sx={{
              mb: '22px',
              px: '14px',
              py: '12px',
              borderRadius: '12px',
              backgroundColor: 'action.hover',
              fontSize: '0.875rem',
              lineHeight: '20px',
              color: 'text.primary',
            }}
          >
            {message}
          </Typography>
        )}
        <form onSubmit={onSubmit} noValidate>
          {/* 'username' (not 'email'): this is the credential identifier password managers
              fill from the saved login; type='email' still gives the email keyboard. */}
          <AuthTextField
            label='Email'
            name='email'
            onChange={() => clearFieldError('email')}
            error={fieldErrors.email}
            type='email'
            autoComplete='username'
            disabled={busy}
          />
          <AuthTextField
            label='Password'
            name='password'
            onChange={() => clearFieldError('password')}
            error={fieldErrors.password}
            password
            autoComplete='current-password'
            disabled={busy}
          />
          <AuthFormError message={error} />
          <AuthButton busy={busy}>Log in</AuthButton>
        </form>
        <Box sx={{ display: 'flex', justifyContent: 'center', mt: 3 }}>
          <Link href={`/${uiRoutes.auth.forgotPassword}`} underline='hover' sx={quietLinkSx}>
            Forgot password?
          </Link>
        </Box>
        {productLine && (
          <Box sx={{ display: 'flex', justifyContent: 'center' }}>
            <Link href={productLine.href} underline='hover' sx={quietLinkSx}>
              {productLine.words}
            </Link>
          </Box>
        )}
      </AuthLayout>
    </>
  );
};

export const loginPage: Page = {
  name: 'Login',
  path: uiRoutes.auth.login,
  auth: {
    public: true,
  },
  component: LoginComponent,
};
