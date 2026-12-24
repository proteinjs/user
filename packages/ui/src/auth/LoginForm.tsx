import React, { useState } from 'react';
import { getPasskeysService, PasskeyAddStep, PasskeyCeremonies } from '@proteinjs/user';
import { AuthTextField } from './AuthTextField';
import { AuthButton } from './AuthButton';
import { AuthFormError } from './AuthFormError';
import { AuthApi, SignInSecondStep } from './AuthApi';
import { AuthFormFields } from './AuthFormFields';
import { AuthFieldErrors, AuthValidation } from './AuthValidation';
import { SignInPageFacts } from './SignInPageFacts';
import { SignInProviderButtons, SignInTries } from './SignInProviderButtons';
import type { InPlaceHost } from './SignInProviderReturn';

type LoginField = 'email' | 'password';

/**
 * The log-in form: Email, Password, the form's own error line and Log in. The one form every page that
 * logs a person in renders: the log-in page, and the email confirmation's page under its own title.
 *
 * `destination` is the address loaded once the log-in has made the session. LOADED ANEW, replacing this
 * page in history: a full navigation (the fresh load renders under the just-established session), but
 * it replaces the page that holds the form rather than pushing the destination on top of it. Left in
 * history, that page sits one back-forward entry behind the destination, and a signed-in person's back
 * gesture from a route the app pushed afterwards can land on it — a page a signed-in person can never
 * be on. Replacing it makes the destination the base of their history.
 *
 * `onSecondStep` is what the form does when the door answers the password with a passkey step instead of
 * a session (an account that must use a passkey): no session exists yet, so nothing is loaded, and the
 * step with the address just typed is handed to the page, which draws it in the form's place
 * (`usePasskeyStep`, `SignInPasskeyStep`). Every page that renders the form says what it does with a
 * step: the property is not optional.
 *
 * `onPasskeyPrompt` is what the form does where a person who has just logged in is to be asked to add a
 * passkey: the session is open, the add is begun (`passkeyPromptStep`), and the begun step is handed to
 * the page, which draws its prompt in the form's place; the destination is loaded once the prompt is
 * over. A page that shows no prompt says so with `null`, and its log-in makes no call beyond the door's.
 * Every page that renders the form says which it is: the property is not optional.
 *
 * `tries` is what a page that hosts the slot of other ways to log in holds of its tries
 * (`useSignInTries`): the form draws the slot (`SignInProviderButtons`), tells the page when its own
 * submit begins, so that whatever the page was saying goes, and takes no submit while a row's try is
 * out. A page that hosts no slot says so with `null`, and its form is the two fields and the one
 * button. Every page that renders the form says which it is: the property is not optional.
 *
 * `aboveFields` is said by a page whose rows stand above the form's fields: the log-in page. The form
 * then draws the slot before its fields, with the divider under the rows, and its own button is still
 * the one a press of Enter in a field submits. With none said the slot stands under the form's button.
 *
 * `keptForLogInShown` is whether the page shows, above the fields, the line of what a sign-in with a
 * company kept for one log-in (`SignInTries.keptForLogInShown`): true only while that line is what the
 * page's message place draws. A log-in made while it is, by the form's own button or by the passkey
 * row, says so to its door with the request that logs the person in, and no other request says it. A
 * page that shows no such line says `false`. Every page that renders the form says which it is: the
 * property is not optional.
 *
 * `inPlace` is what a page that hosts the slot hands its rows for a try that is finished on the page
 * itself, where the product's own app ran it and the browser never left: which page it is, and the one
 * place that follows what such a try came to (`useProviderReturn`). The form hands it on to the slot as
 * it is. A page that hosts no slot says so with `null`. Every page that renders the form says which it
 * is: the property is not optional.
 *
 * `companiesAlone` is said by a page whose slot is the companies' rows alone, with no row that logs a
 * person in with a passkey alone (`SignInProviderButtons`): the email confirmation's page, on the
 * screen a mailed link opens. With none said the slot is the log-in page's.
 */
export function LoginForm({
  destination,
  onSecondStep,
  onPasskeyPrompt,
  tries,
  keptForLogInShown,
  inPlace,
  companiesAlone,
  aboveFields,
}: {
  destination: string;
  onSecondStep: (secondStep: SignInSecondStep, address: string) => Promise<void>;
  onPasskeyPrompt: ((begun: PasskeyAddStep) => void) | null;
  tries: SignInTries | null;
  keptForLogInShown: boolean;
  inPlace: InPlaceHost | null;
  companiesAlone?: boolean;
  aboveFields?: boolean;
}) {
  const [fieldErrors, setFieldErrors] = useState<AuthFieldErrors<LoginField>>({});
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  const clearFieldError = (name: LoginField) =>
    setFieldErrors((errors) => (errors[name] ? { ...errors, [name]: undefined } : errors));

  const onSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    // One page holds one try: while a row of the slot is at work the form takes no submit.
    if (tries?.out) {
      return;
    }

    // The fields' values as they are NOW, read from the form — a password manager or autofill
    // that wrote a field without an input event is only in the DOM (AuthFormFields).
    const form = event.currentTarget;
    const { email, password } = AuthFormFields.read(form, ['email', 'password'] as const);
    const invalid = AuthValidation.login({ email, password });
    setFieldErrors(invalid ?? {});
    if (invalid) {
      AuthFormFields.focusFirstInvalid(form, invalid);
      return;
    }

    setError(undefined);
    // A try begins: every sentence the page was saying above the fields goes with the form's own line.
    tries?.begin();
    setBusy(true);
    try {
      const secondStep = await new AuthApi().login(email.trim(), password, keptForLogInShown);
      if (secondStep) {
        // The page takes the form's place with the step: the form stays as it is until then.
        await onSecondStep(secondStep, email.trim());
        return;
      }

      // The session is open. On a page that shows the passkey prompt the person may be asked to add a
      // passkey before the destination loads; whatever comes of asking, the log-in stands as answered.
      const begun = onPasskeyPrompt ? await passkeyPromptStep(password) : undefined;
      if (begun && onPasskeyPrompt) {
        onPasskeyPrompt(begun);
        return;
      }

      window.location.replace(destination);
    } catch (error: any) {
      setError(error.message);
      setBusy(false);
    }
  };

  // The slot of other ways to log in, where the page hosts one.
  const slot = tries && inPlace && (
    <SignInProviderButtons
      tries={tries}
      destination={destination}
      formOut={busy}
      keptForLogInShown={keptForLogInShown}
      inPlace={inPlace}
      companiesAlone={companiesAlone}
      aboveFields={aboveFields}
      onTry={() => {
        // A row's try takes away the form's own line and the lines under its two fields.
        setError(undefined);
        setFieldErrors({});
      }}
    />
  );

  return (
    <form onSubmit={onSubmit} noValidate>
      {aboveFields && slot}
      {/* 'username' (not 'email'): this is the credential identifier password managers
          fill from the saved login; type='email' still gives the email keyboard. */}
      <AuthTextField
        label='Email'
        name='email'
        onChange={() => clearFieldError('email')}
        error={fieldErrors.email}
        type='email'
        autoComplete='username'
        disabled={busy}
      />
      <AuthTextField
        label='Password'
        name='password'
        onChange={() => clearFieldError('password')}
        error={fieldErrors.password}
        password
        autoComplete='current-password'
        disabled={busy}
      />
      <AuthFormError message={error} />
      {/* While a row's try is out the button takes no tap and shows no busy mark: the row shows it. */}
      <AuthButton busy={busy} disabled={!!tries?.out}>
        Log in
      </AuthButton>
      {!aboveFields && slot}
    </form>
  );
}

/**
 * THE PASSKEY PROMPT'S BEGIN, right after the door answered that the session is open. Resolves to the
 * begun add step where the person is to be asked to add a passkey, and to nothing where they are not.
 *
 * In order, each only where the one before holds: the page says the product has the prompt on
 * (`SignInPageFacts`); this device itself can make a passkey; the keyboard is let go, while the form's
 * button still shows its busy mark, so the prompt does not arrive under a finger as the keyboard
 * leaves; the passkey service's list says the prompt is due for this account; and the add is begun,
 * confirmed by the password the person has just typed and said to be begun for the prompt. With the
 * page's fact off no call is made beyond the door's.
 *
 * `password` is the submit's own value. It is handed to the one begin and kept nowhere: no state, no
 * store, and nothing a later render reads holds it.
 *
 * Nothing here changes what the log-in answered. A question that raises, a call that fails or is
 * refused: each reads as no prompt, and the form goes on to its destination.
 */
async function passkeyPromptStep(password: string): Promise<PasskeyAddStep | undefined> {
  try {
    if (!SignInPageFacts.passkeyPromptAfterLogin() || !(await new PasskeyCeremonies().createsOnThisDevice())) {
      return undefined;
    }

    (document.activeElement as HTMLElement | null)?.blur?.();
    const passkeys = getPasskeysService();
    if (!(await passkeys.list()).promptAfterLogin) {
      return undefined;
    }

    return await passkeys.beginAdd({ password }, 'promptAfterLogin');
  } catch {
    return undefined;
  }
}
