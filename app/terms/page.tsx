import type { Metadata } from "next";
import { LegalDocument } from "@/components/legal-document";
import { LEGAL_FRAMEWORK_VERSION } from "@/lib/legal";

export const metadata: Metadata = { title: "用户协议 - 校园同学圈" };
export default function TermsPage() {
  return <LegalDocument eyebrow="校园同学圈 · 非学校官方平台" title="用户协议" summary="本协议说明账号使用、内容发布、校园协作、平台治理和服务边界。正式公开测试前将结合真实运营信息完成审阅与版本发布。" version={LEGAL_FRAMEWORK_VERSION} sections={[
    { title: "账号与使用资格", paragraphs: ["用户应使用本人可长期控制的有效邮箱注册，并对账号内操作负责。学生、校友、教职或校园主体认证属于额外事实核验，不是基础账号注册条件。", "不得出售、出租账号，不得冒用他人身份、绕过处罚或以自动化方式批量注册和干扰服务。"] },
    { title: "内容与校园协作", paragraphs: ["用户应确保发布内容不侵犯他人权益，不公开他人的敏感个人信息，并按要求标注转载、AI 辅助或 AI 生成内容。", "二手、即时互助、技能、搭子和失物功能仅提供信息与联系能力；平台不提供支付、担保、物流、赔付或实时定位。"] },
    { title: "治理、限制与申诉", paragraphs: ["平台可依据社区规范处理举报、隐藏违规内容、限制功能或停用账号，并向受影响用户提供理由和可用的申诉入口。平台工作人员的高风险访问受权限、重新认证和审计约束。"] },
    { title: "服务变更与安全", paragraphs: ["发生攻击、严重故障或安全事件时，平台可临时进入只读或维护状态。重大协议变更将生成新版本，并在需要时要求登录用户确认。"] },
  ]} />;
}
