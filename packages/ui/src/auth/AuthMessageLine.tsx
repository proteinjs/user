import React from 'react';
import { Typography } from '@mui/material';

/**
 * The one line above a log-in form's fields: a plain sentence for the person arriving (why they were
 * just signed out), the line a passkey step ended on, the sentence a try at logging in ended on, or
 * the line that names the company account a sign-in came with. Above a sign-up form's fields it is
 * the sentence a sign-in with a company ended on. With no sentence nothing is drawn, and no room is
 * kept for one.
 *
 * What it is handed is words, or a part that draws its sentence with something beside it: where the
 * device's own unlock cannot be used, the sentence stands with its question mark
 * (`DeviceUnlockNotAvailable`). A passkey step says that ending in this same place, above its button
 * (`PasskeyStepBody`).
 */
export const AuthMessageLine: React.FC<{ message: React.ReactNode }> = ({ message }) =>
  message ? (
    // The message place: one inset above the fields, on a quiet ground, announced politely. Its
    // ground is the theme's selected wash, a plain color every theme has, so it is there at rest on
    // every pointer (a theme may paint `action.hover` only where a pointer hovers, so that a tap
    // never leaves a hover stuck on a phone). A long word (an address) wraps whole inside the place,
    // never past its edge.
    <Typography
      role='status'
      sx={{
        mb: '22px',
        px: '14px',
        py: '12px',
        borderRadius: '12px',
        backgroundColor: 'action.selected',
        fontSize: '0.875rem',
        lineHeight: '20px',
        color: 'text.primary',
        overflowWrap: 'anywhere',
      }}
    >
      {message}
    </Typography>
  ) : null;
