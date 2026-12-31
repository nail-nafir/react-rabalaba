import { useTranslation } from "react-i18next";
import { Separator } from "@/components/ui/separator";
import { JournalSettingsPanel } from "@/features/console/components/journal-settings-panel";

export default function ConsoleSettingsPage() {
  const { t } = useTranslation();

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground uppercase">
          {t("console.menu_settings")}
        </h1>
        <p className="text-sm text-muted-foreground">
          {t("console.settings_dialog_desc")}
        </p>
      </div>

      <Separator />

      <JournalSettingsPanel />
    </div>
  );
}
