/**
 * Desktop tray and Discord Rich Presence hooks, kept out of `settings-page.tsx`
 * so the Settings screen can be code-split lazily from the startup bundle.
 */
import { useEffect } from "react";
import { t } from "@lingui/core/macro";
import { native } from "./native";
import { useLauncher } from "./store";

const onComputer = (os: string) => os === "windows" || os === "linux" || os === "macos";

export function useTray() {
  const { settings, config } = useLauncher();
  const open = t({ message: "Open Quiver Launcher", comment: "Item in the launcher's menu in the Windows system tray" });
  const quit = t({ message: "Quit", comment: "Item in the launcher's menu in the Windows system tray: closes the launcher" });
  useEffect(() => {
    if (config.os === "windows") native.setTray(Boolean(settings.closeToTray), open, quit).catch(() => {});
  }, [config.os, settings.closeToTray, open, quit]);
}

/** Discord's Rich Presence as the setting has it, in the player's language (discord.rs; computers only). */
export function useDiscordPresence() {
  const { settings, config } = useLauncher();
  const idle = t({ message: "Browsing games", comment: "On the player's Discord profile, under Quiver Launcher's name, while no game they started from it is running" });
  const button = t({
    message: "Get Quiver Launcher",
    comment: "Button on the player's Discord profile that opens Quiver Launcher's download page, for their friends. Discord cuts it at 32 characters",
  });
  const enabled = !settings.discordPresenceOff && onComputer(config.os);
  useEffect(() => void native.setDiscordPresence(enabled, { idle, button }).catch(() => {}), [enabled, idle, button]);
}
