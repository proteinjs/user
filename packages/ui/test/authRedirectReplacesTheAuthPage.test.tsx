/**
 * @jest-environment jsdom
 * @jest-environment-options {"customExportConditions": ["node", "node-addons"]}
 *
 * A successful sign-in and sign-up land the person in the app by REPLACING the auth page in
 * history, never by PUSHING the app on top of it.
 *
 * The class this pins down: the auth pages entered the app with `window.location.href = '/'`, a
 * full navigation that PUSHES the app's home document on top of the auth-page document. The auth
 * page then sits one back-forward entry behind home. On WebKit the left-edge back gesture, from a
 * route the app pushed after home, restores that auth-page document — the user lands back on the
 * login screen, a page a signed-in user can never be on.
 *
 * The invariant: the transition into the app REPLACES the auth-page entry (`window.location`'s
 * `replace`), so a signed-in person's history begins at home and back can never reach the auth
 * page. A full navigation is kept (the fresh load renders under the just-established session) —
 * only its history disposition changes from push to replace.
 *
 * Assertions are OUTCOMES on `window.location`: `replace('/')` was called, and `href` was never
 * assigned (an href assignment is the push this bug rests on).
 *
 * THE PASSKEY STEP rides the same page and the same landing (the last describe): for an account
 * that must use a passkey the door answers the password with a step, and the page changes in
 * place — nobody is in the app until the step passes. The device's sheet is a stand-in here
 * (`PasskeyCeremonies`, stubbed at the package boundary): no browser authenticator runs. A step's
 * request that never reaches the door is a line above the same button; and a person who goes back
 * to the password form while a tap is still out has the form at once, and the request they walked
 * away from is cancelled; whatever that tap still comes to changes nothing — also when they have
 * signed in again by then and a new tap is out: the page waits on that tap and on no other.
 *
 * THE PASSKEY PROMPT rides the same page and the same landing too: a person who has just logged in
 * and is due is asked to add a passkey in the form's place, and whatever comes of it — Not now, a
 * passkey made, a failure, the prompt's own time — ends where the log-in lands. The passkey service
 * is a stand-in at the package boundary, as the device's sheet is.
 *
 * THE LOG-IN PAGE DRAWS ITS PASSWORD SECOND: its first screen holds the Email field alone, the first
 * press of the form's own button sends nothing and brings the Password field up, and the form then
 * logs a person in as it always has. A form that is mounted anew stands at its first paint again.
 *
 * THE FIRST ROW ABOVE THE FORM'S FIELDS logs a person in with a passkey alone, with nothing typed,
 * and lands where the form's own log-in lands. Its try and the form's are one page's tries: one at a
 * time, and what the page says above its rows is the last thing said, which goes when another try
 * begins.
 *
 * A ROW FOR EACH COMPANY stands under that row. Its tap asks the door for the company's own page and
 * the browser goes there; the company sends the browser back to the page the tap was made on, and
 * that page finishes the sign-in before it shows anything of its form. A sign-in that opened the
 * session lands where a log-in lands. One that reached no account, and that a log-in can follow,
 * brings the step for one log-in in the form's place: the page's own title, a line under it that
 * names the company, both fields and no row, and a log-in made at that step says so to its door.
 * The door is a stand-in here too: no company's page is opened.
 *
 * THE SAME ROW, DRAWN BY A PRODUCT'S OWN PAGE for a signed-in person with an act to confirm, asks
 * the door with that act, and what the browser comes back with is read by the same class: the
 * confirmation the door answered, or how the sign-in ended.
 *
 * WHERE THE PRODUCT'S OWN APP RUNS A SIGN-IN, a row's try stays on the page it began on: the app opens the
 * company's page in a window of the system's own, or raises a sheet of the device's own, and the page hands
 * the door what came of it and follows the door's answer as it follows a return. The app is a stand-in here.
 *
 * THE EMAIL CONFIRMATION'S PAGE takes part in a sign-in with a company twice. Where the door answers
 * that the email is to be confirmed, that page takes the place of the page that finished the
 * sign-in and shows the waiting screen for the address the door answered. And the screen a mailed
 * link opens for a log-in hosts the companies' rows: a sign-in that began there comes back there.
 * The route keeps the link meanwhile; the page writes nothing into the tab, and its address carries
 * one mark that says the route is to be asked.
 */
import React from 'react';
import { createRoot, Root } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { MemoryRouter, Route, Routes, useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import { SourceRepository } from '@proteinjs/reflection';
import type { Page } from '@proteinjs/ui';
import {
  KEPT_FOR_LOG_IN_SHOWN_HEADER,
  routes,
  SIGN_IN_PAGE_FACTS_SCRIPT_KEY,
  SIGN_IN_PROVIDER_NAMES,
  uiRoutes,
  UserAuth,
  VERIFY_EMAIL_KEPT,
} from '@proteinjs/user';
import type {
  EmailConfirmationStateResponse,
  InitializeSignupResponse,
  ResendEmailVerificationResponse,
} from '@proteinjs/user';
import { AuthenticatedPageContainer } from '../src/AuthenticatedPageContainer';
import { AuthApi } from '../src/auth/AuthApi';
import { ProviderSignInAttempt } from '../src/auth/ProviderSignInAttempt';
import { ReturnTo } from '../src/auth/ReturnTo';
import { SignInEndings } from '../src/auth/SignInEndings';
import { SignInProviderRow } from '../src/auth/SignInProviderButtons';
import { CONFIRM_EMAIL_WORDS, confirmEmailPage } from '../src/pages/ConfirmEmail';
import { LOGIN_WORDS, loginPage } from '../src/pages/Login';
import { signupPage } from '../src/pages/Signup';

declare global {
  // eslint-disable-next-line no-var
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const initializeSignup = jest.fn<Promise<InitializeSignupResponse>, [string | undefined]>();
const emailConfirmationState = jest.fn<Promise<EmailConfirmationStateResponse>, []>();
const resendEmailVerification = jest.fn<Promise<ResendEmailVerificationResponse>, []>();
/** The keep of where a sign-in returns to, as the waiting screen reaches it: every place it was handed. */
const keepReturnTo = jest.fn<Promise<void>, [string]>();

/**
 * The device's passkey sheet, as the page reaches it: what each ceremony came to is set per case. It
 * also answers whether a passkey can start here, at once, and whether this device itself can make a
 * passkey, and is told to end a sheet that is up.
 */
const sheet = {
  supported: jest.fn<Promise<boolean>, []>(),
  canStartHere: jest.fn<boolean, []>(),
  createsOnThisDevice: jest.fn<Promise<boolean>, []>(),
  authenticate: jest.fn<Promise<unknown>, [unknown]>(),
  register: jest.fn<Promise<unknown>, [unknown]>(),
  endSheet: jest.fn<Promise<void>, []>(),
};

/** The passkey service, as the page reaches it under the session a log-in opened: what each call answers is set per case. */
const passkeys = {
  list: jest.fn<Promise<unknown>, []>(),
  beginAdd: jest.fn<Promise<unknown>, [unknown, unknown]>(),
  finishAdd: jest.fn<Promise<unknown>, [string, unknown]>(),
};

jest.mock('@proteinjs/user', () => ({
  ...jest.requireActual('@proteinjs/user'),
  getSignupService: () => ({ initializeSignup, emailConfirmationState, resendEmailVerification, keepReturnTo }),
  getPasskeysService: () => passkeys,
  PasskeyCeremonies: function PasskeyCeremonies() {
    return sheet;
  },
}));

const EMAIL = 'ada@example.com';
const PASSWORD = 'correct horse battery';

/** The product's part in the sign-in pages, where a case registers one: none unless a case says so. */
let product: unknown;

/** A stand-in for `window.location` that records how the page left the auth screen. */
type LocationSpy = { replace: jest.Mock; assign: jest.Mock; hrefSets: string[]; href: string };

let container: HTMLDivElement;
let root: Root;
let realLocation: Location;
let locationSpy: LocationSpy;

function installLocationSpy() {
  const hrefSets: string[] = [];
  const spy = {
    replace: jest.fn(),
    assign: jest.fn(),
    hrefSets,
    get href() {
      return 'http://localhost/login';
    },
    set href(value: string) {
      hrefSets.push(value);
    },
  };
  Object.defineProperty(window, 'location', { configurable: true, value: spy });
  locationSpy = spy as unknown as LocationSpy;
}

beforeEach(() => {
  realLocation = window.location;
  initializeSignup.mockReset();
  emailConfirmationState.mockReset();
  resendEmailVerification.mockReset();
  keepReturnTo.mockReset();
  keepReturnTo.mockResolvedValue(undefined);
  Object.values(sheet).forEach((ceremony) => ceremony.mockReset());
  Object.values(passkeys).forEach((call) => call.mockReset());
  sheet.supported.mockResolvedValue(true);
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  installLocationSpy();
  // The page says sign-up is open (user-server SignInPageFactsScript): the sign-up form renders at once.
  (globalThis as any).proteinjs = { [SIGN_IN_PAGE_FACTS_SCRIPT_KEY]: { signupOpen: true } };
  // No product registered (the suites load src, never the reflection graph): the sign-up form asks for the
  // product's sentence, and the graph's lookup answers none, unless a case registers a product of its own;
  // every other lookup is the repository's own.
  product = undefined;
  const repository = SourceRepository.get();
  const lookup = repository.object.bind(repository);
  jest
    .spyOn(repository, 'object')
    .mockImplementation(((type: string) =>
      type === '@proteinjs/user-ui/AuthPageProduct' ? product : lookup(type)) as typeof repository.object);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  Object.defineProperty(window, 'location', { configurable: true, value: realLocation });
  delete (global as any).fetch;
  delete (globalThis as any).proteinjs;
  jest.restoreAllMocks();
});

/** Answers every auth POST 200 with no error, so a submit runs through to the redirect. */
function mockServerAccepts() {
  (global as any).fetch = jest.fn(async () => ({ status: 200, statusText: 'OK', json: async () => ({}) }));
}

async function renderPage(Component: React.ComponentType<any>, url: string) {
  window.history.replaceState({}, '', url);
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={[url]}>
        <Component urlParams={{}} />
      </MemoryRouter>
    );
  });
}

function field(label: string): HTMLInputElement {
  const input = document.getElementById(`auth-field-${label}`);
  expect(input).not.toBeNull();
  return input as HTMLInputElement;
}

function fillSilently(input: HTMLInputElement, value: string) {
  const nativeSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  act(() => {
    nativeSetter.call(input, value);
  });
}

async function submit() {
  await act(async () => {
    (container.querySelector('button[type="submit"]') as HTMLButtonElement).click();
  });
}

/**
 * The Password field. The log-in page draws it second: where it is not up yet, one press of the form's
 * own button brings it up, with whatever stands in the Email field, and sends nothing. On a screen that
 * draws both fields at once it is there, and nothing is pressed.
 */
async function passwordField(): Promise<HTMLInputElement> {
  if (!document.getElementById('auth-field-Password')) {
    await submit();
  }
  return field('Password');
}

/** The fields of the log-in page's first screen as it first paints: the Email field alone. */
const FIRST_PAINT = ['email'];

describe('signing in lands in the app by replacing the login page', () => {
  it('replaces `/login` with home — never pushes home on top of it', async () => {
    mockServerAccepts();
    await renderPage(loginPage.component, '/login');

    fillSilently(field('Email'), EMAIL);
    fillSilently(await passwordField(), PASSWORD);
    await submit();

    // The login page left history: a signed-in person's back stack begins at home.
    expect(locationSpy.replace).toHaveBeenCalledWith('/');
    // An href assignment would keep /login one entry behind home (the bug).
    expect(locationSpy.hrefSets).toEqual([]);
  });
});

describe('signing in with a passkey step: the page changes in place, and lands in the app only when the step passes', () => {
  const STEP = { kind: 'passkey', options: { challenge: 'the-first-challenge' } };
  const NEXT = { kind: 'passkey', options: { challenge: 'the-next-challenge' } };
  const ADD = { kind: 'addPasskey', options: { challenge: 'a-creation-challenge' } };
  const ASSERTION = { id: 'a-credential', type: 'public-key' };
  const REGISTRATION = { id: 'a-new-credential', type: 'public-key' };

  /** The door: answers each POST in turn (the last answer again after that) and keeps every body it was sent. */
  function mockDoor(...answers: object[]) {
    const sent: any[] = [];
    (global as any).fetch = jest.fn(async (_path: string, init: { body: string }) => {
      sent.push(JSON.parse(init.body));
      const answer = answers[Math.min(sent.length, answers.length) - 1];
      return { status: 200, statusText: 'OK', json: async () => answer };
    });
    return sent;
  }

  /** What stands on the page, read as a person would find it. */
  const page = () => ({
    fields: Array.from(container.querySelectorAll('input')).map((input) => input.type),
    // The one standing line under the title, when there is one (an error line and the message seat carry a role).
    address: container.querySelector('p:not([role])')?.textContent ?? null,
    acts: container.querySelectorAll('[data-signin-act] button').length,
    line: container.querySelector('[role="alert"]')?.textContent ?? null,
    seat: container.querySelector('[role="status"]')?.textContent ?? null,
  });

  async function settle() {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }

  async function signInWithPassword() {
    await renderPage(loginPage.component, '/login');
    fillSilently(field('Email'), EMAIL);
    fillSilently(await passwordField(), PASSWORD);
    await submit();
    await settle();
  }

  async function tap(selector: string) {
    await act(async () => {
      (container.querySelector(selector) as HTMLButtonElement).click();
    });
    await settle();
  }
  const tapTheStep = () => tap('[data-signin-act] button');

  /** Whether the page's one act — the step's button, or the password form's — can be pressed. */
  const actIsFree = () =>
    !(container.querySelector('[data-signin-act] button, button[type="submit"]') as HTMLButtonElement).disabled;

  async function typeThePasswordAgain() {
    fillSilently(field('Email'), EMAIL);
    fillSilently(await passwordField(), PASSWORD);
    await submit();
    await settle();
  }

  /** The add step of the passkey prompt, as the passkey service begins it. */
  const BEGUN = { token: 'the-prompt-step', options: { challenge: 'a-prompt-challenge' } };

  /**
   * A log-in whose account is due for the passkey prompt: the page says the product has the prompt on, this
   * device itself can make a passkey, the passkey service's list says the prompt is due, and the add begins.
   */
  function theAccountIsDue() {
    (globalThis as any).proteinjs = {
      [SIGN_IN_PAGE_FACTS_SCRIPT_KEY]: { signupOpen: true, passkeyPromptAfterLogin: true },
    };
    sheet.createsOnThisDevice.mockResolvedValue(true);
    passkeys.list.mockResolvedValue({ required: false, mayAdd: true, promptAfterLogin: true, passkeys: [] });
    passkeys.beginAdd.mockResolvedValue(BEGUN);
  }

  /** What stands of the prompt, read as a person would find it: its title, its button and its quiet line by their names, and its line. */
  const prompt = () => ({
    stands: container.querySelector('[data-signin-step="prompt"]') !== null,
    title: container.querySelector('h1')?.textContent ?? null,
    acts: Array.from(container.querySelectorAll('[data-signin-act]')).map((seat) =>
      seat.getAttribute('data-signin-act')
    ),
    quiet: Array.from(container.querySelectorAll('[data-signin-link]')).map((line) =>
      line.getAttribute('data-signin-link')
    ),
    line: container.querySelector('[role="alert"]')?.textContent ?? null,
  });

  /** A page of its own, as after a fresh load: nothing of the page before it stands, and nothing it did is counted. */
  async function aFreshPage() {
    await act(async () => root.unmount());
    root = createRoot(container);
    locationSpy.replace.mockClear();
    [...Object.values(sheet), ...Object.values(passkeys)].forEach((call) => call.mockClear());
  }

  /** A request the door never answers: it fails where it was sent from. */
  const NO_ANSWER = 'the request fails';
  /** What a request the door held comes to once it is let go: the door's answer, or none at all. */
  type Late = object | typeof NO_ANSWER;
  /** Every way a tap the person left can end afterwards: an open session, a new step, a failure. */
  const LATE: Late[] = [{}, { error: 'the door’s line for a refusal', secondStep: NEXT }, NO_ANSWER];

  /**
   * The door answers the password with `step` at once, and holds each answer to the step until
   * the case lets it go: `answer(n, late)` ends the n-th request the step sent, counted from 0 —
   * whether or not the page has cancelled that request by then (an answer already on its way in is
   * not stopped by a cancel). `cancelled()` says, for each request the step sent, whether the page
   * has cancelled it, by the signal the request was sent with.
   */
  function doorHoldingTheStep(step: object = STEP) {
    const sent: any[] = [];
    const held: Array<(late: Late) => void> = [];
    const signals: Array<AbortSignal | undefined> = [];
    (global as any).fetch = jest.fn(async (_path: string, init: { body: string; signal?: AbortSignal }) => {
      const body = JSON.parse(init.body);
      sent.push(body);
      if ('email' in body) {
        return { status: 200, statusText: 'OK', json: async () => ({ secondStep: step }) };
      }
      signals.push(init.signal);
      const late = await new Promise<Late>((resolve) => held.push(resolve));
      if (late === NO_ANSWER) {
        throw new TypeError('Failed to fetch');
      }
      return { status: 200, statusText: 'OK', json: async () => late };
    });
    return {
      sent,
      cancelled: () => signals.map((signal) => (signal ? signal.aborted : 'sent with no signal')),
      answer: (request: number, late: Late) => held[request](late),
    };
  }

  it('the second state shows the address just typed and one button, and no field; its tap hands the door what the sheet answered, and only then is the person in the app', async () => {
    const sent = mockDoor({ secondStep: STEP }, {});
    sheet.authenticate.mockResolvedValue({ status: 'done', response: ASSERTION });
    await signInWithPassword();

    expect(page()).toMatchObject({ fields: [], address: EMAIL, acts: 1, line: null });
    // The password alone landed nobody anywhere, and the sheet waits for the tap.
    expect(locationSpy.replace).not.toHaveBeenCalled();
    expect(sheet.authenticate).not.toHaveBeenCalled();

    await tapTheStep();

    expect(sheet.authenticate).toHaveBeenCalledWith(STEP.options);
    expect(sent).toEqual([{ email: EMAIL, password: PASSWORD }, { passkey: ASSERTION }]);
    expect(locationSpy.replace).toHaveBeenCalledWith('/');
    expect(locationSpy.hrefSets).toEqual([]);
  });

  it('a sheet the person closes makes no request and the same step is presented again; a refusal arrives with a new step, which the next tap presents', async () => {
    const sent = mockDoor({ secondStep: STEP }, { error: 'the door’s line for a refusal', secondStep: NEXT }, {});
    sheet.authenticate.mockResolvedValueOnce({ status: 'cancelled' });
    sheet.authenticate.mockResolvedValue({ status: 'done', response: ASSERTION });
    await signInWithPassword();

    await tapTheStep();
    expect(sent).toHaveLength(1);
    expect(page()).toMatchObject({ fields: [], acts: 1 });
    expect(page().line).toBeTruthy();

    await tapTheStep();
    expect(sheet.authenticate.mock.calls.map(([options]) => options)).toEqual([STEP.options, STEP.options]);
    expect(sent).toHaveLength(2);
    expect(page()).toMatchObject({ fields: [], acts: 1, line: 'the door’s line for a refusal' });
    expect(locationSpy.replace).not.toHaveBeenCalled();

    await tapTheStep();
    expect(sheet.authenticate).toHaveBeenLastCalledWith(NEXT.options);
    expect(locationSpy.replace).toHaveBeenCalledWith('/');
  });

  it('restart shows the first screen again as it first paints, the Email field alone, with the door’s line in the message seat; so does a step the door did not answer; "use a different account" goes back with no line', async () => {
    mockDoor({ secondStep: STEP }, { error: 'the door’s line for the end', restart: true });
    sheet.authenticate.mockResolvedValue({ status: 'done', response: ASSERTION });
    await signInWithPassword();
    await tapTheStep();

    // The form is mounted anew once the step is over, so it stands at its first paint: the Password field is not up.
    expect(page()).toMatchObject({ fields: FIRST_PAINT, acts: 0, seat: 'the door’s line for the end' });
    expect(locationSpy.replace).not.toHaveBeenCalled();

    // A step that failed on the server: no 200, no JSON.
    (global as any).fetch = jest
      .fn()
      .mockResolvedValueOnce({ status: 200, json: async () => ({ secondStep: STEP }) })
      .mockResolvedValue({
        status: 404,
        json: async () => {
          throw new SyntaxError('Unexpected token < in JSON');
        },
      });
    fillSilently(field('Email'), EMAIL);
    fillSilently(await passwordField(), PASSWORD);
    await submit();
    await settle();
    expect(page()).toMatchObject({ fields: [], acts: 1, seat: null });
    await tapTheStep();
    expect(page().fields).toEqual(FIRST_PAINT);
    expect(page().seat).toBeTruthy();
    expect(locationSpy.replace).not.toHaveBeenCalled();

    // The person's own way back.
    mockDoor({ secondStep: STEP });
    fillSilently(field('Email'), EMAIL);
    fillSilently(await passwordField(), PASSWORD);
    await submit();
    await settle();
    await tap('[data-signin-link="other-account"]');
    expect(page()).toMatchObject({ fields: FIRST_PAINT, acts: 0, seat: null, line: null });
  });

  it('a step whose request never reaches the door — no network at the tap — is a line above the same button, which is free again; nothing is thrown, nobody is in the app, and the next tap tries again', async () => {
    const sent: any[] = [];
    (global as any).fetch = jest.fn(async (_path: string, init: { body: string }) => {
      sent.push(JSON.parse(init.body));
      if (sent.length === 2) {
        throw new TypeError('Failed to fetch');
      }
      return { status: 200, statusText: 'OK', json: async () => (sent.length === 1 ? { secondStep: STEP } : {}) };
    });
    sheet.authenticate.mockResolvedValue({ status: 'done', response: ASSERTION });
    await signInWithPassword();

    // A rejection nobody handled would fail this case where it happened: the runner reports it.
    await tapTheStep();

    expect(sent).toHaveLength(2);
    expect(page()).toMatchObject({ fields: [], address: EMAIL, acts: 1, seat: null });
    expect(page().line).toBeTruthy();
    expect(actIsFree()).toBe(true);
    expect(locationSpy.replace).not.toHaveBeenCalled();

    await tapTheStep();
    expect(sent).toEqual([{ email: EMAIL, password: PASSWORD }, { passkey: ASSERTION }, { passkey: ASSERTION }]);
    expect(locationSpy.replace).toHaveBeenCalledWith('/');
  });

  it('a step that adds a passkey keeps what the device answered when its request never reaches the door: the same button is free again under a line, and the next tap sends the same registration again and raises no second sheet', async () => {
    const sent: any[] = [];
    (global as any).fetch = jest.fn(async (_path: string, init: { body: string }) => {
      sent.push(JSON.parse(init.body));
      if (sent.length === 2) {
        throw new TypeError('Failed to fetch');
      }
      return { status: 200, statusText: 'OK', json: async () => (sent.length === 1 ? { secondStep: ADD } : {}) };
    });
    // A device that would make another passkey if its sheet were raised a second time.
    sheet.register.mockResolvedValueOnce({ status: 'done', response: REGISTRATION });
    sheet.register.mockResolvedValue({ status: 'done', response: { id: 'a-second-credential', type: 'public-key' } });
    await signInWithPassword();

    await tapTheStep();

    expect(sent).toEqual([{ email: EMAIL, password: PASSWORD }, { addPasskey: REGISTRATION }]);
    expect(page()).toMatchObject({ fields: [], acts: 1, seat: null });
    expect(page().line).toBeTruthy();
    expect(actIsFree()).toBe(true);
    expect(locationSpy.replace).not.toHaveBeenCalled();

    await tapTheStep();
    // The passkey the device made is the one the door is sent again, and the device was asked once.
    expect(sent).toEqual([
      { email: EMAIL, password: PASSWORD },
      { addPasskey: REGISTRATION },
      { addPasskey: REGISTRATION },
    ]);
    expect(sheet.register).toHaveBeenCalledTimes(1);
    expect(locationSpy.replace).toHaveBeenCalledWith('/');
  });

  it('"use a different account" pressed while a tap is still out, on either step: the password form is free at once and the request the person walked away from is cancelled, and what the tap comes to afterwards changes nothing — an open session lands nobody in the app, a new step is not put back, a request that fails writes no line on the form, and a sheet that answers late is handed to nobody', async () => {
    const thePasswordFormFree = { fields: FIRST_PAINT, acts: 0, seat: null, line: null };
    sheet.authenticate.mockResolvedValue({ status: 'done', response: ASSERTION });
    sheet.register.mockResolvedValue({ status: 'done', response: REGISTRATION });
    await renderPage(loginPage.component, '/login');

    // Either step — confirming with a passkey, adding the first — and every way its tap can end.
    for (const step of [STEP, ADD]) {
      for (const late of LATE) {
        const door = doorHoldingTheStep(step);
        await typeThePasswordAgain();
        await tapTheStep();
        // The request is out, and the step waits on it.
        expect(door.sent).toHaveLength(2);
        expect(actIsFree()).toBe(false);
        expect(door.cancelled()).toEqual([false]);

        await tap('[data-signin-link="other-account"]');
        expect(page()).toMatchObject(thePasswordFormFree);
        expect(actIsFree()).toBe(true);
        expect(field('Email').disabled).toBe(false);
        // The request the person walked away from is cancelled, by its own signal.
        expect(door.cancelled()).toEqual([true]);

        door.answer(0, late);
        await settle();
        expect(locationSpy.replace).not.toHaveBeenCalled();
        expect(page()).toMatchObject(thePasswordFormFree);
        expect(actIsFree()).toBe(true);
      }
    }

    // The sheet still up across the press: when it answers, nothing is sent.
    let answerTheSheet = (_answer: unknown) => {};
    sheet.authenticate.mockReturnValue(
      new Promise((resolve) => {
        answerTheSheet = resolve;
      })
    );
    const door = doorHoldingTheStep();
    await typeThePasswordAgain();
    await tapTheStep();
    await tap('[data-signin-link="other-account"]');
    expect(page()).toMatchObject(thePasswordFormFree);
    expect(actIsFree()).toBe(true);

    answerTheSheet({ status: 'done', response: ASSERTION });
    await settle();
    expect(door.sent).toEqual([{ email: EMAIL, password: PASSWORD }]);
    expect(locationSpy.replace).not.toHaveBeenCalled();
    expect(page()).toMatchObject(thePasswordFormFree);
  });

  it('a tap the person left is told from the tap that is out now: they go back, sign in again and tap, and while that tap is out the first one ends — its open session lands nobody in the app, its new step does not take the place of the step that stands, its failure writes no line, its sheet is handed to nobody — and the page still waits on the second tap, whose own answer it takes', async () => {
    const theSecondStepWaiting = { fields: [], address: EMAIL, acts: 1, line: null, seat: null };
    sheet.authenticate.mockResolvedValue({ status: 'done', response: ASSERTION });
    await renderPage(loginPage.component, '/login');
    const leaveSignInAgainAndTap = async () => {
      await tap('[data-signin-link="other-account"]');
      await typeThePasswordAgain();
      await tapTheStep();
    };

    for (const late of LATE) {
      const door = doorHoldingTheStep();
      await typeThePasswordAgain();
      await tapTheStep();
      await leaveSignInAgainAndTap();
      // Both taps' requests are at the door, and the page waits on the second: the way back
      // cancelled the first and no other.
      expect(door.sent).toHaveLength(4);
      expect(page()).toEqual(theSecondStepWaiting);
      expect(actIsFree()).toBe(false);
      expect(door.cancelled()).toEqual([true, false]);

      door.answer(0, late);
      await settle();
      expect(locationSpy.replace).not.toHaveBeenCalled();
      expect(page()).toEqual(theSecondStepWaiting);
      expect(actIsFree()).toBe(false);
      expect(door.cancelled()).toEqual([true, false]);

      // The second tap's own answer is the one the page takes: here, the end of its step.
      door.answer(1, { error: 'the door’s line for the end', restart: true });
      await settle();
      expect(page()).toMatchObject({ fields: FIRST_PAINT, acts: 0, seat: 'the door’s line for the end' });
      expect(locationSpy.replace).not.toHaveBeenCalled();
    }

    // The first tap's sheet still up across all of it: when it answers, nothing of it is sent.
    let answerTheFirstSheet = (_answer: unknown) => {};
    sheet.authenticate.mockReturnValueOnce(
      new Promise((resolve) => {
        answerTheFirstSheet = resolve;
      })
    );
    const door = doorHoldingTheStep();
    await typeThePasswordAgain();
    await tapTheStep();
    await leaveSignInAgainAndTap();
    const theSecondTapAlone = [
      { email: EMAIL, password: PASSWORD },
      { email: EMAIL, password: PASSWORD },
      { passkey: ASSERTION },
    ];
    expect(door.sent).toEqual(theSecondTapAlone);

    answerTheFirstSheet({ status: 'done', response: { id: 'the-first-taps-credential', type: 'public-key' } });
    await settle();
    expect(door.sent).toEqual(theSecondTapAlone);
    expect(page()).toEqual(theSecondStepWaiting);
    expect(actIsFree()).toBe(false);

    // And the second tap's open session is the one that lands the person in the app.
    door.answer(0, {});
    await settle();
    expect(locationSpy.replace).toHaveBeenCalledWith('/');
  });

  it('where a passkey cannot start, no button stands — only what the step says of it and the way back; when the device only finds out at the tap, the button goes then, and the step says the same', async () => {
    mockDoor({ secondStep: STEP });
    sheet.supported.mockResolvedValue(false);
    await signInWithPassword();
    expect(page()).toMatchObject({ fields: [], acts: 0, line: null });
    const saidAsTheStepOpened = page().seat;
    expect(saidAsTheStepOpened).toBeTruthy();
    expect(container.querySelectorAll('[data-signin-link="other-account"]')).toHaveLength(1);

    await tap('[data-signin-link="other-account"]');
    const sent = mockDoor({ secondStep: STEP });
    sheet.supported.mockResolvedValue(true);
    sheet.authenticate.mockResolvedValue({ status: 'unavailable' });
    fillSilently(field('Email'), EMAIL);
    fillSilently(await passwordField(), PASSWORD);
    await submit();
    await settle();
    expect(page()).toMatchObject({ acts: 1, line: null, seat: null });
    await tapTheStep();
    // No second try changes it: the button that cannot work is gone, and the way back still stands.
    expect(page()).toMatchObject({ fields: [], acts: 0, line: null, seat: saidAsTheStepOpened });
    expect(container.querySelectorAll('[data-signin-link="other-account"]')).toHaveLength(1);
    expect(sent).toHaveLength(1);
  });

  it('an account with no passkey yet is asked to add one: a title and one button, with no sentence standing under the title; the registration goes to the door and the person is in the app', async () => {
    const sent = mockDoor({ secondStep: ADD }, {});
    sheet.register.mockResolvedValue({ status: 'done', response: REGISTRATION });
    await signInWithPassword();

    expect(page()).toEqual({ fields: [], address: null, acts: 1, line: null, seat: null });
    expect(sheet.register).not.toHaveBeenCalled();

    await tapTheStep();
    expect(sheet.register).toHaveBeenCalledWith(ADD.options);
    expect(sent).toEqual([{ email: EMAIL, password: PASSWORD }, { addPasskey: REGISTRATION }]);
    expect(locationSpy.replace).toHaveBeenCalledWith('/');
  });

  it('a log-in finished by a passkey step lands where one by a password does: on the same-origin path the login URL asked to return to', async () => {
    const RETURN_TO = '/somewhere/42?tab=notes';
    const sent = mockDoor({ secondStep: STEP }, {});
    sheet.authenticate.mockResolvedValue({ status: 'done', response: ASSERTION });
    await renderPage(loginPage.component, `/login#${ReturnTo.PARAM}=${encodeURIComponent(RETURN_TO)}`);
    fillSilently(field('Email'), EMAIL);
    fillSilently(await passwordField(), PASSWORD);
    await submit();
    await settle();
    expect(locationSpy.replace).not.toHaveBeenCalled();

    await tapTheStep();

    expect(sent).toHaveLength(2);
    expect(locationSpy.replace.mock.calls).toEqual([[RETURN_TO]]);
  });

  describe('a person who has just logged in may be asked to add a passkey: the prompt takes the form’s place, and it always ends where the log-in lands', () => {
    const RETURN_TO = '/somewhere/42?tab=notes';

    /** A log-in on a page of its own, at an address that names where it should land. */
    async function logIn() {
      await aFreshPage();
      await renderPage(loginPage.component, `/login#${ReturnTo.PARAM}=${encodeURIComponent(RETURN_TO)}`);
      fillSilently(field('Email'), EMAIL);
      fillSilently(await passwordField(), PASSWORD);
      await submit();
      await settle();
    }
    const tapThePrompt = (name: string) => tap(`[data-signin-act="${name}"] button`);
    const landed = () => locationSpy.replace.mock.calls;

    it('after a log-in whose account is due the prompt stands in the form’s place, under the product’s marks, and nobody is in the app; where the list says the account is not due, the log-in lands as every log-in does', async () => {
      const Mark = () => <svg data-a-mark='' />;
      product = { deviceUnlock: () => ({ marks: [Mark, Mark], device: 'this phone', unlockAnswers: true }) };
      theAccountIsDue();
      const sent = mockDoor({});
      await logIn();

      expect(page().fields).toEqual([]);
      expect(prompt()).toMatchObject({ stands: true, acts: ['create-passkey'], quiet: ['not-now'], line: null });
      expect(container.querySelectorAll('[data-auth-marks] [data-a-mark]')).toHaveLength(2);
      // Nobody is in the app, and the device's sheet waits for the tap.
      expect(landed()).toEqual([]);
      expect(sheet.register).not.toHaveBeenCalled();
      // The door was asked once, as for every log-in. The add was begun with the password just typed, for the prompt.
      expect(sent).toEqual([{ email: EMAIL, password: PASSWORD }]);
      expect(passkeys.beginAdd.mock.calls).toEqual([[{ password: PASSWORD }, 'promptAfterLogin']]);

      passkeys.list.mockResolvedValue({ required: false, mayAdd: true, promptAfterLogin: false, passkeys: [] });
      await logIn();
      expect(prompt().stands).toBe(false);
      expect(passkeys.beginAdd).not.toHaveBeenCalled();
      expect(landed()).toEqual([[RETURN_TO]]);
    });

    it('Not now sends nothing and lands where the log-in lands; a passkey made lands there too, once the title has said so', async () => {
      theAccountIsDue();
      mockDoor({});
      await logIn();
      await tap('[data-signin-link="not-now"]');
      expect(landed()).toEqual([[RETURN_TO]]);
      expect(sheet.register).not.toHaveBeenCalled();
      expect(passkeys.finishAdd).not.toHaveBeenCalled();

      sheet.register.mockResolvedValue({ status: 'done', response: REGISTRATION });
      passkeys.finishAdd.mockResolvedValue({ id: 'the-new-passkey' });
      await logIn();
      const offered = prompt().title;
      await tapThePrompt('create-passkey');
      // The device answered the begun step, and the service was handed its answer under that step's name.
      expect(sheet.register.mock.calls).toEqual([[BEGUN.options]]);
      expect(passkeys.finishAdd.mock.calls).toEqual([[BEGUN.token, REGISTRATION]]);
      // The title says so in the offer's place, with no line and no way to say Not now any more.
      expect(prompt().title).not.toBe(offered);
      expect(prompt()).toMatchObject({ stands: true, quiet: [], line: null });
      expect(landed()).toEqual([[RETURN_TO]]);
    });

    it('once a passkey was made nothing is left to press: the prompt still stands, with no button, no second choice and no line, and the landing was asked for once', async () => {
      theAccountIsDue();
      mockDoor({});
      sheet.register.mockResolvedValue({ status: 'done', response: REGISTRATION });
      passkeys.finishAdd.mockResolvedValue({ id: 'the-new-passkey' });
      await logIn();
      await tapThePrompt('create-passkey');

      expect(prompt()).toMatchObject({ stands: true, acts: [], quiet: [], line: null });
      expect(container.querySelectorAll('button')).toHaveLength(0);
      expect(landed()).toEqual([[RETURN_TO]]);
    });

    it('a sheet the person closes leaves the prompt as it stood, with no line and both choices free; the next tap raises the sheet again for the same step', async () => {
      theAccountIsDue();
      mockDoor({});
      sheet.register.mockResolvedValueOnce({ status: 'cancelled' });
      sheet.register.mockResolvedValue({ status: 'done', response: REGISTRATION });
      passkeys.finishAdd.mockResolvedValue({ id: 'the-new-passkey' });
      await logIn();

      await tapThePrompt('create-passkey');
      expect(prompt()).toMatchObject({ stands: true, acts: ['create-passkey'], quiet: ['not-now'], line: null });
      expect(actIsFree()).toBe(true);
      expect(passkeys.finishAdd).not.toHaveBeenCalled();
      expect(landed()).toEqual([]);

      await tapThePrompt('create-passkey');
      expect(sheet.register.mock.calls).toEqual([[BEGUN.options], [BEGUN.options]]);
      expect(passkeys.finishAdd.mock.calls).toEqual([[BEGUN.token, REGISTRATION]]);
      expect(landed()).toEqual([[RETURN_TO]]);
    });

    it('a failure in the prompt’s own calls still lands the log-in: a question that raises, a list that fails and a refused begin ask nobody; a device that cannot after all leaves what the prompt says of it with Continue, in no line of its own, and a service that kept nothing leaves the prompt’s own line with Continue; and an answer that got no reply is sent again as it is', async () => {
      mockDoor({});
      const askNobody: Array<() => void> = [
        () => sheet.createsOnThisDevice.mockRejectedValue(new Error('the device’s question raised')),
        () => passkeys.list.mockRejectedValue(new TypeError('Failed to fetch')),
        () => passkeys.beginAdd.mockRejectedValue(new Error('the service’s own words for a refused begin')),
      ];
      for (const fail of askNobody) {
        theAccountIsDue();
        fail();
        await logIn();
        expect(prompt()).toMatchObject({ stands: false, line: null });
        expect(landed()).toEqual([[RETURN_TO]]);
      }

      // The device says at its sheet that it cannot make a passkey after all: the offer's button is gone, and what the
      // prompt says of it stands above Continue, as the page's own sentence stands above its fields.
      theAccountIsDue();
      sheet.register.mockResolvedValue({ status: 'unavailable' });
      await logIn();
      const offered = prompt().title;
      await tapThePrompt('create-passkey');
      expect(prompt()).toMatchObject({ stands: true, acts: ['continue'], quiet: [], line: null });
      expect(page().seat).toBeTruthy();
      expect(prompt().title).not.toBe(offered);
      expect(passkeys.finishAdd).not.toHaveBeenCalled();
      expect(landed()).toEqual([]);
      await tapThePrompt('continue');
      expect(landed()).toEqual([[RETURN_TO]]);

      // The service answered, and kept nothing: its own words are never shown.
      sheet.register.mockResolvedValue({ status: 'done', response: REGISTRATION });
      passkeys.finishAdd.mockRejectedValue(new Error('the service’s own words for a refused finish'));
      await logIn();
      await tapThePrompt('create-passkey');
      expect(prompt()).toMatchObject({ stands: true, acts: ['continue'], quiet: [] });
      expect(prompt().line).toBeTruthy();
      expect(prompt().line).not.toContain('the service’s own words');
      expect(landed()).toEqual([]);
      await tapThePrompt('continue');
      expect(landed()).toEqual([[RETURN_TO]]);

      // The request never got an answer: the same button, free again under a line, sends the same answer.
      passkeys.finishAdd.mockReset();
      passkeys.finishAdd.mockRejectedValueOnce(new TypeError('Failed to fetch'));
      passkeys.finishAdd.mockResolvedValue({ id: 'the-new-passkey' });
      await logIn();
      await tapThePrompt('create-passkey');
      expect(prompt()).toMatchObject({ stands: true, acts: ['create-passkey'], quiet: [] });
      expect(prompt().line).toBeTruthy();
      expect(actIsFree()).toBe(true);
      expect(landed()).toEqual([]);
      await tapThePrompt('create-passkey');
      expect(passkeys.finishAdd.mock.calls).toEqual([
        [BEGUN.token, REGISTRATION],
        [BEGUN.token, REGISTRATION],
      ]);
      expect(sheet.register).toHaveBeenCalledTimes(1);
      expect(landed()).toEqual([[RETURN_TO]]);
    });

    it('with the page’s fact on the list is asked once, and only where this device itself can make a passkey; with the fact off a log-in makes no call beyond the door’s', async () => {
      theAccountIsDue();
      passkeys.list.mockResolvedValue({ required: false, mayAdd: true, promptAfterLogin: false, passkeys: [] });
      mockDoor({});
      const requests = () => ((global as any).fetch as jest.Mock).mock.calls.length;

      await logIn();
      expect(passkeys.list).toHaveBeenCalledTimes(1);
      expect(landed()).toEqual([[RETURN_TO]]);

      sheet.createsOnThisDevice.mockResolvedValue(false);
      await logIn();
      expect(passkeys.list).not.toHaveBeenCalled();
      expect(landed()).toEqual([[RETURN_TO]]);

      (globalThis as any).proteinjs = { [SIGN_IN_PAGE_FACTS_SCRIPT_KEY]: { signupOpen: true } };
      sheet.createsOnThisDevice.mockResolvedValue(true);
      const before = requests();
      await logIn();
      expect(requests()).toBe(before + 1);
      expect(sheet.createsOnThisDevice).not.toHaveBeenCalled();
      expect(passkeys.list).not.toHaveBeenCalled();
      expect(passkeys.beginAdd).not.toHaveBeenCalled();
      expect(landed()).toEqual([[RETURN_TO]]);
    });

    it('left open for four and a half minutes the prompt ends by itself: a sheet that is still up is ended, and the log-in lands', async () => {
      theAccountIsDue();
      mockDoor({});
      const timers = jest.spyOn(window, 'setTimeout');
      // A sheet that stays up.
      sheet.register.mockReturnValue(new Promise(() => undefined));
      await logIn();
      await tapThePrompt('create-passkey');
      expect(landed()).toEqual([]);

      const whenTheTimeIsUp = timers.mock.calls.filter(([, wait]) => wait === 4.5 * 60 * 1000).map(([run]) => run);
      expect(whenTheTimeIsUp).toHaveLength(1);
      await act(async () => (whenTheTimeIsUp[0] as () => void)());
      await settle();
      expect(sheet.endSheet).toHaveBeenCalledTimes(1);
      expect(landed()).toEqual([[RETURN_TO]]);
    });

    it('when the prompt arrives its title holds the focus, so Enter raises no sheet until a button is chosen', async () => {
      theAccountIsDue();
      mockDoor({});
      sheet.register.mockResolvedValue({ status: 'done', response: REGISTRATION });
      await logIn();

      const focused = document.activeElement as HTMLElement;
      expect(focused).toBe(container.querySelector('h1'));
      // Enter, as a browser hands it on: it presses the button that holds the focus, and nothing anywhere else.
      await act(async () => {
        focused.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        if (focused instanceof HTMLButtonElement) {
          focused.click();
        }
      });
      await settle();
      expect(sheet.register).not.toHaveBeenCalled();
      expect(landed()).toEqual([]);
    });
  });

  describe('the first row above the form’s fields logs a person in with a passkey alone, and the place above the rows says the last thing said', () => {
    const OPTIONS = { challenge: 'a-log-in-challenge' };
    const RETURN_TO = '/somewhere/42?tab=notes';
    const ROW = '[data-signin-way="passkey"] button';
    const row = () => container.querySelector(ROW) as HTMLButtonElement | null;
    const logInButton = () => container.querySelector('button[type="submit"]') as HTMLButtonElement;
    const tapTheRow = () => tap(ROW);
    /** The lines under the form's two fields: how many stand. */
    const fieldLines = () => container.querySelectorAll('.MuiFormHelperText-root').length;

    /** The page says passkeys are on for every account, and a passkey can start here. */
    function passkeysAreOn() {
      (globalThis as any).proteinjs = {
        [SIGN_IN_PAGE_FACTS_SCRIPT_KEY]: { signupOpen: true, passkeysForEveryone: true },
      };
      sheet.canStartHere.mockReturnValue(true);
    }

    /** A door that holds each answer until the case lets it go, and keeps every body it was sent. */
    function doorHoldingItsAnswers() {
      const sent: any[] = [];
      const held: Array<(answer: object) => void> = [];
      (global as any).fetch = jest.fn(async (_path: string, init: { body: string }) => {
        sent.push(JSON.parse(init.body));
        const answer = await new Promise<object>((resolve) => held.push(resolve));
        return { status: 200, statusText: 'OK', json: async () => answer };
      });
      return { sent, answer: (request: number, answer: object) => held[request](answer) };
    }

    /** The log-in's door refuses a password, in words of its own, and the form is told. */
    async function logInIsRefused(line: string) {
      (global as any).fetch = jest.fn(async () => ({
        status: 401,
        statusText: 'Unauthorized',
        json: async () => ({ error: line }),
      }));
      fillSilently(field('Email'), EMAIL);
      fillSilently(await passwordField(), PASSWORD);
      await submit();
      await settle();
    }

    it('a load of the page asks the door nothing; a tap on the row asks it to begin, raises the sheet with the options it answered, hands it what the sheet answered and lands where the form’s own log-in lands, replacing the page; while a try is out, the row’s or the form’s, the other takes no tap and begins nothing; a sheet that came to nothing sends nothing more and says nothing, and the row and the form are free again', async () => {
      passkeysAreOn();
      const door = doorHoldingItsAnswers();
      sheet.authenticate.mockResolvedValue({ status: 'done', response: ASSERTION });
      await renderPage(loginPage.component, `/login#${ReturnTo.PARAM}=${encodeURIComponent(RETURN_TO)}`);
      await settle();

      // The row stands, and the page's load asked the door nothing.
      expect(row()).not.toBeNull();
      expect(door.sent).toEqual([]);

      await tapTheRow();
      expect(door.sent).toEqual([{}]);
      // While the row's try is out the row and the form's button take no tap, and a submit of the form begins
      // nothing: it sends nothing, and it brings no Password field up.
      expect([row()!.disabled, logInButton().disabled]).toEqual([true, true]);
      fillSilently(field('Email'), EMAIL);
      await act(async () => {
        container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      });
      expect(page().fields).toEqual(FIRST_PAINT);
      await tapTheRow();
      expect(door.sent).toEqual([{}]);
      expect(sheet.authenticate).not.toHaveBeenCalled();

      // The options the door answered raise the sheet, and what the sheet answered goes to the door.
      door.answer(0, { options: OPTIONS });
      await settle();
      expect(sheet.authenticate.mock.calls).toEqual([[OPTIONS]]);
      expect(door.sent).toEqual([{}, { passkey: ASSERTION }]);
      expect(locationSpy.replace).not.toHaveBeenCalled();

      // The door's own empty answer lands the person where the form's own log-in lands, replacing the page.
      door.answer(1, {});
      await settle();
      expect(locationSpy.replace.mock.calls).toEqual([[RETURN_TO]]);
      expect(locationSpy.hrefSets).toEqual([]);

      // The other way round, on a page of its own: while the form's own submit is out the row takes no tap.
      await aFreshPage();
      const formsDoor = doorHoldingItsAnswers();
      await renderPage(loginPage.component, '/login');
      fillSilently(field('Email'), EMAIL);
      fillSilently(await passwordField(), PASSWORD);
      await submit();
      expect(row()!.disabled).toBe(true);
      await tapTheRow();
      expect(formsDoor.sent).toEqual([{ email: EMAIL, password: PASSWORD }]);
      formsDoor.answer(0, { error: 'the door’s refusal' });
      await settle();
      expect([row()!.disabled, logInButton().disabled]).toEqual([false, false]);

      // A sheet that came to nothing: nothing more is sent, nothing is said, and both are free again.
      await aFreshPage();
      const sent = mockDoor({ options: OPTIONS });
      sheet.authenticate.mockResolvedValue({ status: 'cancelled' });
      await renderPage(loginPage.component, '/login');
      await tapTheRow();
      expect(sent).toEqual([{}]);
      expect(page()).toMatchObject({ fields: FIRST_PAINT, seat: null, line: null });
      expect([row()!.disabled, logInButton().disabled]).toEqual([false, false]);
      expect(locationSpy.replace).not.toHaveBeenCalled();
    });

    it('an ending shows as one sentence in the place above the fields, with the form and the row still under it: a passkey that no account holds says the product’s own sentence where a product handed one, and what a try that did not finish says where none did; the door’s own sentence shows as it was sent; and a try that got no answer says what one that did not finish says', async () => {
      passkeysAreOn();
      sheet.authenticate.mockResolvedValue({ status: 'done', response: ASSERTION });
      /** A tap on the row, on a page of its own whose door answers each request in turn: what then stands on the page. */
      const tapEndsOn = async (...answers: object[]) => {
        await aFreshPage();
        mockDoor(...answers);
        await renderPage(loginPage.component, '/login');
        await tapTheRow();
        return page();
      };

      // A try that did not finish: one sentence above the fields and none in the form's own line, with
      // the form and the row under it, both free.
      const didNotFinish = await tapEndsOn({ options: OPTIONS }, { ending: 'did-not-finish' });
      expect(didNotFinish).toMatchObject({ fields: FIRST_PAINT, line: null });
      expect(didNotFinish.seat).toBeTruthy();
      const seat = container.querySelector('[role="status"]')!;
      const under = (element: Element) =>
        (seat.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
      expect([under(field('Email')), under(logInButton()), under(row()!)]).toEqual([true, true, true]);
      expect([row()!.disabled, logInButton().disabled]).toEqual([false, false]);
      expect(locationSpy.replace).not.toHaveBeenCalled();

      // A passkey that no account holds, where no product handed a sentence for it: what a try that did not finish says.
      expect((await tapEndsOn({ options: OPTIONS }, { ending: 'unknown-passkey' })).seat).toBe(didNotFinish.seat);

      // Where a product handed its own sentence for that ending: the product's, and the library's own for the other.
      const THE_PRODUCTS = 'The product’s own sentence for a passkey that no account holds.';
      product = { endingSentence: (ending: string) => (ending === 'unknown-passkey' ? THE_PRODUCTS : undefined) };
      expect((await tapEndsOn({ options: OPTIONS }, { ending: 'unknown-passkey' })).seat).toBe(THE_PRODUCTS);
      expect((await tapEndsOn({ options: OPTIONS }, { ending: 'did-not-finish' })).seat).toBe(didNotFinish.seat);

      // The door's own sentence shows as it was sent, at the finish and at the begin.
      expect((await tapEndsOn({ options: OPTIONS }, { error: 'the door’s own sentence' })).seat).toBe(
        'the door’s own sentence'
      );
      expect((await tapEndsOn({ error: 'the door’s sentence at the begin' })).seat).toBe(
        'the door’s sentence at the begin'
      );
      expect(sheet.authenticate).not.toHaveBeenCalled();

      // A try that got no answer says what one that did not finish says.
      await aFreshPage();
      (global as any).fetch = jest.fn(async () => {
        throw new TypeError('Failed to fetch');
      });
      await renderPage(loginPage.component, '/login');
      await tapTheRow();
      expect(page()).toMatchObject({ fields: FIRST_PAINT, seat: didNotFinish.seat, line: null });
    });

    it('where a device says its own unlock cannot be used here, the button that cannot work is gone and the page says so by one part in each of its three places: above the log-in form’s fields, where the row stands no more while the page stands; in the offer of a faster log-in; and in the step of an account that must use a passkey, whether the browser says so as the step opens or the device at a tap. One question mark stands beside the sentence, and what explains is on no screen until the mark is pressed: a press shows it, and a press elsewhere closes it', async () => {
      /** What the part draws, as a person finds it: its sentence, its question marks, whether each says its note is open, and the note where one stands. */
      const said = () => {
        const place = container.querySelector('[role="status"]');
        const marks = Array.from(place?.querySelectorAll('button') ?? []);
        return {
          sentence: place?.textContent || null,
          marks: marks.length,
          open: marks.map((mark) => mark.getAttribute('aria-expanded')),
          note: document.querySelector('[role="tooltip"]')?.textContent ?? null,
        };
      };
      const pressTheMark = () => tap('[role="status"] button');
      /** The note leaves by a short fade: waits, a little at a time, until nothing of it stands. */
      const theNoteIsGone = async () => {
        for (let waited = 0; waited < 1000 && document.querySelector('[role="tooltip"]'); waited += 20) {
          await act(async () => {
            await new Promise((resolve) => setTimeout(resolve, 20));
          });
        }
        return document.querySelector('[role="tooltip"]') === null;
      };

      // THE LOG-IN PAGE. The device says at the row's tap that no passkey can run here.
      passkeysAreOn();
      mockDoor({ options: OPTIONS });
      sheet.authenticate.mockResolvedValue({ status: 'unavailable' });
      await renderPage(loginPage.component, '/login');
      expect(row()).not.toBeNull();
      await tapTheRow();
      // The row stands no more, the form is free, and the place above the fields says one sentence with one
      // question mark beside it. It is this ending's own sentence: nothing explains yet.
      expect(container.querySelector('[data-signin-slot]')).toBeNull();
      expect(page()).toMatchObject({ fields: FIRST_PAINT, line: null });
      expect(logInButton().disabled).toBe(false);
      const closed = said();
      expect(closed).toEqual({ sentence: expect.any(String), marks: 1, open: ['false'], note: null });
      const shownBeforeAPress = document.body.textContent ?? '';

      // A press of the mark shows what explains, which stood nowhere on the page before the press.
      await pressTheMark();
      const opened = said();
      expect(opened).toEqual({ ...closed, open: ['true'], note: expect.any(String) });
      expect(opened.note).not.toBe(closed.sentence);
      expect(shownBeforeAPress).not.toContain(opened.note);
      // A press elsewhere closes it, and the sentence and its mark stand as they stood.
      await act(async () => {
        container.querySelector('h1')!.click();
      });
      expect(await theNoteIsGone()).toBe(true);
      expect(said()).toEqual(closed);

      // A mouse comes to rest on the mark and the note stands (the suite's document has no pointer event, so the
      // event is made by hand: its name, and the kind of pointer it says it is). A press of the mark leaves the note
      // standing, and the next press of the mark closes it, whatever else held it open: the mark says closed.
      await act(async () => {
        container
          .querySelector('[role="status"] button')!
          .dispatchEvent(Object.assign(new MouseEvent('pointerover', { bubbles: true }), { pointerType: 'mouse' }));
      });
      expect(said()).toEqual(opened);
      await pressTheMark();
      expect(said()).toEqual(opened);
      await pressTheMark();
      expect(await theNoteIsGone()).toBe(true);
      expect(said()).toEqual(closed);

      // While the page stands: a later try, by the form, takes that sentence away as it takes every sentence, and
      // brings no row back.
      await logInIsRefused('the door’s refusal');
      expect(page()).toMatchObject({ seat: null, line: 'the door’s refusal' });
      expect(container.querySelector('[data-signin-slot]')).toBeNull();

      // THE OFFER OF A FASTER LOG-IN. The device says at its sheet that it cannot make a passkey after all.
      await aFreshPage();
      theAccountIsDue();
      mockDoor({});
      sheet.register.mockResolvedValue({ status: 'unavailable' });
      await signInWithPassword();
      await tap('[data-signin-act="create-passkey"] button');
      expect(prompt()).toMatchObject({ stands: true, acts: ['continue'], line: null });
      expect(said()).toEqual(closed);
      await pressTheMark();
      expect(said()).toEqual(opened);

      // THE STEP OF AN ACCOUNT THAT MUST USE A PASSKEY, where the browser says so as the step opens.
      await aFreshPage();
      mockDoor({ secondStep: STEP });
      sheet.supported.mockResolvedValue(false);
      await signInWithPassword();
      expect(page()).toMatchObject({ fields: [], acts: 0, line: null });
      expect(said()).toEqual(closed);
      await pressTheMark();
      expect(said()).toEqual(opened);

      // The same step, where the device says so at a tap of its button: the button goes then.
      await aFreshPage();
      mockDoor({ secondStep: STEP });
      sheet.supported.mockResolvedValue(true);
      sheet.authenticate.mockResolvedValue({ status: 'unavailable' });
      await signInWithPassword();
      expect(page().acts).toBe(1);
      await tapTheStep();
      expect(page()).toMatchObject({ fields: [], acts: 0, line: null });
      expect(said()).toEqual(closed);
    });

    it('a new try empties everything the page was saying, with passkeys on or off: an arrival’s sentence and the line a passkey step ended on go at a refused Log in, which leaves the form’s own line standing alone; and with the row, a tap takes the arrival’s sentence away, the sentence its try ended on goes at the next try, and a tap takes away the form’s own line and the lines under its two fields', async () => {
      const Login = loginPage.component;
      /** Log in, opened by an arrival that carries a sentence for the person. */
      const arriveWith = async (message: string) => {
        await act(async () => {
          root.render(
            <MemoryRouter initialEntries={[{ pathname: '/login', state: { message } }]}>
              <Login urlParams={{}} />
            </MemoryRouter>
          );
        });
      };

      // PASSKEYS OFF, as the page says unless a case turns them on: no row stands, and the rule holds all the same.
      await arriveWith('an arrival’s sentence');
      expect(row()).toBeNull();
      expect(page()).toMatchObject({ seat: 'an arrival’s sentence', line: null });
      await logInIsRefused('the door’s refusal');
      expect(page()).toMatchObject({ seat: null, line: 'the door’s refusal' });

      // The line a passkey step ended on goes at a refused Log in too.
      await aFreshPage();
      mockDoor({ secondStep: STEP }, { error: 'the door’s line for the end', restart: true });
      sheet.authenticate.mockResolvedValue({ status: 'done', response: ASSERTION });
      await signInWithPassword();
      await tapTheStep();
      expect(page()).toMatchObject({ fields: FIRST_PAINT, seat: 'the door’s line for the end', line: null });
      await logInIsRefused('the door’s refusal');
      expect(page()).toMatchObject({ seat: null, line: 'the door’s refusal' });

      // PASSKEYS ON. A tap on the row takes the arrival's sentence away at once, and its try's own ending then stands alone.
      await aFreshPage();
      passkeysAreOn();
      const door = doorHoldingItsAnswers();
      await arriveWith('an arrival’s sentence');
      expect(page().seat).toBe('an arrival’s sentence');
      await tapTheRow();
      expect(page().seat).toBeNull();
      door.answer(0, { error: 'the door’s own sentence' });
      await settle();
      expect(page()).toMatchObject({ seat: 'the door’s own sentence', line: null });

      // That sentence goes at the next try, by the form's Log in: its refusal stands alone, under the fields.
      await logInIsRefused('the door’s refusal');
      expect(page()).toMatchObject({ seat: null, line: 'the door’s refusal' });

      // The form's own line and the lines under its two fields go at a tap on the row.
      fillSilently(field('Email'), '');
      fillSilently(field('Password'), '');
      await submit();
      expect(page().line).toBe('the door’s refusal');
      expect(fieldLines()).toBe(2);
      const rowsDoor = doorHoldingItsAnswers();
      await tapTheRow();
      expect(rowsDoor.sent).toEqual([{}]);
      expect(page()).toMatchObject({ seat: null, line: null });
      expect(fieldLines()).toBe(0);
    });

    describe('a row for each company a person can sign in with here, and the return from a company’s page', () => {
      const COMPANYS_PAGE = 'https://accounts.a-company.example/authorize?client_id=this-site&state=a-carried-value';
      const SHARED = 'dana@a-company.example';
      /** Log in, opened at an address that names where a sign-in should land and carries a query of its own. */
      const LOG_IN = `/login?from=a-mail#${ReturnTo.PARAM}=${encodeURIComponent(RETURN_TO)}`;
      /** That address as a company's return finds it: the door's mark stands in its query. */
      const BACK_FROM_A_COMPANY = `/login?from=a-mail&provider-return#${ReturnTo.PARAM}=${encodeURIComponent(RETURN_TO)}`;
      /** What the library says of a try that did not finish, as its one home says it where no product is registered. */
      const DID_NOT_FINISH = new SignInEndings().sentence(SignInEndings.DID_NOT_FINISH);

      const companysRow = (company: string) =>
        container.querySelector(`[data-signin-way="${company}"] button`) as HTMLButtonElement | null;
      const tapTheCompanysRow = (company: string) => tap(`[data-signin-way="${company}"] button`);
      /** The rows of the slot, by their names, in the order they stand. */
      const rows = () =>
        Array.from(container.querySelectorAll('[data-signin-way]')).map((way) => way.getAttribute('data-signin-way'));
      /** Whether each thing a person could press to begin a try takes no tap: every row, and Log in. */
      const waiting = () =>
        [...Array.from(container.querySelectorAll<HTMLButtonElement>('[data-signin-way] button')), logInButton()].map(
          (button) => button.disabled
        );
      /** The address as the browser holds it. */
      const theAddress = () => `${realLocation.pathname}${realLocation.search}${realLocation.hash}`;

      /** The page says both companies are on, a product hands a mark for each, and, where asked, passkeys are on too. */
      function companiesAreOn(also: { passkeys?: boolean; endingSentence?: unknown } = {}) {
        (globalThis as any).proteinjs = {
          [SIGN_IN_PAGE_FACTS_SCRIPT_KEY]: {
            signupOpen: true,
            signInProviders: ['google', 'microsoft'],
            ...(also.passkeys ? { passkeysForEveryone: true } : {}),
          },
        };
        sheet.canStartHere.mockReturnValue(true);
        product = { signInProviderMark: () => () => <svg data-a-mark='' />, endingSentence: also.endingSentence };
      }

      /** What one request at a door was: where it went, what it carried, and what the browser's address was as it left. */
      type Request = { path: string; body: any; saysWhatWasKeptWasShown: boolean; from: string };
      /** What a door answers one request: a body on a 200 or on another status, a page that is no JSON, or nothing at all. */
      type Answer = { body: object; status?: number } | { status: number } | 'no answer';

      /** A door that answers each request in turn (the last answer again after that) and keeps every request. */
      function door(...answers: Answer[]) {
        const requests: Request[] = [];
        (global as any).fetch = jest.fn(
          async (path: string, init: { body: string; headers: Record<string, string> }) => {
            requests.push({
              path,
              body: JSON.parse(init.body),
              saysWhatWasKeptWasShown: KEPT_FOR_LOG_IN_SHOWN_HEADER in init.headers,
              from: theAddress(),
            });
            const answer = answers[Math.min(requests.length, answers.length) - 1];
            if (answer === 'no answer') {
              throw new TypeError('Failed to fetch');
            }
            return {
              status: answer.status ?? 200,
              statusText: '',
              json: async () => {
                if (!('body' in answer)) {
                  throw new SyntaxError('Unexpected token < in JSON');
                }
                return answer.body;
              },
            };
          }
        );
        return requests;
      }

      /** A page of its own that a company sent the browser back to, whose door answers each request in turn. */
      async function backFromACompany(...answers: Answer[]) {
        await aFreshPage();
        locationSpy.assign.mockClear();
        const requests = door(...answers);
        await renderPage(loginPage.component, BACK_FROM_A_COMPANY);
        await settle();
        return requests;
      }

      /** A log-in by the form, with whatever the door answers it next. */
      async function logIn() {
        fillSilently(field('Email'), EMAIL);
        fillSilently(await passwordField(), PASSWORD);
        await submit();
        await settle();
      }

      beforeEach(() => {
        // The stand-in for the browser's address answers its path, its query and its fragment as the
        // browser holds them, so a page reads the address a case opened it at and what it made of it.
        for (const part of ['pathname', 'search', 'hash'] as const) {
          Object.defineProperty(locationSpy, part, { configurable: true, get: () => realLocation[part] });
        }
      });

      it('a tap on a company’s row asks the door with the company’s key and the address of the page, and nothing else; every row and Log in wait meanwhile, and the browser goes to the address the door answered, with this page left in history; on the door’s own empty answer the landing is loaded anew; a start that ends on the page says its one sentence above the fields, and every row is free again', async () => {
        companiesAreOn({ passkeys: true });
        const held = doorHoldingItsAnswers();
        await renderPage(loginPage.component, LOG_IN);
        await settle();

        // Each company's row stands under the passkey's, in the library's order, and the load asked the door nothing.
        expect(rows()).toEqual(['passkey', 'google', 'microsoft']);
        expect(held.sent).toEqual([]);

        await tapTheCompanysRow('microsoft');
        // The door of a sign-in with a company is handed the company's key and the page's address as the browser holds it.
        expect((global as any).fetch.mock.calls.map(([path]: [string]) => path)).toEqual([routes.providerSignIn.path]);
        expect(held.sent).toEqual([{ provider: 'microsoft', landing: LOG_IN }]);
        // While the start is out every row and Log in take no tap, and neither another row nor the form begins anything.
        expect(waiting()).toEqual([true, true, true, true]);
        await tapTheCompanysRow('google');
        await tapTheRow();
        fillSilently(field('Email'), EMAIL);
        await act(async () => {
          container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
        });
        expect(held.sent).toHaveLength(1);
        expect(page().fields).toEqual(FIRST_PAINT);

        // The browser goes to the address the door answered, as it was answered. This page is not replaced,
        // and its rows wait until the browser has left it.
        held.answer(0, { address: COMPANYS_PAGE });
        await settle();
        expect([...locationSpy.assign.mock.calls.map(([address]) => address), ...locationSpy.hrefSets]).toEqual([
          COMPANYS_PAGE,
        ]);
        expect(locationSpy.replace).not.toHaveBeenCalled();
        expect(waiting()).toEqual([true, true, true, true]);

        // The door's own empty answer, which a browser that is signed in already gets: the landing is loaded anew.
        await aFreshPage();
        locationSpy.assign.mockClear();
        door({ body: {} });
        await renderPage(loginPage.component, LOG_IN);
        await tapTheCompanysRow('google');
        expect(locationSpy.replace.mock.calls).toEqual([[RETURN_TO]]);
        expect([...locationSpy.assign.mock.calls, ...locationSpy.hrefSets]).toEqual([]);

        // A start that ends on the page: the door's own sentence as it was sent, the limit in front of the door in the
        // throttle's words, and for a request that got no answer what a try that did not finish says. Every row is free.
        const startEndsOn = async (answer: Answer) => {
          await aFreshPage();
          door(answer);
          await renderPage(loginPage.component, LOG_IN);
          await tapTheCompanysRow('google');
          expect(waiting()).toEqual([false, false, false, false]);
          expect([...locationSpy.assign.mock.calls, ...locationSpy.hrefSets]).toEqual([]);
          expect(locationSpy.replace).not.toHaveBeenCalled();
          return page();
        };
        expect(await startEndsOn({ body: { error: 'the door’s own sentence' } })).toMatchObject({
          fields: FIRST_PAINT,
          seat: 'the door’s own sentence',
          line: null,
        });
        expect((await startEndsOn({ status: 429 })).seat).toBe(AuthApi.TOO_MANY_ATTEMPTS);
        expect((await startEndsOn('no answer')).seat).toBe(DID_NOT_FINISH);
        expect((await startEndsOn({ body: { address: 7 } })).seat).toBe(DID_NOT_FINISH);
      });

      it('a page a company sent the browser back to takes the mark off its address before it asks the door, asks it once with nothing in the body, and draws no heading and none of its form until the door has answered; an open session lands where the page’s address names, replacing the page, with no heading drawn at any moment; where the sign-in ends on the page, the title, the sentence and the form arrive together; a reload shows the plain page and asks the door nothing, and so does a page mounted anew once the mark is off; and a signed-in person is sent on with nothing asked', async () => {
        companiesAreOn({ passkeys: true });
        const requests: Request[] = [];
        const held: Array<(answer: object) => void> = [];
        (global as any).fetch = jest.fn(
          async (path: string, init: { body: string; headers: Record<string, string> }) => {
            requests.push({
              path,
              body: JSON.parse(init.body),
              saysWhatWasKeptWasShown: KEPT_FOR_LOG_IN_SHOWN_HEADER in init.headers,
              from: theAddress(),
            });
            const answer = await new Promise<object>((resolve) => held.push(resolve));
            return { status: 200, statusText: 'OK', json: async () => answer };
          }
        );
        // Whatever of a heading, a form, a row or a message place is painted, however briefly, is seen.
        const painted: string[] = [];
        const see = (records: MutationRecord[]) =>
          records.forEach((record) =>
            record.addedNodes.forEach((node) => {
              const SEEN = 'h1, h2, form, input, button, [data-signin-slot], [role="status"]';
              if (node instanceof Element && (node.matches(SEEN) || node.querySelector(SEEN))) {
                painted.push(node.tagName);
              }
            })
          );
        const watcher = new MutationObserver(see);
        watcher.observe(container, { childList: true, subtree: true });

        await renderPage(loginPage.component, BACK_FROM_A_COMPANY);
        await settle();

        // The mark is off the address, and nothing else of the address changed. The door was asked once, at its own
        // path, with nothing in the body, and the mark was off before it was asked.
        expect(theAddress()).toBe(LOG_IN);
        expect(requests).toEqual([
          { path: routes.providerSignIn.path, body: {}, saysWhatWasKeptWasShown: false, from: LOG_IN },
        ]);
        // Until the door answers: no heading, no form, no field, no row and no word.
        see(watcher.takeRecords());
        expect(painted).toEqual([]);
        expect(
          container.querySelectorAll('h1, h2, form, input, button, a, [data-signin-slot], [role="status"]')
        ).toHaveLength(0);
        expect(container.textContent).toBe('');

        // The session is open: the landing the page's address names is loaded anew, replacing the page, and
        // the page still shows no heading and none of its form.
        held[0]({});
        await settle();
        expect(locationSpy.replace.mock.calls).toEqual([[RETURN_TO]]);
        expect([...locationSpy.assign.mock.calls, ...locationSpy.hrefSets]).toEqual([]);
        see(watcher.takeRecords());
        watcher.disconnect();
        expect(painted).toEqual([]);
        expect(requests).toHaveLength(1);

        // WHERE THE SIGN-IN ENDS ON THE PAGE, the page arrives whole: at no moment does its title stand with no
        // field under it, and once the door has answered the title, the sentence and the form stand together.
        await aFreshPage();
        held.length = 0;
        const titleStoodAlone: boolean[] = [];
        const wholeOrNothing = new MutationObserver(() =>
          titleStoodAlone.push(container.querySelector('h1') !== null && container.querySelector('input') === null)
        );
        wholeOrNothing.observe(container, { childList: true, subtree: true });
        await renderPage(loginPage.component, BACK_FROM_A_COMPANY);
        await settle();
        expect(container.querySelectorAll('h1, input')).toHaveLength(0);
        held[0]({ ending: 'did-not-finish' });
        await settle();
        wholeOrNothing.disconnect();
        expect(titleStoodAlone).not.toContain(true);
        expect(container.querySelector('h1')).not.toBeNull();
        expect(page()).toMatchObject({ fields: FIRST_PAINT, seat: DID_NOT_FINISH, line: null });
        expect(rows()).toEqual(['passkey', 'google', 'microsoft']);

        // A reload, which opens the address as the browser now holds it: the plain page, and the door is asked nothing.
        const reloaded = theAddress();
        await aFreshPage();
        const asked = door({ body: {} });
        await renderPage(loginPage.component, reloaded);
        await settle();
        expect(page()).toMatchObject({ fields: FIRST_PAINT, seat: null, line: null });
        expect(rows()).toEqual(['passkey', 'google', 'microsoft']);
        expect(asked).toEqual([]);

        // A page that is mounted anew while its router still holds the address it was opened at, mark and all,
        // once the mark is off the address the browser holds: the door is asked nothing, and the form stands.
        await aFreshPage();
        const askedAnew = door({ body: {} });
        const Login = loginPage.component;
        await act(async () => {
          root.render(
            <MemoryRouter initialEntries={[BACK_FROM_A_COMPANY]}>
              <Login urlParams={{}} />
            </MemoryRouter>
          );
        });
        await settle();
        expect(theAddress()).toBe(LOG_IN);
        expect(askedAnew).toEqual([]);
        expect(page()).toMatchObject({ fields: FIRST_PAINT, seat: null, line: null });

        // A signed-in person who is sent back here is sent on as on any day: nothing is asked and no form is painted.
        await aFreshPage();
        jest.spyOn(UserAuth, 'isLoggedIn').mockReturnValue(true);
        const askedSignedIn = door({ body: {} });
        await renderPage(loginPage.component, BACK_FROM_A_COMPANY);
        await settle();
        expect(askedSignedIn).toEqual([]);
        expect(container.querySelector('form')).toBeNull();
      });

      it('what a return ended on: where a log-in can follow, the step for one log-in stands in the form’s place, under the page’s own title, with the line under it that names the company, and the email address the company shared where the door carried one, both fields and no row; the step stays through a log-in that is refused, and each log-in made at it says so to its door; Log in another way brings the first screen back with nothing above its rows and its title holding the focus, and a log-in made then says nothing of it; at any other ending that ending’s own sentence stands above the first screen’s rows, in the product’s words where it handed them, and goes at the next try; and nothing where the person declined. And a return whose mark says the sign-in had lapsed asks the door nothing: the library’s one sentence for it stands there, and the mark is off the address', async () => {
        const THE_PRODUCTS = (ending: string, company?: string) =>
          ending === 'no-email'
            ? `The product’s own sentence for a company that shared no address: ${company}.`
            : undefined;
        companiesAreOn({ passkeys: true, endingSentence: THE_PRODUCTS });
        sheet.authenticate.mockResolvedValue({ status: 'done', response: ASSERTION });
        const REFUSAL: Answer = { status: 401, body: { error: 'the door’s refusal' } };
        /** The requests that logged a person in or tried to, each by its path and whether it said what was kept was shown. */
        const logIns = (requests: Request[]) =>
          requests
            .filter((request) => request.path !== routes.providerSignIn.path)
            .map((request) => [request.path, Object.keys(request.body).join(), request.saysWhatWasKeptWasShown]);

        // AN ENDING THAT CARRIES THE ADDRESS THE COMPANY SHARED: the step for one log-in, in the form's place. The
        // page's own title, the line under it with its status role, which names the company and that address,
        // both fields under the line, and no row. Its title holds the keyboard's focus as it arrives.
        let requests = await backFromACompany(
          { body: { ending: 'no-account', provider: 'google', sharedEmail: SHARED } },
          REFUSAL,
          REFUSAL,
          REFUSAL
        );
        const line = page().seat!;
        expect(line).toContain(SIGN_IN_PROVIDER_NAMES.google);
        expect(line).toContain(SHARED);
        expect(container.querySelector('h1')?.textContent).toBe(LOGIN_WORDS.title);
        expect(page()).toMatchObject({ fields: ['email', 'password'], line: null });
        expect(rows()).toEqual([]);
        const seat = container.querySelector('[role="status"]')!;
        const under = (element: Element) =>
          (seat.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
        expect([container.querySelector('h1')!, field('Email'), field('Password'), logInButton()].map(under)).toEqual([
          false,
          true,
          true,
          true,
        ]);
        expect(document.activeElement).toBe(container.querySelector('h1'));

        // The step stays through a log-in that is refused, with the refusal in the form's own line and what was
        // typed in both fields, and each log-in made at it says so to the door.
        await logIn();
        expect(page()).toMatchObject({ fields: ['email', 'password'], seat: line, line: 'the door’s refusal' });
        expect([field('Email').value, field('Password').value, rows()]).toEqual([EMAIL, PASSWORD, []]);
        await logIn();
        expect(page()).toMatchObject({ seat: line, line: 'the door’s refusal' });
        expect(logIns(requests)).toEqual([
          [routes.login.path, 'email,password', true],
          [routes.login.path, 'email,password', true],
        ]);

        // LOG IN ANOTHER WAY brings the first screen back as it first paints, with every row and nothing above
        // them, and its title holds the keyboard's focus. The line does not come back: a log-in made after it
        // has gone says nothing of it to the door.
        await tap('[data-signin-link="log-in-another-way"]');
        expect(page()).toMatchObject({ fields: FIRST_PAINT, seat: null, line: null });
        expect(rows()).toEqual(['passkey', 'google', 'microsoft']);
        expect(waiting()).toEqual([false, false, false, false]);
        expect(document.activeElement).toBe(container.querySelector('h1'));
        await logIn();
        expect(page()).toMatchObject({ seat: null, line: 'the door’s refusal' });
        expect(logIns(requests).slice(2)).toEqual([[routes.login.path, 'email,password', false]]);

        // THE ENDING WHOSE ADDRESS THE COMPANY DOES NOT PROVE carries none: the step's line names the company
        // alone, and a log-in at it says so to the door all the same.
        requests = await backFromACompany({ body: { ending: 'email-not-proven', provider: 'google' } }, REFUSAL);
        expect(page().seat).toContain(SIGN_IN_PROVIDER_NAMES.google);
        expect(page().seat).not.toContain('@');
        expect(page().seat).not.toBe(DID_NOT_FINISH);
        expect([page().fields, rows()]).toEqual([['email', 'password'], []]);
        await logIn();
        expect(logIns(requests)).toEqual([[routes.login.path, 'email,password', true]]);

        // ANY OTHER ENDING says its own sentence above the first screen's rows, and a log-in after it says nothing
        // to the door of what was kept. Where the company shared no address: the product's sentence, which was
        // handed the company's key.
        requests = await backFromACompany({ body: { ending: 'no-email', provider: 'microsoft' } }, REFUSAL);
        expect(page()).toMatchObject({ fields: FIRST_PAINT, seat: THE_PRODUCTS('no-email', 'microsoft') });
        expect(rows()).toEqual(['passkey', 'google', 'microsoft']);
        // That sentence goes at the next try, by the form's own button, and its refusal stands alone.
        await logIn();
        expect(page()).toMatchObject({ seat: null, line: 'the door’s refusal' });
        expect(logIns(requests)).toEqual([[routes.login.path, 'email,password', false]]);

        // An account that must use a passkey: the library's own sentence, which names the company.
        requests = await backFromACompany({ body: { ending: 'password-first', provider: 'google' } }, REFUSAL);
        const mustUseAPasskey = page().seat!;
        expect(mustUseAPasskey).toContain(SIGN_IN_PROVIDER_NAMES.google);
        expect([DID_NOT_FINISH, line]).not.toContain(mustUseAPasskey);
        await logIn();
        expect(logIns(requests)).toEqual([[routes.login.path, 'email,password', false]]);

        // A return the door finds no sign-in for names no company, and says what a try that did not finish says;
        // so does an ending nobody has a sentence for. The door's own sentence shows as it was sent.
        await backFromACompany({ body: { ending: 'did-not-finish' } });
        expect(page()).toMatchObject({ fields: FIRST_PAINT, seat: DID_NOT_FINISH });
        await backFromACompany({ body: { ending: 'no-account', provider: 'google' } });
        expect(page().seat).toBe(DID_NOT_FINISH);
        await backFromACompany({ body: { error: 'the door’s own sentence' } });
        expect(page().seat).toBe('the door’s own sentence');

        // The person declined on the company's own page: the form with every row, and nothing said.
        await backFromACompany({ body: { ending: 'cancelled', provider: 'google' } });
        expect(page()).toMatchObject({ fields: FIRST_PAINT, seat: null, line: null });
        expect(rows()).toEqual(['passkey', 'google', 'microsoft']);
        expect(waiting()).toEqual([false, false, false, false]);

        // A RETURN WHOSE MARK SAYS THE SIGN-IN HAD LAPSED: the page, loaded at its own address with that mark,
        // asks the door nothing. The place above the fields says the library's one sentence for it, which is
        // not what a try that did not finish says, with the form and every row under it. The product that
        // words endings here was asked for none, and the address the browser holds has lost the mark and
        // kept its query and its fragment.
        const tookTooLong = new SignInEndings().lapsed();
        expect(tookTooLong).not.toBe(DID_NOT_FINISH);
        await aFreshPage();
        const wordsEndings = jest.fn(THE_PRODUCTS);
        companiesAreOn({ passkeys: true, endingSentence: wordsEndings });
        const askedAfterItLapsed = door({ body: {} });
        await renderPage(
          loginPage.component,
          `/login?from=a-mail&provider-return=lapsed#${ReturnTo.PARAM}=${encodeURIComponent(RETURN_TO)}`
        );
        await settle();
        expect(askedAfterItLapsed).toEqual([]);
        expect(page()).toMatchObject({ fields: FIRST_PAINT, seat: tookTooLong, line: null });
        const itsPlace = container.querySelector('[role="status"]')!;
        expect(
          [field('Email'), logInButton(), companysRow('google')!, companysRow('microsoft')!, row()!].map(
            (element) => (itsPlace.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
          )
        ).toEqual([true, true, true, true, true]);
        expect(waiting()).toEqual([false, false, false, false]);
        expect(wordsEndings).not.toHaveBeenCalled();
        expect(theAddress()).toBe(LOG_IN);
      });

      it('a finish the door does not answer shows the form with every row and what a try that did not finish says; so does an answer that is no JSON; and the limit in front of the door shows the throttle’s words', async () => {
        companiesAreOn();
        for (const [answer, says] of [
          ['no answer', DID_NOT_FINISH],
          [{ status: 502 }, DID_NOT_FINISH],
          [{ status: 429 }, AuthApi.TOO_MANY_ATTEMPTS],
        ] as [Answer, string][]) {
          const requests = await backFromACompany(answer);
          expect([answer, page()]).toEqual([
            answer,
            expect.objectContaining({ fields: FIRST_PAINT, seat: says, line: null }),
          ]);
          expect(rows()).toEqual(['google', 'microsoft']);
          expect(waiting()).toEqual([false, false, false]);
          // The door was asked once, and the mark is off the address all the same.
          expect(requests).toHaveLength(1);
          expect(theAddress()).toBe(LOG_IN);
          expect(locationSpy.replace).not.toHaveBeenCalled();
        }
      });

      it('a page the browser brings back from the company’s page as it stood has every row free again', async () => {
        companiesAreOn({ passkeys: true });
        const held = doorHoldingItsAnswers();
        await renderPage(loginPage.component, LOG_IN);
        expect(rows()).toEqual(['passkey', 'google', 'microsoft']);
        await tapTheCompanysRow('google');
        const shown = (persisted: boolean) =>
          act(async () => {
            window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted }));
          });

        // A page that is shown as it loads, with a try out, keeps its rows waiting.
        await shown(false);
        expect(waiting()).toEqual([true, true, true, true]);

        // The browser left for the company's page with the row at work, and brought the page back as it stood.
        held.answer(0, { address: COMPANYS_PAGE });
        await settle();
        expect(waiting()).toEqual([true, true, true, true]);
        await shown(true);
        expect(waiting()).toEqual([false, false, false, false]);
        expect(page()).toMatchObject({ fields: FIRST_PAINT, seat: null, line: null });

        // And a new tap begins a new try.
        await tapTheCompanysRow('microsoft');
        expect(held.sent).toEqual([
          { provider: 'google', landing: LOG_IN },
          { provider: 'microsoft', landing: LOG_IN },
        ]);
      });

      it('a company’s row that a product’s own page draws for a signed-in person, with an act to confirm: it stands only where the product handed the company’s mark; its tap asks the door with the company’s key, the address of the page and the act, the row waits meanwhile, and the browser goes to the address the door answered; a page the browser brings back as it stood has the row free again; a start that ends on the page hands the page that drew the row its one sentence, and the row is free; and what the browser came back with is read by the same class, with the mark off the address before the door is asked: the confirmation the door answered, and a return as another account of the company as a sentence of its own that names the company; and a return whose mark says the sign-in had lapsed is read with the door asked nothing, only where every mark on the address carries exactly that value', async () => {
        const THE_STEP = '/account?section=delete';
        const BACK_AT_THE_STEP = '/account?section=delete&provider-return';
        const came: unknown[] = [];
        const TheStep = () => (
          <div>
            <SignInProviderRow provider='apple' act='delete' onCame={(start) => came.push(start)} />
            <SignInProviderRow provider='google' act='delete' onCame={(start) => came.push(start)} />
          </div>
        );
        product = {
          signInProviderMark: (company: string) => (company === 'apple' ? () => <svg data-a-mark='' /> : undefined),
        };
        const held = doorHoldingItsAnswers();
        await renderPage(TheStep, THE_STEP);

        // Only the company whose mark the product handed has a row, and the load asked the door nothing.
        expect(rows()).toEqual(['apple']);
        expect(held.sent).toEqual([]);

        // The tap: the company's key, the page's address as the browser holds it, and the act.
        await tapTheCompanysRow('apple');
        expect(held.sent).toEqual([{ provider: 'apple', landing: THE_STEP, act: 'delete' }]);
        expect(companysRow('apple')!.disabled).toBe(true);
        held.answer(0, { address: COMPANYS_PAGE });
        await settle();
        expect([...locationSpy.assign.mock.calls.map(([address]) => address), ...locationSpy.hrefSets]).toEqual([
          COMPANYS_PAGE,
        ]);
        expect(companysRow('apple')!.disabled).toBe(true);
        expect(came).toEqual([]);
        // The browser brings the page back from the company's page as it stood: the row is free again.
        await act(async () => {
          window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }));
        });
        expect(companysRow('apple')!.disabled).toBe(false);

        // A start that ends on the page: the page that drew the row is handed its one sentence.
        await aFreshPage();
        door({ body: { ending: 'did-not-finish' } });
        await renderPage(TheStep, THE_STEP);
        await tapTheCompanysRow('apple');
        expect(came).toEqual([{ status: 'ended', sentence: DID_NOT_FINISH }]);
        expect(companysRow('apple')!.disabled).toBe(false);

        // What the browser came back with, read once the mark is off the address the browser holds.
        const cameBackWith = async (answer: Answer) => {
          window.history.replaceState({}, '', BACK_AT_THE_STEP);
          const requests = door(answer);
          const read = await new ProviderSignInAttempt().finish();
          expect(requests.map((request) => [request.path, request.body, request.from])).toEqual([
            [routes.providerSignIn.path, {}, THE_STEP],
          ]);
          return read;
        };
        expect(await cameBackWith({ body: { confirmation: 'the-value-the-door-handed', provider: 'apple' } })).toEqual({
          status: 'confirmed',
          provider: 'apple',
          confirmation: 'the-value-the-door-handed',
        });
        const asAnotherAccount = await cameBackWith({ body: { ending: 'other-account', provider: 'apple' } });
        expect(asAnotherAccount).toEqual({ status: 'ended', sentence: expect.any(String) });
        const itsSentence = (asAnotherAccount as { sentence: string }).sentence;
        expect(itsSentence).toContain(SIGN_IN_PROVIDER_NAMES.apple);
        expect(itsSentence).not.toBe(DID_NOT_FINISH);

        // A RETURN WHOSE MARK SAYS THE SIGN-IN HAD LAPSED is read by the same class, with the door asked
        // nothing: the library's one sentence for it, and the mark off the address, whose query and fragment
        // stay as they were. A second read finds no mark and says nothing.
        const STEP_AND_FRAGMENT = '/account?section=delete#the-step';
        const tookTooLong = new SignInEndings().lapsed();
        const afterItLapsed = door({ body: { ending: 'did-not-finish' } });
        window.history.replaceState({}, '', '/account?section=delete&provider-return=lapsed#the-step');
        expect(await new ProviderSignInAttempt().finish()).toEqual({ status: 'ended', sentence: tookTooLong });
        expect(theAddress()).toBe(STEP_AND_FRAGMENT);
        expect(await new ProviderSignInAttempt().finish()).toEqual({ status: 'ended' });
        expect(afterItLapsed).toEqual([]);

        // The mark says so by that one value alone, and only where every mark on the address says so. With
        // an empty value or any other it is the plain mark; and so it is where a plain mark stands beside
        // the value, before it or after it. For each the door is asked once, with every mark off the address.
        const plainMarks = [
          'provider-return=',
          'provider-return=another-value',
          'provider-return=lapsed-and-more',
          'provider-return=lapsed&provider-return',
          'provider-return&provider-return=lapsed',
        ];
        for (const marks of plainMarks) {
          const asked = door({ body: { ending: 'did-not-finish' } });
          window.history.replaceState({}, '', `/account?section=delete&${marks}#the-step`);
          expect([marks, await new ProviderSignInAttempt().finish()]).toEqual([
            marks,
            { status: 'ended', sentence: DID_NOT_FINISH },
          ]);
          expect(asked.map((request) => [request.path, request.body, request.from])).toEqual([
            [routes.providerSignIn.path, {}, STEP_AND_FRAGMENT],
          ]);
        }
      });

      it('a company’s row that its page hands the address its sign-in returns to begins its try with that address, and writes nothing into the address the browser holds; a row handed none begins with the address of the page', async () => {
        const THE_STEP = '/account?section=profile';
        /** The address the page names for its row's try: this page's path and query, with a fragment of the page's own. */
        const NAMED = '/account?section=profile#what-the-page-reads-when-it-comes-back';
        const TheStep = () => (
          <div>
            <SignInProviderRow provider='apple' act='add' landing={NAMED} onCame={() => undefined} />
            <SignInProviderRow provider='google' act='add' onCame={() => undefined} />
          </div>
        );
        product = { signInProviderMark: () => () => <svg data-a-mark='' /> };
        const held = doorHoldingItsAnswers();
        await renderPage(TheStep, THE_STEP);
        expect(rows()).toEqual(['apple', 'google']);

        // The row its page handed an address: the door is handed that address as the landing, as it was named.
        await tapTheCompanysRow('apple');
        // The row handed none: the address of the page, as the browser holds it.
        await tapTheCompanysRow('google');
        expect(held.sent).toEqual([
          { provider: 'apple', landing: NAMED, act: 'add' },
          { provider: 'google', landing: THE_STEP, act: 'add' },
        ]);
        // Nothing was written into the address the browser holds, before the door answered or after.
        expect(theAddress()).toBe(THE_STEP);
        held.answer(0, { address: COMPANYS_PAGE });
        await settle();
        expect(theAddress()).toBe(THE_STEP);
        expect([...locationSpy.assign.mock.calls.map(([address]) => address), ...locationSpy.hrefSets]).toEqual([
          COMPANYS_PAGE,
        ]);
      });

      it('where the door ends a return on the name that says an account may be made, the log-in page asks first: under a title of its own a line that names the company, Create account and Log in another way, with none of the form, and the door is asked nothing more; Create account asks the door once, with the one member that says so and nothing else, and waits with no other act standing until the door’s own empty answer loads the landing anew, replacing the page; Log in another way brings the step for one log-in in the question’s place, with the line of what was kept and no row, and a log-in made at it says so to its door', async () => {
        companiesAreOn({ passkeys: true });
        const MAY_BE_MADE = { ending: 'can-create-account', provider: 'google', sharedEmail: SHARED };
        const CREATE = '[data-signin-act="create-account"] button';
        const createAccount = () => container.querySelector(CREATE) as HTMLButtonElement | null;
        /** Each request by where it went, what it carried and whether it said that what was kept was shown. */
        const asked = (requests: Request[]) =>
          requests.map((request) => [request.path, request.body, request.saysWhatWasKeptWasShown]);

        // A door that answers the finish at once, and holds every later answer until the case lets it go.
        const requests: Request[] = [];
        const held: Array<(answer: object) => void> = [];
        (global as any).fetch = jest.fn(
          async (path: string, init: { body: string; headers: Record<string, string> }) => {
            requests.push({
              path,
              body: JSON.parse(init.body),
              saysWhatWasKeptWasShown: KEPT_FOR_LOG_IN_SHOWN_HEADER in init.headers,
              from: theAddress(),
            });
            const answer =
              requests.length === 1 ? MAY_BE_MADE : await new Promise<object>((resolve) => held.push(resolve));
            return { status: 200, statusText: 'OK', json: async () => answer };
          }
        );
        await renderPage(loginPage.component, BACK_FROM_A_COMPANY);
        await settle();

        // THE QUESTION, in the form's place: a title, a line under it that names the company, its two
        // acts by their names, and nothing of the form. Nothing is made, and the door is asked nothing
        // more, before a tap.
        const questionsTitle = container.querySelector('h1')?.textContent;
        expect(page().address).toContain(SIGN_IN_PROVIDER_NAMES.google);
        expect([prompt().acts, prompt().quiet]).toEqual([['create-account'], ['log-in-another-way']]);
        expect(container.querySelectorAll('form, input, [data-signin-slot], [role="status"]')).toHaveLength(0);
        expect(createAccount()!.disabled).toBe(false);
        expect(asked(requests)).toEqual([[routes.providerSignIn.path, {}, false]]);

        // CREATE ACCOUNT asks the door once: its button waits, a second tap begins nothing, and no other
        // act stands meanwhile.
        await tap(CREATE);
        await tap(CREATE);
        expect(asked(requests).slice(1)).toEqual([[routes.providerSignIn.path, { create: true }, false]]);
        expect(createAccount()!.disabled).toBe(true);
        expect(prompt().quiet).toEqual([]);
        expect(locationSpy.replace).not.toHaveBeenCalled();

        // The door's own empty answer: the landing the page's address names is loaded anew, replacing the page.
        held[0]({});
        await settle();
        expect(locationSpy.replace.mock.calls).toEqual([[RETURN_TO]]);
        expect([...locationSpy.assign.mock.calls, ...locationSpy.hrefSets]).toEqual([]);
        expect(requests).toHaveLength(2);

        // LOG IN ANOTHER WAY, on a page of its own: the step for one log-in takes the question's place, under
        // the page's own title, with the line of what was kept, which names the company and the company
        // account, both fields and no row. Nothing was asked of the door for it, and a log-in made at it says so.
        const another = await backFromACompany(
          { body: MAY_BE_MADE },
          { status: 401, body: { error: 'the door’s refusal' } }
        );
        await tap('[data-signin-link="log-in-another-way"]');
        expect(page()).toMatchObject({ fields: ['email', 'password'], line: null });
        expect([
          container.querySelector('h1')?.textContent === questionsTitle,
          container.querySelector('h1')?.textContent,
        ]).toEqual([false, LOGIN_WORDS.title]);
        expect(page().seat).toContain(SIGN_IN_PROVIDER_NAMES.google);
        expect(page().seat).toContain(SHARED);
        expect(rows()).toEqual([]);
        expect(waiting()).toEqual([false]);
        await logIn();
        expect(asked(another)).toEqual([
          [routes.providerSignIn.path, {}, false],
          [routes.login.path, { email: EMAIL, password: PASSWORD }, true],
        ]);
      });

      it('a page a company sent the browser back to, where the try began on the sign-up page: it asks the door once and draws no heading and none of its form until the door has answered; an open session loads Home anew, replacing the page; an ending that asks for no log-in says its sentence above the fields, with the form and every row under it; and what asks for a log-in is said on the log-in page, which takes the page’s place: the step for one log-in, under the line of what was kept, standing at its first paint with that line out of the history entry’s state, at which a log-in says so to its door, and the sentence of an account that logs in the way it usually does, at which a log-in says nothing of it; and a return whose mark says the sign-in had lapsed says the library’s one sentence for it above the form that makes an account, with the door asked nothing; and where the page’s address names where the person was going, an open session loads that place, by the return and by a row, and the log-in page that takes the page’s place carries it', async () => {
        companiesAreOn();
        const BACK_AT_SIGN_UP = '/signup?provider-return';
        /** Where the person was going, as the sign-up page's address names it. */
        const GOING_SOMEWHERE = `#${ReturnTo.PARAM}=${encodeURIComponent(RETURN_TO)}`;
        /** Whether the form that makes an account stands: its password is a new one. */
        const signUpsForm = () => container.querySelector('input[autocomplete="new-password"]') !== null;
        /** How the router came to the log-in page, once it has, and the fragment of the address it came to. */
        let cameToLogIn: string | undefined;
        let carriedToLogIn: string | undefined;
        /** The line of what was kept for one log-in, as the log-in page's history entry carries it in its state. */
        let keptInTheEntry: unknown = 'not read';
        const LogInArrival = () => {
          const arrival = useLocation();
          cameToLogIn = useNavigationType();
          carriedToLogIn = arrival.hash;
          keptInTheEntry = (arrival.state as { keptForLogIn?: unknown } | null)?.keptForLogIn;
          return null;
        };
        /**
         * Sign up as a company's return finds it, on a page of its own, in a router that holds Log in too:
         * at the address the door's plain mark stands in, unless the case hands another.
         */
        async function backAtSignUp(address: string = BACK_AT_SIGN_UP) {
          await aFreshPage();
          cameToLogIn = undefined;
          carriedToLogIn = undefined;
          keptInTheEntry = 'not read';
          window.history.replaceState({}, '', address);
          const Signup = signupPage.component;
          const Login = loginPage.component;
          await act(async () => {
            root.render(
              <MemoryRouter initialEntries={[address]}>
                <Routes>
                  <Route path={`/${uiRoutes.auth.signup}`} element={<Signup urlParams={{}} />} />
                  <Route
                    path={`/${uiRoutes.auth.login}`}
                    element={
                      <>
                        <LogInArrival />
                        <Login urlParams={{}} />
                      </>
                    }
                  />
                </Routes>
              </MemoryRouter>
            );
          });
          await settle();
        }
        /** The requests that logged a person in or tried to, each by its path and whether it said what was kept was shown. */
        const logIns = (requests: Request[]) =>
          requests
            .filter((request) => request.path !== routes.providerSignIn.path)
            .map((request) => [request.path, request.saysWhatWasKeptWasShown]);
        const REFUSAL: Answer = { status: 401, body: { error: 'the door’s refusal' } };

        // UNTIL THE DOOR HAS ANSWERED: no heading, no form, no field, no row and no word, however briefly.
        // The door was asked once, with nothing in the body and the mark off the address.
        const requests: Request[] = [];
        const held: Array<(answer: object) => void> = [];
        (global as any).fetch = jest.fn(
          async (path: string, init: { body: string; headers: Record<string, string> }) => {
            requests.push({
              path,
              body: JSON.parse(init.body),
              saysWhatWasKeptWasShown: KEPT_FOR_LOG_IN_SHOWN_HEADER in init.headers,
              from: theAddress(),
            });
            const answer = await new Promise<object>((resolve) => held.push(resolve));
            return { status: 200, statusText: 'OK', json: async () => answer };
          }
        );
        const painted: string[] = [];
        const SEEN = 'h1, h2, form, input, button, [data-signin-slot], [role="status"]';
        const see = (records: MutationRecord[]) =>
          records.forEach((record) =>
            record.addedNodes.forEach((node) => {
              if (node instanceof Element && (node.matches(SEEN) || node.querySelector(SEEN))) {
                painted.push(node.tagName);
              }
            })
          );
        const watcher = new MutationObserver(see);
        watcher.observe(container, { childList: true, subtree: true });
        await backAtSignUp();
        expect(requests).toEqual([
          {
            path: routes.providerSignIn.path,
            body: {},
            saysWhatWasKeptWasShown: false,
            from: `/${uiRoutes.auth.signup}`,
          },
        ]);
        see(watcher.takeRecords());
        expect(painted).toEqual([]);
        expect(container.querySelector('h1')).toBeNull();
        expect(container.textContent).toBe('');

        // The session is open: Home is loaded anew, replacing the page, which still shows no heading and none of its form.
        held[0]({});
        await settle();
        expect(locationSpy.replace.mock.calls).toEqual([['/']]);
        expect([...locationSpy.assign.mock.calls, ...locationSpy.hrefSets]).toEqual([]);
        see(watcher.takeRecords());
        watcher.disconnect();
        expect(painted).toEqual([]);

        // AN ENDING THAT ASKS FOR NO LOG-IN is said here: a sentence that names the company, above the
        // fields, with the form and every row under it. It is not the line the log-in page says at the
        // same ending, and the page is not left.
        door({ body: { ending: 'email-not-proven', provider: 'microsoft' } });
        await backAtSignUp();
        const said = page().seat!;
        expect(said).toContain(SIGN_IN_PROVIDER_NAMES.microsoft);
        expect([DID_NOT_FINISH, new SignInEndings().keptForLogIn('microsoft')]).not.toContain(said);
        expect([signUpsForm(), cameToLogIn]).toEqual([true, undefined]);
        expect(rows()).toEqual(['google', 'microsoft']);
        const seat = container.querySelector('[role="status"]')!;
        const under = (element: Element) =>
          (seat.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
        expect([field('Email'), logInButton(), companysRow('google')!, companysRow('microsoft')!].map(under)).toEqual([
          true,
          true,
          true,
          true,
        ]);
        expect(waiting()).toEqual([false, false, false]);

        // WHAT ASKS FOR A LOG-IN is said where a person can log in. The address has an account that is
        // not joined to the sign-in: the log-in page takes this page's place with the step for one log-in
        // standing at its first paint, under the line of what was kept, with both fields and no row. The
        // history entry's state no longer carries that line once the page has read it, so a reload shows
        // the first screen. A log-in made at the step says so to its door.
        let asked = door({ body: { ending: 'not-joined', provider: 'google', sharedEmail: SHARED } }, REFUSAL);
        await backAtSignUp();
        expect([signUpsForm(), cameToLogIn]).toEqual([false, 'REPLACE']);
        expect(page()).toMatchObject({ fields: ['email', 'password'], line: null });
        expect(page().seat).toContain(SIGN_IN_PROVIDER_NAMES.google);
        expect(page().seat).toContain(SHARED);
        expect([rows(), keptInTheEntry]).toEqual([[], undefined]);
        await logIn();
        expect(logIns(asked)).toEqual([[routes.login.path, true]]);

        // The account logs in the way it usually does: the log-in page takes this page's place with that
        // ending's sentence, which names the company, and a log-in made at it says nothing of a kept line.
        asked = door({ body: { ending: 'password-first', provider: 'google' } }, REFUSAL);
        await backAtSignUp();
        expect([signUpsForm(), cameToLogIn]).toEqual([false, 'REPLACE']);
        expect(page().seat).toContain(SIGN_IN_PROVIDER_NAMES.google);
        expect(page().seat).not.toBe(DID_NOT_FINISH);
        await logIn();
        expect(logIns(asked)).toEqual([[routes.login.path, false]]);

        // BACK AT SIGN UP WITH THE MARK SAYING THE SIGN-IN HAD LAPSED: the door is asked nothing, and the
        // form that makes an account stands with the library's one sentence for it above its fields. The
        // page is not left.
        asked = door({ body: {} });
        await backAtSignUp('/signup?provider-return=lapsed');
        expect(asked).toEqual([]);
        expect(page().seat).toBe(new SignInEndings().lapsed());
        expect([signUpsForm(), cameToLogIn]).toEqual([true, undefined]);
        const itsPlace = container.querySelector('[role="status"]')!;
        expect(itsPlace.compareDocumentPosition(field('Email')) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
        expect(rows()).toEqual(['google', 'microsoft']);

        // WHERE THE PAGE'S ADDRESS NAMES WHERE THE PERSON WAS GOING, an open session loads that place anew:
        // by the return a company's page sent back here, and by a row's try that the door answers as a
        // browser that is signed in already.
        door({ body: {} });
        await backAtSignUp(`${BACK_AT_SIGN_UP}${GOING_SOMEWHERE}`);
        expect(locationSpy.replace.mock.calls).toEqual([[RETURN_TO]]);
        door({ body: {} });
        await backAtSignUp(`/${uiRoutes.auth.signup}${GOING_SOMEWHERE}`);
        await tapTheCompanysRow('google');
        expect(locationSpy.replace.mock.calls).toEqual([[RETURN_TO]]);

        // And the log-in page that takes this page's place, where the return asks for a log-in, carries it:
        // a log-in made there lands on that place.
        door({ body: { ending: 'not-joined', provider: 'google', sharedEmail: SHARED } }, { body: {} });
        await backAtSignUp(`${BACK_AT_SIGN_UP}${GOING_SOMEWHERE}`);
        expect([signUpsForm(), cameToLogIn, carriedToLogIn]).toEqual([false, 'REPLACE', GOING_SOMEWHERE]);
        await logIn();
        expect(locationSpy.replace.mock.calls).toEqual([[RETURN_TO]]);
      });

      /**
       * What the product's own app does for one sign-in, as a case plays it: a window of the system's own that
       * it opens, or a sheet of the device's own that it raises. It keeps what it was asked with, and comes
       * to nothing until the case says what it came to.
       */
      function playedByTheApp() {
        const askedWith: unknown[] = [];
        const out: Array<{ resolve: (came: unknown) => void; reject: (failure: Error) => void }> = [];
        return {
          askedWith,
          run: (asked: unknown) => {
            askedWith.push(asked);
            return new Promise<unknown>((resolve, reject) => out.push({ resolve, reject }));
          },
          /** The one that is out is gone, and came to `came`; or, handed a failure, its own call failed with it. */
          cameTo: async (came: unknown) => {
            const latest = out[out.length - 1];
            await act(async () => (came instanceof Error ? latest?.reject(came) : latest?.resolve(came)));
            await settle();
          },
        };
      }
      /** Every way the browser was moved: to a company's page, or to a landing loaded anew. */
      const moved = () => [
        ...locationSpy.assign.mock.calls,
        ...locationSpy.hrefSets,
        ...locationSpy.replace.mock.calls,
      ];

      it('where the product’s own app opens a company’s page in a window of the system’s own, a tap on a company’s row asks the door to begin a sign-in that returns to the app, hands that window the address the door answered and never moves the page; nothing more is asked of the door while the window stands, and the value the window handed is then the finish’s one member, as it was handed: an open session loads the landing anew, an ending says its sentence above the fields or asks the question, as a return does and as the page the try began on says it; a window the person closed says nothing, and a window that failed says what a try that did not finish says, each with nothing more asked of the door and every row free again; and the window is the one the row was handed while the page first rendered', async () => {
        const HANDED = { status: 'handed', value: 'the-value-the-window-handed' };
        let theWindow = playedByTheApp();
        /** The page says both companies are on, and the product hands a mark for each and the window its own app opens. */
        const theAppOpensAWindow = () => {
          companiesAreOn();
          theWindow = playedByTheApp();
          const { run } = theWindow;
          product = { ...(product as object), signInProviderWindow: () => run };
        };

        theAppOpensAWindow();
        const held = doorHoldingItsAnswers();
        await renderPage(loginPage.component, LOG_IN);
        await settle();
        // The window is the one each row was handed while the page first rendered: a product that hands none
        // any more changes nothing of a row that stands.
        product = { ...(product as object), signInProviderWindow: undefined };

        // THE START is the start with one member more, which says that the sign-in returns to the product's own
        // app. Nothing is opened before the door has answered.
        await tapTheCompanysRow('microsoft');
        expect(held.sent).toEqual([{ provider: 'microsoft', landing: LOG_IN, app: true }]);
        expect(theWindow.askedWith).toEqual([]);

        // The window is handed the address as the door answered it. The page is not moved and its address is as
        // it was; every row and Log in wait; and nothing more is asked of the door while the window stands.
        held.answer(0, { address: COMPANYS_PAGE });
        await settle();
        expect(theWindow.askedWith).toEqual([COMPANYS_PAGE]);
        expect([moved(), theAddress()]).toEqual([[], LOG_IN]);
        expect(waiting()).toEqual([true, true, true]);
        expect(held.sent).toHaveLength(1);

        // THE FINISH, on the same page: the value the window handed is its one member, as it was handed. On the
        // door's own empty answer the landing the page's address names is loaded anew, replacing the page.
        await theWindow.cameTo(HANDED);
        expect(held.sent.slice(1)).toEqual([{ handed: HANDED.value }]);
        expect(moved()).toEqual([]);
        held.answer(1, {});
        await settle();
        expect(moved()).toEqual([[RETURN_TO]]);

        /**
         * One try through the window, on a page of its own: the door answers the start an address, the window
         * comes to `came`, and the door answers what it is asked next with `finish`. Resolves to what the door
         * was asked after the start.
         */
        const aTry = async (came: unknown, finish?: Answer, on: Page = loginPage) => {
          await aFreshPage();
          theAppOpensAWindow();
          const requests = door({ body: { address: COMPANYS_PAGE } }, ...(finish ? [finish] : []));
          await renderPage(on.component, on === loginPage ? LOG_IN : `/${on.path}`);
          await tapTheCompanysRow('google');
          await theWindow.cameTo(came);
          return requests.slice(1).map((request) => request.body);
        };

        // AN ENDING is said as a return says it: its own sentence above the fields, with every row free again
        // and the keyboard's focus on the row that was tapped.
        expect(await aTry(HANDED, { body: { ending: 'password-first', provider: 'google' } })).toEqual([
          { handed: HANDED.value },
        ]);
        expect(page().seat).toContain(SIGN_IN_PROVIDER_NAMES.google);
        expect(page().seat).not.toBe(DID_NOT_FINISH);
        expect([page().fields, waiting()]).toEqual([FIRST_PAINT, [false, false, false]]);
        expect(document.activeElement).toBe(companysRow('google'));
        // Where a log-in can follow: the step for one log-in, under the line that names the company account,
        // with both fields and no row. The row that was tapped stands no more, and the step's title holds
        // the keyboard's focus.
        await aTry(HANDED, { body: { ending: 'no-account', provider: 'google', sharedEmail: SHARED } });
        expect(page().seat).toContain(SHARED);
        expect([page().fields, rows(), waiting(), document.activeElement === container.querySelector('h1')]).toEqual([
          ['email', 'password'],
          [],
          [false],
          true,
        ]);
        // Where an account may be made: the question, in the form's place. Log in another way brings the step
        // for one log-in, under the line of what was kept.
        await aTry(HANDED, { body: { ending: 'can-create-account', provider: 'google', sharedEmail: SHARED } });
        expect([prompt().acts, prompt().quiet]).toEqual([['create-account'], ['log-in-another-way']]);
        await tap('[data-signin-link="log-in-another-way"]');
        expect(page().seat).toContain(SHARED);
        expect([page().fields, rows(), waiting()]).toEqual([['email', 'password'], [], [false]]);
        // On the sign-up page the try is finished as that page's: an ending says the sentence it has for a
        // person who is making an account, and not the line the log-in page says at the same ending.
        await aTry(HANDED, { body: { ending: 'email-not-proven', provider: 'google' } }, signupPage);
        expect(page().seat).toContain(SIGN_IN_PROVIDER_NAMES.google);
        expect([DID_NOT_FINISH, new SignInEndings().keptForLogIn('google')]).not.toContain(page().seat);

        // A WINDOW THE PERSON CLOSED says nothing: the door is asked nothing more, and every row is free again.
        expect(await aTry({ status: 'closed' })).toEqual([]);
        expect(page()).toMatchObject({ fields: FIRST_PAINT, seat: null, line: null });
        expect(waiting()).toEqual([false, false, false]);

        // A WINDOW THAT FAILED says what a try that did not finish says, with the door asked nothing more and
        // every row free again: where the product says it failed, where its opening failed, and where it came
        // to nothing the product answers.
        for (const failed of [{ status: 'failed' }, new Error('the window did not open'), { status: 'handed' }]) {
          expect([failed, await aTry(failed)]).toEqual([failed, []]);
          expect(page()).toMatchObject({ fields: FIRST_PAINT, seat: DID_NOT_FINISH, line: null });
          expect(waiting()).toEqual([false, false, false]);
        }
        expect([...locationSpy.assign.mock.calls, ...locationSpy.hrefSets]).toEqual([]);
      });

      it('where the product’s own app raises a sheet of the device’s own for a company, a tap on that company’s row asks the door to begin a sign-in through a sheet and never moves the page; the sheet is raised only once the door has answered, with what the door answered, and what the sheet answered is handed to the door as its signed answer, with the two parts of the person’s name where the device gave them and with no name where it gave none; what the door then answers is followed as a finish is; a sheet the person closed says nothing, and a sheet that failed says what a try that did not finish says, each with nothing more asked of the door and every row free again; a start the door answers no sheet’s asking for raises no sheet; and a company the product hands no sheet for takes the window where the product’s app opens one', async () => {
        const ASK = { nonce: 'a-nonce-the-door-made', clientId: 'this-sites-client-at-the-company' };
        const SIGNED = 'the-signed-answer-of-the-sheet';
        const NAME = { first: 'Dana', last: 'Example' };
        let theSheet = playedByTheApp();
        let theWindow = playedByTheApp();
        /** The page says both companies are on, and the product hands a mark for each, the sheet its own app raises for one of them and, where asked, the window that app opens. */
        const theAppRaisesASheet = (also: { window?: boolean } = {}) => {
          companiesAreOn();
          [theSheet, theWindow] = [playedByTheApp(), playedByTheApp()];
          const [raise, open] = [theSheet.run, theWindow.run];
          product = {
            ...(product as object),
            signInProviderSheet: (company: string) => (company === 'google' ? raise : undefined),
            signInProviderWindow: () => (also.window ? open : undefined),
          };
        };

        theAppRaisesASheet();
        const held = doorHoldingItsAnswers();
        await renderPage(loginPage.component, LOG_IN);
        await settle();

        // THE START is the start with one member more, which asks for a sheet. No sheet is raised before the
        // door has answered.
        await tapTheCompanysRow('google');
        expect(held.sent).toEqual([{ provider: 'google', landing: LOG_IN, sheet: true }]);
        expect(theSheet.askedWith).toEqual([]);

        // The sheet is raised with what the door answered it is asked with. The page is not moved and its
        // address is as it was; every row and Log in wait; and nothing more is asked of the door meanwhile.
        held.answer(0, { sheet: ASK });
        await settle();
        expect(theSheet.askedWith).toEqual([ASK]);
        expect([moved(), theAddress()]).toEqual([[], LOG_IN]);
        expect(waiting()).toEqual([true, true, true]);
        expect(held.sent).toHaveLength(1);

        // THE SHEET'S ANSWER is handed to the door: its signed answer, and the two parts of the name the device
        // gave. On the door's own empty answer the landing is loaded anew, replacing the page.
        await theSheet.cameTo({ status: 'answered', signedAnswer: SIGNED, name: NAME });
        expect(held.sent.slice(1)).toEqual([{ sheetAnswer: SIGNED, name: NAME }]);
        held.answer(1, {});
        await settle();
        expect(moved()).toEqual([[RETURN_TO]]);

        /**
         * One try through the sheet, on a page of its own: the door answers the start with `start`, the sheet,
         * where it was raised, comes to `came`, and the door answers what it is asked next with `finish`.
         * Resolves to what the door was asked after the start.
         */
        const aTry = async (came: unknown, finish?: Answer, start: Answer = { body: { sheet: ASK } }) => {
          await aFreshPage();
          theAppRaisesASheet();
          const requests = door(start, ...(finish ? [finish] : []));
          await renderPage(loginPage.component, LOG_IN);
          await tapTheCompanysRow('google');
          if (theSheet.askedWith.length > 0) {
            await theSheet.cameTo(came);
          }
          return requests.slice(1).map((request) => request.body);
        };

        // A sheet that gave no name: its signed answer alone. What the door answers is followed as a finish
        // is: here the question, in the form's place.
        expect(
          await aTry(
            { status: 'answered', signedAnswer: SIGNED },
            { body: { ending: 'can-create-account', provider: 'google' } }
          )
        ).toEqual([{ sheetAnswer: SIGNED }]);
        expect([prompt().acts, prompt().quiet]).toEqual([['create-account'], ['log-in-another-way']]);

        // A SHEET THE PERSON CLOSED says nothing: the door is asked nothing more, and every row is free again.
        expect(await aTry({ status: 'closed' })).toEqual([]);
        expect(page()).toMatchObject({ fields: FIRST_PAINT, seat: null, line: null });
        expect(waiting()).toEqual([false, false, false]);
        // A SHEET THAT FAILED says what a try that did not finish says, with the door asked nothing more.
        expect(await aTry({ status: 'failed' })).toEqual([]);
        expect(page()).toMatchObject({ fields: FIRST_PAINT, seat: DID_NOT_FINISH, line: null });
        expect(waiting()).toEqual([false, false, false]);

        // A START THE DOOR ANSWERS NO SHEET'S ASKING FOR raises no sheet. Where the door answers as a path that
        // does not exist, the page says what a try that did not finish says and every row is free again; on
        // the door's own empty answer the landing is loaded anew.
        expect(await aTry(undefined, undefined, { status: 404 })).toEqual([]);
        expect(theSheet.askedWith).toEqual([]);
        expect(page()).toMatchObject({ fields: FIRST_PAINT, seat: DID_NOT_FINISH, line: null });
        expect(waiting()).toEqual([false, false, false]);
        expect(await aTry(undefined, undefined, { body: {} })).toEqual([]);
        expect([theSheet.askedWith, locationSpy.replace.mock.calls]).toEqual([[], [[RETURN_TO]]]);

        // A COMPANY THE PRODUCT HANDS NO SHEET FOR takes the window where the product's app opens one, and the
        // company that has a sheet takes its sheet all the same.
        await aFreshPage();
        theAppRaisesASheet({ window: true });
        const requests = door({ body: { address: COMPANYS_PAGE } }, { body: { sheet: ASK } });
        await renderPage(loginPage.component, LOG_IN);
        await tapTheCompanysRow('microsoft');
        await theWindow.cameTo({ status: 'closed' });
        await tapTheCompanysRow('google');
        expect(requests.map((request) => request.body)).toEqual([
          { provider: 'microsoft', landing: LOG_IN, app: true },
          { provider: 'google', landing: LOG_IN, sheet: true },
        ]);
        expect([theWindow.askedWith, theSheet.askedWith]).toEqual([[COMPANYS_PAGE], [ASK]]);
        await theSheet.cameTo({ status: 'closed' });
        expect([...locationSpy.assign.mock.calls, ...locationSpy.hrefSets]).toEqual([]);
      });

      it('a company’s row that a product’s own page draws with an act to confirm takes the window where the product’s own app opens one, also for a company the device has a sheet of its own for: its tap asks the door with the company’s key, the address of the page, the act and the member that says the sign-in returns to the app, raises no sheet and never moves the page, and the row waits; the value the window handed is the finish’s one member, and what the door answered it is handed to the page that drew the row, which is free again: the confirmation the door answered; and a start that ends on the page is handed to that page as its one sentence, with no window opened', async () => {
        const THE_STEP = '/account?section=delete';
        const theSheet = playedByTheApp();
        const theWindow = playedByTheApp();
        const came: unknown[] = [];
        const finished: unknown[] = [];
        const TheStep = () => (
          <SignInProviderRow
            provider='apple'
            act='delete'
            onCame={(start) => came.push(start)}
            onFinished={(end) => finished.push(end)}
          />
        );
        product = {
          signInProviderMark: () => () => <svg data-a-mark='' />,
          signInProviderSheet: () => theSheet.run,
          signInProviderWindow: () => theWindow.run,
        };
        const requests = door(
          { body: { address: COMPANYS_PAGE } },
          { body: { confirmation: 'the-value-the-door-handed', provider: 'apple' } },
          { body: { ending: 'did-not-finish' } }
        );
        await renderPage(TheStep, THE_STEP);

        // The tap: the company's key, the page's address, the act, and the member that says the sign-in returns
        // to the app. No sheet is raised for an act; the window is handed the address the door answered; the
        // page is not moved, and the row waits.
        await tapTheCompanysRow('apple');
        expect(requests.map((request) => request.body)).toEqual([
          { provider: 'apple', landing: THE_STEP, act: 'delete', app: true },
        ]);
        expect([theSheet.askedWith, theWindow.askedWith, moved()]).toEqual([[], [COMPANYS_PAGE], []]);
        expect(companysRow('apple')!.disabled).toBe(true);

        // The value the window handed is the finish's one member, and what the door answered it goes to the
        // page that drew the row: here the confirmation. The row is free again.
        await theWindow.cameTo({ status: 'handed', value: 'the-value-the-window-handed' });
        expect(requests.slice(1).map((request) => request.body)).toEqual([{ handed: 'the-value-the-window-handed' }]);
        expect([came, finished]).toEqual([
          [],
          [{ status: 'confirmed', provider: 'apple', confirmation: 'the-value-the-door-handed' }],
        ]);
        expect(companysRow('apple')!.disabled).toBe(false);

        // A start that ends on the page: the page that drew the row is handed its one sentence, as before, and
        // no window is opened for it.
        await tapTheCompanysRow('apple');
        expect(came).toEqual([{ status: 'ended', sentence: DID_NOT_FINISH }]);
        expect([theWindow.askedWith, finished.length, moved()]).toEqual([[COMPANYS_PAGE], 1, []]);
      });
    });
  });

  describe('on the email confirmation’s page, whose link asks for a log-in first', () => {
    const LINK = `/${uiRoutes.account.verifyEmail}?token=${'c0ffee'.padEnd(64, '0')}`;

    /**
     * Opens the page at the mail's link, which the route answers with "log in first", and logs in with the
     * password: the door answers each POST in turn (the last answer again after that) and keeps every body.
     */
    async function logInAtTheLink(...answers: object[]) {
      const [pathname, search] = LINK.split('?');
      Object.assign(locationSpy, { pathname, search: `?${search}` });
      const sent: any[] = [];
      (global as any).fetch = jest.fn(async (path: string, init: { body?: string }) => {
        if (path.startsWith(routes.verifyEmail.path)) {
          return { status: 200, statusText: 'OK', json: async () => ({ state: 'logInFirst' }) };
        }
        sent.push(JSON.parse(init.body ?? '{}'));
        const answer = answers[Math.min(sent.length, answers.length) - 1];
        return { status: 200, statusText: 'OK', json: async () => answer };
      });
      await renderPage(confirmEmailPage.component, LINK);
      await settle();
      fillSilently(field('Email'), EMAIL);
      fillSilently(await passwordField(), PASSWORD);
      await submit();
      await settle();
      return sent;
    }

    const title = () => container.querySelector('h1')?.textContent;

    it('the form hands the step to that page too: it stands in the form’s place under the page’s own title, the password alone loads nothing, and once the step passes the same address, link and all, is loaded anew', async () => {
      sheet.authenticate.mockResolvedValue({ status: 'done', response: ASSERTION });
      const sent = await logInAtTheLink({ secondStep: STEP }, {});

      expect(locationSpy.replace).not.toHaveBeenCalled();
      expect(title()).toBe(CONFIRM_EMAIL_WORDS.logInFirstTitle);
      expect(page()).toMatchObject({ fields: [], address: EMAIL, acts: 1, line: null });

      await tapTheStep();

      expect(sent).toEqual([{ email: EMAIL, password: PASSWORD }, { passkey: ASSERTION }]);
      expect(locationSpy.replace.mock.calls).toEqual([[LINK]]);
    });

    it('a step that is over brings that page’s log-in form back, with the door’s line above its fields', async () => {
      sheet.authenticate.mockResolvedValue({ status: 'done', response: ASSERTION });
      await logInAtTheLink({ secondStep: STEP }, { error: 'the door’s line for the end', restart: true });
      await tapTheStep();

      expect(title()).toBe(CONFIRM_EMAIL_WORDS.logInFirstTitle);
      expect(page()).toMatchObject({ fields: ['email', 'password'], acts: 0, seat: 'the door’s line for the end' });
      expect(locationSpy.replace).not.toHaveBeenCalled();
    });

    it('a log-in on this page meets no passkey prompt: the account the log-in page asks is asked nothing here, and the same address is loaded anew', async () => {
      // On the log-in page this account is asked.
      theAccountIsDue();
      mockDoor({});
      await signInWithPassword();
      expect(prompt().stands).toBe(true);
      expect(locationSpy.replace).not.toHaveBeenCalled();

      await aFreshPage();
      const sent = await logInAtTheLink({});
      expect(sent).toEqual([{ email: EMAIL, password: PASSWORD }]);
      expect(prompt().stands).toBe(false);
      expect(passkeys.list).not.toHaveBeenCalled();
      expect(passkeys.beginAdd).not.toHaveBeenCalled();
      expect(locationSpy.replace.mock.calls).toEqual([[LINK]]);
    });

    it('where companies are on, that screen shows a row for each company and no other row; a tap on one writes nothing into the tab and leaves the browser holding the page’s path with the one mark that the route keeps the link, so the link’s value is in no address from there on; the page the company sends the browser back to, in a tab that keeps nothing, draws no heading and none of its form, and asks the route nothing, until the door has answered: where the door answers that an account may be made the question stands in the form’s place with its two acts, and an open session loads the page’s path with the mark; that load asks the route with no value and follows its answer, the mark is off the address once the route has answered, and where the route keeps nothing the page goes on as with no link and says nothing', async () => {
      const VALUE = LINK.split('token=')[1];
      const PATH = `/${uiRoutes.account.verifyEmail}`;
      const MARKED = `${PATH}?link=${VERIFY_EMAIL_KEPT}`;
      const BACK_FROM_A_COMPANY = `${PATH}?provider-return`;
      const COMPANYS_PAGE = 'https://accounts.a-company.example/authorize?client_id=this-site&state=a-carried-value';
      /** Every value the tab's own storage keeps. */
      const theTabKeeps = () =>
        Array.from({ length: window.sessionStorage.length }, (_, index) =>
          window.sessionStorage.getItem(window.sessionStorage.key(index) as string)
        );
      /** The address as the browser holds it. */
      const theAddress = () => `${realLocation.pathname}${realLocation.search}${realLocation.hash}`;
      const rows = () =>
        Array.from(container.querySelectorAll('[data-signin-way]')).map((way) => way.getAttribute('data-signin-way'));
      /** What one request was: where it went, and what it carried where it carried a body. */
      type Asked = { path: string; body?: unknown };
      /**
       * The server: the link's route answers `route`, or refuses a request that carries no link where
       * it keeps none (`nothing kept`); and the door of a sign-in with a company answers each of
       * `door` in turn, or holds its answer until the case lets it go (`held`) where it is given none.
       * Every request is kept.
       */
      const held: Array<(answer: object) => void> = [];
      function theServer(route: string, ...door: object[]) {
        const asked: Asked[] = [];
        let atTheDoor = 0;
        (global as any).fetch = jest.fn(async (path: string, init: { body?: string }) => {
          if (path.startsWith(routes.verifyEmail.path)) {
            asked.push({ path });
            return route === 'nothing kept'
              ? { status: 400, statusText: 'Bad Request', json: async () => ({ state: 'invalid' }) }
              : { status: 200, statusText: 'OK', json: async () => ({ state: route }) };
          }
          asked.push({ path, body: JSON.parse(init.body ?? '{}') });
          const answer =
            door.length > 0
              ? door[Math.min(atTheDoor++, door.length - 1)]
              : await new Promise<object>((resolve) => held.push(resolve));
          return { status: 200, statusText: 'OK', json: async () => answer };
        });
        return asked;
      }
      // The stand-in for the browser's address answers its parts as the browser holds them; both
      // companies and passkeys for everyone are on, and a product hands a mark for each company.
      for (const part of ['pathname', 'search', 'hash'] as const) {
        Object.defineProperty(locationSpy, part, { configurable: true, get: () => realLocation[part] });
      }
      (globalThis as any).proteinjs = {
        [SIGN_IN_PAGE_FACTS_SCRIPT_KEY]: {
          signupOpen: true,
          signInProviders: ['google', 'microsoft'],
          passkeysForEveryone: true,
        },
      };
      sheet.canStartHere.mockReturnValue(true);
      product = { signInProviderMark: () => () => <svg data-a-mark='' /> };
      window.sessionStorage.clear();
      try {
        // THE SCREEN THE MAILED LINK OPENS, where the route asks for a log-in first: the companies' rows alone.
        let asked = theServer('logInFirst', { address: COMPANYS_PAGE });
        await renderPage(confirmEmailPage.component, LINK);
        await settle();
        expect(title()).toBe(CONFIRM_EMAIL_WORDS.logInFirstTitle);
        expect(rows()).toEqual(['google', 'microsoft']);
        // Only the log-in page's rows stand above its fields: on this screen each row stands under the form's own button.
        const formsButton = container.querySelector('button[type="submit"]') as HTMLButtonElement;
        expect(
          Array.from(container.querySelectorAll('[data-signin-way]')).map(
            (way) => (formsButton.compareDocumentPosition(way) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
          )
        ).toEqual([true, true]);
        // Only the log-in page draws the password second: on this screen both fields stand at the first paint.
        expect(page().fields).toEqual(['email', 'password']);
        expect(theTabKeeps()).toEqual([]);

        // A TAP ON A COMPANY'S ROW: nothing is written into the tab. The address the browser holds is
        // the page's path with the mark, and the door is handed that address: the link's value is in
        // neither.
        await tap('[data-signin-way="google"] button');
        expect(asked.slice(1)).toEqual([
          { path: routes.providerSignIn.path, body: { provider: 'google', landing: MARKED } },
        ]);
        expect(theTabKeeps()).toEqual([]);
        expect(theAddress()).toBe(MARKED);
        expect(MARKED).not.toContain(VALUE);
        expect(locationSpy.assign.mock.calls).toEqual([[COMPANYS_PAGE]]);

        // THE PAGE THE COMPANY SENDS THE BROWSER BACK TO, IN A TAB THAT KEEPS NOTHING, until the door
        // has answered: no heading, no form and no word. The door was asked once, with nothing in the
        // body, and the route nothing.
        await aFreshPage();
        asked = theServer('confirmed');
        await renderPage(confirmEmailPage.component, BACK_FROM_A_COMPANY);
        await settle();
        expect(container.querySelectorAll('h1, h2, form, input, button, [data-signin-slot]')).toHaveLength(0);
        expect(container.textContent).toBe('');
        expect(asked).toEqual([{ path: routes.providerSignIn.path, body: {} }]);

        // Where the door answers that an account may be made: the question, in the form's place.
        held[0]({ ending: 'can-create-account', provider: 'google', sharedEmail: EMAIL });
        await settle();
        expect([prompt().acts, prompt().quiet]).toEqual([['create-account'], ['log-in-another-way']]);
        expect(container.querySelectorAll('form, input, [data-signin-slot]')).toHaveLength(0);
        expect(asked).toHaveLength(1);

        // Where the door ends the return on the line of what was kept for one log-in, on a page of its own: the
        // step for one log-in stands on this screen too, under this page's own title, with the line that names
        // the company, both fields and no row.
        await aFreshPage();
        theServer('confirmed', { ending: 'no-account', provider: 'google', sharedEmail: EMAIL });
        await renderPage(confirmEmailPage.component, BACK_FROM_A_COMPANY);
        await settle();
        expect([title(), page().fields, rows()]).toEqual([
          CONFIRM_EMAIL_WORDS.logInFirstTitle,
          ['email', 'password'],
          [],
        ]);
        expect(page().seat).toContain(SIGN_IN_PROVIDER_NAMES.google);

        // An open session, on a page of its own: the page's path is loaded with the mark.
        await aFreshPage();
        theServer('confirmed', {});
        await renderPage(confirmEmailPage.component, BACK_FROM_A_COMPANY);
        await settle();
        expect(locationSpy.replace.mock.calls).toEqual([[MARKED]]);
        expect(theTabKeeps()).toEqual([]);

        // THAT LOAD asks the route with no value, for the link the route keeps. The link confirms, the
        // root is loaded anew, and the mark is off the address.
        await aFreshPage();
        asked = theServer('confirmed');
        await renderPage(confirmEmailPage.component, MARKED);
        await settle();
        expect(asked).toEqual([{ path: `${routes.verifyEmail.path}?${VERIFY_EMAIL_KEPT}=1` }]);
        expect(locationSpy.replace.mock.calls).toEqual([['/']]);
        expect(theAddress()).toBe(PATH);
        expect(theTabKeeps()).toEqual([]);

        // WHERE THE ROUTE KEEPS NOTHING (its ten minutes passed), the same load goes on as with no
        // link: a session that waits meets its waiting screen, with nothing said under its button,
        // and nothing is loaded.
        await aFreshPage();
        (globalThis as any).proteinjs = {
          [SIGN_IN_PAGE_FACTS_SCRIPT_KEY]: { signupOpen: true, awaitingEmailConfirmation: { sentTo: EMAIL } },
        };
        asked = theServer('nothing kept');
        await renderPage(confirmEmailPage.component, MARKED);
        await settle();
        expect(asked).toEqual([{ path: `${routes.verifyEmail.path}?${VERIFY_EMAIL_KEPT}=1` }]);
        expect(title()).toBe(CONFIRM_EMAIL_WORDS.title);
        expect(container.querySelector('[role="status"], [role="alert"]')?.textContent).toBe('');
        expect(locationSpy.replace).not.toHaveBeenCalled();
        expect(theAddress()).toBe(PATH);
        expect(theTabKeeps()).toEqual([]);
      } finally {
        window.sessionStorage.clear();
      }
    });
  });
});

describe('signing up lands in the app by replacing the signup page', () => {
  it('replaces `/signup` with home — never pushes home on top of it', async () => {
    mockServerAccepts();
    await renderPage(signupPage.component, '/signup');

    fillSilently(field('Email'), EMAIL);
    fillSilently(field('Password'), PASSWORD);
    await submit();

    expect(locationSpy.replace).toHaveBeenCalledWith('/');
    expect(locationSpy.hrefSets).toEqual([]);
  });

  it('where the page’s address names where the person was going, the sign-up lands on that place, replacing the page', async () => {
    const PLACE = '/somewhere/42?tab=notes';
    mockServerAccepts();
    await renderPage(signupPage.component, `/signup#${ReturnTo.PARAM}=${encodeURIComponent(PLACE)}`);

    fillSilently(field('Email'), EMAIL);
    fillSilently(field('Password'), PASSWORD);
    await submit();

    expect(locationSpy.replace.mock.calls).toEqual([[PLACE]]);
    expect(locationSpy.hrefSets).toEqual([]);
  });
});

describe('a signed-in person never sees the log-in or sign-up page', () => {
  /** Where the router is after the page rendered, and how it got there. */
  let arrived: { pathname: string; how: string } | undefined;

  function HomeProbe() {
    arrived = { pathname: useLocation().pathname, how: useNavigationType() };
    return null;
  }

  async function open(Component: React.ComponentType<any>, url: string) {
    arrived = undefined;
    window.history.replaceState({}, '', url);
    await act(async () => {
      root.render(
        // Keyed by the address: each page opens in a router of its own, never one left at Home by the last.
        <MemoryRouter key={url} initialEntries={[url]}>
          <Routes>
            <Route path={url} element={<Component urlParams={{}} />} />
            <Route path='/' element={<HomeProbe />} />
          </Routes>
        </MemoryRouter>
      );
    });
  }

  it('a signed-in person who opens Log in, or Sign up without an invite, is replaced to Home and no form renders; where Sign up’s address names where the person was going, that place replaces it', async () => {
    jest.spyOn(UserAuth, 'isLoggedIn').mockReturnValue(true);
    const formsSeen: Element[] = [];
    const watcher = new MutationObserver(() => formsSeen.push(...Array.from(container.querySelectorAll('form'))));
    watcher.observe(container, { childList: true, subtree: true });

    for (const [page, url] of [
      [loginPage, '/login'],
      [signupPage, '/signup'],
    ] as const) {
      await open(page.component, url);
      expect(arrived).toEqual({ pathname: '/', how: 'REPLACE' });
    }

    // Sign up at an address that names a place: the router is replaced to that place, query and all.
    let landed: { at: string; how: string } | undefined;
    const PlaceProbe = () => {
      const { pathname, search } = useLocation();
      landed = { at: `${pathname}${search}`, how: useNavigationType() };
      return null;
    };
    const Signup = signupPage.component;
    await act(async () => {
      root.render(
        <MemoryRouter key='a-place' initialEntries={[`/signup#${ReturnTo.PARAM}=%2Fsomewhere%2F42%3Ftab%3Dnotes`]}>
          <Routes>
            <Route path='/signup' element={<Signup urlParams={{}} />} />
            <Route path='/somewhere/42' element={<PlaceProbe />} />
          </Routes>
        </MemoryRouter>
      );
    });
    expect(landed).toEqual({ at: '/somewhere/42?tab=notes', how: 'REPLACE' });

    watcher.disconnect();
    expect(formsSeen).toEqual([]);
    expect(locationSpy.hrefSets).toEqual([]);
    expect(initializeSignup).not.toHaveBeenCalled();
  });
});

describe('a page that needs a session, opened with nobody signed in', () => {
  it('is replaced by the log-in page at an address that carries the page that was asked for, by the ui library’s own container, so a log-in there lands on it; on a page open to everyone, that container’s Login leads to the bare address', async () => {
    const PLACE = '/somewhere/42?tab=notes';
    /** Where the router stands once it has come to the log-in page, and how it came. */
    let arrived: { at: string; how: string } | undefined;
    const LogInProbe = () => {
      const { pathname, hash } = useLocation();
      arrived = { at: `${pathname}${hash}`, how: useNavigationType() };
      return null;
    };
    let rendered = 0;
    const pageFor = (auth: Page['auth']): Page => ({
      name: 'Somewhere',
      path: 'somewhere/42',
      auth,
      component: () => {
        rendered++;
        return null;
      },
    });
    /** The page, for whoever `auth` admits, opened at its address with nobody signed in, inside the package's container. */
    const open = async (auth: Page['auth']) => {
      await act(async () => root.unmount());
      root = createRoot(container);
      arrived = undefined;
      rendered = 0;
      await act(async () => {
        root.render(
          <MemoryRouter initialEntries={[PLACE]}>
            <Routes>
              <Route path='/somewhere/42' element={<AuthenticatedPageContainer page={pageFor(auth)} />} />
              <Route path={`/${uiRoutes.auth.login}`} element={<LogInProbe />} />
            </Routes>
          </MemoryRouter>
        );
      });
    };

    // A page for signed-in people: nothing of it renders, and the log-in page takes its place, carrying it.
    await open({ allUsers: true });
    expect(arrived).toEqual({
      at: `/${uiRoutes.auth.login}#${ReturnTo.PARAM}=${encodeURIComponent(PLACE)}`,
      how: 'REPLACE',
    });
    expect(rendered).toBe(0);
    // What is carried is what the log-in page lands on.
    expect(ReturnTo.landing(arrived!.at.split('#')[1])).toBe(PLACE);

    // A page open to everyone renders, nobody is sent anywhere, and the container's own Login leads to
    // the log-in page's bare address.
    await open({ public: true });
    expect(rendered).toBeGreaterThan(0);
    expect(arrived).toBeUndefined();
    await act(async () => {
      Array.from(container.querySelectorAll('button'))
        .find((button) => button.textContent === 'Login')!
        .click();
    });
    expect(arrived).toEqual({ at: `/${uiRoutes.auth.login}`, how: 'PUSH' });
  });
});

describe('a session that waits for its email confirmation', () => {
  const WORDS = CONFIRM_EMAIL_WORDS;
  const CONFIRMATION = `/${uiRoutes.account.verifyEmail}`;
  /** Where the person was going, and the fragment by which an address names it. */
  const PLACE = '/somewhere/42?tab=notes';
  const GOING_THERE = `#${ReturnTo.PARAM}=${encodeURIComponent(PLACE)}`;

  /** What the server wrote into a waiting session's page (user-server SignInPageFactsScript). */
  function pageSaysTheSessionWaits() {
    (globalThis as any).proteinjs = {
      [SIGN_IN_PAGE_FACTS_SCRIPT_KEY]: { signupOpen: true, awaitingEmailConfirmation: { sentTo: EMAIL } },
    };
  }

  /** The waiting screen, on a page of its own, at the confirmation's address with `carried` as its fragment. */
  async function openTheWaitingScreen(carried = '') {
    await act(async () => root.unmount());
    root = createRoot(container);
    locationSpy.replace.mockClear();
    pageSaysTheSessionWaits();
    await renderPage(confirmEmailPage.component, `${CONFIRMATION}${carried}`);
    expect(container.querySelector('h1')?.textContent).toBe(WORDS.title);
  }

  async function tapTheLine(words: string) {
    const line = Array.from(container.querySelectorAll('a')).find((anchor) => anchor.textContent === words);
    expect(line).toBeDefined();
    await act(async () => {
      line!.click();
    });
  }

  it("opening any other page, one open to everyone included, is replaced to the confirmation's address before anything of that page renders, and that address carries where the person was going: the page that was asked for, with its query, or the place a sign-in page's own address names", async () => {
    pageSaysTheSessionWaits();
    let arrived: { pathname: string; how: string; carried: string } | undefined;
    const ConfirmationProbe = () => {
      const { pathname, hash } = useLocation();
      arrived = { pathname, how: useNavigationType(), carried: hash };
      return null;
    };
    let rendered = 0;
    const pageAt = (path: string, auth: Page['auth']): Page => ({
      name: path,
      path,
      auth,
      component: () => {
        rendered++;
        return null;
      },
    });

    /** Each page by its path, the address it was asked for at, who may see it, and what the confirmation's address carries. */
    const pages: Array<[string, string, Page['auth'], string]> = [
      ['settings', '/settings', { allUsers: true }, `#${ReturnTo.PARAM}=%2Fsettings`],
      ['somewhere/42', PLACE, { public: true }, GOING_THERE],
      // A sign-in page is never a place itself: it hands on what its own address names, or nothing.
      ['login', '/login', { public: true }, ''],
      ['login', `/login${GOING_THERE}`, { public: true }, GOING_THERE],
    ];
    for (const [path, asked, auth, carried] of pages) {
      arrived = undefined;
      await act(async () => {
        root.render(
          <MemoryRouter key={asked} initialEntries={[asked]}>
            <Routes>
              <Route path={`/${path}`} element={<AuthenticatedPageContainer page={pageAt(path, auth)} />} />
              <Route path={CONFIRMATION} element={<ConfirmationProbe />} />
            </Routes>
          </MemoryRouter>
        );
      });
      expect(arrived).toEqual({ pathname: CONFIRMATION, how: 'REPLACE', carried });
    }
    expect(rendered).toBe(0);
  });

  it('from the waiting screen Log out loads Log in anew and Use a different email loads Sign up anew, each carrying where the person was going where the screen’s address names it', async () => {
    mockServerAccepts();
    for (const carried of ['', GOING_THERE]) {
      for (const [line, destination] of [
        [WORDS.logOut, `/${uiRoutes.auth.login}`],
        [WORDS.differentEmail, `/${uiRoutes.auth.signup}`],
      ]) {
        (global as any).fetch.mockClear();
        await openTheWaitingScreen(carried);

        await tapTheLine(line);

        // The session is ended first, then the destination is loaded anew: never a move inside the page.
        expect((global as any).fetch).toHaveBeenCalledWith(
          routes.logout.path,
          expect.objectContaining({ method: routes.logout.method })
        );
        expect(locationSpy.replace.mock.calls).toEqual([[`${destination}${carried}`]]);
      }
    }
    expect(locationSpy.hrefSets).toEqual([]);
  });

  it('brought back to the front, the waiting screen asks once whether its account still waits, and loads the app anew once it was confirmed somewhere else; where the screen’s address names where the person was going, the app is loaded at that place, by the question and by a re-send that finds the address confirmed, and a session that has ended loads Log in carrying it', async () => {
    await openTheWaitingScreen();
    // At rest it asks nothing: no timer.
    expect(emailConfirmationState).not.toHaveBeenCalled();

    const broughtToTheFront = async () => {
      await act(async () => {
        document.dispatchEvent(new Event('visibilitychange'));
        window.dispatchEvent(new Event('focus'));
      });
    };

    emailConfirmationState.mockResolvedValueOnce({ state: 'waiting' });
    await broughtToTheFront();
    expect(emailConfirmationState).toHaveBeenCalledTimes(1);
    expect(locationSpy.replace).not.toHaveBeenCalled();

    emailConfirmationState.mockResolvedValueOnce({ state: 'confirmed' });
    await broughtToTheFront();
    expect(emailConfirmationState).toHaveBeenCalledTimes(2);
    expect(locationSpy.replace.mock.calls).toEqual([['/']]);

    // WHERE THE SCREEN'S ADDRESS NAMES WHERE THE PERSON WAS GOING. Confirmed somewhere else: that place.
    await openTheWaitingScreen(GOING_THERE);
    emailConfirmationState.mockResolvedValueOnce({ state: 'confirmed' });
    await broughtToTheFront();
    expect(locationSpy.replace.mock.calls).toEqual([[PLACE]]);

    // The session has ended somewhere else: Log in, carrying the place on.
    await openTheWaitingScreen(GOING_THERE);
    emailConfirmationState.mockResolvedValueOnce({ state: 'nobody' });
    await broughtToTheFront();
    expect(locationSpy.replace.mock.calls).toEqual([[`/${uiRoutes.auth.login}${GOING_THERE}`]]);

    // A re-send that finds the address confirmed since the screen last asked: that place.
    await openTheWaitingScreen(GOING_THERE);
    resendEmailVerification.mockResolvedValueOnce({ sent: false, whyNot: 'alreadyConfirmed' });
    await act(async () => {
      Array.from(container.querySelectorAll('button'))
        .find((button) => button.textContent === WORDS.resend)!
        .click();
    });
    expect(locationSpy.replace.mock.calls).toEqual([[PLACE]]);
  });

  it('as it stands, the waiting screen hands the server where the person was going, once, however often it draws again; it hands nothing where its address names no place; and where the hand-over cannot be made the screen stays as it is, says nothing and loads nothing', async () => {
    const answerLine = () => container.querySelector('[role="status"], [role="alert"]')?.textContent ?? null;
    const settle = async () => {
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
    };

    // AT AN ADDRESS THAT NAMES A PLACE: the place is handed as the screen stands, in the form a landing reads.
    await openTheWaitingScreen(GOING_THERE);
    expect(keepReturnTo.mock.calls).toEqual([[PLACE]]);
    // The screen draws again, for a re-send's answer and on coming back to the front: nothing more is handed,
    // and the one line under the button says the re-send's answer and nothing of the hand-over.
    resendEmailVerification.mockResolvedValue({ sent: true });
    emailConfirmationState.mockResolvedValue({ state: 'waiting' });
    await act(async () => {
      Array.from(container.querySelectorAll('button'))
        .find((button) => button.textContent === WORDS.resend)!
        .click();
    });
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new Event('focus'));
    });
    await settle();
    expect(keepReturnTo).toHaveBeenCalledTimes(1);
    expect(answerLine()).toBe(WORDS.answers.sent.words);

    // AT AN ADDRESS THAT NAMES NO PLACE (none, Home, or a way off this site): nothing is handed.
    for (const carried of [
      '',
      `#${ReturnTo.PARAM}=%2F`,
      `#${ReturnTo.PARAM}=${encodeURIComponent('https://evil.example/steal')}`,
    ]) {
      keepReturnTo.mockClear();
      await openTheWaitingScreen(carried);
      await settle();
      expect(keepReturnTo).not.toHaveBeenCalled();
    }

    // THE HAND-OVER CANNOT BE MADE, by a call that fails and by one that cannot be made at all: the
    // screen stands as it stood, with nothing said under its button, and nothing is loaded.
    for (const failure of [
      () => Promise.reject(new Error('The call failed')),
      () => {
        throw new Error('The call could not be made');
      },
    ]) {
      keepReturnTo.mockReset();
      keepReturnTo.mockImplementationOnce(failure);
      await openTheWaitingScreen(GOING_THERE);
      await settle();
      expect(keepReturnTo).toHaveBeenCalledTimes(1);
      expect(container.querySelector('h1')?.textContent).toBe(WORDS.title);
      expect(answerLine()).toBe('');
      expect(locationSpy.replace).not.toHaveBeenCalled();
    }
  });

  it('where the door of a sign-in with a company answers that the email is to be confirmed, the confirmation’s page takes the place of the log-in page and of the sign-up page, inside its own container, at an address that carries where the person was going where the page’s address names it, and shows the waiting screen for the address the door answered, whatever the page says of the session; on that screen Resend shows one same line whatever the re-send answered, and the screen leaves only for a session that answers as its account: brought back to the front it stays where the session waits and where nobody is signed in, and loads the app anew once the address is confirmed', async () => {
    const SENT_TO = 'dana@a-company.example';
    const settle = async () => {
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
    };
    // The stand-in for the browser's address answers its parts as the browser holds them, and the
    // door answers every finish that the email is to be confirmed.
    for (const part of ['pathname', 'search', 'hash'] as const) {
      Object.defineProperty(locationSpy, part, { configurable: true, get: () => realLocation[part] });
    }
    (global as any).fetch = jest.fn(async () => ({
      status: 200,
      statusText: 'OK',
      json: async () => ({ ending: 'confirm-email', provider: 'microsoft', sentTo: SENT_TO }),
    }));
    /** How the router came to the confirmation's page, what it carried there, and the fragment of the address it came to. */
    let arrived: { how: string; state: unknown; fragment: string } | undefined;
    const ArrivalProbe = () => {
      const { state, hash } = useLocation();
      arrived = { how: useNavigationType(), state, fragment: hash };
      return null;
    };
    /** A page a company sent the browser back to, in a router that holds the confirmation's page inside the package's container. */
    async function backFromACompanyAt(page: Page, address: string) {
      await act(async () => root.unmount());
      root = createRoot(container);
      arrived = undefined;
      window.history.replaceState({}, '', address);
      const Began = page.component;
      await act(async () => {
        root.render(
          <MemoryRouter key={address} initialEntries={[address]}>
            <Routes>
              <Route path={`/${page.path}`} element={<Began urlParams={{}} />} />
              <Route
                path={CONFIRMATION}
                element={
                  <>
                    <ArrivalProbe />
                    <AuthenticatedPageContainer page={confirmEmailPage} />
                  </>
                }
              />
            </Routes>
          </MemoryRouter>
        );
      });
      await settle();
    }

    // FROM EACH PAGE: the confirmation's page replaces it, carrying the address the door answered,
    // and shows the waiting screen for that address. Nobody is signed in and the page says nothing
    // of a session that waits. Where the page's address names where the person was going, the
    // confirmation's address carries it on.
    for (const [page, address, carried] of [
      [loginPage, '/login?provider-return', ''],
      [signupPage, '/signup?provider-return', ''],
      [loginPage, `/login?provider-return${GOING_THERE}`, GOING_THERE],
      [signupPage, `/signup?provider-return${GOING_THERE}`, GOING_THERE],
    ] as const) {
      await backFromACompanyAt(page, address);
      expect(arrived).toEqual({ how: 'REPLACE', state: { sentTo: SENT_TO }, fragment: carried });
      expect(container.querySelector('h1')?.textContent).toBe(WORDS.title);
      expect(container.textContent).toContain(SENT_TO);
      expect(container.querySelectorAll('form, input')).toHaveLength(0);
    }

    // WHATEVER THE PAGE SAYS OF THE SESSION: where it says a session waits for another address, the
    // screen still names the address the arrival carried.
    pageSaysTheSessionWaits();
    await act(async () => root.unmount());
    root = createRoot(container);
    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={[{ pathname: CONFIRMATION, state: { sentTo: SENT_TO } }]}>
          <Routes>
            <Route path={CONFIRMATION} element={<AuthenticatedPageContainer page={confirmEmailPage} />} />
          </Routes>
        </MemoryRouter>
      );
    });
    expect(container.querySelector('h1')?.textContent).toBe(WORDS.title);
    expect(container.textContent).toContain(SENT_TO);
    expect(container.textContent).not.toContain(EMAIL);

    // RESEND shows one same line whatever the re-send answered: sent, sent a moment ago, not sent,
    // and a visitor's refusal. It asks nothing more before it shows it, and the screen stays.
    const answerLine = () => container.querySelector('[role="status"], [role="alert"]')?.textContent ?? null;
    const tapResend = async () => {
      const resend = Array.from(container.querySelectorAll('button')).find(
        (button) => button.textContent === WORDS.resend
      );
      await act(async () => {
        (resend as HTMLButtonElement).click();
      });
    };
    const shown: (string | null)[] = [];
    resendEmailVerification
      .mockResolvedValueOnce({ sent: true })
      .mockResolvedValueOnce({ sent: false, whyNot: 'tooSoon' })
      .mockResolvedValueOnce({ sent: false, whyNot: 'notSent' })
      .mockRejectedValueOnce(new Error('User not authorized'));
    for (let tapped = 0; tapped < 4; tapped++) {
      await tapResend();
      shown.push(answerLine());
    }
    expect(resendEmailVerification).toHaveBeenCalledTimes(4);
    expect(shown).toEqual(Array(4).fill(WORDS.answers.tooSoon.words));
    expect(emailConfirmationState).not.toHaveBeenCalled();
    expect(locationSpy.replace).not.toHaveBeenCalled();

    // BROUGHT BACK TO THE FRONT it stays where the session waits and where nobody is signed in, and
    // loads the app anew for a session that answers as its account.
    const broughtToTheFront = async () => {
      await act(async () => {
        document.dispatchEvent(new Event('visibilitychange'));
        window.dispatchEvent(new Event('focus'));
      });
    };
    emailConfirmationState.mockResolvedValueOnce({ state: 'waiting' });
    await broughtToTheFront();
    emailConfirmationState.mockResolvedValueOnce({ state: 'nobody' });
    await broughtToTheFront();
    expect(emailConfirmationState).toHaveBeenCalledTimes(2);
    expect(locationSpy.replace).not.toHaveBeenCalled();
    emailConfirmationState.mockResolvedValueOnce({ state: 'confirmed' });
    await broughtToTheFront();
    expect(locationSpy.replace.mock.calls).toEqual([['/']]);
  });

  it('a mailed link that is handed to the router in place while the waiting screen stands, by a move that adds a history entry and by one that replaces it, is followed as a page opened at the link follows it: the confirm route is asked once, with the link’s value, and the app is loaded anew', async () => {
    const VALUE = 'c0ffee'.padEnd(64, '0');
    const LINK = `${CONFIRMATION}?token=${VALUE}`;
    const settle = async () => {
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
    };
    // The stand-in for the browser's address answers its parts as the browser holds them.
    for (const part of ['pathname', 'search', 'hash'] as const) {
      Object.defineProperty(locationSpy, part, { configurable: true, get: () => realLocation[part] });
    }

    for (const how of ['push', 'replace'] as const) {
      await act(async () => root.unmount());
      root = createRoot(container);
      locationSpy.replace.mockClear();
      pageSaysTheSessionWaits();
      // The route confirms every link it is asked for, and every request is kept.
      const asked: string[] = [];
      (global as any).fetch = jest.fn(async (path: string) => {
        asked.push(path);
        return { status: 200, statusText: 'OK', json: async () => ({ state: 'confirmed' }) };
      });
      let move: ReturnType<typeof useNavigate> | undefined;
      const Mover = () => {
        move = useNavigate();
        return null;
      };
      window.history.replaceState({}, '', CONFIRMATION);
      await act(async () => {
        root.render(
          <MemoryRouter key={how} initialEntries={[CONFIRMATION]}>
            <Mover />
            <Routes>
              <Route path={CONFIRMATION} element={<AuthenticatedPageContainer page={confirmEmailPage} />} />
            </Routes>
          </MemoryRouter>
        );
      });
      await settle();
      // The waiting screen stands, and has asked the route nothing.
      expect(container.querySelector('h1')?.textContent).toBe(WORDS.title);
      expect(asked).toEqual([]);

      // THE LINK IS HANDED IN PLACE: the address the browser holds and the router's both become the
      // link's, and no page is loaded.
      await act(async () => {
        if (how === 'push') {
          window.history.pushState({}, '', LINK);
        } else {
          window.history.replaceState({}, '', LINK);
        }
        move!(LINK, { replace: how === 'replace' });
      });
      await settle();

      // The link is followed, once: the route is asked with its value, and what a confirmation loads is loaded.
      expect(asked).toEqual([`${routes.verifyEmail.path}?token=${VALUE}`]);
      expect(locationSpy.replace.mock.calls).toEqual([['/']]);
    }
  });
});
