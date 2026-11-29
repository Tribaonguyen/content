"use client";
import Form from "next/form";
import { Search } from "lucide-react";
import { Input, Select } from "@/components/ui/Form";
import { Button, ButtonLink } from "@/components/ui/Button";

/** Bộ lọc danh sách tòa (GET form → giữ trên URL). Đổi CĐT là lọc ngay. */
export function BuildingFilters({
  investors, investorId, q,
}: {
  investors: { id: string; name: string }[];
  investorId?: string;
  q?: string;
}) {
  const hasFilter = !!(investorId || q);
  return (
    <Form action="/buildings" className="flex flex-col gap-2 sm:flex-row sm:items-center">
      {investors.length > 1 && (
        <Select
          name="investorId"
          defaultValue={investorId ?? ""}
          aria-label="Lọc theo chủ đầu tư"
          className="sm:w-56"
          onChange={(e) => e.currentTarget.form?.requestSubmit()}
        >
          <option value="">Tất cả chủ đầu tư</option>
          {investors.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
        </Select>
      )}
      <div className="flex flex-1 gap-2">
        <div className="relative flex-1 sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
          <Input name="q" type="search" defaultValue={q ?? ""} placeholder="Tên, mã, phường, quận cũ..." aria-label="Tìm tòa nhà" className="pl-9" />
        </div>
        <Button type="submit" variant="secondary">Tìm</Button>
        {hasFilter && <ButtonLink href="/buildings" variant="ghost">Xóa lọc</ButtonLink>}
      </div>
    </Form>
  );
}
