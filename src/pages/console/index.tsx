import { Navigate } from "react-router-dom";

/** Console entry redirection - defaults to statistics page */
export default function ConsolePage() {
  return <Navigate to="/console/statistics" replace />;
}
