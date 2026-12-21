import { describe, expect, it } from "vitest";
import { chapterIconFor, slugifyHeading, splitReadmeChapters } from "./readme-chapters";

describe("@quiverlauncher/ui/readme-chapters", () => {
  it("splits at the shallowest heading level that occurs at least twice and ignores code fences", () => {
    const md = [
      "# Longshot Launcher",
      "",
      "Intro paragraph with [link][docs].",
      "",
      "## Install and play",
      "Steps here.",
      "```bash",
      "## Not a heading inside fence",
      "```",
      "",
      "## Updates and storage",
      "More details.",
      "",
      "[docs]: https://example.com/docs",
    ].join("\n");

    const split = splitReadmeChapters(md);
    expect(split.intro).toContain("# Longshot Launcher");
    expect(split.intro).toContain("[docs]: https://example.com/docs");
    expect(split.chapters).toHaveLength(2);
    expect(split.chapters[0]?.title).toBe("Install and play");
    expect(split.chapters[0]?.id).toBe("install-and-play");
    expect(split.chapters[0]?.body).toContain("## Not a heading inside fence");
    expect(split.chapters[0]?.body).toContain("[docs]: https://example.com/docs");
    expect(split.chapters[1]?.title).toBe("Updates and storage");
  });

  it("keeps short READMEs with fewer than 2 sections unsplit", () => {
    const md = "# Only Title\n\nJust a short description.";
    const split = splitReadmeChapters(md);
    expect(split.chapters).toEqual([]);
    expect(split.intro).toBe(md);
  });

  it("generates clean slugs and resolves icons for common headings", () => {
    expect(slugifyHeading("Install & Play!")).toBe("install-play");
    expect(chapterIconFor("Install and play")).not.toBe(chapterIconFor("License"));
  });
});
