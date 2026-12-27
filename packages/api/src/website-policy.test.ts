import { describe, expect, it } from "vitest";
import { cleanWebsiteUrl, isBlockedWebsiteUrl } from "./website-policy";

describe("website-policy", () => {
  it("blocks RecompLauncher, Quiver, and other third-party launchers or stores", () => {
    const blocked = [
      "https://recomplauncher.com/game/crimson-skies-high-road-to-revenge-repo",
      "https://www.recomplauncher.com/game/foo",
      "https://sub.recomplauncher.org/game/foo",
      "http://recomplauncher.net/foo",
      "https://recompstore.com/app/bar",
      "https://quiverlauncher.com/apps/foo",
      "https://github.com/RecompLauncher/catalog",
      "https://lutris.net/games/foo/",
      "https://heroicgameslauncher.com/",
      "https://playnite.link/",
      "https://portmaster.games/detail.html?name=foo",
      "https://store.steampowered.com/app/12345",
      "https://www.gog.com/en/game/foo",
      "https://store.epicgames.com/p/foo",
      "https://flathub.org/apps/org.example.App",
      "https://n64recomplauncher.io/game/foo",
      "https://port-launcher.dev/app/foo",
    ];
    for (const url of blocked) {
      expect(isBlockedWebsiteUrl(url), url).toBe(true);
      expect(cleanWebsiteUrl(url), url).toBeUndefined();
    }
  });

  it("allows legitimate project websites", () => {
    const allowed = [
      "https://shipofharkinian.com",
      "https://www.harbourmasters.org/projects",
      "https://zelda64recomp.org/docs/install",
      "https://opengoal.dev/",
      "https://example.github.io/my-port/",
      "https://indieauthor.itch.io/cool-port",
      "http://legacy-project.example.org/",
    ];
    for (const url of allowed) {
      expect(isBlockedWebsiteUrl(url), url).toBe(false);
      expect(cleanWebsiteUrl(url), url).toBe(url);
    }
    expect(cleanWebsiteUrl("http://legacy-project.example.org/", { httpsOnly: true })).toBeUndefined();
  });
});
