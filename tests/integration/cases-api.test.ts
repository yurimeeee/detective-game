import { beforeEach, describe, expect, it, vi } from "vitest";

import { GET as getCase } from "@/app/api/cases/[caseId]/route";
import { GET as listCases } from "@/app/api/cases/route";
import { getAdminDb } from "@/server/firebase-admin";

import { FIXTURE_CASE_DOC, fixtureSecret } from "../fixtures/cases";
import { clearFirestore } from "./helpers";

const SECRET = "SECRET_SOLUTION_TEXT";

async function seed(id: string, patch: Record<string, unknown>, status: "APPROVED" | "DRAFT") {
  const db = getAdminDb();
  await db.doc(`cases/${id}`).set({ ...FIXTURE_CASE_DOC, ...patch });
  await db.doc(`caseSecrets/${id}/versions/1`).set({ ...fixtureSecret(status), caseId: id });
}

const list = (query = "") => listCases(new Request(`http://localhost/api/cases${query}`), {});
const detail = (caseId: string) =>
  getCase(new Request(`http://localhost/api/cases/${encodeURIComponent(caseId)}`), {
    params: Promise.resolve({ caseId }),
  });

beforeEach(async () => {
  await clearFirestore();
  await seed("case-a", { sortOrder: 1, difficulty: "hard", estimatedMinutes: 40 }, "APPROVED");
  // 공개 문서에 비공개 필드가 실수로 섞인 상황
  await seed("case-b", { sortOrder: 2, genre: "crime", solution: SECRET }, "APPROVED");
  await seed("case-hidden", { published: false, sortOrder: 0 }, "DRAFT");
});

describe("GET /api/cases", () => {
  it("returns published cases with public fields only", async () => {
    const res = await list();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = await res.json();
    expect(body.cases.map((c: { id: string }) => c.id)).toEqual(["case-a", "case-b"]);
    expect(Object.keys(body.cases[1]).sort()).toEqual(
      ["difficulty", "estimatedMinutes", "genre", "id", "intro", "keywordCount", "title"].sort(),
    );
    const raw = JSON.stringify(body);
    expect(raw).not.toContain(SECRET);
    expect(raw).not.toContain("case-hidden");
    expect(raw).not.toMatch(/published|sortOrder|contentVersion|rubric|hints/);
  });

  it("filters and sorts", async () => {
    const ids = async (q: string) =>
      ((await (await list(q)).json()).cases as { id: string }[]).map((c) => c.id);
    expect(await ids("?genre=crime")).toEqual(["case-b"]);
    expect(await ids("?difficulty=medium")).toEqual([]);
    expect(await ids("?sort=easy-first")).toEqual(["case-b", "case-a"]);
    expect(await ids("?genre=&sort=")).toEqual(["case-a", "case-b"]);
  });

  it.each(["?genre=romance", "?sort=newest", "?genre=crime&genre=horror"])(
    "rejects invalid query %s with 400",
    async (q) => {
      vi.spyOn(console, "warn").mockImplementation(() => {});
      const res = await list(q);
      expect(res.status).toBe(400);
      expect(await res.json()).toMatchObject({ code: "INVALID_ARGUMENT" });
    },
  );
});

describe("GET /api/cases/:caseId", () => {
  it("returns the public case without secrets", async () => {
    const res = await detail("case-b");
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.case).toMatchObject({ id: "case-b", title: FIXTURE_CASE_DOC.title });
    expect(JSON.stringify(body)).not.toContain(SECRET);
  });

  it("answers unpublished, missing and malformed ids with the same 404", async () => {
    const bodies = [];
    for (const id of ["case-hidden", "nope", "../caseSecrets/case-a"]) {
      const res = await detail(id);
      expect(res.status).toBe(404);
      const body = await res.json();
      expect(typeof body.requestId).toBe("string");
      delete body.requestId;
      bodies.push(body);
    }
    expect(bodies[0]).toEqual({ code: "NOT_FOUND", message: "사건을 찾을 수 없습니다." });
    expect(bodies[1]).toEqual(bodies[0]);
    expect(bodies[2]).toEqual(bodies[0]);
  });
});
