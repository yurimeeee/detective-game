import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { NotePanel } from "@/components/play/note-panel";
import { NOTE_SAVE_DELAY_MS, useNote } from "@/components/play/use-note";
import { NOTE_MAX_LENGTH } from "@/shared/game";

type Handler = (url: string, init?: RequestInit) => Promise<Response>;

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const updated = () => json({ updatedAt: "2026-10-30T00:00:00.000Z" });

function Harness({ authFetch }: { authFetch: Handler }) {
  return <NotePanel {...useNote(authFetch, "session-1")} />;
}

const typeNote = (value: string) => {
  const input = screen.getByLabelText<HTMLTextAreaElement>("추리 노트 입력");
  // 실제 입력 이벤트를 발생시켜 React onChange를 태운다.
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
  act(() => {
    setter.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
};

const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

async function mount(authFetch: Handler) {
  render(<Harness authFetch={authFetch} />);
  await advance(0);
}

function putBodies(fn: ReturnType<typeof vi.fn<Handler>>) {
  return fn.mock.calls
    .filter(([, init]) => init?.method === "PUT")
    .map(([, init]) => JSON.parse(String(init!.body)).body as string);
}

describe("useNote + NotePanel", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("restores the saved note and has a labelled, limited input", async () => {
    await mount(async () => json({ body: "저장된 메모", updatedAt: null }));
    const input = screen.getByLabelText("추리 노트 입력");
    expect(input).toHaveValue("저장된 메모");
    expect(input).toHaveAttribute("maxLength", String(NOTE_MAX_LENGTH));
  });

  it("blocks editing when loading fails instead of showing an empty note", async () => {
    const authFetch = vi.fn<Handler>(async () => json({ code: "INTERNAL" }, 500));
    await mount(authFetch);
    expect(screen.queryByLabelText("추리 노트 입력")).not.toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("노트를 불러오지 못했습니다");
    expect(putBodies(authFetch)).toEqual([]);

    authFetch.mockImplementation(async () => json({ body: "복구된 메모", updatedAt: null }));
    await act(async () => screen.getByRole("button", { name: "다시 불러오기" }).click());
    await advance(0);
    expect(screen.getByLabelText("추리 노트 입력")).toHaveValue("복구된 메모");
  });

  it("debounces typing into one save", async () => {
    const authFetch = vi.fn<Handler>(async (_url, init) =>
      init?.method === "PUT" ? updated() : json({ body: "", updatedAt: null }),
    );
    await mount(authFetch);
    typeNote("가");
    await advance(NOTE_SAVE_DELAY_MS - 1);
    typeNote("가나");
    await advance(NOTE_SAVE_DELAY_MS - 1);
    expect(putBodies(authFetch)).toEqual([]);
    await advance(1);
    expect(putBodies(authFetch)).toEqual(["가나"]);
    expect(screen.getByRole("status")).toHaveTextContent("저장됨");
  });

  it("never overlaps saves; the newest text is saved last", async () => {
    const finishes: (() => void)[] = [];
    const authFetch = vi.fn<Handler>((_url, init) =>
      init?.method === "PUT"
        ? new Promise((resolve) => finishes.push(() => resolve(updated())))
        : Promise.resolve(json({ body: "", updatedAt: null })),
    );
    await mount(authFetch);
    typeNote("첫 내용");
    await advance(NOTE_SAVE_DELAY_MS);
    typeNote("새 내용");
    await advance(NOTE_SAVE_DELAY_MS);
    expect(putBodies(authFetch)).toEqual(["첫 내용"]);

    await act(async () => finishes[0]());
    // 왕복마다 이어 보내지 않고 저장 지연만큼 기다린다(레이트 리밋 안에 머문다).
    await advance(0);
    expect(putBodies(authFetch)).toEqual(["첫 내용"]);
    await advance(NOTE_SAVE_DELAY_MS);
    expect(putBodies(authFetch)).toEqual(["첫 내용", "새 내용"]);
    await act(async () => finishes[1]());
    await advance(0);
    expect(screen.getByRole("status")).toHaveTextContent("저장됨");
  });

  it("keeps the text on failure and saves again on retry", async () => {
    let fail = true;
    const authFetch = vi.fn<Handler>(async (_url, init) => {
      if (init?.method !== "PUT") return json({ body: "", updatedAt: null });
      return fail ? json({ code: "UNAVAILABLE" }, 503) : updated();
    });
    await mount(authFetch);
    typeNote("잃으면 안 되는 메모");
    await advance(NOTE_SAVE_DELAY_MS);
    expect(screen.getByRole("status")).toHaveTextContent("저장하지 못했습니다");
    expect(screen.getByLabelText("추리 노트 입력")).toHaveValue("잃으면 안 되는 메모");

    fail = false;
    await act(async () => screen.getByRole("button", { name: "다시 저장" }).click());
    await advance(0);
    expect(screen.getByRole("status")).toHaveTextContent("저장됨");
    expect(putBodies(authFetch)).toEqual(["잃으면 안 되는 메모", "잃으면 안 되는 메모"]);
  });

  it("sends unsaved text with keepalive when leaving the page", async () => {
    const authFetch = vi.fn<Handler>(async (_url, init) =>
      init?.method === "PUT" ? updated() : json({ body: "", updatedAt: null }),
    );
    await mount(authFetch);
    typeNote("떠나기 직전 메모");
    const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    window.dispatchEvent(new Event("pagehide"));
    visibility.mockRestore();
    await advance(0);
    const put = authFetch.mock.calls.find(([, init]) => init?.method === "PUT");
    expect(put?.[1]?.keepalive).toBe(true);
    expect(JSON.parse(String(put?.[1]?.body)).body).toBe("떠나기 직전 메모");
  });
});
