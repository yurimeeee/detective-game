#!/usr/bin/env node
// Firebase Emulator는 Java 21 이상이 필요하다. 사용 가능한 JDK를 찾아 PATH 앞에 두고 명령을 실행한다.
// 탐색 순서: JAVA_HOME → PATH의 java → macOS java_home → Homebrew openjdk
import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";

const MIN_MAJOR = 21;

/** 명령의 stdout+stderr를 문자열로 반환. 실행 실패 시 빈 문자열. java -version은 stderr로 출력한다. */
function run(bin, args) {
  const r = spawnSync(bin, args, { encoding: "utf8" });
  return r.error ? "" : `${r.stdout ?? ""}${r.stderr ?? ""}`;
}

function javaMajor(bin) {
  const match = /version "(\d+)/.exec(run(bin, ["-version"]));
  return match ? Number(match[1]) : -1;
}

function candidateDirs() {
  const dirs = [];
  if (process.env.JAVA_HOME) dirs.push(path.join(process.env.JAVA_HOME, "bin"));
  dirs.push(null); // PATH에 있는 java
  if (process.platform === "darwin" && existsSync("/usr/libexec/java_home")) {
    const home = run("/usr/libexec/java_home", ["-v", `${MIN_MAJOR}+`]).trim();
    if (home && !home.includes("Unable")) dirs.push(path.join(home, "bin"));
  }
  for (const prefix of ["/opt/homebrew/opt", "/usr/local/opt"]) {
    for (const name of ["openjdk", "openjdk@25", "openjdk@21"]) {
      const dir = path.join(prefix, name, "bin");
      if (existsSync(path.join(dir, "java"))) dirs.push(dir);
    }
  }
  return dirs;
}

const [cmd, ...args] = process.argv.slice(2);
if (!cmd) {
  console.error("usage: node scripts/with-java.mjs <command> [...args]");
  process.exit(2);
}

const javaDir = candidateDirs().find(
  (dir) => javaMajor(dir ? path.join(dir, "java") : "java") >= MIN_MAJOR,
);
if (javaDir === undefined) {
  console.error(
    `[with-java] Java ${MIN_MAJOR}+ 를 찾지 못했습니다. JDK ${MIN_MAJOR} 이상을 설치하거나 JAVA_HOME을 지정하세요.`,
  );
  process.exit(1);
}

const env = { ...process.env };
if (javaDir) env.PATH = `${javaDir}${path.delimiter}${env.PATH ?? ""}`;
const child = spawn(cmd, args, { stdio: "inherit", env });
child.on("exit", (code, signal) => process.exit(signal ? 1 : (code ?? 1)));
