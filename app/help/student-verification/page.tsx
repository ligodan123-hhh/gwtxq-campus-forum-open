import type { Metadata } from "next";

import { StudentVerificationHelp } from "@/components/student-verification-help";

export const metadata: Metadata = {
  title: "学生认证教程",
  description: "安全获取学信网在线验证码并完成校园同学圈在校生认证。",
};

export default function PublicStudentVerificationHelpPage() {
  return <StudentVerificationHelp />;
}
