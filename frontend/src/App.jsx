import { Navigate, Route, Routes } from "react-router-dom";
import AccountState from "./pages/AccountState.jsx";
import AgreementDetail from "./pages/AgreementDetail.jsx";
import AgreementForm from "./pages/AgreementForm.jsx";
import Agreements from "./pages/Agreements.jsx";
import Dashboard from "./pages/Dashboard.jsx";
import ForgotPassword from "./pages/ForgotPassword.jsx";
import Help from "./pages/Help.jsx";
import LandingPage from "./pages/LandingPage.jsx";
import Login from "./pages/Login.jsx";
import Signup from "./pages/Signup.jsx";
import Monitoring from "./pages/Monitoring.jsx";
import NotFound from "./pages/NotFound.jsx";
import Notifications from "./pages/Notifications.jsx";
import PartnerDetail from "./pages/PartnerDetail.jsx";
import PartnerVerification from "./pages/PartnerVerification.jsx";
import Partners from "./pages/Partners.jsx";
import Reports from "./pages/Reports.jsx";
import Researchers from "./pages/Researchers.jsx";
import ResearcherHome from "./pages/ResearcherHome.jsx";
import RelationshipExceptions from "./pages/RelationshipExceptions.jsx";
import ClearanceRequests from "./pages/ClearanceRequests.jsx";
import Templates from "./pages/Templates.jsx";
import WorkflowQueue from "./pages/WorkflowQueue.jsx";
import Layout from "./components/Layout.jsx";
import ProtectedRoute from "./components/ProtectedRoute.jsx";
import PublicLayout from "./components/PublicLayout.jsx";
import RoleHomeRedirect from "./components/RoleHomeRedirect.jsx";
import RoleRoute from "./components/RoleRoute.jsx";
import { NotificationProvider } from "./context/NotificationContext.jsx";
import { ALL_ROLES, INTERNAL_ROLES } from "./lib/roles.js";
import ExecutiveOverview from "./pages/ExecutiveOverview.jsx";


const role = (roles, element) => <RoleRoute roles={roles}>{element}</RoleRoute>;
const agreementCreators = ["researcher"];
const reportRoles = ["linkages_admin", "director_linkages", "me", "dvc_rpe"];
const partnerViewers = ["linkages_admin", "director_linkages", "me", "dvc_rpe"];

export default function App() {
  return (
    <Routes>
      <Route element={<PublicLayout />}>
        <Route path="/" element={<LandingPage />} />
      </Route>

      <Route path="/login" element={<Login />} />
      <Route path="/signup" element={<Signup />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/verify-email" element={<AccountState type="verify-email" />} />
      <Route path="/pending-review" element={<AccountState type="pending-review" />} />
      <Route path="/suspended" element={<AccountState type="suspended" />} />
      <Route path="/password-reset-success" element={<AccountState type="password-reset-success" />} />

      <Route element={<ProtectedRoute><NotificationProvider><Layout /></NotificationProvider></ProtectedRoute>}>
        <Route path="/workspace" element={<RoleHomeRedirect />} />
        <Route path="/access-denied" element={<AccountState type="access-denied" />} />

        <Route path="/researcher" element={role(["researcher"], <ResearcherHome />)} />
        <Route path="/linkages/admin" element={role(["linkages_admin"], <Dashboard />)} />
        <Route path="/linkages/director" element={role(["director_linkages"], <Dashboard />)} />
        <Route path="/legal" element={role(["legal"], <Dashboard />)} />
        <Route path="/legal/queue" element={role(["legal"], <WorkflowQueue />)} />
        <Route path="/legal/:id" element={role(["legal"], <AgreementDetail defaultTab="corrections" />)} />
        <Route path="/executive" element={role(["dvc_rpe"], <ExecutiveOverview />)} />
        <Route path="/monitoring" element={role(["me", "linkages_admin", "director_linkages"], <Monitoring />)} />

        <Route path="/agreements" element={role(INTERNAL_ROLES, <Agreements />)} />
        <Route path="/agreements/new" element={role(agreementCreators, <AgreementForm />)} />
        <Route path="/agreements/:id" element={role(INTERNAL_ROLES, <AgreementDetail />)} />
        <Route path="/relationship-exceptions" element={role(["researcher", "linkages_admin", "director_linkages"], <RelationshipExceptions />)} />
        <Route path="/clearance-requests" element={role(["researcher", "linkages_admin", "director_linkages"], <ClearanceRequests />)} />
        <Route path="/partners" element={role(partnerViewers, <Partners />)} />
        <Route path="/partners/:id" element={role(partnerViewers, <PartnerDetail />)} />
        <Route path="/researchers" element={role(["linkages_admin", "director_linkages", "me"], <Researchers />)} />
        <Route path="/partners/:id/verify" element={role(["linkages_admin", "director_linkages"], <PartnerVerification />)} />
        <Route path="/notifications" element={role(ALL_ROLES, <Notifications />)} />
        <Route path="/reports" element={role(reportRoles, <Reports />)} />
        <Route path="/templates" element={role(["linkages_admin", "director_linkages"], <Templates />)} />
        <Route path="/help" element={role(ALL_ROLES, <Help />)} />
      </Route>

      <Route path="/home" element={<Navigate to="/" replace />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
