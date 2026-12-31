import { Navigate, useLocation } from "react-router-dom";

export function LegacyAdminRedirect() {
  const { pathname, search, hash } = useLocation();
  const target = pathname.replace(/^\/admin(?=\/|$)/, "/console");
  return <Navigate to={`${target}${search}${hash}`} replace />;
}
