"use client";

import { useEffect, useRef, useState } from "react";
import type { TocItem } from "@/lib/toc";

/**
 * A heading becomes active once it rises above this line, in px from the top.
 * Sits just below the 6rem `scroll-margin-top` in globals.css, so a clicked
 * heading is the active one even when the next heading follows closely.
 */
const ACTIVE_LINE = 120;

function useActiveHeading(items: TocItem[]): string {
  const [activeId, setActiveId] = useState(items[0]?.id ?? "");

  useEffect(() => {
    const headings = items
      .map((i) => document.getElementById(i.id))
      .filter((el): el is HTMLElement => el !== null);
    if (headings.length === 0) return;

    // The observer only signals that a heading crossed the line. Position
    // decides which one is active, so scrolling back up works too.
    const observer = new IntersectionObserver(
      () => {
        const current = headings.findLast(
          (h) => h.getBoundingClientRect().top <= ACTIVE_LINE,
        );
        setActiveId((current ?? headings[0]).id);
      },
      // The huge bottom margin keeps upcoming headings "inside", so a jump that
      // carries one past the whole viewport still counts as a crossing.
      // Threshold 1 fires as a heading's top edge meets the line; 0 would wait
      // for its bottom edge, which a clicked heading never brings that far.
      { rootMargin: `-${ACTIVE_LINE}px 0px 1000000px 0px`, threshold: 1 },
    );

    headings.forEach((h) => observer.observe(h));
    return () => observer.disconnect();
  }, [items]);

  return activeId;
}

/** Outline rail: one dash per heading, expanding into a card of links. */
export function TableOfContents({ items }: { items: TocItem[] }) {
  const activeId = useActiveHeading(items);
  const [open, setOpen] = useState(false);
  const navRef = useRef<HTMLElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    if (!open) return;

    // Start with the current section in view when the list is long.
    const list = listRef.current;
    const active = list?.querySelector<HTMLElement>("[aria-current]");
    if (list && active) {
      list.scrollTop = active.offsetTop - list.clientHeight / 2;
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // Focusing the button opens the card, so close after moving focus.
      if (navRef.current?.contains(document.activeElement)) {
        buttonRef.current?.focus();
      }
      setOpen(false);
    };
    const onPointerDown = (e: PointerEvent) => {
      if (!navRef.current?.contains(e.target as Node)) setOpen(false);
    };

    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [open]);

  if (items.length === 0) return null;

  return (
    <nav
      ref={navRef}
      aria-label="Table of contents"
      className="fixed left-0 top-1/2 z-30 hidden -translate-y-1/2 lg:block print:hidden"
      onPointerEnter={(e) => e.pointerType === "mouse" && setOpen(true)}
      onPointerLeave={(e) => e.pointerType === "mouse" && setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={(e) => {
        // A null target means the window lost focus or a non-focusable area
        // was pressed; the pointer handlers cover those.
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) {
          setOpen(false);
        }
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        aria-label="On this page"
        aria-expanded={open}
        aria-controls="toc-card"
        onClick={() => setOpen(true)}
        className="flex max-h-[70dvh] cursor-pointer flex-col px-3.5 py-2"
      >
        {items.map((item) => {
          const active = item.id === activeId;
          return (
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
          );
        })}
      </button>

      <div
        id="toc-card"
        className={`absolute left-3 top-1/2 w-64 -translate-y-1/2 rounded-xl border border-border bg-surface p-2 text-sm shadow-lg transition-[opacity,visibility,translate] duration-150 motion-reduce:transition-none ${
          open ? "visible opacity-100" : "invisible -translate-x-2 opacity-0"
        }`}
      >
        <p className="px-3 py-2 font-display text-xs font-semibold uppercase tracking-wider text-faint">
          On this page
        </p>
        <ul
          ref={listRef}
          className="relative max-h-[60dvh] overflow-y-auto overscroll-contain px-3 pb-2"
        >
          {items.map((item) => {
            const active = item.id === activeId;
            return (
              <li key={item.id} className="border-l border-border">
                <a
                  href={`#${item.id}`}
                  title={item.text}
                  aria-current={active ? "true" : undefined}
                  onClick={() => {
                    // Without hover nothing else would close the card.
                    if (window.matchMedia("(hover: none)").matches) {
                      setOpen(false);
                    }
                  }}
                  className={`-ml-px block border-l-2 py-1.5 -outline-offset-2 transition-colors ${
                    item.depth === 3 ? "pl-7" : "pl-3"
                  } ${
                    active
                      ? "border-ink text-ink"
                      : "border-transparent text-muted hover:text-ink"
                  }`}
                >
                  <span className="block overflow-hidden whitespace-nowrap [mask-image:linear-gradient(to_right,black_calc(100%-2rem),transparent)]">
                    {item.text}
                  </span>
                </a>
              </li>
            );
          })}
        </ul>
      </div>
    </nav>
  );
}
