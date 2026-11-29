import { Suspense } from "react";
import { redirect } from "next/navigation";
import { can, requireUser } from "@/core/auth/session";
import { PERSONAS } from "@/core/personas";
import { dashboardWidgetsFor } from "@/modules/registry";
import { Card, CardHeader, CardBody } from "@/components/ui/Card";
import { cn } from "@/components/ui/cn";
import { formatDate, todayISO } from "@/core/format";
import { getHomeOverview, getHomeSales } from "@/modules/home/queries";
import { HomeBizRow, HomeStats, HomeTodo } from "@/modules/home/components/HomeDashboard";
import { listProjects } from "@/modules/investment/queries";

export const metadata = { title: "Tổng quan" };

/** Gọi tên thân mật: bỏ phần ghi chú trong ngoặc; tên dài → 2 chữ cuối ("Nguyễn Văn An" → "Văn An"). */
const shortName = (name: string) => {
  const parts = name.replace(/\([^)]*\)/g, "").trim().split(/\s+/).filter(Boolean);
  return parts.length ? parts.slice(-2).join(" ") : name;
};

export default async function DashboardPage(props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  const sp = await props.searchParams;
  const persona = PERSONAS[user.role];
  if (persona.home !== "/" && !sp.denied) redirect(persona.home);

  const today = todayISO();
  const isLead = user.role === "admin" || user.role === "manager";
  const [overview, sales, projects] = await Promise.all([
    getHomeOverview(user, today),
    isLead ? getHomeSales(user, today) : Promise.resolve(null),
    isLead && can(user, "investment.view") ? listProjects(user) : Promise.resolve(null),
  ]);
  const invest = projects
    ? { count: projects.length, capital: projects.reduce((s, p) => s + (p.summary?.totalCapitalNeeded ?? 0), 0) }
    : null;
  const widgets = isLead ? dashboardWidgetsFor(user) : [];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">Chào {shortName(user.name)}</h1>
        <p className="text-sm text-slate-500">{persona.title} · {formatDate(today)}</p>
      </div>
      {sp.denied && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          Bạn không có quyền truy cập trang vừa mở.
        </div>
      )}

      <HomeStats user={user} o={overview} />
      <HomeBizRow sales={sales} invest={invest} />
      <HomeTodo user={user} o={overview} />

      {widgets.length > 0 && (
        <details className="group rounded-2xl border border-slate-200 bg-white shadow-sm">
          <summary className="cursor-pointer select-none list-none px-4 py-3 text-sm font-medium text-brand-700 [&::-webkit-details-marker]:hidden">
            <span className="group-open:hidden">Xem chi tiết ▾</span>
            <span className="hidden group-open:inline">Thu gọn ▴</span>
          </summary>
          <div className="grid grid-cols-1 gap-4 border-t border-slate-100 p-4 lg:grid-cols-2">
            {widgets.map((w) => (
              <div key={w.id} className={cn(w.width === "full" && "lg:col-span-2")}>
                <Card>
                  <CardHeader title={w.title} />
                  <CardBody>
                    <Suspense fallback={<p className="text-sm text-slate-400">Đang tải...</p>}>
                      <w.Component user={user} />
                    </Suspense>
                  </CardBody>
                </Card>
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}
