import type { ReactNode } from "react";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";

/** Bottom-pinned source attribution separated by a shadcn Separator. */
export function CardSourceFooter({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("mt-auto flex flex-col gap-2", className)}>
      <Separator />
      <p className="flex flex-wrap items-center gap-1 text-[11px] leading-relaxed text-muted-foreground">
        {children}
      </p>
    </div>
  );
}
