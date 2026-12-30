"use client";

import { useEffect, useRef, useState, useActionState } from "react";

import { LangSwitch } from "@/components/lang-switch";
import {
  changePasswordAction,
  signOutAction,
  type ChangePasswordState,
} from "@/lib/auth-actions";
import type { Locale } from "@/lib/i18n";
import type { Messages } from "@/lib/messages";

const INITIAL_PASSWORD: ChangePasswordState = { status: "idle" };

export interface AccountMenuProps {
  email: string;
  locale: Locale;
  /** Light mode is scoped out of V2.1 — rendered disabled with "coming soon". */
  themeDisabled: boolean;
  /** Fixture mode has no Supabase Auth — password change stays disabled there. */
  fixture: boolean;
  labels: Messages["account"];
  navLabels: Messages["nav"];
  sidebarLabels: Messages["sidebar"];
  /** Open on first render — for previews and SSR tests; users start closed. */
  defaultOpen?: boolean;
}

/**
 * Bottom-of-rail Settings popup. Email, language switch, disabled light mode,
 * a functional change-password (inline, via Supabase updateUser) and a
 * functional sign-out server action. In fixture mode the password item stays
 * disabled — the demo session has no real credential to change.
 */
export function AccountMenu({
  email,
  locale,
  themeDisabled,
  fixture,
  labels,
  navLabels,
  sidebarLabels,
  defaultOpen = false,
}: AccountMenuProps) {
  const [open, setOpen] = useState(defaultOpen);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [passwordState, passwordFormAction, passwordPending] = useActionState(
    changePasswordAction,
    INITIAL_PASSWORD,
  );
  const containerRef = useRef<HTMLDivElement>(null);

  // Close on click-outside and Escape while open; both listeners exist only
  // when open, so closed menus cost nothing.
  useEffect(() => {
    if (!open) return;
    const onClickOutside = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onClickOutside);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onClickOutside);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div className="as-account" ref={containerRef}>
      <button
        type="button"
        className="as-account-toggle"
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={labels.title}
        title={labels.title}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="as-nav-icon" aria-hidden="true">
          ⚙
        </span>
        <span className="as-account-text">
          <span>{labels.title}</span>
          <span className="as-account-email">{email}</span>
        </span>
      </button>
      {open ? (
        <div className="as-account-popover" role="menu" aria-label={labels.title}>
          <p className="as-account-identity">{email}</p>
          <LangSwitch locale={locale} labels={navLabels} className="as-lang-switch" />
          <button
            type="button"
            className="as-account-item"
            disabled={themeDisabled}
            title={themeDisabled ? labels.comingSoon : undefined}
            onClick={() => setOpen(false)}
          >
            {labels.lightMode}
            {themeDisabled ? <span className="as-account-soon">{labels.comingSoon}</span> : null}
          </button>
          <button
            type="button"
            className="as-account-item"
            disabled={fixture}
            aria-expanded={passwordOpen}
            onClick={() => setPasswordOpen((value) => !value)}
          >
            {labels.changePassword}
          </button>
          {passwordOpen && !fixture ? (
            <form action={passwordFormAction} className="as-account-password">
              <label>
                {labels.passwordNew}
                <input
                  name="password"
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={8}
                />
              </label>
              {passwordState.status === "too-short" ? (
                <p className="as-account-note" role="alert">
                  {labels.passwordTooShort}
                </p>
              ) : null}
              {passwordState.status === "service" ? (
                <p className="as-account-note" role="alert">
                  {labels.passwordService}
                </p>
              ) : null}
              {passwordState.status === "ok" ? (
                <p className="as-account-note as-account-note-ok" role="status">
                  {labels.passwordUpdated}
                </p>
              ) : null}
              <button type="submit" className="as-account-item" disabled={passwordPending}>
                {labels.passwordSave}
              </button>
            </form>
          ) : null}
          <form action={signOutAction}>
            <button type="submit" className="as-account-item">
              {labels.signOut}
            </button>
          </form>
        </div>
      ) : null}
      <a className="as-sidebar-help" href="/help" title={sidebarLabels.help}>
        <span className="as-nav-icon" aria-hidden="true">
          ?
        </span>
        <span className="as-nav-label">{sidebarLabels.help}</span>
      </a>
    </div>
  );
}
