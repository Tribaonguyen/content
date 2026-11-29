/** Chuyển bản ghi CSDL → giá trị mặc định (chuỗi) cho form sửa. Thuần, dùng ở page server. */
import type { buildings, rooms } from "@/db/schema/core";
import { formatVND } from "@/core/format";
import { FEATURE_KEYS, featureField } from "./logic";

type Building = typeof buildings.$inferSelect;
type Room = typeof rooms.$inferSelect;

const str = (v: string | number | null | undefined) => (v === null || v === undefined ? "" : String(v));
const money = (v: number | null | undefined) => (v === null || v === undefined ? "" : formatVND(v, false));

export function buildingFormValues(b: Building): Record<string, string> {
  const out: Record<string, string> = {
    investorId: b.investorId,
    code: b.code,
    name: b.name,
    propertyType: b.propertyType,
    address: b.address,
    wardNew: str(b.wardNew),
    wardOld: str(b.wardOld),
    districtOld: str(b.districtOld),
    city: b.city,
    marketZone: str(b.marketZone),
    floors: str(b.floors),
    billingDay: str(b.billingDay),
    dueDay: str(b.dueDay),
    bankBin: str(b.bankBin),
    bankAccountNo: str(b.bankAccountNo),
    bankAccountName: str(b.bankAccountName),
    managerName: str(b.managerName),
    managerPhone: str(b.managerPhone),
    note: str(b.note),
    photoFolderUrl: str(b.photoFolderUrl),
  };
  if (b.prorateRent) out.prorateRent = "on";
  return out;
}

export const NEW_BUILDING_VALUES: Record<string, string> = {
  propertyType: "chdv", floors: "1", billingDay: "1", dueDay: "5", prorateRent: "on", city: "TP. Hồ Chí Minh",
};

export function roomFormValues(r: Room): Record<string, string> {
  const out: Record<string, string> = {
    code: r.code,
    floor: str(r.floor),
    roomType: r.roomType,
    areaM2: r.areaM2 === null ? "" : String(r.areaM2).replace(".", ","),
    listPrice: money(r.listPrice),
    floorPrice: money(r.floorPrice),
    depositAmount: money(r.depositAmount),
    maxOccupants: str(r.maxOccupants),
    note: str(r.note),
    photoFolderUrl: str(r.photoFolderUrl),
  };
  for (const k of FEATURE_KEYS) {
    const v = r.features?.[k];
    if (v !== undefined && v !== null && v !== "") out[featureField(k)] = String(v);
  }
  return out;
}
