import Link from "next/link";
import { Table, type TableColumn } from "@/shared/ui/Table";
import { Badge } from "@/shared/ui/Badge";
import { formatCurrency, formatDate } from "@/shared/format";
import { BUILD_PACKAGE_STATUS_LABELS, BUILD_PACKAGE_STATUS_TONE, PAYMENT_STATUS_LABELS, PAYMENT_STATUS_TONE } from "./labels";
import { BUILD_TIER_INFO } from "@/modules/assessments/buildTiers";
import type { BuildPackageListRow } from "./types";

export function BuildPackageListTable({ rows, showOrgColumn = true, partial }: { rows: BuildPackageListRow[]; showOrgColumn?: boolean; partial?: boolean }) {
  const columns: TableColumn<BuildPackageListRow>[] = [
    {
      key: "tier",
      header: "Build Package", sort: (row) => BUILD_TIER_INFO[row.tier].label,
      render: (row) => (
        <Link href={`/build-packages/${row.id}`} className="font-medium text-[var(--text)] hover:text-[var(--accent-text)]">
          {BUILD_TIER_INFO[row.tier].label}
        </Link>
      ),
    },
    ...(showOrgColumn
      ? [
          {
            key: "orgName",
            header: "Organization", sort: (row: BuildPackageListRow) => row.orgName,
            render: (row: BuildPackageListRow) => (
              <Link href={`/organizations/${row.org_id}`} className="text-[var(--muted)] hover:text-[var(--text)]">
                {row.orgName}
              </Link>
            ),
          } as TableColumn<BuildPackageListRow>,
        ]
      : []),
    { key: "status", header: "Status", sort: (row) => BUILD_PACKAGE_STATUS_LABELS[row.status], render: (row) => <Badge tone={BUILD_PACKAGE_STATUS_TONE[row.status]}>{BUILD_PACKAGE_STATUS_LABELS[row.status]}</Badge> },
    { key: "price", header: "Price", sort: (row) => row.price, align: "right", render: (row) => formatCurrency(row.price) },
    {
      key: "paymentStatus",
      header: "Payment", sort: (row) => PAYMENT_STATUS_LABELS[row.paymentStatus],
      render: (row) => <Badge tone={PAYMENT_STATUS_TONE[row.paymentStatus]}>{PAYMENT_STATUS_LABELS[row.paymentStatus]}</Badge>,
    },
    { key: "target_completion_date", header: "Target Completion", sort: (row) => row.target_completion_date, render: (row) => formatDate(row.target_completion_date) },
    { key: "handover_date", header: "Handover", sort: (row) => row.handover_date, render: (row) => formatDate(row.handover_date) },
  ];

  return <Table columns={columns} rows={rows} partial={partial} />;
}
