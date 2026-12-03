import { describe, expect, test } from "vitest";
import { placeCoords } from "./places";

describe("placeCoords", () => {
  test("finds catalog buildings inside room-level venue text", () => {
    expect(placeCoords("Goldman Conference Room, Encina Hall, E409")?.name).toBe("Encina Hall");
    expect(placeCoords("Landau 351")?.name).toBe("Landau Economics Building");
    expect(placeCoords("Lane History Corner 307")?.name).toBe("Building 200, History Corner");
    expect(placeCoords("CoHo")?.name).toBe("Tresidder Union");
    expect(placeCoords("380-380F")?.name).toBe("Building 380, Math Corner");
    expect(placeCoords("Livestreamed online and at Maples Pavilion")?.name).toBe("Maples Pavilion");
  });

  test("never guesses", () => {
    expect(placeCoords("Off campus: The Stanford Theater in Downtown Palo Alto")).toBeUndefined();
    expect(placeCoords("Miami, FL United States")).toBeUndefined();
    expect(placeCoords("The Arbor")).toBeUndefined();
    expect(placeCoords("TBD")).toBeUndefined();
    expect(placeCoords(undefined)).toBeUndefined();
    // One-word house names only count at the start, so a room named after someone isn't a dorm.
    expect(placeCoords("Rogers Room, Old Union")?.name).toBe("Old Union");
    expect(placeCoords("Rogers")?.name).toBe("Rogers");
    expect(placeCoords("Building 520, Room 131")).toBeUndefined();
  });
});
