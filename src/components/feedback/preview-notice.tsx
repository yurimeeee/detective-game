/** STEP 02 골격 화면 표시. 실제 데이터 연결 단계에서 제거한다. */
export function PreviewNotice({ children }: { children?: React.ReactNode }) {
  return (
    <p className="rounded-md border border-primary/40 bg-primary/10 px-3 py-2 text-xs text-foreground">
      <strong className="font-semibold text-primary">UI 미리보기</strong>{" "}
      {children ?? "실제 데이터는 이후 단계에서 연결됩니다."}
    </p>
  );
}
