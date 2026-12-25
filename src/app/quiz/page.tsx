import type { Metadata } from "next";

import { QuizExperience } from "@/components/quiz/QuizExperience";

export const metadata: Metadata = {
  title: "2 分钟健康测评",
  description: "回答 7 个问题，生成你的每日摄入参考、预计达成日期与 12 周趋势。",
};

export default function QuizPage() {
  return (
    <QuizExperience />
  );
}
