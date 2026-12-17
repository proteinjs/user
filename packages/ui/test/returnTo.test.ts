import { readdirSync, readFileSync, statSync } from 'fs';
import { join, relative } from 'path';
import { ReturnTo } from '../src/auth/ReturnTo';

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

  it.each([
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
  ])('refuses %s and lands on home', (_case, value) => {
    expect(ReturnTo.landing(`#${ReturnTo.PARAM}=${encodeURIComponent(value)}`)).toBe(ReturnTo.HOME);
  });

  it('with no returnTo at all lands on home', () => {
    expect(ReturnTo.landing('')).toBe('/');
    expect(ReturnTo.landing('#other=1')).toBe('/');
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
