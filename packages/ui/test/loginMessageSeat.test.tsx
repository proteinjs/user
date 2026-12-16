/**
 * @jest-environment jsdom
 * @jest-environment-options {"customExportConditions": ["node", "node-addons"]}
 *
 * One case mounts the page and taps on it, so the page renders against a document.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { act } from 'react-dom/test-utils';
import { MemoryRouter } from 'react-router-dom';
import { SIGN_IN_PAGE_FACTS_SCRIPT_KEY, UserAuth } from '@proteinjs/user';
import { loginPage } from '../src/pages/Login';

jest.mock('@proteinjs/user', () => {
  const actual = jest.requireActual('@proteinjs/user');
  // The name the door of a sign-in with a company ends a finish on where no account uses the sign-in
  // and one may be made, as that door spells it.
  const anAccountMayBeMade = 'can-create-account';
  return {
    ...actual,
    // The door's own list of endings, with that name where the installed common package's list does
    // not hold it.
    PROVIDER_SIGN_IN_ENDINGS: actual.PROVIDER_SIGN_IN_ENDINGS.includes(anAccountMayBeMade)
      ? actual.PROVIDER_SIGN_IN_ENDINGS
      : [...actual.PROVIDER_SIGN_IN_ENDINGS, anAccountMayBeMade],
  };
});

/**
 * The login page's message seat: a page that sends a person to log in may hand the login page one
 * plain sentence in the router's location state (`{ message }`) — e.g. why they were just signed
 * out. It renders as one inset above the fields, announced politely; with no message (or anything
 * that is not a sentence) the page is exactly the plain login form.
 *
 * The seat also takes the sentence a try on the page itself ended on: where the page asked whether an
 * account is made and the making was refused, the form is back with the refusal in the seat.
 */
function renderLogin(state?: unknown) {
  const Login = loginPage.component;
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={[{ pathname: '/login', state }]}>
      <Login urlParams={{}} />
    </MemoryRouter>
  );
}

const SENTENCE = 'You were signed out. Sign in whenever you are ready.';

describe('the login page message seat', () => {
  // A signed-out person, on a page that says sign-up is open (user-server SignInPageFactsScript), so no product
  // registration is asked for.
  beforeEach(() => {
    jest.spyOn(UserAuth, 'isLoggedIn').mockReturnValue(false);
    (globalThis as any).proteinjs = { [SIGN_IN_PAGE_FACTS_SCRIPT_KEY]: { signupOpen: true } };
  });

  afterEach(() => {
    jest.restoreAllMocks();
    delete (globalThis as any).proteinjs;
  });

  it('renders the sentence the arriving navigation carried, once, above the fields', () => {
    const html = renderLogin({ message: SENTENCE });
    const seat = html.match(/<[^>]+role="status"[^>]*>([^<]*)</);
    expect(seat?.[1]).toBe(SENTENCE);
    expect(html.split(SENTENCE)).toHaveLength(2);
    expect(html.indexOf(SENTENCE)).toBeLessThan(html.indexOf('Email'));
    // The form is untouched beside it.
    expect(html).toContain('type="submit"');
    expect(html).toContain('href="/login/forgot-password"');
  });

  it('with no message the page is the plain login form — no seat at all', () => {
    for (const state of [undefined, null, {}, { message: '' }, { message: 42 }]) {
      const html = renderLogin(state);
      expect(html).not.toContain('role="status"');
      expect(html).toContain('Log in');
    }
  });

  it('the sentence a refused making of an account ended on stands in the seat, once, above the fields, with the form back in the place of the question the page had asked', async () => {
    // A company sent the browser back to the page. Its door ends the sign-in on the name that says an
    // account may be made, and then refuses the making in a sentence of its own.
    const REFUSAL = 'The door’s own sentence for a sign-up it refuses.';
    const BACK_FROM_A_COMPANY = '/login?provider-return';
    const answers: object[] = [{ ending: 'can-create-account', provider: 'google' }, { error: REFUSAL }];
    (global as any).fetch = jest.fn(async () => ({ status: 200, statusText: 'OK', json: async () => answers.shift() }));
    window.history.replaceState({}, '', BACK_FROM_A_COMPANY);
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    const settle = () =>
      act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
    const createAccount = () =>
      container.querySelector('[data-signin-act="create-account"] button') as HTMLButtonElement | null;
    try {
      const Login = loginPage.component;
      await act(async () => {
        root.render(
          <MemoryRouter initialEntries={[BACK_FROM_A_COMPANY]}>
            <Login urlParams={{}} />
          </MemoryRouter>
        );
      });
      await settle();

      // The question stands in the form's place, and the seat says nothing.
      expect(createAccount()).not.toBeNull();
      expect(container.querySelectorAll('form, [role="status"]')).toHaveLength(0);

      await act(async () => {
        createAccount()!.click();
      });
      await settle();

      // The form is back, with the refusal in the seat above its fields, and the question is gone.
      const seats = container.querySelectorAll('[role="status"]');
      expect(Array.from(seats).map((seat) => seat.textContent)).toEqual([REFUSAL]);
      const email = container.querySelector('input[type="email"]');
      expect(email).not.toBeNull();
      expect(seats[0].compareDocumentPosition(email!) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
      expect(container.querySelector('button[type="submit"]')).not.toBeNull();
      expect(createAccount()).toBeNull();
    } finally {
      await act(async () => root.unmount());
      container.remove();
      delete (global as any).fetch;
      delete (globalThis as any).IS_REACT_ACT_ENVIRONMENT;
      window.history.replaceState({}, '', '/');
    }
  });
});
