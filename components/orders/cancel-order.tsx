"use client";

import { useState } from "react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { OrderDetails } from "@/lib/orders/model";
import {
  OrderRequestError,
  orderMessage,
  orderRequest,
  useRecordOrder,
} from "./order-client";

export function CancelOrderButton({
  order,
  disabled,
  onCancelled,
  onConflict,
}: {
  order: Pick<OrderDetails, "id" | "orderNumber" | "version">;
  disabled?: boolean;
  onCancelled?: () => void;
  onConflict?: (error: OrderRequestError) => void;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const recordOrder = useRecordOrder();

  async function cancel() {
    if (pending || !reason.trim()) return;
    setError("");
    setPending(true);
    try {
      const result = await orderRequest<OrderDetails>(
        "/" + order.id + "/cancel",
        "POST",
        { version: order.version, reason },
      );
      recordOrder(result);
      setOpen(false);
      onCancelled?.();
      toast.success(result.orderNumber + " cancelled.");
    } catch (err) {
      const msg = orderMessage(err);
      setError(msg);
      toast.error(msg, { id: "order-cancel-error" });
      if (err instanceof OrderRequestError && err.status === 409)
        onConflict?.(err);
    } finally {
      setPending(false);
    }
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={(value) => {
        if (pending) return;
        setOpen(value);
        if (value) {
          setReason("");
          setError("");
        }
      }}
    >
      <AlertDialogTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled}
          className="text-destructive"
        >
          Cancel order
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Cancel {order.orderNumber}?</AlertDialogTitle>
          <AlertDialogDescription>
            The order and its items will remain in order history.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void cancel();
          }}
          className="space-y-4"
        >
          <label className="grid gap-2 text-sm font-medium">
            Cancellation reason
            <Input
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              required
              maxLength={500}
              disabled={pending}
            />
          </label>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Keep order</AlertDialogCancel>
            <Button
              type="submit"
              variant="destructive"
              disabled={pending || !reason.trim()}
            >
              {pending ? "Cancelling…" : "Confirm cancellation"}
            </Button>
          </AlertDialogFooter>
        </form>
      </AlertDialogContent>
    </AlertDialog>
  );
}
