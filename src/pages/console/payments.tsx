import { useTranslation } from "react-i18next";
import { Separator } from "@/components/ui/separator";
import { PaymentMethodsTable } from "@/features/console/components/payment-methods-table";

export default function ConsolePaymentsPage() {
  const { t } = useTranslation();

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground uppercase">
          {t("console.menu_payments")}
        </h1>
        <p className="text-sm text-muted-foreground">
          {t("console.payments.page_desc")}
        </p>
      </div>

      <Separator />

      <div className="w-full">
        <PaymentMethodsTable />
      </div>
    </div>
  );
}
