import { useState, type CSSProperties, type MouseEvent } from "react";
import { useTranslation } from "react-i18next";
import { Navigate, Outlet, useLocation, Link } from "react-router-dom";
import { useAuth } from "@/features/auth/hooks/use-auth";
import { usePremiumAccess } from "@/features/auth/hooks/use-premium-access";
import { PageLoader } from "@/components/shared/page-loader";
import { ActionButtonContent } from "@/components/shared/action-button-content";
import { useTheme } from "@/components/theme-provider";
import { cn } from "@/lib/utils";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
  SidebarInset,
} from "@/components/ui/sidebar";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";

import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { Button, buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Avatar,
  AvatarBadge,
  AvatarFallback,
  AvatarImage,
} from "@/components/ui/avatar";
import { resolveConsoleAccountProfile } from "@/features/console/model/console-settings-model";

import { Separator } from "@/components/ui/separator";
import { toast } from "sonner";
import {
  Radio,
  Database,
  Users,
  ArrowLeft,
  Sun,
  Moon,
  Laptop,
  Languages,
  LogOut,
  PanelLeft,
  LineChart,
  ShieldAlert,
  KeyRound,
  Crown,
  Wallet,
  Mail,
  MessageSquareQuote,
  Settings,
} from "lucide-react";

const LANGUAGES = [
  { value: "id", label: "Indonesia" },
  { value: "en", label: "English" },
] as const;

export function ConsoleLayout() {
  const { t, i18n } = useTranslation();
  const { ready, isAuthenticated, user, signOut } = useAuth();
  const { isAdmin, isOwner, isLoading } = usePremiumAccess();
  const { theme, setTheme } = useTheme();
  const location = useLocation();
  const currentLang = i18n.language.split("-")[0];
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const handleLogout = async (): Promise<boolean> => {
    try {
      const { error } = await signOut();
      if (error) throw error;
      toast.success(t("toasts.auth.logout_success"));
      return true;
    } catch {
      toast.error(t("toasts.auth.logout_error"));
      return false;
    }
  };
  const handleLogoutAction = async (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    if (isLoggingOut) return;
    setIsLoggingOut(true);
    try {
      if (await handleLogout()) setLogoutOpen(false);
    } finally {
      setIsLoggingOut(false);
    }
  };

  // Gated: wait for auth & profile hydration
  if (!ready || isLoading) {
    return <PageLoader trigger />;
  }

  if (!isAuthenticated || !isAdmin) {
    return <Navigate to="/" replace />;
  }

  const consoleTitle = isOwner
    ? t("console.users_role_owner")
    : t("console.users_role_admin");
  const account = resolveConsoleAccountProfile(user);
  const roleBadgeClass = isOwner
    ? "bg-primary/15 border-primary/30 text-primary"
    : "bg-amber-500/15 border-amber-500/30 text-amber-400";
  const roleBadgeLabel = t(
    isOwner ? "console.users_role_owner" : "console.users_role_admin",
  );

  const overviewItem = {
    to: "/console/statistics",
    label: t("console.menu_summary"),
    icon: LineChart,
  };

  const managementItems = [
    {
      to: "/console/users",
      label: t("console.menu_users"),
      icon: Users,
    },
    {
      to: "/console/assets",
      label: t("console.menu_assets"),
      icon: Database,
    },
    {
      to: "/console/testimonials",
      label: t("console.menu_testimonials"),
      icon: MessageSquareQuote,
    },
    {
      to: "/console/codes",
      label: t("console.menu_codes"),
      icon: KeyRound,
    },
    {
      to: "/console/invitations",
      label: t("console.menu_invitations"),
      icon: Mail,
    },
    {
      to: "/console/plans",
      label: t("console.menu_plans"),
      icon: Crown,
    },
    {
      to: "/console/payments",
      label: t("console.menu_payments"),
      icon: Wallet,
    },
  ];

  const systemItems = [
    {
      to: "/console/disclaimer",
      label: t("console.menu_disclaimer"),
      icon: ShieldAlert,
    },
    {
      to: "/console/settings",
      label: t("console.menu_settings"),
      icon: Settings,
    },
  ];

  const themeItems = [
    { value: "light", label: t("common.theme_light") },
    { value: "dark", label: t("common.theme_dark") },
    { value: "system", label: t("common.theme_system") },
  ] as const;

  // Breadcrumb resolve: determine parent group and child page label based on route.
  const isStatistics = location.pathname.startsWith("/console/statistics");
  const activeSystemItem = systemItems.find((item) =>
    location.pathname.startsWith(item.to),
  );
  const activeManagementItem = managementItems.find((item) =>
    location.pathname.startsWith(item.to),
  );
  const parentLabel = isStatistics
    ? t("console.nav_group_overview")
    : activeSystemItem
      ? t("console.nav_group_system")
      : t("console.nav_group_management");

  const currentLabel = isStatistics
    ? t("console.menu_summary")
    : (activeSystemItem?.label ??
        activeManagementItem?.label ??
        t("console.console_label"));

  return (
    <>
      {/* Top progress bar on route change — same primary loader as the public
          layout, which the admin shell was missing. */}
      <PageLoader />
      <AlertDialog
        open={logoutOpen}
        onOpenChange={(nextOpen) => {
          if (!isLoggingOut) setLogoutOpen(nextOpen);
        }}
      >
        <SidebarProvider
          className="h-svh overflow-hidden"
          style={{ "--sidebar-width": "17rem" } as CSSProperties}
        >
          {/* Floating Sidebar (collapses to an icon rail) */}
          <Sidebar variant="floating" collapsible="icon">
            {/* Brand */}
            <SidebarHeader className="h-16 border-b border-sidebar-border pb-2">
              <SidebarMenu>
                <SidebarMenuItem>
                  <SidebarMenuButton
                    size="lg"
                    asChild
                    tooltip={consoleTitle}
                    className="group/brand gap-2.5 hover:bg-transparent"
                  >
                    <Link to="/terminal">
                      <div className="relative flex aspect-square size-8 shrink-0 items-center justify-center rounded-lg bg-linear-to-br from-primary via-primary/80 to-primary/60 text-primary-foreground shadow-lg shadow-primary/20 transition-all duration-300 group-hover/brand:scale-110 group-hover/brand:shadow-primary/30">
                        <Radio className="size-4 relative z-10" />
                        <div className="absolute inset-0 rounded-lg border border-white/20 z-0" />
                      </div>
                      <div className="flex flex-col -space-y-0.5 leading-none">
                        <span className="text-[13px] font-black tracking-tighter uppercase text-foreground leading-none">
                          Raba<span className="text-primary">Laba</span>
                        </span>
                        <span className="text-[7px] font-bold tracking-[0.2em] uppercase text-muted-foreground mt-1 leading-none">
                          {t("console.console_label")}
                        </span>
                      </div>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              </SidebarMenu>
            </SidebarHeader>

            {/* Navigation Links */}
            <SidebarContent className="py-2 flex flex-col gap-2">
              {/* Overview / Stats Group */}
              <SidebarGroup>
                <SidebarGroupLabel className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  {t("console.nav_group_overview")}
                </SidebarGroupLabel>
                <SidebarGroupContent className="mt-1">
                  <SidebarMenu>
                    <SidebarMenuItem>
                      <SidebarMenuButton
                        asChild
                        isActive={location.pathname.startsWith(overviewItem.to)}
                        tooltip={overviewItem.label}
                        className={cn(
                          "gap-3 text-sm font-medium transition-all duration-200 cursor-pointer",
                          location.pathname.startsWith(overviewItem.to)
                            ? "bg-primary text-primary-foreground font-bold shadow-md shadow-primary/10 hover:bg-primary hover:text-primary-foreground data-active:bg-primary data-active:text-primary-foreground"
                            : "text-muted-foreground hover:text-foreground",
                        )}
                      >
                        <Link to={overviewItem.to}>
                          <overviewItem.icon className="size-4 shrink-0" />
                          <span>{overviewItem.label}</span>
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  </SidebarMenu>
                </SidebarGroupContent>
              </SidebarGroup>

              {/* Management Group */}
              <SidebarGroup>
                <SidebarGroupLabel className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  {t("console.nav_group_management")}
                </SidebarGroupLabel>
                <SidebarGroupContent className="mt-1">
                  <SidebarMenu className="gap-1">
                    {managementItems.map((item) => {
                      const isActive = location.pathname.startsWith(item.to);
                      return (
                        <SidebarMenuItem key={item.to}>
                          <SidebarMenuButton
                            asChild
                            isActive={isActive}
                            tooltip={item.label}
                            className={cn(
                              "gap-3 text-sm font-medium transition-all duration-200 cursor-pointer",
                              isActive
                                ? "bg-primary text-primary-foreground font-bold shadow-md shadow-primary/10 hover:bg-primary hover:text-primary-foreground data-active:bg-primary data-active:text-primary-foreground"
                                : "text-muted-foreground hover:text-foreground",
                            )}
                          >
                            <Link to={item.to}>
                              <item.icon className="size-4 shrink-0" />
                              <span>{item.label}</span>
                            </Link>
                          </SidebarMenuButton>
                        </SidebarMenuItem>
                      );
                    })}
                  </SidebarMenu>
                </SidebarGroupContent>
              </SidebarGroup>
              {/* System Group */}
              <SidebarGroup>
                <SidebarGroupLabel className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  {t("console.nav_group_system")}
                </SidebarGroupLabel>
                <SidebarGroupContent className="mt-1">
                  <SidebarMenu className="gap-1">
                    {systemItems.map((item) => {
                      const isActive = location.pathname.startsWith(item.to);
                      return (
                        <SidebarMenuItem key={item.to}>
                          <SidebarMenuButton
                            asChild
                            isActive={isActive}
                            tooltip={item.label}
                            className={cn(
                              "gap-3 text-sm font-medium transition-all duration-200 cursor-pointer",
                              isActive
                                ? "bg-primary text-primary-foreground font-bold shadow-md shadow-primary/10 hover:bg-primary hover:text-primary-foreground data-active:bg-primary data-active:text-primary-foreground"
                                : "text-muted-foreground hover:text-foreground",
                            )}
                          >
                            <Link to={item.to}>
                              <item.icon className="size-4 shrink-0" />
                              <span>{item.label}</span>
                            </Link>
                          </SidebarMenuButton>
                        </SidebarMenuItem>
                      );
                    })}
                  </SidebarMenu>
                </SidebarGroupContent>
              </SidebarGroup>
            </SidebarContent>

            {/* Footer with account profile + quick logout */}
            <SidebarFooter className="border-t border-sidebar-border">
              <SidebarMenu>
                <SidebarMenuItem className="flex items-center gap-1.5 group-data-[collapsible=icon]:justify-center">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <SidebarMenuButton
                        size="lg"
                        tooltip={`${consoleTitle} · ${account.displayName}`}
                        className="flex-1 min-w-0 group-data-[collapsible=icon]:flex-none gap-2.5 data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground cursor-pointer"
                      >
                        <Avatar className="shrink-0">
                          {account.avatarUrl && (
                            <AvatarImage
                              src={account.avatarUrl}
                              alt={account.displayName}
                              referrerPolicy="no-referrer"
                            />
                          )}
                          <AvatarFallback className="bg-primary/15 text-primary text-xs font-bold">
                            {account.initials}
                          </AvatarFallback>
                          <AvatarBadge className="bg-emerald-500 ring-sidebar" />
                        </Avatar>
                        <div className="flex flex-col text-left min-w-0 flex-1 leading-tight">
                          <span className="text-[11px] font-medium text-muted-foreground truncate">
                            {consoleTitle}
                          </span>
                          <span className="text-xs font-bold text-foreground truncate">
                            {account.displayName}
                          </span>
                        </div>
                      </SidebarMenuButton>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                      className="w-60 text-foreground"
                      align="start"
                      side="top"
                      sideOffset={8}
                    >
                      <DropdownMenuGroup>
                        <DropdownMenuLabel className="flex items-center gap-2.5 font-normal">
                          <Avatar size="sm" className="shrink-0">
                            {account.avatarUrl && (
                              <AvatarImage
                                src={account.avatarUrl}
                                alt={account.displayName}
                                referrerPolicy="no-referrer"
                              />
                            )}
                            <AvatarFallback className="bg-primary/15 text-primary text-[10px] font-bold">
                              {account.initials}
                            </AvatarFallback>
                          </Avatar>
                          <div className="flex flex-col min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate text-xs font-semibold text-foreground">
                                {account.displayName}
                              </span>
                              <Badge
                                variant="outline"
                                className={cn(
                                  "font-bold tracking-wider uppercase text-[10px] rounded-md shrink-0",
                                  roleBadgeClass,
                                )}
                              >
                                {roleBadgeLabel}
                              </Badge>
                            </div>
                            {account.email && (
                              <span className="truncate text-xs text-muted-foreground">
                                {account.email}
                              </span>
                            )}
                          </div>
                        </DropdownMenuLabel>
                      </DropdownMenuGroup>
                      <DropdownMenuSeparator />
                      <DropdownMenuGroup>
                        <DropdownMenuItem
                          variant="destructive"
                          className="text-xs cursor-pointer"
                          onSelect={() => setLogoutOpen(true)}
                        >
                          <LogOut className="size-4 mr-2" aria-hidden="true" />
                          {t("auth.logout_btn")}
                        </DropdownMenuItem>
                      </DropdownMenuGroup>
                    </DropdownMenuContent>
                  </DropdownMenu>

                  <AlertDialogTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon-sm"
                      aria-label={t("auth.logout_btn")}
                      title={t("auth.logout_btn")}
                      className="size-8 shrink-0 rounded-lg border-sidebar-border bg-card/70 text-destructive hover:bg-destructive/10 hover:text-destructive hover:border-destructive/30 cursor-pointer group-data-[collapsible=icon]:hidden"
                    >
                      <LogOut className="size-3.5" aria-hidden="true" />
                    </Button>
                  </AlertDialogTrigger>
                </SidebarMenuItem>
              </SidebarMenu>
            </SidebarFooter>

            <SidebarRail />
          </Sidebar>

          {/* Main Content Area */}
          <SidebarInset className="flex flex-col min-w-0 overflow-hidden bg-background">
            {/* Dashboard Header Bar */}
            <header className="h-18 border-b border-border flex items-center gap-4 px-4 sm:px-6 shrink-0 bg-card/20 backdrop-blur-xs">
              <SidebarTrigger className="cursor-pointer">
                <PanelLeft className="h-4 w-4" />
              </SidebarTrigger>
              <Separator
                orientation="vertical"
                className="h-6 data-vertical:self-center"
              />
              <Breadcrumb>
                <BreadcrumbList>
                  <BreadcrumbItem className="hidden sm:block">
                    <span className="text-xs font-semibold tracking-wider uppercase text-muted-foreground">
                      {parentLabel}
                    </span>
                  </BreadcrumbItem>
                  <BreadcrumbSeparator className="hidden sm:block" />
                  <BreadcrumbItem>
                    <BreadcrumbPage className="text-xs font-bold text-foreground tracking-wider uppercase">
                      {currentLabel}
                    </BreadcrumbPage>
                  </BreadcrumbItem>
                </BreadcrumbList>
              </Breadcrumb>

              {/* Right Side Controls: Language, Theme & User Switchers */}
              <div className="ml-auto flex items-center gap-2">
                {/* Back to Terminal Button */}
                <Link
                  to="/terminal"
                  className={cn(
                    buttonVariants({ variant: "ghost", size: "sm" }),
                    "text-xs cursor-pointer flex items-center justify-center gap-1.5 text-muted-foreground hover:text-foreground h-8 w-8 md:w-auto md:px-3 rounded-lg",
                  )}
                >
                  <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
                  <span className="sr-only md:not-sr-only">
                    {t("console.back_to_terminal")}
                  </span>
                </Link>

                <Separator
                  orientation="vertical"
                  className="h-6 data-vertical:self-center"
                />

                {/* Language Selector Dropdown */}
                <Select
                  value={currentLang}
                  onValueChange={(nextValue) => {
                    if (nextValue !== null) void i18n.changeLanguage(nextValue);
                  }}
                >
                  <SelectTrigger aria-label={t("common.language")} className="w-8 sm:w-fit uppercase tracking-wider text-[10px] h-8 bg-card border-input hover:bg-accent cursor-pointer p-0 sm:pl-2.5 sm:pr-2 justify-center sm:justify-between gap-1 rounded-lg [&>svg:last-child]:hidden sm:[&>svg:last-child]:block">
                    <Languages className="h-3.5 w-3.5 text-muted-foreground mr-0 sm:mr-1" />
                    <span className="hidden sm:inline">
                      <SelectValue />
                    </span>
                  </SelectTrigger>
                  <SelectContent position="popper" align="end" className="p-0.5">
                    <SelectGroup>
                      {LANGUAGES.map((lang) => (
                        <SelectItem
                          key={lang.value}
                          value={lang.value}
                          className="uppercase tracking-wider text-[10px] cursor-pointer"
                        >
                          {lang.label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>

                {/* Theme Selector Dropdown */}
                <Select
                  value={theme}
                  onValueChange={(nextValue) => {
                    if (nextValue !== null) {
                      setTheme(nextValue as "light" | "dark" | "system");
                    }
                  }}
                >
                  <SelectTrigger aria-label={t("common.theme")} className="w-8 sm:w-fit uppercase tracking-wider text-[10px] h-8 bg-card border-input hover:bg-accent cursor-pointer p-0 sm:pl-2.5 sm:pr-2 justify-center sm:justify-between gap-1 rounded-lg [&>svg:last-child]:hidden sm:[&>svg:last-child]:block">
                    {theme === "dark" ? (
                      <Moon className="h-3.5 w-3.5 text-muted-foreground mr-0 sm:mr-1" />
                    ) : theme === "light" ? (
                      <Sun className="h-3.5 w-3.5 text-muted-foreground mr-0 sm:mr-1" />
                    ) : (
                      <Laptop className="h-3.5 w-3.5 text-muted-foreground mr-0 sm:mr-1" />
                    )}
                    <span className="hidden sm:inline">
                      <SelectValue />
                    </span>
                  </SelectTrigger>
                  <SelectContent position="popper" align="end" className="p-0.5">
                    <SelectGroup>
                      {themeItems.map((item) => (
                        <SelectItem
                          key={item.value}
                          value={item.value}
                          className="uppercase tracking-wider text-[10px] cursor-pointer"
                        >
                          {item.label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </div>
            </header>

            {/* Page Content Scrollport */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
              <div className="max-w-7xl mx-auto w-full">
                <Outlet key={user?.id} />
              </div>
            </div>
          </SidebarInset>
        </SidebarProvider>

        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogMedia className="bg-destructive/10 text-destructive dark:bg-destructive/20 dark:text-destructive">
              <LogOut />
            </AlertDialogMedia>
            <AlertDialogTitle>
              {t("auth.logout_confirm_title")}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t("auth.logout_confirm_desc")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isLoggingOut}>
              {t("common.cancel")}
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={isLoggingOut}
              aria-busy={isLoggingOut}
              onClick={handleLogoutAction}
            >
              <ActionButtonContent
                label={t("common.actions.logout")}
                pending={isLoggingOut}
              />
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
