/**
 * `ui/settings/chat-strings` — the lobby and in-run chat copy. The zh-Hant-TW strings are drafts
 * awaiting the owner's ratification, as the other settings catalogs' are (`DECISIONS.md` D-442).
 */

import { defineCatalog, resolveStrings, type Locale, type Strings } from "../root/kit";
import { SERVER_ERROR_CODES as E, offlineEn, offlineZh } from "./error-codes";

export const CHAT_CATALOG = defineCatalog(
  {
    heading: "Chat",
    log: "Chat messages",
    empty: "No messages yet. Say hello.",
    placeholder: "Type a message",
    send: "Send",
    inputLabel: "Message",
    counter: "characters left",
    enabledOn: "Chat: on",
    enabledOff: "Chat: off",
    off: "Chat is off. Turn it on to read and send messages.",
    you: "You",
    mute: "Mute",
    unmute: "Unmute",
    block: "Block",
    report: "Report",
    reportAbuse: "Report abuse",
    reportSpam: "Report spam",
    more: "Actions for",
    rateLimited: "You are sending too fast. Wait a few seconds.",
    duplicate: "You already said that.",
    tooLong: "That message is too long.",
    empty_: "Type something first.",
    banned: "You cannot chat right now.",
    network: offlineEn(E.chatNetwork),
    failed: "The message was not sent. Try again.",
    reported: "Thanks. The report was sent for review.",
    dismiss: "Dismiss message",
    overlayHint: "Press Enter to chat",
  },
  {
    heading: "聊天",
    log: "聊天訊息",
    empty: "還沒有訊息，打聲招呼吧。",
    placeholder: "輸入訊息",
    send: "送出",
    inputLabel: "訊息",
    counter: "個字可用",
    enabledOn: "聊天：開",
    enabledOff: "聊天：關",
    off: "聊天已關閉。開啟後才能收發訊息。",
    you: "你",
    mute: "靜音",
    unmute: "取消靜音",
    block: "封鎖",
    report: "檢舉",
    reportAbuse: "檢舉辱罵",
    reportSpam: "檢舉洗版",
    more: "對此玩家的動作：",
    rateLimited: "送得太快了，請等幾秒。",
    duplicate: "你剛剛說過這句話了。",
    tooLong: "訊息太長了。",
    empty_: "請先輸入內容。",
    banned: "你目前無法聊天。",
    network: offlineZh(E.chatNetwork),
    failed: "訊息沒有送出，請再試一次。",
    reported: "謝謝，檢舉已送出審核。",
    dismiss: "關閉訊息",
    overlayHint: "按 Enter 聊天",
  },
);

export type ChatStrings = Strings<keyof (typeof CHAT_CATALOG)["en-US"]>;

export function chatStrings(locale: Locale): ChatStrings {
  return resolveStrings(CHAT_CATALOG, locale);
}
