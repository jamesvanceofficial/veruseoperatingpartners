import type { PipelineStage } from "@/modules/opportunities/labels";
import type { StatusReason } from "@/modules/opportunities/status";
import type { OrganizationType, OrganizationStatus, HealthStatus } from "./labels";

export type Organization = {
  id: string;
  name: string;
  type: OrganizationType;
  status: OrganizationStatus;
  industry: string | null;
  website: string | null;
  phone: string | null;
  primary_address: string | null;
  employee_count_estimate: number | null;
  annual_revenue_estimate: number | null;
  location_count: number | null;
  source: string | null;
  /** What they answered on a form. */
  business_role: string | null;
  team_size: string | null;
  referred_by_org_id: string | null;
  assigned_owner: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  /** A made-up company for screenshots: left out of every count. */
  is_demo: boolean;
};

export type OrganizationListRow = {
  id: string;
  name: string;
  type: OrganizationType;
  status: OrganizationStatus;
  isDemo: boolean;
  industry: string | null;
  ownerName: string | null;
  latestScore: number | null;
  latestBand: string | null;
  healthStatus: HealthStatus | null;
  /** Where it stands in the pipeline, and why when that needs a reason. */
  stage: PipelineStage | null;
  reason: StatusReason | null;
};

export type OrganizationOverview = {
  org: Organization;
  ownerName: string | null;
  referredByName: string | null;
  latestAssessment: { score: number | null; band: string | null; completedAt: string | null } | null;
  healthStatus: HealthStatus | null;
  healthPeriod: string | null;
};

export type Contact = {
  id: string;
  org_id: string;
  full_name: string;
  title: string | null;
  contact_role: string | null;
  email: string | null;
  phone: string | null;
  is_primary: boolean;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

export type StaffOption = { id: string; full_name: string | null; email: string | null };
export type OrgOption = { id: string; name: string };
