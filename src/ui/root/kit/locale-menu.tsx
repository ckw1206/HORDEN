/**
 * `ui/root/kit/locale-menu` — the language menu (UI v2 C17, F9).
 *
 * A 44px button shows the current flag and code (`EN ▾` / `中文 ▾`). It opens a window titled
 * "Language · 語言" with one row per locale: flag, endonym, and a check on the current one.
 * ↑/↓ move between rows, Enter or Space picks, Esc closes and returns focus to the button.
 * The current row is told by its check mark and `aria-selected`, never by colour alone. Each
 * row's label is its own language's name and is never translated. Picking calls `onChange`;
 * the host writes the settings store, and the change applies live.
 */

import { useRef, useState, type KeyboardEvent } from "react";
import { DEFAULT_LOCALE, LOCALES, resolveStrings, type Locale } from "./i18n";
import {
  KIT_CATALOG,
  LANGUAGE_MENU_TITLE,
  LOCALE_CODES,
  LOCALE_ENDONYMS,
  LOCALE_FLAGS,
} from "./kit-strings";

/** The row index an arrow key moves to, wrapping; any other key keeps `index`. */
export function moveLocaleFocus(index: number, key: string, count: number): number {
  if (key === "ArrowDown") return (index + 1) % count;
  if (key === "ArrowUp") return (index - 1 + count) % count;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return index;
}

export interface LocaleMenuViewProps {
  readonly locale: Locale;
  readonly open: boolean;
  readonly onToggle: () => void;
  readonly onPick: (locale: Locale) => void;
  /** Keys pressed inside the open list (arrows, Esc). */
  readonly onListKey?: (event: KeyboardEvent<HTMLUListElement>) => void;
  readonly testId?: string;
}

/** The menu's markup, hook-free. */
export function LocaleMenuView({
  locale,
  open,
  onToggle,
  onPick,
  onListKey,
  testId = "locale-menu",
}: LocaleMenuViewProps) {
  const strings = resolveStrings(KIT_CATALOG, locale);
  const listId = `${testId}-list`;
  return (
    <div className="hz-locale" data-testid={testId}>
      <button
        type="button"
        className="hz-icon-btn hz-locale-btn"
        aria-label={`${strings.languageButton}: ${LOCALE_ENDONYMS[locale]}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        data-testid={`${testId}-button`}
        onClick={onToggle}
      >
        <span className="hz-flag" data-flag={LOCALE_FLAGS[locale]} aria-hidden="true" />
        <span>{`${LOCALE_CODES[locale]} ▾`}</span>
      </button>
      {open ? (
        <div className="hz-window hz-locale-menu">
          <div className="hz-window-bar">
            <h2 className="hz-window-title" id={`${testId}-title`}>
              {LANGUAGE_MENU_TITLE}
            </h2>
          </div>
          <ul
            id={listId}
            role="listbox"
            aria-labelledby={`${testId}-title`}
            className="hz-locale-list"
            onKeyDown={onListKey}
          >
            {LOCALES.map((option) => (
              <li key={option} role="presentation">
                <button
                  type="button"
                  role="option"
                  aria-selected={option === locale}
                  lang={option}
                  className="hz-locale-option"
                  data-testid={`${testId}-${option}`}
                  autoFocus={option === locale}
                  onClick={() => onPick(option)}
                >
                  <span
                    className="hz-flag"
                    data-flag={LOCALE_FLAGS[option]}
                    data-size="lg"
                    aria-hidden="true"
                  />
                  <span>{LOCALE_ENDONYMS[option]}</span>
                  {option === locale ? (
                    <span className="hz-locale-check" aria-hidden="true">
                      ✓
                    </span>
                  ) : null}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

export interface LocaleMenuProps {
  readonly locale?: Locale;
  readonly onChange: (locale: Locale) => void;
  readonly testId?: string;
}

/** The language menu with its open state and keyboard handling. */
export function LocaleMenu({ locale = DEFAULT_LOCALE, onChange, testId }: LocaleMenuProps) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const close = () => {
    setOpen(false);
    root.current?.querySelector<HTMLButtonElement>(".hz-locale-btn")?.focus();
  };
  const onListKey = (event: KeyboardEvent<HTMLUListElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    const options = Array.from(
      event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="option"]'),
    );
    const at = Math.max(
      0,
      options.indexOf(event.currentTarget.ownerDocument.activeElement as HTMLButtonElement),
    );
    const next = moveLocaleFocus(at, event.key, options.length);
    if (next !== at) {
      event.preventDefault();
      options[next]?.focus();
    }
  };
  return (
    <div ref={root} style={{ display: "contents" }}>
      <LocaleMenuView
        locale={locale}
        open={open}
        onToggle={() => setOpen((was) => !was)}
        onPick={(picked) => {
          close();
          if (picked !== locale) onChange(picked);
        }}
        onListKey={onListKey}
        {...(testId === undefined ? {} : { testId })}
      />
    </div>
  );
}
