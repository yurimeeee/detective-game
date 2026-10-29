import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { MainNav } from "@/components/layout/main-nav";

const pathname = vi.hoisted(() => ({ value: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => pathname.value }));

describe("MainNav", () => {
  it("is a labelled navigation landmark", () => {
    render(<MainNav />);
    expect(screen.getByRole("navigation", { name: "주요 메뉴" })).toBeInTheDocument();
  });

  it.each([
    ["/", "홈"],
    ["/cases", "사건 목록"],
    ["/cases/abc", "사건 목록"],
  ])("marks the current page for %s", (path, label) => {
    pathname.value = path;
    render(<MainNav />);
    expect(screen.getByRole("link", { name: label })).toHaveAttribute("aria-current", "page");
    const others = screen.getAllByRole("link").filter((l) => l.textContent !== label);
    others.forEach((l) => expect(l).not.toHaveAttribute("aria-current"));
  });
});
