"use client";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/Button";

export function PrintButton({ label = "In hóa đơn" }: { label?: string }) {
  return (
    <Button type="button" onClick={() => window.print()}>
      <Printer className="size-4" /> {label}
    </Button>
  );
}
