import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { resolveBackAction } from "../src/platform/androidBack.ts";

describe("Android hardware back-button priority", () => {
  it("closes Settings, open Focus Cook dialog, and active sheets/duels before returning home or exiting", () => {
    assert.equal(
      resolveBackAction({
        settingsOpen: true,
        plusSheetOpen: true,
        hasOpenDialog: true,
        sheet: "duel",
        busy: true,
        activeTab: "pantry",
      }),
      "ignore",
    );

    assert.equal(
      resolveBackAction({
        settingsOpen: true,
        plusSheetOpen: true,
        hasOpenDialog: true,
        sheet: "duel",
        busy: false,
        activeTab: "pantry",
      }),
      "close-plus-sheet",
    );

    assert.equal(
      resolveBackAction({
        settingsOpen: true,
        plusSheetOpen: false,
        hasOpenDialog: true,
        sheet: "duel",
        busy: false,
        activeTab: "pantry",
      }),
      "close-settings",
    );

    assert.equal(
      resolveBackAction({
        settingsOpen: false,
        hasOpenDialog: true,
        sheet: "recipe",
        busy: false,
        activeTab: "picks",
      }),
      "close-dialog",
    );

    for (const sheet of ["duel", "basket", "recipe", "reward"] as const) {
      assert.equal(
        resolveBackAction({
          settingsOpen: false,
          hasOpenDialog: false,
          sheet,
          busy: false,
          activeTab: "picks",
        }),
        "close-sheet",
      );
    }

    assert.equal(
      resolveBackAction({
        settingsOpen: false,
        hasOpenDialog: false,
        sheet: null,
        busy: false,
        activeTab: "list",
      }),
      "go-home",
    );

    assert.equal(
      resolveBackAction({
        settingsOpen: false,
        hasOpenDialog: false,
        sheet: null,
        busy: false,
        activeTab: "picks",
      }),
      "exit-app",
    );
  });
});
