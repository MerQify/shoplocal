/**
 * What the setup step hands the journeys, per host, on disk under `e2e/.state/<host name>/`
 * (gitignored). Playwright runs the setup project and the journey project in separate processes,
 * so a file is the only channel that survives between them.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { TestInfo } from "@playwright/test";
import { assertStagingHost, type StagingHost } from "../hosts";
import type { RunProduct } from "./run-product";

export const STATE_ROOT = join(__dirname, "..", ".state");

export interface RunState {
  runId: string;
  guestEmail: string;
  product: RunProduct;
}

export function hostFor(testInfo: TestInfo): StagingHost {
  const baseURL = testInfo.project.use.baseURL;
  if (!baseURL) throw new Error(`project ${testInfo.project.name} has no baseURL`);
  return assertStagingHost(new URL(baseURL).host);
}

export function stateDir(host: StagingHost): string {
  const dir = join(STATE_ROOT, host.name);
  mkdirSync(dir, { recursive: true });
  return dir;
}

export const customerStatePath = (host: StagingHost) => join(stateDir(host), "customer.json");
export const staffStatePath = (host: StagingHost) => join(stateDir(host), "staff.json");
const runPath = (host: StagingHost) => join(stateDir(host), "run.json");
const ordersPath = (host: StagingHost) => join(stateDir(host), "orders.json");

export function writeRun(host: StagingHost, run: RunState): void {
  writeFileSync(runPath(host), JSON.stringify(run, null, 2));
  writeFileSync(ordersPath(host), "{}");
}

export function readRun(host: StagingHost): RunState {
  return JSON.parse(readFileSync(runPath(host), "utf8")) as RunState;
}

export type OrderKey = "guest" | "customer";

export function recordOrder(host: StagingHost, key: OrderKey, orderNumber: string): void {
  const orders = JSON.parse(readFileSync(ordersPath(host), "utf8")) as Record<string, string>;
  orders[key] = orderNumber;
  writeFileSync(ordersPath(host), JSON.stringify(orders, null, 2));
}

export function readOrder(host: StagingHost, key: OrderKey): string {
  const orders = JSON.parse(readFileSync(ordersPath(host), "utf8")) as Record<string, string>;
  const orderNumber = orders[key];
  if (!orderNumber)
    throw new Error(`no ${key} order was recorded for ${host.host}; journey 2 or 3 failed`);
  return orderNumber;
}
