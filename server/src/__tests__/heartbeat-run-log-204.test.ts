import { describe, expect, it, vi, beforeEach } from "vitest";
import request from "supertest";
import express from "express";
import { agentRoutes } from "../routes/agents.js";

// Mock services
vi.mock("../services/index.js", () => {
  const mockHeartbeatService = {
    getRun: vi.fn(),
    readLog: vi.fn(),
  };
  return {
    agentService: () => ({}),
    agentInstructionsService: () => ({}),
    accessService: () => ({}),
    approvalService: () => ({}),
    companySkillService: () => ({}),
    budgetService: () => ({}),
    heartbeatService: () => mockHeartbeatService,
    issueApprovalService: () => ({}),
    issueService: () => ({}),
    logActivity: vi.fn(),
    secretService: () => ({}),
    syncInstructionsBundleConfigFromFilePath: vi.fn(),
    workspaceOperationService: () => ({}),
  };
});

vi.mock("./authz", () => ({
  assertBoard: vi.fn(),
  assertCompanyAccess: vi.fn(),
  assertInstanceAdmin: vi.fn(),
  getActorInfo: vi.fn(() => ({ type: "board", userId: "user-1", companyIds: ["company-1"] })),
}));

vi.mock("../services/instance-settings.js", () => ({
  instanceSettingsService: () => ({
    getGeneral: vi.fn(() => ({ censorUsernameInLogs: false })),
  }),
}));

vi.mock("../redaction.js", () => ({
  redactEventPayload: (x: any) => x,
}));
vi.mock("../log-redaction.js", () => ({
  redactCurrentUserValue: (x: any, _y: any) => x,
}));
vi.mock("./org-chart-svg.js", () => ({
  renderOrgChartSvg: vi.fn(() => "<svg/>"),
  renderOrgChartPng: vi.fn(() => Buffer.from("png")),
}));

// Import the mocked services module to access the mock instance
import * as services from "../services/index.js";

function getMockHeartbeat() {
  return services.heartbeatService();
}

function createApp() {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    (req as any).actor = {
      type: "board",
      userId: "user-1",
      companyIds: ["company-1"],
      source: "session",
      isInstanceAdmin: false,
    };
    next();
  });
  const router = agentRoutes({} as any);
  app.use("/api", router);
  return app;
}

describe("GET /heartbeat-runs/:runId/log", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 404 when run does not exist", async () => {
    const mockHb = getMockHeartbeat();
    mockHb.getRun.mockResolvedValue(null);

    const app = createApp();
    const res = await request(app).get("/api/heartbeat-runs/unknown-run-id/log");
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Heartbeat run not found" });
  });

  it("returns 204 No Content with x-logs-pending when run exists but logStore/logRef missing", async () => {
    const mockHb = getMockHeartbeat();
    mockHb.getRun.mockResolvedValue({
      id: "run-123",
      companyId: "company-1",
      logStore: null,
      logRef: null,
    });

    const app = createApp();
    const res = await request(app).get("/api/heartbeat-runs/run-123/log");
    expect(res.status).toBe(204);
    expect(res.header["x-logs-pending"]).toBe("true");
    expect(res.body).toEqual({});
  });

  it("returns log content when run exists with logStore and logRef", async () => {
    const mockHb = getMockHeartbeat();
    mockHb.getRun.mockResolvedValue({
      id: "run-456",
      companyId: "company-1",
      logStore: "store-1",
      logRef: "ref-1",
    });
    mockHb.readLog.mockResolvedValue({
      runId: "run-456",
      store: "store-1",
      logRef: "ref-1",
      content: "hello log",
      nextOffset: 9,
    });

    const app = createApp();
    const res = await request(app).get("/api/heartbeat-runs/run-456/log");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      runId: "run-456",
      store: "store-1",
      logRef: "ref-1",
      content: "hello log",
      nextOffset: 9,
    });
  });
});
