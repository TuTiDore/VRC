import { parseDashboardData } from "./dashboard.js";
import { renderDashboard } from "./dashboard-render.js";

export async function loadDashboard(document: Document, url: string, fetcher: typeof fetch = fetch): Promise<void> {
  const status = document.querySelector<HTMLElement>("#dashboard-status");
  const root = document.querySelector<HTMLElement>("#dashboard");
  if (!status || !root) throw new Error("Dashboard shell is incomplete");

  status.hidden = false;
  status.dataset.state = "loading";
  status.textContent = "Loading creator data…";
  root.replaceChildren();

  try {
    const response = await fetcher(url, { headers: { Accept: "application/json" } });
    if (!response.ok) throw new Error(`Dashboard request failed (${response.status})`);
    const dashboard = parseDashboardData(await response.json());
    renderDashboard(document, root, dashboard, new URL(url, document.baseURI || undefined).origin);
    status.dataset.state = "loaded";
    status.hidden = true;
  } catch (error) {
    status.dataset.state = "error";
    status.textContent = "Creator data is temporarily unavailable. Please try again later.";
    console.error("Could not load dashboard", error);
  }
}
