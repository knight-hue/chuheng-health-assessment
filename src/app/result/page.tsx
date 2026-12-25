import type { Metadata } from "next";

import { ResultExperience } from "@/components/result/ResultExperience";

export const metadata: Metadata = {
  title: "你的健康计划",
  description: "查看你的 BMI、每日摄入参考和完整的健康计划。",
};

export default function ResultPage() {
  return <ResultExperience />;
}
