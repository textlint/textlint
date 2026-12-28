import { setTimeout } from "node:timers/promises";
import plugin from "../textlint-plugin-custom/index.js";
// Finish loading after the other plugins
await setTimeout(50);
export default plugin;
