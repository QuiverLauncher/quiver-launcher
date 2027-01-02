import { i18n } from "@lingui/core";
import { beforeEach, expect, it, vi } from "vitest";
import type { SaveCorrectionReport } from "@quiverlauncher/api";
import type { SavesInfo } from "./native";

const shares = vi.hoisted(() => ({ enabled: true }));
vi.mock("./telemetry", () => ({ telemetryChoice: () => shares }));
vi.mock("./store", () => ({ useLauncher: () => ({}) }));

import { correctionOf, correctionText, sendCorrection } from "./save-correction";

const report: SaveCorrectionReport = { os: "windows", from: "catalog", places: ["data/Reef", "app/Saves", "app/saves"], chosen: "localData/Reef/saves" };
const info = (correction?: SaveCorrectionReport) => ({ places: [], from: "you", backups: [], keep: 10, correction }) as SavesInfo;

beforeEach(() => {
  shares.enabled = true;
  i18n.loadAndActivate({ locale: "en", messages: {} });
});

it("is offered for a catalog app on a computer, to a player who shares usage data", () => {
  const entry = { slug: "reef" };
  expect(correctionOf("a", entry, info(report), "windows")).toEqual({ slug: "reef", report });
  expect(correctionOf("a", entry, info(), "windows")).toBeNull();
  expect(correctionOf("a", entry, null, "windows")).toBeNull();
  expect(correctionOf("a", undefined, info(report), "windows")).toBeNull();
  expect(correctionOf("a", entry, info(report), "android")).toBeNull();
  shares.enabled = false;
  expect(correctionOf("a", entry, info(report), "windows")).toBeNull();
});

it("shows every value of what it sends, and nothing else", async () => {
  for (const chosen of [report.chosen, null]) {
    const correction = { slug: "reef", report: { ...report, chosen } };
    const send = vi.fn(async () => {});
    expect(await sendCorrection(correction, send)).toBe("sent");
    expect(send.mock.calls).toEqual([[{ slug: "reef" }, correction.report]]);
    const [[app, body]] = send.mock.calls as unknown as [[{ slug: string }, SaveCorrectionReport]];
    expect(correctionText(correction).flatMap((row) => row.values)).toEqual([app.slug, ...Object.values(body).flat().filter((v) => v !== null)]);
  }
});

it("asks again whether usage data is shared as it sends, and tries a failed one only once", async () => {
  const correction = { slug: "reef", report };
  const send = vi.fn(async () => Promise.reject(new Error("offline")));
  expect(await sendCorrection(correction, send)).toBe("failed");
  expect(send).toHaveBeenCalledTimes(1);
  shares.enabled = false;
  expect(await sendCorrection(correction, send)).toBe("off");
  expect(send).toHaveBeenCalledTimes(1);
});
