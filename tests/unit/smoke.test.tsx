import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import Home from "@/app/page";

describe("Home", () => {
  it("renders a main heading and a CTA to the case list", () => {
    render(<Home />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("추리 게임");
    expect(screen.getByRole("link", { name: "사건 둘러보기" })).toHaveAttribute("href", "/cases");
  });
});
