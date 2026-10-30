export type SeedTarget = { kind: "emulator" | "real"; projectId: string } | { error: string };

/**
 * 시드 대상 결정. 기본은 에뮬레이터이고, 실제 프로젝트는 --confirm-project 값이 FIREBASE_PROJECT_ID와
 * 같을 때만 허용한다(사용자 승인 후 실행, ADR-024). 프로젝트를 잘못 지정한 셸에서 실행되는 사고를 막는다.
 */
export function resolveSeedTarget(
  env: Record<string, string | undefined>,
  args: string[],
): SeedTarget {
  const confirm = args.find((a) => a.startsWith("--confirm-project="))?.split("=")[1];
  const projectId = env.FIREBASE_PROJECT_ID;

  if (env.FIRESTORE_EMULATOR_HOST) {
    if (confirm) return { error: "--confirm-project는 에뮬레이터 설정과 함께 쓸 수 없습니다." };
    if (projectId && !projectId.startsWith("demo-")) {
      return { error: "에뮬레이터 시드는 demo- 프로젝트 ID만 허용합니다." };
    }
    return { kind: "emulator", projectId: projectId ?? "demo-migung" };
  }
  if (!confirm) {
    return {
      error:
        "FIRESTORE_EMULATOR_HOST가 없습니다. 실제 프로젝트에 시드하려면 --confirm-project=<프로젝트 ID>가 필요합니다.",
    };
  }
  if (!projectId) return { error: "FIREBASE_PROJECT_ID가 없습니다." };
  if (projectId.startsWith("demo-")) return { error: "demo- 프로젝트는 실제 대상이 아닙니다." };
  if (confirm !== projectId) {
    return { error: "--confirm-project와 FIREBASE_PROJECT_ID가 다릅니다." };
  }
  return { kind: "real", projectId };
}
