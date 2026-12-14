"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, FileDown, Printer } from "lucide-react";
import { toast } from "sonner";
import {
  orderMessage,
  workspaceRequest,
} from "@/components/orders/order-client";
import { Button } from "@/components/ui/button";
import type { InvoiceDetail } from "@/lib/billing/model";
import {
  printFormatLabels,
  printFormats,
  type CurrencyDisplay,
  type PrintFormat,
  type ReceiptPreferences,
} from "@/lib/billing/print";
import { A4Invoice } from "./templates/a4-invoice";
import { ThermalReceipt } from "./templates/thermal-receipt";

const pageStyles: Record<PrintFormat, string> = {
  "58mm": "@page { size: auto; margin: 2mm; }",
  "80mm": "@page { size: auto; margin: 3mm 4mm; }",
  a4: "@page { size: A4 portrait; margin: 12mm; }",
};

function triggerPrint() {
  const ready = document.fonts?.ready ?? Promise.resolve();
  void ready.then(() => {
    window.requestAnimationFrame(() => {
      window.print();
    });
  });
}

export function InvoicePrintView({
  id,
  initialFormat,
  invalidFormat,
  preferences,
  autoPrint = false,
}: {
  id: string;
  initialFormat: PrintFormat;
  invalidFormat: boolean;
  preferences: ReceiptPreferences;
  autoPrint?: boolean;
}) {
  const [format, setFormat] = useState<PrintFormat>(initialFormat);
  const [formatError, setFormatError] = useState(invalidFormat);
  const [currencyDisplay, setCurrencyDisplay] =
    useState<CurrencyDisplay>("symbol");
  const didAutoPrint = useRef(false);

  const query = useQuery({
    queryKey: ["billing", "invoice", id],
    queryFn: () => workspaceRequest<InvoiceDetail>("/api/invoices/" + id),
    staleTime: Infinity,
    retry: false,
  });

  useEffect(() => {
    if (
      !autoPrint ||
      formatError ||
      !query.isSuccess ||
      !query.data ||
      didAutoPrint.current
    )
      return;
    didAutoPrint.current = true;
    const url = new URL(window.location.href);
    if (url.searchParams.has("autoprint")) {
      url.searchParams.delete("autoprint");
      window.history.replaceState(null, "", url.pathname + url.search);
    }
    triggerPrint();
  }, [autoPrint, formatError, query.isSuccess, query.data]);

  function selectFormat(next: PrintFormat) {
    setFormat(next);
    setFormatError(false);
    window.history.replaceState(
      null,
      "",
      "/invoices/" + id + "/print?format=" + next,
    );
  }

  function handleSavePdf() {
    if (format !== "a4") selectFormat("a4");
    toast.info(
      "Opening print dialog — choose 'Save as PDF' as the destination.",
      { id: "print-dialog", duration: 3000 },
    );
    triggerPrint();
  }

  function handlePrint() {
    toast.info("Opening browser print dialog…", {
      id: "print-dialog",
      duration: 2000,
    });
    triggerPrint();
  }

  const readyToPrint = query.isSuccess && Boolean(query.data) && !formatError;

  return (
    <div className="space-y-5 print:space-y-0">
      <style>{`@media print { ${pageStyles[format]} }`}</style>

      <div className="space-y-4 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Button asChild variant="ghost" className="-ml-3">
              <Link href={"/invoices/" + id}>
                <ArrowLeft aria-hidden="true" /> Back to invoice
              </Link>
            </Button>
            {query.data && (
              <Button asChild variant="outline" size="sm">
                <Link href={"/orders/" + query.data.orderId}>View order</Link>
              </Button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              disabled={!readyToPrint}
              onClick={handleSavePdf}
            >
              <FileDown aria-hidden="true" /> Save as PDF
            </Button>
            <Button disabled={!readyToPrint} onClick={handlePrint}>
              <Printer aria-hidden="true" /> Print {printFormatLabels[format]}
            </Button>
          </div>
        </div>

        <section
          aria-label="Print options"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4"
        >
          <div
            className="flex flex-wrap items-center gap-2"
            role="group"
            aria-label="Receipt format"
          >
            {printFormats.map((option) => (
              <Button
                key={option}
                size="sm"
                variant={
                  !formatError && format === option ? "default" : "outline"
                }
                aria-pressed={!formatError && format === option}
                onClick={() => selectFormat(option)}
              >
                {printFormatLabels[option]}
              </Button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-muted-foreground">Currency glyph:</span>
            <Button
              size="sm"
              variant={currencyDisplay === "symbol" ? "secondary" : "ghost"}
              aria-pressed={currencyDisplay === "symbol"}
              onClick={() => setCurrencyDisplay("symbol")}
            >
              ₹ Symbol
            </Button>
            <Button
              size="sm"
              variant={currencyDisplay === "code" ? "secondary" : "ghost"}
              aria-pressed={currencyDisplay === "code"}
              onClick={() => setCurrencyDisplay("code")}
            >
              INR Code
            </Button>
          </div>
        </section>

        <p className="text-xs text-muted-foreground">
          Native browser printing is used for both thermal receipts and PDF
          export. To save a PDF, click <strong>Save as PDF</strong> (A4) or{" "}
          <strong>Print</strong>, choose <strong>Save as PDF</strong> as the
          destination, and disable browser headers and footers. Thermal margins
          depend on your printer driver.
        </p>
      </div>

      {formatError && (
        <div
          role="alert"
          className="rounded-xl border border-destructive/40 bg-card p-4 text-sm text-destructive print:hidden"
        >
          Unsupported print format requested. Choose 58mm Thermal, 80mm Thermal,
          or A4 Invoice above.
        </div>
      )}

      {query.isPending && (
        <p
          role="status"
          className="rounded-xl border bg-card p-6 text-sm text-muted-foreground print:hidden"
        >
          Loading invoice for printing…
        </p>
      )}

      {query.isError && (
        <div
          role="alert"
          className="space-y-3 rounded-xl border bg-card p-4 print:hidden"
        >
          <p className="text-sm text-destructive">
            {orderMessage(query.error)}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              onClick={() =>
                void query.refetch().then((res) => {
                  if (res.isError) toast.error(orderMessage(res.error));
                  else
                    toast.success("Invoice loaded.", {
                      id: "print-retry",
                      duration: 1500,
                    });
                })
              }
            >
              Retry
            </Button>
            <Button asChild variant="ghost">
              <Link href="/orders">Back to orders</Link>
            </Button>
          </div>
        </div>
      )}

      {readyToPrint && query.data && (
        <div
          id="printable-invoice"
          className="overflow-x-auto rounded-xl border bg-muted/40 p-4 sm:p-6 print:overflow-visible print:rounded-none print:border-0 print:bg-white print:p-0"
        >
          {format === "a4" ? (
            <div className="mx-auto w-fit rounded border border-neutral-300 bg-white shadow-xs print:w-full print:rounded-none print:border-0 print:shadow-none">
              <A4Invoice
                invoice={query.data}
                preferences={preferences}
                currencyDisplay={currencyDisplay}
              />
            </div>
          ) : (
            <div className="mx-auto w-fit rounded border border-neutral-300 bg-white shadow-xs print:rounded-none print:border-0 print:shadow-none">
              <ThermalReceipt
                invoice={query.data}
                format={format}
                preferences={preferences}
                currencyDisplay={currencyDisplay}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
