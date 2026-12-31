import { useTranslation } from "react-i18next";
import { JournalAssetsTable } from "@/features/console/components/journal-assets-table";
import { Separator } from "@/components/ui/separator";

export default function ConsoleAssetsPage() {
  const { t } = useTranslation();

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground uppercase">
          {t("console.menu_assets")}
        </h1>
        <p className="text-sm text-muted-foreground">
          {t("console.admin_console_desc")}
        </p>
      </div>

      <Separator />

      <JournalAssetsTable />
    </div>
  );
}
