# Article outline rail

**Intent:** replace the always-open "On this page" list with a compact outline
like the one in Claude's document view: a thin column of dashes that expands
into a floating card. The article stays uncluttered and the outline becomes
available on narrower desktop windows.

## Behaviour

- **Rail:** fixed to the left edge of the window, vertically centred. One dash
  per heading; h3 dashes are shorter; the active one is longer and darker.
- **Card:** opens over the rail on hover, keyboard focus, or tap. Shows every
  heading, h3 indented, long titles faded at the edge, scrolls when long. The
  active heading has a marker and is scrolled into view when the card opens.
- **Closing:** pointer leaves, focus leaves, tap outside, or Escape.
- **Breakpoint:** 1024px and up. Below that the inline "Contents" box stays.
- Reduced-motion users get no transition.

## Approaches

1. **Rework `TableOfContents` with CSS and React state (chosen).** No new
   dependency; keeps the existing data and scroll tracking.
2. Popover library: positioning and dismissal for free, but a dependency for
   one small card with a fixed position.
3. CSS only (`:hover` / `:focus-within`): least code, but no Escape or reliable
   touch behaviour.

**Side:** left, chosen over right. It keeps the dashes away from the page
scrollbar and matches the reference. Trade-off: between 1024px and about 1400px
the open card covers the start of some text lines.

## Non-goals

Changing heading extraction, the mobile "Contents" box, or adding h4+.
