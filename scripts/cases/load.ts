import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

export const CONTENT_DIR = path.resolve("content");
export const CASES_DIR = path.join(CONTENT_DIR, "cases");
export const REGRESSION_DIR = path.join(CONTENT_DIR, "regression");

export type LoadedBundle = {
  path: string;
  expectedId: string;
  file: unknown;
  regression?: unknown;
};

function readJson(file: string): unknown {
  return JSON.parse(readFileSync(file, "utf8"));
}

/** content/cases/*.json(또는 지정 경로)과 같은 ID의 content/regression/{id}.json을 읽는다. */
export function loadBundles(paths: string[] = []): LoadedBundle[] {
  const files =
    paths.length > 0
      ? paths.map((p) => path.resolve(p))
      : readdirSync(CASES_DIR)
          .filter((f) => f.endsWith(".json"))
          .sort()
          .map((f) => path.join(CASES_DIR, f));

  return files.map((file) => {
    const expectedId = path.basename(file, ".json");
    const regressionPath = path.join(REGRESSION_DIR, `${expectedId}.json`);
    return {
      path: path.relative(process.cwd(), file),
      expectedId,
      file: readJson(file),
      regression: existsSync(regressionPath) ? readJson(regressionPath) : undefined,
    };
  });
}
