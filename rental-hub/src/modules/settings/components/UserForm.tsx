"use client";
import { useActionState, useState } from "react";
import Link from "next/link";
import { Building2, Eye, EyeOff, Handshake, KeyRound, Receipt, ShieldCheck, TrendingUp, Wrench, type LucideIcon } from "lucide-react";
import type { ActionResult } from "@/core/action";
import type { Role } from "@/db/schema/core";
import type { Tone } from "@/core/labels";
import { Field, FormGrid, Input, Select } from "@/components/ui/Form";
import { cn } from "@/components/ui/cn";
import { buttonClass } from "@/components/ui/Button";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { FormMessage, fieldError } from "@/components/ui/FormMessage";
import { ScopePicker, type ScopeOption, type ScopeValue } from "./ScopePicker";
import { OneTimePassword } from "./OneTimePassword";

export type RoleOption = { value: Role; label: string; short?: string; description: string; tone: Tone };
type Created = { id: string; password: string };

const ROLE_ICON: Record<Role, LucideIcon> = {
  owner: KeyRound, sales: Handshake, investor: TrendingUp, manager: Building2,
  accountant: Receipt, technician: Wrench, admin: ShieldCheck,
};

/** Chọn vai trò bằng THẺ LỚN: icon + tên + 1 dòng mô tả. Radio thật (name="role") để gửi form. */
function RoleField({
  roles, role, setRole, error, locked,
}: { roles: RoleOption[]; role: Role; setRole: (r: Role) => void; error?: string; locked?: boolean }) {
  const current = roles.find((r) => r.value === role);
  return (
    <fieldset className="space-y-2">
      <legend className="mb-2 text-sm font-medium text-slate-700">Vai trò <span className="text-red-500">*</span></legend>
      {locked ? (
        <>
          <input type="hidden" name="role" value={role} />
          <p className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600">
            <b>{current?.label ?? role}</b> — bạn không thể tự đổi vai trò của chính mình.
          </p>
        </>
      ) : (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {roles.map((r) => {
            const Icon = ROLE_ICON[r.value] ?? ShieldCheck;
            const on = r.value === role;
            return (
              <label
                key={r.value}
                className={cn(
                  "flex cursor-pointer items-start gap-3 rounded-xl border-2 p-3 transition-colors",
                  on ? "border-brand-500 bg-brand-50" : "border-slate-200 bg-white hover:border-slate-300",
                )}
              >
                <input type="radio" name="role" value={r.value} checked={on} onChange={() => setRole(r.value)} className="sr-only" />
                <span className={cn("grid size-10 shrink-0 place-items-center rounded-xl", on ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-600")}>
                  <Icon className="size-5" />
                </span>
                <span className="min-w-0">
                  <span className="block font-semibold text-slate-900">{r.label}</span>
                  <span className="block text-xs leading-snug text-slate-500">{r.short ?? r.description}</span>
                </span>
              </label>
            );
          })}
        </div>
      )}
      {error && <p className="text-xs text-red-600">{error}</p>}
    </fieldset>
  );
}

// ───────────────────────── Tạo tài khoản ─────────────────────────

export function CreateUserForm(props: {
  action: (prev: ActionResult<Created>, fd: FormData) => Promise<ActionResult<Created>>;
  roles: RoleOption[];
  scopeOptions: ScopeOption[];
}) {
  // Đổi key để làm mới form sau khi tạo xong ("Tạo tài khoản khác")
  const [round, setRound] = useState(0);
  return <CreateUserInner key={round} {...props} onAgain={() => setRound((n) => n + 1)} />;
}

function CreateUserInner({
  action, roles, scopeOptions, onAgain,
}: {
  action: (prev: ActionResult<Created>, fd: FormData) => Promise<ActionResult<Created>>;
  roles: RoleOption[];
  scopeOptions: ScopeOption[];
  onAgain: () => void;
}) {
  const [state, formAction] = useActionState(action, null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [role, setRole] = useState<Role>(roles.find((r) => r.value === "owner")?.value ?? roles[0]?.value ?? "sales");
  const [mode, setMode] = useState<"generate" | "manual">("generate");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [scope, setScope] = useState<ScopeValue>({ investorIds: [], buildingIds: [] });

  if (state?.ok && state.data) {
    return (
      <div className="space-y-4">
        <FormMessage state={state} />
        <p className="text-sm text-slate-700">
          Tài khoản <b>{email.trim().toLowerCase()}</b> đã sẵn sàng. Gửi email + mật khẩu tạm dưới đây cho người dùng; họ phải tự đặt mật khẩu mới ở lần đăng nhập đầu.
        </p>
        <OneTimePassword password={state.data.password} />
        <div className="flex flex-wrap gap-2">
          <Link href={`/settings/users/${state.data.id}`} className={buttonClass("primary")}>Mở tài khoản</Link>
          <button type="button" onClick={onAgain} className={buttonClass("secondary")}>Tạo tài khoản khác</button>
          <Link href="/settings/users" className={buttonClass("ghost")}>Về danh sách</Link>
        </div>
      </div>
    );
  }

  return (
    <form action={formAction} className="space-y-6">
      <section className="space-y-4">
        <h3 className="text-sm font-semibold text-slate-900">Thông tin tài khoản</h3>
        <FormGrid>
          <Field label="Họ tên" htmlFor="name" required error={fieldError(state, "name")}>
            <Input id="name" name="name" value={name} onChange={(e) => setName(e.target.value)} required maxLength={100} autoComplete="off" />
          </Field>
          <Field label="Email đăng nhập" htmlFor="email" required error={fieldError(state, "email")} hint="Không phân biệt hoa thường, không trùng tài khoản khác.">
            <Input id="email" name="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="off" placeholder="ten@congty.vn" />
          </Field>
          <Field label="Số điện thoại" htmlFor="phone" error={fieldError(state, "phone")}>
            <Input id="phone" name="phone" type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="off" />
          </Field>
        </FormGrid>
      </section>

      <section>
        <RoleField roles={roles} role={role} setRole={setRole} error={fieldError(state, "role")} />
      </section>

      <section className="space-y-3">
        <h3 className="text-sm font-semibold text-slate-900">Mật khẩu</h3>
        <div className="flex flex-col gap-2 sm:flex-row sm:gap-6">
          <label className="inline-flex items-center gap-2 text-sm text-slate-700">
            <input type="radio" name="passwordMode" value="generate" checked={mode === "generate"} onChange={() => setMode("generate")} className="size-4 text-brand-600" />
            Tự sinh mật khẩu ngẫu nhiên (hiện 1 lần sau khi tạo)
          </label>
          <label className="inline-flex items-center gap-2 text-sm text-slate-700">
            <input type="radio" name="passwordMode" value="manual" checked={mode === "manual"} onChange={() => setMode("manual")} className="size-4 text-brand-600" />
            Tự đặt mật khẩu
          </label>
        </div>
        {mode === "manual" && (
          <Field label="Mật khẩu" htmlFor="password" required error={fieldError(state, "password")} hint="Tối thiểu 8 ký tự.">
            <div className="flex gap-2">
              <Input
                id="password"
                name="password"
                type={showPw ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                minLength={8}
                maxLength={72}
                required
                autoComplete="new-password"
                className="sm:max-w-xs"
              />
              <button
                type="button"
                onClick={() => setShowPw((v) => !v)}
                className={buttonClass("secondary", "md", "px-3")}
                aria-label={showPw ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
              >
                {showPw ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </div>
          </Field>
        )}
      </section>

      <section className="space-y-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">Phạm vi dữ liệu</h3>
          <p className="text-xs text-slate-500">Tài khoản chỉ thấy dữ liệu của các CĐT / tòa nhà được chọn.</p>
        </div>
        <ScopePicker options={scopeOptions} role={role} value={scope} onChange={setScope} error={fieldError(state, "scope")} />
      </section>

      <FormMessage state={state} />
      <div className="flex flex-wrap gap-2">
        <SubmitButton pendingText="Đang tạo...">Tạo tài khoản</SubmitButton>
        <Link href="/settings/users" className={buttonClass("ghost")}>Hủy</Link>
      </div>
    </form>
  );
}

// ───────────────────────── Sửa tài khoản ─────────────────────────

export function EditUserForm({
  action, roles, scopeOptions, initial, self,
}: {
  action: (prev: ActionResult, fd: FormData) => Promise<ActionResult>;
  roles: RoleOption[];
  scopeOptions: ScopeOption[];
  initial: { name: string; email: string; phone: string | null; role: Role; active: boolean } & ScopeValue;
  /** Đang sửa chính mình: khóa vai trò & trạng thái */
  self: boolean;
}) {
  const [state, formAction] = useActionState(action, null);
  const [name, setName] = useState(initial.name);
  const [phone, setPhone] = useState(initial.phone ?? "");
  const [role, setRole] = useState<Role>(initial.role);
  const [active, setActive] = useState(initial.active ? "1" : "0");
  const [scope, setScope] = useState<ScopeValue>({ investorIds: initial.investorIds, buildingIds: initial.buildingIds });
  // Vai trò hiện tại có thể không nằm trong danh sách được cấp (vd người thao tác không phải admin)
  const roleOptions = roles.some((r) => r.value === initial.role)
    ? roles
    : [...roles, { value: initial.role, label: initial.role, description: "", tone: "gray" as Tone }];

  const lockWarning = initial.active && active === "0";

  return (
    <form
      action={formAction}
      className="space-y-6"
      onSubmit={(e) => {
        if (lockWarning && !window.confirm("Khóa tài khoản này? Tài khoản sẽ bị đăng xuất khỏi mọi thiết bị ngay lập tức.")) {
          e.preventDefault();
        }
      }}
    >
      <section className="space-y-4">
        <FormGrid>
          <Field label="Họ tên" htmlFor="name" required error={fieldError(state, "name")}>
            <Input id="name" name="name" value={name} onChange={(e) => setName(e.target.value)} required maxLength={100} />
          </Field>
          <Field label="Email đăng nhập" htmlFor="email" hint="Email là tên đăng nhập, không đổi được.">
            <Input id="email" value={initial.email} disabled readOnly />
          </Field>
          <Field label="Số điện thoại" htmlFor="phone" error={fieldError(state, "phone")}>
            <Input id="phone" name="phone" type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </Field>
          <Field
            label="Trạng thái"
            htmlFor="active"
            error={fieldError(state, "active")}
            hint={self ? "Bạn không thể tự khóa chính mình." : "Khóa tài khoản sẽ đăng xuất khỏi mọi thiết bị."}
          >
            {self && <input type="hidden" name="active" value="1" />}
            <Select id="active" name={self ? undefined : "active"} value={active} disabled={self} onChange={(e) => setActive(e.target.value)}>
              <option value="1">Đang hoạt động</option>
              <option value="0">Khóa tài khoản</option>
            </Select>
          </Field>
        </FormGrid>
      </section>

      <section>
        <RoleField roles={roleOptions} role={role} setRole={setRole} error={fieldError(state, "role")} locked={self} />
      </section>

      <section className="space-y-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">Phạm vi dữ liệu</h3>
          <p className="text-xs text-slate-500">Thay đổi có hiệu lực ngay ở lần tải trang kế tiếp của tài khoản.</p>
        </div>
        <ScopePicker options={scopeOptions} role={role} value={scope} onChange={setScope} error={fieldError(state, "scope")} />
      </section>

      <FormMessage state={state} />
      <SubmitButton variant={lockWarning ? "danger" : "primary"}>{lockWarning ? "Lưu & khóa tài khoản" : "Lưu thay đổi"}</SubmitButton>
    </form>
  );
}
