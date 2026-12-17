import React from 'react';
import { Box } from '@mui/material';

/**
 * THE PAGE'S PLAIN GROUND, AND NOTHING ON IT: what a page of this package draws while it waits for
 * an answer that decides which screen it is. No title, no form and no word stands on it, so no
 * screen shows and then goes: the next thing drawn is the screen the answer named, whole, or the
 * load of another address. It fills the room its page has, in the ground of the host's theme. The
 * page keeps its own title for the browser's tab.
 */
export function AuthGround() {
  return <Box data-auth-ground='' sx={{ flex: 1, alignSelf: 'stretch', backgroundColor: 'background.default' }} />;
}
