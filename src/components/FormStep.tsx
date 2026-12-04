// Shared building blocks for the step-by-step forms (import, report count, report losses):
// white cards with a numbered heading, the same field and button styles, and a save bar that sticks to the
// bottom of the screen on mobile when the form is longer than the screen.
import type { ReactNode, SelectHTMLAttributes } from "react";
import { t } from "../i18n";

export const FIELD =
  "w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-base text-stone-900 " +
  "focus:border-honey-600 focus:outline-none focus:ring-2 focus:ring-honey-600/25 disabled:bg-stone-100";

export const PRIMARY =
  "inline-flex w-full items-center justify-center rounded-lg bg-honey-600 px-5 py-3 text-base font-semibold text-white " +
  "hover:bg-honey-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-honey-700 " +
  "disabled:cursor-not-allowed disabled:bg-stone-300 disabled:text-stone-600 sm:w-auto";

export const SECONDARY =
  "inline-flex w-full items-center justify-center rounded-lg border border-stone-300 bg-white px-5 py-3 text-base " +
  "font-medium text-stone-700 hover:bg-stone-50 sm:w-auto";

export function Step({
  n,
  title,
  muted = false,
  children,
}: {
  n: number;
  title: string;
  muted?: boolean;
  children: ReactNode;
}) {
  return (
    <section className="rounded-lg border border-stone-200 bg-white p-4" aria-labelledby={`step-${n}`}>
      <h2 id={`step-${n}`} className="mb-3 flex items-center gap-3 text-lg font-semibold">
        <span
          aria-hidden
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
            muted ? "bg-stone-200 text-stone-600" : "bg-honey-600 text-white"
          }`}
        >
          {n}
        </span>
        <span>
          <span className="sr-only">{t.common.step(n)}: </span>
          {title}
        </span>
      </h2>
      {children}
    </section>
  );
}

/** A native select that looks like the other fields (same border, radius and height; own arrow). */
export function SelectField({ className = "", children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <div className="relative">
      <select {...props} className={`${FIELD} appearance-none pr-9 ${className}`}>
        {children}
      </select>
      <span aria-hidden className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-stone-500">
        ▾
      </span>
    </div>
  );
}

/**
 * The form's actions. On small screens they stick to the bottom of the scrolling page, so the save button is
 * always within reach; on larger screens they sit at the end of the form.
 */
export function StickyActions({ children }: { children: ReactNode }) {
  return (
    <div
      className={
        "sticky bottom-0 z-10 -mx-4 border-t border-stone-200 bg-white/95 px-4 pt-3 backdrop-blur " +
        "pb-[max(0.75rem,env(safe-area-inset-bottom))] " +
        "sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0 sm:backdrop-blur-none"
      }
    >
      {children}
    </div>
  );
}
