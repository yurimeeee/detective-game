import { z } from "zod";

/** 사건 ID: 소문자·숫자·하이픈(kebab-case), URL 파라미터 검증에도 사용한다. */
export const CaseIdSchema = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

/** Firestore 자동 ID 등 서버가 발급한 문서 ID. */
export const DocIdSchema = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[A-Za-z0-9_-]+$/);

/** 클라이언트가 생성하는 멱등성 키(UUID 권장). */
export const RequestIdSchema = z
  .string()
  .min(8)
  .max(64)
  .regex(/^[A-Za-z0-9_-]+$/);
