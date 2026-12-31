import { useTranslation } from "react-i18next";
import { Separator } from "@/components/ui/separator";
import { DisclaimerEditor } from "@/features/console/components/disclaimer-editor";

export default function ConsoleDisclaimerPage() {
  const { t } = useTranslation();

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground uppercase">
          {t("console.disclaimer.page_title")}
        </h1>
        <p className="text-sm text-muted-foreground">
          {t("console.disclaimer.page_desc")}
        </p>
      </div>

      <Separator />

      <DisclaimerEditor />
    </div>
  );
}
