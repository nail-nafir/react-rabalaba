import { useState } from "react";
import { useTranslation } from "react-i18next";
import { InvitationsTable } from "@/features/console/components/invitations-table";
import { Separator } from "@/components/ui/separator";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AddInvitationDialog } from "@/features/console/components/add-invitation-dialog";

export default function ConsoleInvitationsPage() {
  const { t } = useTranslation();
  const [origin] = useState(() =>
    typeof window !== "undefined" ? window.location.origin : "",
  );

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground uppercase">
          {t("console.invitations.page_title")}
        </h1>
        <p className="text-sm text-muted-foreground">
          {t("console.invitations.page_desc")}
        </p>
      </div>

      <Separator />

      <div className="space-y-3">
        <div className="flex flex-row items-center justify-between gap-4">
          <div className="space-y-0.5">
            <h2 className="text-sm font-semibold text-foreground uppercase tracking-wider">
              {t("console.invitations.list_subtitle")}
            </h2>
            <p className="text-xs text-muted-foreground">
              {t("console.invitations.list_desc")}
            </p>
          </div>

          <AddInvitationDialog
            origin={origin}
            trigger={
              <Button
                size="lg"
                className="font-bold transition-all text-xs cursor-pointer items-center gap-1.5 tracking-tight shrink-0"
              >
                <Plus className="h-3.5 w-3.5" />
                <span className="sr-only sm:not-sr-only">{t("console.invitations.add_btn")}</span>
              </Button>
            }
          />
        </div>
        <div className="w-full">
          <InvitationsTable />
        </div>
      </div>
    </div>
  );
}
