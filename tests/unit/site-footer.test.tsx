import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { SiteFooter } from "@/components/layout/site-footer";

const pathname = vi.hoisted(() => ({ value: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => pathname.value }));

describe("SiteFooter", () => {
  it.each(["/", "/cases", "/cases/abc", "/history", "/result/abc"])(
    "shows the reCAPTCHA notice on %s",
    (path) => {
      pathname.value = path;
      render(<SiteFooter />);
      expect(screen.getByText("This site is protected by reCAPTCHA.")).toBeInTheDocument();
    },
  );

  it("is absent from the full-height play screen", () => {
    pathname.value = "/play/abc";
    const { container } = render(<SiteFooter />);
    expect(container).toBeEmptyDOMElement();
  });
});
