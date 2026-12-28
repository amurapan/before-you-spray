import { BEEKEEPER_CONFIG } from "../config.js";
import { registerBeekeeperBridge } from "../lib/bridge-factory.mjs";

export function registerActions(actions) {
  registerBeekeeperBridge(actions, BEEKEEPER_CONFIG);
}
