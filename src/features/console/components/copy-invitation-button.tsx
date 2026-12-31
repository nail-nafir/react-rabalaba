import { Copy } from "lucide-react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

export function CopyInvitationButton({ url }: { url: string }) {
  const { t } = useTranslation();
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      toast.success(t("toasts.invitation.link_copied"));
    } catch {
      toast.error(t("toasts.invitation.copy_error"));
    }
  };

  return (
    <Button
      type="button"
      variant="link"
      size="icon"
      title={t("console.invitations.copy_link")}
      onClick={copy}
      className="h-7 w-7 shrink-0 text-muted-foreground hover:text-primary hover:bg-muted"
    >
      <Copy className="h-4 w-4" />
    </Button>
  );
}
