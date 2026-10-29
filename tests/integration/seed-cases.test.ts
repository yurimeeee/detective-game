import { beforeEach, describe, expect, it } from "vitest";

import { seedCases } from "@/server/content/seed-cases";
import { getAdminDb } from "@/server/firebase-admin";
import { getCaseSecret, getPublishedCase } from "@/server/repos/cases-repo";

import { asApproved, loadCase, readJson } from "../fixtures/content";
import { clearFirestore } from "./helpers";

const ID = "paid-but-took-nothing";
const db = () => getAdminDb();
const bundle = (file: unknown, regression: unknown) => ({ file, regression, expectedId: ID });

beforeEach(async () => {
  await clearFirestore();
});

describe("seedCases (Firestore emulator)", () => {
  it("skips DRAFT content and writes nothing", async () => {
    const { file, regression } = loadCase();
    expect(await seedCases(db(), [bundle(file, regression)])).toEqual([
      { caseId: ID, action: "skipped", detail: "status DRAFT (not APPROVED)" },
    ]);
    expect((await db().doc(`cases/${ID}`).get()).exists).toBe(false);
    expect((await db().doc(`caseSecrets/${ID}/versions/1`).get()).exists).toBe(false);
  });

  it("blocks the invalid example draft", async () => {
    const [outcome] = await seedCases(db(), [{ file: readJson("examples/case-001-draft.json") }]);
    expect(outcome.action).toBe("blocked");
    expect((await db().collection("cases").get()).empty).toBe(true);
  });

  it("publishes APPROVED content with public/secret separation, idempotently", async () => {
    const { file, regression } = loadCase();
    const approved = asApproved(file);

    expect(await seedCases(db(), [bundle(approved, regression)])).toEqual([
      { caseId: ID, action: "published", detail: "v1" },
    ]);
    const published = await getPublishedCase(ID);
    expect(published?.summary.title).toBe("계산만 하고 간 손님");

    const caseDoc = (await db().doc(`cases/${ID}`).get()).data()!;
    expect(Object.keys(caseDoc)).not.toContain("solution");
    expect(JSON.stringify(caseDoc)).not.toContain(file.solution as string);
    expect((await getCaseSecret(ID, 1))?.solution).toBe(file.solution);

    expect(await seedCases(db(), [bundle(approved, regression)])).toEqual([
      { caseId: ID, action: "unchanged" },
    ]);
  });

  it("refuses to change stored content without bumping contentVersion", async () => {
    const { file, regression } = loadCase();
    await seedCases(db(), [bundle(asApproved(file), regression)]);

    const edited = asApproved({ ...file, solution: `${file.solution} (수정)` });
    const [outcome] = await seedCases(db(), [bundle(edited, regression)]);
    expect(outcome).toMatchObject({
      action: "blocked",
      detail: expect.stringContaining("bump contentVersion"),
    });
    expect((await getCaseSecret(ID, 1))?.solution).toBe(file.solution);
  });

  it("adds a new secret version on bump and keeps the old one for pinned sessions", async () => {
    const { file, regression } = loadCase();
    await seedCases(db(), [bundle(asApproved(file), regression)]);
    const v2 = asApproved({ ...file, contentVersion: 2, solution: `${file.solution} v2` });
    expect(await seedCases(db(), [bundle(v2, regression)])).toEqual([
      { caseId: ID, action: "published", detail: "v2" },
    ]);
    expect((await getPublishedCase(ID))?.contentVersion).toBe(2);
    expect((await getCaseSecret(ID, 1))?.solution).toBe(file.solution);
    expect((await getCaseSecret(ID, 2))?.solution).toContain("v2");

    const [downgrade] = await seedCases(db(), [bundle(asApproved(file), regression)]);
    expect(downgrade).toMatchObject({
      action: "blocked",
      detail: expect.stringContaining("newer"),
    });
  });

  it("unpublishes a case whose file is no longer APPROVED", async () => {
    const { file, regression } = loadCase();
    await seedCases(db(), [bundle(asApproved(file), regression)]);
    const revise = { ...file, validation: { status: "REVISE", issues: ["결함 발견"] } };
    expect(await seedCases(db(), [bundle(revise, regression)])).toEqual([
      { caseId: ID, action: "unpublished", detail: "status REVISE" },
    ]);
    expect(await getPublishedCase(ID)).toBeNull();
    expect((await getCaseSecret(ID, 1))?.solution).toBe(file.solution); // 데이터는 삭제하지 않음
  });
});
