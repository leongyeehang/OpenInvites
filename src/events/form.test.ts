import { describe, expect, it } from "vitest";
import { parseEventForm, partChanges, SETTINGS_PARTS, type EventSettings, type SettingsFields, type SettingsPart } from "./form";

const valid = {
  title: "Ada’s birthday",
  allDay: false,
  start: "2027-03-06T19:00",
  end: "",
  timeZone: "Asia/Singapore",
  location: "Ah Ma’s house, 3rd floor",
  description: { blocks: [{ type: "paragraph" as const, spans: [{ text: "Bring nothing." }] }] },
  plusOnesAllowed: "1",
  requirePlusOneNames: false,
  capacity: "40",
  approvalRequired: true,
  emailField: "optional",
  phoneField: "none",
  verifyEmail: true,
  notifyOnRsvp: true,
  remindersEnabled: true,
  followUpEnabled: true,
  notifyOnComment: true,
  albumVisibility: "going",
  albumApprovalRequired: true,
  notifyOnPhoto: false,
  albumVideosAllowed: true,
  albumMaxVideoMinutes: "",
  albumMaxVideoMb: "",
  albumCopySizes: ["1080p", "720p"],
  albumKeepTakenAt: true,
  albumKeepCamera: false,
  albumOrder: "taken",
  inviteOnly: true,
};

describe("parseEventForm", () => {
  it("turns wall-clock times in the event's zone into instants", () => {
    expect(parseEventForm(valid)).toEqual({
      ok: true,
      input: {
        title: "Ada’s birthday",
        allDay: false,
        startsAt: new Date("2027-03-06T11:00:00Z"),
        endsAt: null,
        timeZone: "Asia/Singapore",
        location: "Ah Ma’s house, 3rd floor",
        // The document the host wrote, and the plain words derived from it.
        description: "Bring nothing.",
        descriptionRich: valid.description,
        plusOnesAllowed: 1,
        requirePlusOneNames: false,
        capacity: 40,
        approvalRequired: true,
        emailField: "optional",
        phoneField: "none",
        verifyEmail: true,
        notifyOnRsvp: true,
        remindersEnabled: true,
  followUpEnabled: true,
        notifyOnComment: true,
        albumVisibility: "going",
        albumApprovalRequired: true,
        notifyOnPhoto: false,
        albumVideosAllowed: true,
        albumMaxVideoMinutes: null,
        albumMaxVideoMb: null,
        albumCopySizes: ["1080p", "720p"],
        albumKeepTakenAt: true,
        albumKeepCamera: false,
        albumOrder: "taken",
        inviteOnly: true,
      },
    });
  });

  it("requires a title and a start", () => {
    expect(parseEventForm({ ...valid, title: "   " })).toEqual({ ok: false, error: "titleRequired" });
    expect(parseEventForm({ ...valid, start: "" })).toEqual({ ok: false, error: "startRequired" });
    expect(parseEventForm({ ...valid, start: "yesterday" })).toEqual({ ok: false, error: "startInvalid" });
  });

  it("wants the end after the start", () => {
    expect(parseEventForm({ ...valid, end: "2027-03-06T18:00" })).toEqual({ ok: false, error: "endBeforeStart" });
    expect(parseEventForm({ ...valid, end: "2027-03-06T19:00" })).toEqual({ ok: false, error: "endBeforeStart" });
    const result = parseEventForm({ ...valid, end: "2027-03-06T22:00" });
    expect(result.ok && result.input.endsAt?.toISOString()).toBe("2027-03-06T14:00:00.000Z");
  });

  it("stores all-day events as dates at midnight in the zone, with no end on a single day", () => {
    const oneDay = parseEventForm({ ...valid, allDay: true, start: "2027-03-06", end: "2027-03-06" });
    expect(oneDay.ok && oneDay.input).toMatchObject({
      allDay: true,
      startsAt: new Date("2027-03-05T16:00:00Z"),
      endsAt: null,
    });
    const twoDays = parseEventForm({ ...valid, allDay: true, start: "2027-03-06", end: "2027-03-07" });
    expect(twoDays.ok && twoDays.input.endsAt?.toISOString()).toBe("2027-03-06T16:00:00.000Z");
  });

  it("rejects a time zone that is not on the list", () => {
    expect(parseEventForm({ ...valid, timeZone: "Mars/Olympus" })).toEqual({ ok: false, error: "timeZoneInvalid" });
  });

  it("only takes an album visibility it knows", () => {
    for (const albumVisibility of ["replied", "going", "hosts"]) {
      const parsed = parseEventForm({ ...valid, albumVisibility });
      expect(parsed.ok && parsed.input.albumVisibility).toBe(albumVisibility);
    }
    expect(parseEventForm({ ...valid, albumVisibility: "everyone" })).toEqual({ ok: false, error: "albumVisibilityInvalid" });
  });

  // M7 ticket 05: the video settings. Blank caps mean the site's; a cap above the site's is kept
  // as typed, since the effective cap is decided when a clip is checked (album/video.ts).
  it("reads the video caps as whole numbers, blank for none, and the video sizes", () => {
    const parsed = parseEventForm({ ...valid, albumVideosAllowed: false, albumMaxVideoMinutes: "2", albumMaxVideoMb: "9000", albumCopySizes: ["720p"] });
    expect(parsed.ok && parsed.input).toMatchObject({ albumVideosAllowed: false, albumMaxVideoMinutes: 2, albumMaxVideoMb: 9000, albumCopySizes: ["720p"] });
    const blank = parseEventForm({ ...valid, albumMaxVideoMinutes: " ", albumMaxVideoMb: "" });
    expect(blank.ok && blank.input).toMatchObject({ albumMaxVideoMinutes: null, albumMaxVideoMb: null });
  });

  // M8 ticket 02: the sizes a host ticks, largest first, each once; none is allowed.
  it("reads the ticked video sizes largest first, each once, and none as none", () => {
    const sizes = (albumCopySizes: string[]) => {
      const parsed = parseEventForm({ ...valid, albumCopySizes });
      return parsed.ok && parsed.input.albumCopySizes;
    };
    expect(sizes(["720p", "1080p"])).toEqual(["1080p", "720p"]);
    expect(sizes(["720p"])).toEqual(["720p"]);
    expect(sizes([])).toEqual([]);
    expect(sizes(["720p", "720p"])).toEqual(["720p"]);
  });

  // M8 ticket 07: the details a host keeps, and the album's order.
  it("passes the two switches for details through, and reads the album's order", () => {
    const parsed = parseEventForm({ ...valid, albumKeepTakenAt: false, albumKeepCamera: true, albumOrder: "added" });
    expect(parsed.ok && parsed.input).toMatchObject({ albumKeepTakenAt: false, albumKeepCamera: true, albumOrder: "added" });
    const taken = parseEventForm({ ...valid, albumOrder: "taken" });
    expect(taken.ok && taken.input.albumOrder).toBe("taken");
    for (const albumOrder of ["", "newest", "Taken"]) {
      expect(parseEventForm({ ...valid, albumOrder })).toEqual({ ok: false, error: "albumOrderInvalid" });
    }
  });

  it("refuses a video cap outside its range or not a whole number, and an unknown size, naming each", () => {
    for (const minutes of ["0", "181", "1.5", "two"]) {
      expect(parseEventForm({ ...valid, albumMaxVideoMinutes: minutes })).toEqual({ ok: false, error: "albumMaxVideoMinutesInvalid" });
    }
    for (const mb of ["0", "10001", "-5"]) {
      expect(parseEventForm({ ...valid, albumMaxVideoMb: mb })).toEqual({ ok: false, error: "albumMaxVideoMbInvalid" });
    }
    // 4K is the operator's to make (ticket 04), never a host's to tick.
    expect(parseEventForm({ ...valid, albumCopySizes: ["4k"] })).toEqual({ ok: false, error: "albumSizesInvalid" });
    expect(parseEventForm({ ...valid, albumCopySizes: ["2160p"] })).toEqual({ ok: false, error: "albumSizesInvalid" });
  });

  it("asks for an email and a phone number only in the three ways it knows", () => {
    for (const emailField of ["none", "optional", "required"]) {
      const parsed = parseEventForm({ ...valid, emailField, phoneField: "required" });
      expect(parsed.ok && parsed.input).toMatchObject({ emailField, phoneField: "required" });
    }
    expect(parseEventForm({ ...valid, emailField: "on" })).toEqual({ ok: false, error: "contactFieldInvalid" });
    expect(parseEventForm({ ...valid, phoneField: "" })).toEqual({ ok: false, error: "contactFieldInvalid" });
  });

  it("allows between no plus-ones and ten", () => {
    expect(parseEventForm({ ...valid, plusOnesAllowed: "0" }).ok).toBe(true);
    expect(parseEventForm({ ...valid, plusOnesAllowed: "10" }).ok).toBe(true);
    expect(parseEventForm({ ...valid, plusOnesAllowed: "11" })).toEqual({ ok: false, error: "plusOnesAllowedInvalid" });
    expect(parseEventForm({ ...valid, plusOnesAllowed: "-1" })).toEqual({ ok: false, error: "plusOnesAllowedInvalid" });
    expect(parseEventForm({ ...valid, plusOnesAllowed: "lots" })).toEqual({ ok: false, error: "plusOnesAllowedInvalid" });
  });

  it("takes a capacity from 1 to 5000, and none when left empty", () => {
    for (const [typed, capacity] of [["1", 1], ["5000", 5000], [" 30 ", 30], ["", null], ["  ", null]] as const) {
      const parsed = parseEventForm({ ...valid, capacity: typed });
      expect(parsed.ok && parsed.input.capacity).toBe(capacity);
    }
    for (const typed of ["0", "5001", "-3", "2.5", "1e3", "forty"]) {
      expect(parseEventForm({ ...valid, capacity: typed })).toEqual({ ok: false, error: "capacityInvalid" });
    }
  });
});

describe("parseEventForm with times that do not exist", () => {
  it("rejects a date the calendar does not have", () => {
    expect(parseEventForm({ ...valid, start: "2027-02-30T19:00" })).toEqual({ ok: false, error: "startInvalid" });
    expect(parseEventForm({ ...valid, start: "2027-03-06T24:30" })).toEqual({ ok: false, error: "startInvalid" });
  });

  it("rejects a wall-clock time the clocks skip over", () => {
    // New York, 14 March 2027: 02:00 to 03:00 never happens.
    expect(parseEventForm({ ...valid, timeZone: "America/New_York", start: "2027-03-14T02:30" })).toEqual({
      ok: false,
      error: "startInvalid",
    });
  });
});

// Settings are saved one part at a time (event workspace spec, "Saving").
describe("partChanges", () => {
  const stored: EventSettings = {
    plusOnesAllowed: 2,
    requirePlusOneNames: true,
    capacity: 40,
    approvalRequired: true,
    emailField: "required",
    phoneField: "optional",
    verifyEmail: true,
    notifyOnRsvp: true,
    remindersEnabled: true,
    followUpEnabled: true,
    notifyOnComment: true,
    inviteOnly: true,
    albumVisibility: "hosts",
    albumApprovalRequired: true,
    notifyOnPhoto: true,
    albumVideosAllowed: true,
    albumMaxVideoMinutes: 5,
    albumMaxVideoMb: null,
    albumCopySizes: ["720p"],
    albumKeepTakenAt: true,
    albumKeepCamera: true,
    albumOrder: "taken",
  };
  // What a form posts whose boxes are all unticked and whose fields are as they are here.
  const posted: SettingsFields = {
    ...{ plusOnesAllowed: "0", requirePlusOneNames: false, capacity: "", approvalRequired: false, emailField: "none", phoneField: "none", verifyEmail: false },
    ...{ notifyOnRsvp: false, remindersEnabled: false, followUpEnabled: false, notifyOnComment: false, inviteOnly: false },
    ...{ albumVisibility: "going", albumApprovalRequired: false, notifyOnPhoto: false, albumVideosAllowed: false, albumMaxVideoMinutes: "", albumMaxVideoMb: "9" },
    ...{ albumCopySizes: [], albumKeepTakenAt: false, albumKeepCamera: false, albumOrder: "added" },
  };
  const BOTH = { album: true, videos: true };
  const changes = (part: SettingsPart, drawn: readonly string[] = SETTINGS_PARTS[part], on = BOTH, fields = posted) => {
    const parsed = partChanges(part, fields, drawn, stored, on);
    if (!parsed.ok) throw new Error(parsed.error);
    return parsed.changes;
  };

  it("changes every field of its own part and none of another's", () => {
    for (const part of Object.keys(SETTINGS_PARTS) as SettingsPart[]) expect(Object.keys(changes(part)).sort()).toEqual([...SETTINGS_PARTS[part]].sort());
    expect(changes("who")).toEqual({ inviteOnly: false, capacity: null, plusOnesAllowed: 0, requirePlusOneNames: false, approvalRequired: false });
  });

  it("has every setting in one part and one alone", () => {
    expect(Object.values(SETTINGS_PARTS).flat().sort()).toEqual(Object.keys(stored).sort());
  });

  it("ignores a field of another part, posted by hand", () => {
    expect(changes("ask", ["emailField", "inviteOnly", "capacity"])).toEqual({ emailField: "none" });
  });

  it("keeps a control the form did not draw", () => {
    expect(changes("who", ["inviteOnly", "capacity", "plusOnesAllowed", "approvalRequired"])).not.toHaveProperty("requirePlusOneNames");
    expect(changes("album", ["albumVisibility"])).toEqual({ albumVisibility: "going" });
  });

  it("keeps the album's settings while the Album is off for the site, and the videos' while Videos are, though they were drawn", () => {
    expect(changes("album", undefined, { album: false, videos: true })).toEqual({});
    expect(changes("emails", undefined, { album: false, videos: true })).toEqual({ remindersEnabled: false, notifyOnRsvp: false, notifyOnComment: false });
    const noVideos = changes("album", undefined, { album: true, videos: false });
    expect(noVideos).toMatchObject({ albumApprovalRequired: false, albumOrder: "added" });
    expect(noVideos).not.toHaveProperty("albumVideosAllowed");
  });

  it("refuses what the part itself has wrong", () => {
    expect(partChanges("who", { ...posted, capacity: "lots" }, SETTINGS_PARTS.who, stored, BOTH)).toEqual({ ok: false, error: "capacityInvalid" });
    expect(partChanges("emails", { ...posted, capacity: "lots" }, SETTINGS_PARTS.emails, stored, BOTH)).toMatchObject({ ok: true });
  });
});
