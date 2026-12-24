/**
 * @jest-environment jsdom
 * @jest-environment-options {"customExportConditions": ["node", "node-addons"]}
 *
 * A successful sign-in lands where the login URL's `#returnTo=` asked — when that is a same-origin
 * path — and on home otherwise. The return address rides the fragment, so no server is handed it.
 *
 * The class this pins down: a page that needs a session sent the person to `/login#returnTo=<its
 * own address>`, and the login page landed every sign-in on `/`. The person signed in to open one
 * thing and had to find it again.
 *
 * The invariant has two halves and both are asserted as OUTCOMES on `window.location`: the
 * navigation after a sign-in is `replace(<returnTo>)` for a same-origin path, and `replace('/')`
 * for anything that would leave the origin (an absolute URL, a protocol-relative `//host`, a
 * `javascript:` value) or for no return-to at all. `href` is never assigned (the push the history
 * suite forbids).
 */
import React from 'react';
import { createRoot, Root } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { MemoryRouter, Route, Routes, useLocation, useNavigationType } from 'react-router-dom';
import { SIGN_IN_PAGE_FACTS_SCRIPT_KEY, UserAuth } from '@proteinjs/user';
import { loginPage } from '../src/pages/Login';

declare global {
  // eslint-disable-next-line no-var
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const EMAIL = 'ada@example.com';
const PASSWORD = 'correct horse battery';
const RETURN_TO = '/document?id=7f3c1c2a-1c0e-4d3b-9a5e-2b6c7d8e9f01&invite=b2f0c4d6e8a1';

/** A stand-in for `window.location` that records where the page went after the sign-in. */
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
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  installLocationSpy();
  // A signed-out person, on a page that says sign-up is open (user-server SignInPageFactsScript), so no product
  // registration is asked for.
  jest.spyOn(UserAuth, 'isLoggedIn').mockReturnValue(false);
  (globalThis as any).proteinjs = { [SIGN_IN_PAGE_FACTS_SCRIPT_KEY]: { signupOpen: true } };
  // The sign-in door accepts, so a submit runs through to the landing.
  (global as any).fetch = jest.fn(async () => ({ status: 200, statusText: 'OK', json: async () => ({}) }));
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  Object.defineProperty(window, 'location', { configurable: true, value: realLocation });
  delete (global as any).fetch;
  delete (globalThis as any).proteinjs;
  jest.restoreAllMocks();
});

/** Renders the login page at `url` — the fragment is what the page reads its return-to from. */
async function renderLogin(url: string) {
  const Login = loginPage.component;
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={[url]}>
        <Login urlParams={{}} />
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

async function signIn() {
  const press = () =>
    act(async () => {
      (container.querySelector('button[type="submit"]') as HTMLButtonElement).click();
    });
  fillSilently(field('Email'), EMAIL);
  // The page draws its Password field second: where it is not up yet, one press brings it.
  if (!document.getElementById('auth-field-Password')) {
    await press();
  }
  fillSilently(field('Password'), PASSWORD);
  await press();
}

/** The one navigation the sign-in made, as an outcome: what `replace` received. */
function landing(): string {
  expect(locationSpy.replace).toHaveBeenCalledTimes(1);
  expect(locationSpy.hrefSets).toEqual([]);
  return locationSpy.replace.mock.calls[0][0];
}

describe('a sign-in honours the login URL’s returnTo', () => {
  it('lands on the same-origin path the URL asked for, query and all', async () => {
    await renderLogin(`/login#returnTo=${encodeURIComponent(RETURN_TO)}`);
    await signIn();
    expect(landing()).toBe(RETURN_TO);
  });

  it('survives the sign-in’s own round trip: a refused attempt, then the sign-in, still lands there', async () => {
    (global as any).fetch = jest
      .fn()
      .mockResolvedValueOnce({ status: 200, statusText: 'OK', json: async () => ({ error: 'Wrong password' }) })
      .mockResolvedValueOnce({ status: 200, statusText: 'OK', json: async () => ({}) });
    await renderLogin(`/login#returnTo=${encodeURIComponent(RETURN_TO)}`);
    await signIn();
    expect(container.textContent).toContain('Wrong password');
    expect(locationSpy.replace).not.toHaveBeenCalled();
    await signIn();
    expect(landing()).toBe(RETURN_TO);
  });

  it.each([
    ['an absolute URL', 'https://evil.example/steal'],
    ['a protocol-relative URL', '//evil.example/steal'],
    ['a javascript: value', 'javascript:alert(document.cookie)'],
  ])('refuses %s — it lands on home', async (_case, value) => {
    await renderLogin(`/login#returnTo=${encodeURIComponent(value)}`);
    await signIn();
    expect(landing()).toBe('/');
  });

  it('reads the return address from the fragment only: a returnTo in the query lands on home', async () => {
    await renderLogin(`/login?returnTo=${encodeURIComponent(RETURN_TO)}`);
    await signIn();
    expect(landing()).toBe('/');
  });

  it('with no returnTo lands on home', async () => {
    await renderLogin('/login');
    await signIn();
    expect(landing()).toBe('/');
  });

  it('a signed-in person who loads the login page is sent, in its place and with no form drawn, to the address the page was given', async () => {
    jest.spyOn(UserAuth, 'isLoggedIn').mockReturnValue(true);
    let arrived: { at: string; how: string } | undefined;
    const Elsewhere = () => {
      const location = useLocation();
      arrived = { at: `${location.pathname}${location.search}`, how: useNavigationType() };
      return null;
    };
    const Login = loginPage.component;
    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={[`/login#returnTo=${encodeURIComponent(RETURN_TO)}`]}>
          <Routes>
            <Route path='/login' element={<Login urlParams={{}} />} />
            <Route path='*' element={<Elsewhere />} />
          </Routes>
        </MemoryRouter>
      );
    });

    expect(arrived).toEqual({ at: RETURN_TO, how: 'REPLACE' });
    expect(container.querySelector('form')).toBeNull();
    // A move inside the page: the session is the one the page was loaded under, so nothing is loaded anew.
    expect(locationSpy.replace).not.toHaveBeenCalled();
  });
});
