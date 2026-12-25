/**
 * @jest-environment jsdom
 * @jest-environment-options {"customExportConditions": ["node", "node-addons"]}
 *
 * The page's own address matters to the sign-up page (an invite link carries `?token=`), so the pages
 * render against a document whose address a case sets.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { act } from 'react-dom/test-utils';
import { MemoryRouter, Route, Routes, useLocation, useNavigationType } from 'react-router-dom';
import { SourceRepository } from '@proteinjs/reflection';
import {
  SIGN_IN_PAGE_FACTS_SCRIPT_KEY,
  SIGN_IN_PROVIDER_KEYS,
  SIGN_IN_PROVIDER_NAMES,
  SIGNUP_CLOSED_SENTENCE,
  uiRoutes,
} from '@proteinjs/user';
import type { InitializeSignupResponse, SignInProviderKey } from '@proteinjs/user';
import { AuthLayout } from '../src/auth/AuthLayout';
import type { AuthPageProduct } from '../src/auth/AuthPageProduct';
import { PasskeyPrompt } from '../src/auth/PasskeyPrompt';
import { CONFIRM_EMAIL_WORDS, confirmEmailPage } from '../src/pages/ConfirmEmail';
import { LOGIN_WORDS, loginPage } from '../src/pages/Login';
import { forgotPasswordPage } from '../src/pages/ForgotPassword';
import { passwordResetPage } from '../src/pages/PasswordReset';
import { signupPage } from '../src/pages/Signup';

/** The sign-up service's answer to an invite's check, as the sign-up page reaches it: set by the case that opens an invite's form. */
const initializeSignup = jest.fn<Promise<InitializeSignupResponse>, [string | undefined]>();

jest.mock('@proteinjs/user', () => ({
  ...jest.requireActual('@proteinjs/user'),
  getSignupService: () => ({ initializeSignup }),
}));

function render(node: React.ReactElement) {
  return renderToStaticMarkup(<MemoryRouter>{node}</MemoryRouter>);
}

/** The links a page renders, in the order it renders them: each one's address and words. */
function links(html: string): { href: string; words: string }[] {
  const found: { href: string; words: string }[] = [];
  const anchor = /<a [^>]*href="([^"]*)"[^>]*>([^<]*)<\/a>/g;
  for (let match = anchor.exec(html); match; match = anchor.exec(html)) {
    found.push({ href: match[1], words: match[2] });
  }
  return found;
}

/** What the server wrote into the page at load: whether sign-up is open (user-server SignInPageFactsScript). */
function pageSays(signupOpen: boolean) {
  (globalThis as any).proteinjs = { [SIGN_IN_PAGE_FACTS_SCRIPT_KEY]: { signupOpen } };
}

/** A product's registration, in words that are the test's own (the library carries no product's words). */
const PRODUCT: AuthPageProduct = {
  signupClosedLine: { words: 'New here? Ask the product', href: '/ask-the-product' },
  signupClosedSentence: 'This product is closed for now.',
  signupAgreementSentence: () => <span data-product-agreement=''>By signing up you accept the product.</span>,
};

let registered: AuthPageProduct | undefined;
/** A product's word on whether a passkey can start where its pages run, where a case registers one. */
let passkeyWord: { canStartHere: () => boolean } | undefined;

beforeEach(() => {
  registered = undefined;
  passkeyWord = undefined;
  jest.spyOn(SourceRepository, 'get').mockReturnValue({
    object: (type: string) =>
      type === '@proteinjs/user-ui/AuthPageProduct'
        ? registered
        : type === '@proteinjs/user/PasskeySupport'
          ? passkeyWord
          : undefined,
    objects: () => [],
  } as unknown as SourceRepository);
});

afterEach(() => {
  jest.restoreAllMocks();
  delete (globalThis as any).proteinjs;
});

/** The addresses of the links a page renders. */
function linkTargets(html: string): string[] {
  const targets: string[] = [];
  const anchor = /<a [^>]*href="([^"]*)"/g;
  for (let match = anchor.exec(html); match; match = anchor.exec(html)) {
    targets.push(match[1]);
  }
  return targets;
}

describe('auth pages', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('login renders one field at its first paint, the email’s, with the one submit action and the forgot-password link, and no password field stands in the page', () => {
    const Login = loginPage.component;
    const html = render(<Login urlParams={{}} />).toLowerCase();
    const fields = html.match(/<input [^>]*>/g) ?? [];
    expect(fields).toHaveLength(1);
    // Mobile keyboards + autofill: proper autocomplete tokens (HTML attribute names are
    // case-insensitive; SSR emits the camelCase form). The identifier field is tagged
    // `username` — the token password managers fill from the stored credential — while
    // type="email" keeps the email keyboard.
    expect(fields[0]).toContain('autocomplete="username"');
    expect(fields[0]).toContain('type="email"');
    // The password comes second on this page: no field for one stands before the first press, shown or hidden.
    expect(html).not.toContain('type="password"');
    expect(html).not.toContain('autocomplete="current-password"');
    // Real submit semantics: Enter submits the form, by its one button.
    expect(html.match(/type="submit"/g) ?? []).toHaveLength(1);
    expect(html).toContain('href="/login/forgot-password"');
  });

  it("the log-in page's title and its last line are for logging in and signing up both where the page says sign-up is open and a company's row stands, and for logging in alone where sign-up is open with no company's row and where it is closed: the open line opens the sign-up page under either title, the product's closed line stands when closed, and no line when closed with none registered", () => {
    const Login = loginPage.component;
    /** What the server wrote into the page at load: whether sign-up is open, and the companies a person can sign in with here. */
    const pageSaysWith = (signupOpen: boolean, signInProviders: string[]) => {
      (globalThis as any).proteinjs = { [SIGN_IN_PAGE_FACTS_SCRIPT_KEY]: { signupOpen, signInProviders } };
    };
    /** A product that hands a mark for every company, so a row stands for each company the page's fact names. */
    const WITH_A_MARK: AuthPageProduct = { ...PRODUCT, signInProviderMark: () => () => <svg /> };
    /** The page as it first paints: its title, and its lines in the order they stand. */
    const drawn = () => {
      const html = render(<Login urlParams={{}} />);
      return { title: html.match(/<h1[^>]*>([^<]*)<\/h1>/)?.[1], lines: links(html) };
    };

    // Sign-up is open and a company's row stands, so a button on the page can make an account: the
    // title and the last line are for both.
    registered = WITH_A_MARK;
    pageSaysWith(true, ['google']);
    expect(drawn()).toEqual({
      title: LOGIN_WORDS.titleForBoth,
      lines: [
        { href: '/login/forgot-password', words: LOGIN_WORDS.forgotPassword },
        { href: '/signup', words: LOGIN_WORDS.signUpWithEmail },
      ],
    });

    // Sign-up is open and no company's row stands, where the fact names no company and where the
    // product handed no mark for the one it names: logging in alone, and the open line opens the same page.
    const openWithNoRow = {
      title: LOGIN_WORDS.title,
      lines: [
        { href: '/login/forgot-password', words: LOGIN_WORDS.forgotPassword },
        { href: '/signup', words: LOGIN_WORDS.newHere },
      ],
    };
    pageSaysWith(true, []);
    expect(drawn()).toEqual(openWithNoRow);
    registered = PRODUCT;
    pageSaysWith(true, ['google']);
    expect(drawn()).toEqual(openWithNoRow);

    // Sign-up is closed, with a company's row standing: logging in alone, and the product's own line
    // in the product's words, under the forgot-password link.
    registered = WITH_A_MARK;
    pageSaysWith(false, ['google']);
    expect(drawn()).toEqual({
      title: LOGIN_WORDS.title,
      lines: [{ href: '/login/forgot-password', words: LOGIN_WORDS.forgotPassword }, PRODUCT.signupClosedLine],
    });

    // Closed, with no product registered: no last line.
    registered = undefined;
    expect(linkTargets(render(<Login urlParams={{}} />))).toEqual(['/login/forgot-password']);
  });

  it('forgot password renders the email field, the send action, and a way back to login', () => {
    const ForgotPassword = forgotPasswordPage.component;
    const html = render(<ForgotPassword urlParams={{}} />);
    expect(html).toContain('Reset your password');
    expect(html).toContain('Send reset link');
    expect(html).toContain('href="/login"');
    // Same identifier token as login, so the password manager fills the stored username here.
    expect(html.toLowerCase()).toContain('autocomplete="username"');
  });

  it("every line from one sign-in page to another carries where the person was going: the log-in page's lines to forgot password and to Sign up, the sign-up page's line to Log in and its closed panel's, and the reset page's way back to Log in from its form and from its answer; the product's own line carries nothing", async () => {
    const CARRIED = `#returnTo=${encodeURIComponent('/document?id=42&invite=abc')}`;
    const Login = loginPage.component;
    const Signup = signupPage.component;
    const ForgotPassword = forgotPasswordPage.component;
    /** The addresses of the links a page renders where the router stands at `address`. */
    const linksAt = (address: string, node: React.ReactElement) =>
      linkTargets(renderToStaticMarkup(<MemoryRouter initialEntries={[address]}>{node}</MemoryRouter>));
    window.history.replaceState({}, '', '/signup');
    registered = PRODUCT;

    // The log-in page: forgot password, and Sign up where sign-up is open.
    pageSays(true);
    expect(linksAt(`/login${CARRIED}`, <Login urlParams={{}} />)).toEqual([
      `/login/forgot-password${CARRIED}`,
      `/signup${CARRIED}`,
    ]);
    // Where sign-up is closed the second line is the product's own, as the product wrote it.
    pageSays(false);
    expect(linksAt(`/login${CARRIED}`, <Login urlParams={{}} />)).toEqual([
      `/login/forgot-password${CARRIED}`,
      PRODUCT.signupClosedLine.href,
    ]);
    // The sign-up page's closed panel, and, where sign-up is open, the line under its form.
    expect(linksAt(`/signup${CARRIED}`, <Signup urlParams={{}} />)).toEqual([`/login${CARRIED}`]);
    pageSays(true);
    expect(linksAt(`/signup${CARRIED}`, <Signup urlParams={{}} />)).toEqual([`/login${CARRIED}`]);
    // The reset page's way back, under its form...
    expect(linksAt(`/login/forgot-password${CARRIED}`, <ForgotPassword urlParams={{}} />)).toEqual([
      `/login${CARRIED}`,
    ]);

    // ... and on the answer that takes the form's place once a link was asked for.
    (global as any).fetch = jest.fn(async () => ({
      status: 200,
      statusText: 'OK',
      json: async () => ({ message: 'An answer.' }),
    }));
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    try {
      await act(async () => {
        root.render(
          <MemoryRouter initialEntries={[`/login/forgot-password${CARRIED}`]}>
            <ForgotPassword urlParams={{}} />
          </MemoryRouter>
        );
      });
      const email = container.querySelector('input[name="email"]') as HTMLInputElement;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(email, 'ada@example.com');
      await act(async () => {
        container.querySelector('form')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      });
      expect(container.textContent).toContain('An answer.');
      expect(Array.from(container.querySelectorAll('a')).map((link) => link.getAttribute('href'))).toEqual([
        `/login${CARRIED}`,
      ]);
    } finally {
      await act(async () => root.unmount());
      container.remove();
      delete (global as any).fetch;
      delete (globalThis as any).IS_REACT_ACT_ENVIRONMENT;
    }
  });

  it('password reset without a token renders the invalid-link state, never the form', () => {
    const PasswordReset = passwordResetPage.component;
    const html = render(<PasswordReset urlParams={{}} />);
    expect(html).toContain('This reset link is invalid');
    expect(html).toContain('href="/login"');
    expect(html).not.toContain('New password');
  });

  it('signup with an invite link renders its loading state before initialization resolves (no form flash)', () => {
    window.history.replaceState({}, '', '/signup?token=invite-token-1');
    pageSays(true);
    const Signup = signupPage.component;
    const html = render(<Signup urlParams={{}} />);
    expect(html).toContain('Create your account');
    expect(html).not.toContain('type="submit"');
  });

  it("without an invite the sign-up page renders at once: the form when open, the closed panel with the product's sentence when closed", () => {
    window.history.replaceState({}, '', '/signup');
    const Signup = signupPage.component;

    pageSays(true);
    let html = render(<Signup urlParams={{}} />);
    expect(html).toContain('type="submit"');
    expect(html).toContain('name="email"');

    pageSays(false);
    registered = PRODUCT;
    html = render(<Signup urlParams={{}} />);
    expect(html).toContain(PRODUCT.signupClosedSentence);
    expect(linkTargets(html)).toEqual(['/login']);
    expect(html).not.toContain('type="submit"');

    registered = undefined;
    html = render(<Signup urlParams={{}} />);
    expect(html).toContain(SIGNUP_CLOSED_SENTENCE);
  });

  it("without an invite the sign-up page shows two fields, the product's sentence above Sign up, and Have an account? Log in under it", () => {
    window.history.replaceState({}, '', '/signup');
    pageSays(true);
    registered = PRODUCT;
    const Signup = signupPage.component;

    let html = render(<Signup urlParams={{}} />);
    const fields: string[] = [];
    const input = /<input [^>]*name="([^"]*)"/g;
    for (let match = input.exec(html); match; match = input.exec(html)) {
      // The fields a person reaches: the hidden field for the product's check is out of the tab order.
      if (!/tabindex="-1"/.test(html.slice(match.index, html.indexOf('>', match.index)))) {
        fields.push(match[1]);
      }
    }
    expect(fields).toEqual(['email', 'password']);
    const sentence = html.indexOf('data-product-agreement');
    const button = html.indexOf('type="submit"');
    const logIn = html.indexOf('href="/login"');
    expect(sentence).toBeGreaterThan(-1);
    expect(sentence).toBeLessThan(button);
    expect(logIn).toBeGreaterThan(button);
    expect(linkTargets(html)).toEqual(['/login']);

    registered = undefined;
    html = render(<Signup urlParams={{}} />);
    expect(html).not.toContain('data-product-agreement');
    expect(html).toContain('type="submit"');
  });

  it('a page that carries no fact is read as closed', () => {
    window.history.replaceState({}, '', '/signup');
    registered = PRODUCT;
    const Login = loginPage.component;
    const Signup = signupPage.component;
    const pages: Array<{ proteinjs?: unknown }> = [
      {},
      { proteinjs: {} },
      { proteinjs: { [SIGN_IN_PAGE_FACTS_SCRIPT_KEY]: {} } },
      { proteinjs: { [SIGN_IN_PAGE_FACTS_SCRIPT_KEY]: { somethingElse: true } } },
    ];
    for (const page of pages) {
      if ('proteinjs' in page) {
        (globalThis as any).proteinjs = page.proteinjs;
      } else {
        delete (globalThis as any).proteinjs;
      }
      expect(linkTargets(render(<Login urlParams={{}} />))).toEqual([
        '/login/forgot-password',
        PRODUCT.signupClosedLine.href,
      ]);
      const html = render(<Signup urlParams={{}} />);
      expect(html).toContain(PRODUCT.signupClosedSentence);
      expect(html).not.toContain('type="submit"');
    }
  });

  it('the confirmation page shows the waiting screen to a waiting session: the address, Resend, Use a different email, Log out; with nobody signed in and no token it goes to Log in', async () => {
    const address = `/${uiRoutes.account.verifyEmail}`;
    window.history.replaceState({}, '', address);
    const ConfirmEmail = confirmEmailPage.component;

    // What the server wrote into a waiting session's page (user-server SignInPageFactsScript).
    (globalThis as any).proteinjs = {
      [SIGN_IN_PAGE_FACTS_SCRIPT_KEY]: {
        signupOpen: true,
        awaitingEmailConfirmation: { sentTo: 'dana@whitfield.studio' },
      },
    };
    const html = render(<ConfirmEmail urlParams={{}} />);
    const words = CONFIRM_EMAIL_WORDS;
    const read = html.replace(/<[^>]+>/g, '');
    expect(read).toContain(words.title);
    expect(read).toContain(`${words.sentTo} dana@whitfield.studio`);
    const resend = html.indexOf(`>${words.resend}<`);
    const differentEmail = html.indexOf(`>${words.differentEmail}<`);
    const logOut = html.indexOf(`>${words.logOut}<`);
    expect(resend).toBeGreaterThan(-1);
    expect(differentEmail).toBeGreaterThan(resend);
    expect(logOut).toBeGreaterThan(differentEmail);
    // The two quiet lines say where each leads; the screen holds no field and nothing else to tap.
    expect(linkTargets(html)).toEqual([`/${uiRoutes.auth.signup}`, `/${uiRoutes.auth.login}`]);
    expect(html).not.toContain('<input');
    // At rest the answer's line is there and says nothing.
    expect(html.match(/<[^>]+role="status"[^>]*>([^<]*)</)?.[1]).toBe('');

    // Nobody signed in, no fact of a waiting session, no token: Log in takes the page's place.
    pageSays(true);
    let arrived: { pathname: string; state: unknown; how: string } | undefined;
    const LoginProbe = () => {
      const location = useLocation();
      arrived = { pathname: location.pathname, state: location.state, how: useNavigationType() };
      return null;
    };
    const container = document.createElement('div');
    const root = createRoot(container);
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    try {
      await act(async () => {
        root.render(
          <MemoryRouter initialEntries={[address]}>
            <Routes>
              <Route path={address} element={<ConfirmEmail urlParams={{}} />} />
              <Route path={`/${uiRoutes.auth.login}`} element={<LoginProbe />} />
            </Routes>
          </MemoryRouter>
        );
      });
      expect(arrived).toEqual({ pathname: `/${uiRoutes.auth.login}`, state: null, how: 'REPLACE' });
      expect(container.textContent).toBe('');
    } finally {
      await act(async () => root.unmount());
      delete (globalThis as any).IS_REACT_ACT_ENVIRONMENT;
    }
  });

  it("the passkey prompt draws the marks a product registered, in the product's order, above the title, and the line under the title names the device in the product's two words; where the product says the device's own unlock does not answer the title is another one; where the product hands a title of its own the title is that title; with none registered it draws no mark, keeps no row for one, shows that other title and says this device", () => {
    // Marks of the test's own making: the library holds no product's drawing.
    const mark = (name: string) => () => <svg data-product-mark={name} />;
    const face = mark('face');
    const finger = mark('finger');
    /** The prompt at rest, as a page draws it: its heading in the layout's seats, its body under it. */
    const drawn = () => {
      const prompt = new PasskeyPrompt('Log in');
      const idle = { onCreate: () => undefined, onNotNow: () => undefined, onContinue: () => undefined };
      const html = render(<AuthLayout {...prompt.heading('rest')}>{prompt.body('rest', idle)}</AuthLayout>);
      const marks: string[] = [];
      const drawnMark = /data-product-mark="([^"]*)"/g;
      for (let match = drawnMark.exec(html); match; match = drawnMark.exec(html)) {
        marks.push(match[1]);
      }
      return {
        html,
        marks,
        title: html.match(/<h1[^>]*>([^<]*)<\/h1>/)?.[1] ?? '',
        underTitle: html.slice(html.indexOf('</h1>'), html.indexOf('<button')).replace(/<[^>]+>/g, ''),
      };
    };

    registered = {
      ...PRODUCT,
      deviceUnlock: () => ({ marks: [face, finger], device: 'this tablet', unlockAnswers: true }),
    };
    let page = drawn();
    // The device's marks stand in the product's order above the title.
    expect(page.marks).toEqual(['face', 'finger']);
    expect(page.html.indexOf('data-product-mark="finger"')).toBeLessThan(page.html.indexOf('<h1'));
    // The line under the title names the device in the product's two words.
    expect(page.underTitle).toContain('this tablet');
    const promising = page.title;

    // The product says the device's own unlock does not answer: its marks stand, and the title is another one.
    registered = {
      ...registered,
      deviceUnlock: () => ({ marks: [finger], device: 'this tablet', unlockAnswers: false }),
    };
    page = drawn();
    expect(page.marks).toEqual(['finger']);
    expect(page.title).not.toBe(promising);
    expect(page.underTitle).toContain('this tablet');
    const plain = page.title;

    // The product hands a title of its own, in words of the test's own making: the title is that title.
    registered = {
      ...registered,
      deviceUnlock: () => ({
        marks: [finger],
        device: 'this tablet',
        unlockAnswers: true,
        named: { title: 'Words the product handed for the title', logIn: 'Words the product handed for the row' },
      }),
    };
    expect(drawn().title).toBe('Words the product handed for the title');

    // None registered: no mark and no row kept for one, the same title, and the library's own two words.
    registered = undefined;
    page = drawn();
    expect(page.marks).toEqual([]);
    expect(page.html).not.toContain('data-auth-marks');
    expect(page.title).toBe(plain);
    expect(page.underTitle).toContain('this device');
  });

  it("a page's layout draws the product's own mark above its title where the product hands one, the page's own pictures in its place where the page hands some, and nothing where neither is handed, with no row kept for one", () => {
    // Drawings of the test's own making: the library holds no product's mark.
    const productsMark = () => <svg data-product-top-mark='' />;
    const picture = () => <svg data-page-picture='' />;
    /** What stands in the row above the title: whether the row stands there, the product's mark and how many of the page's own pictures. */
    const top = (pictures?: React.ComponentType[]) => {
      const html = render(
        <AuthLayout title='A title' marks={pictures}>
          <p>The page</p>
        </AuthLayout>
      );
      const row = html.indexOf('data-auth-marks');
      const above = row > -1 ? html.slice(row, html.indexOf('<h1')) : '';
      return {
        row: row > -1 && row < html.indexOf('<h1'),
        productsMark: above.includes('data-product-top-mark'),
        pagesPictures: (above.match(/data-page-picture/g) ?? []).length,
      };
    };
    const NOTHING = { row: false, productsMark: false, pagesPictures: 0 };

    // The product hands a mark: it stands above the title of a page that hands no picture of its own.
    registered = { ...PRODUCT, productMark: () => productsMark };
    expect(top()).toEqual({ row: true, productsMark: true, pagesPictures: 0 });
    // The page hands pictures of its own: they stand there, and the product's mark does not.
    expect(top([picture, picture])).toEqual({ row: true, productsMark: false, pagesPictures: 2 });

    // The product offers no mark here, has no such member, or none is registered: the page's own
    // pictures stand where it hands some, and otherwise nothing is drawn and no row is kept.
    for (const product of [{ ...PRODUCT, productMark: () => undefined }, PRODUCT, undefined]) {
      registered = product;
      expect(top([picture])).toEqual({ row: true, productsMark: false, pagesPictures: 1 });
      expect(top()).toEqual(NOTHING);
    }
  });

  it("the log-in page shows the row that logs a person in with a passkey alone at its first paint, where the page says passkeys are on for every account, the browser has passkeys and the product's word is not no; the row carries the mark a product registered, and its words alone where none did; where a product hands words of its own for the row the row carries them beside the mark it handed with them, or its passkey mark where it handed none; where the product's word is no, or the page says off, no row, no divider and nothing of the slot stands", () => {
    const Login = loginPage.component;
    /** What the server wrote into the page at load, with or without the fact that passkeys are on for every account. */
    const pageSaysPasskeys = (on: boolean) => {
      (globalThis as any).proteinjs = {
        [SIGN_IN_PAGE_FACTS_SCRIPT_KEY]: { signupOpen: true, ...(on ? { passkeysForEveryone: true } : {}) },
      };
    };
    /** What stands of the slot above the form's fields, read from the page as it first paints. */
    const slot = () => {
      const html = render(<Login urlParams={{}} />);
      const row = html.match(/data-signin-way="passkey"[^>]*>([\s\S]*?)<\/button>/)?.[1];
      const words = (part: string) => part.replace(/<[^>]+>/g, '').trim().length > 0;
      const markAt = row?.indexOf('data-product-key') ?? -1;
      return {
        stands: html.includes('data-signin-slot'),
        rows: (html.match(/data-signin-way=/g) ?? []).length,
        // The mark stands in the row, with the row's words after it.
        mark: row === undefined ? null : markAt > -1 && words(row.slice(row.indexOf('>', markAt) + 1)),
        words: words(row ?? ''),
        // Enter in a field submits the form's own button, never a row.
        submits: (html.match(/type="submit"/g) ?? []).length,
      };
    };
    const NOTHING = { stands: false, rows: 0, mark: null, words: false, submits: 1 };
    // The browser has passkeys: the one thing the library's word reads of it.
    const browser = globalThis as { PublicKeyCredential?: unknown };
    const had = browser.PublicKeyCredential;
    browser.PublicKeyCredential = function PublicKeyCredential() {};
    try {
      // On, with no product's word and no mark: the row stands, with its words alone.
      pageSaysPasskeys(true);
      expect(slot()).toEqual({ stands: true, rows: 1, mark: false, words: true, submits: 1 });

      // A product registered its mark, and its word is yes: the row carries the mark.
      registered = { ...PRODUCT, passkeyMark: () => <svg data-product-key='' /> };
      passkeyWord = { canStartHere: () => true };
      expect(slot()).toEqual({ stands: true, rows: 1, mark: true, words: true, submits: 1 });

      // The product hands words of its own for the row, of the test's own making: the row carries them.
      registered = {
        ...registered,
        deviceUnlock: () => ({
          marks: [],
          device: 'this tablet',
          unlockAnswers: true,
          named: { title: 'Words the product handed for the title', logIn: 'Words the product handed for the row' },
        }),
      };
      /** The passkey row as the page first paints it. */
      const passkeyRow = () =>
        render(<Login urlParams={{}} />).match(/data-signin-way="passkey"[^>]*>([\s\S]*?)<\/button>/)?.[1] ?? '';
      let row = passkeyRow();
      expect(row.replace(/<[^>]+>/g, '')).toContain('Words the product handed for the row');
      // With no mark handed beside those words, the row keeps the product's passkey mark.
      expect(slot()).toEqual({ stands: true, rows: 1, mark: true, words: true, submits: 1 });

      // The product hands a mark with its words: the row draws that mark before them, in place of the passkey mark.
      registered = {
        ...registered,
        deviceUnlock: () => ({
          marks: [],
          device: 'this tablet',
          unlockAnswers: true,
          named: {
            title: 'Words the product handed for the title',
            logIn: 'Words the product handed for the row',
            logInMark: () => <svg data-product-named-mark='' />,
          },
        }),
      };
      row = passkeyRow();
      expect([row.includes('data-product-named-mark'), row.includes('data-product-key')]).toEqual([true, false]);
      expect(row.slice(row.indexOf('data-product-named-mark')).replace(/<[^>]+>/g, '')).toContain(
        'Words the product handed for the row'
      );

      // The product's word is no, where the page says on and the browser itself has passkeys: nothing of the slot.
      passkeyWord = { canStartHere: () => false };
      expect(slot()).toEqual(NOTHING);

      // The page says off, where the browser has passkeys and the product's word is yes: nothing of the slot.
      passkeyWord = { canStartHere: () => true };
      pageSaysPasskeys(false);
      expect(slot()).toEqual(NOTHING);
    } finally {
      browser.PublicKeyCredential = had;
    }
  });

  it("the log-in page shows its rows above the form's fields at its first paint: the passkey's row first, and under it a row for a company only where the page's fact names the company and the product handed its mark for it, each with that mark before words that name its company, in the library's order whatever order the fact lists them in; a company the fact names that no mark was handed for shows no row, and neither does one a mark was handed for that the fact does not name; where no row stands nothing of the slot stands; and Enter in a field still submits the form's own button", () => {
    const Login = loginPage.component;
    /** What the server wrote into the page at load: the companies a person can sign in with here, and whether passkeys are on. */
    const pageSaysCompanies = (signInProviders: unknown, passkeysForEveryone = false) => {
      (globalThis as any).proteinjs = {
        [SIGN_IN_PAGE_FACTS_SCRIPT_KEY]: {
          signupOpen: true,
          ...(signInProviders === undefined ? {} : { signInProviders }),
          ...(passkeysForEveryone ? { passkeysForEveryone } : {}),
        },
      };
    };
    /** A product that hands a mark of the test's own making for each company named, and for no other. */
    const productHandsMarksFor = (...companies: string[]): AuthPageProduct => ({
      ...PRODUCT,
      signInProviderMark: (company) =>
        companies.includes(company) ? () => <svg data-company-mark={company} /> : undefined,
    });
    /**
     * The rows of the slot, read from the page as it first paints, in the order they stand, and whether the slot
     * stands above the form's fields: before the first field, in the page's own order.
     */
    const slot = () => {
      const html = render(<Login urlParams={{}} />);
      const rows: { way: string; mark: string | null; words: string }[] = [];
      const row = /data-signin-way="([^"]*)"[^>]*>([\s\S]*?)<\/button>/g;
      for (let match = row.exec(html); match; match = row.exec(html)) {
        const markAt = match[2].indexOf('data-company-mark=');
        const wordsAt = match[2].indexOf('data-auth-button-words');
        rows.push({
          way: match[1],
          // The mark the row carries, where it stands before the row's own words.
          mark:
            markAt > -1 && markAt < wordsAt ? match[2].slice(markAt).match(/data-company-mark="([^"]*)"/)![1] : null,
          words: match[2].slice(wordsAt).match(/>([^<]*)</)?.[1] ?? '',
        });
      }
      const slotAt = html.indexOf('data-signin-slot');
      return {
        stands: slotAt > -1,
        aboveFields: slotAt > -1 && slotAt < html.indexOf('<input'),
        rows,
        submits: (html.match(/type="submit"/g) ?? []).length,
      };
    };
    const NOTHING = { stands: false, aboveFields: false, rows: [], submits: 1 };

    // Both named, in another order than the library's, and a mark handed for each: both rows, in the library's order.
    pageSaysCompanies(['microsoft', 'google']);
    registered = productHandsMarksFor('google', 'microsoft');
    const page = slot();
    expect(page.rows.map((row) => [row.way, row.mark])).toEqual([
      ['google', 'google'],
      ['microsoft', 'microsoft'],
    ]);
    // Each row's own words name its company. The rows stand above the form's fields, and Enter in a field still
    // submits the form's own button.
    for (const row of page.rows) {
      expect(row.words).toContain(SIGN_IN_PROVIDER_NAMES[row.way as SignInProviderKey]);
    }
    expect(page).toMatchObject({ stands: true, aboveFields: true, submits: 1 });

    // With the passkey's row too: it stands first, above the companies'.
    const browser = globalThis as { PublicKeyCredential?: unknown };
    const had = browser.PublicKeyCredential;
    browser.PublicKeyCredential = function PublicKeyCredential() {};
    try {
      pageSaysCompanies(['google', 'microsoft'], true);
      expect(slot().rows.map((row) => row.way)).toEqual(['passkey', 'google', 'microsoft']);
    } finally {
      browser.PublicKeyCredential = had;
    }

    // The fact names one of the two: that row alone, though a mark was handed for both.
    pageSaysCompanies(['microsoft']);
    expect(slot().rows.map((row) => row.way)).toEqual(['microsoft']);

    // The fact names both, and a mark was handed for one: that row alone.
    pageSaysCompanies(['google', 'microsoft']);
    registered = productHandsMarksFor('google');
    expect(slot().rows.map((row) => row.way)).toEqual(['google']);

    // No row stands, so nothing of the slot does: no mark handed, no product registered, and a page whose fact
    // names no company, also where a mark was handed for each.
    registered = productHandsMarksFor();
    expect(slot()).toEqual(NOTHING);
    registered = undefined;
    expect(slot()).toEqual(NOTHING);
    registered = productHandsMarksFor('google', 'microsoft');
    for (const named of [undefined, [], 'google', { google: true }]) {
      pageSaysCompanies(named);
      expect([named, slot()]).toEqual([named, NOTHING]);
    }
  });

  it("where the page's fact names every company and the product handed a mark for each, the rows stand at the first paint in the library's order, Apple first, then Google, then Microsoft, whatever order the fact names them in, each with its own mark before words that name its company", () => {
    const Login = loginPage.component;
    (globalThis as any).proteinjs = {
      [SIGN_IN_PAGE_FACTS_SCRIPT_KEY]: { signupOpen: true, signInProviders: ['microsoft', 'google', 'apple'] },
    };
    // A mark of the test's own making for whichever company is asked for.
    registered = { ...PRODUCT, signInProviderMark: (company) => () => <svg data-company-mark={company} /> };

    const html = render(<Login urlParams={{}} />);
    const rows: { way: string; mark: string | undefined; words: string }[] = [];
    const row = /data-signin-way="([^"]*)"[^>]*>([\s\S]*?)<\/button>/g;
    for (let match = row.exec(html); match; match = row.exec(html)) {
      const wordsAt = match[2].indexOf('data-auth-button-words');
      rows.push({
        way: match[1],
        // The mark the row carries before its own words.
        mark: match[2].slice(0, wordsAt).match(/data-company-mark="([^"]*)"/)?.[1],
        words: match[2].slice(wordsAt).match(/>([^<]*)</)?.[1] ?? '',
      });
    }

    expect(rows.map(({ way, mark }) => [way, mark])).toEqual([
      ['apple', 'apple'],
      ['google', 'google'],
      ['microsoft', 'microsoft'],
    ]);
    for (const { way, words } of rows) {
      expect(words).toContain(SIGN_IN_PROVIDER_NAMES[way as SignInProviderKey]);
    }
  });

  it("on every button that carries a mark, on the log-in page and on the sign-up page, the mark's seat and the words are one group that stands alone in the button, in its middle, the seat directly before the words; and the seat is one size and stands one distance before its words on every button of a page, also where one company's mark is larger than its seat", async () => {
    // What the server wrote into the page at load: every company, and passkeys on for every account.
    (globalThis as any).proteinjs = {
      [SIGN_IN_PAGE_FACTS_SCRIPT_KEY]: {
        signupOpen: true,
        signInProviders: [...SIGN_IN_PROVIDER_KEYS],
        passkeysForEveryone: true,
      },
    };
    // Marks of the test's own making, for the passkey's row and for each company. One company's mark is
    // larger than its seat, as a company's own file can be: the product names its size.
    const [companyWithALargeMark] = SIGN_IN_PROVIDER_KEYS;
    registered = {
      ...PRODUCT,
      passkeyMark: () => <svg data-product-mark='passkey' />,
      signInProviderMark: (company) => () => <svg data-company-mark={company} />,
      signInProviderMarkSize: (company) => (company === companyWithALargeMark ? 48 : undefined),
    };
    const browser = globalThis as { PublicKeyCredential?: unknown };
    const had = browser.PublicKeyCredential;
    browser.PublicKeyCredential = function PublicKeyCredential() {};
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    /**
     * Every button of a page that carries a mark, as the page first paints it in a document: whether its
     * mark's seat and its words are one group alone in the button, where the document says that group
     * lays what it holds, and the seat's size and the room after it as the document computes them.
     */
    const pairsOn = async (Page: React.ComponentType<any>, address: string) => {
      window.history.replaceState({}, '', address);
      const container = document.createElement('div');
      document.body.appendChild(container);
      const root = createRoot(container);
      try {
        await act(async () => {
          root.render(
            <MemoryRouter>
              <Page urlParams={{}} />
            </MemoryRouter>
          );
        });
        return Array.from(container.querySelectorAll('[data-signin-way] button')).map((button) => {
          const seat = button.querySelector('[data-auth-button-mark]');
          const words = button.querySelector('[data-auth-button-words]');
          const group = seat?.parentElement ?? null;
          return {
            // One group, alone in the button: the element that holds the seat stands directly in the
            // button and holds two things, the seat first and then the words.
            oneGroup:
              !!seat &&
              !!words &&
              !!group &&
              group.parentElement === button &&
              group.childElementCount === 2 &&
              group.firstElementChild === seat &&
              !!group.lastElementChild?.contains(words),
            inTheMiddle: group ? getComputedStyle(group).getPropertyValue('justify-content') : undefined,
            seat: seat
              ? `${getComputedStyle(seat).getPropertyValue('width')} by ${getComputedStyle(seat).getPropertyValue('height')}`
              : undefined,
            roomBeforeTheWords: seat ? getComputedStyle(seat).getPropertyValue('margin-right') : undefined,
          };
        });
      } finally {
        await act(async () => root.unmount());
        container.remove();
      }
    };

    try {
      const pages: [React.ComponentType<any>, string, number][] = [
        [loginPage.component, `/${uiRoutes.auth.login}`, 1 + SIGN_IN_PROVIDER_KEYS.length],
        [signupPage.component, `/${uiRoutes.auth.signup}`, SIGN_IN_PROVIDER_KEYS.length],
      ];
      for (const [Page, address, buttons] of pages) {
        const pairs = await pairsOn(Page, address);
        expect([address, pairs.length]).toEqual([address, buttons]);
        // Each button: one group, alone, in the button's middle.
        expect(pairs.map((pair) => [pair.oneGroup, pair.inTheMiddle])).toEqual(pairs.map(() => [true, 'center']));
        // One seat and one room before the words on every button of the page, whichever mark it carries,
        // and that room is a real distance.
        expect(new Set(pairs.map((pair) => pair.seat)).size).toBe(1);
        expect(new Set(pairs.map((pair) => pair.roomBeforeTheWords)).size).toBe(1);
        expect(parseFloat(pairs[0].roomBeforeTheWords ?? '')).toBeGreaterThan(0);
      }
    } finally {
      browser.PublicKeyCredential = had;
      delete (globalThis as any).IS_REACT_ACT_ENVIRONMENT;
      window.history.replaceState({}, '', '/');
    }
  });

  it("the sign-up page without an invite shows a row for a company at its first paint only where the page's fact names the company and the product handed its mark for it, under its own button in the library's order, and no row that logs a person in with a passkey stands with them; no row stands on the closed panel, and none on an invite's form", async () => {
    window.history.replaceState({}, '', '/signup');
    const Signup = signupPage.component;
    /** What the server wrote into the page at load: whether sign-up is open, the companies a person can sign in with here, and that passkeys are on for every account. */
    const pageSaysCompanies = (signupOpen: boolean, signInProviders: unknown) => {
      (globalThis as any).proteinjs = {
        [SIGN_IN_PAGE_FACTS_SCRIPT_KEY]: { signupOpen, signInProviders, passkeysForEveryone: true },
      };
    };
    /** A product that hands a mark of the test's own making for each company named, and for no other. */
    const productHandsMarksFor = (...companies: string[]): AuthPageProduct => ({
      ...PRODUCT,
      signInProviderMark: (company) =>
        companies.includes(company) ? () => <svg data-company-mark={company} /> : undefined,
    });
    /** The rows as the page first paints them, by their names in the order they stand, and whether they stand under the form's own button. */
    const slot = () => {
      const html = render(<Signup urlParams={{}} />);
      const rows: string[] = [];
      const row = /data-signin-way="([^"]*)"/g;
      for (let match = row.exec(html); match; match = row.exec(html)) {
        rows.push(match[1]);
      }
      const button = html.indexOf('type="submit"');
      return {
        rows,
        underTheButton: button > -1 && html.indexOf('data-signin-slot') > button,
        // Enter in a field submits the form's own button, never a row.
        submits: (html.match(/type="submit"/g) ?? []).length,
      };
    };

    // The browser has passkeys and the page says they are on for every account: where a person logs in,
    // the passkey's row would stand above the companies'.
    const browser = globalThis as { PublicKeyCredential?: unknown };
    const had = browser.PublicKeyCredential;
    browser.PublicKeyCredential = function PublicKeyCredential() {};
    try {
      // Both named, in another order than the library's, and a mark handed for each: both rows, in the
      // library's order, under the form's own button, and no passkey's row with them.
      pageSaysCompanies(true, ['microsoft', 'google']);
      registered = productHandsMarksFor('google', 'microsoft');
      expect(slot()).toEqual({ rows: ['google', 'microsoft'], underTheButton: true, submits: 1 });

      // The fact names one of the two; a mark was handed for one of the two; no mark was handed: that
      // row alone, and with none nothing of the slot.
      pageSaysCompanies(true, ['microsoft']);
      expect(slot().rows).toEqual(['microsoft']);
      pageSaysCompanies(true, ['google', 'microsoft']);
      registered = productHandsMarksFor('google');
      expect(slot().rows).toEqual(['google']);
      registered = productHandsMarksFor();
      expect(slot()).toEqual({ rows: [], underTheButton: false, submits: 1 });

      // The closed panel: no row, and no form.
      registered = productHandsMarksFor('google', 'microsoft');
      pageSaysCompanies(false, ['google', 'microsoft']);
      const closed = render(<Signup urlParams={{}} />);
      expect([closed.includes('data-signin-way'), closed.includes('type="submit"')]).toEqual([false, false]);

      // An invite's form, once its invite was checked: its fields and its one button, and no row.
      pageSaysCompanies(true, ['google', 'microsoft']);
      window.history.replaceState({}, '', '/signup?token=invite-token-1');
      initializeSignup.mockResolvedValue({
        isReady: true,
        isInviteOnly: true,
        invite: { email: 'ada@example.com' } as InitializeSignupResponse['invite'],
      });
      const container = document.createElement('div');
      const root = createRoot(container);
      (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
      try {
        await act(async () => {
          root.render(
            <MemoryRouter>
              <Signup urlParams={{}} />
            </MemoryRouter>
          );
        });
        expect(container.querySelector('button[type="submit"]')).not.toBeNull();
        expect(container.querySelectorAll('[data-signin-way], [data-signin-slot]')).toHaveLength(0);
      } finally {
        await act(async () => root.unmount());
        delete (globalThis as any).IS_REACT_ACT_ENVIRONMENT;
      }
    } finally {
      browser.PublicKeyCredential = had;
      initializeSignup.mockReset();
      window.history.replaceState({}, '', '/');
    }
  });
});
