import { createBrowserRouter, Navigate } from "react-router-dom";
import { Suspense, type ReactNode } from "react";
import { RootLayout } from "@/app/layouts/root-layout";
import { AuthLayout } from "@/app/layouts/auth-layout";
import { ConsoleLayout } from "@/app/layouts/console-layout";
import { ErrorBoundary } from "@/components/shared/error-boundary";
import { PageLoader } from "@/components/shared/page-loader";
import { LegacyAdminRedirect } from "@/app/router/legacy-admin-redirect";
import {
  AuthCallbackPage,
  CalculatorPage,
  CalendarPage,
  ConsoleAssetsPage,
  ConsoleCodesPage,
  ConsoleDisclaimerPage,
  ConsoleInvitationsPage,
  ConsolePage,
  ConsolePaymentsPage,
  ConsolePlansPage,
  ConsoleSettingsPage,
  ConsoleStatisticsPage,
  ConsoleTestimonialsPage,
  ConsoleUsersPage,
  InvitePage,
  LandingPage,
  LearnPage,
  LoginPage,
  NotFoundPage,
  RegisterPage,
  SubscriptionPage,
  TerminalPage,
} from "@/app/router/lazy-pages";

function lazyRoute(page: ReactNode) {
  return (
    <ErrorBoundary>
      <Suspense fallback={<PageLoader trigger />}>{page}</Suspense>
    </ErrorBoundary>
  );
}

export const router = createBrowserRouter([
  {
    element: <RootLayout />,
    children: [
      {
        index: true,
        element: lazyRoute(<LandingPage />),
      },
      {
        path: "/terminal",
        element: lazyRoute(<TerminalPage />),
      },
      {
        path: "/terminal/market",
        element: lazyRoute(<TerminalPage />),
      },
      {
        path: "/terminal/journal",
        element: lazyRoute(<TerminalPage />),
      },
      {
        path: "/calculator",
        element: lazyRoute(<CalculatorPage />),
      },
      {
        path: "/calendar",
        element: lazyRoute(<CalendarPage />),
      },
      {
        path: "/learn",
        element: lazyRoute(<LearnPage />),
      },
      {
        path: "/learn/patterns",
        element: lazyRoute(<LearnPage />),
      },
      {
        path: "/learn/strategies",
        element: lazyRoute(<LearnPage />),
      },
      {
        path: "/learn/quiz",
        element: lazyRoute(<LearnPage />),
      },
      {
        path: "/subscription",
        element: lazyRoute(<SubscriptionPage />),
      },
      {
        path: "/invite/:code",
        element: lazyRoute(<InvitePage />),
      },
    ],
  },
  {
    path: "/console",
    element: (
      <ErrorBoundary>
        <ConsoleLayout />
      </ErrorBoundary>
    ),
    children: [
      {
        index: true,
        element: lazyRoute(<ConsolePage />),
      },
      {
        path: "assets",
        element: lazyRoute(<ConsoleAssetsPage />),
      },
      {
        path: "users",
        element: lazyRoute(<ConsoleUsersPage />),
      },
      {
        path: "codes",
        element: lazyRoute(<ConsoleCodesPage />),
      },
      {
        path: "billing",
        element: <Navigate to="/console/codes" replace />,
      },
      {
        path: "plans",
        element: lazyRoute(<ConsolePlansPage />),
      },
      {
        path: "payments",
        element: lazyRoute(<ConsolePaymentsPage />),
      },
      {
        path: "disclaimer",
        element: lazyRoute(<ConsoleDisclaimerPage />),
      },
      {
        path: "settings",
        element: lazyRoute(<ConsoleSettingsPage />),
      },
      {
        path: "invitations",
        element: lazyRoute(<ConsoleInvitationsPage />),
      },
      {
        path: "testimonials",
        element: lazyRoute(<ConsoleTestimonialsPage />),
      },
      {
        path: "statistics",
        element: lazyRoute(<ConsoleStatisticsPage />),
      },
    ],
  },
  {
    path: "/admin",
    element: <LegacyAdminRedirect />,
  },
  {
    path: "/admin/*",
    element: <LegacyAdminRedirect />,
  },
  {
    element: <AuthLayout />,
    children: [
      {
        path: "/login",
        element: lazyRoute(<LoginPage />),
      },
      {
        path: "/register",
        element: lazyRoute(<RegisterPage />),
      },
    ],
  },
  {
    // OAuth landing — standalone, no layout (it's just a full-screen loader).
    path: "/auth/callback",
    element: lazyRoute(<AuthCallbackPage />),
  },
  {
    path: "*",
    element: lazyRoute(<NotFoundPage />),
  },
]);
