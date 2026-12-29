// Generated from spec/openapi.yaml by `pnpm generate`. Do not edit.
export const operationScopes = {
  listWorkspaces: ["workspaces:read"],
  listDashboards: ["dashboards:read"],
  listConnections: ["connections:read"],
  listDatasets: ["datasets:read"],
  getDataset: ["datasets:read"],
  refreshDataset: ["datasets:read","datasets:write"],
  getSupabaseMonitoring: ["health-reports:read"],
  listHealthReports: ["health-reports:read"],
  createHealthReport: ["health-reports:write"],
  getHealthReport: ["health-reports:read"],
} as const;
