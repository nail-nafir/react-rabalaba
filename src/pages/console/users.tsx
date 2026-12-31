import { useTranslation } from "react-i18next";
import { RegisteredUsersTable } from "@/features/console/components/registered-users-table";
import { Separator } from "@/components/ui/separator";

export default function ConsoleUsersPage() {
  const { t } = useTranslation();

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground uppercase">
          {t("console.menu_users")}
        </h1>
        <p className="text-sm text-muted-foreground">
          {t("console.admin_console_users_desc")}
        </p>
      </div>

      <Separator />

      <RegisteredUsersTable />
    </div>
  );
}
