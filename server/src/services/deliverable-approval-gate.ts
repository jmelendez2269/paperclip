import { and, eq, inArray } from "drizzle-orm";
import type { Db } from "@paperclipai/db";
import { agents, approvals, companies, issueApprovals, issues, issueWorkProducts } from "@paperclipai/db";

export function deliverableApprovalGateService(db: Db) {
  /**
   * Check whether the given agent requires deliverable approval,
   * falling back to the company-level default.
   */
  async function requiresApproval(agentId: string): Promise<boolean> {
    const row = await db
      .select({
        agentFlag: agents.requireDeliverableApproval,
        companyDefault: companies.defaultRequireDeliverableApproval,
      })
      .from(agents)
      .innerJoin(companies, eq(agents.companyId, companies.id))
      .where(eq(agents.id, agentId))
      .then((rows) => rows[0] ?? null);

    if (!row) return false;
    // Agent-level setting takes precedence; if false, fall back to company default
    return row.agentFlag || row.companyDefault;
  }

  /**
   * Called when an agent tries to transition an issue to `done` or `in_review`.
   * If the agent requires deliverable approval and the issue has work products:
   * - Flips work products with reviewState "none" to "needs_board_review"
   * - Creates an `approve_deliverable` approval
   * - Links the approval to the issue
   * - Returns the approval (caller should intercept the transition to hold at `in_review`)
   *
   * Returns null if no gate is needed.
   */
  async function maybeCreateGate(
    issueId: string,
    companyId: string,
    agentId: string,
  ): Promise<{ approvalId: string; intercepted: true } | null> {
    const needed = await requiresApproval(agentId);
    if (!needed) return null;

    // Check for work products on this issue
    const workProducts = await db
      .select()
      .from(issueWorkProducts)
      .where(eq(issueWorkProducts.issueId, issueId));

    if (workProducts.length === 0) return null;

    // Check if there's already a pending approve_deliverable approval for this issue
    const existingApproval = await db
      .select({ id: approvals.id, status: approvals.status })
      .from(issueApprovals)
      .innerJoin(approvals, eq(issueApprovals.approvalId, approvals.id))
      .where(
        and(
          eq(issueApprovals.issueId, issueId),
          eq(approvals.type, "approve_deliverable"),
          inArray(approvals.status, ["pending", "revision_requested"]),
        ),
      )
      .then((rows) => rows[0] ?? null);

    if (existingApproval) {
      // Already gated — just make sure we stay in_review
      return { approvalId: existingApproval.id, intercepted: true };
    }

    // Flip work products to needs_board_review
    const noneReviewProducts = workProducts.filter((wp) => wp.reviewState === "none");
    if (noneReviewProducts.length > 0) {
      await db
        .update(issueWorkProducts)
        .set({ reviewState: "needs_board_review", updatedAt: new Date() })
        .where(
          and(
            eq(issueWorkProducts.issueId, issueId),
            eq(issueWorkProducts.reviewState, "none"),
          ),
        );
    }

    // Fetch issue details for the approval payload
    const issue = await db
      .select({ title: issues.title, identifier: issues.identifier })
      .from(issues)
      .where(eq(issues.id, issueId))
      .then((rows) => rows[0] ?? null);

    // Create the approval
    const [approval] = await db
      .insert(approvals)
      .values({
        companyId,
        type: "approve_deliverable",
        requestedByAgentId: agentId,
        requestedByUserId: null,
        status: "pending",
        payload: {
          issueId,
          issueTitle: issue?.title ?? null,
          issueIdentifier: issue?.identifier ?? null,
          agentId,
          workProductIds: workProducts.map((wp) => wp.id),
          workProductTypes: workProducts.map((wp) => wp.type),
        },
        decisionNote: null,
        decidedByUserId: null,
        decidedAt: null,
      })
      .returning();

    // Link approval to issue
    await db.insert(issueApprovals).values({
      companyId,
      issueId,
      approvalId: approval.id,
      linkedByAgentId: agentId,
      linkedByUserId: null,
    });

    return { approvalId: approval.id, intercepted: true };
  }

  /**
   * Check if a child issue's parent has a pending deliverable approval.
   * Used as a delegation guard in the checkout flow.
   */
  async function isParentAwaitingApproval(issueId: string): Promise<boolean> {
    const issue = await db
      .select({ parentId: issues.parentId })
      .from(issues)
      .where(eq(issues.id, issueId))
      .then((rows) => rows[0] ?? null);

    if (!issue?.parentId) return false;

    const pendingApproval = await db
      .select({ id: approvals.id })
      .from(issueApprovals)
      .innerJoin(approvals, eq(issueApprovals.approvalId, approvals.id))
      .where(
        and(
          eq(issueApprovals.issueId, issue.parentId),
          eq(approvals.type, "approve_deliverable"),
          inArray(approvals.status, ["pending", "revision_requested"]),
        ),
      )
      .then((rows) => rows[0] ?? null);

    return pendingApproval != null;
  }

  /**
   * Called when an approve_deliverable approval is approved.
   * Marks work products as approved and transitions the issue to done.
   */
  async function onApproved(approvalId: string): Promise<void> {
    const linkedIssues = await db
      .select({ issueId: issueApprovals.issueId })
      .from(issueApprovals)
      .where(eq(issueApprovals.approvalId, approvalId));

    const now = new Date();
    for (const { issueId } of linkedIssues) {
      // Mark work products as approved
      await db
        .update(issueWorkProducts)
        .set({ reviewState: "approved", updatedAt: now })
        .where(
          and(
            eq(issueWorkProducts.issueId, issueId),
            eq(issueWorkProducts.reviewState, "needs_board_review"),
          ),
        );

      // Transition issue to done
      await db
        .update(issues)
        .set({ status: "done", completedAt: now, updatedAt: now })
        .where(
          and(
            eq(issues.id, issueId),
            eq(issues.status, "in_review"),
          ),
        );
    }
  }

  /**
   * Called when an approve_deliverable approval has changes requested.
   * Marks work products as changes_requested and transitions the issue back to in_progress.
   */
  async function onChangesRequested(approvalId: string): Promise<void> {
    const linkedIssues = await db
      .select({ issueId: issueApprovals.issueId })
      .from(issueApprovals)
      .where(eq(issueApprovals.approvalId, approvalId));

    const now = new Date();
    for (const { issueId } of linkedIssues) {
      await db
        .update(issueWorkProducts)
        .set({ reviewState: "changes_requested", updatedAt: now })
        .where(
          and(
            eq(issueWorkProducts.issueId, issueId),
            eq(issueWorkProducts.reviewState, "needs_board_review"),
          ),
        );

      await db
        .update(issues)
        .set({ status: "in_progress", completedAt: null, updatedAt: now })
        .where(
          and(
            eq(issues.id, issueId),
            eq(issues.status, "in_review"),
          ),
        );
    }
  }

  /**
   * Called when an approve_deliverable approval is rejected.
   * Cancels the linked issues.
   */
  async function onRejected(approvalId: string): Promise<void> {
    const linkedIssues = await db
      .select({ issueId: issueApprovals.issueId })
      .from(issueApprovals)
      .where(eq(issueApprovals.approvalId, approvalId));

    const now = new Date();
    for (const { issueId } of linkedIssues) {
      await db
        .update(issues)
        .set({ status: "cancelled", cancelledAt: now, updatedAt: now })
        .where(eq(issues.id, issueId));
    }
  }

  return {
    requiresApproval,
    maybeCreateGate,
    isParentAwaitingApproval,
    onApproved,
    onChangesRequested,
    onRejected,
  };
}
