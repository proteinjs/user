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

/**
 * `GET /user/provider-app-return`: the one address a sign-in that began inside the product's own
 * app returns to. The callback sends the window that app opened here, and the device hands that
 * load to the app, so the address is loaded as a page only by a browser that is no such window.
 * `ProviderSignIn` answers that load one fixed thing. It is handed the response alone: nothing of
 * the request is read.
 */
export const providerAppReturn: Route = {
  path: routes.providerAppReturn.path,
  method: routes.providerAppReturn.method,
  onRequest: async (_request: any, response): Promise<void> => {
    ProviderSignIn.appReturn(response);
  },
};
