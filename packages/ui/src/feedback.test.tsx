import { describe, expect, it } from "vitest";
import { formatShortSpecs, shortCpu, shortGpu, shortOs } from "./feedback";

describe("@quiverlauncher/ui/feedback short hardware specs", () => {
  it("shortens verbose Windows, Intel, AMD, and NVIDIA strings cleanly", () => {
    expect(shortOs("Microsoft Windows 11 Pro")).toBe("W11");
    expect(shortOs("Windows 10 Home")).toBe("W10");
    expect(shortOs("SteamOS 3.7.13")).toBe("SteamOS 3.7.13");

    expect(shortCpu("13th Gen Intel(R) Core(TM) i9-13900K @ 3.00GHz")).toBe("i9-13900K");
    expect(shortCpu("AMD Ryzen 7 7800X3D 8-Core Processor")).toBe("Ryzen 7 7800X3D CPU");
    expect(shortCpu("AMD Custom APU 0405")).toBe("AMD Custom APU 0405");

    expect(shortGpu("NVIDIA GeForce RTX 4070 Laptop GPU")).toBe("NVIDIA RTX 4070 Laptop");
    expect(shortGpu("Intel(R) Iris(R) Xe Graphics")).toBe("Intel Iris Xe");
    expect(shortGpu("AMD Custom GPU 0405")).toBe("AMD Custom GPU 0405");
  });

  it("preserves full raw specs alongside shortened display parts", () => {
    const formatted = formatShortSpecs({
      osVersion: "Microsoft Windows 11 Pro",
      cpu: "13th Gen Intel(R) Core(TM) i9-13900K @ 3.00GHz",
      gpu: "NVIDIA GeForce RTX 4070 Laptop GPU",
      ramGb: 32,
    });
    expect(formatted.short).toEqual(["W11", "i9-13900K", "NVIDIA RTX 4070 Laptop", "32 GB RAM"]);
    expect(formatted.full).toEqual([
      "Microsoft Windows 11 Pro",
      "13th Gen Intel(R) Core(TM) i9-13900K @ 3.00GHz",
      "NVIDIA GeForce RTX 4070 Laptop GPU",
      "32 GB RAM",
    ]);
  });
});
