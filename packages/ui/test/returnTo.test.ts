import { readdirSync, readFileSync, statSync } from 'fs';
import { join, relative } from 'path';
import { ReturnTo } from '../src/auth/ReturnTo';

/** Values the same-origin rule refuses, each with what it is. */
const REFUSED: [string, string][] = [
  ['an absolute https URL', 'https://evil.example/steal'],
  ['an absolute http URL', 'http://evil.example/steal'],
  ['a protocol-relative URL', '//evil.example/steal'],
  ['a backslash-slashed host', '/\\evil.example/steal'],
  ['a tab smuggled before the host', '/\t/evil.example/steal'],
  ['a newline smuggled before the host', '/\n/evil.example/steal'],
  ['a dot-dot that resolves to a protocol-relative path', '/..//evil.example/steal'],
  ['a javascript: value', 'javascript:alert(1)'],
  ['a data: value', 'data:text/html,hi'],
  ['a scheme-less host', 'evil.example/steal'],
  ['a bare relative path', 'document?id=42'],
  ['an empty value', ''],
];

/**
 * The same-origin rule in full, over the fragment as the login page reads it: a path that
 * begins with `/` and stays on its origin when resolved is the landing (in its resolved form);
 * everything else — and no value at all — is home.
 */
describe('ReturnTo.landing', () => {
  it('honours a same-origin path, keeping its query and hash', () => {
    expect(ReturnTo.landing('#returnTo=%2Fdocument%3Fid%3D42%26invite%3Dabc')).toBe('/document?id=42&invite=abc');
    expect(ReturnTo.landing('#returnTo=%2Fa%2Fb%23section')).toBe('/a/b#section');
    expect(ReturnTo.landing('#returnTo=%2F')).toBe('/');
    // Other parameters beside it do not matter, in either order.
    expect(ReturnTo.landing('#x=1&returnTo=%2Fdocument&y=2')).toBe('/document');
    // The fragment's own `#` is optional.
    expect(ReturnTo.landing('returnTo=%2Fdocument')).toBe('/document');
  });

  it('lands the resolved path, never the raw value', () => {
    // A space is not a URL character; the browser would resolve it — the landing already has.
    expect(ReturnTo.landing('#returnTo=%2Fa%20b%3Fq%3Dc%20d')).toBe('/a%20b?q=c%20d');
    // An encoded slash pair stays a path segment on this origin — it is not a host.
    expect(ReturnTo.landing('#returnTo=%2F%252F%252Fevil.example')).toBe('/%2F%2Fevil.example');
  });

  it.each(REFUSED)('refuses %s and lands on home', (_case, value) => {
    expect(ReturnTo.landing(`#${ReturnTo.PARAM}=${encodeURIComponent(value)}`)).toBe(ReturnTo.HOME);
  });

  it('with no returnTo at all lands on home', () => {
    expect(ReturnTo.landing('')).toBe('/');
    expect(ReturnTo.landing('#other=1')).toBe('/');
  });
});

/**
 * WHERE A PERSON WAS GOING, HANDED ON. A link or a move to a sign-in page carries the place as that
 * page's fragment (`onto`), in the form `landing` reads; and a place the server answered is judged
 * by the same rule before a page goes there (`answered`).
 */
describe('ReturnTo.onto and ReturnTo.answered', () => {
  const PLACE = '/document?id=42&invite=abc';
  const CARRIED = `#${ReturnTo.PARAM}=${encodeURIComponent(PLACE)}`;
  const SIGN_IN_PAGES = [
    '/login',
    '/login/forgot-password',
    '/login/password-reset',
    '/signup',
    '/account/verify-email',
  ];

  /** An address as a router holds it. */
  const at = (address: string) => {
    const { pathname, search, hash } = new URL(address, 'https://this-site.invalid');
    return { pathname, search, hash };
  };

  it('onto carries the place: a sign-in page hands on what its fragment names; any other page names itself by its path and query, also where its own fragment holds a returnTo; and Home, a sign-in page that names none and a value the rule refuses add nothing', () => {
    for (const page of SIGN_IN_PAGES) {
      // A sign-in page hands on what it was handed, to whichever page is asked for...
      expect(ReturnTo.onto('/signup', at(`${page}${CARRIED}`))).toBe(`/signup${CARRIED}`);
      // ... and is never a place itself, with a query of its own or without.
      expect(ReturnTo.onto('/login', at(page))).toBe('/login');
      expect(ReturnTo.onto('/login', at(`${page}?token=abc`))).toBe('/login');
    }
    // A sign-in page is known as a router matches its address: whatever its capitals, with a slash at its end.
    expect(ReturnTo.onto('/signup', at(`/Login/${CARRIED}`))).toBe(`/signup${CARRIED}`);
    // What is written is what `landing` reads back.
    expect(ReturnTo.landing(ReturnTo.onto('/signup', at(`/login${CARRIED}`)).split('#')[1])).toBe(PLACE);

    // Any other page names itself, by its path and its query...
    expect(ReturnTo.onto('/login', at(PLACE))).toBe(`/login${CARRIED}`);
    // ... and its own fragment does not ride, nor is it read as handing a place on.
    expect(ReturnTo.onto('/login', at(`${PLACE}#${ReturnTo.PARAM}=%2Felsewhere`))).toBe(`/login${CARRIED}`);
    expect(ReturnTo.onto('/login', at('/document#section'))).toBe(`/login#${ReturnTo.PARAM}=%2Fdocument`);

    // Home is no place, as a page and as what a fragment names.
    expect(ReturnTo.onto('/login', at('/'))).toBe('/login');
    expect(ReturnTo.onto('/signup', at(`/login#${ReturnTo.PARAM}=%2F`))).toBe('/signup');
    // A value the rule refuses is no place, in a sign-in page's fragment and as a page's own address.
    for (const [, value] of REFUSED) {
      expect(ReturnTo.onto('/signup', at(`/login#${ReturnTo.PARAM}=${encodeURIComponent(value)}`))).toBe('/signup');
    }
    expect(ReturnTo.onto('/login', { pathname: '//evil.example/steal', search: '', hash: '' })).toBe('/login');
  });

  it('answered judges a place the server answered as landing judges a fragment: the resolved path, and home for none and for anything the rule refuses', () => {
    expect(ReturnTo.answered(PLACE)).toBe(PLACE);
    expect(ReturnTo.answered('/a b?q=c d')).toBe('/a%20b?q=c%20d');
    for (const [, value] of REFUSED) {
      expect(ReturnTo.answered(value)).toBe(ReturnTo.HOME);
    }
    for (const none of [undefined, null, 42, { path: PLACE }, [PLACE]]) {
      expect(ReturnTo.answered(none)).toBe(ReturnTo.HOME);
    }
  });
});

/**
 * WHAT THE PAGES KEEP IN THE BROWSER FROM ONE LOAD TO THE NEXT: nothing. Where a sign-in lands rides
 * the address (`ReturnTo`), and so does everything else a page here needs once the browser has been
 * to another site and back: it is in the address the browser comes back to, or with the route that
 * began the trip. A browser may hand a page that comes back an older copy of a store, so a page that
 * leaned on one would lose what it put there. The rule is read from the source itself, comments and
 * all: no file of the pages names a store of the browser.
 */
describe('what the pages keep in the browser from one load to the next', () => {
  const SRC = join(__dirname, '..', 'src');
  const A_STORE =
    /\b(sessionStorage|localStorage|indexedDB|cookieStore)\b|\bdocument\s*\.\s*cookie\b|\bwindow\s*\.\s*name\b/;
  const filesUnder = (folder: string): string[] =>
    readdirSync(folder).reduce<string[]>((found, name) => {
      const path = join(folder, name);
      return found.concat(statSync(path).isDirectory() ? filesUnder(path) : [path]);
    }, []);

  it('nothing: no source file of the pages names a store of the browser', () => {
    const sources = filesUnder(SRC).filter((path) => /\.tsx?$/.test(path));
    expect(sources.length).toBeGreaterThan(0);

    const naming = sources
      .filter((path) => A_STORE.test(readFileSync(path, 'utf8')))
      .map((path) => relative(SRC, path));

    expect(naming).toEqual([]);
  });
});
