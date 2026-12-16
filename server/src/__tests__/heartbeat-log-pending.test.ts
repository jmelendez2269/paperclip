import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { agentRoutes } from "../routes/agents.js";
import { errorHandler } from "../middleware/index.js";

const mockHeartbeatService = vi.hoisted(() => ({
  getRun: vi.fn(),
  readLog: vi.fn(),
}));

vi.mock("../services/index.js", () => ({
  agentService: () => ({
    getById: vi.fn(),
    update: vi.fn(),
    resolveByReference: vi.fn(),
  }),
  accessService: () => ({
    canUser: vi.fn(),
    hasPermission: vi.fn(),
  }),
  agentInstructionsService: () => ({}),
  approvalService: () => ({}),
  companySkillService: () => ({ listRuntimeSkillEntries: vi.fn() }),
  budgetService: () => ({}),
  heartbeatService: () => mockHeartbeatService,
  issueApprovalService: () => ({}),
  issueService: () => ({}),
  logActivity: vi.fn(),
  secretService: () => ({}),
  syncInstructionsBundleConfigFromFilePath: vi.fn((_agent, config) => config),
  workspaceOperationService: () => ({}),
}));

vi.mock("../adapters/index.js", () => ({
  findServerAdapter: vi.fn((_type: string) => ({ type: _type })),
  listAdapterModels: vi.fn(),
}));

function createApp() {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    (req as any).actor = {
      type: "board",
      userId: "local-board",
      companyIds: ["company-1"],
      source: "local_implicit",
      isInstanceAdmin: false,
    };
    next();
  });
  app.use("/api", agentRoutes({} as any));
  app.use(errorHandler);
  return app;
}

describe("GET /heartbeat-runs/:runId/log", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 404 when run not found", async () => {
    mockHeartbeatService.getRun.mockResolvedValue(null);
    const app = createApp();
    const res = await request(app).get("/api/heartbeat-runs/unknown/log");
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Heartbeat run not found" });
  });

  it("returns 204 with x-logs-pending when run exists but logs not ready (missing logStore/logRef)", async () => {
    const run = {
      id: "run-1",
      companyId: "company-1",
      logStore: null,
      logRef: null,
    } as any;
    mockHeartbeatService.getRun.mockResolvedValue(run);
    const app = createApp();
    const res = await request(app).get("/api/heartbeat-runs/run-1/log");
    expect(res.status).toBe(204);
    expect(res.header["x-logs-pending"]).toBe("true");
    expect(res.body).toEqual({});
    expect(mockHeartbeatService.readLog).not.toHaveBeenCalled();
  });

  it("returns 200 with log content when logs are ready", async () => {
    const run = {
      id: "run-2",
      companyId: "company-1",
      logStore: "local_file",
      logRef: "some-ref",
    } as any;
    mockHeartbeatService.getRun.mockResolvedValue(run);
    mockHeartbeatService.readLog.mockResolvedValue({
      runId: "run-2",
      store: "local_file",
      logRef: "some-ref",
      content: "log data",
      nextOffset: 8,
    });
    const app = createApp();
    const res = await request(app).get("/api/heartbeat-runs/run-2/log");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      runId: "run-2",
      store: "local_file",
      logRef: "some-ref",
      content: "log data",
      nextOffset: 8,
    });
  });
});
