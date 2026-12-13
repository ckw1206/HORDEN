/**
 * `ui/settings/cloud-strings` — the cloud-save copy. The zh-Hant-TW strings are drafts awaiting
 * the owner's ratification, as the settings catalog's are (`DECISIONS.md` D-442).
 */

import { defineCatalog, resolveStrings, type Locale, type Strings } from "../root/kit";

export const CLOUD_CATALOG = defineCatalog(
  {
    heading: "Cloud save",
    caption: "Saved on this device and in the cloud",
    help: "Sign in with Google to keep your progress across devices. The game works without it.",
    signIn: "Sign in with Google",
    unavailable: "Cloud save is not available in this build. Your progress stays on this device.",
    signedIn: "Signed in. Your progress syncs automatically.",
    signOut: "Sign out",
    syncNow: "Sync now",
    statusIdle: "Up to date",
    statusSyncing: "Syncing…",
    statusOffline: "Offline. Changes will sync when you are back online.",
    statusError: "Sync problem. Try again in a moment.",
    startHelp: "Optional: keep your progress across devices.",
    startSignedIn: "Signed in. Cloud save is on.",
    privacy: "Privacy",
    terms: "Terms of Service",
    deleteData: "Delete my cloud data",
    deleteHelp:
      "Removes your cloud saves and your sign-in account. Progress on this device is kept.",
    deleteTitle: "Delete cloud data?",
    deleteMessage:
      "This removes every cloud save and your account from the server. Progress on this device stays. This can't be undone.",
    deleteCancel: "Cancel",
    deleteConfirm: "Delete cloud data",
    signInFailed: "Sign-in did not work. Nothing was changed.",
    deleted: "Your cloud data was deleted.",
    deleteFailed: "The cloud data could not be deleted. Nothing was removed.",
    conflictTitle: "Which progress do you want to keep?",
    conflictBody:
      "This device and your cloud save both changed since they last synced. Keeping the cloud copy saves this device's copy as a backup here. Keeping this device replaces the cloud copy.",
    conflictCharacter: "This is one hero's record.",
    keepDevice: "Keep this device",
    keepCloud: "Keep cloud",
    decideLater: "Decide later",
    sideDevice: "This device",
    sideCloud: "Cloud",
    lastSaved: "Last saved",
    unknownTime: "unknown",
    factEssence: "Essence",
    factGold: "Gold",
    factHeroes: "Heroes unlocked",
    factRuns: "Runs completed",
    factBestScore: "Best score",
    factTier: "Rank tier",
  },
  {
    heading: "雲端存檔",
    caption: "儲存於此裝置與雲端",
    help: "使用 Google 登入，即可在不同裝置間保留進度。不登入也能正常遊玩。",
    signIn: "使用 Google 登入",
    unavailable: "此版本未啟用雲端存檔。進度只會儲存在此裝置。",
    signedIn: "已登入。進度會自動同步。",
    signOut: "登出",
    syncNow: "立即同步",
    statusIdle: "已是最新",
    statusSyncing: "同步中…",
    statusOffline: "目前離線。恢復連線後會自動同步。",
    statusError: "同步發生問題，請稍後再試。",
    startHelp: "選用：在不同裝置間保留進度。",
    startSignedIn: "已登入，雲端存檔已開啟。",
    privacy: "隱私權政策",
    terms: "服務條款",
    deleteData: "刪除我的雲端資料",
    deleteHelp: "移除你的雲端存檔與登入帳號。此裝置上的進度會保留。",
    deleteTitle: "要刪除雲端資料嗎？",
    deleteMessage: "這會從伺服器移除所有雲端存檔與你的帳號。此裝置上的進度會保留。此操作無法復原。",
    deleteCancel: "取消",
    deleteConfirm: "刪除雲端資料",
    signInFailed: "登入失敗。沒有變更任何資料。",
    deleted: "已刪除你的雲端資料。",
    deleteFailed: "無法刪除雲端資料。沒有移除任何內容。",
    conflictTitle: "要保留哪一份進度？",
    conflictBody:
      "此裝置與雲端存檔在上次同步後都有變更。保留雲端版本時，此裝置的版本會在本機留作備份；保留此裝置則會取代雲端版本。",
    conflictCharacter: "這是單一英雄的紀錄。",
    keepDevice: "保留此裝置",
    keepCloud: "保留雲端",
    decideLater: "稍後再決定",
    sideDevice: "此裝置",
    sideCloud: "雲端",
    lastSaved: "上次儲存",
    unknownTime: "未知",
    factEssence: "精華",
    factGold: "金幣",
    factHeroes: "已解鎖英雄",
    factRuns: "完成的冒險",
    factBestScore: "最高分",
    factTier: "階級",
  },
);

export type CloudStrings = Strings<keyof (typeof CLOUD_CATALOG)["en-US"]>;

export function cloudStrings(locale: Locale): CloudStrings {
  return resolveStrings(CLOUD_CATALOG, locale);
}
