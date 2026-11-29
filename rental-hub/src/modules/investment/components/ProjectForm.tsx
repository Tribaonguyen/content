"use client";
/**
 * FORM LẬP / SỬA DỰ ÁN ĐẦU TƯ — tính lại toàn bộ mô hình ngay phía client mỗi khi gõ (model.ts),
 * thanh KPI dính ở đầu trang. Lưu: gửi thông tin dự án + `inputs` (JSON) tới saveProjectAction (server validate lại).
 */
import { startTransition, useActionState, useDeferredValue, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { Loader2, Save, Sparkles, Trash2, TrendingUp, Wand2 } from "lucide-react";
import { formatVND } from "@/core/format";
import { INVESTMENT_MODEL, INVESTMENT_STATUS, ROOM_TYPES } from "@/core/labels";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Checkbox, Field, Select, Textarea } from "@/components/ui/Form";
import { FormMessage } from "@/components/ui/FormMessage";
import { cn } from "@/components/ui/cn";
import {
  CAPEX_LABEL, InvestmentInputsSchema, capexCategoryAmount, computeInvestment, normalizeCapex, sampleMasterLeaseInputs,
  type InvestmentInputs, type InvestmentResult,
} from "../model";
import { buildConclusions, fmtMoneyShort, fmtPct, paybackTone } from "../logic";
import { saveProjectAction, suggestRentAction, type RentSuggestion } from "../actions";
import { AddButton, IconButton, MoneyInput, NamedAmountList, NamedPctList, NumInput, PctInput, TextInput } from "./inputs";
import { CashflowChart } from "./CashflowChart";
import { ConclusionBlock, ProfitSharingBlock, SensitivityTable, YearlyTable } from "./report";

export type ProjectMeta = {
  name: string; model: string; status: string; investorId: string; buildingId: string;
  address: string; districtOld: string; marketZone: string; scaleNote: string; note: string;
};
type BuildingOption = { id: string; name: string; code: string; investorId: string; districtOld: string | null; marketZone: string | null; address: string };

const SECTIONS = [
  ["info", "Thông tin"], ["lease", "Thuê nhà"], ["capex", "Vốn đầu tư"], ["revenue", "Doanh thu"],
  ["opex", "Vận hành"], ["sharing", "Chia lợi nhuận"], ["finance", "Tài chính"], ["preview", "Kết quả"],
] as const;
const SECTION_OF: Record<string, string> = {
  lease: "Thuê nhà", capex: "Vốn đầu tư", revenue: "Doanh thu", opex: "Vận hành", profitSharing: "Chia lợi nhuận",
  contractMonths: "Thuê nhà", discountRate: "Tài chính", salvageValue: "Tài chính", startDate: "Thuê nhà",
};

function Section({ id, n, title, description, children, actions }: { id: string; n: number; title: string; description?: ReactNode; children: ReactNode; actions?: ReactNode }) {
  return (
    <Card id={id} className="scroll-mt-40 lg:scroll-mt-28">
      <CardHeader title={<><span className="mr-1.5 text-brand-600">{n}.</span>{title}</>} description={description} actions={actions} />
      <CardBody className="space-y-4">{children}</CardBody>
    </Card>
  );
}

function Kpi({ label, value, tone }: { label: string; value: ReactNode; tone?: "good" | "warn" | "bad" }) {
  return (
    <div className="min-w-0">
      <p className="truncate text-[10px] font-medium uppercase tracking-wide text-slate-500 sm:text-[11px]">{label}</p>
      <p className={cn("truncate text-sm font-bold tabular-nums sm:text-base", tone === "good" ? "text-emerald-700" : tone === "warn" ? "text-amber-700" : tone === "bad" ? "text-red-600" : "text-slate-900")}>{value}</p>
    </div>
  );
}

function SuggestBox({ s, onUse }: { s: RentSuggestion | "loading"; onUse: (v: number) => void }) {
  if (s === "loading") return <p className="flex items-center gap-1 text-xs text-slate-500"><Loader2 className="size-3 animate-spin" /> Đang lấy giá thị trường...</p>;
  if (!s.ok) return <p className="text-xs text-amber-700">{s.error}</p>;
  const line = (label: string, x: { count: number; p25: number | null; median: number | null; p75: number | null; hidden?: boolean }) => (
    <p>
      <span className="text-slate-500">{label} ({x.count} mẫu): </span>
      {x.hidden ? <i className="text-slate-400">ẩn (dưới 3 mẫu)</i> : x.count === 0 || x.median === null ? <i className="text-slate-400">chưa đủ dữ liệu</i> : (
        <>
          <b className="tabular-nums">{fmtMoneyShort(x.p25)}</b> · trung vị <b className="tabular-nums">{fmtMoneyShort(x.median)}</b> · <b className="tabular-nums">{fmtMoneyShort(x.p75)}</b>
          <button type="button" onClick={() => onUse(x.median as number)} className="ml-2 font-medium text-brand-700 hover:underline">Dùng trung vị</button>
        </>
      )}
    </p>
  );
  return (
    <div className="space-y-0.5 rounded-lg bg-brand-50/60 px-3 py-2 text-xs text-slate-700">
      <p className="font-medium text-slate-800">Thị trường {s.area} — P25 · trung vị · P75</p>
      {line("Giá chốt HĐ", s.closed)}
      {line("Giá rao", s.asking)}
    </div>
  );
}

export function ProjectForm({
  id, initialMeta, initialInputs, investors, buildings, canSuggest,
}: {
  id?: string;
  initialMeta: ProjectMeta;
  initialInputs: InvestmentInputs;
  investors: { id: string; name: string }[];
  buildings: BuildingOption[];
  canSuggest: boolean;
}) {
  const [meta, setMeta] = useState<ProjectMeta>(initialMeta);
  const [inputs, setInputs] = useState<InvestmentInputs>(() => ({ ...initialInputs, capex: { ...initialInputs.capex, categories: normalizeCapex(initialInputs.capex.categories) } }));
  const [suggest, setSuggest] = useState<Record<number, RentSuggestion | "loading">>({});
  // Hạng mục mở sẵn lúc vào form (chỉ giá trị ban đầu — không để React đóng/mở lại khi đang gõ)
  const [initiallyOpen] = useState(() => new Set(initialInputs.capex.categories.filter((c) => c.items.length > 0 && c.quickEstimate == null).map((c) => c.key)));
  const [state, formAction, pending] = useActionState(saveProjectAction, null);

  const up = (fn: (d: InvestmentInputs) => void) =>
    setInputs((prev) => {
      const d = structuredClone(prev);
      fn(d);
      return d;
    });
  const setM = (k: keyof ProjectMeta, v: string) => setMeta((m) => ({ ...m, [k]: v }));

  const deferred = useDeferredValue(inputs);
  const r: InvestmentResult | null = useMemo(() => {
    try {
      return computeInvestment(deferred);
    } catch {
      return null;
    }
  }, [deferred]);
  const nameShort = meta.name.trim().length < 3;
  const issues = useMemo(() => {
    const p = InvestmentInputsSchema.safeParse(deferred);
    const list = p.success ? [] : p.error.issues.slice(0, 8).map((i) => `${SECTION_OF[String(i.path[0])] ?? "Thông số"}: ${i.message}`);
    return nameShort ? ["Thông tin: nhập tên dự án (tối thiểu 3 ký tự)", ...list] : list;
  }, [deferred, nameShort]);
  const conclusion = useMemo(() => (r ? buildConclusions(deferred, r) : null), [deferred, r]);

  const visibleBuildings = meta.investorId ? buildings.filter((b) => b.investorId === meta.investorId) : buildings;
  const N = inputs.contractMonths;
  const L = inputs.lease;
  const R = inputs.revenue;

  function pickBuilding(bid: string) {
    const b = buildings.find((x) => x.id === bid);
    setMeta((m) => ({
      ...m,
      buildingId: bid,
      investorId: b ? b.investorId : m.investorId,
      address: m.address || b?.address || "",
      districtOld: m.districtOld || b?.districtOld || "",
      marketZone: m.marketZone || b?.marketZone || "",
    }));
  }

  function loadSample() {
    if (!window.confirm("Nạp bộ thông số mẫu (dự án 51 phòng, thuê nhà 6 tầng)? Thông số đang nhập sẽ bị thay thế.")) return;
    setInputs(sampleMasterLeaseInputs());
    setMeta((m) => ({ ...m, name: m.name || "Dự án mẫu 51 phòng — thuê nhà 6 tầng", scaleNote: m.scaleNote || "Nhà 6 tầng, 51 studio + mặt bằng tầng trệt" }));
  }

  async function askMarket(i: number) {
    const t = inputs.revenue.roomTypes[i];
    setSuggest((s) => ({ ...s, [i]: "loading" }));
    const res = await suggestRentAction({ district: meta.districtOld, zone: meta.marketZone, roomType: t.type || "studio" });
    setSuggest((s) => ({ ...s, [i]: res }));
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    const fd = new FormData();
    if (id) fd.set("id", id);
    for (const [k, v] of Object.entries(meta)) fd.set(k, v);
    fd.set("inputs", JSON.stringify(inputs));
    startTransition(() => formAction(fd));
  }

  const serverErrors = state && !state.ok && state.fieldErrors ? Object.entries(state.fieldErrors) : [];
  const nameError = state && !state.ok ? state.fieldErrors?.name : undefined;
  const pbTone = r ? paybackTone(r.paybackMonth, N) : undefined;
  const roomsTotal = R.roomTypes.reduce((s, t) => s + t.count, 0);

  return (
    <form id="investment-form" onSubmit={submit} className="space-y-4" noValidate>
      {/* Thanh KPI dính */}
      <div className="sticky top-14 z-20 -mx-4 border-b border-slate-200 bg-white/95 px-4 py-2 shadow-sm backdrop-blur sm:-mx-6 sm:px-6 lg:top-0 lg:-mx-8 lg:px-8">
        <div className="mx-auto flex max-w-7xl items-center gap-3">
          <div className="grid min-w-0 flex-1 grid-cols-3 gap-x-3 gap-y-1 sm:grid-cols-5">
            <Kpi label="Vốn cần" value={r ? fmtMoneyShort(r.totalCapitalNeeded) : "—"} />
            <Kpi label="Hoàn vốn" value={r ? (r.paybackMonth !== null ? `Tháng ${r.paybackMonth}` : "Không") : "—"} tone={pbTone === "green" ? "good" : pbTone === "amber" ? "warn" : pbTone ? "bad" : undefined} />
            <Kpi label="LN / tháng" value={r ? fmtMoneyShort(r.stableMonthlyProfitYear1) : "—"} tone={r && r.stableMonthlyProfitYear1 > 0 ? "good" : "bad"} />
            <Kpi label="IRR / năm" value={r ? fmtPct(r.irrAnnual) : "—"} />
            <Kpi label="LĐ hòa vốn" value={r ? fmtPct(r.breakEvenOccupancy) : "—"}
              tone={r && r.breakEvenOccupancy !== null && R.stableOccupancy - r.breakEvenOccupancy >= 0.15 ? "good" : "warn"} />
          </div>
          <Button type="submit" disabled={pending} className="shrink-0">
            {pending ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
            <span className="hidden sm:inline">{pending ? "Đang lưu..." : "Lưu dự án"}</span>
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <nav className="flex gap-1 overflow-x-auto pb-1 text-sm">
          {SECTIONS.map(([k, label]) => (
            <a key={k} href={`#${k}`} className="whitespace-nowrap rounded-full border border-slate-200 bg-white px-3 py-1 text-slate-600 hover:border-brand-300 hover:text-brand-700">{label}</a>
          ))}
        </nav>
        <Button type="button" variant="secondary" size="sm" onClick={loadSample}><Wand2 className="size-4" /> Tạo từ mẫu</Button>
      </div>

      <FormMessage state={state} />
      {serverErrors.length > 0 && (
        <ul className="list-inside list-disc rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
          {serverErrors.slice(0, 8).map(([k, v]) => <li key={k}><code className="text-[11px]">{k.replace(/^inputs\./, "")}</code>: {v}</li>)}
        </ul>
      )}

      {/* 1. Thông tin dự án */}
      <Section id="info" n={1} title="Thông tin dự án">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Tên dự án" htmlFor="name" required error={nameError} className="sm:col-span-2">
            <TextInput id="name" value={meta.name} maxLength={200} onChange={(v) => setM("name", v)} placeholder="vd: Thuê nhà 6 tầng Đường số 20 — 51 phòng" />
          </Field>
          <Field label="Mô hình" htmlFor="model">
            <Select id="model" value={meta.model} onChange={(e) => setM("model", e.target.value)}>
              {Object.entries(INVESTMENT_MODEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </Select>
          </Field>
          <Field label="Trạng thái" htmlFor="status">
            <Select id="status" value={meta.status} onChange={(e) => setM("status", e.target.value)}>
              {Object.entries(INVESTMENT_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </Select>
          </Field>
          <Field label="Chủ đầu tư liên quan" htmlFor="investorId" hint="CĐT được chọn sẽ xem được dự án này.">
            <Select id="investorId" value={meta.investorId} onChange={(e) => setMeta((m) => ({ ...m, investorId: e.target.value, buildingId: buildings.find((b) => b.id === m.buildingId)?.investorId === e.target.value ? m.buildingId : "" }))}>
              <option value="">— Chưa gắn CĐT —</option>
              {investors.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
            </Select>
          </Field>
          <Field label="Tòa đang vận hành (nếu có)" htmlFor="buildingId" hint="Gắn tòa để so sánh kế hoạch với thực tế.">
            <Select id="buildingId" value={meta.buildingId} onChange={(e) => pickBuilding(e.target.value)}>
              <option value="">— Chưa có tòa —</option>
              {visibleBuildings.map((b) => <option key={b.id} value={b.id}>{b.code} · {b.name}</option>)}
            </Select>
          </Field>
          <Field label="Địa chỉ" htmlFor="address" className="sm:col-span-2">
            <TextInput id="address" value={meta.address} maxLength={300} onChange={(v) => setM("address", v)} placeholder="Số nhà, đường, phường/xã" />
          </Field>
          <Field label="Quận (cũ)" htmlFor="districtOld" hint="Dùng để gợi ý giá thuê thị trường.">
            <TextInput id="districtOld" value={meta.districtOld} onChange={(v) => setM("districtOld", v)} placeholder="vd: Gò Vấp" />
          </Field>
          <Field label="Khu vực thị trường" htmlFor="marketZone">
            <TextInput id="marketZone" value={meta.marketZone} maxLength={150} onChange={(v) => setM("marketZone", v)} placeholder="vd: Thủ Đức – Làng Đại học" />
          </Field>
          <Field label="Quy mô" htmlFor="scaleNote" className="sm:col-span-2">
            <TextInput id="scaleNote" value={meta.scaleNote} maxLength={500} onChange={(v) => setM("scaleNote", v)} placeholder="Số tầng, diện tích sàn, hiện trạng..." />
          </Field>
          <Field label="Ghi chú" htmlFor="note" className="sm:col-span-2">
            <Textarea id="note" value={meta.note} maxLength={2000} onChange={(e) => setM("note", e.target.value)} rows={2} />
          </Field>
        </div>
      </Section>

      {/* 2. Thuê nhà */}
      <Section id="lease" n={2} title="Thuê nhà" description="Hợp đồng thuê với chủ nhà. Tháng 0 = ngày ký.">
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Field label="Thời hạn HĐ (tháng)" htmlFor="contractMonths"><NumInput id="contractMonths" int min={1} max={120} value={N} onChange={(v) => up((d) => { d.contractMonths = v; })} suffix="tháng" /></Field>
          <Field label="Ngày ký HĐ" htmlFor="startDate" hint="Để so kế hoạch với thực tế">
            <input id="startDate" type="date" value={inputs.startDate ?? ""} onChange={(e) => up((d) => { d.startDate = e.target.value || null; })}
              className="block h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm shadow-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20" />
          </Field>
          <Field label="Giá thuê năm 1 / tháng" htmlFor="rent1" className="col-span-2 lg:col-span-1"><MoneyInput id="rent1" value={L.monthlyRentYear1} onChange={(v) => up((d) => { d.lease.monthlyRentYear1 = v ?? 0; })} placeholder="vd: 160tr" /></Field>
          <Field label="Tăng đều mỗi năm" htmlFor="annualIncrease" hint="Theo năm HĐ. 0 = dùng lộ trình bên dưới"><PctInput id="annualIncrease" value={L.annualIncrease} onChange={(v) => up((d) => { d.lease.annualIncrease = v ?? 0; })} /></Field>
          <Field label="Tiền cọc" htmlFor="deposit"><MoneyInput id="deposit" value={L.depositAmount} onChange={(v) => up((d) => { d.lease.depositAmount = v ?? 0; })} /></Field>
          <Field label="Chi phí ký HĐ" htmlFor="signingCost" hint="Môi giới, công chứng..."><MoneyInput id="signingCost" value={L.signingCost} onChange={(v) => up((d) => { d.lease.signingCost = v ?? 0; })} /></Field>
          <Field label="Tháng miễn tiền thuê" htmlFor="freeMonths" hint="Tính từ tháng 1"><NumInput id="freeMonths" int max={24} value={L.freeMonths} onChange={(v) => up((d) => { d.lease.freeMonths = v; })} suffix="tháng" /></Field>
          <Field label="Thời gian cải tạo" htmlFor="renovationMonths" hint="0,5 = 15 ngày"><NumInput id="renovationMonths" max={24} value={L.renovationMonths} onChange={(v) => up((d) => { d.lease.renovationMonths = v; })} suffix="tháng" /></Field>
          <Field label="Trả trước lúc ký" htmlFor="prepaidMonths" hint="Áp cho các tháng phải trả đầu tiên"><NumInput id="prepaidMonths" int max={24} value={L.prepaidMonths} onChange={(v) => up((d) => { d.lease.prepaidMonths = v; })} suffix="tháng" /></Field>
        </div>
        <div className={cn("rounded-lg border border-slate-200 p-3", L.annualIncrease !== 0 && "opacity-50")}>
          <p className="mb-2 text-sm font-medium text-slate-700">Lộ trình tăng giá theo giai đoạn <span className="font-normal text-slate-500">(cộng dồn trên giá liền trước — chỉ dùng khi tăng đều = 0)</span></p>
          <div className="space-y-2">
            {L.steps.map((s, i) => (
              <div key={i} className="flex items-center gap-2 text-sm">
                <span className="text-slate-600">Từ năm</span>
                <NumInput className="w-20" int min={2} max={10} aria-label="Từ năm" value={s.fromYear} onChange={(v) => up((d) => { d.lease.steps[i].fromYear = v; })} />
                <span className="text-slate-600">tăng</span>
                <PctInput className="w-24" aria-label="% tăng" value={s.pct} onChange={(v) => up((d) => { d.lease.steps[i].pct = v ?? 0; })} />
                <IconButton label="Xóa bước" onClick={() => up((d) => { d.lease.steps.splice(i, 1); })}><Trash2 className="size-4" /></IconButton>
              </div>
            ))}
            <AddButton onClick={() => up((d) => { d.lease.steps.push({ fromYear: (d.lease.steps.at(-1)?.fromYear ?? 1) + 2, pct: 0.05 }); })} disabled={L.steps.length >= 10}>Thêm bước tăng giá</AddButton>
          </div>
        </div>
      </Section>

      {/* 3. Vốn đầu tư */}
      <Section id="capex" n={3} title="Vốn đầu tư" description="Nhập chi tiết từng dòng hoặc chỉ ghi số ước tính nhanh cho mỗi hạng mục (có ước tính nhanh thì dùng số đó)."
        actions={r && <span className="text-sm font-semibold tabular-nums text-slate-900">{formatVND(r.capex.total)}</span>}>
        <div className="space-y-2">
          {inputs.capex.categories.map((c, ci) => {
            const amt = capexCategoryAmount(c);
            return (
              <details key={c.key} className="group rounded-lg border border-slate-200" open={initiallyOpen.has(c.key)}>
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-3 py-2.5 hover:bg-slate-50">
                  <span className="min-w-0">
                    <span className="mr-1.5 text-xs text-slate-400">{ci + 1}.</span>
                    <span className="font-medium text-slate-800">{CAPEX_LABEL[c.key]}</span>
                    <span className="ml-2 text-xs text-slate-500">{amt.fromQuickEstimate ? "ước tính nhanh" : `${c.items.length} dòng chi tiết`}</span>
                  </span>
                  <span className="shrink-0 font-semibold tabular-nums">{formatVND(amt.amount)}</span>
                </summary>
                <div className="space-y-3 border-t border-slate-100 px-3 py-3">
                  <div className="flex flex-wrap items-end gap-3">
                    <Field label="Ước tính nhanh" htmlFor={`quick-${c.key}`} hint="Để trống = dùng tổng chi tiết" className="w-56">
                      <MoneyInput id={`quick-${c.key}`} nullable value={c.quickEstimate ?? null} onChange={(v) => up((d) => { d.capex.categories[ci].quickEstimate = v; })} />
                    </Field>
                    <p className="pb-6 text-sm text-slate-500">Tổng chi tiết: <b className="tabular-nums text-slate-800">{formatVND(amt.detailTotal)}</b></p>
                  </div>
                  {c.items.length > 0 && (
                    <div className="space-y-2">
                      <div className="hidden grid-cols-12 gap-2 px-0.5 text-xs font-medium text-slate-500 sm:grid">
                        <span className="col-span-3">Hạng mục</span><span className="col-span-1 text-right">SL</span><span className="col-span-1">ĐV</span>
                        <span className="col-span-2 text-right">Đơn giá</span><span className="col-span-2">Ghi chú</span><span className="col-span-2 text-right">Thành tiền</span>
                      </div>
                      {c.items.map((it, ii) => (
                        <div key={ii} className="grid grid-cols-6 items-center gap-2 rounded-lg bg-slate-50 p-2 sm:grid-cols-12 sm:bg-transparent sm:p-0">
                          <TextInput className="col-span-6 sm:col-span-3" aria-label="Tên hạng mục" placeholder="Tên hạng mục" value={it.name} onChange={(v) => up((d) => { d.capex.categories[ci].items[ii].name = v; })} />
                          <NumInput className="col-span-3 sm:col-span-1" aria-label="Số lượng" value={it.qty} onChange={(v) => up((d) => { d.capex.categories[ci].items[ii].qty = v; })} />
                          <TextInput className="col-span-3 sm:col-span-1 sm:px-2" aria-label="Đơn vị" placeholder="Đơn vị" maxLength={30} value={it.unit} onChange={(v) => up((d) => { d.capex.categories[ci].items[ii].unit = v; })} />
                          <MoneyInput className="col-span-3 sm:col-span-2" aria-label="Đơn giá" placeholder="Đơn giá" value={it.unitPrice} onChange={(v) => up((d) => { d.capex.categories[ci].items[ii].unitPrice = v ?? 0; })} />
                          <TextInput className="col-span-3 sm:col-span-2" aria-label="Ghi chú" placeholder="Ghi chú" maxLength={300} value={it.note} onChange={(v) => up((d) => { d.capex.categories[ci].items[ii].note = v; })} />
                          <span className="col-span-5 whitespace-nowrap text-right text-sm font-medium tabular-nums sm:col-span-2">
                            <span className="text-slate-400 sm:hidden">Thành tiền: </span>{formatVND(Math.round(it.qty * it.unitPrice))}
                          </span>
                          <IconButton className="col-span-1 justify-self-end" label="Xóa dòng" onClick={() => up((d) => { d.capex.categories[ci].items.splice(ii, 1); })}><Trash2 className="size-4" /></IconButton>
                        </div>
                      ))}
                    </div>
                  )}
                  <AddButton onClick={() => up((d) => { d.capex.categories[ci].items.push({ name: "", unit: "", qty: 1, unitPrice: 0, note: "" }); })}>Thêm dòng chi tiết</AddButton>
                </div>
              </details>
            );
          })}
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field label="Dự phòng (% tổng mục 1–8)" htmlFor="contingencyPct"><PctInput id="contingencyPct" value={inputs.capex.contingencyPct} onChange={(v) => up((d) => { d.capex.contingencyPct = v ?? 0; })} /></Field>
          {r && (
            <div className="rounded-lg bg-slate-50 p-3 text-sm sm:col-span-2">
              <p className="flex justify-between gap-2"><span className="text-slate-600">Tổng mục 1–8</span><b className="whitespace-nowrap tabular-nums">{formatVND(r.capex.subtotal)}</b></p>
              <p className="flex justify-between gap-2"><span className="text-slate-600">Dự phòng</span><b className="whitespace-nowrap tabular-nums">{formatVND(r.capex.contingency)}</b></p>
              <p className="flex justify-between gap-2 border-t border-slate-200 pt-1"><span className="font-medium">Vốn cải tạo + dự phòng</span><b className="whitespace-nowrap tabular-nums">{formatVND(r.capex.total)}</b></p>
              <p className="flex justify-between gap-2 text-slate-600"><span>Vốn ban đầu (+ cọc, ký HĐ, trả trước)</span><b className="whitespace-nowrap tabular-nums text-slate-900">{formatVND(r.initialInvestment)}</b></p>
            </div>
          )}
        </div>
      </Section>

      {/* 4. Doanh thu */}
      <Section id="revenue" n={4} title="Doanh thu" description={`${roomsTotal} phòng. Giá phòng tăng mỗi 12 tháng kinh doanh.`}>
        <div className="space-y-2">
          {R.roomTypes.map((t, i) => (
            <div key={i} className="space-y-2 rounded-lg border border-slate-200 p-2.5">
              <div className="grid grid-cols-6 items-end gap-2 lg:grid-cols-12">
                <Field label="Loại phòng" className="col-span-6 lg:col-span-3"><TextInput aria-label="Tên loại phòng" value={t.name} onChange={(v) => up((d) => { d.revenue.roomTypes[i].name = v; })} /></Field>
                <Field label="Nhóm (thị trường)" className="col-span-3 lg:col-span-2">
                  <Select value={t.type ?? "studio"} onChange={(e) => up((d) => { d.revenue.roomTypes[i].type = e.target.value; })}>
                    {Object.entries(ROOM_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </Select>
                </Field>
                <Field label="Số phòng" className="col-span-3 lg:col-span-1"><NumInput int max={5000} aria-label="Số phòng" value={t.count} onChange={(v) => up((d) => { d.revenue.roomTypes[i].count = v; })} /></Field>
                <Field label="Giá cũ" className="col-span-3 lg:col-span-2"><MoneyInput nullable aria-label="Giá cũ" value={t.oldRent ?? null} onChange={(v) => up((d) => { d.revenue.roomTypes[i].oldRent = v; })} /></Field>
                <Field label="Giá cho thuê" className="col-span-3 lg:col-span-2"><MoneyInput aria-label="Giá cho thuê" value={t.rent} onChange={(v) => up((d) => { d.revenue.roomTypes[i].rent = v ?? 0; })} placeholder="vd: 4tr6" /></Field>
                <div className="col-span-6 flex items-center justify-end gap-1 lg:col-span-2">
                  {canSuggest && (
                    <Button type="button" variant="ghost" size="sm" onClick={() => askMarket(i)} title="Gợi ý giá thuê thị trường"><TrendingUp className="size-4" /> Giá thị trường</Button>
                  )}
                  <IconButton label="Xóa loại phòng" onClick={() => up((d) => { if (d.revenue.roomTypes.length > 1) d.revenue.roomTypes.splice(i, 1); })}><Trash2 className="size-4" /></IconButton>
                </div>
              </div>
              {suggest[i] && <SuggestBox s={suggest[i]} onUse={(v) => up((d) => { d.revenue.roomTypes[i].rent = Math.round(v / 10_000) * 10_000; })} />}
            </div>
          ))}
          <AddButton onClick={() => up((d) => { d.revenue.roomTypes.push({ name: "", type: "studio", count: 1, rent: 0, oldRent: null }); })} disabled={R.roomTypes.length >= 30}>Thêm loại phòng</AddButton>
        </div>

        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Field label="Tăng giá phòng / 12 tháng KD" htmlFor="rentIncrease"><PctInput id="rentIncrease" value={R.rentIncrease} onChange={(v) => up((d) => { d.revenue.rentIncrease = v ?? 0; })} /></Field>
          <Field label="Lấp đầy ổn định" htmlFor="stableOccupancy"><PctInput id="stableOccupancy" value={R.stableOccupancy} onChange={(v) => up((d) => { d.revenue.stableOccupancy = Math.min(1, v ?? 0); })} /></Field>
        </div>
        <div>
          <p className="mb-2 text-sm font-medium text-slate-700">Lấp đầy giai đoạn đầu <span className="font-normal text-slate-500">(tháng kinh doanh thứ 1, 2, 3…; sau đó dùng mức ổn định)</span></p>
          <div className="flex flex-wrap items-center gap-2">
            {R.occupancyRamp.map((o, i) => (
              <div key={i} className="flex items-center gap-1">
                <span className="text-xs text-slate-500">T{i + 1}</span>
                <PctInput className="w-24" aria-label={`Lấp đầy tháng KD ${i + 1}`} value={o} onChange={(v) => up((d) => { d.revenue.occupancyRamp[i] = Math.min(1, v ?? 0); })} />
              </div>
            ))}
            <AddButton onClick={() => up((d) => { d.revenue.occupancyRamp.push(d.revenue.occupancyRamp.at(-1) ?? d.revenue.stableOccupancy); })} disabled={R.occupancyRamp.length >= 36}>Thêm tháng</AddButton>
            {R.occupancyRamp.length > 0 && <button type="button" className="text-sm text-slate-500 hover:text-red-600" onClick={() => up((d) => { d.revenue.occupancyRamp.pop(); })}>Bớt tháng cuối</button>}
          </div>
        </div>
        <div>
          <p className="mb-2 text-sm font-medium text-slate-700">Thu khác / phòng có khách / tháng <span className="font-normal text-slate-500">(điện, nước, dịch vụ, xe, máy giặt — không tăng theo năm)</span></p>
          <NamedAmountList items={R.otherIncomePerOccupiedRoom} onChange={(v) => up((d) => { d.revenue.otherIncomePerOccupiedRoom = v; })} addLabel="Thêm khoản thu"
            total={<>Cộng: <b className="tabular-nums">{formatVND(R.otherIncomePerOccupiedRoom.reduce((s, x) => s + x.amount, 0))}</b>/phòng</>} />
        </div>
        <div className="rounded-lg border border-slate-200 p-3">
          <Checkbox label="Có mặt bằng cho thuê nguyên căn (không phụ thuộc lấp đầy)" checked={!!R.wholeUnitLease}
            onChange={(e) => up((d) => { d.revenue.wholeUnitLease = e.target.checked ? { monthlyRent: 0, startMonth: 1, annualIncrease: 0 } : null; })} />
          {R.wholeUnitLease && (
            <div className="mt-3 grid grid-cols-2 gap-4 lg:grid-cols-3">
              <Field label="Tiền thuê / tháng" className="col-span-2 lg:col-span-1"><MoneyInput aria-label="Tiền thuê mặt bằng" value={R.wholeUnitLease.monthlyRent} onChange={(v) => up((d) => { d.revenue.wholeUnitLease!.monthlyRent = v ?? 0; })} /></Field>
              <Field label="Thu từ tháng" hint="Tính từ ngày ký, kể cả lúc cải tạo"><NumInput int min={1} max={120} aria-label="Thu từ tháng" value={R.wholeUnitLease.startMonth} onChange={(v) => up((d) => { d.revenue.wholeUnitLease!.startMonth = v; })} /></Field>
              <Field label="Tăng / năm HĐ"><PctInput aria-label="Tăng giá mặt bằng" value={R.wholeUnitLease.annualIncrease} onChange={(v) => up((d) => { d.revenue.wholeUnitLease!.annualIncrease = v ?? 0; })} /></Field>
            </div>
          )}
        </div>
      </Section>

      {/* 5. Vận hành */}
      <Section id="opex" n={5} title="Chi phí vận hành" description="Chi cố định & giao tế chi từ tháng 1, không tăng theo năm.">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div>
            <p className="mb-2 text-sm font-medium text-slate-700">Chi cố định / tháng</p>
            <NamedAmountList items={inputs.opex.fixedMonthly} onChange={(v) => up((d) => { d.opex.fixedMonthly = v; })} addLabel="Thêm khoản"
              total={<>Cộng: <b className="tabular-nums">{formatVND(inputs.opex.fixedMonthly.reduce((s, x) => s + x.amount, 0))}</b></>} />
          </div>
          <div>
            <p className="mb-2 text-sm font-medium text-slate-700">Giao tế, linh tinh / tháng</p>
            <NamedAmountList items={inputs.opex.miscMonthly} onChange={(v) => up((d) => { d.opex.miscMonthly = v; })} addLabel="Thêm khoản" />
          </div>
          <div>
            <p className="mb-2 text-sm font-medium text-slate-700">Chi theo phòng có khách / tháng</p>
            <NamedAmountList items={inputs.opex.perOccupiedRoom} onChange={(v) => up((d) => { d.opex.perOccupiedRoom = v; })} addLabel="Thêm khoản" />
          </div>
          <div>
            <p className="mb-2 text-sm font-medium text-slate-700">Chi theo % doanh thu</p>
            <NamedPctList items={inputs.opex.percentOfRevenue} onChange={(v) => up((d) => { d.opex.percentOfRevenue = v; })} addLabel="Thêm khoản" />
          </div>
        </div>
      </Section>

      {/* 6. Chia lợi nhuận */}
      <Section id="sharing" n={6} title="Chia lợi nhuận nhà đầu tư" description="Tối đa 3 NĐT. Phần vốn còn lại thuộc nhà vận hành.">
        <Checkbox label="Có nhà đầu tư góp vốn" checked={!!inputs.profitSharing}
          onChange={(e) => up((d) => { d.profitSharing = e.target.checked ? { investors: [{ name: "Nhà đầu tư 1", capitalPct: 1, phase1Pct: 0.8, phase2Pct: 0.5 }] } : null; })} />
        {inputs.profitSharing && (
          <div className="space-y-2">
            {inputs.profitSharing.investors.map((inv, i) => (
              <div key={i} className="grid grid-cols-6 items-end gap-2 rounded-lg border border-slate-200 p-2.5 lg:grid-cols-12">
                <Field label="Tên NĐT" className="col-span-6 lg:col-span-4"><TextInput aria-label="Tên nhà đầu tư" value={inv.name} onChange={(v) => up((d) => { d.profitSharing!.investors[i].name = v; })} /></Field>
                <Field label="% vốn góp" className="col-span-2 lg:col-span-2"><PctInput aria-label="% vốn góp" value={inv.capitalPct} onChange={(v) => up((d) => { d.profitSharing!.investors[i].capitalPct = v ?? 0; })} /></Field>
                <Field label="GĐ1 (tới hoàn vốn)" className="col-span-2 lg:col-span-2"><PctInput aria-label="% chia giai đoạn 1" value={inv.phase1Pct} onChange={(v) => up((d) => { d.profitSharing!.investors[i].phase1Pct = v ?? 0; })} /></Field>
                <Field label="GĐ2 (sau hoàn vốn)" className="col-span-2 lg:col-span-2"><PctInput aria-label="% chia giai đoạn 2" value={inv.phase2Pct} onChange={(v) => up((d) => { d.profitSharing!.investors[i].phase2Pct = v ?? 0; })} /></Field>
                <div className="col-span-6 flex justify-end lg:col-span-2">
                  <IconButton label="Xóa NĐT" onClick={() => up((d) => { d.profitSharing!.investors.splice(i, 1); if (!d.profitSharing!.investors.length) d.profitSharing = null; })}><Trash2 className="size-4" /></IconButton>
                </div>
              </div>
            ))}
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <AddButton disabled={inputs.profitSharing.investors.length >= 3}
                onClick={() => up((d) => { d.profitSharing!.investors.push({ name: `Nhà đầu tư ${d.profitSharing!.investors.length + 1}`, capitalPct: 0, phase1Pct: 0.8, phase2Pct: 0.5 }); })}>Thêm nhà đầu tư</AddButton>
              <span className="text-slate-600">Nhà vận hành góp: <b>{fmtPct(Math.max(0, 1 - inputs.profitSharing.investors.reduce((s, x) => s + x.capitalPct, 0)), 0)}</b> vốn</span>
            </div>
            <p className="text-xs text-slate-500">NĐT nhận lợi nhuận tháng × % vốn góp × % GĐ1 cho tới hết tháng lũy kế nhận ≥ vốn góp, sau đó × % GĐ2. Cọc hoàn cuối HĐ chia theo % vốn góp.</p>
            {r && <ProfitSharingBlock inputs={deferred} r={r} />}
          </div>
        )}
      </Section>

      {/* 7. Tài chính */}
      <Section id="finance" n={7} title="Tài chính">
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Field label="Lãi suất chiết khấu / năm (NPV)" htmlFor="discountRate"><PctInput id="discountRate" value={inputs.discountRate} onChange={(v) => up((d) => { d.discountRate = v ?? 0; })} /></Field>
          <Field label="Giá trị thu hồi cuối HĐ" htmlFor="salvage" hint="Thanh lý nội thất..."><MoneyInput id="salvage" value={inputs.salvageValue} onChange={(v) => up((d) => { d.salvageValue = v ?? 0; })} /></Field>
          <div className="col-span-2 flex items-center">
            <Checkbox label="Được hoàn cọc cuối HĐ" checked={inputs.refundDeposit} onChange={(e) => up((d) => { d.refundDeposit = e.target.checked; })} />
          </div>
        </div>
      </Section>

      {/* Xem nhanh kết quả */}
      <Card id="preview" className="scroll-mt-40 lg:scroll-mt-28">
        <CardHeader title={<span className="flex items-center gap-2"><Sparkles className="size-4 text-brand-600" /> Kết quả (tính trực tiếp)</span>} description="Cập nhật ngay khi bạn sửa thông số." />
        <CardBody className="space-y-6">
          {!r ? <p className="text-sm text-red-600">Chưa tính được — kiểm tra lại thông số.</p> : (
            <>
              {conclusion && <ConclusionBlock c={conclusion} />}
              <CashflowChart cumulative={r.months.map((m) => m.cumulative)} paybackMonth={r.paybackMonth} />
              <YearlyTable r={r} />
              <SensitivityTable inputs={deferred} r={r} />
            </>
          )}
        </CardBody>
      </Card>

      {issues.length > 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <p className="font-medium">Cần sửa trước khi lưu:</p>
          <ul className="list-inside list-disc">{issues.map((m, i) => <li key={i}>{m}</li>)}</ul>
        </div>
      )}
      <div className="flex justify-end gap-2 pb-4">
        <Button type="submit" size="lg" disabled={pending}>
          {pending ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} {pending ? "Đang lưu..." : "Lưu dự án"}
        </Button>
      </div>
    </form>
  );
}
