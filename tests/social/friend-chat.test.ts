import { describe, expect, it } from "vitest";
import { parseNotices, parseUnread } from "@/services/social";

describe("friend chat parsers", () => {
  it("reads the unread summary", () => {
    expect(
      parseUnread([
        { user_id: "u1", handle: "Ana", count: 3, preview: "gg", at: "2026-12-14T20:00:00Z" },
      ]),
    ).toEqual([
      { userId: "u1", handle: "Ana", count: 3, preview: "gg", at: Date.UTC(2026, 11, 14, 20) },
    ]);
    expect(parseUnread(null)).toBeNull();
  });

  it("reads notices, with empty Chinese text as none", () => {
    expect(
      parseNotices([
        {
          id: 4,
          title: "Patch",
          body: null,
          title_zh: "",
          body_zh: "內容",
          at: "2026-12-14T20:00:00Z",
        },
      ]),
    ).toEqual([
      {
        id: 4,
        title: "Patch",
        body: "",
        titleZh: null,
        bodyZh: "內容",
        at: Date.UTC(2026, 11, 14, 20),
      },
    ]);
    expect(parseNotices({})).toBeNull();
  });
});
