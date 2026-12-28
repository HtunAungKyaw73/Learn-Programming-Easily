# Chapter 12 — ToC Outline Rail

> Replace the always-open "On this page" list with a thin column of dashes that expands into a floating card, and make scroll tracking correct for jumps, clicks, and scrolling back up.

This chapter picks up where [Chapter 9 — Table of Contents](09-table-of-contents.md) stops. The parser, the heading ids, and the anchor CSS from that chapter are unchanged. What changed is the **desktop component** and the **scroll-spy**. The design note is [`2026-12-28-toc-outline-rail-design.md`](../superpowers/specs/2026-12-28-toc-outline-rail-design.md).

## The problem

The old side-rail had three weaknesses:

- **It was always open.** A full column of links sat beside the article, competing with the text.
- **It needed a lot of room.** It only appeared from 1376px, so many laptop windows never showed it.
- **Its tracking could be wrong.** It only noticed headings that were *currently visible* near the top. Scroll back up into the middle of a long section, and the later heading stayed highlighted.

The goal is an outline that is nearly invisible at rest and complete on demand:

```
 at rest            hover, focus or tap
 ▬▬▬  (active)      ┌────────────────────────┐
 ▬▬                 │ ON THIS PAGE           │
 ▬▬                 │ ▎Active heading        │
 ▬     (h3)         │  Next heading          │
 ▬                  │     Sub heading tha…   │
 ▬▬                 └────────────────────────┘
```

## The rationale

| Decision | Why |
|---|---|
| **CSS + React state, no popover library** | The card has one fixed position, so there is no placement to calculate. What remains is open/close logic, which is small. |
| **Not CSS-only (`:hover` / `:focus-within`)** | It would be the least code, but it can't close on Escape and is unreliable on touch. |
| **Left edge** | It keeps the dashes away from the page scrollbar, where they could look like scroll marks. |
| **Show from 1024px (`lg`)** | The closed rail is only 44px wide, so it fits in the page margin on much smaller windows. |
| **Observer as a signal, position as the answer** | `IntersectionObserver` says *when* to check. Measuring the headings says *which* one is active. |

## What was built

- [`src/components/article/TableOfContents.tsx`](../../src/components/article/TableOfContents.tsx) — the `useActiveHeading` hook, the rail, and the card.
- [`(public)/articles/[slug]/page.tsx`](../../src/app/(public)/articles/[slug]/page.tsx) — the old `<aside>` is gone; the inline `<details>` box now hides at `lg`.
- [`globals.css`](../../src/app/globals.css) — a one-word animation change that keeps `position: fixed` reliable.

## How it works

### 1. The structure

One `<nav>` holds two views of the same `items` array:

```
<nav>                 fixed to the left edge, vertically centered
 ├─ <button>          the rail: one dash per heading
 └─ <div#toc-card>    the card: one link per heading, hidden until open
```

The article page passes in the headings it parsed on the server:

```tsx
<TableOfContents items={toc} />
```

Two pieces of state drive everything: `activeId` (which heading you are reading) and `open` (whether the card is showing).

The card being a **DOM child** of the `<nav>` matters. Moving the mouse from the dashes onto the card never leaves the `<nav>`, so the card doesn't close under the cursor.

### 2. Finding the active heading

This is the hardest part, so here is the whole hook first:

```tsx
const ACTIVE_LINE = 120;

function useActiveHeading(items: TocItem[]): string {
  const [activeId, setActiveId] = useState(items[0]?.id ?? "");

  useEffect(() => {
    const headings = items
      .map((i) => document.getElementById(i.id))
      .filter((el): el is HTMLElement => el !== null);
    if (headings.length === 0) return;

    const observer = new IntersectionObserver(
      () => {
        const current = headings.findLast(
          (h) => h.getBoundingClientRect().top <= ACTIVE_LINE,
        );
        setActiveId((current ?? headings[0]).id);
      },
      { rootMargin: `-${ACTIVE_LINE}px 0px 1000000px 0px`, threshold: 1 },
    );

    headings.forEach((h) => observer.observe(h));
    return () => observer.disconnect();
  }, [items]);

  return activeId;
}
```

**The rule.** Imagine a horizontal line 120px from the top of the window. The active heading is the *last* one at or above that line. If none is, you are still in the introduction, so the first heading is used.

```
 ┌──────────────────────────┐ 0
 │ sticky site header       │ 64px
 │                          │ 96px   ← a clicked heading lands here
 ├ ─ ─ ─ ACTIVE_LINE ─ ─ ─ ─┤ 120px
 │ article text…            │
```

`findLast` works because `items` is already in document order.

**Signal versus answer.** The callback ignores the entries the observer passes in. An entry only describes a heading that *changed*, and that isn't enough to know where you are. So the observer is used purely as an efficient "something crossed the line" signal, and the measurement gives the answer. There is still no `scroll` listener running on every frame.

### 3. Three numbers that each prevent a bug

The observer options look odd until you see what breaks without them. Each value was tested in the browser, and the first two attempts were wrong.

#### `ACTIVE_LINE = 120`: clicks must highlight the heading you clicked

An earlier version put the line 30% down the window. Click a heading that is closely followed by another, and *both* end up above the line. The later one wins, so the wrong entry lights up.

Clicked headings land 96px from the top, because `globals.css` sets `scroll-margin-top: 6rem`. Putting the line at 120px, just below that, leaves only 24px in which a second heading could interfere.

#### `1000000px`: big jumps must not be missed

An observer reports a *change* between "inside" and "outside" its area. Suppose the area is a strip near the top of the window, and one jump carries a heading from below the strip to above the window:

```
 before: outside (below)   →   after: outside (above)
```

Outside to outside is no change, so the callback never runs. Stretching the bottom of the area by a million pixels means every heading below the line counts as inside:

```
 before: inside (below line)   →   after: outside (above line)   ✓ fires
```

Now any crossing is a change, however far the jump.

#### `threshold: 1`: the top edge must be what counts

`threshold` is how much of the element must be inside to count as a crossing. With the default of `0`, a heading stays "inside" until its **last** pixel leaves. A clicked heading lands across the line:

```
 heading top     96px   ← above the line
 ACTIVE_LINE    120px
 heading bottom ~126px  ← still below, so threshold 0 says "inside"
```

So clicking a link further *down* the article never updated the rail. With `threshold: 1` the observer fires as soon as the heading is no longer *fully* inside, which is the moment its top edge crosses the line.

### 4. Drawing the dashes

```tsx
<span
  key={item.id}
  aria-hidden
  className="flex h-2 min-h-0 w-4 shrink items-center"
>
  <span
    className={`h-0.5 rounded-full transition-[width,background-color] motion-reduce:transition-none ${
      active
        ? "w-4 bg-ink"
        : `bg-faint/60 ${item.depth === 3 ? "w-1" : "w-2"}`
    }`}
  />
</span>
```

- **Two spans per dash.** The outer one is an 8px-tall slot, and the inner one is the visible 2px line. The slot sets the spacing, so the line can change width without moving anything.
- **Width carries meaning.** h3 is 4px, h2 is 8px, and active is 16px. The active dash differs in length as well as color, so it doesn't rely on color alone.
- **Long articles shrink to fit.** The button has `max-h-[70dvh]`, and `shrink min-h-0` lets the slots compress below 8px. Without `min-h-0`, a flex item refuses to shrink below its content. An article with 103 headings still fits on a 768px-tall window.
- **`aria-hidden`** keeps the dashes out of the accessibility tree. Screen readers get the button's label, "On this page", and the real links.

### 5. Opening and closing

Mouse, keyboard, and touch need different handling, so each is explicit.

**Mouse and keyboard focus** are handled on the `<nav>`:

```tsx
onPointerEnter={(e) => e.pointerType === "mouse" && setOpen(true)}
onPointerLeave={(e) => e.pointerType === "mouse" && setOpen(false)}
onFocus={() => setOpen(true)}
onBlur={(e) => {
  if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) {
    setOpen(false);
  }
}}
```

- **`pointerType === "mouse"`** matters because a finger also fires enter and leave events. Without the check, lifting the finger would close the card straight after the tap opened it.
- **React's `onFocus` and `onBlur` bubble**, unlike the native `focus` and `blur` events. One handler on the `<nav>` therefore covers the button and every link.
- **`relatedTarget`** is the element *receiving* focus. If it is still inside the `<nav>`, you are just tabbing between links, so the card stays open.

**Touch** uses the button's `onClick` to open. Tapping a link closes the card, because a touch screen has no "mouse left" event to do it:

```tsx
onClick={() => {
  if (window.matchMedia("(hover: none)").matches) {
    setOpen(false);
  }
}}
```

**Escape and outside presses** need listeners on `document`, and only while the card is open:

```tsx
const onKeyDown = (e: KeyboardEvent) => {
  if (e.key !== "Escape") return;
  if (navRef.current?.contains(document.activeElement)) {
    buttonRef.current?.focus();
  }
  setOpen(false);
};
```

The order here is deliberate. If a link has focus when the card hides, focus would be lost, so it moves to the button first. But focusing the button triggers `onFocus`, which calls `setOpen(true)`. Calling `setOpen(false)` *afterwards* wins, because React applies the updates in order.

### 6. Hiding the card properly

```tsx
open ? "visible opacity-100" : "invisible -translate-x-2 opacity-0"
```

`opacity-0` alone would leave an invisible card that still catches clicks and still accepts Tab. `invisible` (`visibility: hidden`) removes it from both, and from the accessibility tree.

`display: none` would do that too, but it can't be faded with a simple transition. `visibility` can sit in the transition list: it becomes visible right away when opening, and stays visible until the fade ends when closing.

### 7. Small touches in the list

**Open at the current section.** In a long list, the active link may be far down, so opening the card scrolls it into view:

```tsx
const list = listRef.current;
const active = list?.querySelector<HTMLElement>("[aria-current]");
if (list && active) {
  list.scrollTop = active.offsetTop - list.clientHeight / 2;
}
```

`offsetTop` is measured from the nearest *positioned* ancestor, which is why the `<ul>` has `relative`. Setting `scrollTop` moves only the list. `scrollIntoView()` could have scrolled the article as well.

**Fade long titles.** A mask fades the last 2rem of the row, so cut-off text dissolves instead of stopping abruptly:

```tsx
<span className="block overflow-hidden whitespace-nowrap [mask-image:linear-gradient(to_right,black_calc(100%-2rem),transparent)]">
```

Short titles end before the fade, so they look normal. The full text is in the link's `title` attribute.

**`aria-current="true"`** on the active link tells screen readers what the marker tells sighted readers. The scroll code above also uses it as its selector.

### 8. The one-word CSS fix

The rail is `position: fixed` inside `<main>`, and `<main>` fades in with an animation that uses `transform`. It changed from `both` to `backwards`:

```css
.fade-in {
  animation: fade-in 0.4s ease backwards;
}
```

An element with an active transform can become the **containing block** for fixed descendants. They are then positioned against that element instead of the window. With `both`, the finished animation stays in effect indefinitely, so a rail "centered in the window" could end up centered in a very tall article.

`backwards` applies the start state before the animation begins and lets go when it ends. The final keyframe matches the element's normal look, so nothing changes visually.

## Trade-offs & gotchas

- **The open card can cover text.** Between 1024px and about 1400px the margin is narrower than the card, so it hides the start of some lines while open.
- **`ACTIVE_LINE` depends on `scroll-margin-top`.** The 120px line must stay below the 6rem landing point. If the site header grows and you raise the margin, raise this too.
- **A short last section may never become active.** If the page can't scroll far enough to bring the last heading up to the line, the one before it stays highlighted.
- **Nothing tests this automatically.** Vitest runs in a `node` environment here, which has no layout or scrolling. The parser has unit tests; the rail was checked by hand in a browser.
- **Touch hasn't been tried on a real device.** The logic is there, but verify it on a tablet in landscape.
- **There are two lists to keep in step.** The mobile `<details>` box in the article page renders its own links. A change to one doesn't affect the other.

### Lessons worth keeping

1. **Test a scroll-spy by clicking *down* and *up*.** The `threshold` bug only showed when jumping down the page.
2. **Make sure the measurement is sound before blaming the code.** One test run scored 1 out of 40 mostly because the browser was skipping frames. Observers run with rendering, so waiting on `requestAnimationFrame` instead of a timer gave trustworthy results.
3. **Then don't blame the measurement for everything.** After that fix, a few clicks still failed, and those turned out to be a real bug.

## Explore it yourself

```bash
npm run dev
# open a long article in a window at least 1024px wide:
#   - scroll, and watch the long dash move
#   - hover the dashes, then click a heading far below and one far above
#   - press Tab until the card opens, then press Escape
#   - narrow the window below 1024px: the "Contents" box replaces the rail
```

To see the active line, paste this into the browser console:

```js
const line = document.createElement("div");
line.style.cssText =
  "position:fixed;top:120px;left:0;right:0;border-top:1px dashed red;z-index:99";
document.body.append(line);
```

Then try breaking it. Each change brings back one bug from section 3:

| Change | What goes wrong |
|---|---|
| `threshold: 1` → `0` | Clicking a heading further down doesn't update the rail |
| `ACTIVE_LINE = 120` → `400` | Clicking a heading can highlight a later one |

Open:
1. [`src/components/article/TableOfContents.tsx`](../../src/components/article/TableOfContents.tsx) — start with `useActiveHeading`.
2. [`src/app/globals.css`](../../src/app/globals.css) — `.fade-in` and `scroll-margin-top`.
3. [`src/lib/toc.ts`](../../src/lib/toc.ts) — where `items` comes from ([Chapter 9](09-table-of-contents.md)).

← Back to the [index](README.md).
