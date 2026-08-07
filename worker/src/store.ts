import { parseDashboardData, type DashboardData } from "../../src/lib/dashboard.js";

export interface DashboardStore {
  read(): Promise<DashboardData | null>;
  publish(candidate: DashboardData): Promise<void>;
}

interface KvNamespace {
  get(key: string, type: "json"): Promise<unknown>;
  put(key: string, value: string): Promise<void>;
}

export class KvDashboardStore implements DashboardStore {
  constructor(private readonly namespace: KvNamespace) {}

  async read(): Promise<DashboardData | null> {
    const value: unknown = await this.namespace.get("dashboard/current", "json");
    return value === null ? null : parseDashboardData(value);
  }

  async publish(candidate: DashboardData): Promise<void> {
    const validated = parseDashboardData(candidate);
    if (validated.creators.length === 0) throw new Error("Dashboard has no creators");
    await this.namespace.put("dashboard/current", JSON.stringify(validated));
  }
}

export class MemoryDashboardStore implements DashboardStore {
  value: DashboardData | null;
  writes = 0;

  constructor(initial: DashboardData | null = null) {
    this.value = initial;
  }

  async read(): Promise<DashboardData | null> {
    return this.value;
  }

  async publish(candidate: DashboardData): Promise<void> {
    this.value = parseDashboardData(candidate);
    if (this.value.creators.length === 0) throw new Error("Dashboard has no creators");
    this.writes += 1;
  }
}
