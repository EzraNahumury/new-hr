import { requireAdminSession } from "@/lib/auth";
import { listAdmins } from "@/lib/admins";
import { mayManagePayrollAccounts } from "@/lib/payroll-access";
import { getPayrollEditorEmails } from "@/lib/payroll-editors";
import { AkunPayrollManager } from "@/features/master/AkunPayrollManager";

export const dynamic = "force-dynamic";

export default async function AdminAkunPayrollPage() {
  const admin = await requireAdminSession();
  const [editors, admins, canManage] = await Promise.all([
    getPayrollEditorEmails(),
    listAdmins(),
    mayManagePayrollAccounts(admin.email),
  ]);
  const adminOptions = admins
    .filter((a) => a.role === "admin")
    .map((a) => ({ email: a.email.trim().toLowerCase(), name: a.name, isActive: a.isActive }));
  return <AkunPayrollManager editors={editors} adminOptions={adminOptions} canManage={canManage} />;
}
