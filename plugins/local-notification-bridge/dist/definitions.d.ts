import type { Plugin } from "@capacitor/core";
export interface LocalNotificationItem {
  packageName: string;
  title: string;
  text: string;
  postedAt: number;
}
export interface LocalNotificationBridgePlugin extends Plugin {
  hasAccess(): Promise<{ granted: boolean }>;
  openSettings(): Promise<void>;
  getRecent(): Promise<{ notifications: LocalNotificationItem[] }>;
  clearRecent(): Promise<void>;
}
