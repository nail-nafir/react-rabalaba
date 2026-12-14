import { useTranslation } from "react-i18next";
import { JournalAssetsTable } from "@/features/management/components/journal-assets-table";
import { Separator } from "@/components/ui/separator";

export default function AdminAssetsPage() {
  const { t } = useTranslation();

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground uppercase">
          {t("admin.menu_assets")}
        </h1>
        <p className="text-sm text-muted-foreground">
          {t("admin.admin_console_desc")}
        </p>
      </div>

      <Separator />

      <JournalAssetsTable />
    </div>
  );
}
