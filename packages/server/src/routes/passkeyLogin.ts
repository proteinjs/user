import { Route } from '@proteinjs/server-api';
import { routes } from '@proteinjs/user';
import { PasskeyLogin } from '../authentication/passkeys/PasskeyLogin';

/**
 * `POST /user/passkey-login`: a log-in by a passkey alone, with nothing typed. One path, two
 * bodies — an empty one begins, `{ passkey }` finishes — answered by `PasskeyLogin`, which says
 * what each body is asked and what it is told. Where the product has not turned passkeys on for
 * every account the path answers 404.
 */
export const passkeyLogin: Route = {
  path: routes.passkeyLogin.path,
  method: routes.passkeyLogin.method,
  onRequest: async (request: any, response): Promise<void> => {
    await new PasskeyLogin(request, response).answer();
  },
};
