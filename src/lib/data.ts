import type { DataApi } from "./types";
import * as demo from "./demo";
import * as real from "./data-real";

// DEMO_MODE=1 serves clearly-labelled fixtures for local UI development only. It is refused in production (brief: never show fake trades on the live site).
const useDemo = process.env.DEMO_MODE === "1" && process.env.NODE_ENV !== "production";
export const data: DataApi = (useDemo ? demo : real) as DataApi;
