import { vault } from "@/lib/vault/store";
import type { OSConfig } from "@/lib/vault/config";
import { readOverrides } from "./writing-assist/switches";
import { missingPermissions } from "./prompt";
import type { Plugin } from "./types";

// Kept apart from harness.ts (which imports the registry) so a plugin's own
// code can check it without importing itself in a circle.

/** Whether a plugin may run: on in .os/config.yaml, or switched on for the
 * project (a project's own switches beat the global ones: the task's (a
 * skill's) first, then the plugin's), and with permissions that cover what
 * it declares. The reason it may not, or null. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function gatePlugin(plugin: Plugin<any, any>, config: OSConfig, projectId: string | undefined, task?: string): Promise<string | null> {
  const pluginId = plugin.manifest.id;
  let overrides: Record<string, boolean> = {};
  if (projectId) {
    const thing = await (await vault()).get(projectId);
    if (thing?.header.kind === "project") {
      overrides = readOverrides(thing.header.plugin_overrides);
    }
  }
  const taskKey = task ? `${pluginId}/${task}` : undefined;
  const own = taskKey !== undefined ? overrides[taskKey] : undefined;
  if (own === false) return `"${task}" is switched off for this project`;
  if (own === undefined) {
    if (overrides[pluginId] === false) return `Plugin "${pluginId}" is switched off for this project`;
    if (overrides[pluginId] === undefined && !config.plugins.includes(pluginId)) {
      return `Plugin "${pluginId}" is not enabled in .os/config.yaml`;
    }
    if (taskKey && config.skills_off?.includes(taskKey)) return `"${task}" is switched off`;
  }
  const missing = missingPermissions(plugin.manifest);
  if (missing.length) return `Plugin "${pluginId}" declares context it has no permission for: ${missing.join(", ")}`;
  return null;
}
