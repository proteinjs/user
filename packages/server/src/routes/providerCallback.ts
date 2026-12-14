import { Route } from '@proteinjs/server-api';
import { routes } from '@proteinjs/user';
import { ProviderSignIn } from '../authentication/providers/ProviderSignIn';

/**
 * `POST /user/provider-callback`: where a company that answers a sign-in with a posted form sends
 * the browser back. Answered by `ProviderSignIn`, which takes the answer only where the company
 * the sign-in was begun with is one that answers this way. It opens no session, and sends the
 * browser on to a page.
 */
export const providerCallback: Route = {
  path: routes.providerCallback.path,
  method: routes.providerCallback.method,
  onRequest: async (request: any, response): Promise<void> => {
    await new ProviderSignIn(request, response).callback('form_post');
  },
};

/**
 * `GET /user/provider-callback`: the same path, for a company that answers a sign-in in the
 * address. Answered by `ProviderSignIn` in the same way.
 */
export const providerCallbackByQuery: Route = {
  path: routes.providerCallbackByQuery.path,
  method: routes.providerCallbackByQuery.method,
  onRequest: async (request: any, response): Promise<void> => {
    await new ProviderSignIn(request, response).callback('query');
  },
};
