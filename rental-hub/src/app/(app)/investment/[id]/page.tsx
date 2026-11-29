import Link from "next/link";
import { notFound } from "next/navigation";
import { Pencil, Printer } from "lucide-react";
import { can, requirePermission } from "@/core/auth/session";
import { formatDateTime } from "@/core/format";
import { INVESTMENT_MODEL, INVESTMENT_STATUS } from "@/core/labels";
import { LabelBadge } from "@/components/ui/Badge";
import { ButtonLink, buttonClass } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { PageHeader, TabLinks } from "@/components/ui/Page";
import { computeInvestment, parseInputs } from "@/modules/investment/model";
import { buildConclusions } from "@/modules/investment/logic";
import { getBuildingActuals, getProject, listExpenses } from "@/modules/investment/queries";
import {
  BusinessModel, CapexDetails, CapitalStructure, ConclusionBlock, KeyMetrics, MonthlyTable, ProfitSharingBlock, SensitivityTable, YearlyTable,
} from "@/modules/investment/components/report";
import { CashflowChart } from "@/modules/investment/components/CashflowChart";
import { DuplicateButton, StatusForm } from "@/modules/investment/components/ProjectActions";
import { ExpensesPanel, PlanActualPanel } from "@/modules/investment/components/panels";

export const metadata = { title: "Dự án đầu tư" };

type SP = Record<string, string | string[] | undefined>;
const TABS = ["overview", "cashflow", "sharing", "expenses", "actual"] as const;
type Tab = (typeof TABS)[number];

function Block({ n, title, description, children }: { n: number; title: string; description?: string; children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader title={<><span className="mr-1.5 text-brand-600">{n}.</span>{title}</>} description={description} />
      <CardBody>{children}</CardBody>
    </Card>
  );
}

export default async function InvestmentDetailPage(props: { params: Promise<{ id: string }>; searchParams: Promise<SP> }) {
  const user = await requirePermission("investment.view");
  const { id } = await props.params;
  const sp = await props.searchParams;
  const row = await getProject(user, id);
  if (!row) notFound();
  const p = row.project;
  const inputs = parseInputs(p.inputs);
  const canManage = can(user, "investment.manage");
  const rawTab = Array.isArray(sp.tab) ? sp.tab[0] : sp.tab;
  let tab: Tab = (TABS as readonly string[]).includes(rawTab ?? "") ? (rawTab as Tab) : "overview";
  if (tab === "actual" && !p.buildingId) tab = "overview";

  const header = (
    <PageHeader
      title={p.name}
      back={{ href: "/investment", label: "Kế hoạch đầu tư" }}
      description={
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-mono text-xs">{p.code}</span>
          <LabelBadge map={INVESTMENT_STATUS} value={p.status} />
          <span>{INVESTMENT_MODEL[p.model] ?? p.model}</span>
          {row.investorName && <span>· {row.investorName}</span>}
          {row.buildingName && <span>· Tòa <Link className="text-brand-700 hover:underline" href={`/buildings/${p.buildingId}`}>{row.buildingName}</Link></span>}
        </span>
      }
      primaryAction={canManage
        ? <ButtonLink href={`/investment/${p.id}/edit`}><Pencil className="size-4" /> Sửa</ButtonLink>
        : <Link href={`/print/investment/${p.id}`} target="_blank" className={buttonClass("primary")}><Printer className="size-4" /> In hồ sơ</Link>}
      moreActions={[
        ...(canManage ? [{ href: `/print/investment/${p.id}`, label: "In hồ sơ / PDF", newTab: true }] : []),
        { href: `/investment/cashflow?projectId=${p.id}`, label: "Dòng tiền kế hoạch vs thực tế", icon: "chart" as const },
      ]}
      moreChildren={canManage ? <DuplicateButton id={p.id} /> : undefined}
    />
  );

  if (!inputs) {
    return (
      <>
        {header}
        <Card><CardBody className="text-sm text-amber-800">Thông số dự án không đọc được (phiên bản cũ hoặc thiếu dữ liệu). {canManage && <Link className="font-medium underline" href={`/investment/${p.id}/edit`}>Mở Sửa để nhập lại.</Link>}</CardBody></Card>
      </>
    );
  }

  const r = computeInvestment(inputs);
  const conclusion = buildConclusions(inputs, r);
  const expenses = tab === "expenses" ? ((await listExpenses(user, p.id)) ?? []) : [];
  const actuals = tab === "actual" ? await getBuildingActuals(user, p.buildingId) : null;
  const href = (t: Tab) => (t === "overview" ? `/investment/${p.id}` : `/investment/${p.id}?tab=${t}`);
  const tabs: { href: string; label: string; active: boolean }[] = [
    { href: href("overview"), label: "Tổng quan", active: tab === "overview" },
    { href: href("cashflow"), label: "Dòng tiền theo tháng", active: tab === "cashflow" },
    { href: href("sharing"), label: "Chia lợi nhuận NĐT", active: tab === "sharing" },
    { href: href("expenses"), label: "Giải ngân thực tế", active: tab === "expenses" },
    ...(p.buildingId ? [{ href: href("actual"), label: "Kế hoạch vs thực tế", active: tab === "actual" }] : []),
  ];

  return (
    <>
      {header}
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-0.5 text-xs text-slate-500">
          {p.address && <p>Địa chỉ: {p.address}</p>}
          {p.scaleNote && <p>Quy mô: {p.scaleNote}</p>}
          <p>Cập nhật {formatDateTime(p.updatedAt)}</p>
        </div>
        {canManage && <StatusForm id={p.id} status={p.status} />}
      </div>
      <TabLinks items={tabs} />

      {tab === "overview" && (
        <div className="space-y-4">
          <Block n={1} title="Chỉ số chính"><KeyMetrics inputs={inputs} r={r} /></Block>
          <Block n={2} title="Kết luận nhanh"><ConclusionBlock c={conclusion} /></Block>
          <Block n={3} title="Mô hình kinh doanh"><BusinessModel inputs={inputs} r={r} /></Block>
          <Block n={4} title="Cơ cấu vốn">
            <CapitalStructure r={r} />
            <div className="mt-4"><CapexDetails inputs={inputs} /></div>
          </Block>
          <Block n={5} title="Kết quả theo năm" description="Lũy kế dòng tiền theo tháng, đánh dấu tháng hoàn vốn.">
            <div className="space-y-4">
              <CashflowChart cumulative={r.months.map((m) => m.cumulative)} paybackMonth={r.paybackMonth} />
              <YearlyTable r={r} />
            </div>
          </Block>
          <Block n={6} title="Độ nhạy" description="Số tháng hoàn vốn theo lấp đầy × giá phòng."><SensitivityTable inputs={inputs} r={r} /></Block>
          {p.note && <Card><CardBody className="whitespace-pre-line text-sm text-slate-700"><b>Ghi chú:</b> {p.note}</CardBody></Card>}
        </div>
      )}

      {tab === "cashflow" && (
        <div className="space-y-4">
          <Card><CardBody><CashflowChart cumulative={r.months.map((m) => m.cumulative)} paybackMonth={r.paybackMonth} /></CardBody></Card>
          <MonthlyTable r={r} />
          <p className="text-xs text-slate-500">Tháng 0 = ngày ký HĐ thuê nhà (dòng đầu tư). Lấp đầy đã nhân tỷ lệ thời gian hoạt động trong tháng cải tạo. Đơn vị: VND.</p>
        </div>
      )}

      {tab === "sharing" && (
        <Card><CardHeader title="Chia lợi nhuận nhà đầu tư" /><CardBody><ProfitSharingBlock inputs={inputs} r={r} /></CardBody></Card>
      )}

      {tab === "expenses" && <ExpensesPanel user={user} projectId={p.id} r={r} expenses={expenses} />}

      {tab === "actual" && p.buildingId && (
        <PlanActualPanel user={user} buildingId={p.buildingId} buildingName={row.buildingName} inputs={inputs} r={r} projectId={p.id} actuals={actuals} />
      )}
    </>
  );
}
