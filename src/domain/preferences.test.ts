import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  defaultPreferences,
  PreferencesRepository,
  YawmiDatabase,
} from "./preferences";

let database: YawmiDatabase;
let repository: PreferencesRepository;

beforeEach(() => {
  database = new YawmiDatabase("yawmi-preferences-test");
  repository = new PreferencesRepository(database);
});

afterEach(async () => {
  await database.delete();
});

describe("local appearance preferences", () => {
  it("uses defaults on first launch", async () => {
    expect(await repository.read()).toEqual(defaultPreferences);
  });

  it("persists across database connections and merges concurrent changes", async () => {
    await Promise.all([
      repository.update({ theme: "dark" }),
      repository.update({ textSize: "large" }),
    ]);
    database.close();
    const reopened = new YawmiDatabase(database.name);
    try {
      expect(await new PreferencesRepository(reopened).read()).toEqual({
        theme: "dark",
        textSize: "large",
      });
    } finally {
      reopened.close();
    }
  });

  it("rolls back the entire write if a value fails validation", async () => {
    await repository.update({ theme: "light" });
    await expect(
      repository.update({ theme: "dark", textSize: "unknown" as never }),
    ).rejects.toThrow(TypeError);
    expect(await repository.read()).toEqual({
      theme: "light",
      textSize: "standard",
    });
  });
});
