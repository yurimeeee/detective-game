import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { QuestionComposer } from "@/components/play/question-composer";
import { QUESTION_MAX_LENGTH } from "@/shared/game";

describe("QuestionComposer", () => {
  it("has an accessible label and a 200-char limit", () => {
    render(<QuestionComposer onSubmit={vi.fn()} />);
    const input = screen.getByLabelText("질문 입력");
    expect(input).toHaveAttribute("maxLength", String(QUESTION_MAX_LENGTH));
    expect(screen.getByText(`0/${QUESTION_MAX_LENGTH}`)).toBeInTheDocument();
  });

  it("disables submit for blank input", async () => {
    const onSubmit = vi.fn();
    render(<QuestionComposer onSubmit={onSubmit} />);
    await userEvent.type(screen.getByLabelText("질문 입력"), "   ");
    expect(screen.getByRole("button", { name: "질문하기" })).toBeDisabled();
    await userEvent.keyboard("{Enter}");
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("submits trimmed text on Enter and clears the field", async () => {
    const onSubmit = vi.fn();
    render(<QuestionComposer onSubmit={onSubmit} />);
    const input = screen.getByLabelText("질문 입력");
    await userEvent.type(input, "  범인은 남자인가요?  {Enter}");
    expect(onSubmit).toHaveBeenCalledWith("범인은 남자인가요?");
    expect(input).toHaveValue("");
  });

  it("keeps the text when the handler reports it was not sent", async () => {
    render(<QuestionComposer onSubmit={() => false} />);
    const input = screen.getByLabelText("질문 입력");
    await userEvent.type(input, "보내지 못한 질문{Enter}");
    expect(input).toHaveValue("보내지 못한 질문");
  });

  it("inserts a newline on Shift+Enter instead of submitting", async () => {
    const onSubmit = vi.fn();
    render(<QuestionComposer onSubmit={onSubmit} />);
    const input = screen.getByLabelText("질문 입력");
    await userEvent.type(input, "첫 줄{Shift>}{Enter}{/Shift}둘째 줄");
    expect(onSubmit).not.toHaveBeenCalled();
    expect(input).toHaveValue("첫 줄\n둘째 줄");
  });

  it("explains why it is disabled", () => {
    render(
      <QuestionComposer onSubmit={vi.fn()} disabled disabledReason="질문을 모두 사용했습니다." />,
    );
    const input = screen.getByLabelText("질문 입력");
    expect(input).toBeDisabled();
    expect(input).toHaveAccessibleDescription(expect.stringContaining("질문을 모두 사용했습니다."));
  });
});
