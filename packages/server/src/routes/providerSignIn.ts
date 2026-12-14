import { Route } from '@proteinjs/server-api';
import { routes } from '@proteinjs/user';
import { ProviderSignIn } from '../authentication/providers/ProviderSignIn';

/**
 * `POST /user/provider-sign-in`: a sign-in with a company, begun and finished. One path, two
 * bodies — `{ provider, landing }` begins, an empty one finishes — answered by `ProviderSignIn`,
 * which says what each body is asked and what it is told. Where the product has turned no company
 * on the path answers 404.
 */
export const providerSignIn: Route = {
  path: routes.providerSignIn.path,
  method: routes.providerSignIn.method,
  onRequest: async (request: any, response): Promise<void> => {
    await new ProviderSignIn(request, response).answer();
  },
};
