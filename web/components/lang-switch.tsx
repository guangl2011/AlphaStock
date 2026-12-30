"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, type ReactNode } from "react";

import type { Locale } from "@/lib/i18n";
import type { Messages } from "@/lib/messages";

export interface LangSwitchProps {
  locale: Locale;
  labels: Messages["nav"];
  className: string;
  /** Link content; defaults to the other language's name. */
  children?: ReactNode;
}

function SwitchAnchor({
  locale,
  labels,
  className,
  children,
  next,
}: LangSwitchProps & { next: string }) {
  const other: Locale = locale === "en" ? "zh" : "en";
  return (
    <a
      className={className}
      href={`/lang?l=${other}&next=${encodeURIComponent(next)}`}
      aria-label={labels.switchLabel}
      title={labels.switchLabel}
      lang={other === "zh" ? "zh-Hans" : "en"}
    >
      {children ?? labels.switchTo}
    </a>
  );
}

/** Same path + query, other language — period selections like /themes?year=2026&quarter=Q3 survive the switch. */
function WithQuery(props: LangSwitchProps) {
  const pathname = usePathname() || "/";
  const query = useSearchParams().toString();
  return <SwitchAnchor {...props} next={query ? `${pathname}?${query}` : pathname} />;
}

/** Link to the other language, returning to the current page. */
export function LangSwitch(props: LangSwitchProps) {
  const pathname = usePathname() || "/";
  // useSearchParams needs a Suspense boundary to keep pages statically
  // renderable; the fallback is the same link minus the query.
  return (
    <Suspense fallback={<SwitchAnchor {...props} next={pathname} />}>
      <WithQuery {...props} />
    </Suspense>
  );
}
