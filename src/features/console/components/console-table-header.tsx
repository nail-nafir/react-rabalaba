import { useEffect, useState } from "react";
import type { Column, RowData } from "@tanstack/react-table";
import type { DataTableFeatures } from "@/hooks/use-app-table";
import { useTranslation } from "react-i18next";
import { ArrowUp, ArrowDown, ArrowUpDown, RefreshCw, Loader2, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useDebounce } from "@/hooks/use-debounce";
import { cn } from "@/lib/utils";

interface ConsoleTableHeaderProps {
  title: string;
  count: string;
  isLoading: boolean;
  isRefreshing: boolean;
  onRefresh: () => void;
}

export function ConsoleTableHeader({
  title,
  count,
  isLoading,
  isRefreshing,
  onRefresh,
}: ConsoleTableHeaderProps) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-row items-center justify-between gap-4">
      <div className="flex items-center gap-2">
        <h2 className="text-sm font-semibold text-foreground uppercase tracking-wider">
          {title}
        </h2>
        <Button
          variant="link"
          size="icon"
          onClick={onRefresh}
          disabled={isRefreshing}
          title={t("journal.refresh")}
          aria-label={t("journal.refresh")}
          className="h-7 w-7 text-muted-foreground transition-colors flex items-center justify-center hover:text-primary hover:bg-muted cursor-pointer"
        >
          <RefreshCw
            className={cn("h-4 w-4", isRefreshing && "animate-spin")}
          />
        </Button>
      </div>

      <div className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest flex items-center gap-2 shrink-0">
        {isLoading ? (
          <Loader2 className="h-3 w-3 animate-spin" />
        ) : (
          <span>{count}</span>
        )}
      </div>
    </div>
  );
}

/** Keep keystrokes local so only a settled search updates the table. */
export function ConsoleTableSearch({
  placeholder,
  onSearch,
}: {
  placeholder: string;
  onSearch: (query: string) => void;
}) {
  const { t } = useTranslation();
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounce(search, 100);
  useEffect(() => onSearch(debouncedSearch), [debouncedSearch, onSearch]);

  return (
    <div className="relative flex-1 group">
      <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground group-focus-within:text-primary transition-colors" />
      <Input
        type="text"
        aria-label={placeholder}
        placeholder={placeholder}
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        className="pl-9 pr-9 text-sm placeholder:text-sm"
      />
      {search && (
        <button
          type="button"
          aria-label={t("common.clear_search")}
          onClick={() => setSearch("")}
          className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}

function SortIcon<T extends RowData>({ column }: { column: Column<DataTableFeatures, T, unknown> }) {
  const isSorted = column.getIsSorted();
  if (isSorted === "asc")
    return <ArrowUp className="h-3.5 w-3.5 text-primary" />;
  if (isSorted === "desc")
    return <ArrowDown className="h-3.5 w-3.5 text-primary" />;
  return <ArrowUpDown className="h-3.5 w-3.5 opacity-50" />;
}

export function SortButton<T extends RowData>({
  label,
  column,
}: {
  label: string;
  column: Column<DataTableFeatures, T, unknown>;
}) {
  return (
    <Button
      variant="link"
      onClick={() => column.toggleSorting()}
      className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-primary transition-colors p-0 hover:no-underline h-auto"
    >
      {label} <SortIcon column={column} />
    </Button>
  );
}
