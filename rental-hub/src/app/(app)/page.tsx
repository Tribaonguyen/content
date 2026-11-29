import { Suspense } from "react";
import { requireUser } from "@/core/auth/session";
import { ROLE_LABELS } from "@/core/permissions";
import { redirect } from "next/navigation";
import { PERSONAS } from "@/core/personas";
import { dashboardWidgetsFor } from "@/modules/registry";
import { PageHeader, EmptyState } from "@/components/ui/Page";
import { Card, CardHeader, CardBody } from "@/components/ui/Card";
import { cn } from "@/components/ui/cn";
import { formatDate, todayISO } from "@/core/format";

export const metadata = { title: "Tổng quan" };

export default async function DashboardPage(props: PageProps<"/">) {
  const user = await requireUser();
  const sp = await props.searchParams;
  const home = PERSONAS[user.role].home;
  if (home !== "/" && !sp.denied) redirect(home);
  const widgets = dashboardWidgetsFor(user);
  return (
    <>
      <PageHeader
        title={`Xin chào, ${user.name}`}
        description={`${ROLE_LABELS[user.role]} · Hôm nay ${formatDate(todayISO())}`}
      />
      {sp.denied && (
        <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          Bạn không có quyền truy cập trang vừa mở.
        </div>
      )}
      {widgets.length === 0 ? (
        <Card><EmptyState title="Chưa có khối tổng quan nào" description="Các module sẽ hiển thị số liệu tại đây." /></Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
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
      )}
    </>
  );
}
