import { NextResponse } from "next/server";
import { connection } from "next/server";
import { ApiError, apiFailure } from "@/lib/api/http";
import { requestQuery } from "@/lib/api/route";
import { requireApiAccess } from "@/lib/auth/session";
import { paymentLabels } from "@/lib/billing/model";
import { orderTypeLabels } from "@/lib/orders/model";
import { buildCsv, csvFilename, csvInr } from "@/lib/reports/csv";
import { exportReportQuerySchema } from "@/lib/reports/model";
import {
  getCancellationReport,
  getCategorySalesReport,
  getItemSalesReport,
  getPaymentReport,
  getSalesReport,
  getTaxAndDiscountReport,
} from "@/lib/reports/service";

const maxExportRows = 10_000;

function checkExportSize(total: number) {
  if (total > maxExportRows) {
    throw new ApiError(
      422,
      "EXPORT_TOO_LARGE",
      "This report exceeds 10,000 rows. Narrow the date range or filters, then export again.",
    );
  }
}

function formatExportTime(iso: string, timeZone: string) {
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone,
  }).format(new Date(iso));
}

export async function GET(request: Request) {
  await connection();
  try {
    await requireApiAccess(["ADMIN"]);
    const query = requestQuery(request, exportReportQuerySchema);
    let csv = "";
    let startDate = query.startDate ?? "";
    let endDate = query.endDate ?? "";

    if (query.type === "daily") {
      const report = await getSalesReport({
        startDate: query.startDate,
        endDate: query.endDate,
        sortOrder: query.sortOrder,
        page: 1,
        pageSize: 366,
      });
      startDate = report.period.startDate;
      endDate = report.period.endDate;
      checkExportSize(report.total);
      csv = buildCsv(
        [
          "Date",
          "Completed Orders",
          "Pre-tax Sales (INR)",
          "Discounts (INR)",
          "Tax (INR)",
          "Packaging (INR)",
          "Delivery (INR)",
          "Round-off (INR)",
          "Total Sales (INR)",
          "Average Bill (INR)",
        ],
        report.rows.map((row) => [
          row.businessDate,
          row.completedOrders,
          csvInr(row.preTaxSalesPaise),
          csvInr(row.discountPaise),
          csvInr(row.taxPaise),
          csvInr(row.packagingPaise),
          csvInr(row.deliveryPaise),
          csvInr(row.roundOffPaise),
          csvInr(row.totalSalesPaise),
          csvInr(row.averageBillPaise),
        ]),
      );
    } else if (query.type === "items") {
      const sortBy =
        query.sortBy === "quantitySold" || query.sortBy === "itemName"
          ? query.sortBy
          : "salesPaise";
      const report = await getItemSalesReport({
        startDate: query.startDate,
        endDate: query.endDate,
        search: query.search,
        categoryId: query.categoryId,
        sortBy,
        sortOrder: query.sortOrder,
        page: 1,
        pageSize: maxExportRows,
      });
      checkExportSize(report.total);
      startDate = report.period.startDate;
      endDate = report.period.endDate;
      csv = buildCsv(
        [
          "Item Name",
          "Item Code",
          "Category",
          "Quantity Sold",
          "Discount (INR)",
          "Taxable Amount (INR)",
          "Tax (INR)",
          "Item Sales (INR)",
        ],
        report.rows.map((row) => [
          row.itemName,
          row.itemCode,
          row.categoryName,
          row.quantitySold,
          csvInr(row.discountPaise),
          csvInr(row.taxablePaise),
          csvInr(row.taxPaise),
          csvInr(row.salesPaise),
        ]),
      );
    } else if (query.type === "categories") {
      const sortBy =
        query.sortBy === "quantitySold" || query.sortBy === "categoryName"
          ? query.sortBy
          : "salesPaise";
      const report = await getCategorySalesReport({
        startDate: query.startDate,
        endDate: query.endDate,
        sortBy,
        sortOrder: query.sortOrder,
      });
      checkExportSize(report.rows.length);
      startDate = report.period.startDate;
      endDate = report.period.endDate;
      csv = buildCsv(
        [
          "Category",
          "Distinct Sold Items",
          "Quantity Sold",
          "Taxable (INR)",
          "Tax (INR)",
          "Category Sales (INR)",
          "Share (%)",
        ],
        report.rows.map((row) => [
          row.categoryName,
          row.distinctItems,
          row.quantitySold,
          csvInr(row.taxablePaise),
          csvInr(row.taxPaise),
          csvInr(row.salesPaise),
          (row.percentageBps / 100).toFixed(2),
        ]),
      );
    } else if (query.type === "payments") {
      const report = await getPaymentReport({
        startDate: query.startDate,
        endDate: query.endDate,
        paymentMethod: query.paymentMethod,
        page: 1,
        pageSize: maxExportRows,
      });
      checkExportSize(report.total);
      startDate = report.period.startDate;
      endDate = report.period.endDate;
      csv = buildCsv(
        [
          "Recorded At",
          "Invoice Number",
          "Order Number",
          "Method",
          "Applied Amount (INR)",
          "Cash Received (INR)",
          "Change Returned (INR)",
          "Reference",
          "Recorded By",
        ],
        report.rows.map((row) => [
          formatExportTime(row.recordedAt, report.period.timezone),
          row.invoiceNumber,
          row.orderNumber,
          paymentLabels[row.method],
          csvInr(row.amountPaise),
          row.cashTenderedPaise === null ? "" : csvInr(row.cashTenderedPaise),
          row.changePaise === null ? "" : csvInr(row.changePaise),
          row.reference ?? "",
          row.recordedByName ?? "",
        ]),
      );
    } else if (query.type === "taxes") {
      const report = await getTaxAndDiscountReport({
        startDate: query.startDate,
        endDate: query.endDate,
      });
      checkExportSize(report.rows.length);
      startDate = report.period.startDate;
      endDate = report.period.endDate;
      csv = buildCsv(
        [
          "Tax Treatment",
          "Rate (%)",
          "Taxable Value (INR)",
          "CGST (INR)",
          "SGST (INR)",
          "IGST (INR)",
          "Total Tax (INR)",
        ],
        report.rows.map((row) => [
          row.taxMode,
          (row.rateBps / 100).toFixed(2),
          csvInr(row.taxablePaise),
          csvInr(row.cgstPaise),
          csvInr(row.sgstPaise),
          csvInr(row.igstPaise),
          csvInr(row.taxPaise),
        ]),
      );
    } else {
      const report = await getCancellationReport({
        startDate: query.startDate,
        endDate: query.endDate,
        page: 1,
        pageSize: maxExportRows,
      });
      checkExportSize(report.total);
      startDate = report.period.startDate;
      endDate = report.period.endDate;
      csv = buildCsv(
        [
          "Cancelled At",
          "Order Number",
          "Order Type",
          "Cancelled Subtotal (INR)",
          "Reason",
          "Cancelled By",
        ],
        report.rows.map((row) => [
          formatExportTime(row.cancelledAt, report.period.timezone),
          row.orderNumber,
          orderTypeLabels[row.orderType],
          csvInr(row.subtotalPaise),
          row.cancellationReason,
          row.cancellerName ?? "",
        ]),
      );
    }

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${csvFilename(query.type, startDate, endDate)}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    return apiFailure(error, "export report");
  }
}
