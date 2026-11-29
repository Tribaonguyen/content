import type { ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requirePermission } from "@/core/auth/session";
import { formatDate, todayISO } from "@/core/format";
import { INVESTMENT_MODEL, INVESTMENT_STATUS } from "@/core/labels";
import { buttonClass } from "@/components/ui/Button";
import { computeInvestment, parseInputs } from "@/modules/investment/model";
import { buildConclusions } from "@/modules/investment/logic";
import { getProject } from "@/modules/investment/queries";
import {
  BusinessModel, CapitalStructure, ConclusionBlock, KeyMetrics, ProfitSharingBlock, SensitivityTable, YearlyTable,
} from "@/modules/investment/components/report";
import { CashflowChart } from "@/modules/investment/components/CashflowChart";
import { PrintButton } from "@/modules/investment/components/ProjectActions";

export const metadata = { title: "Hồ sơ đầu tư" };

function Sec({ n, title, children, breakBefore }: { n: number; title: string; children: ReactNode; breakBefore?: boolean }) {
  return (
    <section className={breakBefore ? "mt-6 print:break-before-page print:mt-0" : "mt-6 print:mt-4"}>
      <h2 className="mb-2 border-b-2 border-brand-600 pb-1 text-[1.15em] font-bold uppercase tracking-wide text-slate-900 print:break-after-avoid">
        <span className="mr-2 text-brand-600">{n}.</span>{title}
      </h2>
      {children}
    </section>
  );
}

/** Hồ sơ đầu tư khổ A4 — sạch để in / lưu PDF gửi nhà đầu tư. Tự kiểm tra đăng nhập + quyền + phạm vi. */
export default async function PrintInvestmentPage(props: { params: Promise<{ id: string }> }) {
  const user = await requirePermission("investment.view");
  const { id } = await props.params;
  const row = await getProject(user, id);
  if (!row) notFound();
  const p = row.project;
  const inputs = parseInputs(p.inputs);
  if (!inputs) notFound();
  const r = computeInvestment(inputs);
  const c = buildConclusions(inputs, r);
  let n = 0;

  return (
    <div className="min-h-dvh bg-slate-200 py-4 print:bg-white print:py-0">
      <style>{`
        @page { size: A4 portrait; margin: 12mm; }
        @media print {
          html, body { background: #fff !important; }
          .inv-print table { min-width: 0 !important; }
          .inv-print .overflow-x-auto, .inv-print .overflow-auto { overflow: visible !important; }
          .inv-print tr, .inv-print li { break-inside: avoid; }
        }
      `}</style>

      <div className="no-print mx-auto mb-4 flex max-w-[210mm] flex-wrap items-center justify-between gap-2 px-4">
        <Link href={`/investment/${p.id}`} className={buttonClass("ghost", "sm")}><ArrowLeft className="size-4" /> Quay lại dự án</Link>
        <PrintButton />
      </div>

      <article className="inv-print mx-auto max-w-[210mm] bg-white p-[12mm] text-[12.5px] text-slate-900 shadow-lg print:max-w-none print:p-0 print:text-[10.5px] print:shadow-none">
        <header className="border-b-2 border-slate-900 pb-3">
          <p className="text-[0.85em] font-semibold uppercase tracking-[0.2em] text-brand-700">Hồ sơ đầu tư</p>
          <h1 className="mt-1 text-[1.7em] font-black leading-tight">{p.name}</h1>
          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-slate-600">
            <span>Mã: <b className="font-mono">{p.code}</b></span>
            <span>Mô hình: {INVESTMENT_MODEL[p.model] ?? p.model}</span>
            <span>Trạng thái: {INVESTMENT_STATUS[p.status]?.label ?? p.status}</span>
            {p.address && <span>Địa chỉ: {p.address}</span>}
            {p.scaleNote && <span>Quy mô: {p.scaleNote}</span>}
            <span>Lập ngày {formatDate(todayISO())}</span>
          </div>
        </header>

        <Sec n={++n} title="Chỉ số chính"><KeyMetrics inputs={inputs} r={r} /></Sec>
        <Sec n={++n} title="Kết luận"><ConclusionBlock c={c} /></Sec>
        <Sec n={++n} title="Mô hình kinh doanh"><BusinessModel inputs={inputs} r={r} /></Sec>
        <Sec n={++n} title="Cơ cấu vốn" breakBefore><CapitalStructure r={r} /></Sec>
        <Sec n={++n} title="Kết quả theo năm">
          <YearlyTable r={r} />
          <div className="mt-3 break-inside-avoid"><CashflowChart cumulative={r.months.map((m) => m.cumulative)} paybackMonth={r.paybackMonth} /></div>
        </Sec>
        <Sec n={++n} title="Độ nhạy — số tháng hoàn vốn" breakBefore><SensitivityTable inputs={inputs} r={r} /></Sec>
        {r.profitSharing && <Sec n={++n} title="Chia lợi nhuận nhà đầu tư"><ProfitSharingBlock inputs={inputs} r={r} /></Sec>}

        <footer className="mt-8 border-t border-slate-300 pt-2 text-[0.85em] text-slate-500">
          Số liệu là dự báo theo thông số đầu vào của mô hình, không phải cam kết lợi nhuận. Tiền tính bằng VND; NPV chiết khấu theo lãi suất tháng tương đương (1+r)^(1/12)−1.
        </footer>
      </article>
    </div>
  );
}
