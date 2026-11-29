import Link from "next/link";
import { Calculator } from "lucide-react";
import { requirePermission } from "@/core/auth/session";
import { marketStats, suggestRent } from "@/core/market";
import { ROOM_TYPES } from "@/core/labels";
import { buttonClass } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Field, Input, Select } from "@/components/ui/Form";
import { EmptyState, PageHeader, TabLinks } from "@/components/ui/Page";
import { first, valuation, type SearchParams } from "@/modules/sources/logic";
import { AutoSubmitSelect } from "@/modules/sources/components/client-utils";
import { MarketCards, MarketTable, ValuationResult } from "@/modules/sources/components/market";

export const metadata = { title: "Giá thị trường" };

export default async function MarketPage(props: { searchParams: Promise<SearchParams> }) {
  const user = await requirePermission("market.view");
  const sp = await props.searchParams;
  const by = first(sp.by) === "zone" ? "zone" : "district";
  const typeRaw = first(sp.type);
  const roomType = typeRaw && typeRaw in ROOM_TYPES ? typeRaw : undefined;

  const all = await marketStats(user, { groupBy: by });
  const rows = roomType ? all.filter((r) => r.roomType === roomType) : all;
  const areas = [...new Set(all.map((r) => r.area))];
  const types = [...new Set(all.map((r) => r.roomType))].filter((t) => t in ROOM_TYPES);
  const areaLabel = by === "zone" ? "Khu vực thị trường" : "Quận";

  // Định giá nhanh
  const vArea = first(sp.varea);
  const vTypeRaw = first(sp.vtype);
  const vType = vTypeRaw && vTypeRaw in ROOM_TYPES ? vTypeRaw : undefined;
  const vM2Raw = Number((first(sp.vm2) ?? "").replace(",", "."));
  const vM2 = Number.isFinite(vM2Raw) && vM2Raw > 0 && vM2Raw < 10_000 ? vM2Raw : null;
  const suggestion = vArea && vType
    ? await suggestRent(user, by === "zone" ? { zone: vArea, roomType: vType } : { district: vArea, roomType: vType })
    : null;
  const val = vArea && vType ? valuation(suggestion, vM2) : null;

  const qs = (o: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ by: by === "zone" ? "zone" : undefined, type: roomType, ...o })) if (v) p.set(k, v);
    const s = p.toString();
    return s ? `/market?${s}` : "/market";
  };

  return (
    <>
      <PageHeader
        title="Giá thị trường"
        description="Tổng hợp ẩn danh từ hợp đồng thật của mọi CĐT và tin đang rao (nội bộ + nguồn ngoài)."
      />

      <div className="mb-4 grid grid-cols-1 gap-3 md:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600 shadow-sm">
          <p className="font-semibold text-slate-900">Giá CHỐT = giá thật</p>
          <p className="mt-1">Tiền phòng trong hợp đồng đang hiệu lực — khách đã đồng ý trả. Dùng để định giá. Nhóm dưới 3 hợp đồng được ẩn để không lộ giá 1 phòng cụ thể.</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600 shadow-sm">
          <p className="font-semibold text-slate-900">Giá RAO = giá đang chào</p>
          <p className="mt-1">Giá niêm yết phòng trống + tin nguồn ngoài cập nhật trong 180 ngày. Thường cao hơn giá chốt; cột “Rao vs chốt” cho biết khoảng mặc cả.</p>
        </div>
      </div>

      <Card className="mb-4">
        <CardHeader title={<span className="inline-flex items-center gap-2"><Calculator className="size-5 text-brand-600" /> Định giá nhanh</span>} description="Chọn khu vực + loại phòng (+ diện tích) → khoảng giá gợi ý." />
        <CardBody className="space-y-4">
          <form method="get" action="/market" className="grid grid-cols-1 gap-3 sm:grid-cols-4 sm:items-end">
            {by === "zone" && <input type="hidden" name="by" value="zone" />}
            {roomType && <input type="hidden" name="type" value={roomType} />}
            <Field label={areaLabel} htmlFor="varea">
              <Select id="varea" name="varea" defaultValue={vArea ?? ""} required>
                <option value="">— Chọn —</option>
                {areas.map((a) => <option key={a} value={a}>{a}</option>)}
              </Select>
            </Field>
            <Field label="Loại phòng" htmlFor="vtype">
              <Select id="vtype" name="vtype" defaultValue={vType ?? ""} required>
                <option value="">— Chọn —</option>
                {Object.entries(ROOM_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </Select>
            </Field>
            <Field label="Diện tích (m², không bắt buộc)" htmlFor="vm2">
              <Input id="vm2" name="vm2" type="number" min={1} step="0.5" inputMode="decimal" defaultValue={vM2 ?? ""} placeholder="25" />
            </Field>
            <button className={buttonClass("primary", "md")}>Định giá</button>
          </form>
          {val && vArea && vType && <ValuationResult v={val} areaName={vArea} roomType={vType} areaM2={vM2} />}
        </CardBody>
      </Card>

      <TabLinks
        items={[
          { href: qs({ by: undefined }), label: "Theo quận", active: by === "district" },
          { href: qs({ by: "zone" }), label: "Theo khu vực thị trường", active: by === "zone" },
        ]}
      />
      <form method="get" action="/market" className="mb-3 flex flex-wrap items-center gap-2">
        {by === "zone" && <input type="hidden" name="by" value="zone" />}
        <AutoSubmitSelect name="type" defaultValue={roomType ?? ""} aria-label="Loại phòng" className="w-56">
          <option value="">Mọi loại phòng</option>
          {types.map((t) => <option key={t} value={t}>{ROOM_TYPES[t]}</option>)}
        </AutoSubmitSelect>
        {roomType && <Link href={qs({ type: undefined })} className={buttonClass("ghost", "md")}>Xóa lọc</Link>}
        <span className="text-sm text-slate-500">{rows.length} nhóm</span>
      </form>

      {rows.length === 0 ? (
        <Card><EmptyState title="Chưa có dữ liệu giá" description={by === "zone" ? "Chưa tòa/tin nào được gán khu vực thị trường — thử xem theo quận." : "Cần hợp đồng hoặc tin rao có quận."} /></Card>
      ) : (
        <>
          <Card className="hidden md:block"><MarketTable rows={rows} areaLabel={areaLabel} /></Card>
          <div className="md:hidden"><MarketCards rows={rows} /></div>
        </>
      )}
    </>
  );
}
