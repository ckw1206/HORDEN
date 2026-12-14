/**
 * `ui/settings/chat-panel` — the lobby chat inside the Play together window and the compact in-run
 * overlay (`docs/design/26-social-friends-party-chat.md` §5). Both read one {@link ChatPort}.
 * Messages render as plain text: no markup, no links.
 */

import { useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent } from "react";
import type { Locale } from "../root/kit";
import { chatStrings, type ChatStrings } from "./chat-strings";
import type { ChatError, ChatLineView, ChatPort, ChatUiState } from "./chat-view";

/** Mirrors the server's 200-character limit (`chat_send`). */
export const CHAT_INPUT_MAX = 200;

const ERROR_KEY: Readonly<Record<ChatError, keyof ChatStrings>> = {
  rateLimited: "rateLimited",
  duplicate: "duplicate",
  tooLong: "tooLong",
  empty: "empty_",
  banned: "banned",
  network: "network",
  failed: "failed",
  reported: "reported",
};

export function useChatState(port: ChatPort): ChatUiState {
  return useSyncExternalStore(port.subscribe, port.getState, port.getState);
}

function Composer({
  port,
  state,
  t,
  autoFocus,
  onDone,
}: {
  readonly port: ChatPort;
  readonly state: ChatUiState;
  readonly t: ChatStrings;
  readonly autoFocus?: boolean;
  readonly onDone?: () => void;
}) {
  const [draft, setDraft] = useState("");
  const submit = (): void => {
    if (draft.trim() === "" || state.sending) return;
    port.send(draft);
    setDraft("");
  };
  return (
    <div className="hz-chat-composer">
      <label className="hz-chat-label" htmlFor="hz-chat-input">
        {t.inputLabel}
      </label>
      <input
        id="hz-chat-input"
        className="hz-lb-input hz-chat-input"
        data-testid="chat-input"
        value={draft}
        maxLength={CHAT_INPUT_MAX}
        placeholder={t.placeholder}
        autoComplete="off"
        spellCheck={false}
        autoFocus={autoFocus === true}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e: KeyboardEvent<HTMLInputElement>) => {
          // Keys typed here are never game keys: keep them off the document-level input service.
          e.stopPropagation();
          if (e.key === "Enter") {
            e.preventDefault();
            submit();
            if (onDone !== undefined) onDone();
          } else if (e.key === "Escape") {
            e.preventDefault();
            if (onDone !== undefined) onDone();
          }
        }}
        onKeyUp={(e) => e.stopPropagation()}
      />
      <button
        type="button"
        className="hz-btn"
        data-testid="chat-send"
        disabled={state.sending || draft.trim() === ""}
        onClick={submit}
      >
        {t.send}
      </button>
      <span className="hz-chat-counter" aria-live="off">
        {CHAT_INPUT_MAX - draft.length} {t.counter}
      </span>
    </div>
  );
}

function Line({
  line,
  port,
  t,
}: {
  readonly line: ChatLineView;
  readonly port: ChatPort;
  readonly t: ChatStrings;
}) {
  return (
    <li className="hz-chat-line" data-testid={`chat-line-${line.id}`} data-mine={line.mine}>
      <span className="hz-chat-name">{line.mine ? t.you : line.name}</span>
      <span className="hz-chat-body">{line.body}</span>
      {line.mine ? null : (
        <details className="hz-chat-actions">
          <summary aria-label={`${t.more} ${line.name}`}>…</summary>
          <button type="button" className="hz-btn" onClick={() => port.mute(line.userId)}>
            {t.mute}
          </button>
          <button
            type="button"
            className="hz-btn"
            data-variant="danger"
            onClick={() => port.block(line.userId)}
          >
            {t.block}
          </button>
          <button type="button" className="hz-btn" onClick={() => port.report(line.id, "abuse")}>
            {t.reportAbuse}
          </button>
          <button type="button" className="hz-btn" onClick={() => port.report(line.id, "spam")}>
            {t.reportSpam}
          </button>
        </details>
      )}
    </li>
  );
}

/**
 * The chat section of the lobby window, and of a friend conversation (with its own `heading` and no
 * on / off `toggle`). Renders nothing outside a lobby or conversation.
 */
export function LobbyChat({
  port,
  locale,
  heading,
  toggle = true,
}: {
  readonly port: ChatPort;
  readonly locale: Locale;
  readonly heading?: string;
  readonly toggle?: boolean;
}) {
  const state = useChatState(port);
  const t = chatStrings(locale);
  const end = useRef<HTMLLIElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView?.({ block: "nearest" });
  }, [state.lines.length]);
  if (!state.available || state.lobbyId === null) return null;
  return (
    <section aria-labelledby="hz-chat-heading" data-testid="chat">
      <div className="hz-chat-head">
        <h3 id="hz-chat-heading" className="hz-setting-label">
          {heading ?? t.heading}
        </h3>
        {toggle ? (
          <button
            type="button"
            className="hz-btn"
            data-testid="chat-toggle"
            aria-pressed={state.enabled}
            onClick={() => port.setEnabled(!state.enabled)}
          >
            {state.enabled ? t.enabledOn : t.enabledOff}
          </button>
        ) : null}
      </div>
      {!state.enabled ? (
        <p className="hz-help" data-testid="chat-off">
          {t.off}
        </p>
      ) : (
        <>
          <ul className="hz-chat-log" role="log" aria-label={t.log} aria-live="polite">
            {state.lines.length === 0 ? (
              <li className="hz-help" data-testid="chat-empty">
                {t.empty}
              </li>
            ) : (
              state.lines.map((l) => <Line key={l.id} line={l} port={port} t={t} />)
            )}
            <li ref={end} aria-hidden="true" />
          </ul>
          {state.error === null ? null : (
            <div className="hz-coop-message" role="status" data-testid="chat-error">
              <span>{t[ERROR_KEY[state.error]]}</span>
              <button type="button" className="hz-btn" onClick={() => port.dismissError()}>
                {t.dismiss}
              </button>
            </div>
          )}
          <Composer port={port} state={state} t={t} />
        </>
      )}
    </section>
  );
}

/** How long a line stays on the in-run overlay, in milliseconds. */
export const OVERLAY_LINE_MS = 8000;
/** The most lines the in-run overlay shows. */
export const OVERLAY_LINES = 6;

/** The recent lines the overlay shows at `now`. Pure, so it is tested without a clock. */
export function overlayLines(
  lines: readonly ChatLineView[],
  now: number,
  pinned: boolean,
): readonly ChatLineView[] {
  const fresh = pinned ? lines : lines.filter((l) => now - l.at < OVERLAY_LINE_MS);
  return fresh.slice(-OVERLAY_LINES);
}

/**
 * The in-run overlay: recent lines fade after eight seconds; Enter opens the input, Enter again sends,
 * Escape closes. Renders nothing outside a lobby or when chat is off.
 */
export function RunChat({ port, locale }: { readonly port: ChatPort; readonly locale: Locale }) {
  const state = useChatState(port);
  const t = chatStrings(locale);
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!state.available || state.lobbyId === null || !state.enabled) return undefined;
    const onKey = (e: globalThis.KeyboardEvent): void => {
      if (e.code !== "Enter" || e.repeat || open) return;
      const tag = (e.target as { tagName?: string } | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      e.preventDefault();
      setOpen(true);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [state.available, state.lobbyId, state.enabled, open]);
  if (!state.available || state.lobbyId === null || !state.enabled) return null;
  const shown = overlayLines(state.lines, now, open);
  return (
    <div className="hz-chat-overlay" data-testid="chat-overlay" data-open={open}>
      <ul className="hz-chat-log" aria-label={t.log} aria-live="polite">
        {shown.map((l) => (
          <li key={l.id} className="hz-chat-line" data-testid={`chat-line-${l.id}`}>
            <span className="hz-chat-name">{l.mine ? t.you : l.name}</span>
            <span className="hz-chat-body">{l.body}</span>
          </li>
        ))}
      </ul>
      {open ? (
        <Composer port={port} state={state} t={t} autoFocus onDone={() => setOpen(false)} />
      ) : shown.length === 0 ? (
        <p className="hz-chat-hint">{t.overlayHint}</p>
      ) : null}
    </div>
  );
}
