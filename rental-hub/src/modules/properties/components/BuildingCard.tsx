import Link from "next/link";
import { ChevronRight, MapPin } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { PROPERTY_TYPES } from "@/core/labels";
import type { BuildingListItem } from "../queries";
import { oldAreaText } from "../logic";
import { OccupancyBar } from "./OccupancyBar";

export function BuildingCard({ b }: { b: BuildingListItem }) {
  const oldArea = oldAreaText(b);
  return (
    <Link
      href={`/buildings/${b.id}`}
      className="group flex flex-col rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-brand-300 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="truncate text-base font-semibold text-slate-900 group-hover:text-brand-700">{b.name}</h3>
            <Badge tone="teal">{b.code}</Badge>
          </div>
          <p className="mt-0.5 truncate text-sm text-slate-500">
            {b.investorName} · {PROPERTY_TYPES[b.propertyType] ?? b.propertyType}
          </p>
        </div>
        <ChevronRight className="mt-1 size-5 shrink-0 text-slate-300 group-hover:text-brand-600" />
      </div>

      <div className="mt-3 flex items-start gap-1.5 text-sm text-slate-600">
        <MapPin className="mt-0.5 size-4 shrink-0 text-slate-400" />
        <div className="min-w-0">
          <p className="line-clamp-2">{b.address}</p>
          {(b.wardNew || oldArea) && (
            <p className="mt-0.5 text-xs text-slate-500">
              {b.wardNew && <span className="font-medium text-slate-700">{b.wardNew}</span>}
              {b.wardNew && oldArea && " · "}
              {oldArea && <span>cũ: {oldArea}</span>}
            </p>
          )}
        </div>
      </div>

      <OccupancyBar counts={b.counts} className="mt-4 border-t border-slate-100 pt-3" />
    </Link>
  );
}
