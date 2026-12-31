import { lazy } from "react";

export const LandingPage = lazy(() => import("@/pages/landing"));
export const TerminalPage = lazy(() => import("@/pages/terminal"));
export const CalculatorPage = lazy(() => import("@/pages/calculator"));
export const CalendarPage = lazy(() => import("@/pages/calendar"));
export const LearnPage = lazy(() => import("@/pages/learn"));
export const SubscriptionPage = lazy(() => import("@/pages/subscription"));
export const ConsolePage = lazy(() => import("@/pages/console"));
export const ConsoleAssetsPage = lazy(() => import("@/pages/console/assets"));
export const ConsoleUsersPage = lazy(() => import("@/pages/console/users"));
export const ConsoleCodesPage = lazy(() => import("@/pages/console/codes"));
export const ConsoleInvitationsPage = lazy(
  () => import("@/pages/console/invitations"),
);
export const ConsoleTestimonialsPage = lazy(
  () => import("@/pages/console/testimonials"),
);
export const ConsolePlansPage = lazy(() => import("@/pages/console/plans"));
export const ConsolePaymentsPage = lazy(
  () => import("@/pages/console/payments"),
);
export const ConsoleDisclaimerPage = lazy(
  () => import("@/pages/console/disclaimer"),
);
export const ConsoleSettingsPage = lazy(
  () => import("@/pages/console/settings"),
);
export const InvitePage = lazy(() => import("@/pages/invite"));
export const ConsoleStatisticsPage = lazy(
  () => import("@/pages/console/statistics"),
);
export const LoginPage = lazy(() => import("@/pages/login"));
export const RegisterPage = lazy(() => import("@/pages/register"));
export const AuthCallbackPage = lazy(() => import("@/pages/auth-callback"));
export const NotFoundPage = lazy(() => import("@/pages/not-found"));
