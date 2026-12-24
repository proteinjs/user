import React, { ComponentType, ReactNode, useState } from 'react';
import { Box, Typography } from '@mui/material';
import { AuthPageProducts } from './AuthPageProduct';

export interface AuthLayoutProps {
  title: string;
  /** Optional supporting line rendered under the title: words, or words with a part of them set apart. */
  subtitle?: ReactNode;
  /**
   * Optional pictures of the page's own above the title, in their order: a short row of pictures of
   * what the title says. A picture draws at the height of the type it stands in and in that type's
   * ink, and the row sets both. Where a page hands some they stand in the row, and the product's own
   * mark does not. With none handed the row holds the product's mark, where the product hands one,
   * and otherwise nothing is drawn and no room is kept.
   */
  marks?: ComponentType[];
  /**
   * Optional words whose room the title keeps. Where a title takes the place of a longer one while the
   * page stands, it is drawn in the room the longer one took, so nothing under it moves. The words
   * themselves are neither drawn nor read.
   */
  titleRoom?: string;
  /**
   * Optional: the page stands centered whole. The column sets all of its text to the middle. With none
   * handed only the row above the title, the title and the line under it stand in the middle, each by
   * itself, and everything else stands on the column's left edge.
   */
  centered?: boolean;
  children?: ReactNode;
}

/** The room the column keeps above its title where nothing stands above it: a share of the viewport's height. */
const ROOM_ABOVE_THE_TITLE = 'clamp(48px, 16vh, 160px)';
/** The row above a title, in px: how tall a picture in it stands, and the room between it and the title. */
const PICTURE = { tall: 36, toTheTitle: 24 };
/** The least room above a picture, in px, before the top inset the device reports. */
const LEAST_ROOM_ABOVE_A_PICTURE = 24;

/**
 * Shared shell for the logged-out auth surfaces (login, signup, forgot/reset password).
 *
 * A single centered column that owns its own scrolling: on phones the on-screen keyboard
 * shrinks the app's dvh-sized page host, and the column scrolls instead of clipping the
 * fields. All colors come from the host app's MUI theme — this package stays generic and
 * the app's theme provider supplies the look.
 *
 * THE TOP, for every page that is drawn through it. The row above the title holds the page's own
 * pictures where the page hands some (`marks`), and the product's own mark everywhere else
 * (`AuthPageProduct.productMark`, asked once, while the layout first renders). With neither, no row is
 * drawn and no room is kept. The row, the title and the line under the title each stand in the
 * middle of the column by themselves, and nothing else of a page moves for it.
 *
 * Where a picture stands, the column keeps that much less room above it: the picture's height and
 * the room under it are taken out of the room above the title, so the title and everything under it
 * stand where they stand with no picture. The room above the picture is never less than 24px and the
 * top inset the device reports, so on a short window the title stands lower instead.
 *
 * A page draws every screen of its address through one layout in one place, so the row above the
 * title stays as it is when one screen takes another's place: a mark that moves is not started again.
 */
export function AuthLayout(props: AuthLayoutProps) {
  const { title, subtitle, marks, titleRoom, centered, children } = props;
  // The product's own mark for the top of a page: asked once, and none where the product offers none.
  const [ProductMark] = useState(() => AuthPageProducts.registered()?.productMark?.());
  // What the row above the title holds: the page's own pictures, else the product's mark, else nothing.
  const pictures = marks && marks.length > 0 ? marks : ProductMark ? [ProductMark] : [];
  const pictured = pictures.length > 0;
  return (
    <Box
      sx={{
        flex: 1,
        minHeight: 0,
        width: '100%',
        overflowY: 'auto',
        WebkitOverflowScrolling: 'touch',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        backgroundColor: 'background.default',
      }}
    >
      <Box
        sx={{
          width: '100%',
          maxWidth: 400,
          px: 3,
          // Fixed share of the (dvh-sized) viewport: sits in the upper third at rest and
          // collapses gracefully when the phone keyboard shrinks the viewport. A picture above the
          // title stands inside that room, with a least room of its own above it.
          pt: pictured
            ? `max(calc(${LEAST_ROOM_ABOVE_A_PICTURE}px + env(safe-area-inset-top, 0px)), calc(${ROOM_ABOVE_THE_TITLE} - ${
                PICTURE.tall + PICTURE.toTheTitle
              }px))`
            : ROOM_ABOVE_THE_TITLE,
          pb: 6,
          display: 'flex',
          flexDirection: 'column',
          ...(centered ? { textAlign: 'center' } : undefined),
        }}
      >
        {pictured && (
          // The row above the title, in the column's middle: each picture 36px tall and as wide as
          // its own drawing, in the title's ink, 16px apart, the title 24px under the row. A picture
          // of what the title says, or the product's own mark, so a screen reader passes over it. The
          // row draws no frame around what it holds, and a mark that moves is the product's own. The
          // row is the 36px tall the column's room counts, also over a mark that draws a part of a
          // pixel shorter, so the title stands exactly where it stands with no picture.
          <Box
            aria-hidden
            data-auth-marks=''
            sx={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 2,
              minHeight: `${PICTURE.tall}px`,
              fontSize: `${PICTURE.tall}px`,
              color: 'text.primary',
              mb: `${PICTURE.toTheTitle}px`,
            }}
          >
            {pictures.map((Picture, index) => (
              <Picture key={index} />
            ))}
          </Box>
        )}
        {/* The title has line spacing of its own (30px for its 24px type), so one long enough to break
            on a narrow phone, or at a larger text size, reads as two even lines. The 6px the taller
            line adds above and below are taken back out of its margins: a one-line title and
            everything under it stand where they stood. */}
        <Typography
          component='h1'
          sx={{
            fontSize: '1.5rem',
            fontWeight: 600,
            letterSpacing: '-0.01em',
            lineHeight: '30px',
            textWrap: 'balance',
            textAlign: 'center',
            color: 'text.primary',
            mt: '-6px',
            mb: (theme) => `calc(${theme.spacing(subtitle ? 1 : 4)} - 6px)`,
            // A title that keeps another's room: the two share one cell, so the cell is as tall as the taller.
            ...(titleRoom ? { display: 'grid' } : undefined),
          }}
        >
          {titleRoom ? (
            <>
              <Box component='span' aria-hidden sx={{ gridArea: '1 / 1', visibility: 'hidden' }}>
                {titleRoom}
              </Box>
              <Box component='span' sx={{ gridArea: '1 / 1' }}>
                {title}
              </Box>
            </>
          ) : (
            title
          )}
        </Typography>
        {subtitle && (
          // A long word (an address) wraps whole inside the column, never past its edge.
          <Typography
            sx={{
              fontSize: '0.875rem',
              lineHeight: 1.45,
              textAlign: 'center',
              color: 'text.secondary',
              mb: 4,
              overflowWrap: 'anywhere',
            }}
          >
            {subtitle}
          </Typography>
        )}
        {children}
      </Box>
    </Box>
  );
}
