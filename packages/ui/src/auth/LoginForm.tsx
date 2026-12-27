import React, { useEffect, useRef, useState } from 'react';
import { Box, Typography } from '@mui/material';
import { useLocation, useNavigate } from 'react-router-dom';
import { getPasskeysService, PasskeyAddStep, PasskeyCeremonies, SignupAnswer, uiRoutes } from '@proteinjs/user';
import { AuthTextField } from './AuthTextField';
import { AuthButton } from './AuthButton';
import { AuthFormError } from './AuthFormError';
import { AuthApi, SignInSecondStep } from './AuthApi';
import { AuthFormFields } from './AuthFormFields';
import { AuthPageProducts } from './AuthPageProduct';
import { AuthFieldErrors, AuthValidation } from './AuthValidation';
import { SignInPageFacts } from './SignInPageFacts';
import { COLUMN_STEP, SignInProviderButtons, SignInTries } from './SignInProviderButtons';
import type { InPlaceHost } from './SignInProviderReturn';
import { ReturnTo } from './ReturnTo';
import type { ConfirmEmailLocationState } from '../pages/ConfirmEmail';

type LoginField = 'email' | 'password';

/**
 * The form's own words, each kept here and nowhere else: the labels of its two fields, and what its
 * buttons read. `next` is the button of a form that draws its Password field second, while that
 * field is not up yet: its press sends nothing. `logIn` is the button whose press logs a person in.
 * `createAccount` is the second, quieter button whose press makes an account with the two fields.
 */
export const LOGIN_FORM_WORDS = {
  email: 'Email',
  password: 'Password',
  next: 'Continue',
  logIn: 'Log in',
  createAccount: 'Create account',
} as const;

/** Which of the form's two acts is out: the log-in, or the making of an account. */
type FormAct = 'logIn' | 'createAccount';

const WORDS = LOGIN_FORM_WORDS;

/**
 * The log-in form: Email, Password, the form's own error line and its one button. The one form every
 * page that logs a person in renders: the log-in page, and the email confirmation's page under its
 * own title.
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
 * `keptForLogInShown` is whether the page shows the line of what a sign-in with a company kept for
 * one log-in (`SignInTries.keptForLogInShown`): true only while that line is what the page's step for
 * one log-in shows under its title (`KeptForLogInStep`). A log-in made while it is, by the form's own
 * button, says so to its door with the request that logs the person in, and no other request says
 * it. The slot is handed the same fact for its passkey row, and no screen draws a row while the line
 * shows. A page that shows no such line says `false`. Every page that renders the form says which it
 * is: the property is not optional.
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
 *
 * `passwordSecond` is said by a page whose form draws its Password field second: the log-in page.
 * The form then first paints with the Email field alone, and no field for a password stands in the
 * page, shown or hidden. The first press of its button, or of Enter in the Email field, sends
 * nothing and begins no try, so whatever the page says above its rows stays: with no address the
 * Email field is marked and holds the cursor, and with one the Password field is drawn under it with
 * the cursor in it, beside the Email field as it was. From there the form is the form of every other
 * page. The one fact the form keeps of this is whether the Password field is drawn: once drawn it
 * stays for the form's life, and a form that is mounted anew stands at its first paint again. With
 * none said both fields stand from the first paint.
 *
 * `offersAccount` is said by a page whose step for a password also makes an account: the log-in
 * page's first screen, where the page says sign-up is open. Once the Password field is up a second,
 * quieter button, Create account, stands under Log in, with the product's sentence above it
 * (`AuthPageProduct.signupAgreementSentence`) and the hidden field for the product's check. The step
 * is the same for every address, and the form asks nothing of the server to draw it. Create account
 * sends the two fields to the sign-up door as they stand at the press (`AuthApi.signup`), with the
 * hidden field and the product's timing token (`AuthPageProduct.signupFormToken`): the token is asked
 * for as the step comes up, and again after a refused sign-up. Where the door's answer names the
 * address its mail went to, the email confirmation's page takes this page's place with that address,
 * the same screen for every address; on its empty answer the destination is loaded anew,
 * replacing the page, as after a log-in. A refusal's sentence stands in the form's own line. Enter in a field still presses Log in. With none said no such button stands.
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
  passwordSecond,
  offersAccount,
}: {
  destination: string;
  onSecondStep: (secondStep: SignInSecondStep, address: string) => Promise<void>;
  onPasskeyPrompt: ((begun: PasskeyAddStep) => void) | null;
  tries: SignInTries | null;
  keptForLogInShown: boolean;
  inPlace: InPlaceHost | null;
  companiesAlone?: boolean;
  aboveFields?: boolean;
  passwordSecond?: boolean;
  offersAccount?: boolean;
}) {
  const [fieldErrors, setFieldErrors] = useState<AuthFieldErrors<LoginField>>({});
  const [error, setError] = useState<string | undefined>();
  /** The act that is out, whose button shows its busy mark: while one is out every field and button waits. */
  const [out, setOut] = useState<FormAct | undefined>();
  const busy = !!out;
  /** Whether the Password field is drawn: from the first paint, or from the first press where it comes second. */
  const [passwordUp, setPasswordUp] = useState(!passwordSecond);
  const formRef = useRef<HTMLFormElement>(null);
  // The router's address of the page that draws the form, and its move: where the door's answer names
  // an address, the confirmation's page takes the page's place, carrying where the person was going.
  const location = useLocation();
  const navigate = useNavigate();
  /** Whether Create account stands: on a form that offers an account, once its Password field is up. */
  const accountShown = !!offersAccount && passwordUp;
  // The product's timing token for the making of an account, where the form offers one.
  const [timingToken] = useState(() =>
    offersAccount ? AuthPageProducts.registered()?.signupFormToken?.() : undefined
  );
  useEffect(() => {
    if (accountShown) {
      timingToken?.renew();
    }
  }, [accountShown, timingToken]);

  const clearFieldError = (name: LoginField) =>
    setFieldErrors((errors) => (errors[name] ? { ...errors, [name]: undefined } : errors));

  const onSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    // One page holds one try: while a row of the slot is at work, or an act of the form's own is out,
    // the form takes no submit.
    if (tries?.out || busy) {
      return;
    }

    // The fields' values as they are NOW, read from the form — a password manager or autofill
    // that wrote a field without an input event is only in the DOM (AuthFormFields).
    const form = event.currentTarget;
    const { email, password } = AuthFormFields.read(form, ['email', 'password'] as const);
    const invalid = AuthValidation.login({ email, password });
    if (!passwordUp) {
      // The first press of a form that draws its Password field second: only the Email field
      // stands, so only its mark is read. Nothing is sent and no try begins.
      const noAddress = invalid?.email ? { email: invalid.email } : undefined;
      setFieldErrors(noAddress ?? {});
      if (noAddress) {
        AuthFormFields.focusFirstInvalid(form, noAddress);
        return;
      }

      setPasswordUp(true);
      return;
    }

    setFieldErrors(invalid ?? {});
    if (invalid) {
      AuthFormFields.focusFirstInvalid(form, invalid);
      return;
    }

    setError(undefined);
    // A try begins: every sentence the page was saying above the fields goes with the form's own line.
    tries?.begin();
    setOut('logIn');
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
      setOut(undefined);
    }
  };

  /**
   * The press of Create account: the two fields as they stand, held to the sign-up's own checks, then
   * sent to the sign-up door with the hidden field and the product's token.
   */
  const onCreateAccount = async () => {
    const form = formRef.current;
    if (!form || tries?.out || busy) {
      return;
    }

    const { email, password, website } = AuthFormFields.read(form, ['email', 'password', 'website'] as const);
    const invalid = AuthValidation.signup({ name: '', email, password, confirmPassword: '' }, false);
    const marked: AuthFieldErrors<LoginField> = invalid ? { email: invalid.email, password: invalid.password } : {};
    setFieldErrors(marked);
    if (invalid) {
      AuthFormFields.focusFirstInvalid(form, marked);
      return;
    }

    setError(undefined);
    tries?.begin();
    setOut('createAccount');
    let answer: SignupAnswer;
    try {
      const formToken = timingToken && (await timingToken.forSubmit());
      answer = await new AuthApi().signup({ email: email.trim(), password }, undefined, {
        website,
        ...(formToken !== undefined && { formToken }),
      });
    } catch (error: any) {
      setError(error.message);
      setOut(undefined);
      // A refused sign-up asks the product for a new token: the next press carries a fresh one.
      timingToken?.renew();
      return;
    }

    if (answer.sentTo) {
      // The door names the address its mail went to: the email confirmation's page takes this page's
      // place, replacing its history entry, with that address in the move's state and where the person
      // was going carried on, as a sign-in with a company that went on as a sign-up does. A move inside
      // the page: nothing is loaded anew.
      const carried: ConfirmEmailLocationState = { sentTo: answer.sentTo };
      navigate(ReturnTo.onto(`/${uiRoutes.account.verifyEmail}`, location), { replace: true, state: carried });
      return;
    }

    // Loaded anew, replacing this page, as after a log-in: the load renders under the session the
    // sign-up made.
    window.location.replace(destination);
  };

  const AgreementSentence = accountShown ? AuthPageProducts.registered()?.signupAgreementSentence : undefined;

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
    <form ref={formRef} onSubmit={onSubmit} noValidate>
      {aboveFields && slot}
      {/* 'username' (not 'email'): this is the credential identifier password managers
          fill from the saved login; type='email' still gives the email keyboard. */}
      <AuthTextField
        label={WORDS.email}
        name='email'
        onChange={() => clearFieldError('email')}
        error={fieldErrors.email}
        type='email'
        autoComplete='username'
        disabled={busy}
      />
      {/* Where it comes second it is drawn by the first press and takes the cursor as it arrives. */}
      {passwordUp && (
        <AuthTextField
          label={WORDS.password}
          name='password'
          onChange={() => clearFieldError('password')}
          error={fieldErrors.password}
          password
          autoComplete='current-password'
          autoFocus={passwordSecond}
          disabled={busy}
        />
      )}
      <AuthFormError message={error} />
      {/* While a row's try, or the form's other act, is out the button takes no tap and shows no busy
          mark: the row, or the other button, shows it. */}
      <AuthButton busy={out === 'logIn'} disabled={!!tries?.out || out === 'createAccount'}>
        {passwordUp ? WORDS.logIn : WORDS.next}
      </AuthButton>
      {accountShown && (
        <>
          {AgreementSentence && (
            <Typography
              component='p'
              sx={{
                m: 0,
                mt: `${COLUMN_STEP}px`,
                mb: `${COLUMN_STEP}px`,
                fontSize: '0.875rem',
                lineHeight: '20px',
                color: 'text.secondary',
              }}
            >
              <AgreementSentence />
            </Typography>
          )}
          {/* The hidden field: no person sees or reaches it (out of sight, out of the tab order), so a
              value in it is bot-shaped, for the product's check to judge. */}
          <Box
            aria-hidden='true'
            sx={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clipPath: 'inset(50%)' }}
          >
            <input type='text' name='website' tabIndex={-1} autoComplete='off' defaultValue='' />
          </Box>
          <Box sx={{ mt: AgreementSentence ? 0 : `${COLUMN_STEP}px` }}>
            <AuthButton
              type='button'
              outlined
              busy={out === 'createAccount'}
              disabled={!!tries?.out || out === 'logIn'}
              onClick={onCreateAccount}
            >
              {WORDS.createAccount}
            </AuthButton>
          </Box>
        </>
      )}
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
